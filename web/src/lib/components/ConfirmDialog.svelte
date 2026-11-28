<script lang="ts">
  import { t } from '$lib/copy';
  import * as Dialog from '$lib/components/ui/dialog';
  import { Button } from '$lib/components/ui/button';
  import { answer, confirmState } from '$lib/confirm.svelte';
</script>

<Dialog.Root open={confirmState.open} onOpenChange={o => { if (!o) answer(false); }}>
  <Dialog.Content class="sm:max-w-sm" showCloseButton={false}>
    {#if confirmState.options}
      <Dialog.Header>
        <Dialog.Title>{confirmState.options.title}</Dialog.Title>
        {#if confirmState.options.message}<Dialog.Description>{confirmState.options.message}</Dialog.Description>{/if}
      </Dialog.Header>
      <Dialog.Footer>
        <Button variant="outline" onclick={() => answer(false)}>{confirmState.options.cancel ?? t('common.cancel')}</Button>
        <Button variant={confirmState.options.destructive ? 'destructive' : 'default'} onclick={() => answer(true)}>
          {confirmState.options.action}
        </Button>
      </Dialog.Footer>
    {/if}
  </Dialog.Content>
</Dialog.Root>
