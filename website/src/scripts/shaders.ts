export const skyVertex = /* glsl */ `
void main() { gl_Position = vec4(position.xy, 1.0, 1.0); }`;

/** Everything behind the page: folded paper in moving daylight, a well cut around the crescent, and hills of night. All distances are CSS pixels from the top left. */
export const skyFragment = /* glsl */ `
uniform vec2 uSize;
uniform float uRatio, uTime, uDay, uNight, uDial, uLit, uGlow, uWell, uScroll, uPause;
uniform vec2 uMouse;
uniform vec3 uRing;

float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * f * (f * (f * 6. - 15.) + 10.);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
// Long folds that run from lower left to upper right.
float folds(vec2 p) {
    p = mat2(.82, -.57, .57, .82) * p;
    vec2 q = vec2(p.x * .55, p.y * 1.9);
    q += .55 * vec2(noise(q * .9 + uTime * .035), noise(q * .8 + 7. - uTime * .028));
    float n = noise(q * 1.25);
    float ridge = 1. - abs(2. * noise(q * vec2(.9, 1.6) + 11.) - 1.);
    return n * .6 + ridge * ridge * .5;
}
void main() {
    vec2 px = vec2(gl_FragCoord.x, uSize.y * uRatio - gl_FragCoord.y) / uRatio;
    float unit = max(uSize.x, uSize.y * .9);
    vec2 p = (px + uMouse * 14.) / unit + vec2(0., uScroll * .16 / unit);

    // Light rakes across the folds and drops towards evening.
    float turn = mix(.5, 2.7, uDay);
    vec2 sun = vec2(cos(turn), -sin(turn));
    float e = .006;
    float h = folds(p * 2.1);
    vec2 slope = vec2(folds((p + vec2(e, 0)) * 2.1) - h, folds((p + vec2(0, e)) * 2.1) - h) / e;
    float lit = clamp(.5 - dot(slope, sun) * .16, 0., 1.);
    vec3 shade = mix(vec3(.835, .84, .885), vec3(.86, .815, .79), smoothstep(.45, 1., uDay));
    vec3 light = mix(vec3(.985, .985, .995), vec3(1., .955, .885), smoothstep(.35, 1., uDay));
    vec3 col = mix(shade, light, smoothstep(.12, .82, lit));
    float morning = (1. - smoothstep(.0, .35, uDay)) * .5 + smoothstep(.55, 1., uDay);
    col = mix(col, vec3(.985, .855, .68), morning * .3 * smoothstep(.55, .95, lit) * smoothstep(.2, 1., noise(p * 1.7 + 3.)));

    // Night: four hills of dark paper, each a little nearer.
    float cover = 0.;
    for (int i = 0; i < 4; i++) {
        float n = float(i);
        float far = 3. - n;
        float reach = uSize.x * (1.35 - n * .12) + 500.;
        float x = px.x - uSize.x * (.5 + (mod(n, 2.) < .5 ? .3 : -.24) * (1. - n * .18)) + uMouse.x * (6. + n * 9.);
        float top = uNight - (70. + far * 62.) * clamp(.55 + uNight / uSize.y * .7, .4, 1.4) - 90. * smoothstep(0., .25, uNight / uSize.y) - uSize.x * .05;
        float d = px.y - (top + reach - sqrt(max(reach * reach - x * x, 0.)));
        float in_ = smoothstep(-.6, .6, d);
        col *= 1. - (1. - in_) * (n < .5 ? .3 : .5) * exp(min(d, 0.) / (26. + 14. * n));
        vec3 paper = mix(vec3(.36, .365, .47), vec3(.06, .063, .082), pow(n / 3., .7));
        paper += vec3(.95, .6, .28) * (.3 * exp(-max(d, 0.) / 16.) + .1 * exp(-max(d, 0.) / 90.)) * (1. - n * .12);
        paper += .2 * exp(-max(d, 0.) / 1.3);
        paper += (lit - .5) * .035;
        col = mix(col, paper, in_);
        cover = max(cover, in_);
    }

    // A round well of stacked paper, with the crescent hanging inside it.
    vec2 to = px - uRing.xy;
    vec2 low = normalize(vec2(sun.x, sun.y - .35));
    if (uWell > .001) for (int i = 3; i >= 0; i--) {
        float n = float(i);
        float size = uRing.z * (1.2 + .37 * n) * mix(1.5, 1., uWell);
        vec2 at = to - uMouse * (3. - n) * -7. - vec2(0., (3. - n) * 3.);
        float edge = size - length(at) + (noise(at / uRing.z * 1.1 + n * 9.) - .5) * uRing.z * .05;
        float in_ = smoothstep(-.7, .7, edge) * uWell;
        float side = .5 + .5 * dot(normalize(at + .001), low);
        float drop = exp(-max(edge, 0.) / (uRing.z * (.05 + .13 * side)));
        col *= 1. - in_ * (mix(.055, .12, cover) + drop * mix(.1, .3, side) * mix(1., 1.6, cover));
        col += (1. - in_) * uWell * exp(min(edge, 0.) / 1.2) * mix(.12, .07, cover);
    }
    float away = length(to) / uRing.z;
    vec3 lamp = mix(vec3(1., .82, .55), vec3(.95, .56, .22), uPause);
    col = mix(col, lamp, uGlow * mix(.5, .34, cover) * exp(-away * away * mix(1.1, .75, cover)));

    // The dial: a tick for every five minutes of the working day, lit up to now.
    if (uDial > .001) {
        float a = fract(atan(to.y, to.x) / 6.28318 + .1);
        float ticks = uRing.z < 90. ? 48. : 96.;
        float k = floor(a * ticks);
        float gap = abs(fract(a * ticks) - .5) / ticks * 6.28318 * length(to);
        float big = mod(k, ticks / 8.) < .5 ? 1. : 0.;
        float r = length(to) - uRing.z * 1.12;
        float mark = (1. - smoothstep(.55, 1.25, gap)) * smoothstep(-.7, .7, r) * (1. - smoothstep(-.7, .7, r - 5. - big * 5.));
        float on = step(a, uLit);
        col = mix(col, mix(mix(vec3(.45, .46, .53), vec3(.6), cover), vec3(.8, .47, .12), on), mark * uDial);
    }

    float grain = hash(px * uRatio + 3.) - .5;
    col += grain * mix(.022, .016, cover);
    gl_FragColor = vec4(col, 1.);
}`;

