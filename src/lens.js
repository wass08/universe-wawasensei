import * as THREE from 'three/webgpu';
import {
  Fn, If, Loop, abs, clamp, cos, dot, exp, float, floor, fract, int, length, max, min, mix, normalize, pow, renderOutput, screenCoordinate, screenUV, sin, smoothstep, sqrt, step, texture, texture3D, vec2, vec3, vec4,
} from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { U } from './uniforms.js';

const ign = add => fract(fract(dot(screenCoordinate.xy.add(U.frame.mul(add)), vec2(0.06711056, 0.00583715))).mul(52.9829189));

function quad(node) {
  const m = new THREE.NodeMaterial();
  m.fragmentNode = node; m.depthTest = m.depthWrite = false;
  return new THREE.QuadMesh(m);
}

// Depth of field. Alpha holds the distance to the camera; blur grows with |1/focus - 1/distance|, as in a real lens.
export function defocus(source) {
  const px = () => U.res.y.div(1080), circle = d => abs(float(1).div(U.focus).sub(float(1).div(max(d, 0.02)))).mul(U.aperture).mul(px()).min(px().mul(34));
  return quad(Fn(() => {
    const here = texture(source, screenUV).toVar(), mine = circle(here.a).toVar();
    // First see how far any blur reaches here, then spend every sample inside that radius.
    const reachMax = mine.toVar();
    for (const [r, n] of [[8, 6], [18, 8], [31, 10]]) for (let i = 0; i < n; i++) {
      const a = (i + r) / n * 6.2832, s = circle(texture(source, screenUV.add(vec2(Math.cos(a), Math.sin(a)).mul(px().mul(r)).div(U.res))).level(0).a);
      reachMax.assign(max(reachMax, s.mul(step(px().mul(r * 0.7), s))));
    }
    const R = reachMax.add(1).toVar();
    const sum = vec4(here.rgb, 1).toVar(), N = 44, turn = ign(0).mul(6.2832).toVar();
    If(reachMax.lessThan(0.6), () => { sum.mulAssign(1); }).Else(() => { Loop(N, ({ i }) => {
      const k = float(i).add(0.5).div(N), r = sqrt(k).mul(R).toVar(), a = float(i).mul(2.39996).add(turn);
      const uv = screenUV.add(vec2(cos(a), sin(a)).mul(r).div(U.res));
      const s = texture(source, uv).level(0).toVar(), theirs = circle(s.a).toVar();
      // A sample reaches this pixel if its own circle is big enough; what is behind never bleeds over what is sharp.
      const reach = mix(theirs, min(theirs, mine), step(here.a, s.a));
      const w = smoothstep(r.sub(1.5), r.add(0.5), reach).div(max(reach.mul(reach), 1)).mul(max(mine.mul(mine), 1).min(900)).min(4);
      sum.addAssign(vec4(min(s.rgb, vec3(24)), 1).mul(w));
    }); });
    return vec4(sum.rgb.div(sum.a), here.a);
  })());
}

// Motion blur from the camera's own movement: per-pixel with depth in the city, a pure zoom elsewhere.
export function shutter(source, depth) {
  return quad(Fn(() => {
    const here = texture(source, screenUV).toVar(), ndc = screenUV.sub(0.5).mul(vec2(2, -2)).toVar();
    const move = vec2(0).toVar();
    if (depth) {
      const z = max(here.a, 0.02), p = vec3(ndc.div(U.proj), -1).mul(z), q = U.reproject.mul(vec4(p, 1)).xyz.toVar();
      move.assign(ndc.sub(q.xy.mul(U.proj).div(max(q.z.negate(), 0.01))).mul(vec2(0.5, -0.5)));
    } else move.assign(screenUV.sub(0.5).mul(U.zoom));
    // A shorter shutter keeps the floor lines legible in the fast aerial.
    if (depth) move.mulAssign(mix(0.47, 1, smoothstep(12.55, 13.15, U.time)));
    move.mulAssign(U.blur);
    const l = length(move.mul(vec2(U.res.x.div(U.res.y), 1))).toVar();
    move.mulAssign(min(float(0.11).div(max(l, 0.0001)), 1));
    const sum = here.rgb.toVar();
    If(l.greaterThan(0.0008), () => {
      const N = 26, j = ign(5.588).sub(0.5).toVar();
      sum.assign(vec3(0));
      Loop(N, ({ i }) => { sum.addAssign(texture(source, screenUV.add(move.mul(float(i).add(0.5).add(j).div(N).sub(0.5)))).level(0).rgb); });
      sum.divAssign(N);
    });
    return vec4(sum, 1);
  })());
}

