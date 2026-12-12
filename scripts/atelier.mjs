#!/usr/bin/env node
import { execFileSync, fork, spawn } from 'node:child_process'
import { once } from 'node:events'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

const script = fileURLToPath(import.meta.url)
const root = path.dirname(path.dirname(script))
const executable = '/Applications/ChatGPT.app/Contents/MacOS/ChatGPT'
const testRoot = process.env.TIDE_TEST_ROOT
const uid = process.getuid()
const directory = testRoot || path.join(os.tmpdir(), 'tide-atelier-' + uid)
const socketPath = path.join(directory, 'control.sock')
const commands = new Set(['status', 'inject', 'remove', 'panel'])

function checkDirectory() {
  if (testRoot && !/^\/tmp\/tide-test\.[a-zA-Z0-9]{6,}$/.test(testRoot)) {
    throw new Error('TIDE_TEST_ROOT 需由 mktemp -d /tmp/tide-test.XXXXXX 创建。')
  }
  if (!fs.existsSync(directory)) {
    if (testRoot) throw new Error('找不到测试目录。')
    return false
  }
  const info = fs.lstatSync(directory)
  if (!info.isDirectory() || info.uid !== uid || (info.mode & 0o777) !== 0o700) {
    throw new Error('主题临时目录必须由当前用户独占，权限为 0700。')
  }
  return true
}

function running() {
  const list = execFileSync('/bin/ps', ['-axo', 'uid=,pid=,comm='], { encoding: 'utf8' })
  const pids = []
  for (const line of list.split('\n')) {
    const match = line.match(/^\s*(\d+)\s+(\d+)\s+(.+)$/)
    if (match && Number(match[1]) === uid && match[3] === executable) pids.push(match[2])
  }
  if (!pids.length) return false
  const args = execFileSync('/bin/ps', ['-ww', '-p', pids.join(','), '-o', 'command='], { encoding: 'utf8' })
  return args.trim().split('\n').some(cmd => {
    if (testRoot) return (cmd + ' ').includes(' --user-data-dir=' + testRoot + '/profile ')
    return !cmd.includes(' --user-data-dir=') || cmd.includes(' --user-data-dir=' + path.join(os.homedir(), 'Library/Application Support/Codex'))
  })
}

function launch() {
  // 独立启动，避免从执行命令的编辑器继承 CODEX_*、ELECTRON_* 和 Node 参数。
  const env = { PATH: '/usr/bin:/bin:/usr/sbin:/sbin' }
  for (const key of ['HOME', 'USER', 'LOGNAME', 'SHELL', 'TMPDIR', 'LANG', 'LC_ALL', 'LC_CTYPE', 'SSH_AUTH_SOCK', '__CF_USER_TEXT_ENCODING']) {
    if (process.env[key]) env[key] = process.env[key]
  }
  const args = ['--remote-debugging-pipe']
  if (testRoot) {
    env.CODEX_HOME = path.join(testRoot, 'home')
    env.CODEX_ELECTRON_USER_DATA_PATH = path.join(testRoot, 'profile')
    fs.mkdirSync(env.CODEX_HOME, { mode: 0o700 })
    fs.mkdirSync(env.CODEX_ELECTRON_USER_DATA_PATH, { mode: 0o700 })
    args.push('--user-data-dir=' + env.CODEX_ELECTRON_USER_DATA_PATH)
  }
  return spawn(executable, args, {
    cwd: os.homedir(), env, stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe']
  })
}

// 此函数也在渲染器内复核，避免枚举目标和执行之间发生页面跳转。
function isMain(href) {
  if (!href.startsWith('app://-/')) return false
  const url = new URL(href)
  const route = /^\/(?:$|index\.html$|(?:local|remote|thread|c|g|project|projects|settings|work|chat|new|space|spaces|library|skills|plugins|automations|scheduled|archive|inbox)(?:\/|$))/
  const auxiliary = /^\/(?:avatar-overlay|spotlight|diff|plan-summary|extension|dots)(?:[/?]|$)/
  return route.test(url.pathname) && !auxiliary.test(url.searchParams.get('initialRoute') || '') &&
    !auxiliary.test(url.hash.slice(1)) && !url.searchParams.has('window')
}

