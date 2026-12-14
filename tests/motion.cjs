// Run with Playwright and Chromium available: node tests/motion.cjs
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

// Exercise the real preview and controls with a virtual clock. Count uniform
// uploads instead of depending on a GPU or the test machine's refresh rate.
function instrument() {
  window.focused = true;
  document.hasFocus = () => window.focused;
  Object.defineProperty(document,'hidden',{get:()=>window.isHidden || false});
  window.samples = [];
  window.clears = {atmosphere:0,gestures:0};
  const clear = CanvasRenderingContext2D.prototype.clearRect;
  CanvasRenderingContext2D.prototype.clearRect = function(...args) {
    const layer = this.canvas.dataset.tideFx;
    if (layer) clears[layer]++;
    return clear.apply(this,args);
  };
  const pass = {setPipeline(){},setBindGroup(){},draw(){},end(){}};
  const device = {
    limits:{maxTextureDimension2D:8192},lost:new Promise(()=>{}),destroy(){},
    createShaderModule(){},createBindGroup(){},createBuffer:()=>({destroy(){}}),
    createRenderPipelineAsync:async()=>({getBindGroupLayout(){}}),
    createCommandEncoder:()=>({beginRenderPass:()=>pass,finish(){}}),
    queue:{writeBuffer:(_,off,data)=>samples.push(data[4]),submit(){}}
  };
  window.GPUBufferUsage ??= {UNIFORM:64,COPY_DST:8};
  Object.defineProperty(navigator,'gpu',{value:{
    requestAdapter:async()=>({requestDevice:async()=>device}),
    getPreferredCanvasFormat:()=>'bgra8unorm'
  }});
  const context = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function(type,...args) {
    if (type==='webgpu') return {configure(){},unconfigure(){},getCurrentTexture:()=>({createView(){}})};
    return context.call(this,type,...args);
  };
}

async function test() {
  const browser = await chromium.launch({channel:'chromium',headless:true});
  try {
    const page = await browser.newPage({viewport:{width:800,height:600},reducedMotion:'no-preference'});
    const errors = [];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route(/^https?:/,r=>r.abort());
    await page.addInitScript(instrument);
    await page.clock.install({time:new Date('2026-01-01T00:00:00Z')});
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    await page.goto(pathToFileURL(resolve(__dirname,'../preview.html')).href);
    const click = selector => page.evaluate(s=>document.querySelector('#tide-atelier').shadowRoot.querySelector(s).click(),selector);
    const sample = async (ms,interact) => {
      await page.evaluate(()=>{ samples.length=0; window.clears={atmosphere:0,gestures:0}; });
      if (interact) {
        for (let i=0;i<5;i++) {
          await interact();
          await page.clock.runFor(ms/5);
        }
      } else await page.clock.runFor(ms);
      return page.evaluate(()=>samples);
    };
    const rate = async (fps,particles,interact) => {
      const frames = await sample(1000,interact);
      assert.ok(Math.abs(frames.length-fps)<=1,`expected ${fps} fps, got ${frames.length}`);
      // A one-second total can hide a stall followed by a burst. Allow one
      // virtual display tick of rounding between successive shader times.
      for (let i=1;i<frames.length;i++) {
        const gap = 1000*(frames[i]-frames[i-1]);
        assert.ok(gap>0 && Math.abs(gap-1000/fps)<=17,`unexpected ${gap} ms step at ${fps} fps`);
      }
      const count = await page.evaluate(()=>clears.atmosphere);
      assert.ok(Math.abs(count-particles)<=1,`expected ${particles} particle frames, got ${count}`);
    };
    await rate(60,30);
    await page.clock.fastForward(19000); // No pointer movement while reading.
    await rate(60,30);
    await page.locator('#entry').focus();
    await rate(60,30,()=>page.keyboard.press('a'));
    assert.equal(await page.locator('#entry').inputValue(),'aaaaa');
    await rate(60,30,()=>page.mouse.wheel(0,32));
    await page.evaluate(()=>{
      for (const selector of ['main','#entry']) {
        document.querySelector(selector).dispatchEvent(new PointerEvent('pointermove',{
          bubbles:true,isPrimary:true,pointerType:'mouse',clientX:360,clientY:460
        }));
      }
    });
    await sample(80);
    assert.ok(await page.evaluate(()=>!document.getElementById('tide-spot').hidden && clears.gestures>0));
    await page.evaluate(()=>document.dispatchEvent(new Event('scroll')));
    assert.ok(await page.evaluate(()=>document.getElementById('tide-spot').hidden));
    await page.evaluate(()=>{window.focused=false; dispatchEvent(new Event('blur'));});
    await page.clock.runFor(200);
    await rate(15,8);
    await page.evaluate(()=>{window.focused=true; dispatchEvent(new Event('focus'));});
    await rate(60,30);
    await click('[data-setting=eco]');
    await page.reload();
    await rate(60,15); // At 7.8s the first tidal meteor is crossing the sky.
    await page.clock.runFor(700); // It fades at 9.295s.
    await rate(30,15);
    await click('[data-setting=detail]');
    await page.reload();
    await rate(30,15);
    for (const [id,delay] of [['cosmic',450],['dune',3200]]) {
      await click('[data-id='+id+']');
      await page.reload();
      await page.clock.runFor(delay);
      await rate(60,15);
    }
    await page.evaluate(()=>{window.focused=false; dispatchEvent(new Event('blur'));});
    await page.clock.runFor(200);
    await rate(8,8);
    const hide = value=>page.evaluate(v=>{
      window.isHidden=v;
      document.dispatchEvent(new Event('visibilitychange'));
    },value);
    await hide(true);
    assert.deepEqual(await sample(1000),[]);
    assert.deepEqual(await page.evaluate(()=>clears),{atmosphere:0,gestures:0});
    await hide(false);
    await rate(8,8);
    await click('#pause');
    const still = await sample(1000);
    assert.equal(still.length,1);
    await click('#pause');
    assert.equal((await sample(250))[0],still[0]);
    await page.evaluate(()=>window.__tideAtelier.destroy());
    assert.deepEqual(await sample(1000),[]);
    assert.deepEqual(errors,[]);
    console.log('Motion cadence, energy saving, visibility, pause and teardown passed.');
  } finally { await browser.close(); }
}
test().catch(error=>{ console.error(error); process.exitCode=1; });
