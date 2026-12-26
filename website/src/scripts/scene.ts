import {
    AmbientLight, BufferGeometry, DirectionalLight, Float32BufferAttribute, LinearFilter, LinearMipmapLinearFilter, Mesh, NeutralToneMapping, NoColorSpace, PerspectiveCamera, PlaneGeometry,
    PMREMGenerator, Scene, ShaderMaterial, TextureLoader, Vector2, Vector3, WebGLRenderer,
} from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { makeRing } from "./ring";
import { screenFragment, screenVertex, shadowFragment, skyFragment, skyVertex } from "./shaders";

/** How the crescent sits in each part of the page. The size and place come from that part's empty `.dock`. */
const POSES = {
    hero: { tilt: [-0.62, 0.42, 0.06], well: 1, dial: 0, glow: 0.12 },
    day: { tilt: [-0.08, 0.1, 0], well: 0.55, dial: 0.9, glow: 0.35 },
    parts: { tilt: [-0.16, -0.42, 0], well: 1, dial: 0, glow: 0.2 },
    away: { tilt: [-0.3, -0.8, 0.2], well: 0, dial: 0, glow: 0 },
    server: { tilt: [-0.95, 0.12, 0.35], well: 0, dial: 0, glow: 0.05 },
    end: { tilt: [-0.05, 0, 0], well: 0.9, dial: 0.7, glow: 0.95 },
} as const;
type PoseName = keyof typeof POSES;

const CLOCK = [9 * 60, 10 * 60 + 30, 13 * 60, 15 * 60, 17 * 60 + 40];
const DONE = [0.04, 0.2, 0.5, 0.69, 1];
const PAD = 90;

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const along = (list: number[], at: number) => { const i = Math.min(list.length - 2, Math.floor(at)); return mix(list[i], list[i + 1], at - i); };

