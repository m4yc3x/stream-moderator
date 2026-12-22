<script lang="ts">
  import { tick } from 'svelte';
  import ArrowDown from '@lucide/svelte/icons/arrow-down';
  import Ellipsis from '@lucide/svelte/icons/ellipsis';
  import ShieldCheck from '@lucide/svelte/icons/shield-check';
  import Settings2 from '@lucide/svelte/icons/settings-2';
  import Brand from './Brand.svelte';
  import { names, messageKey, type Message, type Platform } from './chats';
  let {
    list,
    platform,
    selected = null,
    only = null,
    readers = {},
    onselect,
    onopen,
    filtered = false,
    demo = false
  }: {
    list: Message[];
    platform?: Platform;
    selected?: Message | null;
    only?: Platform | null;
    readers?: Partial<Record<Platform, string>>;
    onselect: (m: Message) => void;
    onopen?: (p: Platform) => void;
    filtered?: boolean;
    demo?: boolean;
  } = $props();

  // Render a moving window of rows. Preserve a visible row's position when
  // paging in either direction, even for multi-line chat messages.
  const page = 180;
  let box: HTMLDivElement;
  let anchor = $state<string | null>(null);
  let moving = false;
  const lastStart = $derived(Math.max(0, list.length - page));
  const start = $derived(
    anchor === null
      ? lastStart
      : Math.min(
          lastStart,
          Math.max(
            0,
            list.findIndex((m) => messageKey(m) === anchor)
          )
        )
  );
  const rows = $derived(list.slice(start, start + page));
  function bottom() {
    anchor = null;
    void tick().then(() => {
      if (box) box.scrollTop = box.scrollHeight;
    });
  }
  async function scroll() {
    if (moving || !box || !rows.length) return;
    const gap = box.scrollHeight - box.clientHeight - box.scrollTop;
    if (gap < 28 && start === lastStart) {
      anchor = null;
      return;
    }
    if (anchor === null) anchor = messageKey(rows[0]);
    const next =
      box.scrollTop < 120
        ? Math.max(0, start - 70)
        : gap < 120
          ? Math.min(lastStart, start + 70)
          : start;
    if (next === start) return;
    const top = box.getBoundingClientRect().top;
    const target = Array.from(box.children).find((el) => el.getBoundingClientRect().bottom > top);
    if (!target) return;
    const y = target.getBoundingClientRect().top;
    moving = true;
    anchor = messageKey(list[next]);
    await tick();
    if (box && target.isConnected) box.scrollTop += target.getBoundingClientRect().top - y;
    moving = false;
  }
  $effect(() => {
    const last = list.at(-1);
    if (last && anchor === null)
      void tick().then(() => {
        if (box && anchor === null) box.scrollTop = box.scrollHeight;
      });
  });
  const clock = new Intl.DateTimeFormat([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23'
  });
  const palette = ['#88bfef', '#ffac8c', '#bba6ff', '#ebce7d', '#84dcc3', '#efa8d5', '#a6cc8b'];
  function color(author: string) {
    let h = 0;
    for (const c of author) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return palette[h % palette.length];
  }
</script>

<section class={['feed', { single: !platform }]}>
  {#if platform && demo}
    <button class="columnhead" onclick={() => platform && onopen?.(platform)} title="Reset demo">
      <Brand p={platform} /><strong>{names[platform]}</strong><span>Demo</span><Settings2
        size={16}
      />
    </button>
  {/if}
  <div class="lines" bind:this={box} onscroll={scroll}>
    {#each rows as msg (messageKey(msg))}
      {const archived = $derived(!demo && readers[msg.platform] !== msg.reader)}
      {const current = $derived(!!selected && messageKey(selected) === messageKey(msg))}
      <button
        class={['line', { removed: msg.removed, archived, current }]}
        disabled={archived || (!demo && msg.removed)}
        data-platform={msg.platform}
        data-channel={msg.channel}
        onclick={() => onselect(msg)}
        aria-pressed={current}
        title={(archived ? 'History · ' : '') + names[msg.platform] + ' · ' + msg.channel}
      >
        <time>{clock.format(msg.time)}</time>
        {#if !platform}
          <span class="source"><Brand p={msg.platform} size={15} />{names[msg.platform]}</span>
        {/if}
        <span class="words">
          {#if /moderator|owner|broadcaster/i.test(msg.role || '')}<ShieldCheck size={14} />{/if}
          <b style:color={color(msg.author)}><bdi>{msg.author}</bdi></b>
          <bdi>{msg.removed ? 'Message removed' : msg.body}</bdi>
        </span>
        {#if archived}<small>History</small>{:else}<span class="more">
            <Ellipsis size={18} />
          </span>{/if}
      </button>
    {:else}
      <div class="empty">
        {#if filtered}No matches
        {:else if only}Waiting for {names[only]} messages…
        {:else}Waiting for messages…{/if}
      </div>
    {/each}
  </div>
  {#if anchor !== null}<button class="jump soft" onclick={bottom}>
      <ArrowDown size={15} />Jump to latest
    </button>{/if}
</section>