export const screenVertex = /* glsl */ `
uniform float uBend, uWave, uTime;
varying vec2 vUv;
void main() {
    vUv = uv;
    vec3 p = position;
    float x = uv.x - .5;
    // Paper that bows as it travels.
    p.z += uBend * (x * x * 4. - .4) + uWave * sin(uv.x * 5. + uv.y * 2. + uTime * 1.4) * .5;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
}`;

export const screenFragment = /* glsl */ `
uniform sampler2D uMap;
uniform vec2 uBox, uMouse;
uniform float uAlpha, uFog, uReady;
varying vec2 vUv;
float card(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
void main() {
    float d = card((vUv - .5) * uBox, uBox * .5, uBox.x * .018);
    float w = fwidth(d);
    vec3 col = mix(vec3(.93, .93, .95), texture2D(uMap, vUv).rgb, uReady);
    float sheen = vUv.x * .8 + vUv.y * .6 - .7 - uMouse.x * .5;
    col += .05 * exp(-sheen * sheen * 22.);
    col = mix(col, vec3(1.), (1. - smoothstep(0., w * 1.6, abs(d + w))) * .55);
    col = mix(col, vec3(.93, .925, .94), uFog);
    gl_FragColor = vec4(col, uAlpha * (1. - smoothstep(-w, 0., d)));
}`;

export const shadowFragment = /* glsl */ `
uniform vec2 uBox;
uniform float uAlpha, uPad;
varying vec2 vUv;
void main() {
    vec2 p = (vUv - .5) * (uBox + uPad * 2.);
    vec2 q = abs(p) - uBox * .5 + uPad * .55;
    float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.);
    float s = 1. - smoothstep(0., uPad * 1.3, d);
    gl_FragColor = vec4(.09, .09, .16, s * s * .42 * uAlpha);
}`;
