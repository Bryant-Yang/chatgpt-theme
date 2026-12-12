// Run with Playwright and Chromium available: node tests/width.cjs
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

async function test() {
  const browser = await chromium.launch({channel:'chromium',headless:true,args:['--mute-audio']});
  try {
    // 298 px of navigation leaves a 1602 px chat pane.
    const page = await browser.newPage({viewport:{width:1900,height:972},reducedMotion:'reduce'});
    page.setDefaultTimeout(3000);
    const errors = [];
    page.on('pageerror',error => errors.push(error));
    await page.route(/^https?:/, route => route.abort());
    const slider = page.locator('[data-setting=width]');
    const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('tide-atelier-v1')));
    const mode = name => page.locator('[data-width-mode='+name+']').click();
    const resize = width => page.setViewportSize({width,height:972});
    async function tune() {
      await page.locator('#open').click();
      await page.locator('[data-tab=tune]').click();
    }
    async function reload(width) {
      if (width !== undefined) {
        await page.evaluate(width => localStorage.setItem('tide-atelier-v1',JSON.stringify({width,shade:35})),width);
      }
      await page.reload();
      await page.locator('#read').click();
    }
    async function check(mode,px,left) {
      const result = await page.evaluate(async () => {
        // Allow layout and ResizeObserver to settle after navigation and panel changes.
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
        const rect = s => document.querySelector(s).getBoundingClientRect();
        const pane = rect('[data-app-shell-main-pane]');
        const text = rect('[data-markdown-text-style]');
        const input = rect('[data-chatgpt-composer]');
        const ui = document.querySelector('#tide-atelier').shadowRoot;
        const active = ui.querySelector('[data-width-mode][aria-pressed=true]').dataset.widthMode;
        return {active, width:text.width, left:text.left-pane.left,
          aligned:input.left===text.left && input.width===text.width,
          contained:text.left>=pane.left && text.right<=pane.right};
      });
      assert.equal(result.active,mode);
      assert.ok(result.aligned && result.contained, JSON.stringify(result));
      assert.equal(result.width,px);
      if (left !== undefined) assert.equal(result.left,left);
    }

    await page.goto(pathToFileURL(resolve(__dirname,'../preview.html')).href);
    await page.locator('#read').click();
    await check('smart',1040,240);
    await page.locator('[data-app-shell-main-pane]').evaluate(pane => {
      pane.insertAdjacentHTML('beforeend','<div data-summary-panel-variant="inline" style="position:absolute;right:8px;top:48px;width:300px;height:200px"></div>');
    });
    await check('smart',996,173);
    await tune();
    await check('smart',922,160);
    assert.equal(await slider.isVisible(),false);
    await page.locator('#close').click();
    await page.locator('[data-summary-panel-variant]').evaluate(summary => summary.hidden=true);
    await check('smart',1040,240);
    await page.locator('[data-summary-panel-variant]').evaluate(summary => summary.remove());
    await resize(360);
    await check('smart',328,16);
    await resize(1900);
    await tune();
    await mode('native');
    await check('native',736,433);
    await reload();
    await check('native',736,433);
    await resize(360);
    await check('native',328,16);
    await resize(1900);
    await page.evaluate(() => document.documentElement.style.fontSize='18px');
    await tune();
    await page.locator('#width-info').filter({hasText:'828 px'}).waitFor();
    await check('native',828,387);

    for (const legacy of [600,'native']) {
      await reload(legacy);
      await check('smart',1040,240);
    }
    await reload(960);
    await check('custom',928);
    await tune();
    await slider.press('ArrowRight');
    await check('custom',936);
    await slider.press('ArrowLeft');
    await mode('native');
    await check('native',736,433);
    assert.equal((await saved()).shade,35);
    assert.equal((await saved()).widthMode,'native');
    await reload();
    await tune();
    await mode('custom');
    assert.equal(await slider.inputValue(),'960');
    await check('custom',928);
    await reload(1400);
    await check('custom',1570,16);
    await tune();
    await page.locator('#reset').click();
    await check('smart',922,160);
    assert.equal((await saved()).shade,17);
    await reload();
    await check('smart',1040,240);
    await page.evaluate(() => window.__tideAtelier.destroy());
    assert.equal((await page.locator('[data-chatgpt-composer]').boundingBox()).width,736);
    assert.deepEqual(errors,[]);
    console.log('PASS: smart and native geometry, summary and workshop, resize, root font, saved modes, legacy and manual widths, reset and teardown');
  } finally {
    await browser.close();
  }
}
test().catch(error => { console.error(error); process.exitCode = 1; });
