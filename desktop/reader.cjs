// Runs in the isolated preload context of a single selected chat popout.
// Read rendered messages and use native controls only on explicit user input.
(() => {
  const { ipcRenderer } = require('electron');
  const site = location.hostname;
  const yt = site === 'www.youtube.com',
    twitch = site === 'www.twitch.tv';
  if (
    !(yt
      ? location.pathname === '/live_chat'
      : (twitch || site === 'kick.com') && /^\/popout\/[\w-]+\/chat\/?$/.test(location.pathname))
  )
    return;

  const reader = crypto.randomUUID();
  const rows = yt
    ? 'yt-live-chat-text-message-renderer,yt-live-chat-paid-message-renderer,yt-live-chat-membership-item-renderer,yt-live-chat-paid-sticker-renderer'
    : twitch
      ? '.chat-line__message,[data-a-target="chat-line-message"]'
      : '[data-index],[data-chat-entry-id],.chat-entry,[data-testid="chat-message"]';
  const root = yt
    ? 'yt-live-chat-item-list-renderer'
    : twitch
      ? '.chat-scrollable-area__message-container,[data-test-selector="chat-scrollable-area__message-container"],[data-a-target="chat-scroller"]'
      : '#chatroom-messages,#channel-chatroom,[data-testid="chat-messages"]';
  const authors = yt
    ? '#author-name'
    : twitch
      ? '.chat-author__display-name,[data-a-target="chat-message-username"],.chat-line__username'
      : '[data-testid="chat-entry-username"],[data-testid="username"],button[title].font-bold,button[title],a[title]';
  const records = new Map(),
    previous = new WeakMap();
  let counter = 0,
    started = false,
    expected,
    timer,
    lastReady;
  const q = (node, sel) => node.querySelector(sel);
  const clean = (str) => (str || '').replace(/\s+/g, ' ').trim();
  function text(node) {
    if (!node) return '';
    if (node.nodeType === 3) return node.nodeValue;
    if (node.nodeName === 'IMG')
      return node.getAttribute('alt') || node.getAttribute('title') || '';
    if (['BUTTON', 'SVG', 'STYLE', 'SCRIPT'].includes(node.nodeName) || node.hidden) return '';
    return Array.from(node.childNodes, text).join('');
  }
  function afterAuthor(row, author) {
    const range = document.createRange();
    range.selectNodeContents(row);
    range.setStartAfter(author);
    return text(range.cloneContents()).replace(/^\s*:\s*/, '');
  }
  function authorElement(row) {
    if (yt || twitch) return q(row, authors);
    const named = q(
      row,
      '[data-testid="chat-entry-username"],[data-testid="username"],button[title].font-bold'
    );
    return (
      named ||
      Array.from(row.querySelectorAll('button[title],a[title]')).find((el) => clean(el.textContent))
    );
  }
  function read(row) {
    const el = authorElement(row);
    const author = clean(el?.textContent).replace(/:$/, '').slice(0, 100);
    if (!el || !author) return null;
    const gone =
      row.hasAttribute('is-deleted') ||
      row.hasAttribute('deleted') ||
      !!q(
        row,
        '.chat-line__message--deleted,[data-a-target="chat-deleted-message-placeholder"],[data-testid="deleted-message"]'
      );
    let body;
    if (yt) body = text(q(row, '#message')) || text(q(row, '#header-subtext, #sticker'));
    else if (twitch) {
      const parts = row.querySelectorAll(
        '.text-fragment,.mention-fragment,.link-fragment,img.chat-image,[data-a-target="chat-message-text"],[data-a-target="emote-name"] img'
      );
      body =
        Array.from(parts)
          .filter(
            (n) =>
              !n.parentElement.closest(
                '.text-fragment,.mention-fragment,.link-fragment,[data-a-target="chat-message-text"]'
              )
          )
          .map(text)
          .join('') || afterAuthor(row, el);
    } else {
      const content = q(
        row,
        '[data-testid="chat-entry-content"],.chat-entry-content,[data-testid="chat-message-content"]'
      );
      body = content && !content.contains(el) ? text(content) : afterAuthor(row, el);
    }
    body = clean(body).slice(0, 2000);
    const removed =
      gone ||
      /^(<message deleted>|message deleted|this message (was|has been) deleted\.?)$/i.test(body);
    if (!body && !removed) return null;
    const role =
      row.getAttribute('author-type') ||
      q(row, 'img[alt="Moderator" i],img[alt="Broadcaster" i]')?.alt;
    const login =
      el.getAttribute('data-a-user') ||
      el.closest('[data-a-user]')?.getAttribute('data-a-user') ||
      author;
    const nativeId =
      row.getAttribute('data-chat-entry-id') ||
      row.getAttribute('data-message-id') ||
      (yt ? row.id : twitch ? row.getAttribute('data-id') : '') ||
      undefined;
    const token = nativeId || row.id || row.getAttribute('data-index') || '';
    return { author, body: removed ? '' : body, removed, login, role, token, nativeId };
  }
  function validPage() {
    return (
      expected &&
      expected.origin === location.origin &&
      expected.pathname === location.pathname &&
      (!yt || expected.searchParams.get('v') === new URL(location.href).searchParams.get('v'))
    );
  }
  function stillSame(record) {
    if (!record?.row.isConnected || !validPage()) return false;
    const value = read(record.row);
    return (
      value &&
      !value.removed &&
      value.author === record.item.author &&
      value.login === record.item.login &&
      value.body === record.item.body &&
      value.token === record.item.token &&
      previous.get(record.row) === record
    );
  }
  function emit(items, ready) {
    ipcRenderer.send('messages', { reader, items, ready });
  }
  const dirty = new Set();
  function queue(node) {
    const el = node.nodeType === 1 ? node : node.parentElement;
    if (!el) return;
    const parent = el.closest(rows);
    if (parent) dirty.add(parent);
    else el.querySelectorAll(rows).forEach((row) => dirty.add(row));
  }
  function flush(heartbeat = false) {
    timer = undefined;
    if (!validPage()) return;
    const items = [];
    for (const row of dirty) {
      if (!row.isConnected || row.parentElement?.closest(rows)) continue;
      if (highlight?.row === row && !stillSame(highlight)) {
        row.removeAttribute('data-moderator-selected');
        highlight = null;
      }
      const data = read(row),
        old = previous.get(row);
      if (!data) continue;
      if (
        old &&
        data.author === old.item.author &&
        data.token === old.item.token &&
        data.body === old.item.body &&
        data.removed === old.item.removed &&
        data.login === old.item.login
      )
        continue;
      const same =
        old && old.item.author === data.author && old.item.token === data.token && data.removed;
      const id = same ? old.item.id : reader + '-' + ++counter;
      const item = { id, time: same ? old.item.time : Date.now(), ...data };
      const rec = { row, item };
      records.set(id, rec);
      previous.set(row, rec);
      items.push(item);
    }
    dirty.clear();
    while (records.size > 1200) records.delete(records.keys().next().value);
    const ready = !!(q(document, root) || q(document, rows));
    if (heartbeat || items.length || lastReady !== ready) emit(items, ready);
    lastReady = ready;
  }
  const observer = new MutationObserver((changes) => {
    for (const m of changes) {
      if (m.type === 'childList') {
        const row = m.target.closest?.(rows);
        if (row) dirty.add(row);
        m.addedNodes.forEach(queue);
      } else queue(m.target);
    }
    if (!timer && dirty.size) timer = setTimeout(flush, 70);
  });
  function start(url) {
    expected = new URL(url);
    if (!validPage()) return;
    if (!started) {
      started = true;
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: [
          'is-deleted',
          'deleted',
          'data-index',
          'data-chat-entry-id',
          'data-message-id',
          'data-id',
          'id'
        ]
      });
      setInterval(() => {
        if (validPage()) emit([], !!(q(document, root) || q(document, rows)));
      }, 5000);
      queue(document.body);
      flush(true);
    } else
      emit(
        Array.from(records.values(), (r) => r.item),
        lastReady
      );
  }

  let highlight;
  function mark(rec) {
    if (highlight) highlight.row.removeAttribute('data-moderator-selected');
    highlight = rec;
    if (!document.querySelector('style[data-moderator-style]')) {
      const css = document.createElement('style');
      css.dataset.moderatorStyle = '';
      css.textContent =
        '[data-moderator-selected]{box-shadow:inset 3px 0 #73ebc6!important;background-color:rgba(50,177,144,.21)!important} [data-moderator-selected] #menu,[data-moderator-selected] #menu-button{opacity:1!important;visibility:visible!important;display:flex!important}';
      document.head.append(css);
    }
    rec.row.setAttribute('data-moderator-selected', '');
  }
  ipcRenderer.on('clear-mark', () => {
    highlight?.row.removeAttribute('data-moderator-selected');
    highlight = null;
  });
  ipcRenderer.on('start', (_, url) => start(url));
  ipcRenderer.on('locate', (_, request, id) => {
    const rec = records.get(id);
    function reply(error) {
      ipcRenderer.send('located', request, error);
    }
    if (!stillSame(rec)) return reply('That message has left the live chat.');
    const row = rec.row;
    mark(rec);
    row.scrollIntoView({ block: 'center', behavior: 'instant' });
    row.animate?.(
      [
        { backgroundColor: '#277a67', outline: '2px solid #72ebc6' },
        { backgroundColor: 'transparent', outline: '2px solid transparent' }
      ],
      { duration: 4800 }
    );
    const button = yt
      ? q(row, '#menu-button button,button#menu-button') ||
        q(row, '#menu-button yt-icon-button,#menu-button')
      : authorElement(row);
    if (!button) return reply('Message highlighted. Use its chat controls.');
    // Open only the menu. All moderation and confirmation clicks belong to the user.
    if (yt && button.getAttribute('aria-expanded') === 'true') return reply();
    if (yt && document.querySelector('yt-live-chat-menu-popup-renderer')) document.body.click();
    if (!stillSame(rec)) return reply('That message has left the live chat.');
    button.focus?.({ preventScroll: true });
    button.click();
    reply();
  });
})();