function expression(mode) {
  const read = name => fs.readFileSync(path.join(root, name), 'utf8')
  const body = mode === 'remove' ? 'window.__tideAtelier?.destroy()' : mode === 'status' ? '' : `
    (() => {
      const themeCSS = ${JSON.stringify(read('theme.css'))};
      const studioCSS = ${JSON.stringify(read('studio.css'))};
      ${['scenes.js', 'tidal.js', 'stills.js', 'effects.js', 'sound.js', 'focus.js', 'studio.js'].map(read).join('\n;\n')}
    })()`
  return `(() => {
    if (top !== self || !location.href.startsWith('app://-/')) return null;
    const mounted = window.__tideAtelier && document.getElementById('tide-atelier');
    if (!mounted && (!(${isMain})(location.href) || !document.getElementById('root'))) return null;
    ${body};
    return document.getElementById('tide-atelier')?.dataset.scene || '';
  })()`
}

// Chromium 的管道协议以 NUL 分隔 UTF-8 消息。应用退出前始终保留两端。
function connect(app, onEvent) {
  const [, , , input, output] = app.stdio
  const pending = new Map()
  let serial = 0, buffer = '', closed = false
  const disconnect = () => {
    closed = true
    for (const request of pending.values()) {
      clearTimeout(request.timer)
      request.reject(new Error('ChatGPT 已断开连接。'))
    }
    pending.clear()
  }
  app.once('exit', disconnect)
  input.on('error', disconnect)
  output.on('error', disconnect)
  output.on('end', disconnect)
  output.setEncoding('utf8')
  output.on('data', chunk => {
    buffer += chunk
    let end
    while ((end = buffer.indexOf('\0')) !== -1) {
      const line = buffer.slice(0, end)
      buffer = buffer.slice(end + 1)
      if (!line) continue
      let msg
      try { msg = JSON.parse(line) } catch { continue }
      if (msg.method) { onEvent(msg); continue }
      const request = pending.get(msg.id)
      if (!request) continue
      pending.delete(msg.id)
      clearTimeout(request.timer)
      if (msg.error) request.reject(new Error(msg.error.message))
      else request.resolve(msg.result)
    }
  })
  return (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    if (closed) return reject(new Error('ChatGPT 已断开连接。'))
    const id = ++serial
    const timer = setTimeout(() => {
      pending.delete(id)
      reject(new Error('桌面端响应超时 ' + method))
    }, 12000)
    pending.set(id, { resolve, reject, timer })
    input.write(JSON.stringify({ id, method, params, sessionId }) + '\0')
  })
}

async function check(send, sessionId, source) {
  const { result, exceptionDetails } = await send('Runtime.evaluate', {
    expression: source, returnByValue: true
  }, sessionId)
  if (exceptionDetails) throw new Error(result.description?.split('\n')[0] || exceptionDetails.text)
  return result.value
}

async function pages(send, sessions) {
  const { targetInfos } = await send('Target.getTargets', { filter: [{ type: 'page' }] })
  // 应用内换页可能保留同一个文档。已挂载的页面即使切换到其他路由也要能还原。
  return targetInfos.filter(t => t.type === 'page' && (isMain(t.url) ||
    (sessions.has(t.targetId) && t.url.startsWith('app://-/'))))
}

// Only the installed service may hand off its pin. Keep this outside the
// renderer queue, and let the matching leave finish even after a quick quit.
function followDock(app) {
  const contents = path.join(os.homedir(), 'Library/Services/TideAtelier.app/Contents')
  if (testRoot !== undefined || script !== path.join(contents, 'Resources/scripts/atelier.mjs') ||
      !app.pid || app.exitCode !== null || app.signalCode !== null) return
  const helper = path.join(contents, 'Helpers/TideDock')
  const pid = String(app.pid)
  async function run(action) {
    try {
      const child = spawn(helper, [action, pid], { stdio: 'ignore', timeout: 5000 })
      await once(child, 'close')
    } catch { /* Dock integration is optional, including during a service update. */ }
  }
  const entered = run('enter')
  app.once('exit', () => entered.then(() => run('leave')))
}

