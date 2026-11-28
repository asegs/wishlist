<script lang="ts">
  // Import a wishlist from another site, in two steps like Roll over: paste a link, then tick
  // what to bring in (everything by default). As you type, the server says whether the link is
  // from a site we support; if not, it's shown in red and can't be submitted.
  // With listId, items go into that list; otherwise the user picks one of `lists` or a new list.
  import { t, tn } from '$lib/copy';
  import * as Dialog from '$lib/components/ui/dialog';
  import { Button } from '$lib/components/ui/button';
  import { Input } from '$lib/components/ui/input';
  import { Label } from '$lib/components/ui/label';
  import { toast } from 'svelte-sonner';
  import { LONG_TOAST } from '$lib/utils';
  import { api, type Item, type List } from '$lib/api';
  import ItemPicker from './ItemPicker.svelte';

  let { listId, lists = [], ondone, oncancel }: {
    /** Import into this list (no picker). */
    listId?: number;
    /** Lists to offer in the picker, when there's no listId. */
    lists?: List[];
    ondone: (result: { list: List; added: Item[]; skipped: number }) => void;
    oncancel: () => void;
  } = $props();

  type Preview = Awaited<ReturnType<typeof api.importPreview>>;
  let step = $state<'link' | 'pick'>('link');
  let url = $state('');
  let target = $state('new');
  let busy = $state(false);
  let found = $state<Preview | null>(null);
  let selected = $state<string[]>([]);
  /** Shown in red under the link: unsupported site, or why opening it failed. */
  let error = $state<string | null>(null);
  let supported = $state<boolean | null>(null);

  // Check the link a moment after typing stops. Only full-looking links are checked, so it
  // doesn't flash red mid-word.
  $effect(() => {
    const value = url.trim();
    error = null;
    supported = null;
    if (!/^https?:\/\/[^/\s]+\.[^/\s]+/i.test(value)) return;
    const timer = setTimeout(async () => {
      try {
        const r = await api.checkImport(value);
        if (url.trim() !== value) return; // changed while we were asking
        supported = r.supported;
        error = r.supported ? null : t('import.errors.unsupported');
      } catch { /* opening it will report problems */ }
    }, 350);
    return () => clearTimeout(timer);
  });

  /** Step 1 → 2: open the wishlist and show its items, all ticked. */
  async function open(e: SubmitEvent) {
    e.preventDefault();
    busy = true;
    error = null;
    try {
      const into = listId ?? (target === 'new' ? undefined : Number(target));
      found = await api.importPreview(url.trim(), into);
      selected = found.items.map(i => i.id); // everything ticked by default
      step = 'pick';
    } catch (err) { error = (err as Error).message; } finally { busy = false; }
  }

  async function submit() {
    busy = true;
    try {
      const result = await api.importItems(found!.token, selected);
      toast.success(tn('import.done', result.added.length));
      ondone(result);
    } catch (err) {
      // Usually an expired preview: back to the link, with the reason in red.
      error = (err as Error).message;
      step = 'link';
      toast.error(error, { duration: LONG_TOAST });
    } finally { busy = false; }
  }
</script>

{#if step === 'link'}
  <form onsubmit={open} class="grid gap-4">
    <Dialog.Header>
      <Dialog.Title>{t('import.title')}</Dialog.Title>
      <Dialog.Description>{t('import.detail')}</Dialog.Description>
    </Dialog.Header>
    <div class="grid gap-2">
      <Label for="import-url">{t('import.urlLabel')}</Label>
      <Input id="import-url" type="url" bind:value={url} placeholder={t('import.urlPlaceholder')} required
        aria-invalid={error ? true : undefined} aria-describedby={error ? 'import-error' : undefined} />
      {#if error}<p id="import-error" class="text-sm font-medium text-destructive">{error}</p>{/if}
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
      <Button type="button" variant="outline" onclick={oncancel}>{t('common.cancel')}</Button>
      <Button type="submit" disabled={busy || supported === false}>{busy ? t('import.checking') : t('import.continue')}</Button>
    </Dialog.Footer>
  </form>
{:else if found}
  <Dialog.Header>
    <Dialog.Title>{t('import.pickTitle')}</Dialog.Title>
    <Dialog.Description>{t('import.pickDetail')}</Dialog.Description>
  </Dialog.Header>
  {#if found.items.length === 0}
    <p class="text-sm text-muted-foreground">{t('import.none')}</p>
  {:else}
    <ItemPicker bind:selected groups={[{ id: 'source', title: found.title ?? t('import.untitled'), items: found.items }]} />
    {#if found.skipped}<p class="text-xs text-muted-foreground">{tn('import.skipped', found.skipped)}</p>{/if}
  {/if}
  <Dialog.Footer>
    <Button variant="outline" onclick={oncancel}>{t('common.cancel')}</Button>
    {#if found.items.length}
      <Button onclick={submit} disabled={busy || selected.length === 0}>{tn('import.submit', selected.length)}</Button>
    {/if}
  </Dialog.Footer>
{/if}
