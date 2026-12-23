<script lang="ts">
  import { onMount } from 'svelte';
  import Cards from './Cards.svelte';
  import { defaults, type Row } from './overlay';
  let rows = $state<Row[]>([]),
    o = $state({ ...defaults }),
    now = $state(Date.now());
  onMount(() => {
    const source = new EventSource('/events');
    source.onmessage = (e) => {
      const data = JSON.parse(e.data);
      now = Date.now();
      rows = data.rows;
      if (data.settings) o = data.settings;
    };
    source.onerror = () => {
      rows = [];
    };
    const timer = setInterval(() => (now = Date.now()), 500);
    return () => {
      clearInterval(timer);
      source.close();
    };
  });
</script>

<Cards {o} rows={rows.filter((m) => !o.lifetime || now - m.time < (o.lifetime + o.delay) * 1000)} />
<div class="obs"></div>

<style>
  :global(html:has(body .obs)),
  :global(body:has(.obs)) {
    background: transparent !important;
    color-scheme: normal;
    overflow: hidden;
  }
</style>
