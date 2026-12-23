// Run with Playwright and Chromium available: node tests/sidechat.cjs
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

async function test() {
  const browser = await chromium.launch({channel:'chromium',headless:true,args:['--mute-audio']});
  try {
    const page = await browser.newPage({viewport:{width:1440,height:800},reducedMotion:'reduce'});
    page.setDefaultTimeout(3000);
    await page.route(/^https?:/,route => route.abort());
    await page.goto(pathToFileURL(resolve(__dirname,'../preview.html')).href);
    const open = page.locator('#open');
    const initial = await open.boundingBox();
    // The desktop retains inactive tab panels and paints two independent opaque fills.
    await page.evaluate(() => {
      const main = document.querySelector('main');
      main.className='electron:before:bg-surface';
      const style = document.createElement('style');
      style.textContent = `
        main { display:flex; isolation:isolate; position:relative; }
        main[class~="electron:before:bg-surface"]::before { content:""; position:absolute; inset:0; z-index:-1; background:white; }
        [data-app-shell-main-pane] { flex:1; min-width:0; }
        #side-pane { flex-basis:360px; padding:0; }
        #outer, #inside { height:100%; contain:layout paint; background:var(--app-shell-panel-background,white); }
        #side-pane [data-thread-scroll-footer] { position:absolute; bottom:0; margin-bottom:12px; }
        #editor { min-height:28px; white-space:pre-wrap; }
      `;
      document.head.prepend(style);
      main.insertAdjacentHTML('beforeend',`
        <aside id="side-pane" data-app-shell-focus-area="right-panel">
          <div id="outer" data-app-shell-tabs>
            <div data-app-shell-tab-controller="right" data-tab-id="sidechat:sample">
              <button role="tab" aria-selected="true">侧边聊天</button>
            </div>
            <div id="inside">
              <div id="side-thread" role="tabpanel" data-request-input-activity-root data-app-shell-tab-panel-controller="right" data-tab-id="sidechat:sample">
                <div data-thread-find-target="conversation" data-thread-user-message-navigation-content class="max-w-(--thread-body-max-width)">
                  <div data-user-message-bubble>问</div><div data-markdown-text-style="assistant-message">答</div>
                </div>
                <div data-thread-scroll-footer data-pip-obstacle="thread-footer" class="max-w-(--thread-body-max-width)">
                  <form data-chatgpt-composer data-composer-surface-variant="default">
                    <div data-composer-input><div id="editor" data-codex-composer="true" contenteditable="true"></div></div>
                    <div class="tools"><div data-composer-trailing-controls>
                      <button id="submit" type="button" class="send bg-composer-primary">↑</button>
                    </div></div>
                  </form>
                </div>
              </div>
              <div role="tabpanel" data-app-shell-tab-panel-controller="right" data-tab-id="file:sample" hidden>文件</div>
            </div>
          </div>
        </aside>`);
    });
    const chat = page.locator('#side-thread');
    const fills = () => page.evaluate(() => [
      getComputedStyle(document.querySelector('main'),'::before').backgroundColor,
      ...['outer','inside'].map(id => getComputedStyle(document.getElementById(id)).backgroundColor)
    ]);
    for (const id of ['sidechat:sample','sidechat-loading:sample','sidechat:work:sample']) {
      await chat.evaluate((el,id) => el.dataset.tabId=id,id);
      assert.deepEqual(await fills(),Array(3).fill('rgba(0, 0, 0, 0)'),id);
    }
    for (const scene of ['tidal','inkwash']) {
      await page.locator('[data-pick='+scene+']').click();
      const colors = await page.evaluate(() => {
        const color = s => getComputedStyle(document.querySelector(s)).color;
        return [color('#editor'), color('#side-pane [data-user-message-bubble]'), color('#side-pane [data-markdown-text-style]')];
      });
      assert.deepEqual(colors,Array(3).fill(scene==='tidal'?'rgb(240, 246, 255)':'rgb(28, 43, 43)'));
    }
    for (const text of ['第一行','第一行\n第二行\n第三行']) {
      await page.locator('#editor').fill(text);
      const dock = await open.boundingBox();
      assert.ok(dock.y+dock.height < (await page.locator('#side-pane form').boundingBox()).y);
      await page.locator('#submit').click({trial:true});
      await open.click();
      assert.ok((await page.locator('#panel').boundingBox()).y>=0);
      await page.locator('#close').click();
    }
    // A side tab can also be hosted inside the main pane. Its native width must survive.
    const maxWidth = selector => page.locator(selector).evaluate(el =>
      getComputedStyle(el).getPropertyValue('--thread-content-max-width').trim());
    await page.evaluate(() => {
      document.querySelector('[data-app-shell-main-pane]').append(document.querySelector('#side-pane'));
    });
    await open.click();
    await page.locator('[data-tab=tune]').click();
    assert.equal(await maxWidth('#side-pane [data-thread-user-message-navigation-content]'),'48rem');
    assert.equal(await maxWidth('#side-pane [data-thread-scroll-footer]'),'48rem');
    await page.locator('[data-width-mode=custom]').click();
    await page.locator('[data-setting=width]').evaluate(slider => {
      slider.value=960;
      slider.dispatchEvent(new Event('input',{bubbles:true}));
    });
    await page.locator('#close').click();
    assert.equal(await maxWidth('[data-app-shell-main-pane] > [data-thread-scroll-footer]'),'960px');
    assert.equal(await maxWidth('#side-pane [data-thread-scroll-footer]'),'48rem');
    await chat.evaluate(el => {
      el.inert=true;
      el.setAttribute('aria-hidden','true');
      el.nextElementSibling.hidden=false;
    });
    assert.deepEqual(await fills(),Array(3).fill('rgb(255, 255, 255)'));
    assert.equal((await open.boundingBox()).y,initial.y);
    // The new tab adds its own surface on top of both shell fills. It can also
    // appear inside a browser tab whose ID survives navigation to a real page.
    await page.evaluate(() => {
      const tab = document.querySelector('[data-tab-id="file:sample"]');
      tab.hidden = true;
      tab.insertAdjacentHTML('afterend',`
        <div id="new-tab" role="tabpanel" data-app-shell-tab-panel-controller="right" data-tab-id="workspace-new-tab:sample">
          <div data-new-tab-scroll-root class="bg-surface" style="background:var(--color-surface)">
            <div data-menu-overlay-surface><input data-browser-sidebar-address-input placeholder="URL"></div>
            <section><div class="grid"><button type="button"><div class="bg-secondary-soft"><svg></svg>终端</div></button></div></section>
            <section><ul><li><button type="button">preview.html</button></li></ul></section>
          </div>
        </div>`);
    });
    const launcher = page.locator('[data-new-tab-scroll-root]');
    const search = launcher.locator('input');
    const tile = launcher.locator('.grid button');
    const result = launcher.locator('li button');
    const background = locator => locator.evaluate(el => getComputedStyle(el).backgroundColor);
    for (const [id,scene] of [['workspace-new-tab:sample','tidal'],['browser:sample','inkwash']]) {
      await page.locator('#new-tab').evaluate((el,id) => el.dataset.tabId=id,id);
      await page.locator('[data-pick='+scene+']').click();
      assert.deepEqual(await fills(),Array(3).fill('rgba(0, 0, 0, 0)'),id);
      assert.equal(await background(launcher),'rgba(0, 0, 0, 0)');
      assert.equal((await open.boundingBox()).y,initial.y);
      const surface = launcher.locator('[data-menu-overlay-surface]');
      const shadow = () => surface.evaluate(el => getComputedStyle(el).boxShadow);
      const idle = await shadow();
      await search.fill('示例');
      assert.notEqual(await shadow(),idle);
      assert.equal(await search.evaluate(el => getComputedStyle(el).color),
        scene==='tidal'?'rgb(240, 246, 255)':'rgb(28, 43, 43)');
      const resting = await background(tile.locator('div'));
      await page.keyboard.press('Tab');
      assert.ok(await tile.evaluate(el => el.matches(':focus-visible')));
      assert.notEqual(await background(tile.locator('div')),resting);
      const normal = await background(result);
      await result.hover();
      assert.notEqual(await background(result),normal);
      await result.click({trial:true});
    }
    for (const attr of ['hidden','inert','aria-hidden','data-app-shell-active-page']) {
      const wrapper = page.locator('#new-tab');
      await wrapper.evaluate((el,key) => el.setAttribute(key,key==='data-app-shell-active-page'?'false':'true'),attr);
      assert.deepEqual(await fills(),Array(3).fill('rgb(255, 255, 255)'),attr);
      await wrapper.evaluate((el,key) => el.removeAttribute(key),attr);
    }
    await launcher.evaluate(el => el.remove());
    assert.deepEqual(await fills(),Array(3).fill('rgb(255, 255, 255)'));

    // The macOS page surface paints a separate backing across both panes.
    await page.evaluate(() => {
      const main = document.querySelector('main');
      main.classList.remove('electron:before:bg-surface');
      main.append(document.querySelector('#side-pane'));
      document.querySelector('#new-tab').innerHTML = '<div data-new-tab-scroll-root></div>';
      main.insertAdjacentHTML('beforebegin','<div aria-hidden="true" data-app-shell-surface-backing></div>');
    });
    await page.addStyleTag({content:`
      [data-app-shell-surface-backing] { position:absolute; inset:0 0 0 298px; pointer-events:none; }
      [data-app-shell-surface-backing]::before { content:""; position:absolute; inset:0; z-index:-1; background:var(--color-surface); }
      [data-app-shell-surface-backing]::after { content:""; position:absolute; inset:0; z-index:45; outline:1px solid var(--color-border); }
    `});
    const backing = () => page.locator('[data-app-shell-surface-backing]').evaluate(el => [
      getComputedStyle(el,'::before').backgroundColor, getComputedStyle(el,'::after').outlineStyle
    ]);
    for (const scene of ['tidal','inkwash']) {
      await page.locator('[data-pick='+scene+']').click();
      assert.deepEqual(await backing(),['rgba(0, 0, 0, 0)','solid'],scene);
      assert.deepEqual(await fills(),Array(3).fill('rgba(0, 0, 0, 0)'));
    }
    await launcher.evaluate(el => el.remove());
    assert.deepEqual(await fills(),['rgba(0, 0, 0, 0)','rgb(255, 255, 255)','rgb(255, 255, 255)']);
    await page.locator('#side-pane').evaluate(el => el.remove());
    assert.deepEqual(await backing(),['rgba(0, 0, 0, 0)','solid']);
    assert.equal((await open.boundingBox()).y,initial.y);
    console.log('PASS: macOS shared backing, side chat, new tab, search, keyboard navigation, dark/light colors, growing draft and inactive tabs');
  } finally {
    await browser.close();
  }
}
test().catch(error => { console.error(error); process.exitCode = 1; });
