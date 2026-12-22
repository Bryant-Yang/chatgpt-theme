// Runs inside a single closure in the desktop renderer, or in the offline sample.
(() => {
  window.__tideAtelier?.destroy({reload:true});
  const scenes = {
    tidal: '星潮', opensea: '远海海平线', inkwash: '水墨云海',
    cyberrain: '赛博雨夜', aurora: '北极极光', changan: '长安雨巷',
    blackhole: '星际黑洞', cosmic: '宇宙星空', snowfall: '极地雪夜',
    sakura: '樱吹雪夜', bamboo: '竹林雾雨', dune: '沙丘星夜',
    biolum: '荧光海滩', abyssal: '深海荧光', prism: '棱镜极光',
    matcha: '禅意抹茶', sunlit: '午后窗影', circadian: '真实昼夜',
    synthwave: '蒸汽波', chrome: '液态金属', ember: '火山余烬'
  };
  const clearSurface = {shade:0, mainBlur:0, sidebar:0, blur:0};
  const defaults = {
    scene:'tidal', ...clearSurface, widthMode:'smart', width:992, comfort:true, tone:'auto',
    wave:24, tidalWater:true, tidalRipple:true, oceanPreset:'northsea', oceanCfg:{},
    oceanParticles:false, oceanStars:false, drift:true, eco:false, paused:false, details:{},
    spotlight:true, pulse:true, halo:true, stars:true, sparks:true, particles:true, trail:false, ripple:true,
    sound:'sea', ambientVol:25, keyboard:'off', keyVol:40, bellVol:38, replyChime:false, timerChime:false
  };
  const key = 'tide-atelier-v1';
  const state = { ...defaults, details:{}, oceanCfg:{} };
  const bounds = { blur:[0,30], mainBlur:[0,16], sidebar:[0,96], shade:[0,90] };
  function restore() {
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      if (!saved) return;
      // Older defaults ('native' and 600) follow the new default. Keep actual slider choices.
      const custom = Number.isFinite(saved.width) && saved.width >= 640 && saved.width <= 1400;
      if (custom) state.width = saved.width;
      if (['smart','native','custom'].includes(saved.widthMode)) state.widthMode = saved.widthMode;
      else if (custom) state.widthMode = 'custom';
      for (const [k,v] of Object.entries(defaults)) {
        if (k === 'width') continue;
        if (typeof v === 'number' && Number.isFinite(saved[k])) {
          const [min,max] = bounds[k] || [0,100];
          state[k] = Math.max(min,Math.min(max,Math.round(saved[k])));
        }
        if (typeof v === 'boolean' && typeof saved[k] === 'boolean') state[k] = saved[k];
      }
      // Older saves include every default. Only migrate the complete old preset.
      if (saved.visualVersion == null && saved.shade===17 && saved.mainBlur===0 && saved.sidebar===64 && saved.blur===14) {
        Object.assign(state,clearSurface);
      }
      for (const [name,choices] of Object.entries({scene:scenes,keyboard:keys,tone:accents,sound:ambience})) {
        if (typeof saved[name] === 'string' && Object.hasOwn(choices,saved[name])) state[name] = saved[name];
      }
      for (const id of Object.keys(scenes)) {
        if (typeof saved.details?.[id] === 'boolean') state.details[id] = saved.details[id];
      }
      if (saved.oceanPreset != null) {
        state.oceanPreset = saved.oceanPreset;
        state.oceanCfg = saved.oceanCfg;
      } else {
        // Older versions shared one wave slider between the two water scenes.
        if (Number.isFinite(saved.daylight) && saved.daylight!==74) state.oceanCfg.daylight=saved.daylight;
        if (typeof saved.lightning==='boolean') state.oceanCfg.lightning=saved.lightning ? 35 : 0;
        if (state.details.opensea===false) state.oceanCfg.useJacobianFoam=false;
        if (state.wave!==defaults.wave) Object.assign(state.oceanCfg,oceanWaveSettings(state.wave/100));
      }
    } catch { /* Private preview with storage disabled. */ }
  }
  function save() {
    try { localStorage.setItem(key, JSON.stringify({...state,visualVersion:2})); } catch {}
  }

  const html = document.documentElement;
  const life = new AbortController();
  const { signal } = life;
  const listen = (el, event, fn, options) => el.addEventListener(event, fn, { signal, ...options });
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const opaque = matchMedia('(prefers-reduced-transparency: reduce)');
  const calm = () => state.paused || reduced.matches || html.dataset.reducedMotion === 'true';
  const timeOfDay = () => {
    const d = new Date();
    return d.getHours() + d.getMinutes() / 60;
  };
  const theme = document.createElement('style');
  if (typeof themeCSS === 'string') theme.textContent = themeCSS;
  const vars = document.createElement('style');
  const sky = document.createElement('div');
  sky.id = 'tide-sky';
  sky.setAttribute('aria-hidden','true');
  const canvas = document.createElement('canvas');
  canvas.hidden = true;
  sky.append(canvas);
  const host = document.createElement('div');
  host.id = 'tide-atelier';
  const ui = host.attachShadow({mode:'open'});
  const $ = selector => ui.querySelector(selector);
  const icon = path => '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+path+'</svg>';
  const orbit = icon('<circle cx="12" cy="12" r="7.4"/><path d="M4.7 12.7c-2.4 1.9-3.6 3.5-3 4.5 1.1 2.1 8.3-.5 12.1-2.4 6.4-3.2 9.6-6.6 8.6-8.1-.6-.9-2.3-.8-5 .1"/><circle cx="6" cy="4" r="1" fill="currentColor" stroke="none"/>');
  const pause = icon('<path d="M8.5 6v12m7-12v12" stroke-width="3"/>');
  const play = icon('<path d="M7 5v14l11-7z" fill="currentColor"/>');
  const check = icon('<path d="M5.5 12.3l4.4 4.3L19 7.5" stroke-width="2.6"/>');
  const slider = (name,label,max=100,min=0,step=1) => `
    <label class="range" data-option="${name}">
      <span>${label}</span><output></output>
      <input aria-label="${label}" data-setting="${name}" type="range" min="${min}" max="${max}" step="${step}">
    </label>`;
  const toggle = (name,label) => `
    <label class="row" data-option="${name}">
      <span>${label}</span><input type="checkbox" role="switch" data-setting="${name}">
    </label>`;
  const tabs = {
    gallery: ['场景','M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z'],
    tune: ['视觉','M3 7h4m4 0h10M3 17h10m4 0h4M11 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0M17 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0'],
    fx: ['动效','M10 4q0 9 8 9-8 0-8 8 0-8-8-8 8 0 8-9ZM18 2v6m-3-3h6M20 17v4m-2-2h4'],
    focus: ['专注','M9 3H6a3 3 0 0 0-3 3v3m12-6h3a3 3 0 0 1 3 3v3M3 15v3a3 3 0 0 0 3 3h3m6 0h3a3 3 0 0 0 3-3v-3M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0'],
    audio: ['声音','M3 10v4m4-8v12m5-15v18m5-14v10m4-7v4']
  };
  const ambience = {
    sea: ['海潮','M2 8q3-4 6 0t6 0 6 0M2 13q3-4 6 0t6 0 6 0M2 18q3-4 6 0t6 0 6 0'],
    rain: ['细雨','M6 13a4 4 0 1 1 1-8 6 6 0 0 1 11 3 3 3 0 0 1 0 6H8M8 17l-1 3m6-3-1 3m6-3-1 3'],
    wind: ['林风','M2 8h10a3 3 0 1 0-3-3M4 12h14a3 3 0 1 0-3-3M2 16h10a3 3 0 1 1-3 3'],
    brown: ['棕噪','M2 12h3l2-6 3 14 4-17 3 14 2-5h3']
  };
  const keys = { off:'关闭', thock:'麻将音', clicky:'青轴', typewriter:'打字机' };
  const accents = {auto:'随场景',jade:'薄荷',sky:'天蓝',violet:'紫藤',peach:'杏橙',pink:'蔷薇'};
  const tones = {
    jade:['#91f1e2','#126452'],sky:['#8acbff','#135e9a'],violet:['#c6b2ff','#6343aa'],
    peach:['#ffbe81','#964200'],pink:['#ffa4c8','#9e285a']
  };
  const sceneDetail = {
    tidal:'掠过星环的流星',opensea:'碎银日辉',cyberrain:'雨夜闪电',changan:'孔明灯升空',
    snowfall:'雪夜极光',cosmic:'流星',blackhole:'相对论喷流',aurora:'极地光柱',biolum:'蓝眼泪绽放',
    bamboo:'竹林月华',prism:'彩虹光束',dune:'大漠流星',synthwave:'网格激光波',abyssal:'发光水母',
    chrome:'液态水银珠',sakura:'樱花旋舞',ember:'熔岩火雨',circadian:'飞鸟与星河',sunlit:'日光浮尘',
    inkwash:'远山飞鹤',matcha:'金色涟漪'
  };
  const glyph = path => icon('<path d="'+path+'"/>');
  ui.innerHTML = `
    <div id="thread-size" aria-hidden="true"></div>
    <div id="progress" aria-hidden="true" hidden><i></i></div>
    <div id="dock">
      <button id="exit-zen" type="button" hidden aria-label="退出禅模式" title="退出禅模式  ⌥⇧Z">${glyph(tabs.focus[1])}</button>
      <button id="clock-badge" type="button" hidden></button>
      <button id="open" type="button" aria-controls="panel" aria-expanded="false" aria-label="主题工坊" title="主题工坊  ⌥⇧T">
        ${orbit}<span></span>
      </button>
    </div>
    <section id="panel" role="dialog" aria-label="潮汐工坊" hidden>
      <header>${orbit}<strong>潮汐工坊</strong>
        <button id="mute" type="button" aria-label="关闭全部声音" title="关闭全部声音" hidden>${glyph(tabs.audio[1])}</button>
        <button id="pause" type="button"></button>
        <button id="close" type="button" aria-label="关闭" title="关闭  Esc">${glyph('M6 6l12 12M6 18L18 6')}</button>
      </header>
      <nav aria-label="工坊视图">
        ${Object.entries(tabs).map(([id,[name,path]]) =>
          `<button type="button" data-tab="${id}" aria-controls="${id}" aria-pressed="${id==='gallery'}">${glyph(path)}${name}</button>`).join('')}
      </nav>
      <div id="gallery" class="scroll">
        <div id="ocean-presets" hidden></div>
        ${Object.entries(scenes).map(([id,title]) => `
          <button class="scene" type="button" data-id="${id}" aria-pressed="false">
            <img alt="" draggable="false"><span>${title}</span><i>${check}</i>
          </button>`).join('')}
      </div>
      <div id="tune" class="scroll" hidden>
        <h3>高亮色</h3>
        <div id="colors">${Object.entries(accents).map(([id,name])=>`
          <button type="button" data-tone="${id}" aria-label="${name}" title="${name}">${id==='auto'?name:check}</button>`).join('')}
        </div>
        <div class="section-title"><h3>背景</h3>
          <button type="button" id="clear-surface" title="仅将背景和界面材质的四项设置归零">一键通透</button>
        </div>
        ${slider('shade','背景遮罩',90)}
        ${slider('mainBlur','背景模糊',16)}
        <h3>界面材质</h3>
        ${slider('sidebar','侧栏不透明度',96)}
        ${slider('blur','玻璃模糊',30)}
        <small id="glass-info">玻璃模糊作用于侧栏、输入框和消息气泡等。</small>
        <div class="section-title"><h3>阅读</h3>
          <small id="width-info"></small>
        </div>
        <div class="choice" role="group" aria-label="对话宽度">
          <button type="button" data-width-mode="smart">智能宽度</button>
          <button type="button" data-width-mode="native">原生宽度</button>
          <button type="button" data-width-mode="custom">手动调节</button>
        </div>
        ${slider('width','对话宽度上限',1400,640,8)}
        ${toggle('comfort','对话区自动增强对比')}
        <button class="sub" id="reset" type="button">重置视觉</button>
      </div>
      <div id="fx" class="scroll" hidden>
        <section class="scene-tool">
          <h3 id="fx-title"></h3>
          ${toggle('detail','场景特效')}
          ${toggle('tidalWater','真实海浪')}
          ${slider('wave','海面起伏')}
          ${toggle('tidalRipple','鼠标拨水')}
          <small id="water-note" hidden></small>
        </section>
        <div id="ocean-controls" hidden></div>
        <h3>交互反馈</h3>
        <div class="pairs">
          ${toggle('spotlight','边框聚光')}${toggle('pulse','思考流光')}
          ${toggle('halo','指针光晕')}${toggle('trail','指针拖尾')}
          ${toggle('ripple','点击涟漪')}${toggle('sparks','打字火花')}
        </div>
        <h3>环境</h3>
        <div class="pairs">
          ${toggle('particles','氛围微粒')}${toggle('stars','星尘连线')}
          ${toggle('drift','指针视差')}${toggle('eco','节能渲染')}
        </div>
        <small id="motion-note" hidden></small>
      </div>
      <div id="focus" class="scroll" hidden>
        <label class="row"><span>禅模式 <kbd>⌥⇧Z</kbd></span><input id="zen" role="switch" type="checkbox"></label>
        <small>淡出导航和侧栏，悬停或键盘聚焦时恢复。</small>
        <div id="dial">
          <svg viewBox="0 0 210 210" aria-hidden="true">
            <circle class="track" cx="105" cy="105" r="94"/>
            <circle class="ticks" cx="105" cy="105" r="84" pathLength="120" stroke-dasharray=".35 1.65"/>
            <circle id="arc" cx="105" cy="105" r="94" pathLength="100" stroke-dasharray="100" transform="rotate(-90 105 105)"/>
          </svg>
          <strong id="time" role="timer">25:00</strong><span id="phase" role="status"></span>
        </div>
        <div class="choice" aria-label="计时时长">
          <button type="button" data-minutes="25">25 分钟</button>
          <button type="button" data-minutes="50">50 分钟</button>
          <button type="button" data-minutes="5">休息 5 分钟</button>
        </div>
        <div class="actions"><button type="button" id="go"></button><button type="button" id="reset-time">重置</button></div>
        ${toggle('timerChime','计时结束提示音')}
      </div>
      <div id="audio" class="scroll" hidden>
        <div class="section-title"><h3>环境声</h3><button id="listen" type="button"></button></div>
        <div id="sounds">${Object.entries(ambience).map(([id,[title,path]])=>`
          <button type="button" data-sound="${id}">${glyph(path)}${title}</button>`).join('')}
        </div>
        ${slider('ambientVol','环境音量')}
        <div class="section-title"><h3>键盘</h3><button type="button" id="test-enter">试听回车</button></div>
        <div class="choice">${Object.entries(keys).map(([id,name])=>`
          <button type="button" data-key="${id}">${name}</button>`).join('')}</div>
        ${slider('keyVol','按键音量')}
        <div class="section-title"><h3>提醒</h3><button type="button" id="test-chime">试听</button></div>
        ${toggle('replyChime','回复结束提示音')}
        ${toggle('timerChime','计时结束提示音')}
        ${slider('bellVol','提示音量')}
        <small id="audio-note" role="status"></small>
      </div>
      <footer>
        <span id="label" aria-live="polite"></span><small id="status"></small>
        <button id="prev" type="button" aria-label="上一场景">${glyph('M14 6l-6 6 6 6')}</button>
        <button id="next" type="button" aria-label="下一场景">${glyph('M10 6l6 6-6 6')}</button>
      </footer>
    </section>`;
  restore();
  const ocean = createOceanPanel({ui,state,listen,thumbnails:oceanStills,onChange:reset=>{
    if (reset) current?.water?.reset();
    update();
  }});
  if (typeof studioCSS === 'string') {
    const style = document.createElement('style');
    style.textContent = studioCSS;
    ui.prepend(style);
  } else {
    const sheet = document.createElement('link');
    sheet.rel = 'stylesheet';
    sheet.href = './studio.css';
    ui.prepend(sheet);
  }
  for (const item of ui.querySelectorAll('.scene')) item.querySelector('img').src = stills[item.dataset.id];
  document.head.append(theme,vars);
  document.body.append(sky,host);

  let device, ctx, format, buffer, frame, timer, minute, oceanEngine;
  const tidalParams = {...tideOcean.PRESETS.northsea,windSpeed:10.5,timeSpeed:.72,foamThreshold:.58};
  let current = null, pending = 0, lastDraw = 0, deadline = 0, clock = 7.8;
  let mx = .5, my = .5, tx = .5, ty = .5;
  const cache = new Map();
  const uniform = new Float32Array(12);
  let zen = false, lastAccent, light;
  const feedback = createTideEffects({sky,host,signal,dropWater});
  const sound = createTideSound();
  const spot = document.createElement('div');
  spot.id = 'tide-spot'; spot.hidden = true; spot.setAttribute('aria-hidden','true');
  document.body.append(spot);
  const detailEnabled = () => state.details[state.scene] ?? (state.scene !== 'cyberrain');
  function settingKey(key) {
    if (state.scene==='opensea' && key==='particles') return 'oceanParticles';
    if (state.scene==='opensea' && key==='stars') return 'oceanStars';
    return key;
  }
  function dropWater(x,y,strength) {
    if (!current?.water || !document.hasFocus()) return;
    const tidal = state.scene==='tidal';
    const cfg = tidal ? tidalParams : ocean.params();
    if (!cfg.useRippleSim) return;
    // Both shaders use bottom-up UVs. Match the actual pitch, including parallax.
    const horizon = tidal ? .314-(my-.5)*.018 : .5-Math.tan(cfg.camPitch-(my-.5)*.022)*1.48/1.08;
    if (y<horizon) current.water.dropRipple(x,y,strength);
  }
  function syncMotion() {
    const quiet = calm() || zen;
    if (quiet || !state.spotlight) spot.hidden = true;
    html.toggleAttribute('data-tide-motion',!quiet && state.pulse);
    feedback.update({scene:state.scene,accent:lastAccent,light,eco:state.eco,calm:quiet,
      particles:state[settingKey('particles')],stars:state[settingKey('stars')],halo:state.halo,
      trail:state.trail,ripple:state.ripple,sparks:state.sparks,water:state.scene==='opensea'||state.scene==='tidal'});
    $('#motion-note').hidden = !quiet;
    $('#motion-note').textContent = zen ? '禅模式下暂时关闭交互动效' : '暂停或减少动态时，交互动效也会暂停';
  }
  function transport(mode) {
    host.dataset.render = mode;
    const waterScene = state.scene==='opensea' || (state.scene==='tidal' && state.tidalWater);
    const note = $('#water-note');
    note.hidden = !waterScene || mode==='loading' || !!current?.water;
    note.textContent = mode==='still' ? '当前仅支持静态背景。' : '当前设备使用基础海面，暂不支持物理拨水。';
    $('[data-setting=tidalRipple]').disabled = $('[data-ocean=useRippleSim]').disabled = !current?.water;
    const available = mode === 'webgpu';
    const forced = reduced.matches || html.dataset.reducedMotion === 'true';
    $('#status').textContent = mode === 'loading' ? '加载中' : forced ? '减少动态' : state.paused ? '已暂停' :
      !available ? '静帧' : state.eco ? '节能' : '流畅';
    const btn = $('#pause');
    btn.innerHTML = calm() ? play : pause;
    btn.disabled = forced;
    btn.title = forced ? '系统或应用已开启减少动态' : state.paused ? '播放动态' : '暂停动态';
    btn.setAttribute('aria-label',btn.title);
  }
  function palette() {
    const id = state.scene;
    const day = timeOfDay();
    light = ['inkwash','matcha','sunlit'].includes(id) || id==='circadian' && day >= 7.5 && day < 16.8;
    const sceneAccent = light ? ({inkwash:'#a74032',matcha:'#31644e',sunlit:'#8d541d',circadian:'#205e92'})[id] :
      id==='opensea' ? ocean.params().accent : SCENE_COLORS[id][0];
    lastAccent = state.tone==='auto' ? sceneAccent : tones[state.tone][Number(light)];
    const dense = ['chrome','prism','blackhole','biolum','ember'].includes(id);
    const sceneShade = Math.min(95,state.shade + (dense ? 19 : light ? 13 : 0));
    const veil = opaque.matches ? 85 : zen ? Math.max(32,sceneShade) : sceneShade;
    const reason = opaque.matches ? '减少透明度' : veil > sceneShade ? '禅模式' : '场景补偿后';
    const shadeText = state.shade+'%' + (veil===state.shade ? '' : ' · '+reason+' '+veil+'%');
    $('[data-option=shade] output').textContent = shadeText;
    $('[data-setting=shade]').setAttribute('aria-valuetext',shadeText);
    $('#clear-surface').disabled = Object.keys(clearSurface).every(k => state[k]===0);
    html.dataset.tide = light ? 'light' : 'dark';
    const custom = state.widthMode === 'custom';
    html.toggleAttribute('data-tide-wide',custom);
    vars.textContent = `html[data-tide] {
      --tide-accent:${lastAccent}; --tide-sidebar:${state.sidebar}%;
      --tide-blur:${state.blur ? 'blur('+state.blur+'px)' : 'none'};
      --tide-glass-filter:${state.blur ? 'var(--tide-blur) saturate(128%)' : 'none'};
      --tide-veil:${veil/100}; --tide-read:${state.comfort ? (light ? 54 : 62) : 25}%;
      ${custom ? '--tide-width:'+(state.width===1400?'100%':state.width+'px')+';' : ''}
    }`;
    sky.style.filter = state.mainBlur ? 'blur('+state.mainBlur+'px)' : '';
    for (const btn of ui.querySelectorAll('[data-tone]')) {
      btn.style.setProperty('--hue',tones[btn.dataset.tone]?.[Number(light)] || sceneAccent);
      btn.setAttribute('aria-pressed',String(btn.dataset.tone===state.tone));
    }
    syncMotion();
  }
  // Resolve the app's CSS units even when the window is narrower than the column.
  let column = 768, gutters = 32;
  const threadSize = new ResizeObserver(([entry]) => {
    if (!entry.contentRect.width) return;
    column = Math.round(entry.borderBoxSize[0].inlineSize);
    gutters = column - Math.round(entry.contentRect.width);
    paintControl($('[data-setting=width]'));
  });
  threadSize.observe($('#thread-size'));
  function paintControl(input) {
    const id = input.dataset.setting;
    if (input.type === 'checkbox') input.checked = id==='detail'?detailEnabled():state[settingKey(id)];
    else {
      const value = state[id];
      input.value = value;
      input.style.setProperty('--fill', 100*(input.valueAsNumber-input.min)/(input.max-input.min)+'%');
      const output = input.parentNode.querySelector('output');
      if (id==='width') {
        for (const button of ui.querySelectorAll('[data-width-mode]')) {
          button.setAttribute('aria-pressed',String(button.dataset.widthMode===state.widthMode));
        }
        input.parentNode.hidden = state.widthMode !== 'custom';
        output.textContent = value===1400 ? '满宽' : value+' px · 正文 '+(value-gutters)+' px';
        input.setAttribute('aria-valuetext',output.textContent);
        layoutThread();
      } else output.textContent = value+(['blur','mainBlur'].includes(id)?' px':'%');
    }
  }
  function settings() {
    for (const input of ui.querySelectorAll('[data-setting]')) paintControl(input);
    $('#fx-title').textContent = scenes[state.scene];
    $('[data-option=detail] span').textContent = sceneDetail[state.scene];
    const tidal = state.scene==='tidal', sea = state.scene==='opensea';
    $('[data-option=wave]').hidden = $('[data-option=tidalWater]').hidden = !tidal;
    $('[data-option=tidalRipple]').hidden = !tidal || !state.tidalWater;
    $('#ocean-presets').hidden = $('#ocean-controls').hidden = !sea;
    tidalParams.waveHeight = .26 + state.wave*.014;
    tidalParams.useRippleSim = state.tidalRipple;
    if (sea) ocean.sync();
    palette();
    syncSound();
  }
  // Playback is opt-in. Reloading restores the selected soundscape, never starts it.
  let playing = false, audioReady = false;
  function syncSound() {
    $('#listen').innerHTML = (playing ? pause : play) + (playing ? '暂停' : '播放');
    $('#listen').setAttribute('aria-pressed',String(playing));
    $('#mute').hidden = !(playing || state.keyboard!=='off' || state.replyChime || state.timerChime);
    for (const button of ui.querySelectorAll('[data-sound]')) {
      button.setAttribute('aria-pressed',String(button.dataset.sound===state.sound));
      button.classList.toggle('playing',playing && button.dataset.sound===state.sound);
    }
    for (const button of ui.querySelectorAll('[data-key]')) button.setAttribute('aria-pressed',String(button.dataset.key===state.keyboard));
    $('#test-enter').disabled = state.keyboard==='off' || !state.keyVol;
    for (const cb of ui.querySelectorAll('[data-setting=timerChime],[data-setting=replyChime]')) cb.checked = state[cb.dataset.setting];
  }
  async function unlock() {
    audioReady = await sound.resume();
    if (signal.aborted) return false;
    $('#audio-note').textContent = audioReady ? '' : '音频不可用，请重新点击播放';
    if (!audioReady) { playing=false; syncSound(); }
    return audioReady;
  }
  function playBed() {
    sound.setAmbience(playing ? state.sound : 'off',state.ambientVol/100);
  }
  async function listenTo(id) {
    state.sound = id;
    playing = true;
    save(); syncSound();
    if (await unlock()) playBed();
  }
  function muteAll() {
    playing = state.timerChime = state.replyChime = false;
    state.keyboard = 'off';
    playBed(); save(); syncSound();
  }
  function bell() { sound.chime(state.bellVol/100); }
  const editSelector = '[data-codex-composer="true"], [data-composer-input] [contenteditable]:not([contenteditable=false]), [data-composer-input] textarea, textarea[data-pending-input-initialized=true], form[data-chatgpt-composer] #entry';
  const exclude = 'dialog,[role=dialog],[role=alertdialog],[hidden],[inert],[aria-hidden=true],input[type=password]';
  const privateEdit = exclude+', [role=menu], [role=listbox], [aria-modal=true], input[type=email], [autocomplete=one-time-code], [autocomplete=current-password], [autocomplete=new-password]';
  const stopSelector = '[data-composer-trailing-controls] button.size-token-button-composer.bg-neutral-solid:not([disabled],[aria-disabled=true],[data-composer-voice-start])';
  const sendSelector = '[data-composer-trailing-controls] button.bg-composer-primary:not(:disabled,[aria-disabled=true],[aria-busy=true],[data-composer-voice-start])';
  const composerSelector = '[data-composer-surface-variant],[data-codex-composer-root],form[data-chatgpt-composer]';
  let working, aiGlow = 0;
  function checkGeneration() {
    const useGlow = state.pulse && !zen && !calm() && !document.hidden &&
      ['tidal','blackhole','biolum','prism'].includes(state.scene);
    if (!state.replyChime && !useGlow) { working=null; return; }
    const stop = document.querySelector(stopSelector);
    const surface = stop?.closest(composerSelector);
    if (surface && !stop.closest(exclude) && stop.getClientRects().length) {
      if (working?.surface!==surface || working.url!==location.href) {
        working = {surface,url:location.href,stopped:false};
      }
      working.ended = false;
    } else if (working) {
      // Allow one sample for an in-place button swap. Navigation and manual stops stay silent.
      if (!working.ended) { working.ended = true; return; }
      if (state.replyChime && !working.stopped && working.url===location.href &&
          working.surface.isConnected && working.surface.getClientRects().length &&
          working.surface.querySelector('[data-composer-trailing-controls]')) bell();
      working=null;
    }
  }
  const generationTimer = setInterval(checkGeneration,550);
  listen(document,'click',event => {
    if (working && event.target.closest?.(stopSelector+', [data-sidebar-cycle-item], [data-sidebar-destination], [data-app-action-sidebar-thread-row]')) working.stopped=true;
    if (!audioReady && event.isTrusted && (state.replyChime || state.timerChime ||
        state.keyboard!=='off' && event.target.closest?.(editSelector) && !event.target.closest(privateEdit))) unlock();
  },{capture:true});
  // An IME press can produce keydown → compositionupdate → input, or only
  // the last two events. Pair different phases, never two successive taps.
  const imePhase = new WeakMap();
  const edits = new Set(['insertText','insertCompositionText','deleteCompositionText','insertFromComposition',
    'deleteContentBackward','deleteContentForward','insertParagraph','insertLineBreak']);
  function canSend(editor) {
    if (editor.matches('[aria-expanded=true],:placeholder-shown') || editor.getAttribute('aria-activedescendant')) return false;
    const button = editor.closest(composerSelector)?.querySelector(sendSelector);
    return button && !button.closest(exclude) && button.getClientRects().length > 0;
  }
  function editorFeedback(event) {
    if (!event.isTrusted || document.hidden) return;
    const editor = event.target.closest?.(editSelector);
    if (!editor || event.target.closest(privateEdit)) return;
    const {type, timeStamp} = event;
    const previous = imePhase.get(editor);
    imePhase.delete(editor);
    if (type==='keyup' || type==='blur') return;
    // Sending with Enter can consume the key without an input event. Pair it
    // with any line break or IME commit through the same path as Process (229).
    if (type==='keydown' && (event.metaKey || event.ctrlKey || event.altKey ||
        (event.key!=='Enter' && !event.isComposing && event.keyCode!==229))) return;
    if (type==='input' && !edits.has(event.inputType)) return;
    const phase = {type,timeStamp};
    if (type!=='input') imePhase.set(editor,phase);
    if (previous && timeStamp-previous.timeStamp<120 &&
        (type==='input' || type==='compositionupdate' && previous.type==='keydown')) {
      previous.edited = true;
      return;
    }
    feedback.type(editor);
    if (state.keyboard==='off' && !state.replyChime) return;
    // Sample the button before the client swaps it, then let the native editor
    // consume Enter. A line break or IME edit keeps the ordinary key sound.
    const tap = (send=false) => sound.key(state.keyboard,state.keyVol/100,send);
    if (type==='keydown' && event.key==='Enter' && !event.shiftKey && !event.repeat &&
        !event.isComposing && event.keyCode!==229 && canSend(editor)) {
      const ready = audioReady || unlock();
      setTimeout(async () => {
        if (await ready && !signal.aborted) tap(event.defaultPrevented && !phase.edited);
      },0);
    } else if (audioReady) tap();
    else unlock().then(ok=>{ if (ok) tap(); });
  }
  // The temporary textarea used while the composer mounts stops propagation at window.
  for (const type of ['keydown','keyup','compositionupdate','input','blur']) {
    listen(window,type,editorFeedback,{capture:true,passive:true});
  }
  const focusClock = createTideFocus({
    ui,listen,unlock:()=>{ if (state.timerChime) unlock(); },
    onFinish:()=>{ if (state.timerChime) bell(); },
    onZen:enabled=>{
      zen=enabled;
      if (zen) mx=my=tx=ty=.5;
      if (lastAccent) palette();
    }
  });
  function cancel() {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    frame = lastDraw = deadline = 0;
  }
  function fallback() {
    cancel();
    current = null;
    delete host.dataset.water;
    canvas.hidden = true;
    transport('still');
  }
  function requestDraw() {
    if (!frame && current && !signal.aborted && !document.hidden) frame = requestAnimationFrame(draw);
  }
  // Reading, typing and scrolling are all foreground use, even with a still mouse.
  function wake() {
    clearTimeout(timer);
    deadline = 0;
    requestDraw();
  }
  function draw(now) {
    frame = 0;
    if (!current || signal.aborted || document.hidden) return;
    const still = calm();
    if (!still && now < deadline-1) return requestDraw();
    const dt = !still && lastDraw ? Math.min(now-lastDraw,180)/1000 : 0;
    if (!still) {
      clock += dt;
      // Match the former feel at 30 Hz instead of speeding up with the display.
      const follow = 1 - Math.pow(.925,dt*30);
      mx += (tx-mx)*follow; my += (ty-my)*follow;
      aiGlow += (Number(Boolean(working && state.pulse && !zen))-aiGlow)*(1-Math.pow(.92,dt*30));
    } else {
      aiGlow = 0;
    }
    lastDraw = still ? 0 : now;
    const day = state.scene==='circadian' ? timeOfDay() : 0;
    const effects = Number(detailEnabled());
    const tidal = state.scene==='tidal';
    const sea = state.scene==='opensea';
    const cfg = tidal ? tidalParams : ocean.params();
    try {
      const encoder = device.createCommandEncoder();
      if (current.water) {
        current.water.step(encoder,tidal ? cfg : {...cfg,width:canvas.width,height:canvas.height,
          mouseX:mx,mouseY:my,fxEnabled:!!effects},dt,tidal);
      }
      if (!sea || !current.water) {
        const wave = sea ? (cfg.waveHeight-.34)/1.24 : state.wave/100;
        uniform.set([canvas.width,canvas.height,mx,my,clock,effects,aiGlow,day,wave,cfg.daylight/100,cfg.lightning/100,0]);
        device.queue.writeBuffer(buffer,0,uniform);
      }
      const pass = encoder.beginRenderPass({colorAttachments:[{view:ctx.getCurrentTexture().createView(),
        loadOp:'clear',clearValue:{r:0,g:0,b:0,a:1},storeOp:'store'}]});
      pass.setPipeline(current.pipeline);
      pass.setBindGroup(0,current.group);
      pass.draw(3);
      pass.end();
      device.queue.submit([encoder.finish()]);
      if (canvas.hidden) canvas.hidden = false;
    } catch { fallback(); return; }
    if (still) return;
    const focused = document.hasFocus();
    let fps = state.eco ? 30 : 60;
    if (!focused) fps = state.eco ? 8 : 15;
    else if (state.eco && effects &&
        (tideMeteorActive(state.scene,clock) || tideMeteorActive(state.scene,clock+1/30))) fps = 60;
    deadline = nextTideFrame(deadline,now,1000/fps);
    // Give slow modes one display interval of headroom without polling every refresh.
    const wait = deadline-performance.now();
    if (wait <= 20) requestDraw();
    else timer = setTimeout(requestDraw,wait-16);
  }
  function refresh() {
    if (!current || document.hidden) return cancel();
    const heavy = state.scene === 'opensea';
    const cap = state.eco ? (heavy ? 780000 : 1920000) : (heavy ? 1650000 : 3600000);
    const ratio = Math.min(devicePixelRatio, Math.sqrt(cap / (innerWidth * innerHeight)), device.limits.maxTextureDimension2D/Math.max(innerWidth,innerHeight));
    const w = Math.max(1,Math.round(innerWidth*ratio)), h = Math.max(1,Math.round(innerHeight*ratio));
    if (canvas.width!==w || canvas.height!==h) { canvas.width=w; canvas.height=h; }
    wake();
  }
  async function compile(id) {
    if ((id==='opensea' || id==='tidal' && state.tidalWater) && device.createComputePipelineAsync) {
      try {
        oceanEngine ??= tideOcean.createEngine(device);
        const water = await oceanEngine;
        if (signal.aborted || !device) return;
        const surface = await water.surface(format,id==='tidal' ? {shader:tidalShader(true),buffer} : null);
        return {...surface,water};
      } catch {
        // Compute may be unavailable even when ordinary WebGPU rendering works.
        if (signal.aborted || !device) return;
      }
    }
    const module = device.createShaderModule({code:SHADER_MAP[id]});
    const pipeline = await device.createRenderPipelineAsync({layout:'auto',
      vertex:{module,entryPoint:'vs'},fragment:{module,entryPoint:'fs',targets:[{format}]}});
    if (signal.aborted) return;
    const group = device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer}}]});
    return {pipeline,group};
  }
  async function activate() {
    const id = state.scene;
    const key = id==='tidal' && !state.tidalWater ? 'tidal-basic' : id;
    const sequence = ++pending;
    cancel();
    canvas.hidden = true;
    current = null;
    delete host.dataset.water;
    if (!device) return transport(host.dataset.render || 'loading');
    transport('loading');
    try {
      if (!cache.has(key)) cache.set(key,compile(id));
      const result = await cache.get(key);
      if (signal.aborted || sequence!==pending) return;
      current = result;
      if (current.water) {
        current.water.reset();
        host.dataset.water='fft';
      }
      transport('webgpu');
      refresh();
    } catch {
      cache.delete(key);
      if (!signal.aborted && sequence===pending) fallback();
    }
  }
  async function start() {
    try {
      const adapter = await navigator.gpu?.requestAdapter({powerPreference:'low-power'});
      if (signal.aborted) return;
      if (!adapter) return fallback();
      const gpu = await adapter.requestDevice();
      if (signal.aborted) { gpu.destroy(); return; }
      device = gpu;
      device.lost.then(() => {
        if (signal.aborted) return;
        ++pending; cache.clear(); device = oceanEngine = null; fallback();
      });
      ctx = canvas.getContext('webgpu');
      format = navigator.gpu.getPreferredCanvasFormat();
      ctx.configure({device,format,alphaMode:'opaque'});
      buffer = device.createBuffer({size:48,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
      await activate();
    } catch { if (!signal.aborted) { device?.destroy(); device=null; fallback(); } }
  }

  const panel = $('#panel'), trigger = $('#open');
  // Measure the unshifted thread, not the column we resize. Docked panes may
  // have reduced it already. Overlapping floating panels share the same gap.
  const threadRoot = '[data-request-input-activity-root]';
  const threadColumn = '[data-thread-user-message-navigation-content][class~="max-w-(--thread-body-max-width)"]';
  const rightUI = '[data-summary-panel-variant],[data-app-shell-focus-area="right-panel"]';
  const layoutNodes = threadRoot+','+rightUI;
  const layoutChanges = layoutNodes+','+threadColumn;
  const layout = document.createElement('style');
  document.head.append(layout);
  let layoutFrame, observed = [];
  const layoutSize = new ResizeObserver(layoutThread);
  function layoutThread() {
    const smart = state.widthMode === 'smart';
    const root = smart && observed.find(el => el.matches(threadRoot) && el.clientWidth>gutters &&
      el.closest('[data-app-shell-main-pane]') && !el.closest('[data-app-shell-tab-panel-controller="right"],[data-app-shell-focus-area="right-panel"],[inert],[aria-hidden=true]') &&
      el.querySelector(threadColumn));
    let rule = '';
    let info = smart ? '随可用空间调整' : state.widthMode==='native' ? '原生正文上限 '+(column-gutters)+' px' : '';
    if (root) {
      const box = root.getBoundingClientRect();
      const pane = root.closest('[data-app-shell-main-pane]').getBoundingClientRect();
      let right = box.right;
      function reserve(left) {
        // Leave narrow windows in the app's overlay layout.
        if (left-box.left >= 480) right = Math.min(right,left);
      }
      if (!panel.hidden) reserve(host.getBoundingClientRect().right - panel.offsetWidth);
      for (const el of observed) {
        if (!el.matches(rightUI) || !el.clientWidth || el.closest('[inert],[aria-hidden=true]') ||
            getComputedStyle(el).visibility==='hidden') continue;
        const r = el.getBoundingClientRect();
        if (r.bottom>box.top && r.top<box.bottom) reserve(r.left);
      }
      const available = Math.floor(right-box.left);
      const target = Math.min(1040,Math.round(available*.77));
      const text = Math.min(available-gutters,Math.max(column-gutters,target));
      const space = available-text;
      // Keep a little more air by the navigation when a panel is open.
      const left = Math.min(box.left>80 ? 240 : Infinity, Math.round(space*(right<box.right ? .58 : .5)));
      const shift = Math.max(0,(box.width-text)/2-left);
      rule = `html[data-tide-smart] [data-app-shell-main-pane] {
        --tide-width:${text+gutters}px; --tide-shift:${shift}px;
        --tide-center:${box.left-pane.left+box.width/2-shift}px;
      }`;
      info = '当前正文 '+text+' px';
    }
    if (layout.textContent !== rule) layout.textContent = rule;
    html.toggleAttribute('data-tide-smart',!!root);
    if ($('#width-info').textContent !== info) $('#width-info').textContent = info;
  }
  function watchLayout() {
    layoutFrame = 0;
    const nodes = [...document.querySelectorAll(layoutNodes)];
    for (const el of observed) if (!nodes.includes(el)) layoutSize.unobserve(el);
    for (const el of nodes) if (!observed.includes(el)) layoutSize.observe(el);
    observed = nodes;
    layoutThread();
  }
  function scheduleLayout() {
    if (!layoutFrame) layoutFrame = requestAnimationFrame(watchLayout);
  }
  const layoutObserver = new MutationObserver(records => {
    if (layoutFrame) return;
    if (observed.some(el => !el.isConnected)) return scheduleLayout();
    for (const {target,type,addedNodes,attributeName} of records) {
      if (type==='attributes' && (attributeName==='data-summary-panel-variant' ||
          observed.some(el => target.contains(el)))) return scheduleLayout();
      for (const node of addedNodes) {
        if (node.nodeType===1 && (node.matches(layoutChanges) || node.querySelector(layoutChanges))) return scheduleLayout();
      }
    }
  });
  layoutObserver.observe(document.body,{childList:true,subtree:true,attributes:true,
    attributeFilter:['inert','aria-hidden','hidden','data-summary-panel-variant']});
  listen(window,'resize',scheduleLayout);
  // A sliding panel can finish moving without changing its dimensions.
  function panelMoved({target}) {
    if (target.matches?.(rightUI) || observed.some(el => el.matches(rightUI) && target.contains(el))) scheduleLayout();
  }
  listen(document,'transitionend',panelMoved);
  listen(document,'animationend',panelMoved);
  layoutSize.observe(panel);
  watchLayout();
  const shortcut = document.createElement('button');
  shortcut.type = 'button';
  shortcut.id = 'tide-workshop';
  shortcut.setAttribute('aria-haspopup','dialog');
  shortcut.setAttribute('aria-expanded','false');
  shortcut.setAttribute('aria-keyshortcuts','Alt+Shift+T');
  shortcut.title = '主题工坊  ⌥⇧T';
  shortcut.innerHTML = orbit+'主题工坊<span></span>';
  listen(shortcut,'click',event=>{
    event.stopPropagation();
    display(panel.hidden,shortcut);
  });

  // Only attach to the main navigation. The application keeps hidden copies
  // during collapse and may replace the whole sidebar when changing workspaces.
  const navigation = '[data-sidebar-navigation-root]';
  const side = 'aside.app-shell-left-panel,aside[data-app-shell-left-panel-appearance],aside[data-app-shell-floating-left-panel],[data-slate-sidebar-content]';
  const skip = '[data-app-navigation-rail],[data-plugin-contextual-navigation],[data-sidebar-collapsed=true],[inert],[hidden],[aria-hidden=true]';
  let mountFrame;
  const watchedRoots = new Set();
  const sidebarSize = new ResizeObserver(scheduleMount);
  function mountShortcut() {
    mountFrame=0;
    const roots = Array.from(document.querySelectorAll(navigation)).filter(root=>root.closest(side) && !root.closest(skip));
    for (const root of watchedRoots) if (!roots.includes(root)) {
      sidebarSize.unobserve(root);
      watchedRoots.delete(root);
    }
    // Native expansion may finish via a CSS transition with no DOM change.
    for (const root of roots) if (!watchedRoots.has(root)) {
      watchedRoots.add(root);
      sidebarSize.observe(root);
    }
    for (const root of roots) {
      if (root.clientWidth<140) continue;
      const list = Array.from(root.querySelectorAll('[data-sidebar-nav-list]')).find(node =>
        !node.closest(skip) && node.clientWidth>=140 && node.querySelector('[data-sidebar-destination]') &&
        !node.closest('[data-app-action-sidebar-section],[data-sidebar-project-container-id]')
      );
      const slot = list || root;
      if (shortcut.parentElement !== slot) slot.append(shortcut);
      return;
    }
    shortcut.remove();
  }
  function scheduleMount() {
    if (!mountFrame) mountFrame=requestAnimationFrame(mountShortcut);
  }
  const sidebarObserver = new MutationObserver(records=>{
    for (const {target,addedNodes} of records) {
      if (target.closest(side) || (shortcut.parentElement && !shortcut.isConnected)) return scheduleMount();
      if (shortcut.isConnected) continue;
      for (const node of addedNodes) {
        if (node.nodeType===1 && (node.matches(navigation) || node.querySelector(navigation))) return scheduleMount();
      }
    }
  });
  sidebarObserver.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden','inert','data-sidebar-collapsed','aria-hidden','data-plugin-contextual-navigation']});
  mountShortcut();
  let returnFocus = trigger;
  function select(id) {
    state.scene = id;
    host.dataset.scene = id;
    $('#open span').textContent = $('#label').textContent = scenes[id];
    shortcut.querySelector('span').textContent = scenes[id];
    sky.style.backgroundImage = 'url("'+stills[id]+'")';
    sky.style.backgroundPosition = id === 'tidal' ? '89% center' : 'center';
    for (const card of ui.querySelectorAll('.scene')) card.setAttribute('aria-pressed',String(card.dataset.id===id));
    settings();
    activate();
    if (id==='opensea') $('#gallery').scrollTop=0;
  }
  function reveal() {
    if ($('#gallery').hidden) return;
    if (state.scene==='opensea') $('#gallery').scrollTop=0;
    else $('.scene[aria-pressed=true]').scrollIntoView({block:'nearest'});
  }
  function display(value,from=trigger) {
    const focused = !!ui.activeElement;
    if (value && panel.hidden) returnFocus = from;
    panel.hidden = !value;
    layoutThread();
    trigger.setAttribute('aria-expanded',String(value));
    shortcut.setAttribute('aria-expanded',String(value));
    if (value) { clearSpot(); reveal(); $('[data-tab][aria-pressed=true]').focus({preventScroll:true}); }
    else if (focused) (returnFocus.getClientRects().length ? returnFocus : trigger).focus({preventScroll:true});
  }
  function openTab(id) {
    for (const tab of ui.querySelectorAll('[data-tab]')) {
      const active = tab.dataset.tab === id;
      tab.setAttribute('aria-pressed',String(active));
      $('#'+tab.dataset.tab).hidden = !active;
    }
    reveal();
  }
  function update() {
    if (!state.drift) mx = my = tx = ty = .5;
    settings(); save(); transport(host.dataset.render); refresh();
  }
  listen(ui,'click', async event => {
    const b = event.target.closest('button');
    if (!b || b.disabled) return;
    const {tab,id,tone,key,sound:kind} = b.dataset;
    if (tab) openTab(tab);
    else if (b.id==='open' || b.id==='close') display(panel.hidden);
    else if (b.id==='clock-badge') { openTab('focus'); display(true); }
    else if (b.dataset.widthMode) { state.widthMode=b.dataset.widthMode; update(); }
    else if (b.id==='clear-surface') { Object.assign(state,clearSurface); update(); }
    else if (b.id==='reset') {
      for (const k of [...Object.keys(clearSurface),'widthMode','width','tone','comfort']) state[k]=defaults[k];
      update();
    } else if (b.id==='pause') { state.paused = !state.paused; update(); }
    else if (id) { select(id); save(); }
    else if (tone) { state.tone=tone; save(); palette(); }
    else if (kind) await listenTo(kind);
    else if (key) {
      state.keyboard=key;
      syncSound(); save();
      if (key!=='off' && await unlock() && state.keyboard===key) sound.key(key,state.keyVol/100);
    } else if (b.id==='test-enter') {
      if (await unlock()) sound.key(state.keyboard,state.keyVol/100,true);
    } else if (b.id==='test-chime') { if (await unlock()) bell(); }
    else if (b.id==='mute') muteAll();
    else if (b.id==='listen') {
      if (playing) { playing=false; playBed(); syncSound(); }
      else await listenTo(state.sound);
    } else if (b.id==='next' || b.id==='prev') {
      const ids = Object.keys(scenes);
      select(ids[(ids.indexOf(state.scene)+(b.id==='next'?1:-1)+ids.length)%ids.length]);
      save(); reveal();
    }
  });
  listen(ui,'input',({target}) => {
    const id = target.dataset.setting;
    if (!id) return;
    const value = target.type==='checkbox' ? target.checked : target.valueAsNumber;
    if (id==='detail') state.details[state.scene]=value;
    else {
      if (id==='width') state.widthMode='custom';
      state[settingKey(id)]=value;
    }
    if (id==='tidalWater') { settings(); save(); activate(); return; }
    if (id==='timerChime' || id==='replyChime') {
      if (value) unlock();
      syncSound(); save();
    } else if (id.endsWith('Vol')) {
      if (id==='ambientVol') playBed();
      if (id==='keyVol') syncSound();
      paintControl(target); save();
    } else update();
  });
  listen(document,'pointerdown',e => {
    if (!panel.hidden && !e.composedPath().includes(host) && !shortcut.contains(e.target)) display(false);
  },{capture:true});
  listen(window,'keydown',e => {
    if (e.isComposing || e.repeat) return;
    if (!panel.hidden && ui.activeElement?.dataset.tab && !e.altKey && !e.metaKey && !e.ctrlKey &&
        ['ArrowLeft','ArrowRight','Home','End'].includes(e.key)) {
      const items = Object.keys(tabs);
      const n = items.indexOf(ui.activeElement.dataset.tab);
      const next = e.key==='Home' ? 0 : e.key==='End' ? items.length-1 :
        (items.length+n+(e.key==='ArrowLeft'?-1:1)) % items.length;
      e.preventDefault(); e.stopPropagation();
      openTab(items[next]);
      $('[data-tab='+items[next]+']').focus({preventScroll:true});
      return;
    }
    const mod = e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey;
    if (mod && e.code==='KeyZ') {
      e.preventDefault(); e.stopPropagation(); focusClock.toggleZen();
    } else if ((mod && e.code==='KeyT') || (!panel.hidden && e.key==='Escape')) {
      e.preventDefault(); e.stopPropagation(); display(panel.hidden);
    } else if (working && e.key==='Escape') working.stopped=true;
  },{capture:true});
  let spotFrame = 0, spotEvent;
  const homeSurface = '[data-composer-body][data-composer-layout]';
  const spotTargets = [
    '#tide-workshop','[data-sidebar-cycle-item]','[data-sidebar-destination]',
    '[data-app-action-sidebar-project-row]','[data-app-action-sidebar-thread-row]',
    homeSurface,`[data-composer-surface-variant]:not(:has(${homeSurface}))`,'[data-app-shell-titlebar] button'
  ].join(',');
  function clearSpot() {
    cancelAnimationFrame(spotFrame);
    spotFrame = 0;
    spotEvent = null;
    if (!spot.hidden) spot.hidden=true;
  }
  function drawSpot() {
    const e = spotEvent;
    spotFrame = 0;
    spotEvent = null;
    const target = e.target.closest?.(spotTargets);
    if (!target?.isConnected || zen || calm() || !state.spotlight || target.closest(exclude)) return clearSpot();
    const r=target.getBoundingClientRect();
    const radius=getComputedStyle(target).borderRadius;
    const style = spot.style;
    style.width=r.width+'px'; style.height=r.height+'px';
    style.transform='translate('+r.x+'px,'+r.y+'px)';
    style.borderRadius=radius;
    style.setProperty('--x',e.clientX-r.left+'px');
    style.setProperty('--y',e.clientY-r.top+'px');
    if (spot.hidden) spot.hidden=false;
  }
  listen(window,'pointermove',e => {
    if (zen || calm()) return;
    if (state.drift) { tx = e.clientX/innerWidth; ty = 1-e.clientY/innerHeight; }
    if (!state.spotlight || e.pointerType==='touch') return;
    spotEvent = e;
    if (!spotFrame) spotFrame = requestAnimationFrame(drawSpot);
  },{passive:true});
  listen(document,'scroll',clearSpot,{capture:true,passive:true});
  listen(document,'pointerleave',clearSpot);
  listen(window,'blur',clearSpot);
  listen(window,'focus',() => { if (!calm()) wake(); });
  listen(window,'resize',clearSpot);
  listen(window,'resize',refresh);
  listen(document,'visibilitychange',refresh);
  const setMotion = () => { transport(host.dataset.render); syncMotion(); refresh(); };
  listen(reduced,'change',setMotion);
  listen(opaque,'change',palette);
  const observer = new MutationObserver(setMotion);
  observer.observe(html,{attributes:true,attributeFilter:['data-reduced-motion']});
  minute = setInterval(() => {
    if (state.scene==='circadian' && !document.hidden) { palette(); if (calm()) refresh(); }
  },60000);
  function destroy({reload=false}={}) {
    life.abort();
    layoutObserver.disconnect(); layoutSize.disconnect(); cancelAnimationFrame(layoutFrame); layout.remove();
    html.removeAttribute('data-tide-smart');
    sidebarObserver.disconnect(); sidebarSize.disconnect(); threadSize.disconnect(); cancelAnimationFrame(mountFrame); shortcut.remove();
    focusClock.destroy(reload); clearInterval(generationTimer); clearSpot(); spot.remove();
    sound.destroy();
    html.removeAttribute('data-tide-wide');
    ++pending;
    observer.disconnect(); clearInterval(minute); cancel();
    cache.clear(); current=oceanEngine=null;
    ctx?.unconfigure(); buffer?.destroy(); device?.destroy();
    for (const el of [host,sky,theme,vars]) el.remove();
    html.removeAttribute('data-tide');
    html.removeAttribute('data-tide-motion');
    delete window.__tideAtelier;
  }
  window.__tideAtelier = { destroy, open() { display(true); return true; } };
  select(state.scene);
  start();
})();

