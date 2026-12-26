"use client";

import { useEffect, useRef } from "react";
import { type Light, light, recipe } from "@/brand/light";
import { cx } from "@/utils/cx";

const frag = `precision highp float;uniform vec2 r;uniform float seed,time;uniform vec3 c[6];
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*n(p);p=mat2(1.6,1.2,-1.2,1.6)*p+7.3;a*=.48;}return s;}
vec3 pal(float t){t=clamp(t,0.,.9999)*5.;vec3 o=c[0];for(int i=0;i<5;i++){o=mix(o,c[i+1],smoothstep(0.,1.,t-float(i)));}return o;}
void main(){vec2 u=gl_FragCoord.xy/r.y;float a=-.72;vec2 q=mat2(cos(a),-sin(a),sin(a),cos(a))*(u+seed);
q.y+=.18*fbm(q*vec2(.7,1.6)+seed+vec2(0.,time*.05));q.x-=time*.035;
float s=fbm(vec2(q.x*.45,q.y*4.2)+seed),f=fbm(vec2(q.x*.7,q.y*13.)+seed*2.);
float t=smoothstep(.2,.8,s*.8+f*.2),sh=smoothstep(.15,.75,fbm(vec2(q.x*.6,q.y*7.)+seed+4.));
vec3 o=pal(t)*mix(.62,1.12,sh)+.10*pow(sh,6.)+(h(gl_FragCoord.xy)-.5)*.018;gl_FragColor=vec4(o,1.);}`;

/** The artwork, slowly flowing. The still picture stays underneath for anyone without WebGL or who prefers less motion. */
export function LiveLight({ art, className }: { art: Light; className?: string }) {
    const ref = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
        const canvas = Object.assign(document.createElement("canvas"), { width: 640, height: 480, className: "size-full object-cover opacity-0 transition-opacity duration-700" });
        const gl = canvas.getContext("webgl", { alpha: false, antialias: false, powerPreference: "low-power" });
        if (!gl) return;
        const program = gl.createProgram()!;
        for (const [type, source] of [[gl.VERTEX_SHADER, "attribute vec2 p;void main(){gl_Position=vec4(p,0,1);}"], [gl.FRAGMENT_SHADER, frag]] as const) {
            const shader = gl.createShader(type)!;
            gl.shaderSource(shader, source);
            gl.compileShader(shader);
            gl.attachShader(program, shader);
        }
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
        ref.current!.append(canvas);
        gl.useProgram(program);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
        const at = gl.getAttribLocation(program, "p");
        gl.enableVertexAttribArray(at);
        gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
        const uniform = (name: string) => gl.getUniformLocation(program, name);
        gl.uniform2f(uniform("r"), canvas.width, canvas.height);
        gl.uniform1f(uniform("seed"), recipe[art].seed);
        gl.uniform3fv(uniform("c"), recipe[art].colors.split(" ").flatMap((hex) => hex.match(/../g)!.map((part) => parseInt(part, 16) / 255)));
        const time = uniform("time");

        let frame = 0, last = 0, clock = 0, visible = true;
        const draw = (now: number) => {
            frame = visible ? requestAnimationFrame(draw) : 0;
            if (now - last < 45) return;
            clock += Math.min(now - last, 100) / 1000;
            last = now;
            gl.uniform1f(time, clock);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
            canvas.style.opacity = "1";
        };
        const watch = new IntersectionObserver(([entry]) => {
            visible = entry.isIntersecting;
            if (visible && !frame) frame = requestAnimationFrame(draw);
        });
        watch.observe(canvas);
        return () => { watch.disconnect(); cancelAnimationFrame(frame); canvas.remove(); gl.getExtension("WEBGL_lose_context")?.loseContext(); };
    }, [art]);
    return <div ref={ref} aria-hidden="true" className={cx("overflow-hidden bg-cover bg-center", className)} style={{ backgroundImage: `url(${light[art].src})` }} />;
}
