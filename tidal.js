// 星潮。用同一片天空计算水面反射，行星的纬线和星环共用旋转轴。
SCENE_COLORS.tidal = ["#91f1e2", "#99baff", "#ffc395"];
SHADER_MAP.tidal = WGSL_COMMON + /* wgsl */ `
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
    if (depth > 0.) {
      let surface = vec2f(p.x,1.0) / (0.078+depth);
      let speed = u.time*0.23;
      let wave = noise(surface * vec2f(3.4,5.3) + vec2f(speed,-speed*2.0));
      let chop = noise(surface * vec2f(11.,11.) + vec2f(-speed,speed*3.3) + wave);
      let ripple = noise(surface * vec2f(24.0,17.0) + speed*2.0 + chop);
      swell = (wave*0.43 + chop*0.36 + ripple*0.21 - 0.5);
      let amp = (0.36 + u.extra0) * min(depth*3.2,1.0);
      ray = vec2f(p.x + (chop-0.5)*amp*0.52, max(0.0, depth*1.32 + swell*amp*1.82));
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
        color = mix(color,rock,1.-smoothstep(height-px,height+px,ray.y));
      }
    }
    if (depth > 0.) {
      let path = exp(-abs(ray.x+0.068)/(0.043+depth*0.44));
      let specular = smoothstep(0.16,0.32, -swell) * path;
      color = color * (0.46 + 0.25 * exp(-depth*11.0) - 0.66*swell) + vec3f(0.0,0.038,0.070);
      color += sand * (0.88*specular + 0.28*path*exp(-depth*9.0));
      color += ice * smoothstep(0.21,0.43,swell) * 0.47;
    }
    let vignette = 1.0 - 0.29 * length(uv - 0.5);
    color *= vignette;
    color += (hash21(input.pos.xy)-0.5) * 0.013;
    return vec4f(color,1.);
  }
`;
