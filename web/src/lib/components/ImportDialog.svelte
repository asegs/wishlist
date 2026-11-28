<script lang="ts">
  // The import form on its own, for the My lists page.
  import { t } from '$lib/copy';
  import * as Dialog from '$lib/components/ui/dialog';
  import ImportForm from './ImportForm.svelte';
  import type { Item, List } from '$lib/api';

  let { open = $bindable(false), lists = [], ondone }: {
    open?: boolean;
    lists?: List[];
    ondone: (result: { list: List; added: Item[]; skipped: number }) => void;
  } = $props();
</script>

<Dialog.Root bind:open>
  <Dialog.Content class="sm:max-w-lg">
    <Dialog.Header><Dialog.Title>{t('import.title')}</Dialog.Title></Dialog.Header>
    {#if open}
      <ImportForm {lists} oncancel={() => (open = false)} ondone={r => { open = false; ondone(r); }} />
    {/if}
  </Dialog.Content>
</Dialog.Root>
