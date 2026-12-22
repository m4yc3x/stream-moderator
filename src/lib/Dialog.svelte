<script lang="ts">
  import { onMount, type Snippet } from 'svelte';
  import X from '@lucide/svelte/icons/x';
  let { title, close, children }: { title: string; close: () => void; children: Snippet } =
    $props();
  let dialog: HTMLDialogElement;
  onMount(() => dialog.showModal());
</script>

<dialog
  bind:this={dialog}
  aria-label={title}
  oncancel={(e) => {
    e.preventDefault();
    close();
  }}
>
  <div class="heading">
    <h2>{title}</h2>
    <button class="icon" aria-label="Close" onclick={close}><X size={18} /></button>
  </div>
  {@render children()}
</dialog>
