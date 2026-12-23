<script lang="ts">
  import { onDestroy, tick } from 'svelte';
  import ArrowRight from '@lucide/svelte/icons/arrow-right';
  import Columns3 from '@lucide/svelte/icons/columns-3';
  import Rows3 from '@lucide/svelte/icons/rows-3';
  import Pause from '@lucide/svelte/icons/pause';
  import Play from '@lucide/svelte/icons/play';
  import Search from '@lucide/svelte/icons/search';
  import Settings2 from '@lucide/svelte/icons/settings-2';
  import X from '@lucide/svelte/icons/x';
  import LogIn from '@lucide/svelte/icons/log-in';
  import History from '@lucide/svelte/icons/history';
  import RotateCw from '@lucide/svelte/icons/rotate-cw';
  import Monitor from '@lucide/svelte/icons/monitor';
  import Maximize2 from '@lucide/svelte/icons/maximize-2';
  import Minimize2 from '@lucide/svelte/icons/minimize-2';
  import Brand from '../lib/Brand.svelte';
  import FeedView from '../lib/Feed.svelte';
  import Dialog from '../lib/Dialog.svelte';
  import {
    platforms,
    names,
    merge,
    messageKey,
    previewMember,
    historyOptions,
    historyLimit,
    parse,
    preview,
    loadChannels,
    saveChannels,
    type Platform,
    type Message,
    type Draft
  } from '../lib/chats';
  import { geometry, type Area } from '../lib/studio';
  import '@fontsource-variable/inter/index.css';
  import './app.css';

  import OverlaySettings from '../lib/OverlaySettings.svelte';
  import { saved } from '../lib/overlay';
  const ui = window.studio;
  let obs = $state(saved()),
    overlayUrl = $state('');
  $effect(() => {
    if (!ui?.overlay) return;
    const value = $state.snapshot(obs);
    localStorage.setItem('obs-v1', JSON.stringify(value));
    let current = true;
    ui.overlay(value).then((url) => {
      if (current) overlayUrl = url;
    });
    return () => {
      current = false;
    };
  });
  const { dock, schedule, report } = geometry();
  let applied = loadChannels(localStorage);
  let draft = $state<Draft>({ ...applied });
  let sources = $state<Partial<Draft>>({});
  let split = $state(localStorage.getItem('view') !== 'merged');
  let setup = $state(true);
  let demo = $state(false);
  let pending = $state(false);
  let error = $state('');
  let account = $state<Platform | null>(null),
    loginHost = $state('');
  let fit = $state(true);
  let watch = $state<Platform | null>(null);
  let focus = $state<Platform>('youtube');
  let expanded = $state<Area | null>(null);
  let problems = $state<Partial<Record<Area, string>>>({});
  let search = $state(false),
    query = $state('');
  let input = $state<HTMLInputElement>();
  let only = $state<Platform | null>(null);
  let historyPanels = $state<Platform[]>([]);
  let limit = $state(historyLimit(localStorage.getItem('historyLimit')));
  let draftLimit = $state(historyLimit(localStorage.getItem('historyLimit')));
  let messages = $state.raw<Message[]>([]);
  let frozen = $state.raw<Message[] | null>(null);
  let sample = $state<Message | null>(null),
    confirmation = $state('');
  let selected = $state<Message | null>(null),
    issue = $state('');
  let readers = $state<Partial<Record<Platform, string>>>({});
  let available = $derived(platforms.filter((p) => demo || sources[p]));
  const matches = $derived.by(() => {
    const term = query.trim().toLowerCase();
    const rows = frozen ?? messages;
    return term ? rows.filter((m) => (m.author + ' ' + m.body).toLowerCase().includes(term)) : rows;
  });
  let visible = $derived(only ? matches.filter((m) => m.platform === only) : matches);
  let counts = $derived.by(() => {
    const values = { youtube: 0, twitch: 0, kick: 0 };
    for (const m of matches) values[m.platform]++;
    return values;
  });
  let extra = $derived(split && watch && available.length === 3 ? available[0] : null);
  let chatReady = $state<Partial<Record<Platform, boolean>>>({});
  const stop = ui?.watch((e) => {
    const p = e.key;
    if (p !== 'account' && p !== 'video' && e.channel !== sources[p]) return;
    if (e.host) loginHost = e.host;
    if (e.wide !== undefined) expanded = e.wide ? p : null;
    if (e.state === 'Error') problems[p] = e.reason || 'Unable to load';
    if (e.state === 'Opening') {
      delete problems[p];
      if (p === 'video') fit = true;
    }
    if (p === 'account' || p === 'video') return;
    if (e.state === 'Opening' || e.state === 'Error') {
      delete readers[p];
      delete chatReady[p];
      if (selected?.platform === p) clearSelection();
      return;
    }
    const { reader, channel } = e;
    if (!reader || !channel) return;
    chatReady[p] = e.state === 'Watching';
    if (readers[p] !== reader) {
      if (selected?.platform === p) clearSelection();
      readers[p] = reader;
    }
    if (e.items?.length) {
      const rows = e.items.map((m) => ({ ...m, platform: p, channel, reader }));
      messages = merge(messages, rows, limit);
      if (selected && rows.some((m) => m.removed && messageKey(m) === messageKey(selected!)))
        clearSelection();
    }
  });
  onDestroy(() => stop?.());
  function clearSelection() {
    if (selected) void ui?.locate(selected.platform, '');
    selected = null;
    issue = '';
  }
  function layout(value: boolean) {
    clearSelection();
    split = value;
    expanded = null;
    frozen = null;
    query = '';
    search = false;
    only = null;
    historyPanels = [];
    issue = '';
    selected = null;
    localStorage.setItem('view', value ? 'split' : 'merged');
  }
  function showSetup() {
    draftLimit = limit;
    if (demo) {
      demo = false;
      messages = [];
    }
    error = '';
    expanded = null;
    setup = true;
  }
  function startDemo() {
    demo = true;
    setup = false;
    messages = preview();
    layout(false);
  }
  async function signIn(p: Platform | null) {
    if (!ui) {
      error = 'Run npm start to use the embedded sign-in panel.';
      return;
    }
    loginHost = '';
    account = p;
    expanded = null;
    try {
      await ui.account(p);
    } catch (e) {
      account = null;
      error = (e as Error).message;
    }
  }
  async function openChats() {
    if (!ui) {
      error = 'Use npm start to open the desktop workspace.';
      return;
    }
    if (pending) return;
    pending = true;
    error = '';
    try {
      const next: Partial<Draft> = {};
      for (const p of platforms) if (draft[p].trim()) next[p] = parse(p, draft[p]).name;
      const first = platforms.find((p) => !!next[p]);
      const preferred = localStorage.getItem('player') as Platform | 'none' | null;
      const video =
        preferred === 'none' ? null : preferred && next[preferred] ? preferred : first || null;
      const previous = sources;
      sources = next;
      try {
        await ui.setSources(next, video);
      } catch (e) {
        sources = previous;
        throw e;
      }
      limit = draftLimit;
      localStorage.setItem('historyLimit', String(limit));
      messages = merge(
        messages.filter((m) => m.channel === next[m.platform]),
        [],
        limit
      );
      for (const p of platforms)
        if (!next[p]) {
          delete readers[p];
          delete chatReady[p];
          delete problems[p];
        }

      focus = first || 'youtube';
      watch = video;
      applied = {
        youtube: draft.youtube.trim(),
        twitch: draft.twitch.trim(),
        kick: draft.kick.trim()
      };
      draft = { ...applied };
      saveChannels(localStorage, applied);
      setup = !first;
      layout(split);
    } catch (e) {
      error = (e as Error).message;
    } finally {
      pending = false;
    }
  }
  if (ui && (applied.twitch || applied.kick)) void openChats();
  async function switchVideo(val: string) {
    const p = platforms.find((item) => item === val) || null;
    watch = p;
    expanded = null;
    localStorage.setItem('player', p || 'none');
    await ui?.showPlayer(p);
  }
  function filter(p: Platform | null) {
    only = p;
    if (p) focus = p;
    clearSelection();
    historyPanels = [];
    expanded = null;
  }
  function toggleHistory(p: Platform) {
    historyPanels = historyPanels.includes(p)
      ? historyPanels.filter((x) => x !== p)
      : [...historyPanels, p];
    clearSelection();
  }
  async function toggleSearch() {
    search = !search;
    query = '';
    if (search) {
      await tick();
      input?.focus();
    }
  }
  function keys(e: KeyboardEvent) {
    if (e.key === 'Escape' && expanded) {
      expanded = null;
      return;
    }
    if (setup || split || sample || account || e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.key === 'Escape' && search) void toggleSearch();
    else if (e.target instanceof HTMLInputElement) return;
    else if (e.key === '/') {
      e.preventDefault();
      if (!search) void toggleSearch();
      else input?.focus();
    } else if (e.key.toLowerCase() === 'p') frozen = frozen ? null : messages;
  }
  async function inspect(m: Message) {
    if (demo) {
      sample = m;
      confirmation = '';
      return;
    }
    if (m.channel !== sources[m.platform] || m.reader !== readers[m.platform] || m.removed) return;
    historyPanels = historyPanels.filter((p) => p !== m.platform);
    focus = m.platform;
    selected = m;
    issue = '';
    expanded = null;
    await tick();
    if (!selected || messageKey(selected) !== messageKey(m)) return;
    report();
    const result = await ui
      ?.locate(m.platform, m.id, m.channel, m.reader)
      .catch(() => 'Could not locate the message.');
    if (selected && messageKey(selected) === messageKey(m)) issue = result || '';
  }
  function demoAction(m: Message) {
    messages = messages.map((row) => (row.id === m.id ? { ...row, removed: true, body: '' } : row));
    sample = null;
    frozen = null;
  }
