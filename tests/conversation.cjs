// Run with Playwright and Chromium available: node tests/conversation.cjs
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

async function test() {
  const browser = await chromium.launch({channel:'chromium',headless:true,args:['--mute-audio']});
  try {
    const page = await browser.newPage({reducedMotion:'reduce'});
    page.setDefaultTimeout(4000);
    await page.route(/^https?:/, route => route.abort());
    await page.goto(pathToFileURL(resolve(__dirname,'../preview.html')).href);
    await page.locator('#read').click();
    // The desktop reapplies its system colors around rich replies and caches
    // the original bubble luminance for mentions and file icons.
    await page.addStyleTag({content:`
      article [data-theme] {
        --color-text-prose:light-dark(#1a1c1f,#ededed);
        --color-text-secondary:light-dark(#525252,#c6c6c6);
      }
      article [data-theme=light] { color-scheme:light; }
      article [data-theme=dark] { color-scheme:dark; }
      [data-d-component] { color:var(--color-text-prose); }
      [data-d-component=caption] { color:var(--color-text-secondary); }
      [data-user-message-bubble] :is([data-tone],[data-user-message-file-icon]) { color:#6d7074; }
      @container style(--user-message-background-luminance: 0) {
        [data-user-message-bubble] [data-tone] { color:#c2f5ec; }
      }
      #link-reference { color:color-mix(in srgb, var(--tide-accent), var(--tide-ink)); }
    `});
    await page.locator('article').evaluate(el => {
      el.innerHTML = `<div data-user-message-bubble>
        <a data-inline-mention-interactive href="https://example.test/"><span data-tone="accent" id="url">example.test</span></a>
        <a data-inline-mention-interactive href="https://example.test/doc"><span data-tone="icon-link" id="iconLink">Doc</span></a>
        <span id="link-reference"></span><span data-user-message-file-icon id="file"></span>
      </div>
      <div data-chatgpt-assistant-response><div data-dil-source-message-id="sample">
        <div id="host"><div data-dil-response>
          <span data-d-component="text" id="body">海面观测</span>
          <span data-d-component="title" id="number">36</span>
          <span data-d-component="caption" id="label">站点</span>
          <div data-theme="light"><span data-d-component="text" id="card">卡片</span></div>
          <pre><code id="code" style="color:#ff7040">const</code></pre>
        </div></div>
      </div></div>`;
    });
    await page.locator('#open').click();
    for (const [scene,host] of [['tidal','light'],['inkwash','dark']]) {
      await page.locator('[data-pick='+scene+']').click();
      const result = await page.evaluate(host => {
        document.getElementById('host').dataset.theme = host;
        const original = host==='light'?'0.9':'0';
        document.documentElement.style.setProperty('--user-message-background-luminance',original);
        const style = id => getComputedStyle(document.getElementById(id));
        return {
          colors:['body','number','label','card','code'].map(id=>style(id).color),
          scheme:style('body').colorScheme,
          links:['url','iconLink'].map(id=>style(id).color),
          linkColor:style('link-reference').color,
          file:style('file').color
        };
      },host);
      const dark = scene==='tidal';
      const ink = dark?'rgb(240, 246, 255)':'rgb(28, 43, 43)';
      const soft = dark?'rgb(193, 212, 228)':'rgb(56, 73, 73)';
      assert.deepEqual(result.colors,[ink,ink,soft,'rgb(26, 28, 31)','rgb(255, 112, 64)'],scene);
      assert.equal(result.scheme,dark?'dark':'light');
      assert.deepEqual(result.links,[result.linkColor,result.linkColor],scene);
      assert.equal(result.file,'rgb(109, 112, 116)');
    }
    console.log('Rich reply, inline link and nested palette checks passed.');
  } finally { await browser.close(); }
}
test().catch(error => { console.error(error); process.exitCode=1; });