// The half-resolution gas target is free during the fall. Alpha is transmission.
export function clouds(noise, N) {
  return quad(Fn(() => {
    const at = screenUV.sub(0.5).mul(vec2(U.res.x.div(U.res.y), 1));
    const col = vec3(0).toVar(), T = float(1).toVar();
    If(U.cloud.greaterThan(0.001), () => {
      const j = ign(5.588).toVar();
      // March a fixed layer. Its front passes the eye faster than its back.
      const phase = U.cloudPhase.mul(0.94).toVar(), start = max(0.13, phase.add(0.18)).toVar();
      const span = max(0.12, float(1.03).sub(start)).toVar();
      const centre = exp(dot(at, at).mul(-3.8)).toVar();
      const gap = centre.mul(smoothstep(0.06, 0.53, phase)).mul(0.27);
      const cover = mix(U.cloud, sqrt(U.cloud), smoothstep(0, 0.3, phase.negate()));
      const edge = cover.mul(-0.38).add(0.82).add(gap).toVar();
      const optical = span.mul(smoothstep(0, 0.18, U.cloud)).mul(-15 / N).toVar();
      Loop(N, ({ i }) => {
        const z = float(i).add(j).mul(span).div(N).add(start).toVar(), s = z.sub(phase).toVar();
        const w = at.mul(s.mul(1.37)).add(vec2(0.08, -0.04)).toVar();
        const p = vec3(w.x.mul(0.8).add(w.y.mul(0.6)).add(z.mul(0.31)), w.y.mul(0.8).sub(w.x.mul(0.6)).add(z.mul(0.17)), z.add(w.x.mul(0.23))).toVar();
        const big = texture3D(noise, p).level(0).toVar(), fine = texture3D(noise, p.mul(3.42).add(0.31)).level(0).toVar();
        const n = big.r.mul(0.62).add(fine.g.mul(0.2)).add(fine.r.mul(0.17)).toVar();
        const den = smoothstep(edge, edge.add(0.15), n).toVar();
        const below = texture3D(noise, p.add(vec3(0.052, -0.027, 0.095))).level(0).r;
        const through = smoothstep(0.015, 0.24, n.sub(below)).toVar();
        const silver = smoothstep(0.16, 0.68, big.g.mul(fine.r).add(fine.b.mul(0.19)));
        const blue = mix(vec3(0.004, 0.008, 0.02), vec3(0.072, 0.104, 0.158), silver);
        const amber = vec3(0.98, 0.47, 0.17).mul(centre.mul(0.78).add(0.16)).mul(through).mul(z.mul(0.83).add(0.17));
        const light = blue.add(amber);
        const a = exp(den.mul(optical)).oneMinus().toVar();
        col.addAssign(light.mul(a).mul(T)); T.mulAssign(a.oneMinus());
      });
      // Zero transmission at the cut, including between wisps.
      const shut = smoothstep(0.985, 0.9995, U.cloud).toVar();
      const core = texture3D(noise, vec3(at.mul(0.95), phase.add(0.4))).level(0);
      col.addAssign(mix(vec3(0.012, 0.02, 0.04), vec3(0.24, 0.13, 0.07), smoothstep(0.38, 0.7, core.r.mul(0.6).add(core.g.mul(0.3)).add(centre.mul(0.12)))).mul(T).mul(shut)); T.mulAssign(shut.oneMinus());
    });
    return vec4(col, T);
  })());
}

