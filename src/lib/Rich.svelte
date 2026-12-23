<script lang="ts">
  import type { Message } from './chats';
  let {
    msg,
    badges = true,
    emotes = true,
    fallback = '#89eacc'
  }: {
    msg: Pick<
      Message,
      'platform' | 'author' | 'role' | 'body' | 'badges' | 'color' | 'parts' | 'removed'
    >;
    badges?: boolean;
    emotes?: boolean;
    fallback?: string;
  } = $props();
  let broken = $state<Record<string, boolean>>({});
  function failed(e: Event) {
    const img = e.currentTarget as HTMLImageElement;
    img.replaceWith(document.createTextNode(img.alt || '◈'));
  }
</script>

{#snippet star()}
  <svg role="img" aria-label="YouTube member" viewBox="0 0 24 24">
    <title>YouTube member</title>
    <path
      fill="#2ba640"
      fill-rule="evenodd"
      d="M12 1a11 11 0 1 0 0 22 11 11 0 1 0 0-22Zm0 3.6 2.25 4.7 5.15.7-3.75 3.65.92 5.15L12 16.35 7.43 18.8l.92-5.15L4.6 10l5.15-.7Z"
    />
  </svg>
{/snippet}
{#if badges}
  {#each msg.badges || [] as badge}
    {#if badge.src && !broken[badge.src]}<img
        src={badge.src}
        alt={badge.alt}
        referrerpolicy="no-referrer"
        onerror={() => {
          if (badge.src) broken[badge.src] = true;
        }}
      />
    {:else if badge.path}<svg aria-label={badge.alt} viewBox={badge.viewBox} fill={badge.fill}>
        <path d={badge.path} />
      </svg>
    {:else if msg.platform === 'youtube' && (badge.member || /\bmember\b/i.test(badge.alt) || msg.role === 'member')}{@render star()}{:else}<small>
        {badge.alt}
      </small>{/if}
  {:else}
    {#if msg.platform === 'youtube' && msg.role === 'member'}{@render star()}{:else if msg.role && /moderator|owner|broadcaster|member/i.test(msg.role)}<small>
        {msg.role}
      </small>{/if}
  {/each}
{/if}
<b style:color={msg.color || fallback}><bdi>{msg.author}</bdi></b>
<bdi>
  {#if msg.removed}Message removed{:else if emotes && msg.parts}
    {#each msg.parts as part}{#if typeof part === 'string'}{part}{:else}<img
          class="emote"
          src={part.src}
          alt={part.alt}
          referrerpolicy="no-referrer"
          onerror={failed}
        />{/if}{/each}
  {:else}{msg.body}{/if}
</bdi>

<style>
  img,
  svg {
    height: var(--icon, 1.1em);
    width: auto;
    max-width: 3em;
    vertical-align: middle;
    object-fit: contain;
    margin-right: 0.18em;
  }
  svg {
    width: var(--icon, 1.1em);
  }
  img.emote {
    height: var(--emote, 1.45em);
    margin: 0 0.04em;
  }
  b {
    font-size: var(--author, inherit);
    margin-right: 0.28em;
  }
  small {
    font-size: 0.68em;
    border-radius: 0.3em;
    background: #80879155;
    padding: 0.15em 0.32em;
    margin-right: 0.25em;
  }
</style>
