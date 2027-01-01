// The desktop window. It serves the game from its own files and never uses the network.
const { app, BrowserWindow, Menu, net, protocol, session, shell } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const web = path.join(__dirname, 'web');
const smoke = process.argv.includes('--smoke-test');

protocol.registerSchemesAsPrivileged([{ scheme: 'ndola', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);
// Laptops with two graphics chips should use the fast one.
app.commandLine.appendSwitch('force_high_performance_gpu');
// Chromium's own background downloads have no use here.
for (const name of ['disable-background-networking', 'disable-component-update']) app.commandLine.appendSwitch(name);
if (smoke) app.commandLine.appendSwitch('enable-unsafe-swiftshader');

if (!app.requestSingleInstanceLock()) app.quit();

app.whenReady().then(() => {
  // Otherwise Chromium downloads a dictionary at the first start.
  session.defaultSession.setSpellCheckerLanguages([]);
  session.defaultSession.setSpellCheckerEnabled(false);
  protocol.handle('ndola', (request) => {
    const file = path.normalize(path.join(web, decodeURIComponent(new URL(request.url).pathname)));
    if (!file.startsWith(web + path.sep)) return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });
  Menu.setApplicationMenu(null);
  const win = new BrowserWindow({ width: 1440, height: 860, minWidth: 720, minHeight: 440, backgroundColor: '#10130f', title: 'Ndola Drive', icon: path.join(__dirname, 'icon.png'), webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false } });
  win.webContents.setWindowOpenHandler(({ url }) => { if (url.startsWith('https://')) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.session.setPermissionRequestHandler((_, permission, done) => done(['pointerLock', 'fullscreen'].includes(permission)));
  win.webContents.on('before-input-event', (e, input) => { if (input.type === 'keyDown' && input.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); } });
  app.on('second-instance', () => { if (win.isMinimized()) win.restore(); win.focus(); });
  win.loadURL('ndola://game/index.html');
  if (smoke) smokeTest(win);
});
app.on('window-all-closed', () => app.quit());

/** `--smoke-test` starts the game, checks that it runs, and exits: 0 for good, 1 for bad. */
async function smokeTest(win) {
  const run = (code) => win.webContents.executeJavaScript(code), end = Date.now() + 100000;
  try {
    while (!(await run('!!globalThis.ndola').catch(() => false))) { if (Date.now() > end) throw new Error(await run('document.getElementById("loading")?.textContent')); await new Promise((r) => setTimeout(r, 500)); }
    await run('document.getElementById("play").click(); document.querySelector("#rolelist button").click()'); await new Promise((r) => setTimeout(r, 4000));
    // The first song may start a little later than the game on a slow machine.
    const look = () => run('({ playing: ndola.playing, time: ndola.sim.game.time, sound: ndola.sound.ready, song: ndola.sound.radio.channels.some((c) => c.player?.currentTime > 0) })');
    let state = await look(); while (!state.song && Date.now() < end) { await new Promise((r) => setTimeout(r, 1000)); state = await look(); }
    console.log('smoke test', JSON.stringify(state)); if (!(state.playing && state.time > 1 && state.sound && state.song)) return app.exit(1);
    // The game's own exit button has to close the window, which ends the app. Test machines without a
    // graphics card need seconds for one picture, and the window waits for the one being drawn.
    const closed = new Promise((done) => win.once('closed', () => done(true)));
    run('document.getElementById("exit").click()').catch(() => {});
    if (await Promise.race([closed, new Promise((done) => setTimeout(done, 40000))])) console.log('exit button works'); else throw new Error('the exit button did not close the game');
  } catch (e) { console.error('smoke test failed:', e.message); app.exit(1); }
}
