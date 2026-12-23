<script lang="ts">
  import { defaults, type Row, type Options } from './overlay';
  import Cards from './Cards.svelte';
  let {
    o = $bindable(),
    url,
    member
  }: { o: Options; url: string; member?: NonNullable<Row['badges']>[number] } = $props();
  let copied = $state(false);
  const sliders = [
    ['gap', 'Card spacing', 0, 48],
    ['padding', 'Card padding', 0, 48],
    ['margin', 'Outer margin', 0, 80],
    ['radius', 'Corner radius', 0, 50],
    ['opacity', 'Card opacity', 0, 100],
    ['name', 'Name size', 10, 64],
    ['size', 'Message size', 10, 64],
    ['icon', 'Icon size', 10, 60],
    ['emoji', 'Emote size', 12, 96],
    ['count', 'Max messages', 1, 50],
    ['delay', 'Display delay', 0, 30],
    ['lifetime', 'Hide after', 0, 180]
  ] as const;
  const switches = [
    ['icons', 'Platform icons'],
    ['badges', 'Badges'],
    ['emotes', 'Emote images'],
    ['shadow', 'Text shadow'],
    ['motion', 'Animate arrivals']
  ] as const;
  let sample: Row[] = $derived([
    {
      key: '1',
      time: 0,
      platform: 'youtube',
      author: '@Nova',
      color: '#78dbfc',
      body: 'That landing! 🚀',
      badges: member ? [member] : [],
      role: 'member'
    },
    {
      key: '2',
      time: 0,
      platform: 'twitch',
      author: 'Sage',
      color: '#c39afa',
      body: 'One more run?'
    },
    { key: '3', time: 0, platform: 'kick', author: 'Milo', color: '#a6eb6d', body: 'Let’s go! 🔥' }
  ]);
</script>

<details>
  <summary>
    OBS chat overlay <span>{o.enabled ? (url ? 'Live' : 'Unavailable') : 'Off'}</span>
  </summary>
  <label><input type="checkbox" bind:checked={o.enabled} /> Enable local browser source</label>
  {#if o.enabled}
    {#if url}
      <div class="copy">
        <code>{url}</code><button
          class="soft"
          type="button"
          onclick={async () => {
            await window.studio?.copyOverlay(url);
            copied = true;
            setTimeout(() => (copied = false), 1800);
          }}
        >
          {copied ? 'Copied' : 'Copy URL'}
        </button>
      </div>
      <p>
        Paste into an OBS Browser source. Keep Stream Moderator open. Changes save automatically.
      </p>
    {:else}<p>Cannot start on port 3939. Free the port and toggle the overlay on again.</p>{/if}
  {/if}
  <div class="preview"><Cards rows={sample} {o} /></div>
  <div class="colors">
    <label>Card <input type="color" bind:value={o.background} /></label>
    <label>Text <input type="color" bind:value={o.text} /></label>
    <button type="button" class="signin" onclick={() => (o = { ...defaults, enabled: o.enabled })}>
      Reset style
    </button>
  </div>
  {#each sliders as [key, label, min, max]}
    <label class="range">
      {label}<input type="range" {min} {max} bind:value={o[key]} /><output>
        {key === 'lifetime' && !o[key]
          ? 'Never'
          : o[key] +
            (key === 'opacity'
              ? '%'
              : key === 'lifetime' || key === 'delay'
                ? 's'
                : key === 'count'
                  ? ''
                  : 'px')}
      </output>
    </label>
  {/each}
  <div class="switches">
    {#each switches as [key, label]}<label>
        <input type="checkbox" bind:checked={o[key]} />{label}
      </label>{/each}
  </div>
</details>

<style>
  details {
    border-block: 1px solid var(--edge);
    margin: 16px 0;
    font-size: 13px;
    accent-color: var(--mint);
  }
  summary {
    padding: 14px 0;
    font-weight: 600;
  }
  summary span {
    float: right;
    color: var(--mint);
  }
  .copy,
  .colors {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin: 14px 0;
  }
  input[type='checkbox'] {
    width: 16px;
    height: 16px;
  }
  input[type='color'] {
    width: 36px;
    height: 30px;
  }
  .preview {
    position: sticky;
    top: 0;
    z-index: 1;
    isolation: isolate;
    height: 204px;
    overflow: hidden;
    border-radius: 12px;
    background:
      radial-gradient(ellipse at bottom left, #9b6180, transparent 75%),
      linear-gradient(130deg, #19334a, #429295);
  }
  .range {
    display: grid;
    grid-template-columns: 120px 1fr 56px;
    min-height: 34px;
  }
  output {
    text-align: right;
    color: var(--sub);
  }
  .switches {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
    margin: 16px 0;
  }
</style>
