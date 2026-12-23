import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { parse } from '../src/lib/chats.ts';
const script = readFileSync('desktop/reader.cjs', 'utf8');
const examples = {
  youtube:
    '<yt-live-chat-item-list-renderer><yt-live-chat-text-message-renderer id="message1"><span id="author-name">Alice</span><span id="message">Hi <img alt="test"></span><div id="menu-button"><button>menu</button></div></yt-live-chat-text-message-renderer></yt-live-chat-item-list-renderer>',
  twitch:
    '<div class="chat-line__message"><button aria-label="Ban user"></button><span class="chat-author__display-name" data-a-user="alice">Alice</span><span class="text-fragment">Hi </span><img class="chat-image" alt="test"></div>',
  kick: '<div id="chatroom-messages"><div data-index="10"><button title="Alice" class="font-bold">Alice</button>: <span>Hi test</span><button title="Delete message"></button></div></div>'
};
async function start(t, p) {
  const url = parse(p, p === 'youtube' ? 'abcDEf12345' : 'test').url;
  const dom = new JSDOM(examples[p], { url, runScripts: 'outside-only' });
  t.after(() => dom.window.close());
  const win = dom.window;
  win.Element.prototype.getClientRects = () => [{}];
  const messages = [];
  const listeners = {};
  let result;
  win.require = () => ({
    ipcRenderer: {
      on: (topic, fn) => (listeners[topic] = fn),
      send: (topic, data, error) => {
        if (topic === 'messages') messages.push(...data.items);
        else result = error;
      }
    }
  });
  win.Element.prototype.scrollIntoView = () => {};
  win.eval(script);
  listeners.start(null, url);
  const locate = () => {
    listeners.locate(null, 1, messages[0].id);
    return result;
  };
  return { messages, locate, doc: win.document };
}
for (const p of Object.keys(examples)) {
  test(p + ' reads author and emotes from the source row', async (t) => {
    const { messages } = await start(t, p);
    assert.equal(messages.length, 1);
    assert.equal(messages[0].author, 'Alice');
    assert.equal(messages[0].body, 'Hi test');
  });
}
test('recycled Kick rows are rejected', async (t) => {
  const { doc, locate } = await start(t, 'kick');
  doc.querySelector('[data-index]').dataset.index = '15';
  assert.match(locate(), /left the live chat/);
});
test('Twitch opens the user card without clicking any mod actions', async (t) => {
  const { doc, locate } = await start(t, 'twitch');
  let actions = 0,
    opened = 0;
  doc.querySelector('button').onclick = () => actions++;
  doc.querySelector('.chat-author__display-name').onclick = () => opened++;
  assert.equal(locate(), undefined);
  assert.equal(actions, 0);
  assert.equal(opened, 1);
});
test('YouTube opens the actual menu and tracks native deletion', async (t) => {
  const { doc, messages, locate } = await start(t, 'youtube');
  let opened = 0;
  doc.querySelector('button').onclick = () => opened++;
  assert.equal(locate(), undefined);
  assert.equal(opened, 1);
  doc.querySelector('#message1').setAttribute('is-deleted', '');
  await new Promise((r) => setTimeout(r, 150));
  assert.equal(messages[1].id, messages[0].id);
  assert.equal(messages[1].removed, true);
  assert.match(locate(), /left the live chat/);
});
for (const [platform, domain] of Object.entries({
  youtube: 'yt3.ggpht.com',
  twitch: 'static-cdn.jtvnw.net',
  kick: 'files.kick.com'
})) {
  test(platform + ' preserves lazy custom emoji, badge and author color', async (t) => {
    const { doc, messages } = await start(t, platform);
    const author = doc.querySelector('#author-name,.chat-author__display-name,button.font-bold');
    author.style.color = 'rgb(81, 230, 153)';
    author.insertAdjacentHTML(
      'beforebegin',
      '<span id="author-badges"><img alt="Member" src="https://' + domain + '/badge"></span>'
    );
    const img = doc.querySelector('#message img,.chat-image') || doc.createElement('img');
    if (!img.isConnected) author.nextElementSibling.append(img);
    img.alt = ':win_one:';
    img.src = 'https://' + domain + '/animated.gif';
    await new Promise((r) => setTimeout(r, 150));
    const m = messages.at(-1);
    assert.equal(m.color, 'rgb(81, 230, 153)');
    assert.equal(m.badges[0].alt, 'Member');
    assert.equal(m.parts.at(-1).src, img.src);
    assert.ok(m.body.includes(':win_one:'));
    img.src = 'https://tracking.invalid/pixel';
    await new Promise((r) => setTimeout(r, 150));
    assert.equal(messages.at(-1).parts, undefined);
  });
}
test('YouTube selects Live chat when the menu starts on Top chat', async (t) => {
  const { doc } = await start(t, 'youtube');
  doc.body.insertAdjacentHTML(
    'afterbegin',
    '<yt-live-chat-header-renderer><yt-sort-filter-sub-menu-renderer><button id="trigger"><span id="label">Top chat</span></button><tp-yt-paper-item>Live chat</tp-yt-paper-item></yt-sort-filter-sub-menu-renderer></yt-live-chat-header-renderer>'
  );
  let selected = false;
  doc.querySelector('tp-yt-paper-item').onclick = () => (selected = true);
  await new Promise((r) => setTimeout(r, 600));
  assert.equal(selected, true);
});