</script>

<svelte:window onkeydown={keys} onresize={schedule} />
{#snippet pane(key: Area)}
  {#if problems[key]}
    <div class="failure">
      <p>{problems[key]}</p>
      <button class="soft" onclick={() => ui?.reload(key)}><RotateCw size={14} /> Retry</button>
    </div>
  {:else}
    <div class="surface" data-panel={key} {@attach (node) => dock(node, key).destroy}></div>
  {/if}
{/snippet}
{#snippet tools(key: Area)}
  <button
    class="icon"
    title="Reload panel"
    aria-label={'Reload ' + key}
    onclick={() => ui?.reload(key)}
  >
    <RotateCw size={15} />
  </button>
  <button
    class="icon"
    title={expanded ? 'Restore size' : 'Expand panel'}
    aria-label={'Expand ' + key}
    onclick={() => (expanded = expanded ? null : key)}
  >
    {#if expanded}<Minimize2 size={16} />{:else}<Maximize2 size={16} />{/if}
  </button>
{/snippet}
{#snippet chat(p: Platform, choose = false)}
  <section class="native">
    <div class="bar">
      {#if choose}
        {#each available as service}
          <button
            class={['pick', { chosen: p === service }]}
            title={names[service] + ' · ' + sources[service]}
            aria-pressed={p === service}
            aria-label={names[service] + ' controls'}
            onclick={() => {
              if (only) filter(service);
              else {
                focus = service;
                clearSelection();
                historyPanels = [];
              }
            }}
          >
            <Brand p={service} size={17} />{#if service === p}{names[service]}{/if}
          </button>
        {/each}
      {:else}
        <Brand {p} size={17} /><strong>{names[p]}</strong><span class="stream">{sources[p]}</span>
      {/if}
      <div class="push"></div>
      <button
        class={['icon', { on: historyPanels.includes(p) }]}
        aria-pressed={historyPanels.includes(p)}
        aria-label={names[p] + ' history'}
        title={historyPanels.includes(p) ? 'Return to live chat' : 'Message history'}
        onclick={() => toggleHistory(p)}
      >
        <History size={16} />
      </button>
      <button
        class="icon"
        title={'Sign in to ' + names[p]}
        aria-label={'Sign in to ' + names[p]}
        onclick={() => signIn(p)}
      >
        <LogIn size={16} />
      </button>
      {@render tools(p)}
    </div>
    {#if choose && selected}
      <button
        class="selection"
        onclick={() => {
          clearSelection();
        }}
      >
        <span>{issue || selected.author + ' · ' + selected.body}</span><X size={14} />
      </button>
    {/if}
    {#if historyPanels.includes(p)}
      <div class="history-head">
        <span>History · {names[p]}</span><button onclick={() => toggleHistory(p)}>
          Back to chat <X size={14} />
        </button>
      </div>
      {#key p}
        <FeedView
          list={messages.filter((m) => m.platform === p)}
          {readers}
          platform={p}
          onselect={inspect}
        />
      {/key}
    {:else}
      {@render pane(p)}
    {/if}
  </section>
{/snippet}
{#snippet player()}
  <section class="player">
    <div class="bar">
      <Monitor size={16} />
      <select
        aria-label="Video source"
        value={watch || 'none'}
        onchange={(e) => switchVideo(e.currentTarget.value)}
      >
        {#each available as p}<option value={p}>{names[p]} video</option>{/each}
        <option value="none">Hide video</option>
      </select>
      <div class="push"></div>
      <button
        class="pick"
        title={fit ? 'Show full site in player panel' : 'Fit video to panel'}
        onclick={() => {
          fit = !fit;
          void ui?.fit(fit);
        }}
      >
        {fit ? 'Site' : 'Player'}
      </button>
      {@render tools('video')}
    </div>
    {@render pane('video')}
  </section>
{/snippet}
<div class="app">
  <header>
    <div class="brand"><img width="26" height="26" src="/mark.svg" alt="" />Stream Moderator</div>
    {#if account}<div class="tools">
        {#if account === 'youtube'}<span class="notice">
            Google may restrict embedded sign-in.
          </span>{/if}<Brand p={account} /><strong>{loginHost || names[account]}</strong><button
          class="soft"
          onclick={() => signIn(null)}
        >
          Done <X size={15} />
        </button>
      </div>{:else if !setup}
      <div class="switch">
        <button
          aria-label="Merged"
          class={{ chosen: !split }}
          aria-pressed={!split}
          onclick={() => layout(false)}
        >
          <Rows3 size={15} /> <span>Merged</span>
        </button>
        <button
          aria-label="Columns"
          class={{ chosen: split }}
          aria-pressed={split}
          onclick={() => layout(true)}
        >
          <Columns3 size={15} /> <span>Columns</span>
        </button>
      </div>
      <div class="tools">
        {#if !demo && !watch}<button class="soft" onclick={() => switchVideo(available[0])}>
            <Monitor size={16} />Show video
          </button>{/if}
        {#if demo}<button class="demo" onclick={showSetup}>Exit demo <X size={13} /></button>{/if}
        {#if !split}<button
            class={['icon', { on: search }]}
            title="Search (/)"
            aria-label="Search"
            onclick={toggleSearch}
          >
            <Search size={18} />
          </button>
          <button
            class={['icon', { on: !!frozen }]}
            title={frozen ? 'Resume (P)' : 'Pause (P)'}
            aria-label={frozen ? 'Resume' : 'Pause'}
            onclick={() => (frozen = frozen ? null : messages)}
          >
            {#if frozen}<Play size={18} />{:else}<Pause size={18} />{/if}
          </button>
        {/if}<button class="icon" title="Channels" aria-label="Channels" onclick={showSetup}>
          <Settings2 size={19} />
        </button>
      </div>
    {/if}
  </header>

  {#if account}<main class="login">{@render pane('account')}</main>{:else if setup}
    <main class="setup">
      <form
        onsubmit={(e) => {
          e.preventDefault();
          void openChats();
        }}
      >
        <div class="heading">
          <h1>{available.length ? 'Channels' : 'Connect streams'}</h1>
          {#if available.length}
            <button
              class="icon"
              aria-label="Back to chat"
              type="button"
              onclick={() => {
                setup = false;
                draft = { ...applied };
                error = '';
              }}
            >
              <X size={19} />
            </button>
          {:else}
            <button class="demo" type="button" onclick={startDemo}>
              <Play size={13} /> Try demo
            </button>
          {/if}
        </div>
        <p>Twitch and Kick reconnect automatically. Add a new YouTube link each session.</p>
        {#each platforms as p}
          <div class="field">
            <div class="heading">
              <label for={p}><Brand {p} />{names[p]}</label>
              <button type="button" class="signin" onclick={() => signIn(p)}>
                Sign in <LogIn size={14} />
              </button>
            </div>
            <div class="entry">
              <input
                id={p}
                autocomplete="off"
                spellcheck="false"
                placeholder={p === 'youtube'
                  ? 'Live video URL or ID'
                  : p === 'twitch'
                    ? 'twitch.tv/channel or username'
                    : 'kick.com/channel or username'}
                bind:value={draft[p]}
              />
              {#if draft[p]}<button
                  class="icon"
                  type="button"
                  aria-label={'Clear ' + names[p]}
                  onclick={() => (draft[p] = '')}
                >
                  <X size={15} />
                </button>{/if}
            </div>
          </div>
        {/each}
        <label class="history-limit">
          Message history per platform
          <select aria-label="Message history per platform" bind:value={draftLimit}>
            {#each historyOptions as option}<option value={option}>
                {option.toLocaleString()} messages
              </option>{/each}
          </select>
        </label>
        {#if ui?.overlay}<OverlaySettings
            bind:o={obs}
            url={overlayUrl}
            member={previewMember(messages, draft.youtube)}
          />{/if}
        {#if error}<p class="error" role="alert">{error}</p>{/if}
        <button
          class="primary submit"
          disabled={pending || (!available.length && !platforms.some((p) => draft[p].trim()))}
        >
          {pending
            ? 'Opening…'
            : available.length
              ? platforms.some((p) => draft[p].trim())
                ? 'Update chats'
                : 'Disconnect all'
              : 'Open workspace'}
          <ArrowRight size={17} />
        </button>
      </form>
    </main>
  {:else}
    <main class="desk">
      {#if demo}
        <div class="workspace">
          {#if search}<div class="entry find">
              <input bind:this={input} bind:value={query} aria-label="Search messages" />
            </div>{/if}
          <div class="demoFeeds">
            {#each split ? available : [undefined] as p (p)}
              <FeedView
                platform={p}
                list={p ? visible.filter((m) => m.platform === p) : visible}
                onselect={inspect}
                onopen={() => (messages = preview())}
                filtered={!!query}
                demo
              />
            {/each}
          </div>
        </div>
      {:else if expanded === 'video'}
        {@render player()}
      {:else if expanded && expanded !== 'account'}
        {@render chat(expanded)}
      {:else if split}
        {#if watch}
          <div class={['rail', { stack: extra, alone: available.length === 1 }]}>
            {@render player()}
            {#if extra}{@render chat(extra)}{/if}
          </div>
        {/if}
        {#each available.filter((p) => p !== extra) as p (p)}{@render chat(p)}{/each}
      {:else}
        <div class="rail stack">
          {#if watch}{@render player()}{/if}
          {@render chat(focus, true)}
        </div>
        <section class="combined">
          <nav aria-label="Filter messages">
            <button
              class="pick"
              aria-label="All platforms"
              aria-pressed={!only}
              onclick={() => filter(null)}
            >
              All <span class="count">{matches.length}</span>
            </button>
            {#each available as p (p)}
              <button
                class="pick"
                aria-label={names[p]}
                aria-pressed={only === p}
                title={'Show ' + names[p] + ' · ' + sources[p]}
                onclick={() => filter(p)}
              >
                <Brand {p} size={16} />{names[p]}<span class="count">{counts[p]}</span>
                {#if chatReady[p] === false}<small>Check chat</small>{/if}
              </button>
            {/each}
            {#if frozen}<button class="resume" onclick={() => (frozen = null)}>
                <Play size={14} />Resume
              </button>{/if}
          </nav>
          {#if search}
            <div class="entry find">
              <Search size={16} /><input
                aria-label="Search messages"
                placeholder="Search chat or user"
                bind:this={input}
                bind:value={query}
              /><button class="icon" aria-label="Close search" onclick={toggleSearch}>
                <X size={15} />
              </button>
            </div>
          {/if}
          {#key only}
            <FeedView
              list={visible}
              {readers}
              {selected}
              {only}
              onselect={inspect}
              filtered={!!query}
            />
          {/key}
        </section>
      {/if}
    </main>
  {/if}
</div>
{#if sample}
  {const m = $derived(sample)}
  <Dialog title={names[m.platform] + ' · Demo'} close={() => (sample = null)}>
    <div class="quote">
      <bdi>{m.author}</bdi>
      <p>{m.body}</p>
    </div>
    {#if confirmation}
      <button class="danger wide" onclick={() => demoAction(m)}>Confirm {confirmation}</button>
    {:else}
      {#each ['Remove message', 'Time out', m.platform === 'youtube' ? 'Hide user' : 'Ban user'] as c}
        <button class="action" onclick={() => (confirmation = c)}>
          {c}<ArrowRight size={15} />
        </button>
      {/each}
    {/if}
  </Dialog>
{/if}
