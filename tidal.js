/* ============================================================================
 * OpenSea FFT Ocean Engine — 原生多级联海洋频谱与物理涟漪内核（零依赖）
 * - 3 级联 128×128 Compute 2D IFFT 海洋谱 + 雅可比时间衰减白沫 + 双层风纹气泡幕
 * - 256×256 GPU 波动方程 Ping-Pong 物理交互拨水涟漪
 * - 8 套深色高可读海洋光学色板（含极光幕倒影、冰岛玄海、青岚晨雾、绯红暮海）
 * - 12 套精选远海海况预设 + 共享主画布懒初始化（切换至其他场景 0% 算力占用）
 * ============================================================================ */
// Adapted from Warm Atelier (MIT, see LICENSE.warm-atelier).
const tideOcean = (() => {
  const N = 128;
  const CASCADES = 3;
  const RN = 256;
  const PATCH_L = [210.0, 39.0, 7.6];

  const OPENSEA_PRESET_GROUPS = [
    { title: "沉静耐看", keys: ["northsea", "glassy", "jade_mist"] },
    { title: "晨昏光影", keys: ["sunset", "crimson_twilight", "cobalt_day"] },
    { title: "风暴深海", keys: ["storm", "night_thunder", "arctic_fjord"] },
    { title: "夜色微光", keys: ["moon", "aurora_sea", "coral_shoal"] },
  ];

  const OPENSEA_PRESETS = {
    northsea: {
      label: "北海写实",
      tip: "经典北海冷石板大洋，真实涌浪层次、克制白沫与远处隐雷",
      accent: "#8fe9e4",
      mood: "cool",
      windSpeed: 13.5,
      windDir: 22,
      jonswapGamma: 3.3,
      choppiness: 1.15,
      waveHeight: 1.05,
      detailWeight: 1.0,
      timeSpeed: 0.9,
      daylight: 78,
      palette: "northsea",
      cloudCover: 42,
      useClouds: true,
      useBrunetonGGX: true,
      specStrength: 1.0,
      fresnelScale: 0.92,
      sssStrength: 1.05,
      useJacobianFoam: true,
      foamThreshold: 0.68,
      foamDecay: 0.962,
      useSubsurfaceVeil: true,
      lightning: 25,
      useRippleSim: true,
      shallowMode: false,
      shallowDepth: 3.0,
      causticsStrength: 1.1,
      camHeight: 5.4,
      camPitch: -0.16,
    },
    glassy: {
      label: "镜面无风",
      tip: "拂晓无风绸缎海面，极低起伏与柔和云影倒映，长时间阅读最安静",
      accent: "#9ad9df",
      mood: "cool",
      windSpeed: 4.8,
      windDir: 12,
      jonswapGamma: 2.0,
      choppiness: 0.38,
      waveHeight: 0.36,
      detailWeight: 0.7,
      timeSpeed: 0.52,
      daylight: 66,
      palette: "northsea",
      cloudCover: 46,
      useClouds: true,
      useBrunetonGGX: true,
      specStrength: 0.85,
      fresnelScale: 0.96,
      sssStrength: 0.82,
      useJacobianFoam: false,
      foamThreshold: 0.4,
      foamDecay: 0.94,
      useSubsurfaceVeil: false,
      lightning: 0,
      useRippleSim: true,
      shallowMode: false,
      shallowDepth: 3.0,
      causticsStrength: 1.0,
      camHeight: 4.8,
      camPitch: -0.145,
    },
    jade_mist: {
      label: "青岚晨雾",
      tip: "东方水墨青岚晨海，柔雾轻笼天际线与温润青碧缓涌，护眼不抢字",
      accent: "#7dd8c4",
      mood: "jade",
      windSpeed: 7.6,
      windDir: 18,
      jonswapGamma: 2.4,
      choppiness: 0.62,
      waveHeight: 0.58,
      detailWeight: 0.84,
      timeSpeed: 0.65,
      daylight: 72,
      palette: "jade_mist",
      cloudCover: 58,
      useClouds: true,
      useBrunetonGGX: true,
      specStrength: 0.78,
      fresnelScale: 0.9,
      sssStrength: 1.05,
      useJacobianFoam: false,
      foamThreshold: 0.45,
      foamDecay: 0.945,
      useSubsurfaceVeil: false,
      lightning: 0,
      useRippleSim: true,
      shallowMode: false,
      shallowDepth: 3.0,
      causticsStrength: 1.0,
      camHeight: 5.0,
      camPitch: -0.15,
    },
    sunset: {
      label: "黄金日落",
      tip: "低角度暖金余晖铺满滚动涌浪，长光路水光与云隙晚霞倒影",
      accent: "#ffb284",
      mood: "sunset",
      windSpeed: 10.5,
      windDir: 18,
      jonswapGamma: 3.0,
      choppiness: 0.95,
      waveHeight: 0.92,
      detailWeight: 0.95,
      timeSpeed: 0.78,
      daylight: 12,
      palette: "amber_dusk",
      cloudCover: 52,
      useClouds: true,
      useBrunetonGGX: true,
      specStrength: 1.12,
      fresnelScale: 0.88,
      sssStrength: 1.25,
      useJacobianFoam: true,
      foamThreshold: 0.55,
      foamDecay: 0.95,
      useSubsurfaceVeil: false,
      lightning: 0,
      useRippleSim: true,
      shallowMode: false,
      shallowDepth: 3.0,
      causticsStrength: 1.0,
      camHeight: 5.0,
      camPitch: -0.145,
    },
    crimson_twilight: {
      label: "绯红暮海",
      tip: "日落后深靛紫天穹配一线暗铜霞光，暗调高对比、浅色文字极清晰",
      accent: "#f39a8e",
      mood: "sunset",
      windSpeed: 8.8,
      windDir: -16,
      jonswapGamma: 2.7,
      choppiness: 0.78,
      waveHeight: 0.72,
      detailWeight: 0.9,
      timeSpeed: 0.68,
      daylight: 3,
      palette: "amber_dusk",
      cloudCover: 64,
      useClouds: true,
      useBrunetonGGX: true,
      specStrength: 0.98,
      fresnelScale: 0.92,
      sssStrength: 1.0,
      useJacobianFoam: true,
      foamThreshold: 0.48,
      foamDecay: 0.95,
      useSubsurfaceVeil: false,
      lightning: 0,
      useRippleSim: true,
      shallowMode: false,
      shallowDepth: 3.0,
      causticsStrength: 1.0,
      camHeight: 5.2,
      camPitch: -0.155,
    },
    cobalt_day: {
      label: "晴空碧浪",
      tip: "晴朗远洋深钴蓝涌浪、通透翠绿浪肩与轻盈阳光碎闪（控亮护眼）",
      accent: "#6ad9eb",
      mood: "cool",
      windSpeed: 11.8,
      windDir: 20,
      jonswapGamma: 3.1,
      choppiness: 1.05,
      waveHeight: 0.96,
      detailWeight: 1.05,
      timeSpeed: 0.88,
      daylight: 86,
      palette: "tropical",
      cloudCover: 34,
      useClouds: true,
      useBrunetonGGX: true,
      specStrength: 1.08,
      fresnelScale: 0.86,
      sssStrength: 1.35,
      useJacobianFoam: true,
      foamThreshold: 0.62,
      foamDecay: 0.958,
      useSubsurfaceVeil: true,
      lightning: 0,
      useRippleSim: true,
      shallowMode: false,
      shallowDepth: 3.0,
      causticsStrength: 1.0,
      camHeight: 5.4,
      camPitch: -0.165,
    },
    storm: {
      label: "狂风雷暴",
      tip: "大西洋风暴巨涌、翡翠透光浪峰、双层风纹气泡幕与活跃分叉海雷",
      accent: "#7dd3fc",
      mood: "storm",
      windSpeed: 21.5,
      windDir: 28,
      jonswapGamma: 4.2,
      choppiness: 1.45,
      waveHeight: 1.45,
      detailWeight: 1.25,
      timeSpeed: 1.15,
      daylight: 62,
      palette: "deep",
      cloudCover: 78,
      useClouds: true,
      useBrunetonGGX: true,
      specStrength: 0.95,
      fresnelScale: 0.9,
      sssStrength: 1.35,
      useJacobianFoam: true,
      foamThreshold: 0.8,
      foamDecay: 0.976,
      useSubsurfaceVeil: true,
      lightning: 88,
      useRippleSim: true,
      shallowMode: false,
      shallowDepth: 3.0,
      causticsStrength: 1.0,
      camHeight: 6.4,
      camPitch: -0.175,
    },
    night_thunder: {
      label: "黑夜远雷",
      tip: "深夜墨黑远海涌浪与电蓝分叉远雷，明暗张力拉满且文字辨识度极高",
      accent: "#93c5fd",
      mood: "night",
      windSpeed: 16.5,
      windDir: -24,
      jonswapGamma: 3.8,
      choppiness: 1.28,
      waveHeight: 1.22,
      detailWeight: 1.15,
      timeSpeed: 1.02,
      daylight: 44,
      palette: "moonlight",
      cloudCover: 74,
      useClouds: true,
      useBrunetonGGX: true,
      specStrength: 0.82,
      fresnelScale: 0.94,
      sssStrength: 0.85,
      useJacobianFoam: true,
      foamThreshold: 0.72,
      foamDecay: 0.968,
      useSubsurfaceVeil: true,
      lightning: 76,
      useRippleSim: true,
      shallowMode: false,
      shallowDepth: 3.0,
      causticsStrength: 1.0,
      camHeight: 5.8,
      camPitch: -0.17,
    },
    arctic_fjord: {
      label: "冰岛玄海",
      tip: "北欧玄武岩冷钢海面，冰蓝浪肩透光、银灰薄雾天幕与清冽浪花",
      accent: "#a5dff5",
      mood: "arctic",
      windSpeed: 15.0,
      windDir: 26,
      jonswapGamma: 3.5,
      choppiness: 1.2,
      waveHeight: 1.12,
      detailWeight: 1.12,
      timeSpeed: 0.92,
      daylight: 76,
      palette: "arctic",
      cloudCover: 56,
      useClouds: true,
      useBrunetonGGX: true,
      specStrength: 0.92,
      fresnelScale: 0.93,
      sssStrength: 1.15,
      useJacobianFoam: true,
      foamThreshold: 0.7,
      foamDecay: 0.965,
      useSubsurfaceVeil: true,
      lightning: 0,
      useRippleSim: true,
      shallowMode: false,
      shallowDepth: 3.0,
      causticsStrength: 1.0,
      camHeight: 5.6,
      camPitch: -0.165,
    },
    moon: {
      label: "静谧月海",
      tip: "深夜墨蓝海面与清冷银白月光路径，柔和律动、零白沫干扰",
      accent: "#a8c7f0",
      mood: "night",
      windSpeed: 7.0,
      windDir: 14,
      jonswapGamma: 2.4,
      choppiness: 0.62,
      waveHeight: 0.56,
      detailWeight: 0.85,
      timeSpeed: 0.6,
      daylight: 42,
      palette: "moonlight",
      cloudCover: 34,
      useClouds: true,
      useBrunetonGGX: true,
      specStrength: 1.22,
      fresnelScale: 0.94,
      sssStrength: 0.75,
      useJacobianFoam: false,
      foamThreshold: 0.42,
      foamDecay: 0.95,
      useSubsurfaceVeil: false,
      lightning: 0,
      useRippleSim: true,
      shallowMode: false,
      shallowDepth: 3.0,
      causticsStrength: 1.0,
      camHeight: 4.8,
      camPitch: -0.15,
    },
    aurora_sea: {
      label: "极光夜海",
      tip: "极地暗夜慢涌与克制流动的青绿微紫极光幕，光带自然映碎在波浪上",
      accent: "#6ee7c8",
      mood: "aurora",
      windSpeed: 8.2,
      windDir: 16,
      jonswapGamma: 2.6,
      choppiness: 0.72,
      waveHeight: 0.68,
      detailWeight: 0.92,
      timeSpeed: 0.68,
      daylight: 48,
      palette: "aurora",
      cloudCover: 24,
      useClouds: true,
      useBrunetonGGX: true,
      specStrength: 0.9,
      fresnelScale: 0.95,
      sssStrength: 0.95,
      useJacobianFoam: false,
      foamThreshold: 0.45,
      foamDecay: 0.95,
      useSubsurfaceVeil: false,
      lightning: 0,
      useRippleSim: true,
      shallowMode: false,
      shallowDepth: 3.0,
      causticsStrength: 1.0,
      camHeight: 5.0,
      camPitch: -0.145,
    },
    coral_shoal: {
      label: "深礁浅滩",
      tip: "压暗护眼版珊瑚浅滩：前景深翠水域透出有机焦散光斑，远景无缝入深蓝海",
      accent: "#5eead4",
      mood: "jade",
      windSpeed: 8.2,
      windDir: 16,
      jonswapGamma: 2.5,
      choppiness: 0.74,
      waveHeight: 0.65,
      detailWeight: 0.9,
      timeSpeed: 0.72,
      daylight: 76,
      palette: "tropical",
      cloudCover: 32,
      useClouds: true,
      useBrunetonGGX: true,
      specStrength: 0.95,
      fresnelScale: 0.82,
      sssStrength: 1.25,
      useJacobianFoam: true,
      foamThreshold: 0.5,
      foamDecay: 0.95,
      useSubsurfaceVeil: false,
      lightning: 0,
      useRippleSim: true,
      shallowMode: true,
      shallowDepth: 2.7,
      causticsStrength: 1.4,
      camHeight: 4.8,
      camPitch: -0.25,
    },
  };

  const PALETTE_INDEX = {
    northsea: 0,
    deep: 1,
    tropical: 2,
    moonlight: 3,
    arctic: 4,
    amber_dusk: 5,
    aurora: 6,
    jade_mist: 7,
  };

  /* --------------------------------------------------------------------------
   * WGSL 着色器：JONSWAP 频谱 + 时间演进 + 2D IFFT + 滞留泡沫 + 物理涟漪 + 主渲染
   * -------------------------------------------------------------------------- */
  const WGSL_INIT_SPEC = /* wgsl */ `
    struct SpecParams {
      windSpeed: f32,
      windDir: f32,
      gamma: f32,
      pad0: f32,
      patchL: vec4f,
    };
    @group(0) @binding(0) var<uniform> p: SpecParams;
    @group(0) @binding(1) var<storage, read_write> h0Out: array<vec4f>;

    const N: u32 = 128u;
    const PI: f32 = 3.14159265359;
    const G: f32 = 9.81;

    fn hash22(st: vec2f) -> vec2f {
      var q = vec3f(st.x, st.y, st.x + st.y);
      q = fract(q * vec3f(0.1031, 0.1030, 0.0973));
      q += dot(q, q.yzx + 33.33);
      return clamp(fract((q.xx + q.yz) * q.zy), vec2f(0.0001), vec2f(0.9999));
    }

    fn gauss2(seed: vec2f) -> vec2f {
      let u = hash22(seed);
      let r = sqrt(-2.0 * log(u.x));
      let a = 2.0 * PI * u.y;
      return vec2f(r * cos(a), r * sin(a));
    }

    fn getL(c: u32) -> f32 {
      if (c == 0u) { return p.patchL.x; }
      if (c == 1u) { return p.patchL.y; }
      return p.patchL.z;
    }

    fn jonswapSpectrum(kVec: vec2f, cascade: u32) -> f32 {
      let k = length(kVec);
      if (k < 0.0001) { return 0.0; }
      let kMin = select(select(0.0, 2.0 * PI / 52.0, cascade == 1u), 2.0 * PI / 11.5, cascade == 2u);
      let kMax = select(select(2.0 * PI / 30.0, 2.0 * PI / 6.2, cascade == 1u), 1e6, cascade == 2u);
      var highPass = 1.0;
      if (cascade != 0u) { highPass = smoothstep(kMin * 0.72, kMin * 1.15, k); }
      let band = highPass * (1.0 - smoothstep(kMax * 0.85, kMax * 1.25, k));
      if (band <= 0.0001) { return 0.0; }

      let U = max(p.windSpeed, 2.5);
      let omega = sqrt(G * k);
      let fetch = 65000.0;
      let alpha = 0.076 * pow(U * U / (fetch * G), 0.22);
      let omegaP = 22.0 * pow(G * G / (U * fetch), 1.0 / 3.0);

      let sigma = select(0.09, 0.07, omega <= omegaP);
      let delta = omega - omegaP;
      let rExp = exp(-delta * delta / max(2.0 * sigma * sigma * omegaP * omegaP, 1e-5));
      let peakBoost = pow(clamp(p.gamma, 1.0, 7.0), rExp);

      let pm = (alpha * G * G / pow(max(omega, 0.05), 5.0)) * exp(-1.25 * pow(omegaP / max(omega, 0.05), 4.0));
      let S_omega = pm * peakBoost;

      let dOmegaDk = 0.5 * sqrt(G / k);
      let S_k = S_omega * dOmegaDk / max(k, 0.0001);

      let windV = vec2f(sin(p.windDir), cos(p.windDir));
      let cosTh = dot(normalize(kVec), windV);
      let dirSpread = cosTh * cosTh * select(0.18, 1.0, cosTh > 0.0);
      let spread = mix(0.24, dirSpread, 0.78) * 0.56;

      let damp = exp(-k * k * 0.0012);
      return max(S_k * spread * band * damp, 0.0);
    }

    @compute @workgroup_size(16, 16, 1)
    fn main(@builtin(global_invocation_id) id: vec3u) {
      if (id.x >= N || id.y >= N || id.z >= 3u) { return; }
      let c = id.z;
      let L = getL(c);
      let dk = 2.0 * PI / L;

      let ix = select(i32(id.x) - i32(N), i32(id.x), id.x < N / 2u);
      let iy = select(i32(id.y) - i32(N), i32(id.y), id.y < N / 2u);
      let kVec = vec2f(f32(ix), f32(iy)) * dk;

      let nx = (N - id.x) % N;
      let ny = (N - id.y) % N;
      let kNeg = -kVec;

      let sPos = jonswapSpectrum(kVec, c);
      let sNeg = jonswapSpectrum(kNeg, c);

      let scale = 0.5 * dk;
      let gPos = gauss2(vec2f(f32(id.x) + f32(c) * 193.0, f32(id.y) + f32(c) * 317.0));
      let gNeg = gauss2(vec2f(f32(nx) + f32(c) * 193.0, f32(ny) + f32(c) * 317.0));

      let h0 = gPos * sqrt(sPos) * scale;
      let h0Neg = gNeg * sqrt(sNeg) * scale;
      let outIdx = c * N * N + id.y * N + id.x;
      h0Out[outIdx] = vec4f(h0.x, h0.y, h0Neg.x, -h0Neg.y);
    }
  `;

  const WGSL_EVOLVE = /* wgsl */ `
    struct EvolveParams {
      time: f32,
      pad0: f32,
      pad1: f32,
      pad2: f32,
      patchL: vec4f,
    };
    @group(0) @binding(0) var<uniform> p: EvolveParams;
    @group(0) @binding(1) var<storage, read> h0Buf: array<vec4f>;
    @group(0) @binding(2) var<storage, read_write> specA: array<vec2f>;

    const N: u32 = 128u;
    const PI: f32 = 3.14159265359;
    const G: f32 = 9.81;

    fn cmul(a: vec2f, b: vec2f) -> vec2f {
      return vec2f(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x);
    }
    fn packRealPair(a: vec2f, b: vec2f) -> vec2f {
      return vec2f(a.x - b.y, a.y + b.x);
    }
    fn getL(c: u32) -> f32 {
      if (c == 0u) { return p.patchL.x; }
      if (c == 1u) { return p.patchL.y; }
      return p.patchL.z;
    }

    @compute @workgroup_size(16, 16, 1)
    fn main(@builtin(global_invocation_id) id: vec3u) {
      if (id.x >= N || id.y >= N || id.z >= 3u) { return; }
      let c = id.z;
      let L = getL(c);
      let dk = 2.0 * PI / L;

      let ix = select(i32(id.x) - i32(N), i32(id.x), id.x < N / 2u);
      let iy = select(i32(id.y) - i32(N), i32(id.y), id.y < N / 2u);
      let kVec = vec2f(f32(ix), f32(iy)) * dk;
      let kLen = length(kVec);

      let idx = c * N * N + id.y * N + id.x;
      let h04 = h0Buf[idx];
      let h0 = h04.xy;
      let h0c = h04.zw;

      let omega = sqrt(G * max(kLen, 0.0001));
      let ph = omega * p.time;
      let ePos = vec2f(cos(ph), sin(ph));
      let eNeg = vec2f(ePos.x, -ePos.y);

      let H = select(vec2f(0.0), cmul(h0, ePos) + cmul(h0c, eNeg), kLen > 0.0001);
      let invK = select(0.0, 1.0 / kLen, kLen > 0.0001);

      let iH = vec2f(-H.y, H.x);
      let negIH = vec2f(H.y, -H.x);

      let Dx = negIH * (kVec.x * invK);
      let Dz = negIH * (kVec.y * invK);
      let Sx = iH * kVec.x;
      let Sz = iH * kVec.y;
      let Dxx = H * (kVec.x * kVec.x * invK);
      let Dzz = H * (kVec.y * kVec.y * invK);
      let Dxz = H * (kVec.x * kVec.y * invK);

      let stride = N * N;
      let baseSlice = c * 4u;
      let pIdx = id.y * N + id.x;
      specA[(baseSlice + 0u) * stride + pIdx] = packRealPair(H, Dx);
      specA[(baseSlice + 1u) * stride + pIdx] = packRealPair(Dz, Sx);
      specA[(baseSlice + 2u) * stride + pIdx] = packRealPair(Sz, Dxx);
      specA[(baseSlice + 3u) * stride + pIdx] = packRealPair(Dzz, Dxz);
    }
  `;

  const WGSL_IFFT_1D = /* wgsl */ `
    struct IfftParams {
      vertical: u32,
      pad0: u32,
      pad1: u32,
      pad2: u32,
    };
    @group(0) @binding(0) var<uniform> p: IfftParams;
    @group(0) @binding(1) var<storage, read> srcBuf: array<vec2f>;
    @group(0) @binding(2) var<storage, read_write> dstBuf: array<vec2f>;

    const N: u32 = 128u;
    const TWO_PI: f32 = 6.28318530718;

    var<workgroup> smem: array<vec2f, 128>;

    fn cmul(a: vec2f, b: vec2f) -> vec2f {
      return vec2f(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x);
    }

    @compute @workgroup_size(128, 1, 1)
    fn main(@builtin(local_invocation_id) lid: vec3u, @builtin(workgroup_id) wid: vec3u) {
      let tid = lid.x;
      let line = wid.x;
      let slice = wid.y;
      let base = slice * N * N;

      let rev = reverseBits(tid) >> 25u;
      let inIdx = select(base + line * N + rev, base + rev * N + line, p.vertical == 1u);
      smem[tid] = srcBuf[inIdx];
      workgroupBarrier();

      for (var s: u32 = 0u; s < 7u; s = s + 1u) {
        let half = 1u << s;
        let size = half << 1u;
        let block = tid / size;
        let pos = tid % size;
        let isUpper = pos < half;
        let k = select(pos - half, pos, isUpper);
        let a = smem[block * size + k];
        let b = smem[block * size + k + half];
        let ang = TWO_PI * f32(k) / f32(size);
        let wb = cmul(vec2f(cos(ang), sin(ang)), b);
        workgroupBarrier();
        smem[tid] = select(a - wb, a + wb, isUpper);
        workgroupBarrier();
      }

      let outIdx = select(base + line * N + tid, base + tid * N + line, p.vertical == 1u);
      dstBuf[outIdx] = smem[tid];
    }
  `;

  const WGSL_ASSEMBLE = /* wgsl */ `
    struct AssembleParams {
      choppiness: f32,
      foamThreshold: f32,
      foamDecay: f32,
      waveHeight: f32,
      veilDecay: f32,
      veilGain: f32,
    };
    @group(0) @binding(0) var<uniform> p: AssembleParams;
    @group(0) @binding(1) var<storage, read> spatialBuf: array<vec2f>;
    @group(0) @binding(2) var<storage, read_write> foamState: array<vec2f>;
    @group(0) @binding(3) var dispTex: texture_storage_2d_array<rgba16float, write>;
    @group(0) @binding(4) var normTex: texture_storage_2d_array<rgba16float, write>;

    const N: u32 = 128u;

    @compute @workgroup_size(16, 16, 1)
    fn main(@builtin(global_invocation_id) id: vec3u) {
      if (id.x >= N || id.y >= N || id.z >= 3u) { return; }
      let c = id.z;
      let stride = N * N;
      let pIdx = id.y * N + id.x;
      let baseSlice = c * 4u;

      let ch0 = spatialBuf[(baseSlice + 0u) * stride + pIdx];
      let ch1 = spatialBuf[(baseSlice + 1u) * stride + pIdx];
      let ch2 = spatialBuf[(baseSlice + 2u) * stride + pIdx];
      let ch3 = spatialBuf[(baseSlice + 3u) * stride + pIdx];

      let amp = p.waveHeight;
      let lam = p.choppiness * select(select(1.0, 0.85, c == 1u), 0.55, c == 2u);
      let cCap = select(select(2.15, 0.88, c == 1u), 0.30, c == 2u) * clamp(p.waveHeight, 0.4, 1.85);

      let dy = cCap * tanh((ch0.x * amp) / max(cCap, 0.01));
      let dx = -ch0.y * lam * amp;
      let dz = -ch1.x * lam * amp;
      let sx = ch1.y * amp;
      let sz = ch2.x * amp;

      let dxx = ch2.y * lam * amp;
      let dzz = ch3.x * lam * amp;
      let dxz = ch3.y * lam * amp;

      let J = (1.0 - dxx) * (1.0 - dzz) - dxz * dxz;
      let fold = clamp((p.foamThreshold - J) * 2.1, 0.0, 1.0);

      let fIdx = c * stride + pIdx;
      let prev = foamState[fIdx];
      let newFoam = clamp(max(prev.x * p.foamDecay, fold), 0.0, 1.0);
      let newVeil = clamp(prev.y * p.veilDecay + fold * p.veilGain, 0.0, 1.0);
      foamState[fIdx] = vec2f(newFoam, newVeil);

      textureStore(dispTex, vec2i(id.xy), i32(c), vec4f(dx, dy, dz, J));
      textureStore(normTex, vec2i(id.xy), i32(c), vec4f(sx, sz, newFoam, newVeil));
    }
  `;

  const WGSL_RIPPLE = /* wgsl */ `
    struct RippleParams {
      dropX: f32,
      dropY: f32,
      dropStrength: f32,
      enabled: f32,
    };
    @group(0) @binding(0) var<uniform> p: RippleParams;
    @group(0) @binding(1) var<storage, read> prevBuf: array<vec2f>;
    @group(0) @binding(2) var<storage, read_write> nextBuf: array<vec2f>;
    @group(0) @binding(3) var rippleTex: texture_storage_2d<rgba16float, write>;

    const RN: u32 = 256u;

    fn loadH(x: i32, y: i32) -> f32 {
      let cx = clamp(x, 0, i32(RN) - 1);
      let cy = clamp(y, 0, i32(RN) - 1);
      return prevBuf[u32(cy) * RN + u32(cx)].x;
    }

    @compute @workgroup_size(16, 16, 1)
    fn main(@builtin(global_invocation_id) id: vec3u) {
      if (id.x >= RN || id.y >= RN) { return; }
      let idx = id.y * RN + id.x;
      if (p.enabled < 0.5) {
        nextBuf[idx] = vec2f(0.0);
        textureStore(rippleTex, vec2i(id.xy), vec4f(0.0));
        return;
      }
      let ix = i32(id.x);
      let iy = i32(id.y);
      let cur = prevBuf[idx];
      var h = cur.x;
      var v = cur.y;

      let hL = loadH(ix - 1, iy);
      let hR = loadH(ix + 1, iy);
      let hU = loadH(ix, iy - 1);
      let hD = loadH(ix, iy + 1);
      let avg = 0.25 * (hL + hR + hU + hD);

      v = (v + (avg - h) * 1.42) * 0.986;
      h = (h + v) * 0.994;

      if (p.dropStrength > 0.001) {
        let uv = vec2f(f32(id.x), f32(id.y)) / f32(RN);
        let d = length(uv - vec2f(p.dropX, p.dropY));
        if (d < 0.055) {
          let s = cos(d / 0.055 * 1.5707963);
          h -= s * s * p.dropStrength;
        }
      }

      let uvE = vec2f(f32(id.x), f32(id.y)) / f32(RN);
      let edge = min(min(uvE.x, 1.0 - uvE.x), min(uvE.y, 1.0 - uvE.y));
      let damp = smoothstep(0.0, 0.04, edge);
      h *= damp;
      v *= damp;

      nextBuf[idx] = vec2f(h, v);
      let dhdx = (hR - hL) * 0.5;
      let dhdy = (hD - hU) * 0.5;
      textureStore(rippleTex, vec2i(id.xy), vec4f(h, dhdx, dhdy, 0.0));
    }
  `;

  const WGSL_RENDER = /* wgsl */ `
    struct RenderUniforms {
      resTime: vec4f,      // x=w, y=h, z=time, w=timeSpeed
      mouseCam: vec4f,     // x=mx, y=my, z=camHeight, w=camPitch
      waveCfg: vec4f,      // x=fxFlag(0/1), y=waveHeight, z=detailWeight, w=choppiness
      optCfg: vec4f,       // x=daylight, y=paletteIdx(0..7), z=cloudCover, w=useClouds
      lightCfg: vec4f,     // x=useBrunetonGGX, y=specStrength, z=fresnelScale, w=sssStrength
      foamCfg: vec4f,      // x=useJacobianFoam, y=useSubVeil, z=lightning, w=reserved
      shallowCfg: vec4f,   // x=shallowMode, y=shallowDepth, z=causticsStrength, w=useRippleSim
      patchL: vec4f,       // x=L0, y=L1, z=L2, w=windDir
    };

    @group(0) @binding(0) var<uniform> u: RenderUniforms;
    @group(0) @binding(1) var oceanSampler: sampler;
    @group(0) @binding(2) var dispTex: texture_2d_array<f32>;
    @group(0) @binding(3) var normTex: texture_2d_array<f32>;
    @group(0) @binding(4) var rippleTex: texture_2d<f32>;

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

    fn noise(p: vec2f) -> f32 {
      let i = floor(p);
      let f = fract(p);
      let uf = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(hash21(i), hash21(i + vec2f(1.0, 0.0)), uf.x),
        mix(hash21(i + vec2f(0.0, 1.0)), hash21(i + vec2f(1.0, 1.0)), uf.x),
        uf.y
      );
    }

    fn fbmCloud(p_in: vec2f) -> f32 {
      var v = 0.0;
      var a = 0.52;
      var p = p_in;
      let m = mat2x2f(0.80, 0.60, -0.60, 0.80);
      for (var i = 0; i < 4; i = i + 1) {
        v += a * noise(p);
        p = m * p * 2.04 + vec2f(1.7, -1.3);
        a *= 0.5;
      }
      return v;
    }

    fn voronoiCaustic(p: vec2f, t: f32) -> f32 {
      let n = floor(p);
      let f = fract(p);
      var d1 = 8.0;
      var d2 = 8.0;
      for (var j = -1; j <= 1; j = j + 1) {
        for (var i = -1; i <= 1; i = i + 1) {
          let g = vec2f(f32(i), f32(j));
          let h1 = hash21(n + g);
          let h2 = hash21(n + g + vec2f(17.3, 41.9));
          let o = 0.5 + 0.42 * sin(t * 1.15 + 6.28318 * vec2f(h1, h2));
          let r = g + o - f;
          let d = dot(r, r);
          if (d < d1) {
            d2 = d1;
            d1 = d;
          } else if (d < d2) {
            d2 = d;
          }
        }
      }
      let edge = sqrt(d2) - sqrt(d1);
      return exp(-edge * 6.5);
    }

    fn aces(x: vec3f) -> vec3f {
      let a = 2.51;
      let b = 0.03;
      let c = 2.43;
      let d = 0.59;
      let e = 0.14;
      return clamp((x * (a * x + b)) / (x * (c * x + d) + e), vec3f(0.0), vec3f(1.0));
    }

    fn sampleFftHeight(xz: vec2f, dist: f32) -> f32 {
      let d0Raw = textureSampleLevel(dispTex, oceanSampler, xz / u.patchL.x, 0, 0.0);
      let advXZ = xz - d0Raw.xz * 0.36;
      let d0 = textureSampleLevel(dispTex, oceanSampler, advXZ / u.patchL.x, 0, 0.0);
      let w1 = 1.0 / (1.0 + dist * dist * 0.00010);
      let d1 = textureSampleLevel(dispTex, oceanSampler, advXZ / u.patchL.y, 1, 0.0);
      return d0.y + d1.y * w1;
    }

    fn sampleFftFull(xz: vec2f, dist: f32) -> array<vec4f, 2> {
      let disp0 = textureSampleLevel(dispTex, oceanSampler, xz / u.patchL.x, 0, 0.0);
      let advXZ = xz - disp0.xz * 0.42;

      let w1 = 1.0 / (1.0 + dist * dist * 0.00009);
      let w2 = (1.0 / (1.0 + dist * dist * 0.0012)) * u.waveCfg.z;

      let d0 = textureSampleLevel(dispTex, oceanSampler, advXZ / u.patchL.x, 0, 0.0);
      let d1 = textureSampleLevel(dispTex, oceanSampler, advXZ / u.patchL.y, 1, 0.0);
      let d2 = textureSampleLevel(dispTex, oceanSampler, advXZ / u.patchL.z, 2, 0.0);

      let n0 = textureSampleLevel(normTex, oceanSampler, advXZ / u.patchL.x, 0, 0.0);
      let n1 = textureSampleLevel(normTex, oceanSampler, advXZ / u.patchL.y, 1, 0.0);
      let n2 = textureSampleLevel(normTex, oceanSampler, advXZ / u.patchL.z, 2, 0.0);

      let h = d0.y + d1.y * w1 + d2.y * w2 * 0.55;
      let sx = n0.x + n1.x * w1 + n2.x * w2;
      let sz = n0.y + n1.y * w1 + n2.y * w2;
      let foam = clamp(max(n0.z, max(n1.z * w1 * 1.15, n2.z * w2 * 0.7)), 0.0, 1.0);
      let veil = clamp(max(n0.w, n1.w * w1), 0.0, 1.0);
      let minJ = min(d0.w, mix(1.0, d1.w, w1));
      return array<vec4f, 2>(vec4f(h, sx, sz, minJ), vec4f(foam, veil, advXZ.x, advXZ.y));
    }

    fn renderAurora(rd: vec3f, t: f32) -> vec3f {
      let y = max(rd.y, 0.0);
      if (y < 0.015 || y > 0.68) { return vec3f(0.0); }
      let az = rd.x / max(rd.z, 0.25);
      let w1 = noise(vec2f(az * 1.6 + t * 0.045, y * 1.8 - t * 0.018));
      let w2 = noise(vec2f(az * 3.8 - t * 0.032 + w1 * 1.4, y * 3.1));
      let curtain1 = exp(-pow(abs((y - (0.14 + 0.08 * sin(az * 2.1 + t * 0.14 + w1 * 2.2))) * 10.5), 2.0));
      let curtain2 = exp(-pow(abs((y - (0.24 + 0.09 * cos(az * 1.7 - t * 0.11 + w2 * 1.8))) * 8.2), 2.0));
      let folds = 0.42 + 0.58 * sin(az * 7.5 + w1 * 6.0 + t * 0.22) * 0.5 + 0.5;
      let vertFade = smoothstep(0.02, 0.10, y) * (1.0 - smoothstep(0.28, 0.58, y));
      let cGreen = vec3f(0.06, 0.48, 0.36);
      let cViolet = vec3f(0.24, 0.14, 0.46);
      let bandCol = mix(cGreen, cViolet, smoothstep(0.14, 0.36, y));
      return bandCol * (curtain1 * 0.85 + curtain2 * 0.55) * folds * vertFade * 0.62;
    }

    fn renderSky(rd: vec3f, sunDir: vec3f, dayMix: f32, forRefl: bool) -> vec3f {
      let y = max(rd.y, 0.0);
      let pal = i32(round(u.optCfg.y));

      var dayZ = vec3f(0.076, 0.106, 0.132);
      var dayM = vec3f(0.118, 0.160, 0.188);
      var dayH = vec3f(0.205, 0.260, 0.286);
      if (pal == 1) {
        dayZ = vec3f(0.048, 0.068, 0.090);
        dayM = vec3f(0.082, 0.112, 0.134);
        dayH = vec3f(0.148, 0.190, 0.212);
      } else if (pal == 2) {
        dayZ = vec3f(0.055, 0.135, 0.225);
        dayM = vec3f(0.108, 0.225, 0.312);
        dayH = vec3f(0.228, 0.345, 0.398);
      } else if (pal == 3) {
        dayZ = vec3f(0.018, 0.028, 0.050);
        dayM = vec3f(0.034, 0.052, 0.080);
        dayH = vec3f(0.070, 0.100, 0.132);
      } else if (pal == 4) {
        dayZ = vec3f(0.064, 0.086, 0.108);
        dayM = vec3f(0.115, 0.148, 0.172);
        dayH = vec3f(0.235, 0.278, 0.298);
      } else if (pal == 5) {
        dayZ = vec3f(0.052, 0.064, 0.104);
        dayM = vec3f(0.132, 0.105, 0.135);
        dayH = vec3f(0.320, 0.185, 0.140);
      } else if (pal == 6) {
        dayZ = vec3f(0.012, 0.024, 0.044);
        dayM = vec3f(0.022, 0.046, 0.068);
        dayH = vec3f(0.048, 0.092, 0.108);
      } else if (pal == 7) {
        dayZ = vec3f(0.062, 0.108, 0.112);
        dayM = vec3f(0.108, 0.172, 0.168);
        dayH = vec3f(0.210, 0.272, 0.258);
      }

      let duskDepth = smoothstep(0.0, 0.18, clamp(u.optCfg.x * 0.01, 0.0, 1.0));
      let sunZ = mix(vec3f(0.032, 0.026, 0.064), vec3f(0.048, 0.056, 0.095), duskDepth);
      let sunM = mix(vec3f(0.135, 0.062, 0.098), vec3f(0.165, 0.112, 0.130), duskDepth);
      let sunH = mix(vec3f(0.360, 0.125, 0.118), vec3f(0.455, 0.232, 0.148), duskDepth);

      let zenith = mix(sunZ, dayZ, dayMix);
      let midCol = mix(sunM, dayM, dayMix);
      let horiz  = mix(sunH, dayH, dayMix);

      let y3 = min(y * 3.5, 1.0);
      var sky = mix(horiz, midCol, sqrt(y3));
      sky = mix(sky, zenith, sqrt(min(y, 1.0)) * 0.88);

      let isNight = (pal == 3) || (pal == 6);
      let sunCos = max(dot(rd, sunDir), 0.0);
      let sc2 = sunCos * sunCos;
      let sc6 = sc2 * sc2 * sc2;
      let sc54 = sc6 * sc6 * sc6 * sc6 * sc6 * sc6 * sc6 * sc6 * sc6;
      let warmGlow = select(mix(vec3f(0.68, 0.22, 0.18), vec3f(0.76, 0.38, 0.20), duskDepth), vec3f(0.26, 0.38, 0.54), isNight);
      let coolGlow = select(vec3f(0.16, 0.26, 0.30), vec3f(0.20, 0.32, 0.44), isNight);
      sky += mix(warmGlow, coolGlow, dayMix) * sc6 * mix(0.42, select(0.10, 0.22, isNight), dayMix);
      sky += mix(vec3f(0.92, 0.62, 0.38), select(vec3f(0.30, 0.40, 0.44), vec3f(0.56, 0.70, 0.86), isNight), dayMix)
           * sc54 * mix(0.46, select(0.06, 0.34, isNight), dayMix);

      if (pal == 6) {
        sky += renderAurora(rd, u.resTime.z) * select(1.0, 1.35, forRefl);
      }

      let cloudOn = u.optCfg.w;
      let cover = clamp(u.optCfg.z * 0.01, 0.0, 1.0);
      if (cloudOn > 0.5 && cover > 0.02 && y > 0.008) {
        let cuv = rd.xz / (y + 0.14) * 0.42 + vec2f(u.resTime.z * 0.007, -u.resTime.z * 0.004);
        let n1 = fbmCloud(cuv);
        let n2 = fbmCloud(cuv * 1.9 + vec2f(n1 * 0.55, -n1 * 0.35));
        let dens = smoothstep(0.68 - cover * 0.46, 0.92 - cover * 0.26, n1 * 0.62 + n2 * 0.38);
        let cloudFade = smoothstep(0.008, 0.085, y) * (1.0 - smoothstep(0.55, 0.95, y) * 0.35);
        let cLit = smoothstep(0.35, 0.88, n2) * (0.45 + 0.55 * sc2);
        let cloudDark = sky * 0.64;
        let cloudBright = mix(
          mix(vec3f(0.52, 0.24, 0.26), vec3f(0.66, 0.40, 0.28), duskDepth),
          select(vec3f(0.30, 0.38, 0.42), vec3f(0.14, 0.20, 0.28), isNight),
          dayMix
        );
        let cloudCol = mix(cloudDark, cloudBright, cLit);
        sky = mix(sky, cloudCol, dens * cloudFade * mix(0.65, 0.80, cover));
      }

      if (forRefl) {
        sky *= mix(0.84, 0.98, dayMix);
      }
      return sky;
    }

    fn boltJitter(y: f32, seed: f32) -> f32 {
      let a = abs(fract(y * 12.5 + seed * 7.13) - 0.5) - 0.25;
      let b = abs(fract(y * 31.7 + seed * 19.4) - 0.5) - 0.25;
      let c = abs(fract(y * 72.3 + seed * 41.7) - 0.5) - 0.25;
      let d = abs(fract(y * 148.0 + seed * 83.2) - 0.5) - 0.25;
      return a * 0.105 + b * 0.046 + c * 0.020 + d * 0.008;
    }

    fn stormState(timeSec: f32, stormInt: f32) -> vec4f {
      if (stormInt <= 0.005) { return vec4f(0.0); }
      let period = mix(9.0, 2.5, stormInt);
      let slot = floor(timeSec / period);
      let localT = fract(timeSec / period) * period;
      let seed = hash11(slot * 17.31 + 3.7);
      let seed2 = hash11(slot * 43.17 + 11.2);
      if (seed > mix(0.55, 0.96, stormInt)) { return vec4f(0.0); }
      let age = localT - seed2 * period * 0.52;
      if (age < 0.0 || age > 0.88) { return vec4f(0.0); }
      let s1 = exp(-age * 11.5);
      let dt2 = age - 0.17;
      let s2 = 0.88 * exp(-dt2 * dt2 * 260.0);
      let env = clamp((s1 + s2 + 0.28 * exp(-age * 3.8)) * mix(0.82, 1.32, stormInt), 0.0, 1.45);
      let boltAz = -0.34 + hash11(slot * 71.9 + 5.3) * 0.96;
      let hasBolt = select(0.0, 1.0, hash11(slot * 29.3 + 1.9) < mix(0.65, 0.86, stormInt));
      return vec4f(env, boltAz, hasBolt, seed + slot * 0.137);
    }

    fn stormSky(rd: vec3f, storm: vec4f) -> vec3f {
      let flash = storm.x;
      if (flash <= 0.002 || rd.y < -0.015) { return vec3f(0.0); }
      let boltAz = storm.y;
      let hasBolt = storm.z;
      let seed = storm.w;
      let az = rd.x / max(rd.z, 0.2);
      let el = max(rd.y, 0.0);

      let cloudP = vec2f(az * 3.0 + seed * 3.1, el * 14.0);
      let cd = noise(cloudP) * 0.62 + noise(cloudP * 2.3 + vec2f(1.7, -0.9)) * 0.38;
      let sheet = exp(-length(vec2f((az - boltAz) * 1.35, (el - 0.115) * 6.2)) * 2.15) * (0.48 + 0.9 * cd) * smoothstep(0.0, 0.032, el);
      let hBounce = exp(-abs(az - boltAz) * 2.1) * exp(-el * 15.0) * 0.52;
      var light = vec3f(0.56, 0.76, 1.05) * (sheet * 0.92 + hBounce) * flash;

      if (hasBolt > 0.5 && abs(az - boltAz) < 0.30 && el < 0.24) {
        let tilt = (hash11(seed * 31.7) - 0.5) * 0.34;
        let vis = (1.0 - smoothstep(0.155, 0.215, el)) * smoothstep(-0.008, 0.012, rd.y);
        let mainX = boltAz + tilt * (0.16 - el) + boltJitter(el, seed);
        let mainX2 = boltAz + tilt * (0.16 - (el + 0.004)) + boltJitter(el + 0.004, seed);
        let slope = (mainX2 - mainX) * 250.0;
        let dMain = abs(az - mainX) / sqrt(1.0 + min(slope * slope, 9.0));
        let core = exp(-dMain / mix(0.0014, 0.0022, clamp(el * 5.0, 0.0, 1.0)));
        let halo = exp(-dMain / 0.015) * 0.52 + exp(-dMain / 0.062) * 0.18;
        light += (vec3f(1.0, 0.99, 1.0) * core * 3.4 + vec3f(0.52, 0.80, 1.05) * halo * 1.9) * vis * flash;

        let b1Top = 0.095 + hash11(seed * 53.1) * 0.065;
        let b1Bot = max(0.010, b1Top - (0.055 + hash11(seed * 67.3) * 0.055));
        if (el < b1Top && el > b1Bot) {
          let b1Dir = select(-1.0, 1.0, hash11(seed * 19.7) > 0.5);
          let b1Base = boltAz + tilt * (0.16 - b1Top) + boltJitter(b1Top, seed);
          let b1T = (b1Top - el) / max(b1Top - b1Bot, 0.008);
          let b1X = b1Base + b1Dir * b1T * 0.095 + boltJitter(el * 1.45, seed + 4.2) * 0.52;
          let dB1 = abs(az - b1X);
          let b1Fade = (1.0 - b1T * 0.78) * smoothstep(b1Bot, b1Bot + 0.014, el);
          light += (vec3f(0.96, 0.98, 1.0) * exp(-dB1 / 0.0012) * 1.9 + vec3f(0.46, 0.76, 1.0) * exp(-dB1 / 0.011) * 0.38) * b1Fade * flash;
        }
      }
      return light;
    }

    fn ggxSpec(n: vec3f, v: vec3f, l: vec3f, rough: f32) -> f32 {
      let h = normalize(l + v);
      let ndh = max(dot(n, h), 0.0);
      let ndl = max(dot(n, l), 0.001);
      let ndv = max(dot(n, v), 0.001);
      let a = max(rough * rough, 0.0018);
      let a2 = a * a;
      let d = ndh * ndh * (a2 - 1.0) + 1.0;
      let D = a2 / max(3.14159265 * d * d, 1e-5);
      let k = (rough + 1.0) * (rough + 1.0) * 0.125;
      let gV = ndv / (ndv * (1.0 - k) + k);
      let gL = ndl / (ndl * (1.0 - k) + k);
      return min((D * gV * gL) / max(4.0 * ndv * ndl, 0.02), 8.0);
    }

    fn traceSurface(ro: vec3f, rd: vec3f, maxH: f32) -> f32 {
      let maxD = 290.0;
      let invNegY = 1.0 / max(-rd.y, 0.0012);
      let tHi = max(0.35, (ro.y - maxH) * invNegY);
      if (tHi >= maxD) { return -1.0; }
      let tLo = min(maxD, (ro.y + maxH) * invNegY);

      let pos0 = ro + rd * tHi;
      if (pos0.y <= sampleFftHeight(pos0.xz, tHi)) {
        return tHi;
      }

      let span = max(tLo - tHi, 0.05);
      let stepT = span / 22.0;
      var prevT = tHi;
      for (var i = 1; i <= 22; i = i + 1) {
        let curT = tHi + stepT * f32(i);
        let pos = ro + rd * curT;
        let h = sampleFftHeight(pos.xz, curT);
        if (pos.y <= h) {
          var a = prevT;
          var b = curT;
          for (var j = 0; j < 5; j = j + 1) {
            let mid = 0.5 * (a + b);
            let mp = ro + rd * mid;
            let mh = sampleFftHeight(mp.xz, mid);
            if (mp.y <= mh) { b = mid; } else { a = mid; }
          }
          return 0.5 * (a + b);
        }
        prevT = curT;
      }

      if (tLo < maxD - 0.5) { return tLo; }
      let tPlane = ro.y * invNegY;
      if (tPlane < maxD) { return tPlane; }
      return -1.0;
    }

    @fragment
    fn fs(v: VsOut) -> @location(0) vec4f {
      let uv = v.uv;
      let aspect = u.resTime.x / max(u.resTime.y, 1.0);
      let p = (uv - 0.5) * vec2f(aspect, 1.0);
      let m = u.mouseCam.xy - 0.5;
      let fxOn = u.waveCfg.x > 0.5;

      let daylight = clamp(u.optCfg.x * 0.01, 0.0, 1.0);
      let dayMix = smoothstep(0.14, 0.56, daylight);
      let pal = i32(round(u.optCfg.y));
      let isNight = (pal == 3) || (pal == 6);
      let stormInt = clamp(u.foamCfg.z * 0.01, 0.0, 1.0);
      let storm = stormState(u.resTime.z, stormInt);

      let sunElev = mix(0.08, select(0.46, 0.24, isNight), dayMix);
      let sunAz = mix(0.06, select(0.32, 0.14, isNight), dayMix) + m.x * 0.08;
      let sunDir = normalize(vec3f(sunAz, sunElev, 1.0));

      let maxH = max(3.15 * clamp(u.waveCfg.y, 0.4, 1.85), 1.35);
      let camY = max(u.mouseCam.z, maxH + 1.15);
      let ro = vec3f(m.x * 1.5, camY, u.resTime.z * 0.45);
      let pitch = u.mouseCam.w - m.y * 0.022;
      let cp = cos(pitch);
      let sp = sin(pitch);
      let rawRd = normalize(vec3f(p.x * 1.08, p.y * 1.08, 1.48));
      let rd = normalize(vec3f(rawRd.x, rawRd.y * cp + rawRd.z * sp, -rawRd.y * sp + rawRd.z * cp));

      let stormMood = mix(1.0, 0.78, smoothstep(0.45, 1.0, stormInt));
      let skyBase = renderSky(rd, sunDir, dayMix, false) * stormMood;
      let skyFlash = stormSky(rd, storm);
      var col = skyBase + skyFlash;

      if (rd.y < -0.001) {
        let hitT = traceSurface(ro, rd, maxH);
        if (hitT > 0.0) {
          let hitPos = ro + rd * hitT;
          let dist = hitT;

          let fftRes = sampleFftFull(hitPos.xz, dist);
          let hVal = fftRes[0].x;
          var sx = fftRes[0].y;
          var sz = fftRes[0].z;
          let foamMask = fftRes[1].x;
          let veilMask = fftRes[1].y;
          let sampleXZ = fftRes[1].zw;

          if (u.shallowCfg.w > 0.5) {
            let rip = textureSampleLevel(rippleTex, oceanSampler, uv, 0.0);
            let ripAtten = exp(-dist * 0.012);
            sx += rip.y * 5.2 * ripAtten;
            sz += rip.z * 5.2 * ripAtten;
          }

          let normal = normalize(vec3f(-sx, 1.0, -sz));
          let viewDir = -rd;
          let ndotv = max(dot(normal, viewDir), 0.015);
          let omv = 1.0 - ndotv;
          let omv2 = omv * omv;
          let fresnel = clamp((0.02 + 0.96 * omv2 * omv2 * omv) * u.lightCfg.z, 0.02, 0.84);

          let reflDir = reflect(rd, normal);
          let reflRay = normalize(vec3f(reflDir.x, max(reflDir.y, 0.015), reflDir.z));
          var reflCol = renderSky(reflRay, sunDir, dayMix, true) * stormMood;
          if (storm.x > 0.002) {
            reflCol += stormSky(reflRay, storm) * 0.85;
          }

          var deepCol = vec3f(0.005, 0.020, 0.032);
          var sssCol  = vec3f(0.028, 0.140, 0.155);
          var absorb  = vec3f(0.42, 0.14, 0.09);
          if (pal == 1) {
            deepCol = vec3f(0.004, 0.014, 0.026);
            sssCol  = vec3f(0.022, 0.112, 0.132);
          } else if (pal == 2) {
            deepCol = vec3f(0.004, 0.036, 0.062);
            sssCol  = vec3f(0.034, 0.215, 0.210);
            absorb  = vec3f(0.38, 0.11, 0.065);
          } else if (pal == 3) {
            deepCol = vec3f(0.003, 0.009, 0.020);
            sssCol  = vec3f(0.018, 0.058, 0.095);
          } else if (pal == 4) {
            deepCol = vec3f(0.005, 0.016, 0.026);
            sssCol  = vec3f(0.042, 0.148, 0.185);
          } else if (pal == 5) {
            deepCol = vec3f(0.006, 0.014, 0.026);
            sssCol  = vec3f(0.068, 0.105, 0.122);
          } else if (pal == 6) {
            deepCol = vec3f(0.002, 0.012, 0.022);
            sssCol  = vec3f(0.022, 0.125, 0.110);
          } else if (pal == 7) {
            deepCol = vec3f(0.005, 0.024, 0.028);
            sssCol  = vec3f(0.036, 0.152, 0.138);
          }
          // Keep the selected water tint even in low, warm light.
          let tint = mix(0.24, 1.0, dayMix);
          deepCol = mix(vec3f(0.006, 0.012, 0.024), deepCol, tint);
          sssCol  = mix(vec3f(0.058, 0.102, 0.122), sssCol, tint);

          let crestScale = max(u.waveCfg.y * 1.45, 0.45);
          let crestN = clamp((hVal + 0.45 * crestScale) / (crestScale * 1.6), 0.0, 1.0);
          let backLit = pow(max(dot(viewDir, normalize(-sunDir + normal * 0.55)), 0.0), 3.0);
          let upLit = max(dot(normal, normalize(vec3f(0.12, 0.88, 0.45))), 0.0);
          var waterBody = deepCol + sssCol * clamp(crestN * 0.48 + backLit * 0.38 + upLit * 0.12, 0.0, 1.1) * u.lightCfg.w;

          if (u.shallowCfg.x > 0.5) {
            let bedDepth = max(0.45, u.shallowCfg.y * (0.20 + dist * 0.026) + (noise(sampleXZ * 0.09) - 0.35) * 0.55);
            let refrDir = refract(rd, normal, 0.75);
            let tBed = bedDepth / max(-refrDir.y, 0.16);
            let bedPos = hitPos + refrDir * tBed;

            let warp = vec2f(noise(bedPos.xz * 0.28), noise(bedPos.xz * 0.28 + vec2f(9.2, 4.7))) * 2.4;
            let sandRip = sin(dot(bedPos.xz + warp, vec2f(0.82, 0.57)) * 1.35) * 0.5 + 0.5;
            let pebble = noise(bedPos.xz * 1.7 + warp * 0.3) * 0.55 + noise(bedPos.xz * 4.8) * 0.45;
            let sandBase = mix(vec3f(0.28, 0.27, 0.22), vec3f(0.50, 0.48, 0.39), sandRip * 0.48 + pebble * 0.52);
            let sandLit = sandBase * mix(vec3f(0.92, 0.66, 0.48), vec3f(0.88, 0.96, 1.0), dayMix);

            let sunRefr = refract(-sunDir, normal, 0.75);
            let cPos = bedPos.xz - sunRefr.xz * (bedDepth / max(-sunRefr.y, 0.25));
            let cFft = sampleFftFull(cPos, dist * 0.5);
            let cDiv = clamp((1.02 - cFft[0].w) * 1.15, 0.0, 1.1);
            let rotM = mat2x2f(0.82, -0.57, 0.57, 0.82);
            let cWarp = vec2f(cFft[0].y, cFft[0].z) * 1.35;
            let v1 = voronoiCaustic(cPos * 0.42 + cWarp, u.resTime.z * 0.9);
            let v2 = voronoiCaustic(rotM * (cPos * 0.72) - cWarp * 0.75, u.resTime.z * 1.2 + 2.1);
            let cWeb = v1 * 0.58 + v2 * 0.48 + v1 * v2 * 0.75;
            let caustics = (cDiv * 0.38 + cWeb * 0.95) * u.shallowCfg.z * exp(-bedDepth * 0.19) * exp(-dist * 0.024);

            let bedColor = sandLit * (0.72 + caustics * vec3f(0.92, 1.0, 0.92) * 1.45);
            let transmittance = exp(-absorb * tBed * 0.82);
            waterBody = mix(waterBody, bedColor * transmittance + waterBody * (1.0 - transmittance), exp(-dist * 0.015));
          }

          var water = mix(waterBody, reflCol, fresnel);

          let specTint = mix(vec3f(0.96, 0.56, 0.32), select(vec3f(0.68, 0.86, 0.90), vec3f(0.72, 0.84, 0.98), isNight), dayMix);
          let specScale = select(0.32, 1.0, fxOn);
          if (u.lightCfg.x > 0.5) {
            let rough = clamp(0.055 + sqrt(dist) * 0.022 + (1.0 - u.waveCfg.z) * 0.02, 0.04, 0.42);
            let gSpec = ggxSpec(normal, viewDir, sunDir, rough);
            let sunWeight = mix(0.60, select(0.14, 0.48, isNight), dayMix);
            water += specTint * gSpec * sunWeight * u.lightCfg.y * specScale;
          } else {
            let hVec = normalize(sunDir + viewDir);
            let nh = max(dot(normal, hVec), 0.0);
            let nh16 = pow(nh, 16.0);
            let nh128 = nh16 * nh16 * nh16 * nh16 * nh16 * nh16 * nh16 * nh16;
            water += specTint * (nh128 * mix(1.4, 0.22, dayMix) + nh16 * mix(0.16, 0.03, dayMix)) * u.lightCfg.y * specScale;
          }

          if (storm.x > 0.002) {
            let boltDir = normalize(vec3f(storm.y, 0.14, 1.0));
            let bSpec = ggxSpec(normal, viewDir, boltDir, clamp(0.10 + sqrt(dist) * 0.02, 0.08, 0.38));
            let bDiff = max(dot(normal, boltDir), 0.0);
            water += vec3f(0.56, 0.80, 1.05) * (bSpec * 0.55 + bDiff * 0.10) * storm.x;
          }

          if (u.foamCfg.x > 0.5) {
            let windV = vec2f(sin(u.patchL.w), cos(u.patchL.w));
            let perpV = vec2f(-windV.y, windV.x);
            let streakUV = vec2f(dot(sampleXZ, windV) * 0.22, dot(sampleXZ, perpV) * 1.15);
            let lace = noise(sampleXZ * 1.45 + vec2f(u.resTime.z * 0.15)) * 0.55
                     + noise(sampleXZ * 3.6 - vec2f(u.resTime.z * 0.22)) * 0.45;
            let streak = noise(streakUV) * 0.6 + noise(streakUV * 2.4 + vec2f(1.9, -0.7)) * 0.4;

            if (u.foamCfg.y > 0.5 && veilMask > 0.02) {
              let subMask = smoothstep(0.16, 0.78, veilMask * (0.55 + 0.75 * streak)) * exp(-dist * 0.009);
              let subCol = mix(vec3f(0.26, 0.38, 0.44), vec3f(0.18, 0.48, 0.54), dayMix);
              water = mix(water, subCol, clamp(subMask * 0.44, 0.0, 0.48));
            }
            if (foamMask > 0.02) {
              let topFoam = smoothstep(0.22, 0.85, foamMask * (0.45 + 0.95 * lace)) * exp(-dist * 0.011);
              let foamLight = mix(vec3f(0.82, 0.66, 0.56), select(vec3f(0.74, 0.84, 0.88), vec3f(0.52, 0.64, 0.78), isNight), dayMix);
              let stormTint = vec3f(0.78, 0.90, 1.0) * storm.x * 0.45;
              water = mix(water, foamLight + stormTint, clamp(topFoam * 0.76, 0.0, 0.80));
            }
          }

          let fogExp = 1.0 - exp(-dist * dist * 0.000048);
          let fog = max(fogExp, smoothstep(190.0, 285.0, dist));
          col = mix(water, skyBase + skyFlash, clamp(fog, 0.0, 1.0));
        }
      }

      let vig = 1.0 - smoothstep(0.65, 1.62, length(p * vec2f(0.75, 1.0)));
      col *= 0.90 + 0.10 * vig;
      // Above dawn the colour temperature settles, but daylight still changes exposure.
      let exposure = 1.0 + dayMix * (daylight - 0.78) * 0.48;
      return vec4f(aces(col * exposure), 1.0);
    }
  `;

  // The two scenes share one simulation. Compile the renderers only when selected.
  async function createOpenSeaEngine(device) {
    const [initPipe, evolvePipe, ifftPipe, assemblePipe, ripplePipe] = await Promise.all(
      [WGSL_INIT_SPEC, WGSL_EVOLVE, WGSL_IFFT_1D, WGSL_ASSEMBLE, WGSL_RIPPLE].map(code =>
        device.createComputePipelineAsync({layout:"auto", compute:{module:device.createShaderModule({code}), entryPoint:"main"}}))
    );
    const h0Buf = device.createBuffer({ size: CASCADES * N * N * 16, usage: GPUBufferUsage.STORAGE });
    const specBufA = device.createBuffer({ size: CASCADES * 4 * N * N * 8, usage: GPUBufferUsage.STORAGE });
    const specBufB = device.createBuffer({ size: CASCADES * 4 * N * N * 8, usage: GPUBufferUsage.STORAGE });
    const foamStateBuf = device.createBuffer({ size: CASCADES * N * N * 8, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    const rippleBufA = device.createBuffer({ size: RN * RN * 8, usage: GPUBufferUsage.STORAGE });
    const rippleBufB = device.createBuffer({ size: RN * RN * 8, usage: GPUBufferUsage.STORAGE });

    const dispTex = device.createTexture({
      size: [N, N, CASCADES],
      format: "rgba16float",
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
    });
    const normTex = device.createTexture({
      size: [N, N, CASCADES],
      format: "rgba16float",
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
    });
    const rippleTex = device.createTexture({
      size: [RN, RN, 1],
      format: "rgba16float",
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
    });

    const oceanSampler = device.createSampler({
      magFilter: "linear",
      minFilter: "linear",
      addressModeU: "repeat",
      addressModeV: "repeat",
    });

    const uInitSpec = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const uEvolve = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const uIfftH = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const uIfftV = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(uIfftH, 0, new Uint32Array([0, 0, 0, 0]));
    device.queue.writeBuffer(uIfftV, 0, new Uint32Array([1, 0, 0, 0]));
    const uAssemble = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const uRipple = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const uRender = device.createBuffer({ size: 128, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });

    const bgInit = device.createBindGroup({
      layout: initPipe.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: uInitSpec } },
        { binding: 1, resource: { buffer: h0Buf } },
      ],
    });
    const bgEvolve = device.createBindGroup({
      layout: evolvePipe.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: uEvolve } },
        { binding: 1, resource: { buffer: h0Buf } },
        { binding: 2, resource: { buffer: specBufA } },
      ],
    });
    const bgIfftH = device.createBindGroup({
      layout: ifftPipe.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: uIfftH } },
        { binding: 1, resource: { buffer: specBufA } },
        { binding: 2, resource: { buffer: specBufB } },
      ],
    });
    const bgIfftV = device.createBindGroup({
      layout: ifftPipe.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: uIfftV } },
        { binding: 1, resource: { buffer: specBufB } },
        { binding: 2, resource: { buffer: specBufA } },
      ],
    });
    const bgAssemble = device.createBindGroup({
      layout: assemblePipe.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: uAssemble } },
        { binding: 1, resource: { buffer: specBufA } },
        { binding: 2, resource: { buffer: foamStateBuf } },
        { binding: 3, resource: dispTex.createView({ dimension: "2d-array" }) },
        { binding: 4, resource: normTex.createView({ dimension: "2d-array" }) },
      ],
    });
    // A click is applied once, even when a 30 Hz frame advances two simulation ticks.
    const uQuiet = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(uQuiet, 0, new Float32Array([0,0,0,1]));
    const rippleView = rippleTex.createView();
    const rippleGroups = [uRipple,uQuiet].map(params =>
      [[rippleBufA,rippleBufB],[rippleBufB,rippleBufA]].map(([prev,next]) =>
        device.createBindGroup({
          layout: ripplePipe.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: { buffer: params } },
            { binding: 1, resource: { buffer: prev } },
            { binding: 2, resource: { buffer: next } },
            { binding: 3, resource: rippleView },
          ]
        })
      )
    );

    async function surface(format, tidal) {
      const module = device.createShaderModule({ code: tidal ? tidal.shader : WGSL_RENDER });
      const pipeline = await device.createRenderPipelineAsync({
        layout:"auto",
        vertex:{module,entryPoint:"vs"},
        fragment:{module,entryPoint:"fs",targets:[{format}]}
      });
      const group = device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: tidal ? tidal.buffer : uRender } },
          { binding: 1, resource: oceanSampler },
          { binding: 2, resource: dispTex.createView({ dimension: "2d-array" }) },
          { binding: 3, resource: normTex.createView({ dimension: "2d-array" }) },
          { binding: 4, resource: rippleView },
        ],
      });
      return {pipeline,group};
    }

    const renderData = new Float32Array(32);
    let simTime = 0;
    let lastSpecKey = "";
    let rippleFlip = 0, rippleTicks = 0, rippleLife = 0;
    let needsReset = true;
    const pendingDrop = { x: 0.5, y: 0.4, strength: 0 };
    const dropData = new Float32Array(4);
    const assembleData = new Float32Array(8);
    const evolveData = new Float32Array([0, 0, 0, 0, ...PATCH_L, 0]);

    function stepRipples(encoder, dt, enabled) {
      // The damped solver is stable at fixed 60 Hz. Dormant water needs no ripple pass.
      if (!enabled) pendingDrop.strength = 0;
      if (pendingDrop.strength) rippleLife = 4;
      const clear = needsReset || !enabled || rippleLife <= dt;
      if (clear && !rippleLife && !needsReset) return;
      rippleLife = clear ? 0 : rippleLife - dt;
      rippleTicks = clear ? 0 : rippleTicks + dt * 60;
      const ticks = clear ? 1 : Math.floor(rippleTicks + 1e-6);
      if (!ticks) return;
      if (!clear) rippleTicks -= ticks;
      const input = clear || pendingDrop.strength > 0;
      if (input) {
        dropData.set([pendingDrop.x, pendingDrop.y, clear ? 0 : pendingDrop.strength, clear ? 0 : 1]);
        device.queue.writeBuffer(uRipple,0,dropData);
        // A pointer event can arrive between scene selection and its first draw.
        if (!clear) pendingDrop.strength = 0;
      }
      const cp = encoder.beginComputePass();
      cp.setPipeline(ripplePipe);
      for (let i=0; i<ticks; i++) {
        cp.setBindGroup(0,rippleGroups[input && !i ? 0 : 1][rippleFlip]);
        cp.dispatchWorkgroups(RN / 16, RN / 16);
        rippleFlip ^= 1;
      }
      cp.end();
    }

    return {
      surface,
      reset() {
        needsReset = true;
        rippleLife = rippleTicks = pendingDrop.strength = 0;
      },
      dropRipple(nx, ny, strength) {
        if (strength < pendingDrop.strength) return;
        pendingDrop.x = Math.max(0.02, Math.min(0.98, nx));
        pendingDrop.y = Math.max(0.02, Math.min(0.98, ny));
        pendingDrop.strength = strength;
      },
      step(encoder, params, dt, tidal) {
        const timeSpeed = Number.isFinite(params.timeSpeed) ? params.timeSpeed : 0.9;
        simTime += dt * timeSpeed;

        const windSpeed = Number.isFinite(params.windSpeed) ? params.windSpeed : 13.5;
        const windDirDeg = Number.isFinite(params.windDir) ? params.windDir : 22;
        const windRad = (windDirDeg * Math.PI) / 180;
        const gamma = Number.isFinite(params.jonswapGamma) ? params.jonswapGamma : 3.3;

        const specKey = `${windSpeed.toFixed(2)}|${windDirDeg.toFixed(1)}|${gamma.toFixed(2)}`;
        const spectrumChanged = specKey !== lastSpecKey;
        if (spectrumChanged) {
          lastSpecKey = specKey;
          device.queue.writeBuffer(
            uInitSpec,
            0,
            new Float32Array([windSpeed, windRad, gamma, 0, PATCH_L[0], PATCH_L[1], PATCH_L[2], 0])
          );
          const cp = encoder.beginComputePass();
          cp.setPipeline(initPipe);
          cp.setBindGroup(0, bgInit);
          cp.dispatchWorkgroups(N / 16, N / 16, CASCADES);
          cp.end();
        }

        // Frozen frames cannot age out foam. Only discard it when the waves change.
        if (needsReset || (dt === 0 && (spectrumChanged ||
            assembleData[0] !== Math.fround(params.choppiness) ||
            assembleData[1] !== Math.fround(params.foamThreshold) ||
            assembleData[3] !== Math.fround(params.waveHeight)))) {
          encoder.clearBuffer(foamStateBuf);
        }
        evolveData[0] = simTime;
        device.queue.writeBuffer(uEvolve,0,evolveData);
        // Express foam persistence in seconds so eco mode does not double its lifetime.
        const age = dt * 60;
        const veil = Math.min(0.992, params.foamDecay + 0.018);
        const decay = Math.pow(veil,age);
        assembleData.set([params.choppiness, params.foamThreshold, Math.pow(params.foamDecay,age),
          params.waveHeight, decay, 0.22 * (1-decay)/(1-veil)]);
        device.queue.writeBuffer(uAssemble,0,assembleData);

        {
          const cp = encoder.beginComputePass();
          cp.setPipeline(evolvePipe);
          cp.setBindGroup(0, bgEvolve);
          cp.dispatchWorkgroups(N / 16, N / 16, CASCADES);

          cp.setPipeline(ifftPipe);
          cp.setBindGroup(0, bgIfftH);
          cp.dispatchWorkgroups(N, CASCADES * 4, 1);

          cp.setBindGroup(0, bgIfftV);
          cp.dispatchWorkgroups(N, CASCADES * 4, 1);

          cp.setPipeline(assemblePipe);
          cp.setBindGroup(0, bgAssemble);
          cp.dispatchWorkgroups(N / 16, N / 16, CASCADES);
          cp.end();
        }

        const useRipple = params.useRippleSim !== false;
        stepRipples(encoder, dt, useRipple);
        needsReset = false;
        if (tidal) return;

        renderData[0] = params.width;
        renderData[1] = params.height;
        renderData[2] = simTime;
        renderData[3] = timeSpeed;

        renderData[4] = params.mouseX;
        renderData[5] = params.mouseY;
        renderData[6] = params.camHeight ?? 5.4;
        renderData[7] = params.camPitch ?? -0.16;

        renderData[8] = params.fxEnabled === false ? 0 : 1;
        renderData[9] = params.waveHeight ?? 1.05;
        renderData[10] = params.detailWeight ?? 1.0;
        renderData[11] = params.choppiness ?? 1.15;

        renderData[12] = params.daylight ?? 78;
        renderData[13] = PALETTE_INDEX[params.palette] ?? 0;
        renderData[14] = params.cloudCover ?? 42;
        renderData[15] = params.useClouds === false ? 0 : 1;

        renderData[16] = params.useBrunetonGGX === false ? 0 : 1;
        renderData[17] = params.specStrength ?? 1.0;
        renderData[18] = params.fresnelScale ?? 0.92;
        renderData[19] = params.sssStrength ?? 1.05;

        renderData[20] = params.useJacobianFoam === false ? 0 : 1;
        renderData[21] = params.useSubsurfaceVeil === false ? 0 : 1;
        renderData[22] = params.lightning ?? 25;

        renderData[24] = params.shallowMode ? 1 : 0;
        renderData[25] = params.shallowDepth ?? 3.0;
        renderData[26] = params.causticsStrength ?? 1.1;
        renderData[27] = useRipple ? 1 : 0;

        renderData[28] = PATCH_L[0];
        renderData[29] = PATCH_L[1];
        renderData[30] = PATCH_L[2];
        renderData[31] = windRad;
        device.queue.writeBuffer(uRender, 0, renderData);
      },
    };
  }

  return {
    PATCH_L,
    PRESETS: OPENSEA_PRESETS,
    PRESET_GROUPS: OPENSEA_PRESET_GROUPS,
    PALETTE_INDEX,
    createEngine: createOpenSeaEngine,
  };
})();

