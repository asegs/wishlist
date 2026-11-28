<script lang="ts">
  // Import a wishlist from another site by link. As you type, the server says whether the link is
  // from a site we support; if not, it's shown in red and can't be submitted.
  // With listId, items go into that list; otherwise the user picks one of `lists` or a new list.
  import { t, tn } from '$lib/copy';
  import * as Dialog from '$lib/components/ui/dialog';
  import { Button } from '$lib/components/ui/button';
  import { Input } from '$lib/components/ui/input';
  import { Label } from '$lib/components/ui/label';
  import { toast } from 'svelte-sonner';
  import { api, type Item, type List } from '$lib/api';

  let { listId, lists = [], ondone, oncancel }: {
    /** Import into this list (no picker). */
    listId?: number;
    /** Lists to offer in the picker, when there's no listId. */
    lists?: List[];
    ondone: (result: { list: List; added: Item[]; skipped: number }) => void;
    oncancel: () => void;
  } = $props();

  let url = $state('');
  let target = $state('new');
  let busy = $state(false);
  /** Shown in red under the link: unsupported site, or why the import failed. */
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
      } catch { /* the import itself will report problems */ }
    }, 350);
    return () => clearTimeout(timer);
  });

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    busy = true;
    error = null;
    try {
      const into = listId ?? (target === 'new' ? undefined : Number(target));
      const result = await api.importList(url.trim(), into);
      const message = tn('import.done', result.added.length);
      toast.success(result.skipped ? `${message}. ${tn('import.skipped', result.skipped)}` : message);
      ondone(result);
    } catch (err) { error = (err as Error).message; } finally { busy = false; }
  }
</script>

<form onsubmit={submit} class="grid gap-4">
  <p class="text-sm text-muted-foreground">{t('import.detail')}</p>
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
    <Button type="submit" disabled={busy || supported === false}>{busy ? t('import.busy') : t('import.submit')}</Button>
  </Dialog.Footer>
</form>
