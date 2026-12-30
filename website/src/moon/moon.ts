import { GLASS, HEIGHT, PANES, SCENE, SLOPE, VERTEX } from "./shaders";

/** Where the moon is and how it's lit. x and y are parts of the window from the bottom left; r is a part of its height. */
interface View { x: number; y: number; r: number; phase: number; tilt: number; near: number; earth: number; ring: number; done: number; corona: number; stars: number; exposure: number; shade: [number, number, number] }
const base: View = { x: 0.5, y: 0.5, r: 0.4, phase: 1.4, tilt: -0.5, near: 0, earth: 0, ring: 0, done: 0, corona: 0, stars: 1, exposure: 1, shade: [1, 1, 1] };

type Scene = { wide: Partial<View>; tall: Partial<View> };
const SCENES: Record<string, Scene> = {
    hero: { wide: { x: 0.715, y: 0.5, r: 0.64, shade: [0.3, 1, 0.5] }, tall: { x: 0.7, y: 0.6, r: 0.225, shade: [1, 1, 0.02] } },
    day: { wide: { x: 0.52, y: 0.55, r: 0.2, ring: 1, tilt: -0.35, stars: 0.8 }, tall: { x: 0.5, y: 0.765, r: 0.1, ring: 1, tilt: -0.35, stars: 0.8 } },
    app: { wide: { x: 0.5, y: 0.29, r: 0.68, phase: 0.62, tilt: 1.4, exposure: 0.85 }, tall: { x: 0.5, y: 0.6, r: 0.33, phase: 0.72, tilt: 1.4, exposure: 0.6 } },
    leave: { wide: { x: 0.085, y: 0.46, r: 0.64, phase: 0.66, tilt: 0.28 }, tall: { x: 0.2, y: 0.9, r: 0.27, phase: 0.95, tilt: 0.5, exposure: 0.32 } },
    roles: { wide: { x: 0.66, y: 0.5, r: 0.39, tilt: -0.3 }, tall: { x: 0.5, y: 0.76, r: 0.165, tilt: -0.3 } },
    setup: { wide: { x: 0.5, y: 0, r: 3.1, phase: 1.72, tilt: 0.3, near: 1, earth: 1 }, tall: { x: 0.5, y: 0, r: 2.1, phase: 1.72, tilt: 0.3, near: 1, earth: 1 } },
    code: { wide: { x: 0.5, y: 0, r: 3.1, phase: 1.5, tilt: 0.3, near: 1, earth: 0, exposure: 0.5 }, tall: { x: 0.5, y: 0, r: 2.1, phase: 1.5, tilt: 0.3, near: 1, exposure: 0.5 } },
    end: { wide: { x: 0.5, y: 0.685, r: 0.168, phase: 0.02, tilt: 0, ring: 1, done: 1, corona: 0.55, exposure: 0 }, tall: { x: 0.5, y: 0.68, r: 0.108, phase: 0.02, tilt: 0, ring: 1, done: 1, corona: 0.55, exposure: 0 } },
};
const ROLE: Record<string, number> = { employee: 0.72, manager: 1.57, hr: 2.12, admin: 2.72 };
const CAP = [-0.36, 0.84, 0.36, 1.004];

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = (x: number) => { x = clamp(x); return x * x * x * (x * (x * 6 - 15) + 10); };
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

export interface Moon { setHours(part: number, now?: boolean): void; setRole(role: string): void; onFrame(run: (at: { scene: string; day: number }) => void): void }