// 星潮。用同一片天空计算水面反射，行星的纬线和星环共用旋转轴。
SCENE_COLORS.tidal = ["#91f1e2", "#99baff", "#ffc395"];
// Keep the original water available on devices without compute support.
const tidalNoise = /* wgsl */ `
      let surface = vec2f(p.x,1.0) / (0.078+depth);
      let speed = u.time*0.23;
      let wave = noise(surface * vec2f(3.4,5.3) + vec2f(speed,-speed*2.0));
      let chop = noise(surface * vec2f(11.,11.) + vec2f(-speed,speed*3.3) + wave);
      let ripple = noise(surface * vec2f(24.0,17.0) + speed*2.0 + chop);
      swell = (wave*0.43 + chop*0.36 + ripple*0.21 - 0.5);
      let amp = (0.36 + u.extra0) * min(depth*3.2,1.0);
      ray = vec2f(p.x + (chop-0.5)*amp*0.52, max(0.0, depth*1.32 + swell*amp*1.82));
`;
const tidalOcean = /* wgsl */ `
  @group(0) @binding(1) var waterSampler: sampler;
  @group(0) @binding(2) var displacement: texture_2d_array<f32>;
  @group(0) @binding(3) var slopes: texture_2d_array<f32>;
  @group(0) @binding(4) var ripples: texture_2d<f32>;

  fn seaAt(uv: vec2f, depth: f32, aspect: f32) -> vec4f {
    // Project onto the water plane below the existing mountain skyline.
    let patchSize = vec3f(${tideOcean.PATCH_L.join(',')});
    let dist = 3.8/(depth+0.012);
    let pos = vec2f((uv.x-0.5)*aspect,1.)*dist + vec2f(0.,u.time*0.32);
    let first = textureSampleLevel(displacement,waterSampler,pos/patchSize.x,0,0.);
    let xz = pos - first.xz * 0.42;
    // Suppress wavelengths smaller than a pixel near the horizon.
    let footprint = dist*dist/(3.8*u.resolution.y);
    let w1 = (1.-smoothstep(.42,1.52,footprint))/(1.+dist*dist*0.00012);
    let w2 = (1.-smoothstep(.10,.59,footprint))/(1.+dist*dist*0.0013);
    let n0 = textureSampleLevel(slopes,waterSampler,xz/patchSize.x,0,0.);
    let n1 = textureSampleLevel(slopes,waterSampler,xz/patchSize.y,1,0.)*w1;
    let n2 = textureSampleLevel(slopes,waterSampler,xz/patchSize.z,2,0.)*w2;
    let ring = textureSampleLevel(ripples,waterSampler,uv,0.).yz;
    let gradient = (n0.xy+n1.xy+n2.xy) + ring*5.2*exp(-dist*0.012);
    return vec4f(gradient, max(n0.z,max(n1.z,n2.z)),first.y);
  }
`;
const tidalReflection = /* wgsl */ `
      let sea = seaAt(uv,depth,aspect);
      let fade = smoothstep(0.0,0.085,depth);
      let slope = sea.xy*fade;
      swell = 0.46*tanh(2.6*slope.y+sea.w*0.08*fade);
      foam = sea.z*fade;
      // Keep reflected rays above the skyline even at grazing angles.
      ray = vec2f(p.x - 0.36*slope.x, abs(depth*1.24 + swell*1.38));
`;