function controller(app) {
  const sessions = new Map()
  const current = expression('status')
  let source, queue = Promise.resolve(), dockStarted = false
  const enqueue = fn => {
    const result = queue.then(fn)
    queue = result.catch(() => {})
    return result
  }
  const send = connect(app, ({ method, params, sessionId }) => {
    if (method === 'Target.detachedFromTarget') sessions.delete(params.targetId)
    if (!source) return
    if (method === 'Page.domContentEventFired') {
      enqueue(async () => {
        // 冷启动时，首次挂载可能已经在 DOMContentLoaded 排队期间完成。
        if (source && await check(send, sessionId, current) === '') await check(send, sessionId, source)
      })
    } else if (method === 'Target.targetCreated' || method === 'Target.targetInfoChanged') {
      const t = params.targetInfo
      if (t.type === 'page' && isMain(t.url) && !sessions.has(t.targetId)) {
        enqueue(() => source && !sessions.has(t.targetId) && apply(t.targetId, source))
      }
    }
  })

  async function apply(targetId, code) {
    let session = sessions.get(targetId)
    if (!session) {
      const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true })
      session = sessionId
      sessions.set(targetId, session)
      if (source) await send('Page.enable', {}, session)
    }
    return check(send, session, code)
  }

  async function perform(command) {
    // Opening the panel must not reset the timer, audio or the selected tab.
    if (command === 'panel') {
      if (!source) await perform('inject')
      const ranked = []
      for (const page of await pages(send, sessions)) {
        const score = await apply(page.targetId, `(() => {
          if (!location.href.startsWith('app://-/') || !window.__tideAtelier?.open) return 0;
          return document.hasFocus() ? 3 : document.hidden ? 1 : 2;
        })()`)
        if (score) ranked.push({ id: page.targetId, score })
      }
      const target = ranked.sort((a, b) => b.score - a.score)[0]
      if (!target || !await apply(target.id, "location.href.startsWith('app://-/') && window.__tideAtelier?.open()")) {
        throw new Error('请先打开 ChatGPT 主窗口，再选择「打开星潮工坊」。')
      }
      return '已打开星潮工坊。'
    }
    const code = expression(command)
    if (command === 'inject') {
      if (!source) await send('Target.setDiscoverTargets', { discover: true, filter: [{ type: 'page' }] })
      source = code
    } else if (command === 'remove' && source) {
      source = null
      await send('Target.setDiscoverTargets', { discover: false })
    }
    const states = []
    try {
      for (let i = 0; ; i++) {
        for (const page of await pages(send, sessions)) {
          const state = await apply(page.targetId, code)
          if (state == null) continue
          if (command === 'inject' && !state) throw new Error('未检测到主题面板，请检查主题文件。')
          if (command === 'remove' && state) throw new Error('主题仍在，请正常退出 ChatGPT 完全还原。')
          states.push(state || '原生')
        }
        if (states.length || command !== 'inject') break
        if (i === 60) throw new Error('未找到 ChatGPT 主窗口。请打开主窗口后重新挂载。')
        await delay(300)
      }
    } finally {
      if (!source) {
        for (const sessionId of sessions.values()) await send('Target.detachFromTarget', { sessionId }).catch(() => {})
        sessions.clear()
      }
    }
    if (command === 'status') return 'ChatGPT · ' + (states.join(' / ') || '未找到主窗口') + (source ? ' · 自动挂载中' : ' · 已停用')
    if (command === 'remove') return '已停用自动挂载。' + (states.length ? '当前窗口已还原。' : '未找到主窗口。') +
      '\n管道将空闲至 ChatGPT 正常退出，再次双击启动脚本可恢复主题。'
    if (!dockStarted) {
      dockStarted = true
      followDock(app)
    }
    return '主题已挂载 · ' + states.join(' / ') + '\n本次运行支持刷新和新窗口。退出 ChatGPT 后主题进程自动结束。'
  }
  return command => enqueue(() => perform(command))
}

