<script lang="ts">
  import { LONG_TOAST } from '$lib/utils';
  import { t } from '$lib/copy';
  import * as Dialog from '$lib/components/ui/dialog';
  import { Button } from '$lib/components/ui/button';
  import { Input } from '$lib/components/ui/input';
  import { Label } from '$lib/components/ui/label';
  import { Textarea } from '$lib/components/ui/textarea';
  import { Skeleton } from '$lib/components/ui/skeleton';
  import SettingsIcon from '@lucide/svelte/icons/settings';
  import { toast } from 'svelte-sonner';
  import { api, ApiError, sharePath, shareUrl, type Item, type List, type ListLinks, type RevealedReservation } from '$lib/api';
  import { Badge } from '$lib/components/ui/badge';
  import EyeIcon from '@lucide/svelte/icons/eye';
  import { navigate } from '$lib/router.svelte';
  import { loginUrl } from '$lib/session.svelte';
  import ShareDialog from '$lib/components/ShareDialog.svelte';
  import ShareIcon from '@lucide/svelte/icons/share-2';
  import ImportIcon from '@lucide/svelte/icons/import';
  import RolloverDialog from '$lib/components/RolloverDialog.svelte';
  import EditableItems from '$lib/components/EditableItems.svelte';
  import NotFound from './NotFound.svelte';
  import { askAfterClosing } from '$lib/confirm.svelte';

  let { id }: { id: string } = $props();

  let list = $state<List | null>(null);
  let items = $state<Item[]>([]);
  let links = $state<ListLinks | null>(null);
  let shareOpen = $state(false);
  let reservations = $state<RevealedReservation[] | null>(null);
  let rolloverOpen = $state(false);
  // Roll over only makes sense if there are other lists to bring items from.
  let hasOtherLists = $state(false);
  api.lists().then(ls => (hasOtherLists = ls.length > 1)).catch(() => {});

  /** Share: copy the family link straight away (the usual case) and show both links. */
  async function share() {
    shareOpen = true;
    if (!links || !list) return;
    try {
      await navigator.clipboard.writeText(shareUrl(links.family, list));
      toast.success(t('share.familyCopied'));
    } catch { /* clipboard blocked: the dialog still has the link to copy */ }
  }
  let missing = $state(false);

  // Keep the address bar on the family link (also after a rename or a new link), so if you copy
  // it to share, family get the right link. Opening that address while logged in comes back here.
  // replaceState only: the page stays as it is.
  $effect(() => {
    if (!list || !links) return;
    const path = sharePath(links.family.code, list);
    if (location.pathname !== path) history.replaceState(history.state, '', path);
  });

  const load = () => api.list(Number(id))
    .then(d => { list = d.list; items = d.items; links = d.links; reservations = d.reservations; })
    .catch(e => {
      if (e instanceof ApiError && e.status === 401) location.href = loginUrl();
      else missing = true;
    });
  load();

  const fail = (e: unknown) => toast.error((e as Error).message, { duration: LONG_TOAST });

  // ---- list settings ----
  let settingsOpen = $state(false);
  let settings = $state({ title: '', description: '' });
  $effect(() => { if (settingsOpen && list) settings = { title: list.title, description: list.description ?? '' }; });
  async function saveSettings(e: SubmitEvent) {
    e.preventDefault();
    try { list = await api.updateList(list!.id, settings); settingsOpen = false; } catch (err) { fail(err); }
  }
  /** Reveal and complete: permanent, so ask first. */
  async function reveal() {
    const ok = await askAfterClosing(() => (settingsOpen = false),
      { title: t('editor.reveal.confirmTitle'), message: t('editor.reveal.confirm'), action: t('editor.reveal.action'), destructive: true });
    if (!ok) { settingsOpen = true; return; } // back to Settings
    try {
      const d = await api.reveal(list!.id);
      list = d.list; reservations = d.reservations;
      settingsOpen = false;
      toast.success(t('editor.reveal.done'));
    } catch (err) { fail(err); }
  }

  async function deleteList() {
    const ok = await askAfterClosing(() => (settingsOpen = false),
      { title: t('editor.confirmDeleteListTitle'), message: t('editor.confirmDeleteList'), action: t('editor.deleteList'), destructive: true });
    if (!ok) { settingsOpen = true; return; } // back to Settings
    try { await api.deleteList(list!.id); navigate('/'); } catch (err) { fail(err); }
  }
