import {
    AmbientLight, BoxGeometry, BufferAttribute, CanvasTexture, Color, CylinderGeometry, DirectionalLight, DoubleSide, ExtrudeGeometry, Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial,
    NeutralToneMapping, PerspectiveCamera, PlaneGeometry, PMREMGenerator, RepeatWrapping, Scene, Shape, Sprite, SpriteMaterial, SRGBColorSpace, TorusGeometry, Vector2, WebGLRenderer,
} from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { ringSegments } from "@/brand/paths";

type Point = { x: number; y: number };
/** Where the moon should hang, in canvas pixels. `r` is the radius of the whole medal. */
export type Target = Point & { r: number };

const GLOW = { work: new Color("#ffe9c4"), break: new Color("#ff9a3d") };
const LIT = new Color("#fff6e6");
const JOINTS = 9;
const TIP = 22; // The thin tip of the crescent, where the day begins.
const RIM = 1.2; // Medal radius when the logo ring has radius 1.

/** Reads a logo segment, which is two arcs, into the outline of a solid block. */
function outline(path: string) {
    const [x1, y1, , , , , , x2, y2, x3, y3, , , , , , x4, y4] = path.match(/-?[\d.]+/g)!.map(Number);
    const arc = (a: number[], b: number[], r: number) => {
        const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
        const chord = Math.hypot(dx, dy);
        const rise = Math.sqrt(r * r - (chord / 2) ** 2);
        const centre = [1, -1].map((side) => [(a[0] + b[0]) / 2 - (side * dy * rise) / chord, (a[1] + b[1]) / 2 + (side * dx * rise) / chord])
            .sort((p, q) => Math.hypot(p[0] - 100, p[1] - 100) - Math.hypot(q[0] - 100, q[1] - 100))[0];
        const from = Math.atan2(a[1] - centre[1], a[0] - centre[0]);
        let turn = Math.atan2(b[1] - centre[1], b[0] - centre[0]) - from;
        if (turn > Math.PI) turn -= 2 * Math.PI;
        if (turn < -Math.PI) turn += 2 * Math.PI;
        return Array.from({ length: 9 }, (_, i) => [centre[0] + r * Math.cos(from + (turn * i) / 8), centre[1] + r * Math.sin(from + (turn * i) / 8)]);
    };
    return new Shape([...arc([x1, y1], [x2, y2], 100), ...arc([x3, y3], [x4, y4], 66)].map(([x, y]) => new Vector2((x - 100) / 100, (100 - y) / 100)));
}

function glow(stops: [number, string][]) {
    const canvas = Object.assign(document.createElement("canvas"), { width: 256, height: 256 });
    const pen = canvas.getContext("2d")!;
    const fill = pen.createRadialGradient(128, 128, 0, 128, 128, 128);
    for (const [at, color] of stops) fill.addColorStop(at, color);
    pen.fillStyle = fill;
    pen.fillRect(0, 0, 256, 256);
    const map = new CanvasTexture(canvas);
    map.colorSpace = SRGBColorSpace;
    return new Sprite(new SpriteMaterial({ map, transparent: true, depthWrite: false, toneMapped: false }));
}