// 只接受固定指令。客户端不能提供脚本、文件名、目标地址或进程号。
async function serve() {
  if (!checkDirectory()) fs.mkdirSync(directory, { mode: 0o700 })
  if (testRoot && fs.readdirSync(directory).length) throw new Error('请使用新的空白测试目录。')
  let execute
  const server = net.createServer({ allowHalfOpen: true }, socket => {
    socket.on('error', () => {})
    socket.setTimeout(45000, () => socket.destroy())
    let cmd = ''
    socket.on('data', bytes => {
      cmd += bytes.toString()
      if (cmd.length > 6) socket.destroy()
    })
    socket.on('end', async () => {
      if (!commands.has(cmd) || !execute) return socket.destroy()
      try { socket.end(JSON.stringify({ message: await execute(cmd) })) }
      catch (e) { socket.end(JSON.stringify({ error: e.message })) }
    })
  })
  server.listen(socketPath)
  await once(server, 'listening')
  const app = launch()
  execute = controller(app)
  app.on('exit', () => server.close(() => {
    if (!testRoot) {
      try { fs.rmdirSync(directory) } catch {}
    }
  }))
  await once(app, 'spawn')
  process.send({ ready: true }, () => process.disconnect())
}

async function request(command) {
  const socket = net.createConnection(socketPath)
  socket.setTimeout(45000, () => socket.destroy(new Error('主题控制超时。')))
  let data = ''
  socket.setEncoding('utf8')
  socket.on('data', text => { data += text })
  socket.end(command)
  try { await once(socket, 'end') }
  catch (err) {
    if (err.code === 'ENOENT') return null
    if (err.code !== 'ECONNREFUSED') throw err
    const stat = fs.lstatSync(socketPath)
    if (stat.isSocket() && stat.uid === uid) fs.unlinkSync(socketPath)
    return null
  }
  if (!data) throw new Error('主题控制未就绪。')
  const answer = JSON.parse(data)
  if (answer.error) throw new Error(answer.error)
  return answer.message
}

async function main(action) {
  if (parseInt(process.versions.node) < 22) throw new Error('需要 Node.js 22 或以上版本。')
  if (process.argv.length !== 3 || (action !== 'start' && !commands.has(action))) {
    throw new Error('用法：node scripts/atelier.mjs start|panel|inject|status|remove')
  }
  const attach = action === 'start' ? 'inject' : action
  if (checkDirectory()) {
    const response = await request(attach)
    if (response) return console.log(response)
  }
  if (action === 'status' || action === 'remove') return console.log('没有运行中的主题会话。')
  if (action === 'inject') throw new Error('没有运行中的主题会话，请双击 start-theme.command 启动。')
  fs.accessSync(executable, fs.constants.X_OK)
  expression('inject')
  if (running()) {
    // Only the interactive macOS service may ask the user about a restart.
    if (action === 'panel') process.exitCode = 75
    throw new Error('ChatGPT 已运行。请先保存工作，正常按 ⌘Q 退出 ChatGPT，再双击 start-theme.command。')
  }
  const child = fork(script, ['serve'], {
    detached: true, stdio: ['ignore', 'ignore', 'ignore', 'ipc']
  })
  const answer = await new Promise((resolve, reject) => {
    child.once('message', resolve)
    child.once('error', reject)
    child.once('exit', () => reject(new Error('主题进程意外退出。')))
  })
  child.unref()
  if (answer.error) throw new Error(answer.error)
  const result = await request(attach)
  if (!result) throw new Error('ChatGPT 启动时退出，未建立主题会话。')
  console.log(result)
}

if (process.send && process.argv[2] === 'serve') {
  serve().catch(error => process.send({ error: error.message }, () => process.exit(1)))
} else {
  main(process.argv[2]).catch(error => { console.error(error.message); process.exitCode ||= 1 })
}
