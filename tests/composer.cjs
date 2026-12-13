// Run with Playwright and Chromium available: node tests/composer.cjs
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

async function test() {
  const browser = await chromium.launch({channel:'chromium',headless:true,args:['--mute-audio']});
  try {
    const page = await browser.newPage({reducedMotion:'reduce'});
    page.setDefaultTimeout(3500);
    await page.route(/^https?:/, route => route.abort());
    await page.goto(pathToFileURL(resolve(__dirname,'../preview.html')).href);
    // The desktop can resolve the utility bar against the system palette before
    // Tide mounts. Its location controls use the current text palette instead.
    await page.addStyleTag({content:`
      .bg-background-composer-action-bar { background-color:var(--color-background-composer-action-bar); }
      [data-composer-utility-rail] button { color:var(--color-text-secondary); }
      [data-composer-rail] { margin-inline:13px; }
    `});
    await page.locator('form[data-chatgpt-composer]').evaluate(form => {
      form.insertAdjacentHTML('beforebegin',`
        <div data-composer-rail data-composer-rail-placement="above">
          <div data-composer-rail-item="present" data-composer-utility-rail class="bg-background-composer-action-bar">
            <div data-composer-utility-bar-scroll-area role="group">
              <button type="button">此计算机</button><button type="button">示例项目</button>
            </div>
          </div>
          <div data-composer-rail-item="present" role="alert" style="background:#fceac2">提示</div>
        </div>`);
    });
    const bar = page.locator('[data-composer-utility-rail]');
    for (const [scene,system] of [['tidal','#f7f7f7'],['inkwash','#151515']]) {
      await bar.evaluate((el,color) => el.parentElement.style.setProperty('--color-background-composer-action-bar',color),system);
      await page.locator('[data-pick='+scene+']').click();
      const ratios = await bar.evaluate(el => {
        const ctx = document.createElement('canvas').getContext('2d');
        function paintAndMeasureLuminance(color) {
          ctx.fillStyle = color;
          ctx.fillRect(0,0,1,1);
          const [r,g,b] = [...ctx.getImageData(0,0,1,1).data].map(v => v/255)
            .map(v => v<=0.04045 ? v/12.92 : ((v+0.055)/1.055)**2.4);
          return 0.2126*r + 0.7152*g + 0.0722*b;
        }
        const bg = getComputedStyle(el).backgroundColor;
        return [...el.querySelectorAll('button')].map(button => {
          const fg = getComputedStyle(button).color;
          return Math.min(...['white','black'].map(underlay => {
            paintAndMeasureLuminance(underlay);
            const a = paintAndMeasureLuminance(bg), b = paintAndMeasureLuminance(fg);
            return (Math.max(a,b)+0.05)/(Math.min(a,b)+0.05);
          }));
        });
      });
      for (const [i,name] of ['此计算机','示例项目'].entries()) {
        assert.ok(ratios[i] >= 4.5,scene+' '+name+' contrast '+ratios[i].toFixed(2));
        await bar.getByRole('button',{name}).click({trial:true});
      }
      assert.equal(await page.locator('[role=alert]').evaluate(el => getComputedStyle(el).backgroundColor),'rgb(252, 234, 194)');
      // Floating composers supply their own backing and omit the fill class.
      await bar.evaluate(el => el.classList.remove('bg-background-composer-action-bar'));
      assert.equal(await bar.evaluate(el => getComputedStyle(el).backgroundColor),'rgba(0, 0, 0, 0)');
      await bar.evaluate(el => el.classList.add('bg-background-composer-action-bar'));
    }
    await checkBorders(page);
    console.log('PASS: location controls, dark/light contrast, warning, floating composer and single rounded focus and activity rings');
  } finally {
    await browser.close();
  }
}

async function checkBorders(page) {
  await page.locator('[data-pick=tidal]').click();
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.waitForSelector('html[data-tide-motion]');
  // Desktop home paints the rounded surface on the body. A conversation
  // paints it on the layout root and leaves the body unstyled.
  await page.addStyleTag({content:`
    [data-composer-layout] { position:relative; transition:none !important; }
    [data-composer-body][data-composer-layout],
    form[data-chatgpt-composer]:not(:has([data-composer-body][data-composer-layout])) {
      border-radius:22px;
      background:var(--composer-layout-surface-fill); box-shadow:var(--composer-layout-surface-shadow); }
    form[data-chatgpt-composer] { padding:0; border-radius:0; }
    [data-composer-body] { padding:12px; }
  `});
  const root = page.locator('form[data-chatgpt-composer]');
  await root.evaluate(form => {
    form.dataset.composerLayout='multiline';
    const body = document.createElement('div');
    body.dataset.composerBody='';
    body.append(...form.childNodes);
    form.append(body);
  });
  const body = root.locator('[data-composer-body]');
  const shadow = el => el.evaluate(node => getComputedStyle(node).boxShadow);
  const orbit = el => el.evaluate(node => getComputedStyle(node,'::after').animationName);
  for (const home of [true,false]) {
    await body.evaluate((el,home) => {
      if (home) el.dataset.composerLayout='multiline';
      else delete el.dataset.composerLayout;
    },home);
    const [surface,plain] = home ? [body,root] : [root,body];
    const idle = await shadow(surface);
    await page.locator('#entry').focus();
    assert.equal(await shadow(plain),'none');
    assert.equal(await plain.evaluate(el => getComputedStyle(el).backgroundColor),'rgba(0, 0, 0, 0)');
    assert.notEqual(await shadow(surface),'none');
    assert.notEqual(await shadow(surface),idle);
    await page.locator('#entry').hover();
    await page.locator('#tide-spot').waitFor({state:'visible'});
    const radius = await surface.evaluate(node => getComputedStyle(node).borderRadius);
    assert.ok(parseFloat(radius)>0,'The painted surface must have rounded corners');
    assert.equal(await page.locator('#tide-spot').evaluate(node => getComputedStyle(node).borderRadius),radius);
    await root.locator('.send').evaluate(el => el.classList.add('size-token-button-composer','bg-neutral-solid'));
    assert.equal(await orbit(plain),'none');
    assert.equal(await orbit(surface),'tide-orbit');
    assert.equal(await surface.evaluate(node => getComputedStyle(node,'::after').borderRadius),radius);
    await page.emulateMedia({reducedMotion:'reduce'});
    assert.equal(await orbit(surface),'none');
    await page.emulateMedia({reducedMotion:'no-preference'});
    await page.waitForSelector('html[data-tide-motion]');
    await root.locator('.send').evaluate(el => el.classList.remove('bg-neutral-solid'));
    await page.locator('#entry').blur();
    await page.mouse.move(1,1);
  }
}
test().catch(error => { console.error(error); process.exitCode = 1; });
