// node tests/dock-controller.cjs. Neither ChatGPT nor the Dock helper is launched.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { EventEmitter } = require('node:events')
const { PassThrough } = require('node:stream')
const { syncBuiltinESMExports } = require('node:module')
const { setImmediate: tick } = require('node:timers/promises')
const { pathToFileURL } = require('node:url')

async function test() {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'tide-dock-controller-')))
  process.env.HOME = home
  const contents = path.join(home, 'Library/Services/TideAtelier.app/Contents')
  const installed = path.join(contents, 'Resources/scripts/atelier.mjs')
  const calls = []
  require('node:child_process').spawn = (file, args) => {
    const child = new EventEmitter()
    calls.push({ file, args, child })
    return child
  }
  syncBuiltinESMExports()
  try {
    // Load the actual controller in a temporary bundle without the CLI entry point.
    const source = fs.readFileSync(path.resolve(__dirname, '../scripts/atelier.mjs'), 'utf8')
    const entry = source.lastIndexOf('\nif (process.send &&')
    assert.ok(entry > 0)
    async function fixture(name, file = installed, isolated = false) {
      if (isolated) process.env.TIDE_TEST_ROOT = home
      else delete process.env.TIDE_TEST_ROOT
      fs.mkdirSync(path.dirname(file), {recursive:true})
      fs.writeFileSync(file, source.slice(0, entry) + '\nexport { controller }\n')
      for (const asset of ['theme.css','studio.css','scenes.js','tidal.js','stills.js','effects.js','sound.js','focus.js','studio.js']) {
        fs.writeFileSync(path.resolve(path.dirname(file), '..', asset), '')
      }
      const { controller } = await import(pathToFileURL(file).href + '?' + name)
      const input = new PassThrough(), output = new PassThrough()
      const app = Object.assign(new EventEmitter(), {
        pid: 43125, exitCode:null, signalCode:null, stdio:[null,null,null,input,output], scene:'tidal'
      })
      input.on('data', bytes => {
        const {id,method} = JSON.parse(bytes.toString().slice(0,-1))
        const result = method === 'Target.getTargets' ? {targetInfos:[{type:'page',targetId:'demo',url:'app://-/'}]} :
          method === 'Target.attachToTarget' ? {sessionId:'session'} : {result:{value:app.scene}}
        output.write(JSON.stringify({ id, result }) + '\0')
      })
      return { app, run: controller(app) }
    }

    for (const [name, file, isolated] of [['test-root',installed,true],['development',path.join(home,'src/scripts/atelier.mjs'),false]]) {
      const { app, run } = await fixture(name,file,isolated)
      await run('inject')
      app.emit('exit')
    }
    const { app, run } = await fixture('installed')
    await run('status')
    app.scene = ''
    await assert.rejects(run('inject'), /未检测到主题面板/)
    assert.equal(calls.length, 0)
    app.scene = 'tidal'
    await run('inject')
    app.scene = ''
    await run('remove')
    app.scene = 'tidal'
    await run('inject')
    await run('status')
    app.emit('exit')
    await tick()
    assert.equal(calls.length, 1, 'wait for enter on rapid exit')
    assert.equal(calls[0].file, path.join(contents,'Helpers/TideDock'))
    assert.deepEqual(calls[0].args, ['enter','43125'])
    calls[0].child.emit('close', 0)
    await tick()
    assert.equal(calls.length, 2)
    assert.deepEqual(calls[1].args, ['leave','43125'])
    calls[1].child.emit('close', 0)

    const next = await fixture('missing-helper')
    next.app.pid = 43126
    await next.run('panel')
    calls[2].child.emit('error',new Error('ENOENT'))
    assert.match(await next.run('status'),/自动挂载中/)
    next.app.emit('exit')
    await tick()
    assert.deepEqual(calls[3].args,['leave','43126'])
    calls[3].child.emit('error',new Error('ENOENT'))
    await tick()
    assert.equal(calls.length, 4)
    console.log('PASS: installed-only, injection success, one PID pair, rapid quit, panel, missing helper')
  } finally {
    fs.rmSync(home,{recursive:true,force:true})
  }
}
test().catch(error => { console.error(error); process.exitCode = 1 })
