// Local, offline test of the packaged desktop shell with in-memory site fixtures.
const { app, BrowserWindow } = require('electron');
const { createWindow } = require('../desktop/main.cjs');
const assert = require('node:assert/strict');
const { mkdtempSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
app.setPath(
  'userData',
  process.env.MODERATOR_TEST_PROFILE || mkdtempSync(join(tmpdir(), 'moderator-test-'))
);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const rows = {
  youtube:
    '<yt-live-chat-text-message-renderer id="yt1"><b id="author-name">Alice</b><span id="message">Sample from YouTube</span><div id="menu-button"><button onclick="document.body.dataset.open=1">Menu</button></div></yt-live-chat-text-message-renderer>',
  twitch:
    '<div class="chat-line__message" data-id="m1"><span class="chat-author__display-name" onclick="document.body.dataset.open=1">Bob</span><span class="text-fragment">Sample from Twitch</span></div>',
  kick: '<div id="chatroom-messages"><div data-index="1"><button title="Carl" onclick="document.body.dataset.open=1">Carl</button>: Sample from Kick</div></div>'
};
function fixture(ses, p) {
  ses.protocol.handle('https', (req) => {
    const chat = /live_chat|popout/.test(req.url);
    const html = chat
      ? rows[p]
      : '<div id="movie_player" class="video-player"><video muted autoplay></video></div><script>const canvas=document.createElement("canvas");const g=canvas.getContext("2d");const v=document.querySelector("video");v.srcObject=canvas.captureStream(10);setInterval(()=>{g.fillStyle="#23384a";g.fillRect(0,0,300,150);g.fillStyle="white";g.fillText("Video fixture",116,75)},100)</script>';
    return new Response(
      '<!doctype html><body style="background:#15181b;color:white">' + html + '</body>',
      { headers: { 'Content-Type': 'text/html' } }
    );
  });
}
async function run() {
  const { win, panes } = createWindow({ fixture, hidden: true });
  const host = win.webContents;
  host.on('console-message', (e) => {
    if (e.level === 'error') console.log(e.message);
  });
  host.on('did-fail-load', (_e, c, d, url) => console.error(c, d, url));
  const js = (code) => host.executeJavaScript(code);
  const click = (selector) =>
    js('document.querySelector(' + JSON.stringify(selector) + ').click()');
  async function until(fn, msg) {
    for (let i = 0; i < 100; i++) {
      await wait(60);
      if (await fn()) return;
    }
    console.log(await js('document.body.innerText.slice(0,500)'));
    console.log([...panes.values()].map((o) => [o.key, o.view.getBounds(), o.view.getVisible?.()]));
    throw Error(msg);
  }
  if (process.argv.includes('--check-restart')) {
    await until(
      () => panes.has('twitch') && panes.has('kick') && panes.has('video'),
      'reconnect saved channels'
    );
    assert.equal(await js('localStorage.getItem("historyLimit")'), '500');
    assert.equal(panes.has('youtube'), false);
    assert.equal(panes.get('twitch').url, 'https://www.twitch.tv/popout/sample/chat');
    assert.equal(panes.get('kick').url, 'https://kick.com/popout/other-channel/chat');
    assert.equal(panes.get('video').p, 'twitch');
    await click('[aria-label="Channels"]');
    await until(() => js('!!document.querySelector("form")'), 'restored settings');
    assert.deepEqual(
      await js('Array.from(document.querySelectorAll("form .entry input"),n=>n.value)'),
      ['', 'https://www.twitch.tv/Sample', 'https://kick.com/Other-Channel/']
    );
    console.log('PASS. Fresh process restored Twitch and Kick without the old YouTube stream.');
    return;
  }
  await until(() => js('!!document.querySelector("form")'), 'setup');
  await click('details summary');
  assert.ok(await js('!!document.querySelector(".preview svg[aria-label=\\"YouTube member\\"]")'));
  assert.equal(await js('document.querySelector(".preview small")'), null);
  await click('details input[type=checkbox]');
  await until(() => js('!!document.querySelector("details code")'), 'overlay enabled');
  const overlayURL = await js('document.querySelector("details code").textContent');
  await click('.signin');
  await until(
    () => panes.has('account') && panes.get('account').view.getBounds().width > 800,
    'inline sign-in'
  );
  assert.equal(BrowserWindow.getAllWindows().length, 1);
  await click('header .soft');
  await until(() => !panes.has('account'), 'close account');
  await js(
    `for(const [id,value] of Object.entries({youtube:'AbC_345-890',twitch:'https://www.twitch.tv/Sample',kick:'https://kick.com/Other-Channel/'})){const input=document.getElementById(id);input.value=value;input.dispatchEvent(new Event("input",{bubbles:true}))}`
  );
  await js(
    'const limit=document.querySelector("form select"); limit.value="500";limit.dispatchEvent(new Event("change",{bubbles:true}))'
  );
  await click('.submit');
  await until(
    () => panes.size === 4 && [...panes.values()].every((o) => o.view.getBounds().y > 20),
    'four docked panels'
  );
  const obs = new BrowserWindow({ show: false, webPreferences: { partition: 'test-obs' } });
  const browser = obs.webContents;
  browser.on('console-message', (e) => {
    if (e.level === 'error') console.error(e.message);
  });
  browser.session.protocol.handle(
    'https',
    () =>
      new Response(
        '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><circle cx="16" cy="16" r="16" fill="red"/></svg>',
        { headers: { 'Content-Type': 'image/svg+xml' } }
      )
  );
  await obs.loadURL(overlayURL);
  const read = (code) => browser.executeJavaScript(code);
  await until(() => read('document.querySelectorAll(".card").length===3'), 'OBS all platforms');
  assert.equal(
    await read('getComputedStyle(document.documentElement).backgroundColor'),
    'rgba(0, 0, 0, 0)'
  );
  await panes
    .get('youtube')
    .wc.executeJavaScript(
      `document.querySelector('#message').insertAdjacentHTML('beforeend','<img alt=":win_one:" src="https://yt3.ggpht.com/test">')`
    );
  await until(
    () => read('document.querySelector(".emote")?.naturalWidth===32'),
    'YouTube custom emoji'
  );
  assert.equal(await read('document.querySelectorAll(".card").length'), 3);
  await obs.loadURL(overlayURL);
  await until(() => read('document.querySelectorAll(".card").length===3'), 'OBS reconnect');
  await click('[aria-label="Channels"]');
  await until(() => js('!!document.querySelector("details")'), 'overlay settings');
  await js(
    `{const slider=document.querySelector('details input[type=range]');slider.value='27';slider.dispatchEvent(new Event('input',{bubbles:true}))}`
  );
  await until(
    () => read('getComputedStyle(document.querySelector(".stack")).gap==="27px"'),
    'live style change'
  );
  await click('[aria-label="Back to chat"]');
  await panes
    .get('youtube')
    .wc.executeJavaScript("document.querySelector('#yt1').setAttribute('is-deleted','')");
  await until(() => read('document.querySelectorAll(".card").length===2'), 'OBS deletion');
  await panes
    .get('youtube')
    .wc.executeJavaScript("document.querySelector('#yt1').removeAttribute('is-deleted')");
  await until(() => read('document.querySelectorAll(".card").length===3'), 'OBS restored');
  obs.destroy();
  console.log('PASS. Transparent OBS page, merged sources and YouTube image.');
  const initial = panes.get('video').wc;

  await until(
    () =>
      initial.executeJavaScript(
        '!!document.querySelector("[data-stream-player] video") && document.querySelector("video").currentTime>0'
      ),
    'video playback'
  );
  assert.equal(BrowserWindow.getAllWindows().length, 1);
  console.log(
    'Video playing, panels:',
    [...panes].map(([k, o]) => [k, o.view.getBounds()])
  );
  for (const width of [960, 1280, 1440]) {
    win.setContentSize(width, 780);
    await wait(240);
    const boxes = [...panes.values()].map((o) => o.view.getBounds());
    for (const a of boxes)
      for (const b of boxes)
        if (a !== b) {
          assert.ok(
            a.x + a.width <= b.x + 1 ||
              b.x + b.width <= a.x + 1 ||
              a.y + a.height <= b.y + 1 ||
              b.y + b.height <= a.y + 1,
            'panels overlap'
          );
        }
  }
  await click('[aria-label="Merged"]');
  await until(() => js('document.querySelectorAll(".line").length===3'), 'merged messages');
  for (const p of ['youtube', 'kick', 'twitch']) {
    const author = { youtube: 'Alice', kick: 'Carl', twitch: 'Bob' }[p];
    await js(
      `Array.from(document.querySelectorAll('.line')).find(el=>el.textContent.includes('${author}')).click()`
    );
    await until(
      () => panes.get(p).wc.executeJavaScript('document.body.dataset.open==="1"'),
      'inline controls ' + p
    );
    await until(
      () =>
        ['youtube', 'kick', 'twitch'].every(
          (key) => panes.get(key).view.getVisible() === (key === p)
        ),
      'only the selected source panel should be visible: ' + p
    );
    assert.equal(await js('document.querySelectorAll("dialog").length'), 0);
    assert.equal(panes.get('video').wc, initial);
    assert.equal(BrowserWindow.getAllWindows().length, 1);
  }
  for (const service of ['Twitch', 'YouTube', 'Kick', 'Twitch']) {
    await click('nav [aria-label="' + service + '"]');
    const p = service.toLowerCase();
    await until(() => panes.get(p).view.getVisible(), service + ' filter activates matching chat');
    assert.deepEqual(
      await js(
        'Array.from(document.querySelectorAll(".combined .line"),n=>[n.dataset.platform,n.querySelector(".source").textContent.trim()])'
      ),
      [[p, service]]
    );
    assert.equal(
      await js('document.querySelector("nav [aria-pressed=true]").getAttribute("aria-label")'),
      service
    );
  }
  await click('nav [aria-label="All platforms"]');
  await until(() => js('document.querySelectorAll(".line").length===3'), 'all sources');
  await click('.line[data-platform="twitch"]');
  // A reconnect must invalidate the selected message, even with the list paused.
  await click('[aria-label="Pause"]');
  const twitch = panes.get('twitch').wc;
  const loaded = new Promise((resolve) => twitch.once('did-finish-load', resolve));
  await click('[aria-label="Reload twitch"]');
  await loaded;
  await wait(250);
  assert.equal(
    await js('document.querySelectorAll(".selection").length'),
    0,
    'stale selection after chat reload'
  );
  assert.equal(
    await js('document.querySelectorAll(".line.archived:disabled").length'),
    1,
    'old chat rows must be read-only while paused'
  );
  await click('[aria-label="Resume"]');
  await until(() => js('document.querySelectorAll(".line").length===3'), 'resume refreshed chat');
  // A background source must keep contributing to merged history while hidden.
  await panes.get('kick').wc
    .executeJavaScript(`const messages=document.getElementById('chatroom-messages');
    for(let i=1;i<=510;i++){
      const row=document.createElement('div'); row.dataset.index=i+1;
      row.innerHTML='<button title="Carl">Carl</button>: history-'+i;
      messages.append(row);
    }`);
  await until(
    () => js(`document.querySelector('nav [aria-label="Kick"] .count').textContent==='500'`),
    'history capped per platform'
  );
  await click('nav [aria-label="Kick"]');
  await until(
    () =>
      js(
        `document.querySelector('.combined .line:last-child').textContent.includes('history-510')`
      ),
    'latest history'
  );
  const oldest = async (selector) => {
    for (let i = 0; i < 6; i++) {
      await js(
        '(()=>{ const el=document.querySelector(' +
          JSON.stringify(selector + ' .lines') +
          '); el.scrollTop=0;el.dispatchEvent(new Event("scroll")); })()'
      );
      await wait(120);
    }
    assert.match(
      await js('document.querySelector(' + JSON.stringify(selector + ' .line') + ').textContent'),
      /history-11\s*$/
    );
    await click(selector + ' .jump');
    await until(
      () =>
        js(
          'document.querySelector(' +
            JSON.stringify(selector + ' .line:last-child') +
            ').textContent.includes("history-510")'
        ),
      'jump to latest'
    );
  };
  await oldest('.combined');
  await click('nav [aria-label="All platforms"]');
  await until(
    () =>
      js(`document.querySelector('nav [aria-label="All platforms"] .count').textContent==='502'`),
    'all platforms retain their own rows'
  );
  await click('nav [aria-label="YouTube"]');
  await until(
    () => js('document.querySelector(".combined .line")?.dataset.platform==="youtube"'),
    'quiet platform still available'
  );
  assert.equal(
    await js('document.querySelector(".combined .line .source").textContent.trim()'),
    'YouTube'
  );
  await click('nav [aria-label="All platforms"]');
  await click('[aria-label="Columns"]');
  await click('[aria-label="Kick history"]');
  await until(() => js('!!document.querySelector(".native .lines")'), 'column history opens');
  await oldest('.native');
  await click('[aria-label="Kick history"]');
  await until(() => panes.get('kick').view.getVisible(), 'return to live chat');
  console.log('PASS. Source routing, filtering, pause, reload, capped and scrollable history.');
  await wait(150);
  assert.equal(panes.get('video').wc, initial);
  await js(
    'const s=document.querySelector("select"); s.value="twitch"; s.dispatchEvent(new Event("change",{bubbles:true}))'
  );
  await until(() => panes.get('video')?.p === 'twitch', 'change video');
  assert.ok(initial.isDestroyed());
  await click('[aria-label="Channels"]');
  await until(() => js('!!document.querySelector("form")'), 'settings');
  assert.deepEqual(await js('JSON.parse(localStorage.getItem("channels"))'), {
    twitch: 'https://www.twitch.tv/Sample',
    kick: 'https://kick.com/Other-Channel/'
  });
  await click('[aria-label="Clear YouTube"]');
  await click('[aria-label="Back to chat"]');
  await click('[aria-label="Channels"]');
  assert.equal(await js('document.querySelector("#youtube").value'), 'AbC_345-890');
  host.session.flushStorageData();
  console.log(
    'PASS. One window, inline account, video, responsive panels, merged chat, native menus, video switching.'
  );
}
const timeout = setTimeout(() => app.exit(1), 30000);
app
  .whenReady()
  .then(run)
  .then(() => {
    clearTimeout(timeout);
    app.exit(0);
  })
  .catch((e) => {
    console.error(e);
    app.exit(1);
  });