// Everything between the light and the file: veils, bloom, exposure, tone, grain.
export function develop(renderer, source, gasSource) {
  const sharp = texture(source, screenUV);
  // The half-resolution target holds the plasma, then the nebula, then the clouds.
  const taps = [-1, 0, 1].flatMap(x => [-1, 0, 1].map(y => texture(gasSource, screenUV.add(vec2(x, y).mul(2).div(U.res)))));
  // A flat 3x3 average hides the marching dither of the plasma and the clouds. The nebula has none and gets a lighter filter.
  const inClouds = step(0.001, U.cloud).toVar(), flat = taps.reduce((a, b) => a.add(b)).div(9).toVar();
  const light = taps.map((t, i) => t.mul([1, 2, 1, 2, 4, 2, 1, 2, 1][i])).reduce((a, b) => a.add(b)).div(16).mul(0.45).add(taps[4].mul(0.55));
  const fog = mix(flat, light, smoothstep(1.22, 1.8, U.u).mul(inClouds.oneMinus())).toVar();
  // Its alpha is transmission: clouds hide the city, dust hides the star clusters behind it.
  const image = sharp.rgb.mul(mix(1, fog.a, max(inClouds, U.mist.mul(0.64)))).add(fog.rgb);
  const at = screenUV.sub(0.5).mul(vec2(U.res.x.div(U.res.y), 1));
  // The star that fills the lens.
  const d = length(at.sub(U.sun.xy.mul(vec2(1, -1)))), S = U.sun.z;
  const star = min(pow(S.div(d.add(S.mul(0.12))), 2.2), 16).mul(smoothstep(0, 0.004, S)).mul(vec3(1, 0.8, 0.58)).mul(0.62);
  const scene = image.add(star).toVar();

  const color = vec4(scene, 1), glow = bloom(color, 0.3, 0.62, 0.75).rgb, glowLuma = dot(glow, vec3(0.2126, 0.7152, 0.0722));
  // Highlights bleed like on film: the faint outer glow is warmer than its source, and blacks stay black.
  const halation = mix(vec3(1.1, 0.62, 0.36), vec3(1, 0.97, 0.94), smoothstep(0.03, 0.4, glowLuma)).mul(smoothstep(0.002, 0.05, glowLuma));
  // The flash opens the exposure and veils the frame from the centre out.
  const far = length(screenUV.sub(0.5).mul(vec2(1, U.res.y.div(U.res.x))));
  const veil = exp(vec3(2.1, 2.5, 3).mul(far).mul(U.flash.oneMinus().mul(3).add(1)).negate()).mul(U.flash).mul(3.6);
  const lit = scene.add(glow.mul(halation)).mul(U.flash.mul(1.6).add(1)).add(veil);
  const edge = smoothstep(0.95, 0.35, length(screenUV.sub(0.5)));
  const graded = renderOutput(vec4(lit.mul(U.exposure).mul(edge.mul(0.35).add(0.65)), 1));
  // Film grain, which also hides banding in the dark gradients.
  const hash = k => {
    const p = fract(vec3(screenCoordinate.xyx).add(U.frame.mul(k)).mul(0.1031)).toVar();
    const q = p.add(dot(p, p.yzx.add(33.33))).toVar();
    return fract(q.x.add(q.y).mul(q.z));
  };
  const luma = dot(graded.rgb, vec3(0.3333));
  const grain = hash(1.37).add(hash(2.11)).sub(1).mul(mix(0.012, 0.03, luma)).mul(U.grain).mul(smoothstep(0, 0.004, luma));
  const pipeline = new THREE.RenderPipeline(renderer);
  pipeline.outputColorTransform = false;
  pipeline.outputNode = vec4(graded.rgb.add(grain), 1);
  return pipeline;
}
