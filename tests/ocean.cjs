// Integration test. Requires Chromium with a working WebGPU adapter.
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

function instrument() {
  const key = 'tide-atelier-v1';
  if (!localStorage.getItem(key)) localStorage.setItem(key,JSON.stringify({
    scene:'tidal',drift:false,particles:false,stars:false,halo:false,trail:false,ripple:false,sparks:false
  }));
  if (!window.GPUAdapter) throw new Error('This test needs WebGPU.');
  window.stats = {dispatches:0,fft:0,ripples:0,drops:[],resets:0};
  const request = GPUAdapter.prototype.requestDevice;
  GPUAdapter.prototype.requestDevice = async function(...args) {
    const device = await request.apply(this,args);
    device.addEventListener('uncapturederror',event=>console.error(event.error.message));
    return device;
  };
  const dispatch = GPUComputePassEncoder.prototype.dispatchWorkgroups;
  GPUComputePassEncoder.prototype.dispatchWorkgroups = function(...args) {
    stats.dispatches++;
    // Two 128-wide FFT passes per frame and a 256² ripple grid in 16² tiles.
    if (args[0]===128 && args[1]===12) stats.fft++;
    if (args[0]===16 && args[1]===16) stats.ripples++;
    return dispatch.apply(this,args);
  };
  const write = GPUQueue.prototype.writeBuffer;
  GPUQueue.prototype.writeBuffer = function(buffer,offset,data,...args) {
    if (data instanceof Float32Array && data.length===4) {
      if (!data[3]) stats.resets++;
      else if (data[2]>0) stats.drops.push(Array.from(data));
    }
    return write.call(this,buffer,offset,data,...args);
  };
}

