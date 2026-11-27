<script lang="ts">
  import * as Dialog from '$lib/components/ui/dialog';
  import { Button } from '$lib/components/ui/button';
  import { Input } from '$lib/components/ui/input';
  import { Label } from '$lib/components/ui/label';
  import { Textarea } from '$lib/components/ui/textarea';
  import { Skeleton } from '$lib/components/ui/skeleton';
  import PencilIcon from '@lucide/svelte/icons/pencil';
  import RefreshIcon from '@lucide/svelte/icons/refresh-cw';
  import TrashIcon from '@lucide/svelte/icons/trash-2';
  import SettingsIcon from '@lucide/svelte/icons/settings';
  import LoaderIcon from '@lucide/svelte/icons/loader-2';
  import { toast } from 'svelte-sonner';
  import { api, ApiError, type Item, type ItemInput, type List, type ShareLink } from '$lib/api';
  import { navigate } from '$lib/router.svelte';
  import { loginUrl } from '$lib/session.svelte';
  import ItemCard from '$lib/components/ItemCard.svelte';
  import ItemDialog from '$lib/components/ItemDialog.svelte';
  import ShareLinks from '$lib/components/ShareLinks.svelte';
  import NotFound from './NotFound.svelte';

  let { id }: { id: string } = $props();

  let list = $state<List | null>(null);
  let items = $state<Item[]>([]);
  let links = $state<ShareLink[]>([]);
  let missing = $state(false);

  const load = () => api.list(Number(id))
    .then(d => { list = d.list; items = d.items; links = d.links; })
    .catch(e => {
      if (e instanceof ApiError && e.status === 401) location.href = loginUrl();
      else missing = true;
    });
  load();

  const fail = (e: unknown) => toast.error((e as Error).message);

  // ---- add by link ----
  let url = $state('');
  let adding = $state(false);
  async function addByUrl(e: SubmitEvent) {
    e.preventDefault();
    adding = true;
    try {
      items = [...items, await api.addItem(list!.id, { url })];
      url = '';
    } catch (err) { fail(err); } finally { adding = false; }
  }

  // ---- add by hand / edit ----
  let dialogOpen = $state(false);
  let editing = $state<Item | undefined>();
  const openDialog = (item?: Item) => { editing = item; dialogOpen = true; };
  async function save(data: ItemInput) {
    try {
      if (editing) {
        const updated = await api.updateItem(editing.id, data);
        items = items.map(i => (i.id === updated.id ? updated : i));
      } else {
        items = [...items, await api.addItem(list!.id, data)];
      }
    } catch (err) { fail(err); throw err; }
  }

  let refreshing = $state<number | null>(null);
  async function refresh(item: Item) {
    refreshing = item.id;
    try {
      const updated = await api.refreshItem(item.id);
      items = items.map(i => (i.id === updated.id ? updated : i));
      toast.success('Details re-fetched');
    } catch (err) { fail(err); } finally { refreshing = null; }
  }

  async function remove(item: Item) {
    if (!confirm(`Delete "${item.title}"?`)) return;
    try { await api.deleteItem(item.id); items = items.filter(i => i.id !== item.id); } catch (err) { fail(err); }
  }

  // ---- list settings ----
  let settingsOpen = $state(false);
  let settings = $state({ title: '', description: '' });
  $effect(() => { if (settingsOpen && list) settings = { title: list.title, description: list.description ?? '' }; });
  async function saveSettings(e: SubmitEvent) {
    e.preventDefault();
    try { list = await api.updateList(list!.id, settings); settingsOpen = false; } catch (err) { fail(err); }
  }
  async function deleteList() {
    if (!confirm('Delete this whole list and all its links?')) return;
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
    <Button variant="outline" size="sm" onclick={() => (settingsOpen = true)}><SettingsIcon /> Settings</Button>
  </div>

  <div class="grid gap-6">
    <ShareLinks {list} bind:links />

    <div class="flex flex-col gap-2 sm:flex-row">
      <form onsubmit={addByUrl} class="flex flex-1 gap-2">
        <Input type="url" bind:value={url} placeholder="Paste a product link…" required class="bg-background" />
        <Button type="submit" disabled={adding}>
          {#if adding}<LoaderIcon class="animate-spin" /> Fetching…{:else}Add{/if}
        </Button>
      </form>
      <Button variant="outline" onclick={() => openDialog()}>Add by hand</Button>
    </div>

    {#if items.length === 0}
      <p class="py-10 text-center text-muted-foreground">No items yet. Paste a link above to get started.</p>
    {:else}
      <div class="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
        {#each items as item (item.id)}
          <ItemCard {item}>
            <div class="flex gap-1">
              <Button variant="outline" size="sm" onclick={() => openDialog(item)}><PencilIcon /> Edit</Button>
              {#if item.url}
                <Button variant="ghost" size="icon-sm" onclick={() => refresh(item)} aria-label="Re-fetch details" title="Re-fetch details">
                  <RefreshIcon class={refreshing === item.id ? 'animate-spin' : ''} />
                </Button>
              {/if}
              <Button variant="ghost" size="icon-sm" onclick={() => remove(item)} aria-label="Delete" title="Delete"><TrashIcon /></Button>
            </div>
          </ItemCard>
        {/each}
      </div>
    {/if}
  </div>

  <ItemDialog bind:open={dialogOpen} item={editing} onsave={save} />

  <Dialog.Root bind:open={settingsOpen}>
    <Dialog.Content>
      <form onsubmit={saveSettings} class="grid gap-4">
        <Dialog.Header><Dialog.Title>List settings</Dialog.Title></Dialog.Header>
        <div class="grid gap-2"><Label for="s-title">Name</Label><Input id="s-title" bind:value={settings.title} required /></div>
        <div class="grid gap-2"><Label for="s-desc">Description</Label><Textarea id="s-desc" bind:value={settings.description} /></div>
        <Dialog.Footer class="sm:justify-between">
          <Button type="button" variant="destructive" onclick={deleteList}>Delete list</Button>
          <Button type="submit">Save</Button>
        </Dialog.Footer>
      </form>
    </Dialog.Content>
  </Dialog.Root>
{/if}
