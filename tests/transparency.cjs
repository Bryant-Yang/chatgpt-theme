// Run with Playwright and Chromium available: node tests/transparency.cjs
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

async function test() {
  const browser = await chromium.launch({channel:'chromium',headless:true});
  try {
    const page = await browser.newPage({viewport:{width:1440,height:916},reducedMotion:'reduce'});
    const errors = [];
    page.on('pageerror',e => errors.push(e.message));
    page.setDefaultTimeout(3500);
    await page.route(/^https?:/, route => route.abort());
    await page.goto(pathToFileURL(resolve(__dirname,'../preview.html')).href);
    const fields = ['shade','mainBlur','sidebar','blur'];
    const clear = page.locator('#clear-surface');
    const values = () => page.evaluate(keys => {
      const ui = document.querySelector('#tide-atelier').shadowRoot;
      return keys.map(k => ui.querySelector('[data-setting='+k+']').valueAsNumber);
    },fields);
    async function reload(settings) {
      if (settings) await page.evaluate(s=>localStorage.setItem('tide-atelier-v1',JSON.stringify(s)),settings);
      await page.reload();
      await page.locator('[data-sidebar-destination=tune]').click();
    }
    async function veil(percent) {
      const actual = await page.locator('#tide-sky').evaluate(el=>Number(getComputedStyle(el,'::after').opacity));
      assert.equal(actual,percent/100);
      assert.ok((await page.locator('[data-option=shade] output').innerText()).endsWith(percent+'%'));
    }
    const surfaces = () => page.evaluate(() => {
      const style = selector => getComputedStyle(document.querySelector(selector));
      const ctx = document.createElement('canvas').getContext('2d');
      return ['aside','[data-app-navigation-rail]'].map(s=>{
        ctx.clearRect(0,0,1,1);
        ctx.fillStyle=style(s).backgroundColor;
        ctx.fillRect(0,0,1,1);
        return [ctx.getImageData(0,0,1,1).data[3],style(s).backgroundImage,style(s).backdropFilter];
      });
    });
    await page.locator('#read').click();
    await page.locator('[data-sidebar-destination=tune]').click();
    assert.deepEqual(await values(),[0,0,0,0]);
    assert.ok(await clear.isDisabled());
    assert.ok(await page.locator('[data-setting=comfort]').isChecked());
    assert.ok(await page.locator('[data-app-shell-main-pane]').evaluate(el=>getComputedStyle(el).backgroundImage.includes('linear-gradient')));
    await veil(0);
    assert.deepEqual(await surfaces(),[[0,'none','none'],[0,'none','none']]);
    for (const selector of ['form','[data-user-message-bubble]','[data-sidebar-sticky-heading]']) {
      assert.ok(await page.locator(selector).evaluateAll(els=>els.length && els.every(el=>getComputedStyle(el).backdropFilter==='none')));
    }

    const old = {shade:17,mainBlur:0,sidebar:64,blur:14};
    const choices = {widthMode:'native',tone:'violet',comfort:false,keyboard:'clicky'};
    await reload({...old,...choices});
    assert.deepEqual(await values(),[0,0,0,0]);
    assert.ok(await page.locator('[data-width-mode=native][aria-pressed=true]').isVisible());
    assert.equal(await page.locator('[data-setting=comfort]').isChecked(),false);
    await reload({...choices,shade:19,mainBlur:0,sidebar:32,blur:0});
    assert.deepEqual(await values(),[19,0,32,0]);
    await clear.click();
    const saved = await page.evaluate(()=>JSON.parse(localStorage.getItem('tide-atelier-v1')));
    for (const [key,value] of Object.entries(choices)) assert.equal(saved[key],value);
    await reload();
    assert.deepEqual(await values(),[0,0,0,0]);

    // A deliberate choice of the previous defaults must survive the next load.
    for (const [k,v] of Object.entries(old)) {
      await page.locator('[data-setting='+k+']').evaluate((el,v)=>{
        el.value=v;
        el.dispatchEvent(new Event('input',{bubbles:true}));
      },v);
    }
    await reload();
    assert.deepEqual(await values(),[17,0,64,14]);
    for (const [alpha,,filter] of await surfaces()) {
      assert.equal(alpha,163);
      assert.match(filter,/blur\(14px\)/);
    }
    await page.locator('#reset').click();
    assert.deepEqual(await values(),[0,0,0,0]);
    for (const [scene,percent] of [['inkwash',13],['blackhole',19],['tidal',0]]) {
      await page.locator('[data-tab=gallery]').click();
      await page.locator('[data-id='+scene+']').click();
      await page.locator('[data-tab=tune]').click();
      await veil(percent);
    }
    await page.locator('[data-tab=focus]').click();
    await page.locator('#zen').click();
    await veil(32);
    await page.locator('#zen').click();
    await page.locator('aside').evaluate(el=>el.setAttribute('data-app-shell-floating-left-panel',''));
    assert.ok((await surfaces())[0][0]>230);
    const client = await page.context().newCDPSession(page);
    await client.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-transparency',value:'reduce'}]});
    await page.waitForFunction(()=>getComputedStyle(document.querySelector('#tide-sky'),'::after').opacity==='0.85');
    await veil(85);
    assert.deepEqual((await surfaces()).map(s=>s[0]),[255,255]);
    assert.deepEqual(errors,[]);
    console.log('PASS: clear surfaces, saved preferences, reset, scene compensation, zen, floating and reduced transparency');
  } finally { await browser.close(); }
}
test().catch(error => { console.error(error); process.exitCode = 1; });
