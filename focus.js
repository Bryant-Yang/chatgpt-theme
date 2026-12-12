// sessionStorage gives each desktop window its own clock. Use elapsed wall time
// rather than counting callbacks, since Chromium throttles background timers.
function createTideFocus({ui, listen, onFinish, onZen, unlock}) {
  const $ = selector => ui.querySelector(selector);
  const key = 'tide-focus-v1';
  const html = document.documentElement;
  const choices = [5, 25, 50];
  let minutes = 25, end = 0, left = minutes*60000, zen = false, tick;
  try {
    const data = JSON.parse(sessionStorage.getItem(key));
    if (choices.includes(data?.minutes)) {
      minutes = data.minutes;
      left = Number.isFinite(data.left) ? Math.max(0, Math.min(data.left, minutes*60000)) : minutes*60000;
      end = Number.isFinite(data.end) && data.end <= Date.now()+minutes*60000 ? Math.max(0,data.end) : 0;
      zen = data.zen === true;
    }
  } catch {}
  const save = () => {
    try { sessionStorage.setItem(key,JSON.stringify({minutes,end,left,zen})); } catch {}
  };
  function paint() {
    clearTimeout(tick);
    const duration = minutes*60000;
    if (end) {
      left = Math.min(duration,Math.max(0,end-Date.now()));
      if (!left) { end = 0; save(); onFinish(); }
      else tick = setTimeout(paint, left % 1000 + 12);
    }
    const seconds = Math.ceil(left / 1000);
    const time = [Math.floor(seconds/60),seconds%60].map(v=>String(v).padStart(2,'0')).join(':');
    const running = !!end;
    const started = running || left < duration;
    const title = !left ? '计时结束' : running ? (minutes === 5 ? '休息中' : '专注中') : started ? '已暂停' : '准备开始';
    $('#time').textContent = time;
    $('#phase').textContent = title;
    $('#go').textContent = running ? '暂停' : !left ? '再来一次' : started ? '继续' : minutes === 5 ? '开始休息' : '开始专注';
    const ring = $('#arc');
    ring.style.strokeDashoffset = String(100-100*left/duration);
    const badge = $('#clock-badge');
    badge.hidden = !started;
    badge.textContent = left ? (running ? '' : 'Ⅱ ') + time : '已完成';
    badge.setAttribute('aria-label',title+' '+time+'，查看计时器');
    $('#progress').hidden = !started || !left;
    $('#progress i').style.transform = 'scaleX('+(1-left/duration)+')';
    $('#reset-time').disabled = !started;
    for (const item of ui.querySelectorAll('[data-minutes]')) {
      item.setAttribute('aria-pressed',String(+item.dataset.minutes === minutes));
      item.disabled = running;
    }
  }
  function reset(value) {
    minutes = value;
    end = 0;
    left = minutes*60000;
    save(); paint();
  }
  function applyZen() {
    $('#zen').checked = zen;
    html.toggleAttribute('data-tide-zen',zen);
    $('#exit-zen').hidden = !zen;
    onZen(zen);
  }
  function toggleZen() { zen = !zen; save(); applyZen(); }
  listen($('#zen'),'change',toggleZen);
  listen($('#exit-zen'),'click',toggleZen);
  listen($('#go'),'click',()=>{
    if (end) { left=Math.max(0,Math.min(minutes*60000-1,end-Date.now())); end=0; }
    else { unlock(); end=Date.now()+(left || minutes*60000); }
    save(); paint();
  });
  listen($('#reset-time'),'click',()=>reset(minutes));
  for (const button of ui.querySelectorAll('[data-minutes]')) {
    listen(button,'click',()=>reset(+button.dataset.minutes));
  }
  listen(document,'visibilitychange',paint);
  listen(window,'pageshow',paint);
  applyZen();
  paint();
  return {
    toggleZen,
    destroy(reload) {
      clearTimeout(tick);
      html.removeAttribute('data-tide-zen');
      if (!reload) { try { sessionStorage.removeItem(key); } catch {} }
    }
  };
}
