<script lang="ts">
  import Dashboard from './Dashboard.svelte';
  import Overlay from '../lib/Overlay.svelte';
</script>

{#if window.location.pathname === '/overlay'}<Overlay />{:else}<Dashboard />{/if}
