// No microphone, samples, or keyboard listeners. The caller supplies only a sound and level.
function createTideSound() {
  let ctx, master, bed, noise, drops;
  let desired = 'off', level = 0, disposed = false;
  const taps = new Map();
  const volume = value => Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
  const white = () => Math.random() * 2 - 1;

  async function resume() {
    if (disposed) return false;
    try {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return false;
        ctx = new AC({latencyHint:'interactive'});
        master = ctx.createGain();
        // Keep simultaneous taps and a timer bell from adding into hard clipping.
        const limiter = ctx.createWaveShaper();
        limiter.curve = Float32Array.from({length:1025}, (_,i) => .82 * Math.tanh((i-512)/440));
        master.connect(limiter).connect(ctx.destination);
      }
      if (ctx.state !== 'running') await ctx.resume();
      if (disposed || ctx.state !== 'running') return false;
      syncBed();
      return true;
    } catch { return false; }
  }

  function stereoNoise(rain) {
    const rate = 32000;
    const result = ctx.createBuffer(2, Math.floor(rate * (rain ? 9.1 : 5.7)), rate);
    for (let channel=0; channel<2; channel++) {
      const data = result.getChannelData(channel);
      if (!rain) {
        for (let i=0; i<data.length; i++) data[i] = white();
        continue;
      }
      // Random short splashes against the more distant, continuous rainfall.
      for (let pos=0; pos<data.length-rate*.055; pos+=Math.floor(rate*(.008+Math.random()*.097))) {
        const freq = 1200 + Math.random()*3100;
        const amp = .05 + Math.random()**3 * .37;
        const life = .003 + Math.random()*.008;
        for (let i=0; i<rate*life*5; i++) {
          const t = i/rate;
          const ring = Math.sin(2*Math.PI*freq*t*(1+6*t));
          data[pos+i] += amp * Math.exp(-t/life) * (.6*white() + .4*ring);
        }
      }
    }
    return result;
  }

  function makeBed(kind) {
    const bus = ctx.createGain();
    bus.gain.value = 0;
    bus.connect(master);
    const sources = [];
    const now = ctx.currentTime;
    noise ??= stereoNoise(false);
    function modulate(param, hz, amount) {
      const osc = ctx.createOscillator();
      const depth = ctx.createGain();
      osc.frequency.value = hz;
      depth.gain.value = amount;
      osc.connect(depth).connect(param);
      osc.start(now);
      sources.push(osc);
    }
    function layer(type, hz, q, gain, buffer = noise) {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      src.playbackRate.value = .92 + Math.random()*.16;
      const filter = ctx.createBiquadFilter();
      filter.type = type;
      filter.Q.value = q;
      filter.frequency.value = hz;
      const mix = ctx.createGain();
      mix.gain.value = gain;
      if (kind === 'brown') {
        // A leaky integrator gives roughly -6 dB/octave. Remove subsonic energy after it.
        const pole = Math.exp(-2*Math.PI*32/ctx.sampleRate);
        src.connect(ctx.createIIRFilter([Math.sqrt(1-pole*pole)], [1,-pole])).connect(filter);
      } else src.connect(filter);
      filter.connect(mix).connect(bus);
      src.start(now, Math.random()*buffer.duration);
      sources.push(src);
      return {level:mix.gain, cutoff:filter.frequency};
    }
    if (kind === 'sea') {
      const surf = layer('lowpass', 365, -3, .36);
      modulate(surf.level,.102,.18);
      modulate(surf.cutoff,.071,115);
      const foam = layer('bandpass', 1550,.82,.11);
      modulate(foam.level,.103,.078);
      modulate(foam.level,.187,.025);
      modulate(foam.cutoff,.061,560);
    } else if (kind === 'rain') {
      layer('lowpass', 790,-3,.21);
      modulate(layer('bandpass', 3400,.91,.115).level,.058,.021);
      drops ??= stereoNoise(true);
      layer('bandpass', 2950,.75,.78,drops);
    } else if (kind === 'wind') {
      const air = layer('bandpass',420,1.65,.35);
      modulate(air.cutoff,.074,163);
      modulate(air.cutoff,.137,67);
      modulate(air.level,.055,.15);
      const leaves = layer('bandpass',2300,.9,.085);
      modulate(leaves.level,.074,.051);
      modulate(leaves.level,.24,.023);
      modulate(leaves.cutoff,.13,850);
    } else layer('highpass', 36,-3,.145);
    return {kind,bus,sources};
  }

  function syncBed() {
    if (ctx?.state !== 'running' || disposed) return;
    const now = ctx.currentTime;
    if (bed && bed.kind !== desired) {
      const old = bed;
      old.bus.gain.cancelAndHoldAtTime(now);
      old.bus.gain.linearRampToValueAtTime(0,now+.13);
      for (const source of old.sources) source.stop(now+.14);
      old.sources[0].onended = () => old.bus.disconnect();
      bed = null;
    }
    if (desired === 'off') return;
    const duration = bed ? .045 : .27;
    bed ??= makeBed(desired);
    const gain = bed.bus.gain;
    gain.cancelAndHoldAtTime(now);
    gain.linearRampToValueAtTime(level,now+duration);
  }
  function setAmbience(kind, value) {
    if (disposed) return;
    level = volume(value);
    desired = level && ['sea','rain','wind','brown'].includes(kind) ? kind : 'off';
    syncBed();
  }

  // Delay, cavity frequency, resonance, level, decay. Bake each action once so
  // rapid typing starts a single short source per tap rather than a filter bank.
  const actions = {
    thock: [[0,245,2.8,2.7,52],[1,720,2.3,1.8,36],[0,1850,1.4,.52,13],[42,1150,2,.52,21]],
    clicky: [[0,4450,2.3,1.5,14],[1,6100,2,.55,10],[5,370,1.7,2,33],[6,1500,2,1.1,20],[40,3650,2.1,.65,14]],
    typewriter: [[0,1320,2.6,1.6,23],[9,3200,3,1.8,24],[10,295,1.5,2.1,43],[15,2480,12,1.2,58],[59,1960,3,.9,30]]
  };
  // A larger key bottoms out lower, a blue switch snaps back, and the
  // typewriter bell rings over the moving carriage and its final stop.
  const returns = {
    thock: {
      hits: [[0,970,1.9,.76,19],[2,210,2,3.3,78],[4,475,3.8,1.55,51],[60,860,2,.65,25],[63,275,2.8,1.3,49]],
      tones: [[2,169,.30,125],[3,341,.14,78]]
    },
    clicky: {
      hits: [[0,4100,2.3,1.6,15],[2,6100,2,.6,12],[8,310,1.8,2.9,48],[9,1100,2,1.25,29],
             [71,3350,2,1.12,18],[74,5400,2,.65,18],[76,650,2.6,1.4,48]]
    },
    typewriter: {
      hits: [[0,2250,3,.91,20],[5,390,2,1.8,50],[42,1150,1,.37,133],
             [55,2500,3,.39,24],[86,2270,3,.43,24],[111,2100,3,.43,24],[132,1930,3,.48,24],
             [150,1820,3,.53,24],[166,1510,2,.99,28],[170,275,1.8,2.8,75],[198,860,3,.81,42]],
      tones: [[1,1480,.21,430],[1,1484,.075,355],[1,3980,.064,170],[2,5710,.026,96]]
    }
  };
  function makeTap(parts, tones = []) {
    const rate = ctx.sampleRate;
    const duration = Math.max(100,...parts.map(p=>p[0]+p[4]),...tones.map(t=>t[0]+t[3]));
    const tap = ctx.createBuffer(1,Math.ceil(rate*duration/1000),rate);
    const data = tap.getChannelData(0);
    for (const [delay,hz,q,amp,ms] of parts) {
      const w = 2*Math.PI*hz/rate, alpha = Math.sin(w)/(2*q);
      const a = 2*Math.cos(w)/(1+alpha), b = (1-alpha)/(1+alpha), c = alpha/(1+alpha);
      const start = Math.round(rate*delay/1000), length = rate*ms/1000;
      let x1=0,x2=0,y1=0,y2=0;
      for (let i=0; i<length; i++) {
        const x = white();
        const y = c*(x-x2) + a*y1 - b*y2;
        data[start+i] += amp*y*Math.exp(-6*i/length);
        x2=x1; x1=x; y2=y1; y1=y;
      }
    }
    for (const [delay,hz,amp,ms] of tones) {
      const start = Math.round(rate*delay/1000), length = rate*ms/1000;
      for (let i=0; i<length; i++) {
        const t = i/rate;
        const envelope = Math.min(1,t*800)*Math.exp(-6*i/length);
        data[start+i] += amp*envelope*Math.sin(2*Math.PI*hz*t);
      }
    }
    let peak = 0;
    for (const x of data) peak = Math.max(peak,Math.abs(x));
    for (let i=0; i<data.length; i++) data[i] *= .46/Math.max(peak,.001);
    return tap;
  }
  function key(kind, value, send = false) {
    const vol = volume(value);
    if (disposed || !vol || ctx?.state !== 'running' || !Object.hasOwn(actions,kind)) return;
    const id = send ? kind+':send' : kind;
    if (!taps.has(id)) {
      const patch = returns[kind];
      taps.set(id,send ? makeTap(patch.hits,patch.tones) : makeTap(actions[kind]));
    }
    const src = ctx.createBufferSource();
    src.buffer = taps.get(id);
    src.playbackRate.value = 1+white()*(send ? .012 : .065);
    const gain = ctx.createGain();
    gain.gain.value = vol*(.94+white()*.06);
    src.connect(gain).connect(master);
    src.start();
  }
  function chime(value) {
    const vol = volume(value);
    if (disposed || !vol || ctx?.state !== 'running') return;
    const now = ctx.currentTime;
    for (const [offset,hz,amp] of [[0,659.25,.12],[.13,987.77,.089],[.13,1981,.014]]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t = now+offset;
      osc.frequency.value = hz;
      gain.gain.setValueAtTime(0,t);
      gain.gain.linearRampToValueAtTime(amp*vol,t+.021);
      gain.gain.exponentialRampToValueAtTime(.00001*vol,t+1.06);
      osc.connect(gain).connect(master);
      osc.start(t);
      osc.stop(t+1.07);
    }
  }

  async function destroy() {
    if (disposed) return;
    disposed = true;
    if (!ctx) return;
    if (ctx.state === 'running' && master) {
      master.gain.setValueAtTime(1,ctx.currentTime);
      master.gain.linearRampToValueAtTime(0,ctx.currentTime+.02);
      await new Promise(resolve => setTimeout(resolve,40));
    }
    master?.disconnect();
    if (ctx.state !== 'closed') await ctx.close().catch(() => {});
    taps.clear();
    bed = master = noise = drops = ctx = null;
  }
  return {resume,setAmbience,key,chime,destroy};
}
