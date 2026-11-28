<script lang="ts">
  // "Lookup details" for one item: which services ran, timings, credits, notes.
  import { t } from '$lib/copy';
  import * as Dialog from '$lib/components/ui/dialog';
  import { Button } from '$lib/components/ui/button';
  import type { Item } from '$lib/api';
  import { describeLookup } from '$lib/fetchInfo';

  let { item = $bindable() }: { item: Item | null } = $props();
</script>

<Dialog.Root open={!!item} onOpenChange={o => { if (!o) item = null; }}>
  <Dialog.Content class="sm:max-w-lg">
    <Dialog.Header>
      <Dialog.Title>{t('lookupInfo.title')}</Dialog.Title>
      <Dialog.Description class="line-clamp-2">{item?.title}</Dialog.Description>
    </Dialog.Header>
    {#if item}
      <pre class="max-h-[60vh] overflow-auto rounded-md bg-muted p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap">{describeLookup(item)}</pre>
    {/if}
    <Dialog.Footer>
      <Button class="w-full sm:w-auto" onclick={() => (item = null)}>{t('common.close')}</Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
