import { Color, ExtrudeGeometry, Group, Mesh, MeshPhysicalMaterial, Shape, Vector2 } from "three";
import { ringSegments } from "../brand/paths";

const TIP = 22; // The thin tip of the crescent, where the day begins.
const DARK = new Color("#5d5f69");
const LIT = new Color("#ffe3b0");
const GLOW = { work: new Color("#ffbd59"), pause: new Color("#e0852f") };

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
    return [...arc([x1, y1], [x2, y2], 100), ...arc([x3, y3], [x4, y4], 66)].map(([x, y]) => new Vector2((x - 100) / 100, (100 - y) / 100));
}

/** The Crescent logo as 24 solid blocks. Radius 1. */
export function makeRing() {
    const group = new Group();
    const blocks = ringSegments.map((_, order) => {
        const points = outline(ringSegments[(TIP + order) % ringSegments.length]);
        const out = points.reduce((sum, p) => sum.add(p), new Vector2()).normalize();
        const geometry = new ExtrudeGeometry(new Shape(points), { depth: 0.3, bevelSize: 0.016, bevelOffset: -0.016, bevelThickness: 0.022, bevelSegments: 4 });
        geometry.translate(0, 0, -0.15);
        const material = new MeshPhysicalMaterial({ color: DARK.clone(), metalness: 1, roughness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.2, emissive: GLOW.work.clone(), emissiveIntensity: 0 });
        const mesh = new Mesh(geometry, material);
        group.add(mesh);
        return { mesh, material, out, light: 0, pop: 0 };
    });

    return {
        group,
        /** `lit` is how much of the day is done, 0 to 1. `part` picks one sixth of the ring, or -1. `built` runs from 0 (scattered) to 1. */
        pose({ lit, part, focus, pause, built, night, ease }: { lit: number; part: number; focus: number; pause: number; built: number; night: number; ease: number }) {
            blocks.forEach((block, order) => {
                const mine = part >= 0 && Math.floor(order / 4) === part ? 1 : 0;
                const day = Math.min(1, Math.max(0, lit * 24 - order));
                block.light += (day * (1 - focus) + mine * focus - block.light) * ease;
                block.pop += (mine * focus - block.pop) * ease;
                const { light, pop, mesh, material, out } = block;
                const t = Math.min(1, Math.max(0, built * 2.1 - (order / 24) * 1.1));
                const away = (1 - t) ** 3;
                mesh.position.set(out.x * (pop * 0.13 + away * 1.7), out.y * (pop * 0.13 + away * 1.7), pop * 0.34 + away * (order % 2 ? 3 : -3));
                mesh.rotation.set(away * 2.4 * out.y, away * -2.4 * out.x, away * 1.2);
                material.color.copy(DARK).lerp(LIT, light * (1 - pause * 0.45));
                material.metalness = 1 - light * 0.8;
                material.emissive.copy(GLOW.work).lerp(GLOW.pause, pause);
                material.emissiveIntensity = light * (0.3 + night * 0.25);
            });
        },
    };
}
