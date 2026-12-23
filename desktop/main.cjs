const {
  app,
  BrowserWindow,
  WebContentsView,
  ipcMain,
  protocol,
  net,
  session,
  Menu
} = require('electron');
const { join, resolve, sep } = require('node:path');
const { pathToFileURL } = require('node:url');
const { sites, target, allowed, sameChat } = require('./sites.cjs');
app.setName('Stream Moderator');
protocol.registerSchemesAsPrivileged([
  { scheme: 'studio', privileges: { standard: true, secure: true, supportFetchAPI: true } }
]);
const { createOverlay, media } = require('./overlay.cjs');
const origin = 'studio://dashboard';
const root = resolve(__dirname, '../build');
function serve() {
  protocol.handle('studio', async (req) => {
    const url = new URL(req.url);
    const file = resolve(root, '.' + decodeURIComponent(url.pathname));
    if (url.host !== 'dashboard' || !file.startsWith(root + sep))
      return new Response('Missing', { status: 404 });
    const response = await net.fetch(pathToFileURL(file).href);
    const headers = new Headers(response.headers);
    headers.set(
      'Content-Security-Policy',
      "default-src 'self'; img-src 'self' " +
        media +
        "; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-src 'none'; base-uri 'none'"
    );
    return new Response(response.body, { status: response.status, headers });
  });
}
function createWindow({ fixture, hidden = false } = {}) {
  serve();
  Menu.setApplicationMenu(null);
  const secure = {
    contextIsolation: true,
    sandbox: true,
    nodeIntegration: false,
    webSecurity: true
  };
  const win = new BrowserWindow({
    title: 'Stream Moderator',
    ...(process.platform === 'win32' ? { icon: join(__dirname, 'stream-moderator.ico') } : {}),
    width: 1480,
    height: 940,
    minWidth: 920,
    minHeight: 680,
    backgroundColor: '#101114',
    show: !hidden,
    webPreferences: { ...secure, preload: join(__dirname, 'ui.cjs') }
  });
  const host = win.webContents;
  const panes = new Map(),
    configured = new Map(),
    sessions = new Map();
  let playing = null,
    rects = {},
    seq = 0;
  const send = (data) => {
    if (!host.isDestroyed()) host.send('update', data);
  };
  function trusted(e) {
    return (
      e.sender === host &&
      e.senderFrame === host.mainFrame &&
      host.getURL().startsWith(origin + '/')
    );
  }
  function handle(topic, fn) {
    ipcMain.handle(topic, (event, ...args) => {
      if (!trusted(event)) throw Error('Unavailable');
      return fn(...args);
    });
  }
  const overlay = createOverlay(root, fixture ? 0 : 3939);
  win.on('closed', overlay.close);
  handle('overlay', (value) => overlay.configure(value));
  handle('copyOverlay', (url) => {
    if (url === 'http://127.0.0.1:3939/overlay') require('electron').clipboard.writeText(url);
  });
  function sessionFor(p) {
    if (!sessions.has(p)) {
      const ses = session.fromPartition((fixture ? 'test-' : 'persist:moderator-') + p);
      ses.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
      ses.setPermissionCheckHandler(() => false);
      ses.on('will-download', (e) => e.preventDefault());
      fixture?.(ses, p);
      sessions.set(p, ses);
    }
    return sessions.get(p);
  }
  function place() {
    if (win.isDestroyed()) return;
    const [w, h] = win.getContentSize();
    for (const [key, { view }] of panes) {
      const r = rects[key];
      if (!r || ![r.x, r.y, r.width, r.height].every(Number.isFinite)) {
        view.setVisible(false);
        continue;
      }
      const x = Math.max(0, Math.round(r.x)),
        y = Math.max(0, Math.round(r.y));
      const width = Math.min(w - x, Math.round(r.width)),
        height = Math.min(h - y, Math.round(r.height));
      if (width < 1 || height < 1) {
        view.setVisible(false);
        continue;
      }
      view.setBounds({ x, y, width, height });
      view.setVisible(true);
    }
  }
  function drop(key) {
    const item = panes.get(key);
    if (!item) return;
    panes.delete(key);
    win.contentView.removeChildView(item.view);
    if (!item.wc.isDestroyed()) item.wc.close();
  }
  function mount(key, p, url) {
    drop(key);
    const isChat = key === p;
    const preload = isChat ? 'reader.cjs' : key === 'video' ? 'player.cjs' : null;
    const view = new WebContentsView({
      webPreferences: {
        ...secure,
        session: sessionFor(p),
        backgroundThrottling: false,
        ...(preload ? { preload: join(__dirname, preload) } : {})
      }
    });
    view.setBackgroundColor('#111217');
    const wc = view.webContents;
    if (fixture) {
      wc.on('console-message', (e) => {
        if (e.level === 'error') console.log(p, e.message);
      });
      wc.on('preload-error', (_e, _file, error) => console.error(error));
    }
    const item = {
      view,
      wc,
      p,
      url,
      key,
      channel: isChat ? configured.get(p).name : undefined,
      reader: null
    };
    panes.set(key, item);
    const current = () => panes.get(key) === item && !wc.isDestroyed();
    const report = (state, reason) => {
      if (current()) send({ key, state, reason, channel: item.channel });
    };
    // Each page is a real top-level site view with no privileged JS bridge.
    // Links cannot spawn a browser tab or a second desktop window.
    wc.setWindowOpenHandler(({ url: next }) => {
      if (key === 'account' && allowed(p, next)) void wc.loadURL(next).catch(() => {});
      return { action: 'deny' };
    });
    const guard = (e, next) => {
      if (!allowed(p, next) || (isChat && !sameChat(next, url))) e.preventDefault();
    };
    wc.on('will-navigate', guard);
    wc.on('will-redirect', (e, next, _inPage, main) => {
      if (main) guard(e, next);
    });
    wc.on('did-start-navigation', (event) => {
      if (!event.isMainFrame || event.isSameDocument) return;
      item.reader = null;
      report('Opening');
    });
    wc.on('dom-ready', () => {
      if (!current()) return;
      if (isChat && sameChat(wc.getURL(), url)) {
        item.reader = undefined;
        wc.send('start', url);
      } else report(isChat ? 'Check chat' : 'Watching');
    });
    wc.on('did-navigate', (_e, next) => {
      if (key === 'account' && current() && allowed(p, next))
        send({ key, host: new URL(next).hostname });
    });
    wc.on('did-fail-load', (_e, code, reason, _url, main) => {
      if (main && code !== -3) report('Error', reason);
    });
    wc.on('render-process-gone', () => report('Error', 'Page stopped responding.'));
    wc.on('enter-html-full-screen', () => send({ key, wide: true }));
    wc.on('leave-html-full-screen', () => send({ key, wide: false }));
    win.contentView.addChildView(view);
    view.setBounds({ x: 0, y: 0, width: 480, height: 540 });
    place();
    report('Opening');
    void wc.loadURL(url).catch((e) => {
      if (e.code !== 'ERR_ABORTED') report('Error', e.message);
    });
    return item;
  }
  function play(p) {
    const src = configured.get(p);
    if (!src) {
      playing = null;
      drop('video');
      return;
    }
    if (playing === src.video && panes.has('video')) return;
    playing = src.video;
    mount('video', p, src.video);
  }
  handle('sources', (names, watch) => {
    const entries = Object.keys(sites)
      .filter((p) => names[p])
      .map((p) => target(p, names[p]));
    for (const p of Object.keys(sites)) {
      const item = entries.find((t) => t.p === p);
      if (configured.get(p)?.chat !== item?.chat) overlay.clear(p);
      if (!item) {
        configured.delete(p);
        drop(p);
        continue;
      }
      configured.set(p, item);
      if (panes.get(p)?.url !== item.chat) mount(p, p, item.chat);
    }
    play(watch);
  });
  handle('play', play);
  handle('fit', (value) => panes.get('video')?.wc.send('fit', !!value));
  handle('account', (p) => {
    if (p === null) {
      const service = panes.get('account')?.p;
      drop('account');
      if (service) for (const item of panes.values()) if (item.p === service) item.wc.reload();
    } else if (Object.hasOwn(sites, p)) mount('account', p, sites[p].login);
  });
  handle('reload', (key) => {
    const item = panes.get(key);
    if (item) void item.wc.loadURL(item.url).catch(() => {});
  });
  function fromReader(e) {
    return [...panes.values()].find(
      (t) =>
        t.key === t.p &&
        t.wc === e.sender &&
        e.senderFrame === t.wc.mainFrame &&
        sameChat(t.wc.getURL(), t.url)
    );
  }
  ipcMain.on('messages', (e, data) => {
    const item = fromReader(e);
    if (!item || item.reader === null || !data.reader || !Array.isArray(data.items)) return;
    // Only the first reader on each navigation can publish for this chat.
    item.reader ??= data.reader;
    if (data.reader !== item.reader) return;
    overlay.ingest(item.key, item.channel, data.items);
    send({
      reader: item.reader,
      items: data.items,
      channel: item.channel,
      key: item.key,
      state: data.ready ? 'Watching' : 'Check chat'
    });
  });
  ipcMain.on('position', (e, bounds) => {
    if (trusted(e)) {
      rects = bounds;
      place();
    }
  });
  handle('locate', (p, id, channel, reader) => {
    for (const item of panes.values()) if (item.key === item.p) item.wc.send('clear-mark');
    if (!id) return;
    const item = panes.get(p);
    if (
      !item ||
      p !== item.p ||
      item.channel !== channel ||
      item.reader !== reader ||
      !sameChat(item.wc.getURL(), item.url)
    )
      return 'Chat unavailable. Reload this panel.';
    const request = ++seq;
    return new Promise((resolve) => {
      function finish(error) {
        clearTimeout(timer);
        ipcMain.removeListener('located', listener);
        resolve(error);
      }
      const listener = (e, n, error) => {
        if (n === request && fromReader(e) === item) finish(error);
      };
      const timer = setTimeout(() => finish('Select the message in the chat panel.'), 1200);
      ipcMain.on('located', listener);
      item.wc.send('locate', request, id);
    });
  });
  host.on('will-navigate', (e) => e.preventDefault());
  host.setWindowOpenHandler(() => ({ action: 'deny' }));
  host.on('did-start-navigation', (_e, _url, inPlace, main) => {
    if (main && !inPlace) {
      rects = {};
      place();
      for (const key of [...panes.keys()]) drop(key);
      playing = null;
    }
  });
  win.on('resize', place);
  win.on('close', () => {
    for (const key of [...panes.keys()]) drop(key);
  });
  win.on('closed', () => app.quit());
  void win.loadURL(origin + '/index.html');
  return { win, panes };
}
module.exports = { createWindow };
