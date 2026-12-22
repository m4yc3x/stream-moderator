<script lang="ts">
  import type { Platform } from './chats';
  let { p, size = 20 }: { p: Platform; size?: number } = $props();
</script>

<svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="currentColor">
  {#if p === 'youtube'}
    <rect x="0" y="4" width="24" height="16" rx="5" fill="#ff3346" />
    <path d="m10 8.5 6 3.5-6 3.5Z" fill="#fff" />
  {:else if p === 'twitch'}
    <path fill="#ad78ff" d="M4 1h19v14l-5 5h-5l-3.5 3.5H6V20H1V6z" />
    <path fill="#18181b" d="M6 3h15v11l-3 3h-5l-3 3v-3H6z" />
    <path fill="#d8c3ff" d="M11 6h2v6h-2zm5 0h2v6h-2z" />
  {:else}
    <path fill="#59ee30" d="M2 2h7v5h3V4h3V2h7v7h-3v2h-3v2h3v2h3v7h-7v-2h-3v-3H9v5H2z" />
  {/if}
</svg>
