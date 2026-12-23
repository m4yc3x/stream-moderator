<script lang="ts">
  import Brand from './Brand.svelte';
  import Rich from './Rich.svelte';
  import type { Row, Options } from './overlay';
  let { rows, o }: { rows: Row[]; o: Options } = $props();
</script>

<div
  class={['stack', { motion: o.motion }]}
  style:gap={o.gap + 'px'}
  style:padding={o.margin + 'px'}
  style:font-size={o.size + 'px'}
  style:color={o.text}
  style:--author={o.name + 'px'}
  style:--icon={o.icon + 'px'}
  style:--emote={o.emoji + 'px'}
  style:text-shadow={o.shadow ? '0 1px 3px #000b' : 'none'}
>
  {#each rows.slice(-o.count) as msg (msg.key)}
    <div
      class="card"
      style:padding={o.padding + 'px'}
      style:border-radius={o.radius + 'px'}
      style:background={o.background +
        Math.round(2.55 * o.opacity)
          .toString(16)
          .padStart(2, '0')}
    >
      {#if o.icons}<span><Brand p={msg.platform} size={o.icon} /></span>{/if}
      <Rich {msg} badges={o.badges} emotes={o.emotes} />
    </div>
  {/each}
</div>

<style>
  .stack {
    box-sizing: border-box;
    position: absolute;
    inset: 0;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    font-family: 'Inter Variable', sans-serif;
    line-height: 1.4;
  }
  .card {
    flex: none;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }
  span {
    display: inline-flex;
    vertical-align: middle;
    margin-right: 0.35em;
  }
  .motion .card {
    animation: enter 0.2s ease-out;
  }
  @keyframes enter {
    from {
      opacity: 0;
      transform: translateY(8px);
    }
  }
</style>