// Use the same normalised strength for legacy preferences and the quick control.
function oceanWaveSettings(t) {
  return {windSpeed:4.2+t*18.8,waveHeight:.34+t*1.24,choppiness:.36+t*1.16,foamThreshold:.42+t*.4};
}

function createOceanPanel({ui,state,listen,onChange,thumbnails}) {
  const {PRESETS,PRESET_GROUPS,PALETTE_INDEX} = tideOcean;
  const gallery = ui.querySelector('#ocean-presets');
  const controls = ui.querySelector('#ocean-controls');
  const palettes = {
    northsea:'北海冷石板',deep:'深渊墨蓝',tropical:'晴空碧海',moonlight:'子夜蓝海',
    arctic:'玄武冷钢',amber_dusk:'琥珀暮色',aurora:'青绿极光',jade_mist:'青岚晨雾'
  };
  const switches = {
    useClouds:'云天倒影',useJacobianFoam:'碎浪白沫',useRippleSim:'鼠标拨水',shallowMode:'浅滩焦散'
  };
  const basic = {
    wave:['风浪强度',10,100,1,v=>v+'%'],
    daylight:['日照',0,100,1,v=>v+'%'],
    lightning:['海上闪电',0,100,1,v=>v===0?'关':(v<35?'远雷':v<70?'阵雷':'风暴')+' · '+v+'%']
  };
  const advanced = {
    windSpeed:['风速',3,25,.1,v=>v.toFixed(1)+' m/s'],
    waveHeight:['浪高倍率',.25,1.9,.01,v=>v.toFixed(2)+'×'],
    choppiness:['浪峰陡度',.1,1.7,.01,v=>v.toFixed(2)],
    windDir:['风向',-60,60,1,v=>v+'°'],
    timeSpeed:['海流速度',0,1.8,.01,v=>v===0?'暂停':v.toFixed(2)+'×'],
    cloudCover:['云层覆盖',0,100,1,v=>v+'%'],
    specStrength:['水光强度',.2,2,.01,v=>Math.round(v*100)+'%'],
    camHeight:['机位高度',2.5,12,.1,v=>v.toFixed(1)+' m'],
    camPitch:['镜头俯仰',-.38,-.08,.005,v=>(v*180/Math.PI).toFixed(1)+'°']
  };
  const ranges = {...basic,...advanced};
  const sliders = list => Object.entries(list).map(([key,[label,min,max,step]])=>`
    <label class="range"><span>${label}</span><output></output>
      <input type="range" data-ocean="${key}" aria-label="${label}" min="${min}" max="${max}" step="${step}">
    </label>`).join('');

  gallery.innerHTML = `
    <div class="section-title"><h3>远海海况</h3><small role="status"></small>
      <button type="button" data-ocean-edit>微调</button>
    </div>
    ${PRESET_GROUPS.map(({title,keys})=>`
      <div role="group" aria-label="${title}" class="ocean-set">
        <span>${title}</span>
        ${keys.map(key=>`
          <button type="button" data-ocean-preset="${key}" title="${PRESETS[key].tip}">
            <img alt="" draggable="false" loading="lazy" src="${thumbnails[key]}">
            <span>${PRESETS[key].label}</span>
          </button>`).join('')}
      </div>`).join('')}`;
  controls.innerHTML = `
    <div class="section-title"><h3 role="status"></h3>
      <button type="button" data-ocean-back>切换海况</button>
      <button type="button" data-ocean-reset>恢复预设</button>
    </div>
    ${sliders(basic)}
    <div class="pairs">${Object.entries(switches).map(([key,label])=>`
      <label class="row"><span>${label}</span><input type="checkbox" role="switch" data-ocean="${key}"></label>`).join('')}
    </div>
    <details><summary>进阶海况参数</summary>
      <label class="row">海水色调<select data-ocean="palette">
        ${Object.keys(PALETTE_INDEX).map(key=>`<option value="${key}">${palettes[key]}</option>`).join('')}
      </select></label>
      ${sliders(advanced)}
    </details>`;
  const cards = gallery.querySelectorAll('[data-ocean-preset]');
  const fields = controls.querySelectorAll('[data-ocean]');
  const reset = controls.querySelector('[data-ocean-reset]');
  let params;

  // Only persist the difference from the chosen preset, including after a reload.
  function sync() {
    if (typeof state.oceanPreset!=='string' || !Object.hasOwn(PRESETS,state.oceanPreset)) state.oceanPreset='northsea';
    const base = PRESETS[state.oceanPreset];
    const saved = state.oceanCfg || {};
    const overrides = {};
    for (const [key,[,min,max,step]] of Object.entries({...ranges,foamThreshold:['',.4,.82,.01]})) {
      if (key==='wave' || !Number.isFinite(saved[key])) continue;
      const value = Number((Math.round(Math.max(min,Math.min(max,saved[key]))/step)*step).toFixed(3));
      if (value!==base[key]) overrides[key]=value;
    }
    for (const key of Object.keys(switches)) {
      if (typeof saved[key]==='boolean' && saved[key]!==base[key]) overrides[key]=saved[key];
    }
    if (typeof saved.palette==='string' && Object.hasOwn(PALETTE_INDEX,saved.palette) && saved.palette!==base.palette) {
      overrides.palette=saved.palette;
    }
    state.oceanCfg=overrides;
    params={...base,...overrides};
    if (overrides.useJacobianFoam!==undefined) params.useSubsurfaceVeil=params.useJacobianFoam;
    const custom = Object.keys(overrides).length>0;
    const label = base.label+(custom?' · 自定义':'');
    gallery.querySelector('small').textContent=controls.querySelector('h3').textContent=label;
    reset.disabled=!custom;
    for (const card of cards) {
      const selected = card.dataset.oceanPreset===state.oceanPreset;
      card.setAttribute('aria-pressed',String(selected && !custom));
      card.toggleAttribute('data-base',selected && custom);
    }
    for (const input of fields) {
      const key = input.dataset.ocean;
      if (input.type==='checkbox') input.checked=params[key];
      else if (key==='palette') input.value=params.palette;
      else {
        if (key==='camHeight') {
          // Mirror the renderer's clearance above the highest wave.
          const peak = Math.max(1.35,3.15*Math.min(params.waveHeight,1.85));
          input.min=Math.ceil((peak+1.15)*10)/10;
        }
        input.value = key==='wave' ? Math.round(10+(params.windSpeed-4.2)*90/18.8) : params[key];
        const v = input.valueAsNumber;
        input.style.setProperty('--fill',100*(v-input.min)/(input.max-input.min)+'%');
        const text = ranges[key][4](v);
        input.previousElementSibling.textContent=text;
        input.setAttribute('aria-valuetext',text);
        if (key==='cloudCover') input.disabled=!params.useClouds;
      }
    }
  }

  function showTab(id,target) {
    ui.querySelector('[data-tab='+id+']').click();
    ui.querySelector('#'+id).scrollTop=0;
    target.focus();
  }
  listen(gallery.querySelector('[data-ocean-edit]'),'click',()=>showTab('fx',fields[0]));
  listen(controls.querySelector('[data-ocean-back]'),'click',()=>showTab('gallery',
    gallery.querySelector('[data-ocean-preset="'+state.oceanPreset+'"]')));
  function choose(key) {
    state.oceanPreset=key;
    state.oceanCfg={};
    onChange(true);
  }
  for (const card of cards) listen(card,'click',()=>choose(card.dataset.oceanPreset));
  listen(reset,'click',()=>choose(state.oceanPreset));
  listen(controls,'input',({target})=>{
    const key = target.dataset.ocean;
    if (!key) return;
    const cfg = state.oceanCfg;
    if (key==='wave') {
      Object.assign(cfg,oceanWaveSettings((target.valueAsNumber-10)/90));
    } else if (target.type==='checkbox') cfg[key]=target.checked;
    else cfg[key]=key==='palette' ? target.value : target.valueAsNumber;
    onChange();
  });
  sync();
  return {sync,params:()=>params};
}
