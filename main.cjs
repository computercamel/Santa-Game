// The friends' copy of the game: its window and nothing else. It reads no address, writes no plays or notes, and
// asks nothing of the internet: every request but for a file in the game's own folder is refused, and no name is looked up.
const { app, BrowserWindow, ipcMain, session } = require('electron')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

const HOME = path.join(__dirname, 'game')
const plain = u => { try { const s = decodeURIComponent(u.split(/[?#]/)[0]).toLowerCase(); return s.includes('..') || s.includes('\\') ? '' : s } catch { return '' } }
const FOLDER = plain(pathToFileURL(HOME + path.sep).href), PAGE = FOLDER + 'index.html'
const ours = u => /^(blob|data):/.test(u) || (!!FOLDER && plain(u).startsWith(FOLDER))      // (a file elsewhere, or on another computer, is not ours)
const MAY = ['pointerLock', 'fullscreen', 'keyboardLock']
for (const s of ['force_high_performance_gpu', 'ignore-gpu-blocklist', 'enable-gpu-rasterization', 'disable-accelerated-2d-canvas', 'enable-zero-copy',
  'disable-background-timer-throttling', 'disable-renderer-backgrounding']) app.commandLine.appendSwitch(s)
app.commandLine.appendSwitch('gpu-program-cache-size-kb', String(512 * 1024))
app.commandLine.appendSwitch('gpu-disk-cache-size-kb', String(512 * 1024))
app.commandLine.appendSwitch('host-resolver-rules', 'MAP * ~NOTFOUND')
app.commandLine.appendSwitch('disable-background-networking')

// SANTA_CHECK=<file.png>: the maker's check that it opens; a picture after a while, and out
const check = process.env.SANTA_CHECK
let win = null
if (!app.requestSingleInstanceLock()) app.quit()
else app.whenReady().then(open)
app.on('window-all-closed', () => app.quit())
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus() } })
app.on('web-contents-created', (_e, c) => {
  c.setWindowOpenHandler(() => ({ action: 'deny' }))
  // the page may open itself again (a fresh night, a place chosen on the title), a frame in it only the game's own pages
  c.on('will-frame-navigate', e => { if (!(e.isMainFrame ? plain(e.url) === PAGE : ours(e.url) || /^about:/.test(e.url))) e.preventDefault() })
  c.setWebRTCIPHandlingPolicy('disable_non_proxied_udp')
  c.on('will-attach-webview', e => e.preventDefault())
})

function open() {
  const s = session.defaultSession
  s.webRequest.onBeforeRequest((d, done) => done({ cancel: !ours(d.url) }))
  s.on('will-download', e => e.preventDefault())
  s.setSpellCheckerEnabled(false)      // (it would fetch its word list)
  s.setPermissionRequestHandler((_c, what, done) => done(MAY.includes(what)))
  s.setPermissionCheckHandler((_c, what) => MAY.includes(what))
  win = new BrowserWindow({
    width: 1600, height: 900, useContentSize: true, fullscreen: !check, show: false, backgroundColor: '#0b0a09', autoHideMenuBar: true, title: 'Santa Game',
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, devTools: false, spellcheck: false, backgroundThrottling: false, preload: path.join(__dirname, 'preload.cjs') },
  })
  if (process.platform !== 'darwin') win.removeMenu()
  win.once('ready-to-show', () => win.show())
  win.webContents.on('before-input-event', (_e, i) => { if (i.type === 'keyDown' && i.key === 'F11') win.setFullScreen(!win.isFullScreen()) })
  const asked = (what, does) => ipcMain.handle(what, (e, on) => (e.senderFrame === win.webContents.mainFrame ? does(e, on) : null))      // the game's own page, no frame in it
  asked('full-screen', (_e, on) => { win.setFullScreen(on === null ? !win.isFullScreen() : !!on); return win.isFullScreen() })
  asked('leave', () => app.quit())
  asked('gesture', e => (win.isFocused() ? e.sender.executeJavaScript('0', true) : null))
  win.loadFile(path.join(HOME, 'index.html'))
  if (check) looked(check)
}

async function looked(file) {
  let bad = 0
  win.webContents.on('console-message', e => { if (e.level === 'error') { bad++; console.log(`page error: ${e.message}`) } })
  win.webContents.on('render-process-gone', (_e, d) => { console.log(`the page died: ${d.reason}`); app.exit(2) })
  await new Promise(r => setTimeout(r, (Number(process.env.SANTA_CHECK_AFTER) || 60) * 1000))
  require('node:fs').writeFileSync(file, (await win.capturePage()).toPNG())
  const card = await win.webContents.executeJavaScript(`(() => { const g = document.createElement('canvas').getContext('webgl2'); if (!g) return 'no webgl2'; const i = g.getExtension('WEBGL_debug_renderer_info'); return g.getParameter(i ? i.UNMASKED_RENDERER_WEBGL : g.RENDERER) })()`)
  console.log(`opened; ${bad} page errors; drawn by ${card}`)
  app.exit(bad ? 1 : 0)
}