function tidalShader(fft) {
  return WGSL_COMMON + (fft ? tidalOcean : '') + /* wgsl */ `
  const ice = vec3f(0.48, 0.91, 1.00);
  const sand = vec3f(1.00, 0.70, 0.45);
  const dusk = vec3f(0.052, 0.110, 0.213);

  fn stars(st: vec2f, seed: f32) -> vec3f {
    let id = floor(st);
    let rand = hash22(id + seed);
    let p = fract(st) - 0.15 - 0.70 * rand;
    let rad = max(0.004, length(p));
    let rare = pow(rand.x, 7.0);
    let w = 0.60 + 0.40 * sin(u.time * (0.6 + rand.x) + 183.0 * rand.y);
    let core = exp(-rad * (75.0 - 35.0 * rare)) * (0.4 + 2.7 * rare);
    let ray = exp(-min(abs(p.x), abs(p.y)) * 270.0 - rad * 14.0);
    let flare = (ray + 0.34 * exp(-rad * 12.0)) * pow(rare, 5.0);
    return mix(ice, vec3f(1.0, 0.84, 0.68), rand.y) * (core + flare) * w;
  }

  fn planet(sky: vec3f, q: vec2f, px: f32) -> vec3f {
    let v = vec2f(0.937*q.x + 0.35*q.y, -0.35*q.x + 0.937*q.y);
    let r = length(q);
    let light = normalize(vec3f(-0.85, 0.45, -0.26));
    let sun = max(0.0, dot(light.xy, q / max(0.001,r)));
    let tone = mix(ice, vec3f(1.0,0.78,0.56), smoothstep(-0.7, 0.7, q.y));
    let halo = 0.09 + 0.91 * sun;
    var color = sky + halo * tone * (0.28 * exp(-abs(r-1.0)*8.0) + 0.08 * exp(-abs(r-1.0)*1.95));
    if (r < 1.0 + px) {
      let z = sqrt(max(0.0, 1.0 - dot(v,v)));
      let normal = vec3f(q, z);
      let latitude = v.y * 0.976 + z * 0.217;
      let geo = vec2f(atan2(v.x, z + 0.001) + u.time * 0.009, latitude);
      let whirl = fbm(geo * vec2f(4.5, 10.5) + fbm(geo * 5.2));
      let filaments = fbm(geo * vec2f(8.0, 92.0) + 3.6 * whirl);
      let lat = latitude + 0.1 * (whirl-0.5) + 0.013 * filaments;
      let stripe = noise(vec2f(lat * 28.0, 5.14)) * 0.44 + noise(vec2f(105.0*lat,1.2))*0.23 + 0.33 * filaments;
      let ocean = mix(vec3f(0.05,0.22,0.37),vec3f(0.58,0.92,0.93),smoothstep(0.17,0.76,stripe));
      let clouds = mix(ocean, vec3f(1.0,0.78,0.65), smoothstep(0.55,0.86,stripe));
      let diffuse = smoothstep(-0.30, 0.90, dot(normal, light));
      let dark = vec3f(0.025,0.067,0.135) + ocean * 0.105 + vec3f(0.12,0.22,0.28)*max(0.,-q.y);
      var globe = mix(dark, clouds, pow(diffuse,0.78));
      globe += tone * halo * pow(1.0 - z, 2.4) * 0.66;
      color = mix(color, globe, 1.0 - smoothstep(1.0-px, 1.0+px, r));
    }
    color += (0.18 + halo) * tone * (0.52 * exp(-abs(r-1.0) / px) + 0.22*exp(-abs(r-1.0)*64.0));

    // 近侧环带遮挡球面，远侧环带在背后消隐。按投影后的像素宽度过滤细线。
    let plane = vec2f(v.x, v.y / 0.215);
    let ring = length(plane);
    let aa = px * mix(1.0, 4.65, abs(plane.y) / max(0.001, ring));
    let mask = max(1.0 - step(0.0, v.y), smoothstep(1.0-px,1.0+px,r));
    let edge = smoothstep(1.17,1.42,ring) * (1.0 - smoothstep(2.0,2.32,ring));
    let gaps = smoothstep(0.0,aa*1.4,abs(ring-1.87)-0.033) * smoothstep(0.0,aa,abs(ring-1.51)-0.010);
    let layers = 0.26 + 0.35*noise(vec2f(50.*ring,0.26)) + 0.30*noise(vec2f(98.*ring,0.8));
    let stripes = exp(-abs(ring-1.82)/aa)*0.83 + exp(-abs(ring-2.045)/aa)*0.55 + 0.48*exp(-abs(ring-2.54)/aa);
    let glint = 0.65 + 0.44 * sin(2.0*ring + v.x) + 0.14*sin(13.0*ring);
    let shadow = 1.0 - 0.8*smoothstep(0.24,1.6,v.x)*smoothstep(-0.06,0.20,v.y);
    let dust = mix(vec3f(0.45,0.81,0.94),vec3f(1.0,0.78,0.56), smoothstep(1.53,2.18,ring));
    let breathing = 1.0 + 0.30*u.aiBusy*(0.5+0.5*sin(u.time*2.35));
    color += mask * shadow * dust * breathing * (edge * layers * glint * gaps + 0.58 * stripes + 0.10 * exp(-abs(ring-1.85)*2.6));
    return color;
  }

  fn skyAt(p: vec2f, px: f32, radius: f32, water: bool) -> vec3f {
    let altitude = p.y;
    let dist = abs(p.x + 0.068);
    let haze = exp(-altitude * 5.0);
    var sky = mix(vec3f(0.014,0.030,0.092), vec3f(0.17,0.44,0.56), haze);
    let n = vec2f(p.x, p.y-0.53*p.x-0.70);
    let clouds = fbm(n*vec2f(1.9,4.4) + vec2f(u.time*0.008, 0.0));
    let gas = fbm(n*vec2f(5.8,10.0) + 2.8*clouds);
    let mist = smoothstep(0.27,0.84,gas*0.65 + 0.5*clouds) * exp(-abs(n.y+0.22*(clouds-0.52))*5.2);
    sky += mix(vec3f(0.12,0.10,0.29),vec3f(0.06,0.59,0.65),gas) * mist;
    sky += vec3f(0.21,0.29,0.41) * max(gas - 0.5, 0.0) * (0.4+mist);
    if (!water) {
      let st = p + (u.mouse-0.5)*0.006;
      sky += (stars(st*34.,18.) + stars(st*88.,73.)*0.74 + stars(st*164.,21.)*mist) * smoothstep(0.015,0.27,altitude);
      if (u.fxFlag > 0.5) {
        let starTime = u.time*${tideMeteor.tidalRate}+${tideMeteor.tidalOffset};
        sky += ice*shootingStar(vec2f(0.66+p.x*0.6,p.y+0.21),1.65,starTime,3.7)*0.75;
      }
    }
    let pos = (p - vec2f(0.0,0.449)) / radius;
    sky = planet(sky, pos, px / radius);
    let moon = length(p-vec2f(-radius*1.95,0.526+0.007*sin(u.time*0.05)));
    sky = mix(sky, dusk, (1.0-smoothstep(0.011-px,0.011+px,moon))*0.94);
    sky += sand * exp(-abs(moon-0.011)/px) * clamp(0.55-42.*(p.x+radius*1.95),0.0,1.0);
    let sunset = exp(-dist * 2.95);
    sky += vec3f(0.74,0.26,0.19) * exp(-altitude*7.2)*sunset;
    sky += sand * (exp(-altitude*24.) * sunset + 0.3 * exp(-altitude*110.));
    sky += vec3f(1.,0.87,0.68)*exp(-length(vec2f(p.x+0.068,p.y-0.022))*36.);
    return sky;
  }

  @fragment
  fn fs(input: VsOut) -> @location(0) vec4f {
    let uv = input.uv;
    let aspect = u.resolution.x / u.resolution.y;
    let px = 1.0 / u.resolution.y;
    let radius = clamp(aspect * 0.112, 0.110, 0.184);
    let center = min(aspect * 0.842, aspect - radius*1.10);
    let p = uv*vec2f(aspect,1.0) - vec2f(center,0.314) + (u.mouse-0.5)*0.018;
    let depth = max(0.,-p.y);
    var ray = p;
    var swell = 0.0;
    var foam = 0.0;
    if (depth > 0.) {
      ${fft ? tidalReflection : tidalNoise}
    }
    var color = skyAt(ray, px, radius, depth > 0.);
    // fbm < 1, so no ridge reaches 0.14 * (1 - 0.23). Include reflected rays.
    if (ray.y < 0.11 + px) {
      for (var i=0; i<3; i++) {
        let k = f32(i);
        let x = ray.x + 0.34*k;
        let ridge = fbm(vec2f(x*(5.4-k), 9.4*k+1.2));
        let height = (0.14-0.024*k)*max(0.0,(ridge-0.23))*smoothstep(0.028,0.32+0.17*k,abs(ray.x+0.068));
        let rock = mix(vec3f(0.18,0.32,0.42),vec3f(0.019,0.07,0.13),0.42*k) + sand*exp(-abs(ray.x+0.068)*4.)*0.23;
        let edge = ${fft ? 'px + min(depth*0.14,0.014)' : 'px'};
        color = mix(color,rock,1.-smoothstep(height-edge,height+edge,ray.y));
      }
    }
    if (depth > 0.) {
      let path = exp(-abs(ray.x+0.068)/(0.043+depth*0.44));
      let specular = smoothstep(0.16,0.32, -swell) * path;
      color = color * (0.46 + 0.25 * exp(-depth*11.0) - 0.66*swell) + vec3f(0.0,0.038,0.070);
      color += sand * (0.88*specular + 0.28*path*exp(-depth*9.0));
      color += ice * smoothstep(0.21,0.43,swell) * 0.47;
      color = mix(color,vec3f(0.61,0.84,0.94),foam*0.54);
    }
    let vignette = 1.0 - 0.29 * length(uv - 0.5);
    color *= vignette;
    color += (hash21(input.pos.xy)-0.5) * 0.013;
    return vec4f(color,1.);
  }
`;
}
SHADER_MAP.tidal = tidalShader(false);
