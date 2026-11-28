<script lang="ts">
  // One-off import of a mywishlist.online list. With listId, items go into that list; otherwise
  // the user picks one of `lists` or a new list (named after the source).
  import { t, tn } from '$lib/copy';
  import * as Dialog from '$lib/components/ui/dialog';
  import { Button } from '$lib/components/ui/button';
  import { Input } from '$lib/components/ui/input';
  import { Label } from '$lib/components/ui/label';
  import { toast } from 'svelte-sonner';
  import { LONG_TOAST } from '$lib/utils';
  import { api, type Item, type List } from '$lib/api';

  let { open = $bindable(false), listId, lists = [], ondone }: {
    open?: boolean;
    /** Import into this list (no picker). */
    listId?: number;
    /** Lists to offer in the picker, when there's no listId. */
    lists?: List[];
    ondone: (result: { list: List; added: Item[]; skipped: number }) => void;
  } = $props();

  let url = $state('');
  let target = $state('new');
  let busy = $state(false);
  $effect(() => { if (open) { url = ''; target = 'new'; } });

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    busy = true;
    try {
      const into = listId ?? (target === 'new' ? undefined : Number(target));
      const result = await api.importList(url, into);
      const message = tn('import.done', result.added.length);
      toast.success(result.skipped ? `${message}. ${tn('import.skipped', result.skipped)}` : message);
      open = false;
      ondone(result);
    } catch (err) { toast.error((err as Error).message, { duration: LONG_TOAST }); } finally { busy = false; }
  }
</script>

<Dialog.Root bind:open>
  <Dialog.Content class="sm:max-w-lg">
    <form onsubmit={submit} class="grid gap-4">
      <Dialog.Header>
        <Dialog.Title>{t('import.title')}</Dialog.Title>
        <Dialog.Description>{t('import.detail')}</Dialog.Description>
      </Dialog.Header>
      <div class="grid gap-2">
        <Label for="import-url">{t('import.urlLabel')}</Label>
        <Input id="import-url" type="url" bind:value={url} placeholder={t('import.urlPlaceholder')} required />
      </div>
      {#if listId == null && lists.length}
        <div class="grid gap-2">
          <Label for="import-into">{t('import.into')}</Label>
          <select id="import-into" bind:value={target}
            class="h-9 rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
            <option value="new">{t('import.newList')}</option>
            {#each lists as l (l.id)}<option value={String(l.id)}>{l.title}</option>{/each}
          </select>
        </div>
      {/if}
      <Dialog.Footer>
        <Button type="button" variant="outline" onclick={() => (open = false)}>{t('common.cancel')}</Button>
        <Button type="submit" disabled={busy}>{busy ? t('import.busy') : t('import.submit')}</Button>
      </Dialog.Footer>
    </form>
  </Dialog.Content>
</Dialog.Root>
