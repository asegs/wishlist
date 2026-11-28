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
  import { api, ApiError, shareUrl, type Item, type List, type ListLinks } from '$lib/api';
  import { navigate } from '$lib/router.svelte';
  import { loginUrl } from '$lib/session.svelte';
  import ShareDialog from '$lib/components/ShareDialog.svelte';
  import ShareIcon from '@lucide/svelte/icons/share-2';
  import HistoryIcon from '@lucide/svelte/icons/history';
  import RolloverDialog from '$lib/components/RolloverDialog.svelte';
  import EditableItems from '$lib/components/EditableItems.svelte';
  import NotFound from './NotFound.svelte';

  let { id }: { id: string } = $props();

  let list = $state<List | null>(null);
  let items = $state<Item[]>([]);
  let links = $state<ListLinks | null>(null);
  let shareOpen = $state(false);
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

  const load = () => api.list(Number(id))
    .then(d => { list = d.list; items = d.items; links = d.links; })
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
  async function deleteList() {
    if (!confirm(t('editor.confirmDeleteList'))) return;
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
      <h1 class="text-2xl font-semibold tracking-tight">{list.title}</h1>
      {#if list.description}<p class="text-muted-foreground">{list.description}</p>{/if}
    </div>
    <div class="flex shrink-0 gap-2">
      {#if hasOtherLists}
        <Button variant="outline" size="icon-sm" onclick={() => (rolloverOpen = true)} aria-label={t('rollover.button')} title={t('rollover.button')}>
          <HistoryIcon />
        </Button>
      {/if}
      <Button size="sm" onclick={share}><ShareIcon /> {t('share.button')}</Button>
      <Button variant="outline" size="sm" onclick={() => (settingsOpen = true)}><SettingsIcon /> {t('editor.settings')}</Button>
    </div>
  </div>

  <div class="grid gap-6">

    <EditableItems listId={list.id} bind:items />
  </div>


  {#if links}<ShareDialog bind:open={shareOpen} {list} bind:links />{/if}
  <RolloverDialog bind:open={rolloverOpen} listId={list.id} ondone={added => (items = [...items, ...added])} />

  <Dialog.Root bind:open={settingsOpen}>
    <Dialog.Content>
      <form onsubmit={saveSettings} class="grid gap-4">
        <Dialog.Header><Dialog.Title>{t('editor.settingsTitle')}</Dialog.Title></Dialog.Header>
        <div class="grid gap-2"><Label for="s-title">{t('editor.name')}</Label><Input id="s-title" bind:value={settings.title} required /></div>
        <div class="grid gap-2"><Label for="s-desc">{t('editor.description')}</Label><Textarea id="s-desc" bind:value={settings.description} /></div>
        <Dialog.Footer class="sm:justify-between">
          <Button type="button" variant="destructive" onclick={deleteList}>{t('editor.deleteList')}</Button>
          <Button type="submit">{t('common.save')}</Button>
        </Dialog.Footer>
      </form>
    </Dialog.Content>
  </Dialog.Root>
{/if}
