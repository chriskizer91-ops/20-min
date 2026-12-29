// fx-trails.js: long thin things that hang in the air. The vapour behind every shot (worked out from how it was fired,
// so it costs nothing once it's born), and ribbons that follow a moving point: the yards' vapour and the Surge's wake.
import * as THREE from 'three';
import { fxMaterial, PREMUL, batch } from './fx.js';

// how far behind its real place a shot is drawn: the guns of a broadside go off one after another along the hull (the
// real shots all leave at once), and each shot has caught up with itself half a second later
export const lagOf = (t, late) => { if (!late) return 0; const k = Math.min(1, Math.max(0, (t - late) / 0.4)); return late * (1 - k * k * (3 - 2 * k)); };

const G = 9.8 * 0.15; // a shot's slow fall (guns.js)
export function makeTrails(fx, max = 320) {
  const seg = 72, pos = new Float32Array((seg + 1) * 2 * 3), idx = [];
  for (let i = 0; i <= seg; i++) for (const s of [0, 1]) { pos[(i * 2 + s) * 3] = s * 2 - 1; pos[(i * 2 + s) * 3 + 1] = i / seg; }
  for (let i = 0; i < seg; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  const shape = new THREE.BufferGeometry(); shape.setAttribute('position', new THREE.BufferAttribute(pos, 3)); shape.setIndex(idx);
  const mat = fxMaterial({
    ...PREMUL, side: THREE.DoubleSide,
    vertexShader: `
      attribute vec4 iP, iV, iC, iS; // from + born; speed + when it ended; colour + size; how late it's drawn, -, -, -
      varying vec4 vT, vAir; varying vec3 vCol; varying float vSide;
      vec3 way(float t) { return iP.xyz + iV.xyz * t - vec3(0.0, ${(G / 2).toFixed(4)} * t * t, 0.0); }
      float lag(float t) { return iS.x * (1.0 - smoothstep(0.0, 1.0, clamp((t - iS.x) / 0.4, 0.0, 1.0))); }
      void main() {
        const float LAST = 1.25; float end = min(uFxTime, iV.w), first = max(iP.w + iS.x, uFxTime - LAST);
        if (iC.w <= 0.0 || end <= first) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
        float s = position.y, when = mix(end, first, s), age = uFxTime - when, t = when - iP.w;
        vec3 w = way(t - lag(t)), v = normalize(iV.xyz), to = normalize(uCamPos - w), sd = cross(v, to); float sl = length(sd); sd = sl > 1e-3 ? sd / sl : vec3(1.0, 0.0, 0.0);
        float far = t * length(iV.xyz) + iP.w * 31.0, grow = age * age;
        // it wanders and curls as it ages
        vec3 up = cross(sd, v); w += (sd * (sin(far * 0.11) + 0.6 * sin(far * 0.27 + 2.0)) + up * (cos(far * 0.13 + 1.0) + 0.6 * sin(far * 0.23))) * min(grow, 1.0) * 0.55 * iC.w + uWind * age;
        float dist = distance(uCamPos, w), px = 2.0 * dist / (projectionMatrix[1][1] * uRes.y), wid = (0.16 + 1.05 * age) * iC.w, thin = max(wid, px * 1.2);
        w += sd * position.x * thin; vSide = position.x;
        float k = 1.0 - age / LAST; vT = vec4(far, age, k * k * wid / thin * smoothstep(4.0, 40.0, dist), iC.w); vCol = iC.rgb; vAir = airTo(w); vAir.a *= 1.0; vAir.rgb *= 1.0;
        gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
      }`,
    fragmentShader: `
      varying vec4 vT, vAir; varying vec3 vCol; varying float vSide;
      void main() {
        // two threads twisting round each other, that come apart
        float open = min(vT.y * 1.6, 1.0), n = n21(vec2(vT.x * 0.22, vT.y * 2.0)) - 0.5, tw = vT.x * 0.32 + n * 3.0;
        float a1 = (vSide - (sin(tw) * 0.42 + n * 0.5) * open) / 0.34, a2 = (vSide - (sin(tw + 2.6) * 0.5 - n * 0.4) * open) / 0.24;
        float edge = max(1.0 - vSide * vSide, 0.0), body = (exp(-a1 * a1) + 0.7 * exp(-a2 * a2)) * edge;
        body *= mix(1.0, 0.35 + 1.1 * n21(vec2(vT.x * 0.6, vSide * 2.0 + vT.y)), open);
        float a = clamp(body * 0.24 * vT.z, 0.0, 0.8);
        float hot = exp(-vT.y * 16.0), warm = exp(-vT.y * 4.0);
        vec3 c = (uSunCol * 0.24 + uAmbUp * 0.6 + uHorizon * 0.2) * a; c += vCol * (hot * 2.4 + warm * 0.12) * body * vT.z;
        float k = cloudVeil(gl_FragCoord.xy / uRes, 1.0 / gl_FragCoord.w) * mix(1.0, softEdge(0.4), uSoft);
        gl_FragColor = vec4(c * vAir.a + vAir.rgb * a, a) * k;
        #include <colorspace_fragment>
      }`,
  });
  const B = batch(shape, ['iP', 'iV', 'iC', 'iS'], max), mesh = new THREE.Mesh(B.g, mat); mesh.frustumCulled = false; mesh.layers.set(1); mesh.renderOrder = 2; mesh.name = 'fx-trails'; fx.scene.add(mesh);
  const until = new Float64Array(max).fill(-9), D = B.data, dirty = () => { for (const n in D) D[n].needsUpdate = true; };
  let next = 0, last = 0;
  fx.also.push(() => { mesh.visible = last > fx.now - 1.3; B.g.instanceCount = mesh.visible ? max : 0; });
  fx.cleared.push(() => { for (const n in D) D[n].array.fill(0); dirty(); last = 0; });
  return {
    // a shot leaves p at v, for `life` seconds at most: the number to end it by
    add(p, v, life, color, size, late) {
      const i = next; next = (next + 1) % max; const o = i * 4, t = fx.now, P = D.iP.array, W = D.iV.array, C = D.iC.array;
      P[o] = p.x; P[o + 1] = p.y; P[o + 2] = p.z; P[o + 3] = t; W[o] = v.x; W[o + 1] = v.y; W[o + 2] = v.z; W[o + 3] = t + life;
      C[o] = color[0]; C[o + 1] = color[1]; C[o + 2] = color[2]; C[o + 3] = size; D.iS.array[o] = late; last = Math.max(last, t + life); until[i] = t + life; dirty(); return i;
    },
    end(i) { if (i != null && until[i] > fx.now) { until[i] = fx.now; D.iV.array[i * 4 + 3] = fx.now; D.iV.needsUpdate = true; } },
    mesh,
  };
}

// Ribbons: up to `many` of them, each remembering where its point has been. follow(n, p, strength, width, color, glow) once a step
export function makeRibbons(fx, many = 20, long = 44, every = 0.05) {
  const nv = many * long * 2, P = new Float32Array(nv * 4), T = new Float32Array(nv * 4), C = new Float32Array(nv * 4), idx = [];
  for (let r = 0; r < many; r++) for (let i = 0; i < long - 1; i++) { const a = (r * long + i) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const g = new THREE.BufferGeometry(), attr = (n, a) => { const b = new THREE.BufferAttribute(a, 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, b); return b; };
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nv * 3), 3)); // three.js wants one; not used
  const aP = attr('aP', P), aT = attr('aT', T), aC = attr('aC', C); g.setIndex(idx);
  const mat = fxMaterial({
    ...PREMUL, side: THREE.DoubleSide,
    vertexShader: `
      attribute vec4 aP, aT, aC; // where + when; which way + width (its sign: which edge); colour + strength
      varying vec4 vA, vC, vAir;
      void main() {
        float age = uFxTime - aP.w, sd = sign(aT.w), wid = abs(aT.w); vec3 w = aP.xyz + uWind * age * 0.6;
        vec3 to = uCamPos - w; float dist = length(to); vec3 s = cross(aT.xyz, to / dist); float sl = length(s); s = sl > 1e-3 ? s / sl : vec3(0.0);
        float px = 2.0 * dist / (projectionMatrix[1][1] * uRes.y), ww = wid * (0.35 + age * 0.9), th = max(ww, px); w += s * sd * th;
        w.y += sin(aP.w * 9.0 + aP.x * 0.2) * age * age * 0.12;
        vA = vec4(sd, age, aP.w * 14.0, ww / th * smoothstep(6.0, 45.0, dist)); vC = aC; vAir = airTo(w); gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
      }`,
    fragmentShader: `
      varying vec4 vA, vC, vAir;
      void main() {
        float glow = max(vC.r, max(vC.g, vC.b)), n = n21(vec2(vA.z, vA.x * 1.5 + 3.0)), e = max(1.0 - vA.x * vA.x, 0.0), m = n21(vec2(vA.z * 0.45 + 7.0, vA.x * 3.0 + vA.y));
        float a = e * e * (0.35 + 0.95 * n * (0.4 + m)) * vC.a * vA.w, k = cloudVeil(gl_FragCoord.xy / uRes, 1.0 / gl_FragCoord.w) * mix(1.0, softEdge(0.5), uSoft);
        vec3 c = (uSunCol * 0.26 + uAmbUp * 0.7 + uHorizon * 0.25) * a * step(glow, 0.0) + vC.rgb * a * (0.45 + 1.1 * m * e * e * e * e); if (glow > 0.0) a *= 0.12;
        gl_FragColor = vec4(c * vAir.a + vAir.rgb * a, a) * k;
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.layers.set(1); mesh.renderOrder = 2; mesh.visible = false; mesh.name = 'fx-ribbons'; fx.scene.add(mesh);
  const H = Array.from({ length: many }, () => ({ n: 0, p: new Float32Array(long * 9), t: 0, used: -9, live: 0 })), tmp = new THREE.Vector3();
  function push(h, p, k, w, c) { h.p.copyWithin(9, 0, (long - 1) * 9); h.p.set([p.x, p.y, p.z, fx.now, k, w, c[0], c[1], c[2]], 0); h.n = Math.min(long, h.n + 1); }
  let any = false;
  const api = {
    mesh, life: (long - 2) * every,
    follow(i, p, strength, width, color = [0, 0, 0]) {
      const h = H[i]; if (fx.now - h.used > 0.3) { h.n = 0; } h.used = fx.now; if (strength > 0) h.live = fx.now;
      if (!h.n || fx.now - h.t >= every) { if (h.n) push(h, p, strength, width, color); else { push(h, p, 0, width, color); push(h, p, strength, width, color); } h.t = fx.now; }
      else { h.p[0] = p.x; h.p[1] = p.y; h.p[2] = p.z; h.p[3] = fx.now; h.p[4] = strength; h.p[5] = width; h.p[6] = color[0]; h.p[7] = color[1]; h.p[8] = color[2]; }
      any = true;
    },
    // lay them out (once a step, after every follow)
    lay() {
      if (!any) { mesh.visible = false; return; } let on = false; const life = api.life;
      for (let r = 0; r < many; r++) {
        const h = H[r], gone = fx.now - h.live > life; if (!gone) on = true;
        for (let i = 0; i < long; i++) {
          const o = (r * long + i) * 8, j = Math.min(i, Math.max(0, h.n - 1)) * 9, a = Math.max(0, j - 9), b = Math.min(Math.max(0, h.n - 1) * 9, j + 9), q = h.p;
          tmp.set(q[a] - q[b], q[a + 1] - q[b + 1], q[a + 2] - q[b + 2]); const l = tmp.length(); if (l > 1e-4) tmp.divideScalar(l); else tmp.set(0, 0, 1);
          const age = fx.now - q[j + 3], k = gone || h.n < 2 ? 0 : Math.max(0, 1 - age / life);
          for (const s of [0, 1]) { const m = o + s * 4; P[m] = q[j]; P[m + 1] = q[j + 1]; P[m + 2] = q[j + 2]; P[m + 3] = q[j + 3]; T[m] = tmp.x; T[m + 1] = tmp.y; T[m + 2] = tmp.z; T[m + 3] = (s ? 1 : -1) * Math.max(0.01, q[j + 5]); C[m] = q[j + 6]; C[m + 1] = q[j + 7]; C[m + 2] = q[j + 8]; C[m + 3] = q[j + 4] * k * k * Math.min(1, i / 1.5 + 0.25); }
        }
      }
      mesh.visible = on; any = on; if (on) aP.needsUpdate = aT.needsUpdate = aC.needsUpdate = true;
    },
  };
  fx.cleared.push(() => { for (const h of H) { h.n = 0; h.live = -9; } mesh.visible = false; any = false; });
  return api;
}