/** The Crescent logo as a solid medal on a lanyard. One world unit is one CSS pixel, so it lines up with the page. */
export function hangMoon(canvas: HTMLCanvasElement, { still, onMove }: { still: boolean; onMove: (at: Target) => void }) {
    const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "low-power" });
    renderer.toneMapping = NeutralToneMapping;
    const scene = new Scene();
    const pmrem = new PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    scene.environment = pmrem.fromScene(room, 0.03).texture;
    room.dispose();
    pmrem.dispose();
    scene.environmentIntensity = 0.55;
    scene.add(new AmbientLight("#ffffff", 0.25));
    const sun = new DirectionalLight("#ffffff", 0.9);
    sun.position.set(-700, 800, 420);
    scene.add(sun);
    const camera = new PerspectiveCamera(8, 1, 100, 20000);

    const chrome = new MeshPhysicalMaterial({ color: "#d5d6dd", metalness: 1, roughness: 0.2, envMapIntensity: 1.8 });
    const medal = new Group();
    const face = new Group();
    medal.add(face);
    const body = new Mesh(new CylinderGeometry(RIM - 0.03, RIM - 0.03, 0.16, 96), new MeshPhysicalMaterial({ color: "#07080b", metalness: 0, roughness: 0.55, specularIntensity: 0.4, clearcoat: 0.15, clearcoatRoughness: 0.4, envMapIntensity: 0.3 }));
    body.rotation.x = Math.PI / 2;
    face.add(body, new Mesh(new TorusGeometry(RIM - 0.03, 0.055, 20, 120), chrome));
    const blocks = ringSegments.map((_, order) => {
        const geometry = new ExtrudeGeometry(outline(ringSegments[(TIP + order) % ringSegments.length]), { depth: 0.13, bevelSize: 0.022, bevelOffset: -0.018, bevelThickness: 0.05, bevelSegments: 5 });
        const material = new MeshPhysicalMaterial({ color: "#4b4e5a", metalness: 1, roughness: 0.38, emissive: "#ffe9c4", emissiveIntensity: 0 });
        const front = new Mesh(geometry, material);
        front.position.z = 0.08;
        const back = new Mesh(geometry, material);
        back.rotation.y = Math.PI;
        back.position.z = -0.08;
        for (const mesh of [front, back]) mesh.scale.set(0.97, 0.97, 1);
        face.add(front, back);
        return material;
    });
    // Clasp: an eye on the medal, a swivel and a crimp that holds both straps.
    const eye = new Mesh(new TorusGeometry(0.1, 0.03, 14, 40), chrome);
    eye.position.y = RIM + 0.08;
    const swivel = new Mesh(new CylinderGeometry(0.045, 0.06, 0.16, 24), chrome);
    swivel.position.y = RIM + 0.24;
    const crimp = new Mesh(new BoxGeometry(0.4, 0.13, 0.09), chrome);
    crimp.position.y = RIM + 0.36;
    medal.add(eye, swivel, crimp);
    const reach = RIM + 0.38;

    const halo = glow([[0, "rgba(255,240,212,.85)"], [0.42, "rgba(255,238,208,.5)"], [0.7, "rgba(255,236,205,.14)"], [1, "rgba(255,236,205,0)"]]);
    const shade = glow([[0, "rgba(16,16,30,.5)"], [0.5, "rgba(16,16,30,.32)"], [1, "rgba(16,16,30,0)"]]);
    scene.add(shade, halo, medal);

    const label = Object.assign(document.createElement("canvas"), { width: 128, height: 1024 });
    const print = new CanvasTexture(label);
    print.colorSpace = SRGBColorSpace;
    print.wrapT = RepeatWrapping;
    print.anisotropy = 8;
    const cloth = new MeshStandardMaterial({ map: print, roughness: 0.75, side: DoubleSide });
    const plain = new MeshStandardMaterial({ roughness: 0.75, side: DoubleSide });
    const straps = [-1, 1].map((side) => {
        const mesh = new Mesh(new PlaneGeometry(1, 1, 1, JOINTS - 2), side > 0 ? cloth : plain);
        mesh.frustumCulled = false;
        scene.add(mesh);
        return { side, mesh };
    });

    let width = 1, height = 1;
    let goal: Target = { x: 0, y: -300, r: 60 };
    const now: Target = { ...goal };
    const joints = Array.from({ length: JOINTS }, () => ({ x: 0, y: 0, px: 0, py: 0 }));
    const bob = joints[JOINTS - 1];
    let held: Point | null = null;
    let twist = 0, spin = still ? 0 : 2.6;
    let done = 0, shown = 0, working = false, resting = false;
    let frame = 0, last = 0, drawn = 0, placed = false, visible = true;

    const lengths = () => {
        const rope = Math.max(10, now.y + 30 - reach * now.r / RIM);
        return joints.map((_, i) => (i === 0 ? 0 : i === JOINTS - 1 ? (reach * now.r) / RIM : rope / (JOINTS - 2)));
    };
    const rest = () => {
        const spans = lengths();
        let y = -30;
        joints.forEach((joint, i) => { y += spans[i]; Object.assign(joint, { x: now.x, px: now.x, y, py: y }); });
    };
    const step = (dt: number) => {
        const ease = still ? 1 : 1 - Math.exp(-dt * 5.5);
        now.x += (goal.x - now.x) * ease;
        now.y += (goal.y - now.y) * ease;
        now.r += (goal.r - now.r) * ease;
        shown += (done - shown) * (still ? 1 : 1 - Math.exp(-dt * 2.2));
        if (still && !held) return rest();
        const spans = lengths();
        for (const joint of joints) {
            const [vx, vy] = [(joint.x - joint.px) * 0.992, (joint.y - joint.py) * 0.992];
            joint.px = joint.x;
            joint.py = joint.y;
            joint.x += vx;
            joint.y += vy + 2600 * dt * dt;
        }
        for (let pass = 0; pass < 24; pass++) {
            joints[0].x = now.x;
            joints[0].y = -30;
            if (held) { bob.x += (held.x - bob.x) * 0.35; bob.y += (held.y - bob.y) * 0.35; }
            for (let i = 1; i < JOINTS; i++) {
                const [a, b] = [joints[i - 1], joints[i]];
                const [dx, dy] = [b.x - a.x, b.y - a.y];
                const far = Math.hypot(dx, dy) || 1;
                // Cloth pulls but never pushes, so it hangs slack instead of crumpling.
                if (far < spans[i] && i < JOINTS - 1) continue;
                const pull = (far - spans[i]) / far;
                // The medal is heavy, so it leads and the cloth follows.
                const give = i === 1 ? 0 : i === JOINTS - 1 ? 0.92 : 0.5;
                a.x += dx * pull * give; a.y += dy * pull * give;
                b.x -= dx * pull * (1 - give); b.y -= dy * pull * (1 - give);
            }
            // The page edges are walls, so the medal is never cut off however hard it is thrown.
            const room = now.r + 8;
            const [x, y] = [Math.min(width - room, Math.max(room, bob.x)), Math.max(Math.min(room, now.y), bob.y)];
            if (x !== bob.x) bob.px = bob.x = x;
            if (y !== bob.y) bob.py = bob.y = y;
        }
        spin += (-twist * 14 - spin * 1.5 + (bob.x - bob.px) * 0.35) * dt;
        twist += spin * dt;
    };
    const draw = (time: number) => {
        const scale = now.r / RIM;
        const clasp = joints[JOINTS - 2];
        const [x, y] = [bob.x - width / 2, height / 2 - bob.y];
        medal.position.set(x, y, 0);
        medal.scale.setScalar(scale);
        medal.rotation.z = Math.atan2(bob.x - clasp.x, bob.y - clasp.y);
        face.rotation.y = twist + (working && !still ? Math.sin(time / 1900) * 0.16 : 0) - 0.12;
        face.rotation.x = -0.05;
        const lit = shown * blocks.length;
        const breath = still ? 0.75 : 0.55 + 0.45 * Math.sin(time / 420);
        blocks.forEach((material, order) => {
            const on = order + 1 <= lit + 1e-6 ? 1 : working && order <= lit ? 0.25 + 0.6 * breath : 0;
            material.emissive.copy(resting ? GLOW.break : GLOW.work);
            material.emissiveIntensity = on * (working ? 0.62 : resting ? 0.5 : 0.4);
            material.color.set("#4b4e5a").lerp(LIT, resting ? on * 0.3 : on);
            material.metalness = 1 - on * 0.75;
        });
        halo.position.set(x, y, -scale * 0.6);
        halo.scale.setScalar(scale * 4.1);
        halo.material.opacity = Math.min(1, 0.1 + shown) * (working ? 0.8 + 0.12 * breath : 0.35);
        shade.position.set(x + scale * 0.16, y - scale * 0.38, -scale);
        shade.scale.setScalar(scale * 3.4);
        const half = Math.max(7, scale * 0.17);
        for (const { side, mesh } of straps) {
            const at = mesh.geometry.attributes.position as BufferAttribute;
            const uv = mesh.geometry.attributes.uv as BufferAttribute;
            for (let i = 0; i < JOINTS - 1; i++) {
                const t = i / (JOINTS - 2);
                const joint = joints[i];
                const cx = joint.x - width / 2 + side * half * 1.7 * (1 - t) ** 1.3;
                // Across the cloth, at a right angle to the way it runs here.
                const [before, after] = [joints[Math.max(0, i - 1)], joints[Math.min(JOINTS - 2, i + 1)]];
                const [rx, ry] = [after.x - before.x, after.y - before.y];
                const run = Math.hypot(rx, ry) || 1;
                const [ax, ay] = [(half * ry) / run, (half * rx) / run];
                at.setXYZ(i * 2, cx - ax, height / 2 - joint.y - ay, side * 2 - 3);
                at.setXYZ(i * 2 + 1, cx + ax, height / 2 - joint.y + ay, side * 2 - 3);
                const v = (now.y * (1 - t)) / (half * 16);
                uv.setY(i * 2, v);
                uv.setY(i * 2 + 1, v);
            }
            at.needsUpdate = uv.needsUpdate = true;
            mesh.geometry.computeVertexNormals();
        }
        renderer.render(scene, camera);
        onMove({ x: bob.x, y: bob.y, r: now.r });
    };
    const loop = (time: number) => {
        frame = 0;
        const gap = last ? Math.min(0.05, (time - last) / 1000) : 1 / 60;
        last = time;
        for (let left = gap; left > 0.0005; left -= 1 / 120) step(Math.min(left, 1 / 120));
        const moving = Math.hypot(bob.x - bob.px, bob.y - bob.py) > 0.012 || Math.abs(spin) > 0.012 || Math.abs(twist) > 0.004 || held || Math.abs(goal.y - now.y) + Math.abs(goal.r - now.r) + Math.abs(goal.x - now.x) > 0.3 || Math.abs(done - shown) > 0.001;
        // At rest there is only a slow glow left to draw, so save the battery.
        if (moving || time - drawn > 40) { drawn = time; draw(time); }
        if (visible && ((moving && !still) || held || (working && !still))) frame = requestAnimationFrame(loop);
        else last = 0;
    };
    const wake = () => { if (!frame && visible) frame = requestAnimationFrame(loop); };
    const watch = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; wake(); });
    watch.observe(canvas);

    return {
        size(w: number, h: number) {
            const shift = w - width;
            [width, height] = [w, h];
            renderer.setPixelRatio(Math.min(2, window.devicePixelRatio, Math.sqrt(4e6 / (w * h))));
            renderer.setSize(w, h, false);
            camera.aspect = w / h;
            camera.position.z = h / 2 / Math.tan((camera.fov * Math.PI) / 360);
            camera.updateProjectionMatrix();
            // The canvas grows from its right edge.
            if (placed) { now.x += shift; for (const joint of joints) { joint.x += shift; joint.px += shift; } draw(performance.now()); }
            wake();
        },
        aim(target: Target) {
            goal = target;
            if (!placed) {
                placed = true;
                Object.assign(now, still ? target : { ...target, y: -target.r * 2 });
                rest();
                if (!still) bob.px += 5;
            }
            wake();
        },
        /** A break leaves the light where it is, as a low amber glow. */
        time(part: number, state: "work" | "break" | null) { done = Math.min(1, Math.max(0, part)); working = state === "work"; resting = state === "break"; wake(); },
        theme(dark: boolean) {
            const pen = label.getContext("2d")!;
            plain.color.set(dark ? "#c9c9d2" : "#0b0b0d");
            pen.fillStyle = dark ? "#e4e4ea" : "#131316";
            pen.fillRect(0, 0, 128, 1024);
            pen.fillStyle = dark ? "#131316" : "#f4f4f7";
            pen.font = `600 62px ${getComputedStyle(document.body).fontFamily}`;
            pen.textAlign = "center";
            pen.textBaseline = "middle";
            pen.save();
            pen.translate(66, 512);
            pen.rotate(Math.PI / 2);
            pen.fillText("Crescent OS", -256, 0);
            pen.fillText("Crescent OS", 256, 0);
            pen.restore();
            print.needsUpdate = true;
            wake();
        },
        hold(at: Point | null) { held = at; wake(); },
        spin() { spin += 13; wake(); },
        stop() {
            watch.disconnect();
            cancelAnimationFrame(frame);
            scene.environment?.dispose();
            scene.traverse((thing) => { if (thing instanceof Mesh) { thing.geometry.dispose(); [thing.material].flat().forEach((material) => material.dispose()); } });
            renderer.dispose();
        },
    };
}