export function start(canvas: HTMLCanvasElement) {
    const calm = matchMedia("(prefers-reduced-motion: reduce)");
    const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    renderer.toneMapping = NeutralToneMapping;
    renderer.autoClear = false;
    const scene = new Scene();
    const camera = new PerspectiveCamera(34, 1, 50, 9000);
    const pmrem = new PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    scene.environment = pmrem.fromScene(room, 0.02).texture;
    pmrem.dispose();
    scene.environmentRotation.set(-0.8, 0, 0);
    const sun = new DirectionalLight("#ffffff", 1.6);
    scene.add(new AmbientLight("#ffffff", 0.3), sun);

    const mouse = new Vector2();
    const sky = new ShaderMaterial({
        vertexShader: skyVertex, fragmentShader: skyFragment, depthTest: false, depthWrite: false,
        uniforms: {
            uSize: { value: new Vector2(1, 1) }, uRatio: { value: 1 }, uTime: { value: 0 }, uDay: { value: 0 }, uNight: { value: 1e4 }, uDial: { value: 0 }, uLit: { value: 0 }, uGlow: { value: 0 },
            uWell: { value: 1 }, uScroll: { value: 0 }, uPause: { value: 0 }, uMouse: { value: mouse }, uRing: { value: new Vector3(0, 0, 100) },
        },
    });
    const triangle = new BufferGeometry().setAttribute("position", new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const backdrop = new Mesh(triangle, sky);
    backdrop.frustumCulled = false;
    const behind = new Scene();
    behind.add(backdrop);

    const ring = makeRing();
    scene.add(ring.group);

    // The app's screens, as sheets that wait in the distance and fly past.
    const slot = document.querySelector<HTMLElement>("[data-slot]")!;
    const loader = new TextureLoader();
    const screens = [...document.querySelectorAll<HTMLImageElement>("[data-screen]")].map((image) => {
        const box = new Vector2(1, 1);
        const shared = { uBox: { value: box }, uAlpha: { value: 0 }, uBend: { value: 0 }, uWave: { value: 0 }, uTime: sky.uniforms.uTime };
        const sheet = new ShaderMaterial({ vertexShader: screenVertex, fragmentShader: screenFragment, transparent: true, depthWrite: false, uniforms: { ...shared, uMap: { value: null }, uFog: { value: 0 }, uReady: { value: 0 }, uMouse: { value: mouse } } });
        const shade = new ShaderMaterial({ vertexShader: screenVertex, fragmentShader: shadowFragment, transparent: true, depthWrite: false, uniforms: { ...shared, uPad: { value: PAD } } });
        const mesh = new Mesh(new PlaneGeometry(1, 1, 40, 8), sheet);
        const shadow = new Mesh(new PlaneGeometry(1, 1, 1, 1), shade);
        mesh.frustumCulled = shadow.frustumCulled = false;
        scene.add(shadow, mesh);
        const load = () => loader.load(image.dataset.screen!, (map) => {
            map.colorSpace = NoColorSpace;
            map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
            map.minFilter = LinearMipmapLinearFilter;
            map.magFilter = LinearFilter;
            sheet.uniforms.uMap.value = map;
            sheet.uniforms.uReady.value = 1;
            wake();
        });
        return { box, sheet, mesh, shadow, load };
    });
    (window.requestIdleCallback ?? setTimeout)(() => screens.forEach((screen) => screen.load()));

    const stage = document.querySelector<HTMLElement>("[data-day]")!;
    const moments = [...document.querySelectorAll<HTMLElement>("[data-moment]")];
    const clock = document.querySelector<HTMLElement>("[data-clock]")!;
    const night = document.querySelector<HTMLElement>("[data-night]")!;
    const parts = [...document.querySelectorAll<HTMLElement>("[data-part]")];
    const docks = [...document.querySelectorAll<HTMLElement>("[data-ring]")].map((section) => ({ section, name: section.dataset.ring as PoseName, dock: section.querySelector<HTMLElement>(".dock") }));
    const head = document.querySelector<HTMLElement>("[data-head]");

    let width = 1, height = 1, ratio = 1, quality = 1;
    let frame = 0, last = 0, drawn = 0, busy = 0, born = 0, slow = 0;
    let shownTime = "", shownMoment = -1, shownPart = -1;
    let lastScroll = scrollY, speed = 0, focus = 0;
    const aim = new Vector2();
    let picked = -1;

    const size = () => {
        [width, height] = [innerWidth, innerHeight];
        // Phones hide their address bar while scrolling. The canvas is always as tall as the tallest view.
        height = canvas.clientHeight || height;
        ratio = Math.min(devicePixelRatio, 1.75, Math.sqrt(3.4e6 / (width * height))) * quality;
        renderer.setPixelRatio(ratio);
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        camera.position.z = height / 2 / Math.tan((camera.fov * Math.PI) / 360);
        camera.updateProjectionMatrix();
        sky.uniforms.uSize.value.set(width, height);
        sky.uniforms.uRatio.value = renderer.domElement.height / height;
        wake();
    };

    const place = (item: (typeof docks)[number]) => {
        const box = item.dock?.getBoundingClientRect();
        if (box?.width) return { x: box.left + box.width / 2, y: box.top + box.height / 2, r: box.width / 2 };
        return { x: width + Math.min(width, height) * 0.85, y: height * 0.45, r: Math.min(width, height) * 0.24 };
    };

    const draw = (now: number, dt: number) => {
        const still = calm.matches;
        const time = still ? 8 : now / 1000;
        const ease = still ? 1 : 1 - Math.exp(-dt * 7);
        mouse.lerp(still ? new Vector2() : aim, still ? 1 : 1 - Math.exp(-dt * 4));
        speed = mix(speed, still ? 0 : clamp((scrollY - lastScroll) / Math.max(dt, 0.008) / 3000, -1, 1), 1 - Math.exp(-dt * 6));
        lastScroll = scrollY;

        // Where the day stands.
        const run = stage.getBoundingClientRect();
        const through = clamp(-run.top / Math.max(1, run.height - innerHeight));
        const raw = through * (moments.length - 1 + 0.9) - 0.45;
        const near = clamp(Math.round(raw), 0, moments.length - 1);
        const off = clamp(raw - near, -0.5, 0.5);
        // Each moment holds for a while, then the next one arrives.
        const at = clamp(near + Math.sign(off) * 4 * Math.abs(off) ** 3, 0, moments.length - 1);
        const started = run.top < innerHeight * 0.6;
        const minutes = Math.round(along(CLOCK, at) / 5) * 5;
        const label = `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;
        if (label !== shownTime) clock.textContent = shownTime = label;
        if (near !== shownMoment) { shownMoment = near; moments.forEach((moment, i) => moment.toggleAttribute("data-on", i === near)); }

        // Which part of the app is being read. A pointer or the keyboard wins over the scroll position.
        let part = picked;
        if (part < 0) {
            let best = innerHeight * 0.5;
            parts.forEach((item, i) => { const box = item.getBoundingClientRect(); const gap = Math.abs(box.top + box.height / 2 - innerHeight * 0.46); if (gap < best) { best = gap; part = i; } });
        }
        if (part !== shownPart) { shownPart = part; parts.forEach((item, i) => item.toggleAttribute("data-on", i === part)); }

        // The crescent travels from dock to dock as the next section comes up.
        let from = docks[0], to = docks[0], t = 0;
        for (let i = 1; i < docks.length; i++) {
            const move = smooth(innerHeight * 0.85, innerHeight * 0.12, docks[i].section.getBoundingClientRect().top);
            if (move > 0) { from = docks[i - 1]; to = docks[i]; t = move; }
        }
        const [a, b] = [place(from), place(to)];
        const [pa, pb] = [POSES[from.name], POSES[to.name]];
        const x = mix(a.x, b.x, t), y = mix(a.y, b.y, t), r = mix(a.r, b.r, t);
        const blend = (key: "well" | "dial" | "glow") => mix(pa[key], pb[key], t);
        const at3 = (name: PoseName) => (from.name === name ? 1 - t : 0) + (to.name === name ? t : 0);
        clock.style.opacity = String(smooth(0.6, 1, at3("day") || +(from.name === "day" && from === to)));
        const inParts = clamp(from === to ? +(from.name === "parts") : at3("parts"));
        const atEnd = clamp(from === to ? +(from.name === "end") : at3("end"));
        const dayLit = started || run.bottom < 0 ? along(DONE, at) : 0.04;
        const lit = mix(mix(dayLit, 0.16, clamp(at3("server") + at3("away"))), 1, atEnd);
        const pause = smooth(1.6, 1.95, at) * (1 - smooth(2.1, 2.5, at)) * at3("day");
        focus += ((part >= 0 ? inParts : 0) - focus) * ease;
        const top = night.getBoundingClientRect().top;
        const dark = smooth(height * 0.9, height * 0.2, top);

        born ||= now;
        const built = still ? 1 : clamp((now - born) / 2300);
        ring.group.position.set(x - width / 2, height / 2 - y, 0);
        ring.group.scale.setScalar(Math.max(1, r));
        const sway = still ? 0 : 1;
        ring.group.rotation.set(
            mix(pa.tilt[0], pb.tilt[0], t) + (mouse.y * 0.16 + Math.sin(time * 0.5) * 0.03) * sway,
            mix(pa.tilt[1], pb.tilt[1], t) + (mouse.x * 0.24 + Math.cos(time * 0.42) * 0.045) * sway + Math.sin(t * Math.PI) * 0.7 * sway,
            mix(pa.tilt[2], pb.tilt[2], t) - (1 - (1 - built) ** 3 - 1) * -0.9,
        );
        ring.pose({ lit, part, focus, pause, built, night: dark, ease });
        sun.position.set(mix(-900, 900, dayLit), 700, 800);
        sun.intensity = mix(1.6, 0.7, dark);
        scene.environmentIntensity = mix(1.15, 0.8, dark);

        const u = sky.uniforms;
        u.uTime.value = time;
        u.uDay.value = through;
        u.uNight.value = top;
        u.uRing.value.set(x, y, Math.max(1, r));
        u.uWell.value = blend("well") * smooth(0, 0.45, built);
        u.uDial.value = blend("dial");
        u.uGlow.value = blend("glow") * mix(0.35, 1, lit);
        u.uLit.value = lit;
        u.uPause.value = pause;
        u.uScroll.value = still ? 0 : scrollY;

        // The sheets.
        const box = slot.getBoundingClientRect();
        const onStage = box.width > 0 && run.top < innerHeight && run.bottom > 0;
        const arrive = smooth(innerHeight * 0.75, 0, run.top);
        screens.forEach(({ mesh, shadow, sheet, box: dims }, i) => {
            const d = i - at;
            const show = onStage && d > -1 && d < 3.2;
            mesh.visible = shadow.visible = show;
            if (!show) return;
            const w = box.width, h = (w * 10) / 16;
            dims.set(w, h);
            const later = Math.max(0, d), past = Math.max(0, -d);
            let alpha: number;
            if (still) {
                alpha = clamp(1 - Math.abs(d) * 2.2);
                mesh.position.set(box.left + w / 2 - width / 2, height / 2 - box.top - box.height / 2, 0);
                mesh.rotation.set(0, 0, 0);
            } else {
                alpha = (1 - smooth(0.12, 0.5, past)) * (1 - smooth(2.1, 3.1, later)) * arrive;
                mesh.position.set(
                    box.left + w / 2 - width / 2 + later * w * 0.44 + past * w * 1.15 + mouse.x * -(10 - later * 7),
                    height / 2 - box.top - box.height / 2 + later * h * 0.62 - past * h * 0.22 + mouse.y * (8 - later * 5) - (1 - arrive) * h * 0.35,
                    -later * w * 0.95 + past * camera.position.z * 0.55 - (1 - arrive) * 500,
                );
                mesh.rotation.set(0.03 + mouse.y * 0.05 + (1 - arrive) * 0.6, -0.2 + mouse.x * 0.08 - past * 0.5 + later * 0.05, 0.012 + past * 0.12);
            }
            mesh.scale.set(w, h, 1);
            shadow.position.copy(mesh.position);
            shadow.position.y -= h * 0.07;
            shadow.position.z -= 30;
            shadow.rotation.copy(mesh.rotation);
            shadow.scale.set(w + PAD * 2, h + PAD * 2, 1);
            shadow.renderOrder = 20 - i * 2;
            mesh.renderOrder = 21 - i * 2;
            sheet.uniforms.uAlpha.value = alpha;
            (shadow.material as ShaderMaterial).uniforms.uAlpha.value = alpha * (1 - clamp(later) * 0.5);
            sheet.uniforms.uBend.value = still ? 0 : (past * 1.4 + Math.min(1, later) * 0.5) * w * 0.1 + speed * 40;
            sheet.uniforms.uWave.value = still ? 0 : 3 + Math.abs(speed) * 16;
            sheet.uniforms.uFog.value = clamp(later * 0.2, 0, 0.6);
        });

        renderer.clear();
        renderer.render(behind, camera);
        renderer.render(scene, camera);
        if (head) head.toggleAttribute("data-dark", top < 60);
    };

    const loop = (now: number) => {
        frame = 0;
        const gap = last ? (now - last) / 1000 : 1 / 60;
        last = now;
        const lively = now < busy;
        // Nothing but slow light is moving: half the frames will do.
        if (lively || now - drawn > 30) {
            const dt = Math.min(0.06, drawn ? (now - drawn) / 1000 : 1 / 60);
            drawn = now;
            draw(now, dt);
        }
        // On a slow graphics chip, draw fewer pixels instead of dropping frames.
        if (lively && gap < 0.2) slow = mix(slow, gap, 0.05);
        if (slow > 0.026 && quality > 0.5 && now - born > 4000) { quality *= 0.8; slow = 0.012; size(); }
        if (!document.hidden && !(calm.matches && !lively)) frame = requestAnimationFrame(loop);
        else last = drawn = 0;
    };
    const wake = (ms = 1500) => { busy = Math.max(busy, performance.now() + ms); if (!frame && !document.hidden) frame = requestAnimationFrame(loop); };

    addEventListener("resize", size);
    addEventListener("scroll", () => wake(), { passive: true });
    addEventListener("pointermove", (event) => { if (event.pointerType === "mouse") { aim.set((event.clientX / innerWidth) * 2 - 1, (event.clientY / innerHeight) * 2 - 1); wake(); } }, { passive: true });
    document.addEventListener("visibilitychange", () => wake());
    calm.addEventListener("change", () => wake());
    parts.forEach((item, i) => {
        item.addEventListener("pointerenter", (event) => { if (event.pointerType === "mouse") { picked = i; wake(); } });
        item.addEventListener("pointerleave", () => { picked = -1; wake(); });
    });
    canvas.addEventListener("webglcontextlost", () => document.documentElement.classList.remove("live"));
    size();
    wake(5000);
    canvas.classList.add("ready");
}
