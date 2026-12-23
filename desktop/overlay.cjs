const http = require('node:http');
const { readFile } = require('node:fs/promises');
const { join } = require('node:path');
const media =
  'https://*.ytimg.com https://*.ggpht.com https://*.googleusercontent.com https://*.youtube.com https://*.jtvnw.net https://*.twitchcdn.net https://*.kick.com https://*.kickcdn.com https://*.7tv.app https://*.betterttv.net https://*.frankerfacez.com';
function createOverlay(root, port = 3939) {
  const clients = new Set(),
    messages = new Map();
  // An idle connection should survive browser-source refreshes and long quiet streams.
  const heartbeat = setInterval(() => {
    for (const res of clients) res.write(': ping\n\n');
  }, 15000);
  heartbeat.unref();
  let settings,
    server,
    url = '',
    timer,
    reveal;
  function snapshot() {
    clearTimeout(reveal);
    const cutoff = Date.now() - settings.delay * 1000;
    const rows = [...messages.values()].sort((a, b) => a.time - b.time);
    const pending = rows.findIndex((m) => m.time > cutoff);
    if (pending !== -1) {
      reveal = setTimeout(update, rows[pending].time - cutoff);
      rows.length = pending;
    }
    return 'data: ' + JSON.stringify({ settings, rows: rows.slice(-settings.count) }) + '\n\n';
  }
  function update() {
    if (timer || !clients.size) return;
    timer = setTimeout(() => {
      timer = null;
      const data = snapshot();
      for (const res of clients) {
        if (res.writableLength > 2000000) res.destroy();
        else res.write(data);
      }
    }, 60);
  }
  function clear(platform) {
    for (const [key, m] of messages) if (m.platform === platform) messages.delete(key);
    update();
  }
  function ingest(platform, channel, items) {
    if (!items.length) return;
    for (const m of items) {
      const key = JSON.stringify([platform, channel, m.nativeId || m.id]);
      if (m.removed || m.held) {
        messages.delete(key);
        continue;
      }
      const { author, body, parts, badges, color, role, time } = m;
      messages.set(key, {
        key,
        platform,
        author,
        body,
        parts,
        badges,
        color,
        role,
        time: messages.get(key)?.time ?? time
      });
    }
    while (messages.size > (settings?.delay ? 1500 : 50))
      messages.delete(messages.keys().next().value);
    update();
  }
  async function serve(req, res) {
    const host = '127.0.0.1:' + req.socket.localPort;
    if (
      req.method !== 'GET' ||
      req.headers.host !== host ||
      (req.headers.origin && req.headers.origin !== 'http://' + host) ||
      req.headers['sec-fetch-site'] === 'cross-site'
    ) {
      res.writeHead(403).end();
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; img-src 'self' " +
        media +
        "; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'"
    );
    if (req.url === '/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      clients.add(res);
      res.on('close', () => clients.delete(res));
      res.write('retry: 1500\n' + snapshot());
      return;
    }
    const path = req.url === '/overlay' ? 'index.html' : req.url.slice(1);
    if (
      req.url !== '/overlay' &&
      !/^(?:boot-\d+\.js|mark\.svg|_app\/(?:[\w-]+\/)*[\w.-]+\.(?:js|css|woff2|json))$/.test(path)
    ) {
      res.writeHead(404).end();
      return;
    }
    try {
      const bytes = await readFile(join(root, path));
      res.setHeader(
        'Content-Type',
        {
          js: 'text/javascript',
          html: 'text/html',
          css: 'text/css',
          woff2: 'font/woff2',
          svg: 'image/svg+xml',
          json: 'application/json'
        }[path.split('.').pop()]
      );
      res.end(
        path === 'index.html'
          ? bytes
              .toString()
              .replace('background: #101114', 'background: transparent')
              .replace('content="dark"', 'content="normal"')
          : bytes
      );
    } catch {
      res.writeHead(404).end();
    }
  }
  function close() {
    clearTimeout(reveal);
    clearTimeout(timer);
    timer = null;
    for (const res of clients) res.end('data: {"rows":[]}\n\n');
    clients.clear();
    server?.close();
    server?.closeAllConnections();
    server = null;
    url = '';
  }
  function configure(value) {
    settings = value;
    if (!value.enabled) {
      close();
      return '';
    }
    if (server) {
      update();
      return url;
    }
    return new Promise((resolve) => {
      const instance = (server = http.createServer(serve));
      instance.on('error', () => {
        if (instance === server) close();
        resolve('');
      });
      instance.listen(port, '127.0.0.1', () => {
        if (instance === server) url = 'http://127.0.0.1:' + instance.address().port + '/overlay';
        resolve(url);
      });
    });
  }
  return {
    configure,
    close: () => {
      clearInterval(heartbeat);
      close();
    },
    ingest,
    clear
  };
}
module.exports = { createOverlay, media };