export async function start(canvas: HTMLCanvasElement): Promise<Moon> {
    const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "high-performance" })!;
    if (!gl || !gl.getExtension("EXT_color_buffer_float")) throw new Error("This browser can't draw the moon");
    const calm = matchMedia("(prefers-reduced-motion: reduce)");

    const program = (source: string) => {
        const made = gl.createProgram()!;
        for (const [kind, text] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, source]] as const) {
            const shader = gl.createShader(kind)!;
            gl.shaderSource(shader, text);
            gl.compileShader(shader);
            gl.attachShader(made, shader);
        }
        gl.bindAttribLocation(made, 0, "p");
        gl.linkProgram(made);
        const places = new Map<string, WebGLUniformLocation | null>();
        return {
            use: () => gl.useProgram(made),
            ready: (status: number) => gl.getProgramParameter(made, status) as boolean,
            check: () => { if (!gl.getProgramParameter(made, gl.LINK_STATUS)) throw new Error(gl.getAttachedShaders(made)!.map((s) => gl.getShaderInfoLog(s)).join("\n") + gl.getProgramInfoLog(made)); },
            at: (name: string) => { if (!places.has(name)) places.set(name, gl.getUniformLocation(made, name)); return places.get(name)!; },
        };
    };
    const height = program(HEIGHT), slope = program(SLOPE), scene = program(SCENE), glass = program(GLASS);
    // Shaders compile in the background where the browser allows it, so the page stays responsive.
    const parallel = gl.getExtension("KHR_parallel_shader_compile");
    if (parallel) while (![height, slope, scene, glass].every((p) => p.ready(parallel.COMPLETION_STATUS_KHR))) await new Promise((next) => setTimeout(next, 30));
    [height, slope, scene, glass].forEach((p) => p.check());
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    const target = (w: number, h: number, inner: number, kind: number, smooth: boolean) => {
        const texture = gl.createTexture()!, frame = gl.createFramebuffer()!, levels = smooth ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1;
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texStorage2D(gl.TEXTURE_2D, levels, inner, w, h);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, smooth ? gl.LINEAR_MIPMAP_LINEAR : gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, smooth ? gl.LINEAR : gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
        return { texture, frame, w, h, kind, free: () => { gl.deleteTexture(texture); gl.deleteFramebuffer(frame); } };
    };
    const draw = () => gl.drawArrays(gl.TRIANGLES, 0, 3);

    // The ground is worked out once, in small tiles over several frames, so the page never freezes.
    const small = Math.min(innerWidth, innerHeight) < 700;
    const jobs: (() => void)[] = [];
    const bake = (w: number, h: number, area: number[], fine: number) => {
        const heights = target(w, h, gl.RG32F, gl.FLOAT, false), slopes = target(w, h, gl.RGBA16F, gl.HALF_FLOAT, true);
        const tile = 256;
        for (let y = 0; y < h; y += tile) for (let x = 0; x < w; x += tile) jobs.push(() => {
            height.use();
            gl.bindFramebuffer(gl.FRAMEBUFFER, heights.frame);
            gl.viewport(0, 0, w, h);
            gl.enable(gl.SCISSOR_TEST);
            gl.scissor(x, y, tile, tile);
            gl.uniform4fv(height.at("area"), area);
            gl.uniform2f(height.at("size"), w, h);
            gl.uniform1f(height.at("fine"), fine);
            draw();
            gl.disable(gl.SCISSOR_TEST);
        });
        jobs.push(() => {
            slope.use();
            gl.bindFramebuffer(gl.FRAMEBUFFER, slopes.frame);
            gl.viewport(0, 0, w, h);
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, heights.texture);
            gl.uniform1i(slope.at("heights"), 0);
            gl.uniform4fv(slope.at("area"), area);
            gl.uniform2f(slope.at("size"), w, h);
            draw();
            gl.bindTexture(gl.TEXTURE_2D, slopes.texture);
            gl.generateMipmap(gl.TEXTURE_2D);
            heights.free();
        });
        return slopes;
    };
    const side = small ? 1280 : 2048;
    const face = bake(side, side, [-1, -1, 1, 1], 0);
    const faceJobs = jobs.length;
    const cap = bake(small ? 1280 : 2048, small ? 384 : 512, CAP, 1);
    let done = 0;

    let width = 0, tall = false, high = 0, px = 1, quality = 1, picture: ReturnType<typeof target> | undefined;
    const size = () => {
        width = innerWidth; high = canvas.clientHeight || innerHeight; tall = width < 820 && width / high < 1.05;
        px = Math.min(devicePixelRatio, small ? 2 : 1.75) * quality;
        const w = Math.round(width * px), h = Math.round(high * px);
        if (canvas.width === w && canvas.height === h && picture) return;
        canvas.width = w; canvas.height = h;
        picture?.free();
        picture = target(w, h, gl.RGBA8, gl.UNSIGNED_BYTE, true);
        wake();
    };

    const sections = [...document.querySelectorAll<HTMLElement>("[data-moon]")];
    const panes = [...document.querySelectorAll<HTMLElement>("[data-glass]")];
    const ending = document.querySelector<HTMLElement>("[data-moon=end] h2")!;
    let hours = 0, hoursTo = 0, role = ROLE.employee, roleTo = ROLE.employee, mouse = [-9999, -9999], lean = [0, 0], leanTo = [0, 0];
    let listener: Parameters<Moon["onFrame"]>[0] = () => {};

    /** How far through a section the middle of the window is, from 0 to 1. */
    const through = (box: DOMRect) => clamp(-box.top / Math.max(1, box.height - innerHeight));
    let day = 0;
    const view = (name: string): View => {
        const s = SCENES[name], v = { ...base, ...s.wide, ...(tall ? s.tall : {}) } as View;
        if (name === "hero") v.phase = 0.42 + hours * 1.95;
        if (name === "day") { v.phase = mix(0.35, 2.55, day); v.done = day; }
        if (name === "roles") v.phase = role;
        if (name === "leave" && !tall) v.x = 0.445 - (v.r * high) / width;
        if (name === "end") {
            // The ring sits in whatever room is left above the name.
            const words = ending.parentElement!.getBoundingClientRect().bottom - ending.getBoundingClientRect().top, free = 1 - words / high;
            const ringR = Math.min(0.27, (free - 0.1) / 2, (0.42 * width) / high);
            v.r = 0.66 * ringR;
            v.y = 1 - free / 2 + 0.194 * ringR;
            v.x = 0.5 + (0.194 * ringR * high) / width;
        }
        if (name === "setup" || name === "code") { v.r = Math.max(v.r, (width / high) * 1.75); v.y = (tall ? 0.2 : name === "code" ? 0.1 : 0.2) - v.r; }
        return v;
    };
    const blend = (a: View, b: View, k: number): View => {
        const out = { ...a };
        for (const key of Object.keys(a) as (keyof View)[]) {
            if (key === "shade") out.shade = a.shade.map((x, i) => mix(x, b.shade[i], k)) as View["shade"];
            else if (key === "r") out.r = Math.exp(mix(Math.log(a.r), Math.log(b.r), k));
            else (out[key] as number) = mix(a[key] as number, b[key] as number, k);
        }
        // Follow the top edge, so growing into a horizon looks like coming in to land.
        if (a.near !== b.near) { out.y = mix(a.y + a.r, b.y + b.r, k) - out.r; out.near = ease((k * (b.near - a.near) + a.near - 0.45) / 0.4); out.earth = Math.max(0, mix(a.earth, b.earth, k) * 2 - 1); }
        return out;
    };

    let frame = 0, last = 0, awake = 0, slow = 0, seen = 0, born = 0;
    const wake = (ms = 1200) => { awake = Math.max(awake, performance.now() + ms); if (!frame) frame = requestAnimationFrame(tick); };
    const tick = (now: number) => {
        frame = 0;
        const dt = Math.min(0.05, (now - last) / 1000 || 0.016), still = calm.matches;
        if (last && now - last < 200) slow += ((now - last) / 1000 - slow) * 0.06;
        last = now;
        if (done < jobs.length) {
            for (let i = 0; i < (small ? 2 : 3) && done < jobs.length; i++) jobs[done++]();
            if (done === faceJobs || (done > faceJobs && !born)) { born = now; document.documentElement.classList.add("risen"); }
            slow = 0.008;
        }
        const k = still ? 1 : 1 - Math.exp(-dt * 4.2);
        hours += (hoursTo - hours) * (still ? 1 : 1 - Math.exp(-dt * 3.4));
        role += (roleTo - role) * k;
        lean = lean.map((x, i) => x + (leanTo[i] - x) * k);

        const boxes = sections.map((s) => s.getBoundingClientRect());
        let a = 0;
        boxes.forEach((b, i) => { if (b.top <= innerHeight * 0.5) a = i; });
        const b = Math.min(a + 1, sections.length - 1);
        const dayAt = sections.findIndex((s) => s.dataset.moon === "day");
        day = clamp((through(boxes[dayAt]) - 0.06) / 0.8);
        // Each view holds while its section fills the window, then hands over around the boundary.
        const gap = boxes[b].top / innerHeight, before = boxes[a].top / innerHeight;
        let v = view(sections[a].dataset.moon!);
        const reach = 0.62;
        if (a !== b && gap < 0.5 + reach) v = blend(v, view(sections[b].dataset.moon!), ease((0.5 + reach - gap) / (2 * reach)));
        else if (a > 0 && before > 0.5 - reach) v = blend(view(sections[a - 1].dataset.moon!), v, ease((0.5 + reach - before) / (2 * reach)));
        listener({ scene: sections[a].dataset.moon!, day });

        if (picture) {
            const W = canvas.width, H = canvas.height, rise = born ? ease((now - born) / (still ? 1 : 1500)) : 0;
            const phase = v.phase + lean[0] * 0.09 * (1 - v.near), tilt = v.tilt + lean[1] * 0.16 * (1 - v.near);
            const sun = [Math.sin(phase) * Math.cos(tilt), Math.sin(phase) * Math.sin(tilt), -Math.cos(phase)];
            // On the horizon the sun is low and behind the shoulder, so craters throw long shadows.
            const low = [0.86, 0.36, 0.36], n = Math.hypot(...low), L = sun.map((x, i) => mix(x, low[i] / n, v.near)), l = Math.hypot(...L);
            const t = still ? 0 : now / 1000;
            scene.use();
            gl.bindFramebuffer(gl.FRAMEBUFFER, picture.frame);
            gl.viewport(0, 0, W, H);
            const set = (name: string, ...x: number[]) => (gl[`uniform${x.length}f` as "uniform1f"] as (...y: unknown[]) => void).call(gl, scene.at(name), ...x);
            set("R", W, H); set("px", px); set("t", t);
            set("M", v.x * W, v.y * H, v.r * H);
            set("lod", Math.max(0, Math.log2(side / (2 * v.r * H))), Math.max(0, Math.log2(cap.w / ((CAP[2] - CAP[0]) * v.r * H))));
            set("E", (tall ? 0.73 : 0.8) * W, (tall ? 0.33 : 0.5 + 0.12 * (v.earth - 1)) * H, (tall ? 0.055 : 0.125) * H);
            set("L", L[0] / l, L[1] / l, L[2] / l);
            set("shade", ...v.shade);
            set("stars", v.stars * rise); set("near", v.near); set("ring", v.ring * rise); set("done", v.done); set("corona", v.corona); set("exposure", v.exposure * rise); set("earth", v.earth);
            gl.uniform4fv(scene.at("capArea"), CAP);
            gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, face.texture); gl.uniform1i(scene.at("face"), 0);
            gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, cap.texture); gl.uniform1i(scene.at("cap"), 1);
            draw();
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, picture.texture);
            gl.generateMipmap(gl.TEXTURE_2D);

            const box: number[] = [], look: number[] = [];
            for (const pane of panes) {
                const r = pane.getBoundingClientRect();
                if (r.width < 2 || r.bottom < -60 || r.top > high + 60 || box.length >= PANES * 4) continue;
                const style = getComputedStyle(pane), shown = Number(style.opacity);
                box.push((r.left + r.width / 2) * px, H - (r.top + r.height / 2) * px, (r.width / 2) * px, (r.height / 2) * px);
                look.push(Math.min(parseFloat(style.borderTopLeftRadius) || 0, r.height / 2) * px, Number(pane.dataset.frost ?? 14), Number(pane.dataset.tint ?? 0.5), shown);
            }
            glass.use();
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            gl.viewport(0, 0, W, H);
            gl.uniform1i(glass.at("scene"), 0);
            gl.uniform2f(glass.at("R"), W, H);
            const flat = Math.hypot(L[0], L[1]) || 1;
            gl.uniform2f(glass.at("sun"), mix(0.6, L[0] / flat, 0.6), mix(0.8, L[1] / flat, 0.6));
            gl.uniform2f(glass.at("mouse"), mouse[0] * px, H - mouse[1] * px);
            gl.uniform1f(glass.at("px"), px); gl.uniform1f(glass.at("t"), t);
            gl.uniform1i(glass.at("count"), box.length / 4);
            if (box.length) { gl.uniform4fv(glass.at("box"), box); gl.uniform4fv(glass.at("look"), look); }
            draw();
        }
        // Slower computers get a slightly softer picture instead of a jerky one.
        if (++seen > 50 && slow > 0.024 && quality > 0.5) { quality *= 0.82; slow = 0.01; seen = 0; size(); }
        const moving = Math.abs(hoursTo - hours) > 0.0005 || Math.abs(roleTo - role) > 0.001 || done < jobs.length || now - born < 1600;
        if (!document.hidden && (moving || now < awake || !still)) frame = requestAnimationFrame(tick);
    };

    addEventListener("resize", size);
    addEventListener("scroll", () => wake(), { passive: true });
    document.addEventListener("visibilitychange", () => { last = 0; wake(); });
    addEventListener("pointermove", (event) => { mouse = [event.clientX, event.clientY]; if (!calm.matches && event.pointerType === "mouse") leanTo = [(event.clientX / width) * 2 - 1, 1 - (event.clientY / high) * 2]; wake(); }, { passive: true });
    canvas.addEventListener("webglcontextlost", () => document.documentElement.classList.remove("live", "risen"));
    size();
    wake();
    return {
        setHours: (part, now = false) => { hoursTo = part; if (now) hours = part; wake(); },
        setRole: (name) => { roleTo = ROLE[name]; wake(); },
        onFrame: (run) => { listener = run; },
    };
}
