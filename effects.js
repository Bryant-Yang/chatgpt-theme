// Advance from the target, not the actual paint time. After a missed interval
// start a fresh cadence instead of trying to make up frames in a burst.
function nextTideFrame(previousDeadline, now, interval) {
  const next = previousDeadline + interval;
  return previousDeadline && next > now + 1 ? next : now + interval;
}

// Keep atmospheric motion behind the app. The foreground only draws during short gestures.
function createTideEffects({ sky, host, signal, dropWater }) {
  const life = new AbortController();
  const events = { signal: life.signal, passive: true, capture: true };
  const circle = Math.PI * 2;
  const composer = '[data-composer-surface-variant],[data-codex-composer-root],[data-chatgpt-composer],[data-composer-input],[data-codex-composer],textarea[data-pending-input-initialized=true]';
  const workspace = '[data-app-shell-frame],[data-app-shell-main-pane],[data-sidebar-navigation-root],[data-app-navigation-rail],' + composer;
  const privateUI = 'dialog,[role=dialog],[role=alertdialog],[role=menu],[role=listbox],[aria-modal=true],input[type=password],input[type=email],[autocomplete=current-password],[autocomplete=new-password],[autocomplete=one-time-code],iframe,video';
  let config = {}, w, h, timer, raf, prev = 0, speed = 0;
  let ambientDue = 0, gestureDue = 0, gestureInterval = 0;
  let pointer = null, dirty = false;
  const trail = [], ripples = [], sparks = [];
  const dust = Array.from({length: 100}, () => ({
    x: Math.random(), y: Math.random(), phase: Math.random()*circle, z: .36+Math.random()*.64
  }));

  function layer(parent, name) {
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden','true');
    canvas.dataset.tideFx = name;
    canvas.style.cssText = 'pointer-events:none;inset:0;width:100%;height:100%;display:block;position:' +
      (parent === sky ? 'absolute' : 'fixed;z-index:42');
    parent.append(canvas);
    return canvas.getContext('2d');
  }
  const back = layer(sky, 'atmosphere');
  const front = layer(document.body, 'gestures');
  const awake = () => !life.signal.aborted && !config.calm && !document.hidden;
  const interactive = o => o.halo || o.stars || o.trail || o.ripple || o.sparks;
  function eligible(el) {
    if (!el?.closest || el === host || el.getRootNode().host === host ||
        !el.closest(workspace) || el.closest(privateUI)) return false;
    return !el.closest('form,input,textarea') || !!el.closest(composer);
  }
  function resize() {
    w = Math.max(innerWidth, 1);
    h = Math.max(innerHeight, 1);
    const scale = Math.min(devicePixelRatio, config.eco ? 1.25 : 1.75, Math.sqrt(2800000/(w*h)));
    for (const ctx of [front,back]) {
      const active = !config.calm && (ctx===front ? interactive(config) : config.particles);
      ctx.canvas.style.visibility = active ? 'visible' : 'hidden';
      const ratio = ctx === back ? Math.min(1,scale) : scale;
      ctx.canvas.width = active ? Math.ceil(w*ratio) : 1;
      ctx.canvas.height = active ? Math.ceil(h*ratio) : 1;
      ctx.setTransform(ratio,0,0,ratio,0,0);
      ctx.lineCap = 'round';
    }
    reset();
  }
  function dot(ctx,x,y,r,color,alpha) {
    ctx.beginPath();
    ctx.fillStyle = color;
    ctx.globalAlpha = alpha;
    ctx.arc(x,y,r,0,circle);
    ctx.fill();
  }
  function line(ctx,x,y,x2,y2,color,alpha,width) {
    ctx.beginPath();
    ctx.strokeStyle = color;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = width;
    ctx.moveTo(x,y);
    ctx.lineTo(x2,y2);
    ctx.stroke();
  }
  const wrap = n => n-Math.floor(n);
  function atmosphere(t) {
    const { scene, light, eco, accent } = config;
    const rain = scene==='cyberrain'||scene==='changan';
    const sea = scene==='tidal'||scene==='opensea';
    const leaf = scene==='inkwash'||scene==='sakura'||scene==='matcha';
    const snow = scene==='snowfall';
    const aurora = scene==='aurora'||scene==='bamboo';
    const ember = scene==='ember'||scene==='dune';
    const count = Math.min(eco ? 60 : dust.length, Math.max(18, Math.floor(w*h/(rain ? 13000 : 21000))));
    back.clearRect(0,0,w,h);
    for (let i=0; i<count; i++) {
      const p=dust[i], z=p.z, a=p.phase+t*z, sway=Math.sin(a);
      const x = wrap(p.x+t*z*(leaf ? 20 : 6)/w)*w + sway*(leaf ? 17 : 6);
      const pulse = .5+.5*Math.cos(a*1.6);
      if (rain) {
        const y = wrap(p.y + t*z*320/(h+30))*(h+30)-20;
        const rx = wrap((x-y*.14)/w)*w;
        line(back,rx,y,rx-3*z,y+20*z,i%2 ? accent : '#dcf5ff',.24*z,.85);
      } else if (leaf || snow) {
        const y = wrap(p.y + t*z*(snow ? 35 : 21)/(h+16))*(h+16)-8;
        if (snow) {
          dot(back,x,y,z*3.5,'#deefff',.13*z);
          dot(back,x,y,z*1.65,'#f9fdff',.8*z);
        } else {
          back.beginPath();
          back.ellipse(x,y,z*4.8,z*(.5+1.2*Math.abs(sway)),a*.7,0,circle);
          back.globalAlpha = z*(light ? .42 : .68);
          back.fillStyle = scene==='sakura' ? '#ffcce4' : i%3 ? '#465f53' : accent;
          back.fill();
        }
      } else if (sea && (scene==='opensea'||i%2===0)) {
        // Keep the reflections below the horizon at different depths.
        const depth = p.y*p.y;
        const y = h*((scene==='tidal' ? .69 : .57)+depth*.29)+2*sway;
        const tone = scene==='tidal' && x>w*.69 ? '#ffdcaa' : accent;
        line(back,x,y,x+2+depth*6,y+sway*.5,tone,(.17+.59*depth)*pulse**3,1+z*.5);
      } else {
        const rise = ember ? 38 : aurora ? 17 : 6;
        const y = wrap(p.y-t*z*rise/h)*h+5*Math.cos(a*.66);
        const color = ember ? '#ffbf65' : aurora ? (i%2 ? '#b8fda3' : '#92fdef') : accent;
        const alpha = (.12+.58*pulse)*z;
        if (ember) line(back,x,y,x+sway*1.8,y+z*5,color,alpha,1.2);
        else {
          dot(back,x,y,z*(aurora ? 5 : 3),color,alpha*.19);
          dot(back,x,y,z*(aurora ? 1.9 : 1.3),color,alpha);
        }
      }
    }
  }

  // A stable, jittered grid reveals only a few nearby stars as the pointer travels.
  function constellation(x,y,fade) {
    const {accent}=config;
    const col = Math.floor(x/82), row = Math.floor(y/82);
    const nodes = [];
    for (let j=row-2; j<=row+2; j++) {
      for (let i=col-2; i<=col+2; i++) {
        const seed=dust[Math.abs(i*17+j*41)%dust.length];
        const a=(i+.16+seed.x*.68)*82, b=(j+.16+seed.y*.68)*82;
        const strength = 1-Math.hypot(a-x,b-y)/142;
        if (strength>0) nodes.push({x:a,y:b,strength});
      }
    }
    nodes.sort((a,b)=>b.strength-a.strength);
    for (let i=0; i<Math.min(6,nodes.length); i++) {
      const n=nodes[i], k=n.strength*fade;
      const prev=nodes[i-1];
      if (i<3) line(front,x,y,n.x,n.y,accent,k*.52,.9);
      if (prev && Math.hypot(n.x-prev.x,n.y-prev.y)<110) {
        line(front,prev.x,prev.y,n.x,n.y,accent,k*.46,.85);
      }
      dot(front,n.x,n.y,4.2,accent,k*.23);
      dot(front,n.x,n.y,1.55,accent,k);
    }
  }

  function gestures(now) {
    const accent = config.accent;
    front.clearRect(0,0,w,h);
    if (pointer) {
      const {x,y,time}=pointer;
      const fade = Math.min(1,1-(now-time-300)/750);
      if (fade<=0) pointer=null;
      else {
        if (config.halo) {
          const glow = front.createRadialGradient(x,y,0,x,y,134);
          glow.addColorStop(0,accent);
          glow.addColorStop(1,'transparent');
          front.globalAlpha = (config.light ? .063 : .085)*fade;
          front.fillStyle = glow;
          front.fillRect(x-134,y-134,268,268);
        }
        if (config.stars) constellation(x,y,fade);
      }
    }
    while (trail.length && now-trail[0].time>210) trail.shift();
    for (let i=1; i<trail.length; i++) {
      const a=trail[i-1], b=trail[i], t=1-(now-a.time)/210;
      if (Math.hypot(a.x-b.x,a.y-b.y)<95) line(front,a.x,a.y,b.x,b.y,accent,.55*t*t,1.9*t);
    }
    for (let i=ripples.length-1; i>=0; i--) {
      const {x,y,time}=ripples[i], t=Math.max(0,(now-time)/510);
      if (t>=1) { ripples.splice(i,1); continue; }
      const r=4+42*(1-(1-t)**3);
      front.strokeStyle=accent;
      front.lineWidth=1.2;
      for (const k of [1,.7]) {
        front.beginPath();
        front.globalAlpha = (.62-.24*t)*k*(1-t)**2;
        front.arc(x,y,r*k,0,circle);
        front.stroke();
      }
    }
    for (let i=sparks.length-1; i>=0; i--) {
      const s=sparks[i], t=Math.max(0,(now-s.time)/s.life);
      if (t>=1) { sparks.splice(i,1); continue; }
      const x=s.x+s.dx*t, y=s.y-s.dy*t+15*t*t;
      dot(front,x,y,3.8*(1-t),accent,.24*(1-t));
      dot(front,x,y,1.5*(1-t),accent,.9*(1-t));
    }
    dirty = !!(pointer || ripples.length || sparks.length || trail.length);
  }

  function schedule() {
    if (raf || !awake()) return;
    clearTimeout(timer);
    raf = requestAnimationFrame(draw);
  }
  function draw(now) {
    raf = 0;
    if (!awake()) return;
    const focused = document.hasFocus();
    const quick = trail.length || sparks.length || ripples.length || pointer && now-pointer.time<100;
    const ambientInterval = 1000/(focused ? (config.eco ? 15 : 30) : 8);
    const interval = quick && focused ? 1000/(config.eco ? 30 : 60) : ambientInterval;
    if (config.particles && now >= ambientDue-1) {
      speed += prev ? Math.min(now-prev,180)/1000 : 0;
      prev=now;
      ambientDue = nextTideFrame(ambientDue,now,ambientInterval);
      atmosphere(speed);
    }
    // A new gesture should not wait for a slowly fading halo's next tick.
    if (interval < gestureInterval) gestureDue = 0;
    gestureInterval = interval;
    if (dirty && now >= gestureDue-1) {
      gestures(now);
      gestureDue = dirty ? nextTideFrame(gestureDue,now,interval) : 0;
    }
    const next = Math.min(config.particles ? ambientDue : Infinity,dirty ? gestureDue : Infinity);
    if (!Number.isFinite(next)) return;
    const wait = next - performance.now();
    if (wait <= 17) schedule();
    else timer=setTimeout(schedule,wait-6);
  }
  function clearGestures() {
    dirty=false;
    gestureDue=0;
    pointer=null;
    trail.length=ripples.length=sparks.length=0;
    front.clearRect(0,0,w,h);
  }
  function reset() {
    clearTimeout(timer);
    cancelAnimationFrame(raf);
    raf=prev=ambientDue=0;
    clearGestures();
    back.clearRect(0,0,w,h);
    if (config.particles && awake()) schedule();
  }
  function move(e) {
    const pointerFx = config.halo || config.stars || config.trail;
    if (!awake() || !(pointerFx || config.water) || !e.isPrimary) return;
    if (!eligible(e.target) || e.pointerType==='touch') {
      if (dirty) clearGestures();
      return;
    }
    if (config.water) dropWater(e.clientX/w,1-e.clientY/h,.14);
    if (!pointerFx) return;
    const point={x:e.clientX,y:e.clientY,time:performance.now()};
    if (config.halo||config.stars) pointer=point;
    if (config.trail) {
      trail.push(point);
      if (trail.length>18) trail.shift();
    }
    dirty=true;
    schedule();
  }
  function touch(e) {
    if (!awake() || !(config.ripple || config.water) || e.button!==0 || !e.isPrimary) return;
    if (!eligible(e.target)) {
      if (dirty) clearGestures();
      return;
    }
    if (config.water) dropWater(e.clientX/w,1-e.clientY/h,.52);
    if (!config.ripple) return;
    if (ripples.length>=4) ripples.shift();
    ripples.push({x:e.clientX,y:e.clientY,time:performance.now()});
    dirty=true;
    schedule();
  }
  function type(element) {
    if (!awake() || !config.sparks || !eligible(element)) return;
    const box = element.closest(composer), time = performance.now();
    if (!box) return;
    // Emit from the upper rim, without inspecting content or caret position.
    const rect=(box.closest('[data-composer-surface-variant]') || box).getBoundingClientRect();
    if (!rect.width || !rect.height || rect.bottom<0 || rect.top>=h) return;
    // Bound the work on bursts without dropping the newest keystroke.
    if (sparks.length>=64) sparks.splice(0,4);
    const x=rect.left+Math.min(rect.width*.5,34+Math.random()*38);
    for (let i=0; i<4; i++) {
      sparks.push({x,y:rect.top+3,time,life:280+Math.random()*160,
        dx:Math.random()*41-20,dy:26+Math.random()*25});
    }
    dirty=true;
    schedule();
  }
  function update(next) {
    if (life.signal.aborted) return;
    const sizeChanged = !w || config.eco!==next.eco || config.calm!==next.calm ||
      config.particles!==next.particles || interactive(config)!==interactive(next);
    if (!sizeChanged && Object.keys(config).length===Object.keys(next).length &&
        Object.keys(config).every(k=>config[k]===next[k])) return;
    config={...next};
    if (sizeChanged) resize();
    else reset();
  }
  function destroy() {
    if (life.signal.aborted) return;
    life.abort();
    reset();
    back.canvas.remove();
    front.canvas.remove();
  }
  window.addEventListener('pointermove',move,events);
  window.addEventListener('pointerdown',touch,events);
  window.addEventListener('resize',resize,events);
  window.addEventListener('focus',()=>{
    ambientDue=gestureDue=0;
    if (config.particles || dirty) schedule();
  },{signal:life.signal});
  document.addEventListener('visibilitychange',reset,events);
  signal.addEventListener('abort',destroy,{once:true,signal:life.signal});
  if (signal.aborted) destroy();
  return {update,type,destroy};
}
