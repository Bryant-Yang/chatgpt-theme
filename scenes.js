// WGSL scenes from Warm Atelier (MIT, see LICENSE.warm-atelier).
  // Keep the frame budget and the three shaders on the same animation clock.
  const tideMeteor = {period:5.4, fraction:0.28, tidalRate:0.55, tidalOffset:1.8};
  function tideMeteorActive(scene, time) {
    const {period, fraction, tidalRate, tidalOffset} = tideMeteor;
    let phase;
    if (scene==='tidal') phase = (time*tidalRate+tidalOffset)%period;
    else if (scene==='cosmic') phase = time%(period/2);
    else if (scene==='dune') phase = time%period;
    else return false;
    return phase <= period*fraction;
  }

  const WGSL_COMMON = /* wgsl */ `
    struct Uniforms {
      resolution: vec2f,
      mouse: vec2f,
      time: f32,
      fxFlag: f32,
      aiBusy: f32,
      dayTime: f32,
      extra0: f32,
      extra1: f32,
      extra2: f32,
      extra3: f32,
    };

    @group(0) @binding(0) var<uniform> u: Uniforms;

    struct VsOut {
      @builtin(position) pos: vec4f,
      @location(0) uv: vec2f,
    };

    @vertex
    fn vs(@builtin(vertex_index) idx: u32) -> VsOut {
      var positions = array<vec2f, 3>(
        vec2f(-1.0, -1.0),
        vec2f( 3.0, -1.0),
        vec2f(-1.0,  3.0)
      );
      var out: VsOut;
      let p = positions[idx];
      out.pos = vec4f(p, 0.0, 1.0);
      out.uv = p * 0.5 + 0.5;
      return out;
    }

    fn hash11(p_in: f32) -> f32 {
      var p = fract(p_in * 0.1031);
      p *= p + 33.33;
      p *= p + p;
      return fract(p);
    }

    fn hash21(p_in: vec2f) -> f32 {
      var p = fract(p_in * vec2f(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }

    fn hash22(p_in: vec2f) -> vec2f {
      let n = vec3f(p_in.x, p_in.y, p_in.x + p_in.y);
      var p3 = fract(n * vec3f(0.1031, 0.1030, 0.0973));
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.xx + p3.yz) * p3.zy);
    }

    fn noise(p: vec2f) -> f32 {
      let i = floor(p);
      let f = fract(p);
      let u_f = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(hash21(i), hash21(i + vec2f(1.0, 0.0)), u_f.x),
        mix(hash21(i + vec2f(0.0, 1.0)), hash21(i + vec2f(1.0, 1.0)), u_f.x),
        u_f.y
      );
    }

    fn fbm(p_in: vec2f) -> f32 {
      var v = 0.0;
      var amp = 0.5;
      var p = p_in;
      let rot = mat2x2f(0.8, 0.6, -0.6, 0.8);
      for (var i = 0; i < 5; i = i + 1) {
        v += amp * noise(p);
        p = rot * p * 2.02 + vec2f(13.7, 7.3);
        amp *= 0.5;
      }
      return v;
    }

    fn aces(col: vec3f) -> vec3f {
      return clamp((col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14), vec3f(0.0), vec3f(1.0));
    }

    // 周期划空流星（用于星潮 / 宇宙星空 / 沙丘星夜专属特效）
    fn shootingStar(uv: vec2f, aspect: f32, t: f32, seed: f32) -> f32 {
      let period = ${tideMeteor.period};
      let cycle = floor(t / period);
      let phase = fract(t / period);
      if (phase > ${tideMeteor.fraction}) { return 0.0; }
      let prog = phase / ${tideMeteor.fraction};
      let sx = 0.2 + hash11(cycle * 13.7 + seed) * 0.72;
      let sy = 0.56 + hash11(cycle * 29.1 + seed) * 0.34;
      let dir = normalize(vec2f(-0.82, -0.44));
      let head = vec2f(sx, sy) + dir * prog * 0.52;
      let d = (uv - head) * vec2f(aspect, 1.0);
      let dirA = normalize(dir * vec2f(aspect, 1.0));
      let along = dot(d, -dirA);
      let perp = abs(dot(d, vec2f(-dirA.y, dirA.x)));
      let tail = smoothstep(0.22, 0.0, along) * step(0.0, along);
      let core = exp(-perp * 260.0) * tail + exp(-length(d) * 95.0);
      let env = sin(prog * 3.14159);
      return core * env;
    }
  `;

  // --- Scene 1: Cyber Rain + Forked Lightning ---
  const SHADER_CYBERRAIN = WGSL_COMMON + /* wgsl */ `
    fn rainDrops(uv_in: vec2f, scale: vec2f, time: f32) -> vec3f {
      var uv = uv_in;
      uv.y += time * 0.22;
      let st = uv * scale;
      let id = floor(st);
      let gv = fract(st) - 0.5;
      let n = hash21(id);
      let t = time * 1.15 + n * 6.2831;
      let w = uv_in.y * 8.0;
      let x = (n - 0.5) * 0.72 + (0.4 - abs((n - 0.5) * 0.72)) * sin(3.0 * w) * pow(sin(w), 6.0) * 0.35;
      let y = -sin(t + sin(t + sin(t) * 0.5)) * 0.42;
      let dropPos = (gv - vec2f(x, y)) * vec2f(scale.y / scale.x, 1.0);
      let drop = smoothstep(0.055, 0.022, length(dropPos));
      var trailPos = (gv - vec2f(x, time * 0.22)) / vec2f(1.0, 8.0);
      trailPos.y = (fract(trailPos.y * 8.0) - 0.5) / 8.0;
      let trailDist = length(trailPos * vec2f(scale.y / scale.x, 1.0));
      let trailMask = smoothstep(-0.02, 0.02, gv.y - y) * smoothstep(0.5, y, gv.y);
      let trail = smoothstep(0.026, 0.008, trailDist) * trailMask * 0.75;
      let offs = drop * dropPos * 2.4 + trail * trailPos * 1.6;
      return vec3f(offs, clamp(drop + trail, 0.0, 1.0));
    }

    fn lightningBolt(p: vec2f, uvY: f32, time: f32) -> vec2f {
      if (u.fxFlag < 0.5) { return vec2f(0.0); }
      let period = 11.0;
      let cycle = floor(time / period);
      let t = fract(time / period);
      if (t > 0.095) { return vec2f(0.0); }
      // 双闪脉冲
      let flash1 = exp(-pow((t - 0.018) * 65.0, 2.0));
      let flash2 = exp(-pow((t - 0.058) * 52.0, 2.0)) * 0.78;
      let flash = flash1 + flash2;
      let seed = hash11(cycle * 9.31);
      let bx = -0.65 + seed * 1.3;
      // 锯齿状主干
      let jag = (fbm(vec2f(uvY * 9.0, cycle * 3.7)) - 0.5) * 0.24;
      let distMain = abs(p.x - (bx + jag * (1.0 - uvY * 0.3)));
      let bolt = smoothstep(0.014, 0.001, distMain) * smoothstep(0.18, 0.42, uvY);
      // 分叉支流
      let branchOffset = (uvY - 0.58) * (0.45 * select(-1.0, 1.0, seed > 0.5));
      let distBranch = abs(p.x - (bx + jag + branchOffset));
      let branch = smoothstep(0.008, 0.0008, distBranch) * smoothstep(0.32, 0.58, uvY) * smoothstep(0.75, 0.56, uvY) * 0.65;
      let skyGlow = exp(-abs(p.x - bx) * 1.9) * smoothstep(0.1, 0.95, uvY) * 0.34;
      return vec2f((bolt + branch) * flash * 1.5, skyGlow * flash);
    }

    fn cityBackdrop(uv: vec2f, aspect: f32, time: f32) -> vec3f {
      let p = vec2f((uv.x - 0.5) * aspect, uv.y);
      var col = mix(vec3f(0.06, 0.03, 0.12), vec3f(0.016, 0.024, 0.058), smoothstep(0.0, 0.95, uv.y));
      let mist = noise(vec2f(p.x * 2.2 + time * 0.03, uv.y * 3.0)) * 0.6
               + noise(vec2f(p.x * 5.0 - time * 0.05, uv.y * 6.0)) * 0.4;
      let glowCyan = exp(-pow((p.x + 0.42) * 1.6, 2.0)) * exp(-pow((uv.y - 0.28) * 2.4, 2.0));
      let glowMagenta = exp(-pow((p.x - 0.38) * 1.5, 2.0)) * exp(-pow((uv.y - 0.32) * 2.2, 2.0));
      let glowAmber = exp(-pow((p.x - 0.02) * 2.4, 2.0)) * exp(-pow((uv.y - 0.16) * 3.4, 2.0));
      col += vec3f(0.0, 0.72, 0.92) * glowCyan * (0.28 + 0.22 * mist);
      col += vec3f(0.95, 0.16, 0.55) * glowMagenta * (0.26 + 0.22 * mist);
      col += vec3f(1.0, 0.52, 0.18) * glowAmber * (0.18 + 0.16 * mist);

      let lt = lightningBolt(p, uv.y, time);
      col += vec3f(0.75, 0.92, 1.0) * lt.x + vec3f(0.38, 0.56, 0.95) * lt.y * (0.7 + 0.5 * mist);

      let bGrid = vec2f(p.x, uv.y) * 5.2;
      let bId = floor(bGrid);
      let bGv = fract(bGrid) - 0.5;
      for (var y = -1; y <= 1; y = y + 1) {
        for (var x = -1; x <= 1; x = x + 1) {
          let cell = bId + vec2f(f32(x), f32(y));
          let rnd = hash22(cell);
          if (rnd.x < 0.62) { continue; }
          let worldY = (cell.y + 0.5) / 5.2;
          if (worldY > 0.76) { continue; }
          let center = vec2f(f32(x), f32(y)) + (rnd - 0.5) * 0.72;
          let d = length(bGv - center);
          let radius = 0.08 + rnd.y * 0.16;
          let ring = smoothstep(radius, radius * 0.62, d) * (0.55 + 0.45 * smoothstep(radius * 0.2, radius * 0.78, d));
          let pulse = 0.72 + 0.28 * sin(time * (0.7 + rnd.x * 1.4) + rnd.y * 12.0);
          let pick = fract(rnd.x * 13.7);
          var bCol = vec3f(0.08, 0.85, 1.0);
          if (pick < 0.35) { bCol = vec3f(1.0, 0.18, 0.58); }
          else if (pick < 0.62) { bCol = vec3f(0.58, 0.32, 1.0); }
          else if (pick < 0.8) { bCol = vec3f(1.0, 0.62, 0.22); }
          col += bCol * ring * pulse * 0.22 * (1.0 - worldY * 0.65);
        }
      }

      let colIdx = floor((p.x + 2.0) * 14.0);
      let bHeight = 0.10 + hash11(colIdx * 1.37) * 0.26;
      if (uv.y < bHeight) {
        let localX = fract((p.x + 2.0) * 14.0);
        let bldgBase = vec3f(0.015, 0.018, 0.042);
        let edgeNeon = smoothstep(0.08, 0.0, abs(uv.y - bHeight)) * 0.35;
        let isCyanBldg = hash11(colIdx * 7.13) > 0.5;
        let edgeCol = select(vec3f(0.95, 0.2, 0.58), vec3f(0.08, 0.85, 1.0), isCyanBldg);
        let winX = fract(localX * 5.0);
        let winY = fract(uv.y * 95.0);
        let winId = vec2f(floor(localX * 5.0) + colIdx * 7.0, floor(uv.y * 95.0));
        let winOn = step(0.76, hash21(winId));
        let winMask = step(0.24, winX) * step(winX, 0.76) * step(0.28, winY) * step(winY, 0.72) * winOn;
        let winCol = select(vec3f(1.0, 0.72, 0.36), vec3f(0.32, 0.9, 1.0), hash21(winId + 3.1) > 0.45);
        col = mix(col, bldgBase + edgeCol * edgeNeon + winCol * winMask * 0.42, 0.78);
      }

      let slant = vec2f(p.x + uv.y * 0.16, uv.y);
      let streakGrid = vec2f(slant.x * 58.0, slant.y * 7.5 + time * 5.2);
      let sId = floor(streakGrid);
      let sGv = fract(streakGrid);
      if (hash21(sId) > 0.82) {
        let line = smoothstep(0.09, 0.0, abs(sGv.x - 0.5)) * smoothstep(0.0, 0.3, sGv.y) * smoothstep(1.0, 0.3, sGv.y);
        col += vec3f(0.55, 0.82, 1.0) * line * (0.16 + lt.y * 0.65);
      }
      return col;
    }

    @fragment
    fn fs(in: VsOut) -> @location(0) vec4f {
      let res = max(u.resolution, vec2f(1.0));
      let aspect = res.x / res.y;
      let m = (u.mouse - 0.5) * 0.035;
      let t = u.time;
      let uv = in.uv + m * 0.35;
      let d1 = rainDrops(vec2f(uv.x * aspect, uv.y), vec2f(6.5, 2.2), t * 0.85);
      let d2 = rainDrops(vec2f(uv.x * aspect + 2.7, uv.y + 1.3), vec2f(13.0, 4.2), t * 1.15);
      let refractOffs = d1.xy * 0.11 + d2.xy * 0.055;
      let dropMask = clamp(d1.z + d2.z * 0.65, 0.0, 1.0);
      // 单次主采样（比 3 次 RGB 全采样降低 ~65% GPU 开销）+ 雨滴边缘解析色散高光
      var col = cityBackdrop(uv - refractOffs, aspect, t);
      let rim = length(refractOffs) * 9.5;
      let dispTint = vec3f(refractOffs.x * 1.4, 0.0, -refractOffs.x * 1.4) * dropMask * 0.9;
      col += mix(vec3f(0.18, 0.88, 1.0), vec3f(1.0, 0.3, 0.68), uv.x) * rim * dropMask * 0.58 + dispTint;
      let radial = length((in.uv - 0.5) * vec2f(aspect * 0.72, 1.0));
      col *= 1.0 - smoothstep(0.55, 1.45, radial) * 0.36;
      return vec4f(aces(col), 1.0);
    }
  `;

  // --- Scene 2: Cosmic Starry Sky ---
  const SHADER_COSMIC = WGSL_COMMON + /* wgsl */ `
    fn starLayer(uv: vec2f, scale: f32, time: f32, flareStrength: f32) -> vec3f {
      let gv = fract(uv * scale) - 0.5;
      let id = floor(uv * scale);
      var col = vec3f(0.0);
      for (var y = -1; y <= 1; y = y + 1) {
        for (var x = -1; x <= 1; x = x + 1) {
          let offs = vec2f(f32(x), f32(y));
          let rnd = hash22(id + offs);
          let n = rnd.x;
          if (n < 0.72) { continue; }
          let starPos = offs + (rnd - 0.5) * 0.78;
          let d = length(gv - starPos);
          let size = pow((n - 0.72) / 0.28, 2.2) * 0.036 + 0.004;
          let core = smoothstep(size, 0.0, d);
          let halo = exp(-d * 18.0) * (0.28 + 0.45 * size * 18.0);
          var flare = 0.0;
          if (n > 0.94 && flareStrength > 0.0) {
            let dp = gv - starPos;
            flare = (max(0.0, 1.0 - abs(dp.y * 55.0)) * exp(-abs(dp.x) * 8.0)
                   + max(0.0, 1.0 - abs(dp.x * 55.0)) * exp(-abs(dp.y) * 8.0)) * flareStrength * 0.55;
          }
          let twinkle = 0.68 + 0.32 * sin(time * (1.2 + rnd.y * 3.2) + n * 62.83);
          let tintPick = fract(n * 17.31);
          var starColor = vec3f(0.88, 0.93, 1.0);
          if (tintPick < 0.28) { starColor = vec3f(0.66, 0.82, 1.0); }
          else if (tintPick < 0.54) { starColor = vec3f(1.0, 0.87, 0.72); }
          else if (tintPick < 0.72) { starColor = vec3f(0.86, 0.76, 1.0); }
          col += starColor * (core * 1.15 + halo * 0.55 + flare) * twinkle;
        }
      }
      return col;
    }

    @fragment
    fn fs(in: VsOut) -> @location(0) vec4f {
      let res = max(u.resolution, vec2f(1.0));
      let aspect = res.x / res.y;
      let p = (in.uv - 0.5) * vec2f(aspect, 1.0);
      let m = (u.mouse - 0.5) * 0.06;
      let t = u.time;
      let radial = length(p * vec2f(0.75, 1.05));
      var col = mix(vec3f(0.032, 0.044, 0.105), vec3f(0.012, 0.015, 0.038), smoothstep(0.0, 1.25, radial));
      let gp = mat2x2f(0.913, -0.408, 0.408, 0.913) * (p + m * 0.35);
      let band = exp(-abs(gp.y + 0.06 * sin(gp.x * 2.2 + t * 0.06)) * 2.4);
      let q = vec2f(fbm(gp * 1.8 + vec2f(t * 0.014, -t * 0.009)), fbm(gp * 1.8 + vec2f(-t * 0.011, t * 0.013) + vec2f(5.2, 1.3)));
      let neb1 = fbm(gp * 2.2 + q * 1.4 + vec2f(t * 0.008, 0.0));
      let neb2 = fbm(gp * 3.4 - q * 1.1 + vec2f(2.7, -t * 0.01));
      col += vec3f(0.11, 0.28, 0.68) * pow(neb1, 2.2) * (0.38 + 0.52 * band);
      col += vec3f(0.42, 0.21, 0.66) * pow(neb2, 2.6) * (0.28 + 0.48 * band);
      col += vec3f(0.22, 0.62, 0.84) * smoothstep(0.56, 0.92, neb1 * neb2 * 1.65) * 0.32 * band;
      col += vec3f(0.76, 0.42, 0.31) * smoothstep(0.58, 0.92, neb2) * 0.24 * band;
      col += starLayer(p + m * 0.25 + vec2f(t * 0.0035, t * 0.0012), 18.0, t * 0.7, 0.0) * 0.52;
      col += starLayer(p + m * 0.55 + vec2f(t * 0.0065 + 11.3, -t * 0.002 + 4.7), 10.5, t, 0.35) * 0.82;
      col += starLayer(p + m * 0.95 + vec2f(t * 0.01 + 23.1, t * 0.0025 + 19.4), 5.8, t * 1.25, 1.0) * 1.05;
      if (u.fxFlag > 0.5) {
        let m1 = shootingStar(in.uv, aspect, t, 1.3);
        let m2 = shootingStar(in.uv, aspect, t + ${tideMeteor.period/2}, 7.9);
        col += vec3f(0.78, 0.9, 1.0) * (m1 + m2 * 0.75) * 1.15;
      }
      col *= 1.0 - smoothstep(0.55, 1.55, radial) * 0.35;
      return vec4f(aces(col), 1.0);
    }
  `;

  // --- Scene 3: Interstellar Black Hole (Gargantua) ---
  const SHADER_BLACKHOLE = WGSL_COMMON + /* wgsl */ `
    @fragment
    fn fs(in: VsOut) -> @location(0) vec4f {
      let res = max(u.resolution, vec2f(1.0));
      let aspect = res.x / res.y;
      let m = (u.mouse - 0.5) * 0.08;
      // 黑洞略偏右中，给左侧导航栏留出绝佳构图
      let center = vec2f(0.12, 0.02) - m * 0.45;
      let p = (in.uv - 0.5) * vec2f(aspect, 1.0) - center;
      let r = length(p);
      let t = u.time;

      // 引力透镜扭曲后的背景星空
      let lens = 1.0 + 0.075 / (r * r + 0.028);
      let warped = p * lens;
      let starGrid = warped * 14.0;
      let sId = floor(starGrid);
      let sGv = fract(starGrid) - 0.5;
      let sRnd = hash22(sId);
      var stars = vec3f(0.0);
      if (sRnd.x > 0.76) {
        let d = length(sGv - (sRnd - 0.5) * 0.7);
        stars = vec3f(0.95, 0.92, 0.88) * smoothstep(0.05, 0.0, d) * (0.65 + 0.35 * sin(t * 2.0 + sRnd.y * 20.0));
      }

      var col = vec3f(0.014, 0.01, 0.02) + stars * smoothstep(0.17, 0.32, r);

      // 旋转吸积盘（倾斜椭圆 + 弯曲上下光弧）
      let tilt = mat2x2f(0.97, -0.24, 0.24, 0.97) * p;
      let diskP = vec2f(tilt.x, tilt.y * 4.4);
      let dr = length(diskP);
      let ang = atan2(diskP.y, diskP.x);
      let swirl = fbm(vec2f(dr * 9.0 - t * 0.35, ang * 2.5 + t * 0.85));
      let swirl2 = fbm(vec2f(dr * 18.0 - t * 0.6, ang * 4.0 + t * 1.4));

      let diskBand = exp(-pow((dr - 0.36) * 6.5, 2.0)) * smoothstep(0.16, 0.22, dr);
      // 多普勒增亮（左侧向观测者旋转更炽热）
      let doppler = 0.72 + 0.55 * smoothstep(0.5, -0.5, tilt.x);
      let diskColor = mix(vec3f(0.95, 0.36, 0.08), vec3f(1.0, 0.84, 0.52), clamp(swirl * 1.25 * doppler, 0.0, 1.0));
      col += diskColor * diskBand * (0.55 + 0.9 * swirl2) * doppler * 1.35;

      // 引力弯曲形成的爱因斯坦上下光环 + 专属相对论喷流与耀斑
      let flarePulse = 1.0 + u.fxFlag * (0.28 * pow(0.5 + 0.5 * sin(t * 1.65), 3.0) + 0.22 * u.aiBusy);
      let haloRing = exp(-pow((r - 0.195) * 26.0, 2.0));
      let upperArc = exp(-pow((r - 0.22) * 10.5, 2.0)) * (0.45 + 0.55 * abs(sin(atan2(tilt.y, tilt.x))));
      let arcNoise = fbm(vec2f(atan2(tilt.y, tilt.x) * 3.0 + t * 0.55, r * 14.0));
      col += vec3f(1.0, 0.74, 0.38) * (haloRing * 1.45 + upperArc * (0.5 + 0.8 * arcNoise) * 0.95) * flarePulse;
      if (u.fxFlag > 0.5) {
        let jetAxis = abs(tilt.x);
        let jetLen = abs(tilt.y);
        let jetBeam = exp(-jetAxis * 26.0 / (0.35 + jetLen * 2.2)) * smoothstep(0.16, 0.26, jetLen) * exp(-jetLen * 1.65);
        let jetFlow = 0.65 + 0.35 * sin(jetLen * 28.0 - t * 4.5);
        col += vec3f(0.55, 0.78, 1.0) * jetBeam * jetFlow * 0.62;
      }

      // 广域暖琥珀散射辉光
      col += vec3f(0.85, 0.42, 0.14) * exp(-r * 3.6) * 0.32;

      // 事件视界绝对黑暗核心
      let horizon = smoothstep(0.162, 0.178, r);
      col *= horizon;

      // 前景吸积盘横穿事件视界前方
      let frontMask = smoothstep(-0.02, 0.05, -tilt.y) * smoothstep(0.12, 0.01, abs(tilt.y));
      col += diskColor * diskBand * frontMask * (0.7 + 0.8 * swirl) * doppler * 1.1;

      return vec4f(aces(col), 1.0);
    }
  `;

  // --- Scene 4: Boreal Aurora ---
  const SHADER_AURORA = WGSL_COMMON + /* wgsl */ `
    @fragment
    fn fs(in: VsOut) -> @location(0) vec4f {
      let res = max(u.resolution, vec2f(1.0));
      let aspect = res.x / res.y;
      let m = (u.mouse - 0.5) * 0.05;
      let p = vec2f((in.uv.x - 0.5) * aspect, in.uv.y) + m * 0.3;
      let t = u.time;

      // 极夜深蓝青天空
      var col = mix(vec3f(0.012, 0.032, 0.068), vec3f(0.008, 0.012, 0.036), smoothstep(0.0, 1.0, in.uv.y));

      // 极地繁星
      let sg = vec2f(p.x, in.uv.y) * 26.0;
      let sr = hash22(floor(sg));
      if (sr.x > 0.84 && in.uv.y > 0.18) {
        let sd = length(fract(sg) - 0.5 - (sr - 0.5) * 0.6);
        let tw = 0.65 + 0.35 * sin(t * (1.5 + sr.y * 3.0) + sr.x * 40.0);
        col += vec3f(0.82, 0.94, 1.0) * smoothstep(0.07, 0.0, sd) * tw * 0.85;
      }

      // 3 层丝绸极光幕布
      for (var i = 0; i < 3; i = i + 1) {
        let fi = f32(i);
        let wave = sin(p.x * (1.8 + fi * 0.55) + t * (0.22 + fi * 0.08) + fi * 2.1) * 0.12
                 + (fbm(vec2f(p.x * 1.4 + t * 0.08, fi * 3.1)) - 0.5) * 0.26;
        let baseH = 0.36 + fi * 0.13 + wave;
        let dy = in.uv.y - baseH;
        // 向下锐利边缘、向上柔和拉丝
        let curtain = exp(-max(dy, 0.0) * (5.2 - fi * 0.6)) * smoothstep(-0.06, 0.025, dy);
        let rays = 0.55 + 0.45 * fbm(vec2f(p.x * (6.5 + fi * 2.0) + t * 0.18, in.uv.y * 1.8 - t * 0.12));
        let lowCol = vec3f(0.12, 0.95, 0.64);
        let midCol = vec3f(0.18, 0.72, 0.96);
        let highCol = vec3f(0.62, 0.28, 0.92);
        let aCol = mix(mix(lowCol, midCol, smoothstep(0.0, 0.18, dy)), highCol, smoothstep(0.16, 0.42, dy));
        col += aCol * curtain * rays * (0.48 - fi * 0.08);
      }

      // 专属增色：极地垂直极光光柱（Aurora Pillars）周期亮起垂落
      if (u.fxFlag > 0.5 && in.uv.y > 0.22) {
        for (var k = 0; k < 5; k = k + 1) {
          let fk = f32(k);
          let px = (hash11(fk * 17.3) - 0.5) * aspect * 0.85 + sin(t * 0.24 + fk * 2.1) * 0.14;
          let wave = 0.5 + 0.5 * sin(t * (0.85 + fk * 0.22) + fk * 3.7);
          let pillar = exp(-abs(p.x - px) * 28.0) * smoothstep(0.22, 0.48, in.uv.y) * exp(-max(0.0, in.uv.y - 0.48) * 2.6);
          let pCol = mix(vec3f(0.18, 1.0, 0.72), vec3f(0.45, 0.52, 1.0), smoothstep(0.32, 0.86, in.uv.y));
          col += pCol * pillar * pow(wave, 2.0) * 0.52;
        }
      }

      // 远景极地雪山剪影
      let mtn1 = 0.11 + fbm(vec2f(p.x * 2.6 + 1.4, 0.5)) * 0.12;
      let mtn2 = 0.07 + fbm(vec2f(p.x * 4.2 + 5.1, 1.2)) * 0.08;
      if (in.uv.y < mtn1) {
        col = mix(col, vec3f(0.015, 0.032, 0.055), 0.72);
      }
      if (in.uv.y < mtn2) {
        col = mix(col, vec3f(0.008, 0.016, 0.032), 0.9);
      }

      return vec4f(aces(col), 1.0);
    }
  `;

  // --- Scene 5: Synthwave Outrun Grid ---
  const SHADER_SYNTHWAVE = WGSL_COMMON + /* wgsl */ `
    @fragment
    fn fs(in: VsOut) -> @location(0) vec4f {
      let res = max(u.resolution, vec2f(1.0));
      let aspect = res.x / res.y;
      let m = (u.mouse - 0.5) * 0.04;
      let p = vec2f((in.uv.x - 0.5) * aspect, in.uv.y) + m * 0.25;
      let t = u.time;
      let horizon = 0.44;

      // 复古霓虹天空
      var col = mix(vec3f(0.28, 0.05, 0.32), vec3f(0.03, 0.02, 0.12), smoothstep(horizon, 1.0, in.uv.y));
      col += vec3f(0.95, 0.22, 0.52) * exp(-abs(in.uv.y - horizon) * 14.0) * 0.55;

      // 复古扫描线落日
      let sunPos = vec2f(0.1, horizon + 0.17);
      let sd = length(p - sunPos);
      if (sd < 0.22 && in.uv.y > horizon) {
        let sunGrad = mix(vec3f(1.0, 0.18, 0.58), vec3f(1.0, 0.84, 0.28), smoothstep(horizon, horizon + 0.36, in.uv.y));
        let stripe = step(0.22, fract(in.uv.y * 38.0 - t * 0.35)) + smoothstep(horizon + 0.24, horizon + 0.28, in.uv.y);
        col = mix(col, sunGrad, clamp(stripe, 0.0, 1.0) * smoothstep(0.22, 0.212, sd));
      }

      // 远景山脉轮廓
      let ridge = horizon + (fbm(vec2f(p.x * 3.8 + 2.0, 0.3)) * 0.14) * smoothstep(0.18, 0.45, abs(p.x - 0.1));
      if (in.uv.y > horizon && in.uv.y < ridge) {
        let rim = smoothstep(0.008, 0.0, abs(in.uv.y - ridge));
        col = vec3f(0.04, 0.02, 0.1) + vec3f(0.95, 0.25, 0.72) * rim * 0.85;
      }

      // 3D 透视无限延伸霓虹网格
      if (in.uv.y <= horizon) {
        let dy = max(horizon - in.uv.y, 0.004);
        let z = 0.28 / dy;
        let gx = p.x * z * 1.4;
        let gz = z + t * 1.45;
        let lineX = smoothstep(0.06, 0.0, abs(fract(gx) - 0.5));
        let lineZ = smoothstep(0.06, 0.0, abs(fract(gz) - 0.5));
        let grid = max(lineX, lineZ);
        let fog = exp(-dy * 4.5);
        let ground = mix(vec3f(0.025, 0.015, 0.08), vec3f(0.14, 0.04, 0.24), fog);
        let gridCol = mix(vec3f(0.12, 0.9, 1.0), vec3f(1.0, 0.22, 0.68), fog);
        col = ground + gridCol * grid * (1.0 - fog * 0.35) * 0.92;
        // 专属增色：地平线周期向外扩散的霓虹激光脉冲波
        if (u.fxFlag > 0.5) {
          let waveZ = fract(t * 0.32) * 18.0;
          let pulse = exp(-abs(z - waveZ) * 1.45);
          col += vec3f(0.18, 0.96, 1.0) * pulse * (0.45 + 0.85 * grid);
        }
      }

      // 极细 CRT 扫描线
      col *= 0.95 + 0.05 * sin(in.uv.y * res.y * 1.1);
      return vec4f(aces(col), 1.0);
    }
  `;

  // --- Scene 6: Abyssal Bioluminescence (深海荧光) ---
  const SHADER_ABYSSAL = WGSL_COMMON + /* wgsl */ `
    @fragment
    fn fs(in: VsOut) -> @location(0) vec4f {
      let res = max(u.resolution, vec2f(1.0));
      let aspect = res.x / res.y;
      let m = (u.mouse - 0.5) * 0.05;
      let p = vec2f((in.uv.x - 0.5) * aspect, in.uv.y) + m * 0.3;
      let t = u.time;

      // 深海纵深渐变
      var col = mix(vec3f(0.008, 0.025, 0.065), vec3f(0.018, 0.11, 0.21), smoothstep(0.0, 1.0, in.uv.y));

      // 水面穿透的体积光柱（God Rays）
      let rayCoord = p.x * 2.8 - (1.0 - in.uv.y) * 0.65;
      let rays = pow(0.5 + 0.5 * sin(rayCoord * 4.5 + t * 0.35 + fbm(vec2f(rayCoord * 2.0, t * 0.12)) * 2.5), 3.0);
      col += vec3f(0.12, 0.56, 0.72) * rays * smoothstep(0.05, 1.0, in.uv.y) * 0.34;

      // 双层水波焦散网（Caustics）
      let c1 = fbm(p * 4.2 + vec2f(t * 0.12, -t * 0.08));
      let c2 = fbm(p * 4.2 + vec2f(-t * 0.1, t * 0.11) + vec2f(3.1, 7.4));
      let caustics = pow(1.0 - abs(c1 - c2) * 3.2, 4.0);
      col += vec3f(0.16, 0.78, 0.88) * clamp(caustics, 0.0, 1.0) * (0.2 + 0.35 * in.uv.y);

      // 缓缓上浮的深海生物荧光微粒
      let bg = vec2f(p.x * 7.5, in.uv.y * 7.5 - t * 0.18);
      let bId = floor(bg);
      let bGv = fract(bg) - 0.5;
      for (var y = -1; y <= 1; y = y + 1) {
        for (var x = -1; x <= 1; x = x + 1) {
          let cell = bId + vec2f(f32(x), f32(y));
          let rnd = hash22(cell);
          if (rnd.x < 0.74) { continue; }
          let wob = vec2f(sin(t * (0.8 + rnd.y) + rnd.x * 15.0) * 0.16, 0.0);
          let d = length(bGv - vec2f(f32(x), f32(y)) - (rnd - 0.5) * 0.65 + wob);
          let pulse = 0.55 + 0.45 * sin(t * (1.4 + rnd.y * 2.0) + rnd.x * 30.0);
          let bioCol = select(vec3f(0.18, 0.95, 0.78), vec3f(0.28, 0.78, 1.0), rnd.y > 0.5);
          col += bioCol * exp(-d * 18.0) * pulse * 0.72;
        }
      }

      // 专属增色：深海发光水母缓缓游动（柔光伞帽 + 摇曳荧光触须）
      if (u.fxFlag > 0.5) {
        for (var j = 0; j < 3; j = j + 1) {
          let fj = f32(j);
          let jx = (hash11(fj * 17.3) - 0.5) * aspect * 0.75 + sin(t * 0.25 + fj * 2.3) * 0.12;
          let jy = fract(hash11(fj * 9.1) + t * (0.025 + fj * 0.008));
          let jp = vec2f(p.x - jx, in.uv.y - jy);
          let pulse = 0.85 + 0.15 * sin(t * 2.2 + fj * 2.1);
          let dome = length(vec2f(jp.x * 1.15 / pulse, (jp.y - 0.01) * 1.9));
          let cap = smoothstep(0.085, 0.025, dome) * smoothstep(-0.01, 0.015, jp.y);
          let capRim = exp(-abs(dome - 0.068) * 65.0) * smoothstep(-0.01, 0.02, jp.y);
          let tentacle = exp(-abs(jp.x + sin(jp.y * 28.0 - t * 2.8 + fj) * 0.016) * 48.0)
                       * smoothstep(0.0, -0.02, jp.y) * smoothstep(-0.22, -0.02, jp.y);
          let jCol = mix(vec3f(0.22, 0.92, 1.0), vec3f(0.68, 0.48, 1.0), fj * 0.45);
          col += jCol * (cap * 0.38 + capRim * 0.65 + tentacle * 0.42);
        }
      }

      return vec4f(aces(col), 1.0);
    }
  `;

  // (Scene 7 已升级为本地高清动态壁纸模式 wallpaper，由 HTML5 硬件解码 video/img + IndexedDB 持久化驱动)

  // --- Scene 8: Liquid Iridescent Chrome (液态全息金属) ---
  const SHADER_CHROME = WGSL_COMMON + /* wgsl */ `
    fn liquidHeight(p: vec2f, t: f32) -> f32 {
      let q = vec2f(
        fbm(p * 1.9 + vec2f(t * 0.12, -t * 0.09)),
        fbm(p * 1.9 + vec2f(-t * 0.1, t * 0.11) + vec2f(4.2, 2.8))
      );
      return fbm(p * 2.3 + q * 1.85 + vec2f(t * 0.06, -t * 0.05));
    }

    @fragment
    fn fs(in: VsOut) -> @location(0) vec4f {
      let res = max(u.resolution, vec2f(1.0));
      let aspect = res.x / res.y;
      let m = (u.mouse - 0.5) * 0.65;
      let p = (in.uv - 0.5) * vec2f(aspect, 1.0) - m * 0.18;
      let t = u.time;

      let eps = 0.008;
      let h = liquidHeight(p, t);
      let hx = liquidHeight(p + vec2f(eps, 0.0), t);
      let hy = liquidHeight(p + vec2f(0.0, eps), t);
      let n = normalize(vec3f((h - hx) * 7.5, (h - hy) * 7.5, 1.0));

      let lightDir = normalize(vec3f(m.x + 0.35, m.y + 0.45, 0.85));
      let viewDir = vec3f(0.0, 0.0, 1.0);
      let halfVec = normalize(lightDir + viewDir);
      let spec = pow(max(dot(n, halfVec), 0.0), 34.0);
      let fresnel = pow(1.0 - max(dot(n, viewDir), 0.0), 2.4);

      // 薄膜干涉全息虹彩（关掉后呈冷冽纯银液态水银）
      let phase = h * 5.2 + fresnel * 2.8 + t * 0.18;
      let irid = 0.5 + 0.5 * cos(6.2831 * (phase + vec3f(0.0, 0.33, 0.67)));

      var col = vec3f(0.035, 0.04, 0.058) + vec3f(0.14, 0.16, 0.22) * max(dot(n, lightDir), 0.0);
      col += irid * (fresnel * 0.62 + 0.16);
      col += vec3f(0.95, 0.97, 1.0) * spec * 0.72;
      // 专属增色：悬浮 3D 液态水银珠（带镜面高光、虹彩边缘与靠近融光质感）
      if (u.fxFlag > 0.5) {
        var metaField = 0.0;
        var grad = vec2f(0.0);
        for (var b = 0; b < 4; b = b + 1) {
          let fb = f32(b);
          let bx = sin(t * (0.32 + fb * 0.09) + fb * 1.9) * aspect * 0.28 + (fb - 1.5) * 0.14;
          let by = cos(t * (0.27 + fb * 0.08) + fb * 2.4) * 0.24;
          let rad = 0.065 + hash11(fb * 7.3) * 0.032;
          let dp = p - vec2f(bx, by);
          let d2 = dot(dp, dp) + 0.002;
          let contrib = (rad * rad) / d2;
          metaField += contrib;
          grad += dp * (contrib / d2);
        }
        let blobMask = smoothstep(0.92, 1.25, metaField);
        if (blobMask > 0.01) {
          let bn = normalize(vec3f(-grad * 0.025, 1.0));
          let bSpec = pow(max(dot(bn, halfVec), 0.0), 42.0);
          let bRim = pow(1.0 - max(dot(bn, viewDir), 0.0), 2.2);
          let bIrid = 0.5 + 0.5 * cos(6.2831 * (bRim * 2.2 + t * 0.22 + vec3f(0.0, 0.33, 0.67)));
          let blobCol = vec3f(0.08, 0.1, 0.14) + bIrid * (bRim * 0.85 + 0.2) + vec3f(1.0, 0.99, 1.0) * bSpec * 1.15;
          col = mix(col, blobCol, blobMask * 0.86);
        }
      }
      return vec4f(aces(col), 1.0);
    }
  `;

  // --- Scene 9: Sakura Moonlit Night (樱吹雪月夜) ---
  const SHADER_SAKURA = WGSL_COMMON + /* wgsl */ `
    fn petalLayer(uv: vec2f, scale: f32, time: f32) -> vec3f {
      var st = uv * scale;
      st.x -= time * 0.55;
      st.y += time * 0.68;
      let id = floor(st);
      let gv = fract(st) - 0.5;
      var col = vec3f(0.0);
      for (var y = -1; y <= 1; y = y + 1) {
        for (var x = -1; x <= 1; x = x + 1) {
          let offs = vec2f(f32(x), f32(y));
          let rnd = hash22(id + offs);
          if (rnd.x < 0.74) { continue; }
          let sway = vec2f(sin(time * 1.4 + rnd.y * 12.0) * 0.18, cos(time * 1.1 + rnd.x * 10.0) * 0.1);
          var dp = gv - offs - (rnd - 0.5) * 0.6 + sway;
          let ang = time * (1.2 + rnd.y * 1.8) + rnd.x * 6.28;
          let ca = cos(ang);
          let sa = sin(ang);
          dp = mat2x2f(ca, -sa, sa, ca) * dp;
          // 椭圆花瓣形状
          let d = length(dp * vec2f(1.0, 2.2));
          let petal = smoothstep(0.13, 0.06, d);
          let glow = exp(-d * 10.0) * 0.25;
          let pCol = mix(vec3f(0.98, 0.62, 0.78), vec3f(1.0, 0.88, 0.94), rnd.y);
          col += pCol * (petal * 0.85 + glow);
        }
      }
      return col;
    }

    @fragment
    fn fs(in: VsOut) -> @location(0) vec4f {
      let res = max(u.resolution, vec2f(1.0));
      let aspect = res.x / res.y;
      let m = (u.mouse - 0.5) * 0.04;
      let p = vec2f((in.uv.x - 0.5) * aspect, in.uv.y) + m * 0.25;
      let t = u.time;

      // 靛蓝月夜渐变
      var col = mix(vec3f(0.09, 0.06, 0.16), vec3f(0.024, 0.032, 0.095), smoothstep(0.0, 1.0, in.uv.y));

      // 右上方皎洁满月 + 月晕
      let moonPos = vec2f(aspect * 0.26, 0.74);
      let md = length(p - moonPos);
      let moonDisk = smoothstep(0.108, 0.102, md);
      let moonTex = 0.92 + 0.08 * fbm((p - moonPos) * 26.0);
      col += vec3f(0.98, 0.95, 0.88) * moonDisk * moonTex * 1.15;
      col += vec3f(0.58, 0.52, 0.82) * exp(-md * 3.8) * 0.34;
      col += vec3f(0.95, 0.65, 0.8) * exp(-md * 7.5) * 0.22;

      // 远山剪影与薄雾
      let m1 = 0.16 + fbm(vec2f(p.x * 2.2 + 0.8, 0.4)) * 0.14;
      let m2 = 0.09 + fbm(vec2f(p.x * 3.8 + 4.3, 1.1)) * 0.09;
      if (in.uv.y < m1) { col = mix(col, vec3f(0.05, 0.04, 0.11), 0.76); }
      if (in.uv.y < m2) { col = mix(col, vec3f(0.025, 0.02, 0.06), 0.9); }

      // 双层飘落樱花瓣
      col += petalLayer(p, 5.2, t * 0.55) * 0.65;
      col += petalLayer(p + vec2f(3.7, 1.9), 8.6, t * 0.85) * 0.85;
      // 专属增色：月下周期掠过的樱吹雪旋风花瓣流
      if (u.fxFlag > 0.5) {
        let gustPhase = fract(t * 0.14);
        let gustX = (gustPhase * 2.4 - 1.2) * aspect * 0.55;
        let gustCurveY = 0.46 + 0.14 * sin(p.x * 2.6 - t * 0.65);
        let gustMask = exp(-abs(p.x - gustX) * 2.6) * exp(-abs(in.uv.y - gustCurveY) * 7.5) * sin(gustPhase * 3.14159);
        let swirlPetals = petalLayer(vec2f(p.x * 1.3 - t * 0.4, in.uv.y + sin(p.x * 3.0) * 0.08), 11.5, t * 1.35);
        col += vec3f(1.0, 0.74, 0.88) * gustMask * 0.42 + swirlPetals * gustMask * 1.65;
      }

      return vec4f(aces(col), 1.0);
    }
  `;

  // --- Scene 10: Volcanic Ember (火山熔岩余烬) ---
  const SHADER_EMBER = WGSL_COMMON + /* wgsl */ `
    @fragment
    fn fs(in: VsOut) -> @location(0) vec4f {
      let res = max(u.resolution, vec2f(1.0));
      let aspect = res.x / res.y;
      let m = (u.mouse - 0.5) * 0.05;
      let p = vec2f((in.uv.x - 0.5) * aspect, in.uv.y) + m * 0.3;
      let t = u.time;

      // 暗黑玄武岩熔岩裂纹
      let q = vec2f(fbm(p * 2.4 + vec2f(t * 0.05, -t * 0.04)), fbm(p * 2.4 + vec2f(2.1, t * 0.05)));
      let magma = fbm(p * 3.2 + q * 1.6);
      let crack = smoothstep(0.56, 0.86, magma) * (1.0 - in.uv.y * 0.55);
      let pulse = 0.8 + 0.2 * sin(t * 1.2 + magma * 6.0);

      var col = vec3f(0.032, 0.016, 0.014);
      let lavaCol = mix(vec3f(0.85, 0.16, 0.03), vec3f(1.0, 0.76, 0.22), smoothstep(0.62, 0.88, magma));
      col += lavaCol * crack * pulse * 0.95;
      // 底部炽热热浪辉光
      col += vec3f(0.72, 0.18, 0.04) * exp(-in.uv.y * 2.6) * 0.34;

      // 缓缓上升的火星余烬
      let eg = vec2f(p.x * 11.0, in.uv.y * 11.0 - t * 1.15);
      let eId = floor(eg);
      let eGv = fract(eg) - 0.5;
      for (var y = -1; y <= 1; y = y + 1) {
        for (var x = -1; x <= 1; x = x + 1) {
          let cell = eId + vec2f(f32(x), f32(y));
          let rnd = hash22(cell);
          if (rnd.x < 0.78) { continue; }
          let drift = vec2f(sin(t * 2.2 + rnd.y * 14.0) * 0.22, 0.0);
          let d = length(eGv - vec2f(f32(x), f32(y)) - (rnd - 0.5) * 0.6 + drift);
          let spark = smoothstep(0.075, 0.0, d) + exp(-d * 18.0) * 0.45;
          let eCol = mix(vec3f(1.0, 0.35, 0.05), vec3f(1.0, 0.88, 0.42), rnd.y);
          col += eCol * spark * (0.65 + 0.35 * sin(t * 6.0 + rnd.x * 20.0));
        }
      }
      // 专属增色：真实重力抛物线熔岩喷泉火雨 + 火山口爆发云辉
      if (u.fxFlag > 0.5) {
        let cycle = floor(t * 0.28);
        let age = fract(t * 0.28);
        let vent = vec2f(0.18 + (hash11(cycle * 9.3) - 0.5) * 0.35, -0.02);
        // 火山口爆发瞬间的炽热光晕与向上翻涌的火山云辉
        let burstEnv = sin(clamp(age * 1.45, 0.0, 1.0) * 3.14159);
        let ventDist = length((p - vent) * vec2f(0.85, 1.1));
        col += vec3f(1.0, 0.42, 0.08) * exp(-ventDist * 3.4) * burstEnv * 0.65;
        col += vec3f(1.0, 0.88, 0.45) * exp(-ventDist * 11.0) * burstEnv * 0.85;

        // 7 颗真实重力抛物线喷射的熔岩火球 + 炽热火星长尾
        for (var k = 0; k < 7; k = k + 1) {
          let fk = f32(k);
          let rndA = hash11(cycle * 17.1 + fk * 5.7);
          let rndB = hash11(cycle * 31.3 + fk * 11.9);
          let localAge = age - rndB * 0.16;
          if (localAge > 0.0 && localAge < 0.82) {
            let vx = (rndA - 0.5) * 1.15;
            let vy = 1.15 + rndB * 0.72;
            let grav = 1.65;
            // 火球当前位置 + 3 段回溯残影构成流畅拖尾
            for (var s = 0; s < 4; s = s + 1) {
              let fs = f32(s);
              let ta = max(0.0, localAge - fs * 0.026);
              let pos = vent + vec2f(vx * ta, vy * ta - 0.5 * grav * ta * ta);
              let d = length(p - pos);
              let fade = (1.0 - localAge / 0.82) * (1.0 - fs * 0.22);
              let core = exp(-d * (68.0 + fs * 16.0));
              let glow = exp(-d * (18.0 + fs * 4.0)) * 0.38;
              let bCol = mix(vec3f(1.0, 0.88, 0.48), vec3f(1.0, 0.24, 0.04), fs * 0.32 + localAge * 0.5);
              col += bCol * (core + glow) * fade;
            }
          }
        }
      }

      return vec4f(aces(col), 1.0);
    }
  `;

  // --- Scene 11: Ink Wash Mist (东方水墨云海 · 浅色动态主题) ---
  const SHADER_INKWASH = WGSL_COMMON + /* wgsl */ `
    @fragment
    fn fs(in: VsOut) -> @location(0) vec4f {
      let res = max(u.resolution, vec2f(1.0));
      let aspect = res.x / res.y;
      let m = (u.mouse - 0.5) * 0.03;
      let p = vec2f((in.uv.x - 0.5) * aspect, in.uv.y) + m * 0.2;
      let t = u.time;

      // 宣纸底色与纤维微纹
      let paperGrain = (noise(in.uv * 160.0) - 0.5) * 0.025;
      var col = mix(vec3f(0.91, 0.89, 0.84), vec3f(0.96, 0.94, 0.9), smoothstep(0.0, 1.0, in.uv.y)) + paperGrain;

      // 右上淡淡朱砂印日
      let sunPos = vec2f(aspect * 0.28, 0.76);
      let sd = length(p - sunPos);
      let sun = smoothstep(0.078, 0.068, sd);
      col = mix(col, vec3f(0.8, 0.31, 0.22), sun * 0.68);

      // 流动云雾
      let mist1 = fbm(vec2f(p.x * 2.1 + t * 0.04, in.uv.y * 3.8));
      let mist2 = fbm(vec2f(p.x * 3.2 - t * 0.03, in.uv.y * 4.5 + 2.4));

      // 三重青绿水墨远山
      let mFar = 0.34 + fbm(vec2f(p.x * 1.9 + 1.2, 0.3)) * 0.22;
      let mMid = 0.22 + fbm(vec2f(p.x * 2.8 + 4.7, 0.8)) * 0.16;
      let mNear = 0.11 + fbm(vec2f(p.x * 4.1 + 8.1, 1.5)) * 0.11;

      if (in.uv.y < mFar) {
        let fade = smoothstep(mFar - 0.16, mFar, in.uv.y);
        col = mix(col, vec3f(0.56, 0.64, 0.61), (0.35 + 0.35 * fade) * (1.0 - mist1 * 0.45));
      }
      if (in.uv.y < mMid) {
        let fade = smoothstep(mMid - 0.14, mMid, in.uv.y);
        col = mix(col, vec3f(0.32, 0.4, 0.41), (0.48 + 0.35 * fade) * (1.0 - mist2 * 0.35));
      }
      if (in.uv.y < mNear) {
        let fade = smoothstep(mNear - 0.1, mNear, in.uv.y);
        col = mix(col, vec3f(0.18, 0.22, 0.24), 0.68 + 0.22 * fade);
      }

      // 山间飘渺白云带
      let cloudBand = exp(-pow((in.uv.y - 0.24) * 8.5, 2.0)) * smoothstep(0.35, 0.82, mist1);
      col = mix(col, vec3f(0.97, 0.96, 0.93), cloudBand * 0.62);

      // 专属增色：远山天际缓缓飞过的水墨归雁剪影
      if (u.fxFlag > 0.5) {
        for (var b = 0; b < 4; b = b + 1) {
          let fb = f32(b);
          let bx = fract(t * 0.032 + 0.15 + fb * 0.065) * 1.4 - 0.2;
          let by = 0.62 + sin(fb * 1.6) * 0.045 + sin(t * 0.9 + fb * 1.3) * 0.012;
          let bp = (in.uv - vec2f(bx, by)) * vec2f(aspect, 1.0);
          let wingFlap = sin(t * 4.8 + fb * 2.2) * 0.32;
          let wingY = abs(bp.x) * (0.42 + wingFlap) - bp.y;
          let bird = smoothstep(0.0045, 0.001, abs(wingY)) * smoothstep(0.022, 0.004, abs(bp.x));
          col = mix(col, vec3f(0.16, 0.2, 0.21), bird * 0.78);
        }
      }

      return vec4f(clamp(col, vec3f(0.0), vec3f(1.0)), 1.0);
    }
  `;

  // --- Scene 13: Circadian Sky (真实昼夜天空 · 随 Mac 本地时钟演进) ---
  const SHADER_CIRCADIAN = WGSL_COMMON + /* wgsl */ `
    @fragment
    fn fs(in: VsOut) -> @location(0) vec4f {
      let res = max(u.resolution, vec2f(1.0));
      let aspect = res.x / res.y;
      let m = (u.mouse - 0.5) * 0.035;
      let p = vec2f((in.uv.x - 0.5) * aspect, in.uv.y) + m * 0.25;
      let t = u.time;
      let hour = u.dayTime;

      // 计算四个时段权重（晨曦 / 白昼 / 日落 / 星夜）
      let dawnW = exp(-pow((hour - 6.4) * 0.65, 2.0));
      let dayW = smoothstep(6.5, 9.0, hour) * smoothstep(17.6, 15.2, hour);
      let sunsetW = exp(-pow((hour - 18.0) * 0.55, 2.0));
      let nightW = clamp(1.0 - max(max(dawnW, dayW), sunsetW), 0.0, 1.0);
      let wSum = max(dawnW + dayW + sunsetW + nightW, 0.001);

      let topCol = (
        vec3f(0.24, 0.34, 0.64) * dawnW +
        vec3f(0.18, 0.48, 0.85) * dayW +
        vec3f(0.16, 0.14, 0.38) * sunsetW +
        vec3f(0.015, 0.022, 0.062) * nightW
      ) / wSum;

      let botCol = (
        vec3f(0.98, 0.66, 0.56) * dawnW +
        vec3f(0.72, 0.88, 0.98) * dayW +
        vec3f(0.98, 0.44, 0.28) * sunsetW +
        vec3f(0.045, 0.06, 0.14) * nightW
      ) / wSum;

      var col = mix(botCol, topCol, smoothstep(0.0, 0.95, in.uv.y));

      // 太阳 / 月亮轨迹
      let sunAngle = (hour - 6.0) / 12.0 * 3.14159;
      let sunPos = vec2f(-cos(sunAngle) * aspect * 0.38, sin(sunAngle) * 0.68 + 0.12);
      if (hour >= 5.2 && hour <= 19.4) {
        let sd = length(p - sunPos);
        let sunCol = mix(vec3f(1.0, 0.55, 0.25), vec3f(1.0, 0.96, 0.85), dayW);
        col += sunCol * (smoothstep(0.065, 0.052, sd) * 1.2 + exp(-sd * 4.5) * 0.45);
      }

      // 夜间繁星
      if (nightW > 0.15) {
        let sg = vec2f(p.x, in.uv.y) * 24.0;
        let sr = hash22(floor(sg));
        if (sr.x > 0.82 && in.uv.y > 0.15) {
          let d = length(fract(sg) - 0.5 - (sr - 0.5) * 0.6);
          let tw = 0.65 + 0.35 * sin(t * 2.2 + sr.y * 25.0);
          col += vec3f(0.9, 0.94, 1.0) * smoothstep(0.07, 0.0, d) * tw * nightW * 0.9;
        }
      }

      // 流动体积云层
      let c1 = fbm(vec2f(p.x * 1.9 + t * 0.025, in.uv.y * 4.2));
      let c2 = fbm(vec2f(p.x * 3.4 + t * 0.04, in.uv.y * 5.8 + 3.1));
      let cloudMask = smoothstep(0.46, 0.82, c1 * 0.65 + c2 * 0.35) * smoothstep(0.06, 0.45, in.uv.y);
      let cloudCol = (
        vec3f(1.0, 0.82, 0.74) * dawnW +
        vec3f(0.98, 0.99, 1.0) * dayW +
        vec3f(1.0, 0.56, 0.42) * sunsetW +
        vec3f(0.11, 0.14, 0.26) * nightW
      ) / wSum;
      col = mix(col, cloudCol, cloudMask * 0.55);

      // 专属增色：白天晴空滑翔飞鸟群，夜间渐亮斜向银河星尘带
      if (u.fxFlag > 0.5) {
        if (nightW > 0.35) {
          let mp = mat2x2f(0.84, -0.54, 0.54, 0.84) * p;
          let mwBand = exp(-abs(mp.y - 0.04 * sin(mp.x * 3.0)) * 5.2);
          let mwDust = fbm(mp * 4.2 + vec2f(t * 0.015, 0.0));
          col += mix(vec3f(0.36, 0.52, 0.88), vec3f(0.76, 0.62, 0.92), mwDust) * mwBand * pow(mwDust, 1.8) * nightW * 0.65;
        } else {
          for (var b = 0; b < 5; b = b + 1) {
            let fb = f32(b);
            let bx = fract(t * 0.036 + 0.12 + fb * 0.055) * 1.4 - 0.2;
            let by = 0.64 + sin(fb * 1.7) * 0.05 + sin(t * 0.85 + fb * 1.2) * 0.014;
            let bp = (in.uv - vec2f(bx, by)) * vec2f(aspect, 1.0);
            let flap = sin(t * 5.2 + fb * 2.3) * 0.34;
            let wing = smoothstep(0.004, 0.001, abs(abs(bp.x) * (0.42 + flap) - bp.y)) * smoothstep(0.02, 0.003, abs(bp.x));
            col = mix(col, vec3f(0.16, 0.22, 0.30), wing * 0.65 * (1.0 - nightW));
          }
        }
      }

      return vec4f(aces(col), 1.0);
    }
  `;

  // (12) 荧光海滩：午夜黑沙滩 + 缓慢涌上的蓝眼泪生物荧光潮汐 + 湿沙星光倒影
  const SHADER_BIOLUM = WGSL_COMMON + /* wgsl */ `
    @fragment
    fn fs(v: VsOut) -> @location(0) vec4f {
      let uv = v.uv;
      let aspect = u.resolution.x / max(u.resolution.y, 1.0);
      let t = u.time * 0.34;
      let m = (u.mouse - 0.5) * 0.14;

      var col = mix(vec3f(0.012, 0.022, 0.055), vec3f(0.025, 0.048, 0.105), pow(clamp(uv.y, 0.0, 1.0), 0.7));

      // 夜空微星
      if (uv.y > 0.44) {
        let sg = floor(uv * vec2f(aspect * 78.0, 78.0));
        let sh = hash21(sg);
        if (sh > 0.992) {
          let tw = 0.5 + 0.5 * sin(u.time * 2.2 + sh * 90.0);
          col += vec3f(0.68, 0.85, 1.0) * tw * smoothstep(0.44, 0.68, uv.y) * 0.72;
        }
      }

      // 海平面与湿沙滩分界线
      let shoreBase = 0.36 + 0.028 * sin(uv.x * 4.5 + t * 0.7) + 0.015 * sin(uv.x * 11.0 - t * 1.1);
      let waveCycle = 0.5 + 0.5 * sin(t * 1.35 + uv.x * 2.2);
      let waveEdge = shoreBase + waveCycle * 0.085 + (fbm(vec2f(uv.x * 6.0 + t * 0.2, t * 0.35)) - 0.5) * 0.04;

      // 深海波纹
      let seaMask = smoothstep(shoreBase - 0.02, shoreBase + 0.05, uv.y) * (1.0 - smoothstep(0.58, 0.72, uv.y));
      let ripple = fbm(vec2f(uv.x * 7.5 + m.x * 2.0, uv.y * 16.0 - t * 0.8));
      col += vec3f(0.03, 0.14, 0.26) * seaMask * ripple * 0.65;

      // 蓝眼泪荧光浪线（主浪 + 二次退潮微光）
      let dWave1 = abs(uv.y - waveEdge);
      let foamNoise = fbm(vec2f(uv.x * 18.0 - t * 0.5, uv.y * 24.0 + t * 0.4));
      let glow1 = exp(-dWave1 * 72.0) * (0.55 + 0.85 * foamNoise);
      let waveEdge2 = shoreBase + (0.5 + 0.5 * sin(t * 1.35 - 1.9 + uv.x * 2.8)) * 0.055;
      let dWave2 = abs(uv.y - waveEdge2);
      let glow2 = exp(-dWave2 * 88.0) * (0.45 + 0.75 * foamNoise) * 0.68;

      let bioCol = mix(vec3f(0.04, 0.72, 1.0), vec3f(0.38, 0.92, 1.0), foamNoise);
      col += bioCol * (glow1 * 1.15 + glow2 * 0.85) * (0.85 + 0.22 * u.aiBusy);

      // 湿沙上的蓝光漫反射与荧光微粒
      let sandMask = 1.0 - smoothstep(waveEdge - 0.01, waveEdge + 0.02, uv.y);
      let wetRefl = exp(-max(0.0, waveEdge - uv.y) * 9.0) * sandMask;
      col += vec3f(0.02, 0.28, 0.48) * wetRefl * (0.55 + 0.45 * ripple);

      let sparkGrid = floor(vec2f(uv.x * aspect * 64.0, uv.y * 64.0));
      let spH = hash21(sparkGrid);
      if (spH > 0.986 && sandMask > 0.2) {
        let pulse = pow(0.5 + 0.5 * sin(u.time * 1.8 + spH * 50.0), 3.0);
        col += vec3f(0.22, 0.86, 1.0) * pulse * wetRefl * 0.95;
      }

      // 专属增色：午夜潮线处周期绽放的蓝眼泪荧光水母光团与涟漪星点
      if (u.fxFlag > 0.5) {
        for (var b = 0; b < 5; b = b + 1) {
          let fb = f32(b);
          let cyc = floor(u.time * 0.22 + fb * 0.37);
          let prog = fract(u.time * 0.22 + fb * 0.37);
          let bx = 0.14 + hash11(cyc * 13.7 + fb * 5.3) * 0.76;
          let by = shoreBase - 0.04 + hash11(cyc * 29.1 + fb * 9.1) * 0.18;
          let d = length((uv - vec2f(bx, by)) * vec2f(aspect, 1.0));
          let env = sin(prog * 3.14159);
          let bloom = exp(-d * 14.0) * 0.45 + exp(-pow((d - prog * 0.16) * 42.0, 2.0)) * 0.75;
          let bCol = mix(vec3f(0.06, 0.82, 1.0), vec3f(0.48, 0.72, 1.0), hash11(fb * 3.1));
          col += bCol * bloom * env * (0.6 + 0.5 * foamNoise);
        }
      }

      // 光标拂过海面激起柔和荧光涟漪
      let dm = length((uv - u.mouse) * vec2f(aspect, 1.0));
      col += vec3f(0.14, 0.76, 1.0) * exp(-dm * 7.0) * 0.22;

      return vec4f(aces(col), 1.0);
    }
  `;

  // (13) 竹林雾雨：青黛山岚 + 摇曳分层竹影 + 萤火微光与细雨丝
  const SHADER_BAMBOO = WGSL_COMMON + /* wgsl */ `
    @fragment
    fn fs(v: VsOut) -> @location(0) vec4f {
      let uv = v.uv;
      let aspect = u.resolution.x / max(u.resolution.y, 1.0);
      let t = u.time * 0.28;
      let m = (u.mouse - 0.5) * 0.06;

      // 幽静青黛渐变底色
      var col = mix(vec3f(0.024, 0.062, 0.056), vec3f(0.058, 0.145, 0.128), pow(clamp(uv.y, 0.0, 1.0), 0.85));

      // 远处林间柔和天光
      let sunDist = length((uv - vec2f(0.68 + m.x * 0.4, 0.78 + m.y * 0.3)) * vec2f(aspect, 1.0));
      col += vec3f(0.16, 0.36, 0.29) * exp(-sunDist * 2.2) * 0.55;

      // 三层摇曳竹影
      for (var layer = 0; layer < 3; layer = layer + 1) {
        let lf = f32(layer);
        let density = 7.5 + lf * 4.5;
        let sway = sin(t * (0.9 + lf * 0.25) + uv.y * 2.2 + lf * 1.7) * (0.012 + lf * 0.006) * uv.y;
        let xScaled = (uv.x + sway + m.x * (0.3 + lf * 0.25)) * aspect * density;
        let cell = floor(xScaled);
        let fx = fract(xScaled) - 0.5;
        let rnd = hash11(cell * 17.3 + lf * 31.7);
        if (rnd > 0.36) {
          let offset = (rnd - 0.65) * 0.45;
          let width = (0.065 - lf * 0.014) * (0.75 + 0.45 * hash11(cell * 5.1 + lf));
          let stalk = smoothstep(width, width * 0.45, abs(fx - offset));
          // 竹节高亮细线
          let nodeY = fract(uv.y * (4.2 + lf * 1.5) + rnd * 3.0);
          let nodeBand = exp(-abs(nodeY - 0.5) * 48.0) * stalk;
          let shade = mix(vec3f(0.042, 0.11, 0.092), vec3f(0.014, 0.036, 0.032), lf / 2.0);
          col = mix(col, shade + vec3f(0.05, 0.12, 0.09) * nodeBand, stalk * (0.34 + lf * 0.24));
        }
      }

      // 流动山岚雾气
      let mist1 = fbm(vec2f(uv.x * 3.2 - t * 0.22, uv.y * 2.4 + 1.2));
      let mist2 = fbm(vec2f(uv.x * 5.5 + t * 0.14, uv.y * 4.0));
      let mistMask = smoothstep(0.1, 0.72, mist1 * 0.65 + mist2 * 0.35) * (1.0 - smoothstep(0.55, 0.98, uv.y));
      col = mix(col, vec3f(0.14, 0.28, 0.24), mistMask * 0.38);

      // 林间飘浮暖绿萤火与细斜雨丝
      for (var i = 0; i < 12; i = i + 1) {
        let fi = f32(i);
        let fx = fract(hash11(fi * 13.7) + sin(t * 0.5 + fi * 2.1) * 0.06);
        let fy = fract(hash11(fi * 29.3) + t * (0.04 + hash11(fi * 7.1) * 0.04));
        let d = length((uv - vec2f(fx, fy)) * vec2f(aspect, 1.0));
        let blink = 0.45 + 0.55 * sin(u.time * (1.4 + hash11(fi * 3.9)) + fi * 5.0);
        col += vec3f(0.45, 0.95, 0.68) * exp(-d * 42.0) * blink * 0.52;
      }

      let rUV = vec2f((uv.x + uv.y * 0.12) * aspect * 46.0, uv.y * 12.0 + u.time * 2.4);
      let rCell = floor(rUV);
      let rF = fract(rUV);
      let rH = hash21(rCell);
      if (rH > 0.88) {
        let streak = smoothstep(0.16, 0.0, abs(rF.x - 0.5)) * smoothstep(0.0, 0.3, rF.y) * smoothstep(1.0, 0.5, rF.y);
        col += vec3f(0.42, 0.72, 0.65) * streak * 0.16;
      }

      // 专属增色：林梢斜射而下的清冷丁达尔月华光柱
      if (u.fxFlag > 0.5) {
        let beamCoord = uv.x * 1.45 - uv.y * 0.55 + sin(t * 0.35) * 0.05;
        let beam1 = exp(-pow((beamCoord - 0.18) * 9.5, 2.0));
        let beam2 = exp(-pow((beamCoord - 0.52) * 11.0, 2.0));
        let beam3 = exp(-pow((beamCoord - 0.84) * 10.0, 2.0));
        let moonRays = (beam1 * 0.75 + beam2 * 1.0 + beam3 * 0.65) * smoothstep(0.05, 0.92, uv.y);
        col += vec3f(0.32, 0.78, 0.66) * moonRays * 0.24;
      }

      return vec4f(aces(col), 1.0);
    }
  `;

  // (14) 棱镜极光：黑曜石玻璃基底 + 柔和光谱色散折射焦散光带
  const SHADER_PRISM = WGSL_COMMON + /* wgsl */ `
    @fragment
    fn fs(v: VsOut) -> @location(0) vec4f {
      let uv = v.uv;
      let aspect = u.resolution.x / max(u.resolution.y, 1.0);
      let p = (uv - 0.5) * vec2f(aspect, 1.0);
      let m = (u.mouse - 0.5) * 0.35;
      let t = u.time * 0.22;

      var col = vec3f(0.018, 0.02, 0.038);

      // 旋转斜向玻璃折射坐标系
      let ang = 0.46 + m.x * 0.25;
      let ca = cos(ang);
      let sa = sin(ang);
      let q = vec2f(p.x * ca - p.y * sa, p.x * sa + p.y * ca);

      // 三通道微错位色散焦散（模拟玻璃棱镜分光）
      let nR = fbm(vec2f(q.x * 2.2 + t * 0.45 + 0.06, q.y * 1.4 - t * 0.25));
      let nG = fbm(vec2f(q.x * 2.2 + t * 0.45,        q.y * 1.4 - t * 0.25 + 0.02));
      let nB = fbm(vec2f(q.x * 2.2 + t * 0.45 - 0.06, q.y * 1.4 - t * 0.25 - 0.02));

      let bandR = exp(-abs(q.y + (nR - 0.5) * 0.62 - m.y * 0.2) * 5.8);
      let bandG = exp(-abs(q.y + (nG - 0.5) * 0.62 - m.y * 0.2) * 6.2);
      let bandB = exp(-abs(q.y + (nB - 0.5) * 0.62 - m.y * 0.2) * 5.6);

      let spec = vec3f(
        bandR * 0.92 + bandB * 0.32,
        bandG * 0.58 + bandB * 0.48,
        bandB * 1.05 + bandR * 0.28
      );

      // 柔和棱镜边缘高光丝带
      let ridge = pow(clamp(1.0 - abs(sin(q.x * 4.5 + nG * 3.8 - t * 0.7)), 0.0, 1.0), 6.0);
      let ribbonCol = mix(vec3f(0.68, 0.34, 0.96), vec3f(0.14, 0.82, 0.96), 0.5 + 0.5 * sin(q.x * 2.0 + t));
      let warmTouch = vec3f(0.98, 0.72, 0.34) * pow(bandR, 2.2) * smoothstep(-0.3, 0.6, q.x) * 0.42;

      col += spec * 0.52 + ribbonCol * ridge * (bandG + 0.22) * 0.48 + warmTouch;
      // 专属增色：缓缓扫过黑曜石玻璃面的斜向彩虹色散折射光束 + 柔焦棱镜光斑
      if (u.fxFlag > 0.5) {
        let sweepPos = sin(t * 0.55) * 0.75;
        let bR = exp(-pow((q.x - sweepPos - 0.045) * 7.5, 2.0));
        let bG = exp(-pow((q.x - sweepPos) * 8.0, 2.0));
        let bB = exp(-pow((q.x - sweepPos + 0.045) * 7.5, 2.0));
        col += vec3f(bR * 0.65, bG * 0.48, bB * 0.78) * 0.34;
        for (var s = 0; s < 4; s = s + 1) {
          let fs = f32(s);
          let ox = sin(t * (0.34 + fs * 0.08) + fs * 2.1) * aspect * 0.32;
          let oy = cos(t * (0.28 + fs * 0.07) + fs * 1.6) * 0.26;
          let od = length(p - vec2f(ox, oy));
          let orb = smoothstep(0.085, 0.015, od) * 0.22 + exp(-abs(od - 0.072) * 58.0) * 0.32;
          let oCol = mix(vec3f(0.72, 0.38, 1.0), vec3f(0.18, 0.88, 1.0), hash11(fs * 9.7));
          col += oCol * orb;
        }
      }
      col *= 0.88 + 0.2 * u.aiBusy;

      // 细腻暗角收边
      let vig = 1.0 - smoothstep(0.45, 1.25, length(p));
      col *= 0.62 + 0.38 * vig;

      return vec4f(aces(col), 1.0);
    }
  `;

  // (15) 沙丘星夜：月色大漠层叠沙脊 + 暖琥珀沙纹 + 静谧银河流星
  const SHADER_DUNE = WGSL_COMMON + /* wgsl */ `
    @fragment
    fn fs(v: VsOut) -> @location(0) vec4f {
      let uv = v.uv;
      let aspect = u.resolution.x / max(u.resolution.y, 1.0);
      let t = u.time * 0.16;
      let m = (u.mouse - 0.5) * 0.08;

      // 暮蓝到暖琥珀地平线夜空
      var col = mix(vec3f(0.14, 0.09, 0.12), vec3f(0.028, 0.035, 0.085), smoothstep(0.28, 0.92, uv.y));
      let horizonGlow = exp(-abs(uv.y - 0.38) * 7.5);
      col += vec3f(0.42, 0.22, 0.12) * horizonGlow * 0.42;

      // 柔和弯月辉光
      let moonPos = vec2f(0.76 + m.x * 0.2, 0.76 + m.y * 0.15);
      let dMoon = length((uv - moonPos) * vec2f(aspect, 1.0));
      col += vec3f(0.96, 0.82, 0.58) * exp(-dMoon * 5.2) * 0.36;
      let moonDisc = smoothstep(0.036, 0.031, dMoon) * (1.0 - smoothstep(0.032, 0.026, length((uv - moonPos - vec2f(0.011, 0.006)) * vec2f(aspect, 1.0))));
      col += vec3f(1.0, 0.92, 0.74) * moonDisc * 0.95;

      // 夜空繁星与大漠流星（流星受专属开关控制）
      if (uv.y > 0.32) {
        let sg = floor(uv * vec2f(aspect * 88.0, 88.0));
        let sh = hash21(sg);
        if (sh > 0.991) {
          let tw = 0.5 + 0.5 * sin(u.time * 2.0 + sh * 100.0);
          col += vec3f(0.95, 0.88, 0.78) * tw * smoothstep(0.32, 0.56, uv.y) * 0.78;
        }
        if (u.fxFlag > 0.5) {
          let m1 = shootingStar(uv, aspect, u.time, 4.1);
          col += vec3f(1.0, 0.86, 0.58) * m1 * 1.1;
        }
      }

      // 三层绵延沙丘剪影与月光脊线
      let h1 = 0.34 + 0.055 * sin(uv.x * 2.6 + 0.4 + m.x * 0.6) + 0.022 * sin(uv.x * 6.2 - 1.0);
      let h2 = 0.24 + 0.048 * sin(uv.x * 3.8 + 2.3 + m.x * 1.1) + 0.016 * cos(uv.x * 8.4);
      let h3 = 0.14 + 0.038 * sin(uv.x * 5.1 + 4.2 + m.x * 1.6) + 0.012 * sin(uv.x * 11.0 + t * 0.5);

      let windRipple = 0.5 + 0.5 * sin(uv.x * 42.0 + uv.y * 90.0 + fbm(uv * 8.0 + vec2f(t * 0.3, 0.0)) * 4.5);

      if (uv.y < h1) {
        let rim1 = exp(-abs(uv.y - h1) * 55.0);
        col = mix(vec3f(0.11, 0.068, 0.064), vec3f(0.24, 0.13, 0.09), windRipple * 0.32) + vec3f(0.72, 0.44, 0.22) * rim1 * 0.52;
      }
      if (uv.y < h2) {
        let rim2 = exp(-abs(uv.y - h2) * 62.0);
        col = mix(vec3f(0.075, 0.046, 0.048), vec3f(0.18, 0.098, 0.072), windRipple * 0.38) + vec3f(0.84, 0.52, 0.24) * rim2 * 0.62;
      }
      if (uv.y < h3) {
        let rim3 = exp(-abs(uv.y - h3) * 70.0);
        col = mix(vec3f(0.045, 0.028, 0.034), vec3f(0.12, 0.065, 0.052), windRipple * 0.42) + vec3f(0.92, 0.60, 0.28) * rim3 * 0.68;
      }

      return vec4f(aces(col), 1.0);
    }
  `;

  // (16) 禅意抹茶（浅色系动态主题）：素雅青瓷茶面 + 同心枯山水涟漪 + 飘浮金箔微尘
  const SHADER_MATCHA = WGSL_COMMON + /* wgsl */ `
    @fragment
    fn fs(v: VsOut) -> @location(0) vec4f {
      let uv = v.uv;
      let aspect = u.resolution.x / max(u.resolution.y, 1.0);
      let p = (uv - 0.5) * vec2f(aspect, 1.0);
      let t = u.time * 0.32;

      // 温润素雅的抹茶青瓷底色
      let tex = fbm(uv * 6.5 + vec2f(t * 0.04, -t * 0.03));
      var col = mix(vec3f(0.86, 0.90, 0.83), vec3f(0.77, 0.84, 0.74), uv.y * 0.65 + tex * 0.35);

      // 柔和枯山水同心水波（主中心 + 次中心 + 光标微涟漪）
      let d1 = length(p - vec2f(-0.22, 0.08));
      let d2 = length(p - vec2f(0.32, -0.14));
      let dm = length((uv - u.mouse) * vec2f(aspect, 1.0));

      let r1 = sin(d1 * 28.0 - t * 2.1) * exp(-d1 * 2.4);
      let r2 = sin(d2 * 24.0 - t * 1.7 + 1.4) * exp(-d2 * 2.8);
      let rm = sin(dm * 34.0 - t * 3.0) * exp(-dm * 4.5);

      let ripple = r1 * 0.55 + r2 * 0.4 + rm * 0.45;
      col += vec3f(0.05, 0.065, 0.04) * ripple * 0.45;
      col -= vec3f(0.06, 0.04, 0.05) * max(0.0, -ripple) * 0.25;

      // 极淡的飘浮暖金箔微粒
      for (var i = 0; i < 10; i = i + 1) {
        let fi = f32(i);
        let gx = fract(hash11(fi * 19.1) + t * 0.015 + sin(t * 0.4 + fi) * 0.02);
        let gy = fract(hash11(fi * 37.7) + cos(t * 0.35 + fi * 2.0) * 0.02);
        let dg = length((uv - vec2f(gx, gy)) * vec2f(aspect, 1.0));
        col = mix(col, vec3f(0.78, 0.64, 0.32), smoothstep(0.012, 0.002, dg) * 0.42);
      }

      // 专属增色：茶面周期泛起的暖金水滴涟漪环（金继美学）
      if (u.fxFlag > 0.5) {
        let dropCyc = floor(u.time * 0.28);
        let dropP = fract(u.time * 0.28);
        let dropPos = vec2f((hash11(dropCyc * 13.1) - 0.5) * aspect * 0.7, (hash11(dropCyc * 29.7) - 0.5) * 0.6);
        let dd = length(p - dropPos);
        let goldRing = exp(-pow((dd - dropP * 0.55) * 32.0, 2.0)) * (1.0 - dropP);
        col = mix(col, vec3f(0.84, 0.68, 0.30), goldRing * 0.65);
      }

      // 柔和四周晕边，保持中心阅读区通透干净
      let vig = smoothstep(0.35, 1.25, length(p));
      col = mix(col, vec3f(0.72, 0.79, 0.69), vig * 0.28);

      return vec4f(clamp(col, vec3f(0.0), vec3f(1.0)), 1.0);
    }
  `;

  // (17) 午后窗影（浅色系动态主题）：暖白肌理墙面 + 斜射百叶窗金光 + 微风摇曳树叶斑驳投影
  const SHADER_SUNLIT = WGSL_COMMON + /* wgsl */ `
    @fragment
    fn fs(v: VsOut) -> @location(0) vec4f {
      let uv = v.uv;
      let aspect = u.resolution.x / max(u.resolution.y, 1.0);
      let t = u.time * 0.25;
      let m = (u.mouse - 0.5) * 0.05;

      // 温润暖白石膏墙肌理底色
      let plaster = fbm(uv * 11.0) * 0.045;
      var col = mix(vec3f(0.92, 0.89, 0.84), vec3f(0.84, 0.80, 0.75), (1.0 - uv.y) * 0.65 + uv.x * 0.25) + plaster;

      // 斜射百叶窗光栅（右上向左下倾斜）
      let slant = uv.y * 1.15 - uv.x * 0.42 + m.x * 0.35;
      let slat = smoothstep(-0.22, 0.38, sin(slant * 26.0));
      let winMask = smoothstep(0.05, 0.26, uv.x) * smoothstep(0.98, 0.72, uv.x) * smoothstep(0.04, 0.28, uv.y);

      // 窗外微风摇曳的树影斑驳
      let breeze = vec2f(sin(t * 0.85 + uv.y * 2.4) * 0.045, cos(t * 0.65 + uv.x * 2.0) * 0.025);
      let leafA = fbm((uv + breeze + m * 0.4) * vec2f(aspect * 3.8, 3.8) + vec2f(1.3, 0.7));
      let leafB = fbm((uv - breeze * 0.7) * vec2f(aspect * 6.2, 6.2) + vec2f(4.8, 2.1));
      let leafShadow = smoothstep(0.46, 0.68, leafA * 0.65 + leafB * 0.35);

      let sunLight = slat * winMask * (1.0 - leafShadow * 0.78);
      // 暖金午后日光叠加
      col = mix(col * 0.91, vec3f(0.99, 0.95, 0.86) + plaster * 0.5, sunLight * 0.85);
      // 柔和空气丁达尔柔光
      let glow = exp(-length((uv - vec2f(0.75, 0.82)) * vec2f(aspect, 1.0)) * 1.9);
      col += vec3f(0.08, 0.05, 0.01) * glow;

      // 专属增色：斜射日光束中缓缓飘舞的午后金色浮尘微粒
      if (u.fxFlag > 0.5) {
        for (var d = 0; d < 14; d = d + 1) {
          let fd = f32(d);
          let dx = fract(hash11(fd * 17.3) + t * 0.018 + sin(t * 0.6 + fd * 1.7) * 0.025);
          let dy = fract(hash11(fd * 29.1) - t * 0.012 + cos(t * 0.5 + fd * 2.1) * 0.02);
          let dist = length((uv - vec2f(dx, dy)) * vec2f(aspect, 1.0));
          let sparkle = 0.5 + 0.5 * sin(u.time * (1.4 + hash11(fd * 5.1)) + fd * 3.0);
          col = mix(col, vec3f(1.0, 0.97, 0.84), smoothstep(0.009, 0.001, dist) * (0.35 + 0.65 * sunLight) * sparkle * 0.85);
        }
      }

      return vec4f(clamp(col, vec3f(0.0), vec3f(1.0)), 1.0);
    }
  `;

  // (18) 长安雨巷：深夜蓝靛雨巷 + 暖红宫灯散景 + 湿润青石板倒影与细雨
  const SHADER_CHANGAN = WGSL_COMMON + /* wgsl */ `
    @fragment
    fn fs(v: VsOut) -> @location(0) vec4f {
      let uv = v.uv;
      let aspect = u.resolution.x / max(u.resolution.y, 1.0);
      let t = u.time * 0.3;
      let m = (u.mouse - 0.5) * 0.06;

      // 深夜雨巷青灰蓝底色
      var col = mix(vec3f(0.022, 0.026, 0.048), vec3f(0.045, 0.052, 0.085), smoothstep(0.25, 0.95, uv.y));

      // 沿街透视屋檐暗影
      let roofL = smoothstep(0.26, 0.14, uv.x + uv.y * 0.12);
      let roofR = smoothstep(0.74, 0.86, uv.x - uv.y * 0.12);
      col *= 1.0 - (roofL + roofR) * 0.52;

      // 5 盏暖红/琥珀和纸灯笼（上空光源 + 下半湿青石板拉长倒影）
      for (var i = 0; i < 5; i = i + 1) {
        let fi = f32(i);
        let lx = 0.16 + fi * 0.17 + sin(t * 0.7 + fi * 1.9) * 0.012 + m.x * (0.4 + fi * 0.08);
        let ly = 0.56 + hash11(fi * 11.7) * 0.22 + m.y * 0.2;
        let sway = 0.88 + 0.12 * sin(u.time * (1.8 + fi * 0.4) + fi * 3.1);
        let lanternCol = mix(vec3f(1.0, 0.28, 0.14), vec3f(1.0, 0.64, 0.22), hash11(fi * 5.3));

        // 纸灯笼光晕
        let d = length((uv - vec2f(lx, ly)) * vec2f(aspect, 1.0));
        col += lanternCol * (exp(-d * 18.0) * 0.72 + exp(-d * 5.2) * 0.24) * sway;

        // 湿润石板路面倒影（uv.y < 0.42）
        if (uv.y < 0.44) {
          let ripple = (fbm(vec2f(uv.x * 16.0, uv.y * 28.0 - t * 0.8)) - 0.5) * 0.035;
          let rx = abs(uv.x - lx + ripple) * aspect;
          let ry = max(0.0, 0.44 - uv.y);
          let refl = exp(-rx * 16.0) * exp(-ry * 3.8) * smoothstep(0.44, 0.34, uv.y);
          col += lanternCol * refl * 0.52 * sway;
        }
      }

      // 细斜雨丝
      let rUV = vec2f((uv.x + uv.y * 0.15) * aspect * 52.0, uv.y * 10.0 + u.time * 3.2);
      let rCell = floor(rUV);
      let rF = fract(rUV);
      if (hash21(rCell) > 0.86) {
        let streak = smoothstep(0.14, 0.0, abs(rF.x - 0.5)) * smoothstep(0.0, 0.3, rF.y) * smoothstep(1.0, 0.4, rF.y);
        col += vec3f(0.68, 0.74, 0.88) * streak * 0.18;
      }

      // 专属增色：盛唐夜空缓缓升空的暖金孔明灯
      if (u.fxFlag > 0.5) {
        for (var k = 0; k < 6; k = k + 1) {
          let fk = f32(k);
          let kx = fract(hash11(fk * 23.1) + sin(t * 0.35 + fk * 2.1) * 0.035);
          let ky = 0.38 + fract(hash11(fk * 11.3) + t * (0.045 + hash11(fk * 4.7) * 0.035)) * 0.68;
          let kp = (uv - vec2f(kx, ky)) * vec2f(aspect, 1.0);
          let body = smoothstep(0.016, 0.006, length(vec2f(kp.x * 1.3, kp.y * 0.95)));
          let aura = exp(-length(kp) * 28.0);
          let flick = 0.82 + 0.18 * sin(u.time * 3.2 + fk * 4.0);
          col += vec3f(1.0, 0.72, 0.28) * (body * 0.95 + aura * 0.55) * flick * smoothstep(0.38, 0.48, ky);
        }
      }

      return vec4f(aces(col), 1.0);
    }
  `;

  // (19) 极地雪夜：深靛蓝雪夜天幕 + 远方暖木屋微光 + 三层景深轻柔飘雪
  const SHADER_SNOWFALL = WGSL_COMMON + /* wgsl */ `
    fn snowLayer(uv: vec2f, scale: f32, speed: f32, drift: f32, t: f32) -> f32 {
      var st = vec2f(uv.x + sin(t * 0.45 + uv.y * 3.0 + drift) * 0.03, uv.y + t * speed) * scale;
      let id = floor(st);
      let gv = fract(st) - 0.5;
      let rnd = hash22(id + vec2f(drift, drift * 1.7));
      if (rnd.x < 0.52) { return 0.0; }
      let pos = (rnd - 0.5) * 0.72;
      let d = length(gv - pos);
      let rad = 0.045 + (rnd.x - 0.52) * 0.11;
      return smoothstep(rad, rad * 0.15, d) * (0.45 + 0.55 * rnd.y);
    }

    @fragment
    fn fs(v: VsOut) -> @location(0) vec4f {
      let uv = v.uv;
      let aspect = u.resolution.x / max(u.resolution.y, 1.0);
      let t = u.time;
      let m = (u.mouse - 0.5) * 0.06;

      // 极地深靛蓝暮夜渐变
      var col = mix(vec3f(0.05, 0.08, 0.16), vec3f(0.015, 0.024, 0.062), smoothstep(0.15, 0.92, uv.y));

      // 远景柔和雪丘与暖黄木屋灯火
      let hill = 0.18 + 0.045 * sin(uv.x * 3.4 + 0.8 + m.x) + 0.018 * cos(uv.x * 7.2);
      let cabinDist = length((uv - vec2f(0.72 + m.x * 0.5, hill + 0.015)) * vec2f(aspect, 1.0));
      col += vec3f(1.0, 0.68, 0.30) * exp(-cabinDist * 11.0) * 0.58;
      col += vec3f(1.0, 0.82, 0.52) * exp(-cabinDist * 38.0) * 0.72;

      if (uv.y < hill) {
        let rim = exp(-abs(uv.y - hill) * 55.0);
        col = mix(vec3f(0.06, 0.09, 0.16), vec3f(0.14, 0.19, 0.29), rim) + vec3f(0.85, 0.55, 0.25) * exp(-cabinDist * 8.0) * 0.28;
      }

      // 三层景深飘雪
      let p = vec2f(uv.x * aspect, uv.y) + m * 0.35;
      let s1 = snowLayer(p, 18.0, 0.065, 1.1, t) * 0.38;
      let s2 = snowLayer(p + vec2f(2.4, 0.8), 11.0, 0.095, 3.7, t) * 0.58;
      let s3 = snowLayer(p + vec2f(5.1, 1.9), 6.5, 0.13, 7.3, t) * 0.72;
      col += vec3f(0.86, 0.93, 1.0) * (s1 + s2 + s3);

      // 专属增色：雪夜高空轻柔舞动的极地冰蓝淡极光纱幕
      if (u.fxFlag > 0.5 && uv.y > 0.36) {
        let aw = sin(uv.x * 4.2 + t * 0.22) * 0.09 + (fbm(vec2f(uv.x * 2.5 + t * 0.07, 1.2)) - 0.5) * 0.16;
        let dy = uv.y - (0.58 + aw);
        let veil = exp(-max(dy, 0.0) * 6.0) * smoothstep(-0.08, 0.04, dy);
        let aCol = mix(vec3f(0.16, 0.88, 0.72), vec3f(0.38, 0.58, 1.0), smoothstep(0.0, 0.25, dy));
        col += aCol * veil * 0.34;
      }

      return vec4f(aces(col), 1.0);
    }
  `;

  // (20) 远海海平线（Open Sea Horizon · 真实尺度 3D 涌浪 + JONSWAP 域拖拽液态波鳞 + 能量守恒水光 + 拟真海上闪电）
  const SHADER_OPENSEA = WGSL_COMMON + /* wgsl */ `
    // 短峰弯曲波群 + 物理域拖拽海浪高度场（彻底消除平行长波交叉产生的菱形格子味）：
    // 每阶波脊沿垂直方向做双无理频相位弯曲（bend）与波群包络调制（packet），使平海也呈自然短峰流动水纹
    fn waveHeight(pos_in: vec2f, iters: i32, t: f32, waveNorm: f32, freqCap: f32) -> f32 {
      var p = pos_in;
      let dragScale = mix(0.28, 0.44, waveNorm);
      // 波浪越大，主涌浪波长越宏大（频率从 0.62 降至 0.19），真正呈现大洋涌浪体量变化
      var freq = mix(0.62, 0.19, waveNorm);
      var speed = mix(0.85, 1.55, waveNorm);
      var weight = 1.0;
      var sumVal = 0.0;
      var sumW = 0.0;

      for (var i = 0; i < iters; i = i + 1) {
        if (i >= 6 && freq > freqCap) { break; }
        let fi = f32(i);
        // JONSWAP 风锥角分布：主涌浪收敛在主风向 ±22°，微浪逐阶自然散开
        let hDir = hash11(fi * 19.37 + 1.13) * 2.0 - 1.0;
        let spread = mix(0.36, 1.16, clamp(fi / 14.0, 0.0, 1.0));
        let ang = 0.14 + hDir * spread;
        let dir = vec2f(sin(ang), cos(ang));
        let perp = vec2f(-dir.y, dir.x);
        let phOff = hash11(fi * 53.71 + 7.9) * 6.283185;

        // 核心去格子项：沿波脊横向做双无理频弯曲与短峰波群包络，彻底打碎平面波正交网格！
        let tr = dot(p, perp) * freq;
        let bend = sin(tr * 0.31 + t * 0.21 + phOff * 1.73) * 1.25
                 + sin(tr * 0.67 - t * 0.15 + phOff * 3.11) * 0.55;
        let packet = 0.62 + 0.38 * sin(tr * 0.23 - t * 0.13 + phOff * 2.37);

        let ph = dot(p, dir) * freq + bend + t * speed + phOff;
        let w = exp(sin(ph) - 1.0) * packet;
        let dw = -w * cos(ph);
        // 流体域拖拽：微浪自然聚拢在涌浪迎风坡，波谷丝滑流动
        p += dir * (dw * weight * dragScale);
        sumVal += w * weight;
        sumW += weight;
        if (i == 3) {
          freq = max(freq * 1.46, 0.98);
          weight *= mix(0.76, 0.48, waveNorm);
        } else {
          freq *= 1.19;
          weight *= 0.815;
        }
        speed *= 1.06;
      }
      return sumVal / max(sumW, 0.001);
    }

    // 高精度 14 步紧致包围层 3D 海面求交（y ∈ [0, waveDepth]）：大浪零穿透、零平底灰块伪影
    fn traceOceanSlab(ro: vec3f, rd: vec3f, waveDepth: f32, t: f32, waveNorm: f32) -> f32 {
      let maxD = 260.0;
      let invNegY = 1.0 / max(-rd.y, 0.0015);
      let tHi = max(0.6, (ro.y - waveDepth) * invNegY);
      if (tHi >= maxD) {
        return -1.0;
      }
      let tLo = min(maxD, ro.y * invNegY);
      let span = max(tLo - tHi, 0.05);
      let stepT = span / 14.0;
      var prevT = tHi;
      for (var i = 1; i <= 14; i = i + 1) {
        let curT = tHi + stepT * f32(i);
        let pos = ro + rd * curT;
        let h = waveHeight(pos.xz, 7, t, waveNorm, 6.0) * waveDepth;
        if (pos.y <= h) {
          var a = prevT;
          var b = curT;
          for (var j = 0; j < 5; j = j + 1) {
            let mid = 0.5 * (a + b);
            let mp = ro + rd * mid;
            let mh = waveHeight(mp.xz, 7, t, waveNorm, 6.0) * waveDepth;
            if (mp.y <= mh) {
              b = mid;
            } else {
              a = mid;
            }
          }
          return 0.5 * (a + b);
        }
        prevT = curT;
      }
      // 若光线滑过所有涌浪峰顶直抵远方，则按远天处理，绝不强制拍平到 y=0 地面！
      return -1.0;
    }

    // 真实物理液态法线（最多 26 阶域拖拽毛细波 + 像素级 Nyquist 截止）：保留真实斜率而非虚假拉爆反光
    fn oceanLiquidNormal(xz: vec2f, dist: f32, waveDepth: f32, t: f32, waveNorm: f32) -> vec3f {
      let eps = max(0.008, dist * 0.0014);
      let freqCap = clamp(420.0 / max(dist, 2.2), 4.0, 72.0);
      let hC = waveHeight(xz, 26, t, waveNorm, freqCap) * waveDepth;
      let hX = waveHeight(xz + vec2f(eps, 0.0), 26, t, waveNorm, freqCap) * waveDepth;
      let hZ = waveHeight(xz + vec2f(0.0, eps), 26, t, waveNorm, freqCap) * waveDepth;
      // 随波浪大小平滑增强微浪立体感（平海清柔平滑，高海况波面紧实起伏）
      let relief = mix(0.92, 1.28, waveNorm);
      return normalize(vec3f((hC - hX) * relief, eps, (hC - hZ) * relief));
    }

    // 能量守恒柔和海天大气（彻底消除过曝铬金属感，夕阳温润如铜金丝绸，白昼沉静如北欧深海）
    fn seaSkyFast(rd: vec3f, sunDir: vec3f, dayMix: f32, forRefl: bool) -> vec3f {
      let y = max(rd.y, 0.0);
      let zenith = mix(vec3f(0.048, 0.056, 0.092), vec3f(0.088, 0.114, 0.132), dayMix);
      let midCol = mix(vec3f(0.150, 0.108, 0.125), vec3f(0.122, 0.158, 0.176), dayMix);
      let horiz  = mix(vec3f(0.42,  0.22,  0.15),  vec3f(0.185, 0.238, 0.258), dayMix);

      let y3 = min(y * 3.6, 1.0);
      var sky = mix(horiz, midCol, sqrt(y3));
      sky = mix(sky, zenith, sqrt(min(y, 1.0)) * 0.88);

      let sunCos = max(dot(rd, sunDir), 0.0);
      let sc2 = sunCos * sunCos;
      let sc6 = sc2 * sc2 * sc2;
      let sunWarm = mix(vec3f(0.72, 0.36, 0.20), vec3f(0.14, 0.22, 0.24), dayMix);
      sky += sunWarm * sc6 * mix(0.42, 0.07, dayMix);
      let sc18 = sc6 * sc6 * sc6;
      let sc54 = sc18 * sc18 * sc18;
      sky += mix(vec3f(0.88, 0.62, 0.38), vec3f(0.24, 0.34, 0.36), dayMix) * sc54 * mix(0.42, 0.04, dayMix);

      // 反射通道严格能量守恒（水体表面吸收部分天光，绝不倒映出比天空更刺眼的过曝白光）
      if (forRefl) {
        sky *= mix(0.78, 0.96, dayMix);
      }
      return sky;
    }

    // 锯齿状自然分叉电弧折线偏移（针对可见海天仰角 [0, 0.195] 标定自然紧致的纵深拐折）
    fn boltJitter(y: f32, seed: f32) -> f32 {
      let a = abs(fract(y * 12.5 + seed * 7.13) - 0.5) - 0.25;
      let b = abs(fract(y * 31.7 + seed * 19.4) - 0.5) - 0.25;
      let c = abs(fract(y * 72.3 + seed * 41.7) - 0.5) - 0.25;
      let d = abs(fract(y * 148.0 + seed * 83.2) - 0.5) - 0.25;
      return a * 0.105 + b * 0.046 + c * 0.020 + d * 0.008;
    }

    // 计算当前帧的海上雷暴闪电状态：vec4(flashEnv, boltAz, hasBolt, seed)
    fn oceanStormState(timeSec: f32, stormInt: f32) -> vec4f {
      if (stormInt <= 0.005) {
        return vec4f(0.0);
      }
      // 随强度调节落雷间隔：微弱远雷约 9.0s 一次，强风暴约 2.6s 一次
      let period = mix(9.0, 2.6, stormInt);
      let slot = floor(timeSec / period);
      let localT = fract(timeSec / period) * period;
      let seed = hash11(slot * 17.31 + 3.7);
      let seed2 = hash11(slot * 43.17 + 11.2);
      // 保持真实大自然的不规则落雷节奏，不做机械节拍器
      let triggerProb = mix(0.55, 0.96, stormInt);
      if (seed > triggerProb) {
        return vec4f(0.0);
      }
      let startOff = seed2 * period * 0.52;
      let age = localT - startOff;
      if (age < 0.0 || age > 0.88) {
        return vec4f(0.0);
      }
      // 拟真多重回击闪烁包络：主闪锐峰 + 0.16s 二次回击 + 可选三次余闪 + 云层余辉
      let stroke1 = exp(-age * 11.5);
      let dt2 = age - 0.17;
      let stroke2 = 0.88 * exp(-dt2 * dt2 * 260.0);
      let dt3 = age - 0.34;
      let stroke3 = select(0.0, 0.52 * exp(-dt3 * dt3 * 220.0), seed2 > 0.45);
      let afterglow = 0.28 * exp(-age * 3.8);
      let env = clamp((stroke1 + stroke2 + stroke3 + afterglow) * mix(0.82, 1.32, stormInt), 0.0, 1.45);

      // 避开左侧边栏盲区，将落雷方位落在可视开阔海面 [-0.36, +0.64]
      let boltAz = -0.36 + hash11(slot * 71.9 + 5.3) * 1.00;
      // 约 75% 为云对海锯齿分叉主闪电，25% 为云内片状隐闪（只点亮积雨云与海面反射）
      let hasBolt = select(0.0, 1.0, hash11(slot * 29.3 + 1.9) < mix(0.65, 0.86, stormInt));
      return vec4f(env, boltAz, hasBolt, seed + slot * 0.137);
    }

    // 渲染天际雷暴云内闪 + 锯齿分叉主闪电柱与双侧支电弧（精准适配可见海天仰角 [0, 0.20]）
    fn oceanStormSky(rd: vec3f, storm: vec4f) -> vec3f {
      let flash = storm.x;
      if (flash <= 0.002 || rd.y < -0.015) {
        return vec3f(0.0);
      }
      let boltAz = storm.y;
      let hasBolt = storm.z;
      let seed = storm.w;
      let az = rd.x / max(rd.z, 0.2);
      let el = max(rd.y, 0.0);

      // 1) 积雨云底片状内闪（低空雷暴云层内部透出的冰蓝白电晕）
      let cloudP = vec2f(az * 3.0 + seed * 3.1, el * 14.0);
      let cloudDensity = noise(cloudP) * 0.62 + noise(cloudP * 2.3 + vec2f(1.7, -0.9)) * 0.38;
      let cloudDist = length(vec2f((az - boltAz) * 1.35, (el - 0.115) * 6.2));
      let sheetGlow = exp(-cloudDist * 2.15) * (0.48 + 0.90 * cloudDensity) * smoothstep(0.0, 0.032, el);
      let horizonBounce = exp(-abs(az - boltAz) * 2.1) * exp(-el * 15.0) * 0.52;
      var light = vec3f(0.56, 0.76, 1.05) * (sheetGlow * 0.92 + horizonBounce) * flash;

      // 2) 云对海锯齿分叉主闪电（顶部隐于云底 el≈0.19，底部直落海平线后方并被 3D 涌浪自然遮挡）
      if (hasBolt > 0.5 && abs(az - boltAz) < 0.30 && el < 0.24) {
        let tilt = (hash11(seed * 31.7) - 0.5) * 0.34;
        let topFade = smoothstep(0.215, 0.155, el);
        let botFade = smoothstep(-0.008, 0.012, rd.y);
        let mainX = boltAz + tilt * (0.16 - el) + boltJitter(el, seed);
        let mainX2 = boltAz + tilt * (0.16 - (el + 0.004)) + boltJitter(el + 0.004, seed);
        let mSlope = (mainX2 - mainX) * 250.0;
        let dMain = abs(az - mainX) / sqrt(1.0 + min(mSlope * mSlope, 9.0));
        let coreW = mix(0.0014, 0.0022, clamp(el * 5.0, 0.0, 1.0));
        let core = exp(-dMain / coreW);
        let halo = exp(-dMain / 0.015) * 0.52 + exp(-dMain / 0.062) * 0.18;
        let boltVis = topFade * botFade;
        light += (vec3f(1.0, 0.99, 1.0) * core * 3.4 + vec3f(0.52, 0.80, 1.05) * halo * 1.9) * boltVis * flash;

        // 侧支分叉 1（中上部向一侧斜劈）
        let b1Top = 0.095 + hash11(seed * 53.1) * 0.065;
        let b1Bot = max(0.010, b1Top - (0.055 + hash11(seed * 67.3) * 0.055));
        if (el < b1Top && el > b1Bot) {
          let b1Dir = select(-1.0, 1.0, hash11(seed * 19.7) > 0.5);
          let b1Base = boltAz + tilt * (0.16 - b1Top) + boltJitter(b1Top, seed);
          let b1T = (b1Top - el) / max(b1Top - b1Bot, 0.008);
          let b1X = b1Base + b1Dir * b1T * 0.095 + boltJitter(el * 1.45, seed + 4.2) * 0.52;
          let b1X2 = b1Base + b1Dir * ((b1Top - (el + 0.004)) / max(b1Top - b1Bot, 0.008)) * 0.095 + boltJitter((el + 0.004) * 1.45, seed + 4.2) * 0.52;
          let b1Slope = (b1X2 - b1X) * 250.0;
          let dB1 = abs(az - b1X) / sqrt(1.0 + min(b1Slope * b1Slope, 9.0));
          let b1Fade = (1.0 - b1T * 0.78) * smoothstep(b1Bot, b1Bot + 0.014, el);
          let b1Core = exp(-dB1 / 0.0010);
          let b1Halo = exp(-dB1 / 0.010) * 0.38;
          light += (vec3f(0.96, 0.98, 1.0) * b1Core * 2.1 + vec3f(0.46, 0.76, 1.0) * b1Halo) * b1Fade * flash;
        }

        // 侧支分叉 2（中下部向另一侧分出细支）
        let b2Top = 0.055 + hash11(seed * 89.3) * 0.055;
        let b2Bot = max(0.006, b2Top - 0.048);
        if (el < b2Top && el > b2Bot) {
          let b2Dir = select(1.0, -1.0, hash11(seed * 19.7) > 0.5);
          let b2Base = boltAz + tilt * (0.16 - b2Top) + boltJitter(b2Top, seed);
          let b2T = (b2Top - el) / max(b2Top - b2Bot, 0.008);
          let b2X = b2Base + b2Dir * b2T * 0.072 + boltJitter(el * 1.75, seed + 9.1) * 0.42;
          let b2X2 = b2Base + b2Dir * ((b2Top - (el + 0.004)) / max(b2Top - b2Bot, 0.008)) * 0.072 + boltJitter((el + 0.004) * 1.75, seed + 9.1) * 0.42;
          let b2Slope = (b2X2 - b2X) * 250.0;
          let dB2 = abs(az - b2X) / sqrt(1.0 + min(b2Slope * b2Slope, 9.0));
          let b2Fade = (1.0 - b2T * 0.82) * smoothstep(b2Bot, b2Bot + 0.012, el);
          let b2Core = exp(-dB2 / 0.00085);
          let b2Halo = exp(-dB2 / 0.0085) * 0.32;
          light += (vec3f(0.94, 0.97, 1.0) * b2Core * 1.65 + vec3f(0.45, 0.74, 1.0) * b2Halo) * b2Fade * flash;
        }
      }

      return light;
    }

    @fragment
    fn fs(v: VsOut) -> @location(0) vec4f {
      let uv = v.uv;
      let aspect = u.resolution.x / max(u.resolution.y, 1.0);
      let p = (uv - 0.5) * vec2f(aspect, 1.0);
      let m = (u.mouse - 0.5);

      let waveNorm = clamp(u.extra0, 0.08, 1.0);
      let dayMix = smoothstep(0.16, 0.56, clamp(u.extra1, 0.0, 1.0));
      let stormInt = clamp(u.extra2, 0.0, 1.0);
      let storm = oceanStormState(u.time, stormInt);

      // 波浪大小真正控制 3D 浪高（0.35m 平静薄涟 ~ 3.65m 汹涌巨浪）与流速，且保持机位固定让巨浪扑面抬升！
      let waveCurve = waveNorm * (0.45 + 0.55 * waveNorm);
      let waveDepth = mix(0.32, 3.65, waveCurve);
      let tWave = u.time * mix(0.38, 0.88, waveNorm);

      let sunElev = mix(0.085, 0.46, dayMix);
      let sunAz = mix(0.08, 0.36, dayMix) + m.x * 0.08;
      let sunDir = normalize(vec3f(sunAz, sunElev, 1.0));

      // 固定海平线机位高度（4.9m），高海况下 3.5m 级巨浪会真实隆起并勾勒出起伏的海丘地平线
      let ro = vec3f(m.x * 1.6, 4.9, tWave * 1.25);
      let pitch = -0.155 - m.y * 0.022;
      let cp = cos(pitch);
      let sp = sin(pitch);
      let rawRd = normalize(vec3f(p.x * 1.08, p.y * 1.08, 1.48));
      let rd = normalize(vec3f(rawRd.x, rawRd.y * cp + rawRd.z * sp, -rawRd.y * sp + rawRd.z * cp));

      let stormMood = mix(1.0, 0.82, smoothstep(0.45, 1.0, stormInt));
      let skyBase = seaSkyFast(rd, sunDir, dayMix, false) * stormMood;
      let skyFlash = oceanStormSky(rd, storm);
      var col = skyBase + skyFlash;

      if (rd.y < -0.001) {
        let hitT = traceOceanSlab(ro, rd, waveDepth, tWave, waveNorm);
        if (hitT > 0.0) {
          let hitPos = ro + rd * hitT;
          let dist = hitT;
          let normal = oceanLiquidNormal(hitPos.xz, dist, waveDepth, tWave, waveNorm);

          let viewDir = -rd;
          let ndotv = max(dot(normal, viewDir), 0.02);
          let omv = 1.0 - ndotv;
          let omv2 = omv * omv;
          // 自然克制的真实水体菲涅尔（上限 0.72，保留深海通透质感而不泛白过曝）
          let fresnel = clamp(0.03 + 0.72 * omv2 * omv2 * omv, 0.03, 0.72);

          let reflDir = reflect(rd, normal);
          let reflRay = normalize(vec3f(reflDir.x, max(reflDir.y, 0.02), reflDir.z));
          var reflCol = seaSkyFast(reflRay, sunDir, dayMix, true) * stormMood;
          if (storm.x > 0.002) {
            reflCol += oceanStormSky(reflRay, storm) * 0.78;
          }

          // 深海青蓝体散射：浪谷深邃沉静，高海况大浪的迎光面与薄浪峰透出清澈海青层次
          let deepCol = mix(vec3f(0.006, 0.015, 0.026), vec3f(0.006, 0.024, 0.034), dayMix);
          let sssCol  = mix(vec3f(0.042, 0.105, 0.125), vec3f(0.026, 0.118, 0.136), dayMix);
          let crestN  = clamp(hitPos.y / max(waveDepth, 0.1), 0.0, 1.0);
          let backLit = pow(max(dot(viewDir, normalize(-sunDir + normal * 0.45)), 0.0), 3.0);
          let upLight = max(dot(normal, normalize(vec3f(0.12, 0.86, 0.48))), 0.0);
          let waterBody = deepCol + sssCol * clamp(crestN * 0.48 + backLit * 0.24 + upLight * 0.16, 0.0, 0.88);

          var water = mix(waterBody, reflCol, fresnel);

          // 柔和不刺眼的电影级水光（夕阳呈温润琥珀铜金丝光，白昼呈细腻冷银微光，绝不过曝发白）
          let halfVec = normalize(sunDir + viewDir);
          let nh = max(dot(normal, halfVec), 0.0);
          let nh4 = nh * nh * nh * nh;
          let nh16 = nh4 * nh4 * nh4 * nh4;
          let nh64 = nh16 * nh16 * nh16 * nh16;
          let nh256 = nh64 * nh64 * nh64 * nh64;
          let specTint = mix(vec3f(0.92, 0.56, 0.34), vec3f(0.58, 0.76, 0.80), dayMix);
          let fxBoost = 1.0 + u.fxFlag * 0.32;
          water += specTint * (nh256 * mix(0.95, 0.18, dayMix) * fxBoost + nh64 * mix(0.14, 0.02, dayMix));

          // 闪电瞬间同步照亮湿润液态海面（镜面冰蓝倒影 + 浪脊电光）
          if (storm.x > 0.002) {
            let boltDir = normalize(vec3f(storm.y, 0.14, 1.0));
            let bHalf = normalize(boltDir + viewDir);
            let bnh = max(dot(normal, bHalf), 0.0);
            let bnh4 = bnh * bnh * bnh * bnh;
            let bnh16 = bnh4 * bnh4 * bnh4 * bnh4;
            let bnh128 = bnh16 * bnh16 * bnh16 * bnh16 * bnh16 * bnh16 * bnh16 * bnh16;
            let bDiff = max(dot(normal, boltDir), 0.0);
            water += vec3f(0.56, 0.78, 1.0) * (bnh128 * 1.6 + bnh16 * 0.24 + bDiff * 0.08) * storm.x;
          }

          // 仅在真正高海况（>50）最陡峭的浪尖浮现纤细蕾丝白沫，彻底杜绝大块灰色补丁！
          let foamStr = smoothstep(0.50, 0.88, waveNorm);
          if (foamStr > 0.01 && crestN > 0.64 && dist < 130.0) {
            let slope = clamp(1.0 - normal.y, 0.0, 1.0);
            let fp = hitPos.xz * 1.15 + vec2f(tWave * 0.25, -tWave * 0.18);
            let fLace = noise(fp) * 0.55 + noise(fp * 2.7 + vec2f(2.1, -1.4)) * 0.45;
            let foamScore = smoothstep(0.68, 0.94, crestN) * smoothstep(0.12, 0.46, slope) * smoothstep(0.46, 0.78, fLace);
            let foamMask = foamScore * foamStr * (0.65 + 0.35 * u.fxFlag) * exp(-dist * 0.011);
            let foamCol = mix(vec3f(0.80, 0.68, 0.58), vec3f(0.62, 0.76, 0.80), dayMix);
            water = mix(water, foamCol, clamp(foamMask * 0.58, 0.0, 0.48));
          }

          // 远海柔和海雾自然衔接（不再用直尺硬切地平线，让大浪 3D 起伏自然呈现）
          let fog = 1.0 - exp(-dist * dist * 0.000052);
          col = mix(water, skyBase + skyFlash * 0.85, clamp(fog, 0.0, 1.0));
        }
      }

      let vig = 1.0 - smoothstep(0.65, 1.62, length(p * vec2f(0.75, 1.0)));
      col *= 0.90 + 0.10 * vig;

      return vec4f(aces(col), 1.0);
    }
  `;

  const SHADER_MAP = {
    opensea: SHADER_OPENSEA,
    cyberrain: SHADER_CYBERRAIN,
    cosmic: SHADER_COSMIC,
    blackhole: SHADER_BLACKHOLE,
    aurora: SHADER_AURORA,
    synthwave: SHADER_SYNTHWAVE,
    abyssal: SHADER_ABYSSAL,
    chrome: SHADER_CHROME,
    sakura: SHADER_SAKURA,
    ember: SHADER_EMBER,
    inkwash: SHADER_INKWASH,
    circadian: SHADER_CIRCADIAN,
    biolum: SHADER_BIOLUM,
    bamboo: SHADER_BAMBOO,
    prism: SHADER_PRISM,
    dune: SHADER_DUNE,
    matcha: SHADER_MATCHA,
    sunlit: SHADER_SUNLIT,
    changan: SHADER_CHANGAN,
    snowfall: SHADER_SNOWFALL,
  };
  const SCENE_COLORS = {
    opensea: ["#8fe9e4", "#5ebbc2", "#b8f5f1"],
    cyberrain: ["#22d3ee", "#f43f8e", "#a855f7"],
    cosmic: ["#8aa8ff", "#c084fc", "#f3b58e"],
    blackhole: ["#f59e0b", "#fb923c", "#fde68a"],
    aurora: ["#34d399", "#38bdf8", "#a78bfa"],
    synthwave: ["#f43f8e", "#22d3ee", "#facc15"],
    abyssal: ["#2dd4bf", "#38bdf8", "#818cf8"],
    wallpaper: ["#f59e0b", "#38bdf8", "#f472b6"],
    chrome: ["#e2e8f0", "#a78bfa", "#38bdf8"],
    sakura: ["#f9a8d4", "#fbcfe8", "#c4b5fd"],
    ember: ["#f97316", "#ef4444", "#fde047"],
    inkwash: ["#c84b31", "#4a665f", "#242c30"],
    circadian: ["#fb923c", "#38bdf8", "#fde68a"],
    biolum: ["#38bdf8", "#22d3ee", "#818cf8"],
    bamboo: ["#34d399", "#6ee7b7", "#a7f3d0"],
    prism: ["#c084fc", "#38bdf8", "#fbbf24"],
    dune: ["#f59e0b", "#fb923c", "#fde68a"],
    matcha: ["#4d7c5b", "#9b7b35", "#2d4234"],
    sunlit: ["#b87a3d", "#d9a05b", "#5c4a38"],
    changan: ["#f97316", "#ef4444", "#fbbf24"],
    snowfall: ["#93c5fd", "#e0f2fe", "#fbbf24"],
    none: ["#d97757", "#e8a87c", "#f2ece2"],
  };
