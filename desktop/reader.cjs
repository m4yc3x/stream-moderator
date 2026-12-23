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
  function image(node) {
    const alt = clean(
      node.alt ||
        node.title ||
        node.getAttribute('aria-label') ||
        node.getAttribute('shared-tooltip-text')
    ).slice(0, 100);
    for (const candidate of [
      node.getAttribute('data-src'),
      node.currentSrc,
      node.src,
      node.getAttribute('srcset')?.split(' ')[0]
    ]) {
      if (!candidate || !/^https:\/\/|^\/\//i.test(candidate)) continue;
      try {
        const url = new URL(candidate, location.href);
        if (
          url.protocol === 'https:' &&
          url.href.length < 2048 &&
          !url.username &&
          !url.password &&
          /\.(ytimg\.com|ggpht\.com|googleusercontent\.com|youtube\.com|jtvnw\.net|twitchcdn\.net|kick\.com|kickcdn\.com|7tv\.app|betterttv\.net|frankerfacez\.com)$/.test(
            url.hostname
          )
        )
          return { src: url.href, alt };
      } catch {}
    }
    return { alt };
  }
  function fragments(nodes) {
    const parts = [];
    let remaining = 2000;
    function visit(node) {
      if (!node || remaining <= 0 || parts.length >= 150) return;
      if (node.nodeType === 3) {
        const str = node.nodeValue.slice(0, remaining);
        remaining -= str.length;
        parts.push(str);
      } else if (node.nodeName === 'IMG') {
        const img = image(node);
        parts.push(img.src ? img : img.alt);
        remaining -= img.alt.length || 1;
      } else if (
        !node.hidden &&
        (node.nodeName !== 'BUTTON' || node.querySelector('img[alt]')) &&
        !['SVG', 'STYLE', 'SCRIPT'].includes(node.nodeName.toUpperCase())
      )
        node.childNodes.forEach(visit);
    }
    nodes.forEach(visit);
    return parts;
  }
  function afterAuthor(row, author) {
    const range = document.createRange();
    range.selectNodeContents(row);
    range.setStartAfter(author);
    const parts = fragments([range.cloneContents()]);
    if (typeof parts[0] === 'string') parts[0] = parts[0].replace(/^\s*:\s*/, '');
    return parts;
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
    let parts;
    if (yt) {
      parts = fragments([q(row, '#message')]);
      if (!parts.length) parts = fragments([q(row, '#sticker') || q(row, '#header-subtext')]);
    } else if (twitch) {
      const selector =
        '.text-fragment,.mention-fragment,.link-fragment,img.chat-image,[data-a-target="chat-message-text"],[data-a-target="emote-name"] img';
      const nodes = [...row.querySelectorAll(selector)].filter(
        (n) => !n.parentElement.closest(selector)
      );
      parts = nodes.length ? fragments(nodes) : afterAuthor(row, el);
    } else {
      const content = q(
        row,
        '[data-testid="chat-entry-content"],.chat-entry-content,[data-testid="chat-message-content"]'
      );
      parts = content && !content.contains(el) ? fragments([content]) : afterAuthor(row, el);
    }
    const body = clean(parts.map((p) => (typeof p === 'string' ? p : p.alt || '🖼')).join('')).slice(
      0,
      2000
    );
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
    const color = getComputedStyle(el).color;
    // Keep review queues out of the public browser source.
    const held = !!row.closest(
      '[is-held-for-review],[held-for-review],yt-live-chat-moderation-message-renderer,[data-a-target="automod-message"],[data-testid="held-message"]'
    );
    const badges = [];
    for (const node of row.querySelectorAll('img,yt-live-chat-author-badge-renderer,svg')) {
      if (badges.length >= 10) break;
      if (yt && !node.closest('#author-badges,yt-live-chat-author-badge-renderer')) continue;
      if (!yt && !(node.compareDocumentPosition(el) & 4)) continue;
      if (
        node.closest(
          '#author-photo,[data-a-target="chat-line-timestamp"],[data-a-target*="mod-action"],[data-a-target*="moderation"]'
        )
      )
        continue;
      if (
        node.closest('button') &&
        !node.closest('[class*="badge"],[data-a-target*="badge"],[data-testid*="badge"]')
      )
        continue;
      if (node.parentElement.closest('yt-live-chat-author-badge-renderer')) continue;
      const img = node.matches('img') ? node : q(node, 'img');
      const badge = img
        ? image(img)
        : {
            alt: clean(
              node.getAttribute('aria-label') ||
                node.getAttribute('tooltip-text') ||
                node.getAttribute('title') ||
                q(node, 'title')?.textContent
            ).slice(0, 80)
          };
      if (yt && node.matches('yt-live-chat-author-badge-renderer')) {
        const label = clean(
          node.getAttribute('aria-label') ||
            node.getAttribute('tooltip-text') ||
            node.getAttribute('shared-tooltip-text')
        ).slice(0, 100);
        if (node.getAttribute('type') === 'member' || /\bmember\b/i.test(label))
          badge.member = true;
        badge.alt = label || badge.alt || (badge.member ? 'Member' : '');
      }
      const svg = node.matches('svg') ? node : q(node, 'svg');
      if (!img && svg) {
        const path = [...svg.querySelectorAll('path')].map((p) => p.getAttribute('d')).join(' ');
        if (path && path.length < 5000 && /^[a-z0-9., +\\-]+$/i.test(path)) {
          badge.path = path;
          badge.viewBox = svg.getAttribute('viewBox') || '0 0 24 24';
          badge.fill = getComputedStyle(q(svg, 'path')).fill || getComputedStyle(svg).color;
        }
      }
      if (badge.src || badge.alt || badge.path) badges.push(badge);
    }
    return {
      held,
      color,
      badges,
      parts: !removed && parts.some((p) => typeof p !== 'string') ? parts : undefined,
      author,
      body: removed ? '' : body,
      removed,
      login,
      role,
      token,
      nativeId
    };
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
      const old = previous.get(row);
      let data = read(row);
      if (!data && old && row.matches('[is-deleted],[deleted]')) {
        data = { ...old.item, removed: true, body: '', parts: undefined };
      }
      if (!data) continue;
      if (
        old &&
        data.author === old.item.author &&
        data.token === old.item.token &&
        data.body === old.item.body &&
        data.removed === old.item.removed &&
        data.login === old.item.login &&
        JSON.stringify(data) === old.signature
      )
        continue;
      const same =
        old &&
        old.item.author === data.author &&
        old.item.token === data.token &&
        (data.removed || data.body === old.item.body || (yt && data.nativeId));
      const id = same ? old.item.id : reader + '-' + ++counter;
      const item = { id, time: same ? old.item.time : Date.now(), ...data };
      const rec = { row, item, signature: JSON.stringify(data) };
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
          'is-held-for-review',
          'held-for-review',
          'src',
          'srcset',
          'data-src',
          'alt',
          'author-type',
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
      if (yt) {
        let tries = 0,
          opened = false;
        const interval = setInterval(() => {
          if (++tries > 30 || !validPage()) {
            clearInterval(interval);
            return;
          }
          const menu = q(
            document,
            'yt-live-chat-header-renderer :is(yt-sort-filter-sub-menu-renderer,#view-selector,yt-dropdown-menu)'
          );
          if (!menu) return;
          const label = clean(
            q(menu, '#label,#label-text,.dropdown-trigger-text,#trigger')?.textContent
          );
          if (/^live chat$/i.test(label)) {
            clearInterval(interval);
            return;
          }
          if (!opened && /^top chat$/i.test(label)) {
            q(menu, '#trigger,button,tp-yt-paper-button')?.click();
            opened = true;
          }
          if (opened) {
            const live = [
              ...menu.querySelectorAll(
                'tp-yt-paper-item,a,[role="option"],yt-list-item-view-model,yt-dropdown-menu-item-renderer'
              )
            ].find((n) => /^live chat\b/i.test(clean(n.textContent)));
            if (live) {
              live.click();
              clearInterval(interval);
            }
          }
        }, 400);
      }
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