async function test() {
  const browser = await chromium.launch({channel:'chromium',headless:true});
  try {
    const page = await browser.newPage({viewport:{width:1200,height:800},reducedMotion:'no-preference'});
    const errors = [];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{ if (m.type()==='error') errors.push(m.text()); });
    await page.route(/^https?:/,r=>r.abort());
    await page.addInitScript(instrument);
    await page.goto(pathToFileURL(resolve(__dirname,'../preview.html')).href);
    const scene = async (id,fft=true) => {
      await page.waitForFunction(id=>{
        const h=document.querySelector('#tide-atelier');
        return h?.dataset.scene===id && h.dataset.render!=='loading' &&
          (h.dataset.render==='still' || !document.querySelector('#tide-sky canvas').hidden);
      },id);
      const host = await page.locator('#tide-atelier').evaluate(el=>({...el.dataset}));
      assert.equal(host.render,'webgpu','A working WebGPU adapter is required.');
      assert.equal(host.water,fft?'fft':undefined,id);
    };
    const click = s=>page.locator(s).evaluate(el=>el.click());
    const saved = ()=>page.evaluate(()=>JSON.parse(localStorage.getItem('tide-atelier-v1')));
    const settle = ()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(done)))));
    const idle = async () => {
      await settle();
      const before = await page.evaluate(()=>stats.dispatches);
      await settle();
      assert.equal(await page.evaluate(()=>stats.dispatches),before,'unexpected ocean computation');
    };
    const poke = async (y,expectDrop) => {
      await page.evaluate(()=>stats.drops.length=0);
      const before = await page.evaluate(()=>stats.ripples);
      await page.mouse.move(600,y);
      // Wait for the solver, since a click supersedes motion queued in the same tick.
      if (expectDrop) await page.waitForFunction(()=>stats.drops.some(d=>Math.abs(d[2]-.14)<1e-5));
      await page.mouse.click(600,y);
      if (expectDrop) await page.waitForFunction(()=>stats.drops.some(d=>Math.abs(d[2]-.52)<1e-5));
      else await settle();
      const drops = await page.evaluate(()=>stats.drops);
      if (!expectDrop) return assert.deepEqual(drops,[]);
      assert.ok(await page.evaluate(()=>stats.ripples)>before,'missing ripple dispatch');
      assert.ok(drops.some(d=>Math.abs(d[2]-.52)<1e-5 && Math.abs(d[0]-.5)<.001 &&
        Math.abs(d[1]-(1-y/800))<.001),'missing or misplaced click');
    };
    await scene('tidal');
    assert.ok(await page.evaluate(()=>stats.fft)>=2,'missing FFT passes');
    await poke(660,true);
    await poke(120,false);
    await click('[data-setting=tidalRipple]');
    await poke(660,false);
    await click('[data-setting=tidalWater]');
    await scene('tidal',false);
    await idle();
    await click('[data-setting=tidalWater]');
    await scene('tidal');
    await page.locator('#open').click();
    await page.locator('[data-id=opensea]').click();
    await scene('opensea');
    const cards = page.locator('[data-ocean-preset]');
    assert.equal(await cards.count(),12);
    for (const card of await cards.all()) {
      const key = await card.getAttribute('data-ocean-preset');
      const before = await page.evaluate(()=>stats.resets);
      await card.click();
      await settle();
      assert.ok(await page.evaluate(()=>stats.resets)>before,'stale ripples in '+key);
      assert.equal(await card.getAttribute('aria-pressed'),'true');
      assert.equal((await saved()).oceanPreset,key);
      assert.deepEqual((await saved()).oceanCfg,{});
    }
    await page.locator('[data-ocean-preset=sunset]').click();
    await page.locator('[data-ocean-edit]').click();
    await page.locator('[data-ocean=useClouds]').click();
    assert.equal(await page.locator('[data-ocean=cloudCover]').isDisabled(),true);
    await page.reload();
    await scene('opensea');
    assert.equal((await saved()).oceanPreset,'sunset');
    assert.equal(await page.locator('[data-ocean=useClouds]').isChecked(),false);
    await click('[data-ocean-reset]');
    assert.equal(await page.locator('[data-ocean=useClouds]').isChecked(),true);
    await poke(580,true);
    await click('[data-ocean=useRippleSim]');
    await poke(580,false);
    await click('#pause');
    await idle();
    // Lowering storm waves at a frozen instant should match a clean draw at that instant.
    await click('[data-ocean-preset=storm]');
    await settle();
    const mask = await page.addStyleTag({content:'body > :not(#tide-sky){visibility:hidden!important}'});
    const water = ()=>page.screenshot({clip:{x:0,y:400,width:1200,height:400}});
    const storm = await water();
    await page.locator('[data-ocean=wave]').evaluate(el=>{
      el.value='10';
      el.dispatchEvent(new Event('input',{bubbles:true}));
    });
    await settle();
    const calm = await water();
    assert.ok(!storm.equals(calm),'wave control had no visible effect');
    await click('[data-id=inkwash]');
    await scene('inkwash',false);
    await click('[data-id=opensea]');
    await scene('opensea');
    await settle();
    assert.ok(calm.equals(await water()),'stale foam after reducing waves while paused');
    await mask.evaluate(el=>el.remove());
    await click('#pause');
    await click('[data-id=inkwash]');
    await scene('inkwash',false);
    await idle();

    // The legacy wave slider used 0–100. Its new counterpart starts at 10.
    await page.addInitScript(()=>{ GPUDevice.prototype.createComputePipelineAsync=undefined; });
    for (const wave of [0,100]) {
      await page.evaluate(wave=>localStorage.setItem('tide-atelier-v1',JSON.stringify({
        scene:'opensea',wave,lightning:false,daylight:32
      })),wave);
      await page.reload();
      await scene('opensea',false);
      await click('#open');
      await click('[data-tab=fx]');
      assert.equal(await page.locator('[data-ocean=wave]').inputValue(),wave?'100':'10');
      assert.equal(await page.locator('[data-setting=wave]').inputValue(),String(wave));
      assert.equal(await page.locator('[data-ocean=daylight]').inputValue(),'32');
      assert.equal(await page.locator('[data-ocean=lightning]').inputValue(),'0');
      assert.equal(await page.locator('[data-ocean=useClouds]').isVisible(),false);
      assert.equal(await page.locator('#ocean-controls details').isVisible(),false);
    }
    await click('[data-id=inkwash]');

    // With no adapter there is no compilation callback to refresh the water notice.
    await page.addInitScript(()=>Object.defineProperty(navigator,'gpu',{value:undefined}));
    await page.reload();
    await page.waitForFunction(()=>document.getElementById('tide-atelier')?.dataset.render==='still');
    await click('#open');
    await click('[data-tab=fx]');
    const notice = page.locator('#water-note');
    assert.equal(await notice.isVisible(),false);
    for (const id of ['opensea','tidal']) {
      await click('[data-id='+id+']');
      assert.equal(await notice.isVisible(),true,id);
      assert.equal(await page.locator('#ocean-controls').isVisible(),false);
      await click('[data-id=inkwash]');
      assert.equal(await notice.isVisible(),false);
    }
    assert.deepEqual(errors,[]);
    console.log('Real WebGPU water, pointer coordinates, presets, reset, persistence, pause, scene switching and static fallback passed.');
  } finally { await browser.close(); }
}
test().catch(error=>{ console.error(error); process.exitCode=1; });