</script>

{#if missing}
  <NotFound />
{:else if !list}
  <Skeleton class="mb-6 h-10 w-64" />
  <Skeleton class="h-40 w-full" />
{:else}
  <div class="mb-6 flex items-start justify-between gap-4">
    <div>
      <h1 class="flex flex-wrap items-center gap-2 text-2xl font-semibold tracking-tight">
        {list.title}
        {#if list.revealed_at}<Badge variant="secondary">{t('lists.completed')}</Badge>{/if}
      </h1>
      {#if list.description}<p class="text-muted-foreground">{list.description}</p>{/if}
    </div>
    <div class="flex shrink-0 gap-2">
      <Button variant="outline" size="icon-sm" onclick={() => (rolloverOpen = true)} title={t('rollover.button')} aria-label={t('rollover.button')}>
        <ImportIcon />
      </Button>
      <Button variant="outline" size="sm" onclick={() => (settingsOpen = true)}><SettingsIcon /> {t('editor.settings')}</Button>
      <Button size="sm" onclick={share}><ShareIcon /> {t('share.button')}</Button>
    </div>
  </div>

  <div class="grid gap-6">

    {#if hasOtherLists && items.length === 0}
      <button onclick={() => (rolloverOpen = true)}
        class="group flex items-center gap-4 rounded-xl border border-dashed border-primary/40 bg-primary/5 p-5 text-left transition-colors hover:border-primary hover:bg-primary/10">
        <span class="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground transition-transform group-hover:scale-110">
          <ImportIcon class="size-5" />
        </span>
        <span class="flex-1">
          <span class="block font-medium">{t('rollover.prompt.title')}</span>
          <span class="block text-sm text-muted-foreground">{t('rollover.prompt.detail')}</span>
        </span>
        <span class="hidden text-sm font-medium text-primary sm:block">{t('rollover.prompt.action')} →</span>
      </button>
    {/if}
    <EditableItems listId={list.id} bind:items {reservations} />
  </div>


  {#if links}<ShareDialog bind:open={shareOpen} {list} bind:links />{/if}
  <RolloverDialog bind:open={rolloverOpen} listId={list.id} {hasOtherLists} ondone={added => (items = [...items, ...added])} />

  <Dialog.Root bind:open={settingsOpen}>
    <Dialog.Content>
      <form onsubmit={saveSettings} class="grid gap-4">
        <Dialog.Header><Dialog.Title>{t('editor.settingsTitle')}</Dialog.Title></Dialog.Header>
        <div class="grid gap-2"><Label for="s-title">{t('editor.name')}</Label><Input id="s-title" bind:value={settings.title} required /></div>
        <div class="grid gap-2"><Label for="s-desc">{t('editor.description')}</Label><Textarea id="s-desc" bind:value={settings.description} /></div>
        <div class="flex justify-end"><Button type="submit">{t('common.save')}</Button></div>
        {#if !list.revealed_at}
          <div class="grid gap-2 rounded-lg border border-amber-500/40 p-3">
            <p class="text-sm font-medium">{t('editor.reveal.title')}</p>
            <p class="text-xs text-muted-foreground">{t('editor.reveal.detail')}</p>
            <Button type="button" variant="outline" size="sm" class="justify-self-start" onclick={reveal}><EyeIcon /> {t('editor.reveal.button')}</Button>
          </div>
        {/if}
        <div class="border-t pt-4">
          <Button type="button" variant="destructive" onclick={deleteList}>{t('editor.deleteList')}</Button>
        </div>
      </form>
    </Dialog.Content>
  </Dialog.Root>
{/if}
