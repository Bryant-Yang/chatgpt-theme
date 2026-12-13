// Run with Playwright and Chromium available: node tests/ime.cjs
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

async function test() {
  const browser = await chromium.launch({channel:'chromium', headless:true, args:['--mute-audio']});
  try {
    const page = await browser.newPage({reducedMotion:'no-preference'});
    const cdp = await page.context().newCDPSession(page);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(3000);
    await page.route(/^https?:/, route => route.abort());
    await page.addInitScript(() => {
      localStorage.setItem('tide-atelier-v1', JSON.stringify({halo:false, stars:false, ripple:false, particles:false}));
      // The desktop's pre-mount textarea stops propagation before document listeners.
      for (const type of ['keydown','keyup','compositionupdate','input']) {
        window.addEventListener(type, event => {
          if (event.target.matches('textarea[data-pending-input-initialized]')) event.stopPropagation();
        }, true);
      }
      window.counts = {taps:0, bursts:0};
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function(...args) {
        if (this.buffer?.duration < .15) counts.taps++;
        return start.apply(this,args);
      };
    });
    // Count feedback calls independently of the frame rate. Also check real canvas pixels below.
    const effects = readFileSync(resolve(__dirname,'../effects.js'),'utf8');
    await page.route('**/effects.js', route => route.fulfill({contentType:'application/javascript',body:effects+`
      const factory = createTideEffects;
      createTideEffects = options => {
        const effects = factory(options), emit = effects.type;
        effects.type = editor => { counts.bursts++; emit(editor); };
        return effects;
      };`}));
    await page.goto(pathToFileURL(resolve(__dirname,'../preview.html')).href);
    await page.locator('[data-sidebar-destination=audio]').click();
    await page.locator('[data-key=thock]').click();
    await page.waitForFunction(() => counts.taps === 1);
    await page.keyboard.press('Escape');
    await page.evaluate(() => {
      document.querySelector('#entry').insertAdjacentHTML('afterend',
        '<div data-codex-composer="true" contenteditable="true"></div><input type="password" data-codex-composer="true">');
      document.querySelector('form').insertAdjacentHTML('beforebegin',
        '<textarea data-pending-input-initialized="true"></textarea>');
      counts.taps = 0;
    });
    const check = async (label,taps,bursts=taps) =>
      assert.deepEqual(await page.evaluate(() => window.counts),{taps,bursts},label);
    const compose = text => cdp.send('Input.imeSetComposition',{text,selectionStart:text.length,selectionEnd:text.length});
    const commit = text => cdp.send('Input.insertText',{text});
    const processKey = type => cdp.send('Input.dispatchKeyEvent',{type,key:'Process',windowsVirtualKeyCode:229});

    const editor = page.locator('div[data-codex-composer]');
    await editor.focus();
    await compose('n');
    await check('first preedit',1);
    await page.waitForFunction(() => {
      const canvas = document.querySelector('[data-tide-fx=gestures]');
      return canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data.some(x=>x);
    });
    await compose('ni');
    await check('next preedit',2);
    await commit('你');
    await check('commit',3);
    for (const [index,text] of ['h','ha','hao','好'].entries()) {
      await processKey('rawKeyDown');
      if (index===3) await commit(text);
      else await compose(text);
      await processKey('keyUp');
      await check('keydown plus IME '+index,4+index);
    }
    await page.keyboard.type('ab');
    await check('ordinary typing after commit',9);
    assert.equal(await editor.textContent(),'你好ab');
    await page.locator('input[type=password]').focus();
    await page.keyboard.type('x');
    await check('private field',9);
    await page.locator('textarea[data-pending-input-initialized]').focus();
    await compose('t');
    await check('pre-mount input',10);
    await commit('他');
    await check('pre-mount commit',11);
    await page.locator('[data-sidebar-destination=audio]').click();
    await page.locator('#mute').click();
    await page.keyboard.press('Escape');
    await page.locator('#entry').focus();
    await compose('m');
    await commit('吗');
    await check('mute leaves visual feedback on',11,13);

    // A chat editor handles Enter itself, so a successful send emits no input.
    // Leave Shift+Enter to Chromium so the real line break also exercises deduplication.
    await editor.evaluate(el => {
      el.addEventListener('keydown',event => {
        if (event.key!=='Enter' || event.shiftKey || event.isComposing || event.defaultPrevented) return;
        event.preventDefault();
        event.stopPropagation();
        el.dataset.sent = String(Number(el.dataset.sent || 0)+1);
      });
    });
    await editor.press('Enter');
    await check('muted send',11,14);
    const presets = ['thock','clicky','typewriter'];
    for (const [index,preset] of presets.entries()) {
      await page.locator('[data-sidebar-destination=audio]').click();
      await page.evaluate(() => { counts.taps=counts.bursts=0; });
      await page.locator('[data-key='+preset+']').click();
      await page.waitForFunction(() => counts.taps===1);
      await page.keyboard.press('Escape');
      await page.evaluate(() => { counts.taps=0; });
      await editor.press('Enter');
      await check(preset+' send',1);
      await editor.press('NumpadEnter');
      await check(preset+' keypad send',2);
      const before = await editor.innerText();
      await editor.press('Shift+Enter');
      await check(preset+' line break',3);
      assert.ok((await editor.innerText()).split('\n').length > before.split('\n').length);
      const sends = String(1 + (index+1)*2);
      assert.equal(await editor.getAttribute('data-sent'),sends);
      await compose('hui');
      await cdp.send('Input.dispatchKeyEvent',{type:'rawKeyDown',key:'Enter',windowsVirtualKeyCode:13});
      await commit('回');
      await cdp.send('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',windowsVirtualKeyCode:13});
      await check(preset+' confirms an IME candidate once',5);
      assert.equal(await editor.getAttribute('data-sent'),sends);
    }
    assert.deepEqual(errors,[]);
    console.log('PASS: IME, sparks, Latin input, private fields, pending textarea, mute, send and line breaks in all key presets');
  } finally {
    await browser.close();
  }
}
test().catch(error => { console.error(error); process.exitCode = 1; });
