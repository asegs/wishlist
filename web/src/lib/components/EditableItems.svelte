<script lang="ts">
  import { t } from '$lib/copy';
  // Add / edit / re-fetch / delete items. Used by the logged-in list editor and by owner links.
  import { Button } from '$lib/components/ui/button';
  import { Input } from '$lib/components/ui/input';
  import PencilIcon from '@lucide/svelte/icons/pencil';
  import RefreshIcon from '@lucide/svelte/icons/refresh-cw';
  import TrashIcon from '@lucide/svelte/icons/trash-2';
  import InfoIcon from '@lucide/svelte/icons/info';
  import { describeLookup } from '$lib/fetchInfo';
  import LoaderIcon from '@lucide/svelte/icons/loader-2';
  import { toast } from 'svelte-sonner';
  import { api, type Item, type ItemInput } from '$lib/api';
  import ItemCard from './ItemCard.svelte';
  import ItemDialog from './ItemDialog.svelte';

  let { listId, items = $bindable(), editCode }: {
    listId: number;
    items: Item[];
    /** Owner-link code, when editing without a login. */
    editCode?: string;
  } = $props();

  const fail = (e: unknown) => toast.error((e as Error).message);

  // Details are looked up in the background: poll items until their lookup finishes.
  $effect(() => {
    const pending = items.filter(i => i.fetch_status === 'pending');
    if (!pending.length) return;
    const timer = setTimeout(async () => {
      for (const p of pending) {
        try {
          const updated = await api.getItem(p.id, editCode);
          if (updated.fetch_status === 'incomplete') {
            const missing = !updated.price && !updated.image_url ? t('items.missing.both')
              : !updated.price ? t('items.missing.price') : t('items.missing.photo');
            toast.info(t('items.incomplete', { missing, title: updated.title }));
          }
          replace(updated);
        } catch { /* deleted, or offline: try again next tick */ }
      }
    }, 4000);
    return () => clearTimeout(timer);
  });
  const replace = (updated: Item) => { items = items.map(i => (i.id === updated.id ? updated : i)); };

  // ---- add by link ----
  let url = $state('');
  let adding = $state(false);
  async function addByUrl(e: SubmitEvent) {
    e.preventDefault();
    adding = true;
    try {
      items = [...items, await api.addItem(listId, { url }, editCode)];
      url = '';
    } catch (err) { fail(err); } finally { adding = false; }
  }

  // ---- add by hand / edit ----
  let dialogOpen = $state(false);
  let editing = $state<Item | undefined>();
  const openDialog = (item?: Item) => { editing = item; dialogOpen = true; };
  async function save(data: ItemInput) {
    try {
      if (editing) replace(await api.updateItem(editing.id, data, editCode));
      else items = [...items, await api.addItem(listId, data, editCode)];
    } catch (err) { fail(err); throw err; }
  }

  let refreshing = $state<number | null>(null);
  async function refresh(item: Item) {
    refreshing = item.id;
    try {
      replace(await api.refreshItem(item.id, editCode)); // comes back 'pending'; polling picks up the result
    } catch (err) { fail(err); } finally { refreshing = null; }
  }

  /** Debug-style popup: which services ran, how long, what each found. Stays until closed. */
  function showLookup(item: Item) {
    toast(t('lookupInfo.title'), {
      id: `lookup-${item.id}`,
      description: `${item.title}\n\n${describeLookup(item)}`,
      duration: Number.POSITIVE_INFINITY,
      closeButton: true,
      classes: { description: 'whitespace-pre-wrap font-mono text-xs leading-relaxed' },
    });
  }

  async function remove(item: Item) {
    if (!confirm(t('items.confirmDelete', { title: item.title }))) return;
    try { await api.deleteItem(item.id, editCode); items = items.filter(i => i.id !== item.id); } catch (err) { fail(err); }
  }
</script>

<div class="grid gap-6">
  <div class="flex flex-col gap-2 sm:flex-row">
    <form onsubmit={addByUrl} class="flex flex-1 gap-2">
      <Input type="url" bind:value={url} placeholder={t('items.pasteLink')} required class="bg-background" />
      <Button type="submit" disabled={adding}>
        {#if adding}<LoaderIcon class="animate-spin" />{:else}{t('items.add')}{/if}
      </Button>
    </form>
    <Button variant="outline" onclick={() => openDialog()}>{t('items.addByHand')}</Button>
  </div>

  {#if items.length === 0}
    <p class="py-10 text-center text-muted-foreground">{t('items.empty')}</p>
  {:else}
    <div class="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
      {#each items as item (item.id)}
        <ItemCard {item}>
          <div class="flex gap-1">
            <Button variant="outline" size="sm" onclick={() => openDialog(item)}><PencilIcon /> {t('common.edit')}</Button>
            {#if item.url}
              <Button variant="ghost" size="icon-sm" onclick={() => refresh(item)} aria-label={t('items.refresh')} title={t('items.refresh')}>
                <RefreshIcon class={refreshing === item.id ? 'animate-spin' : ''} />
              </Button>
            {/if}
            <Button variant="ghost" size="icon-sm" onclick={() => remove(item)} aria-label={t('common.delete')} title={t('common.delete')}><TrashIcon /></Button>
            <Button variant="ghost" size="icon-sm" onclick={() => showLookup(item)} aria-label={t('lookupInfo.button')} title={t('lookupInfo.button')}><InfoIcon /></Button>
          </div>
        </ItemCard>
      {/each}
    </div>
  {/if}
</div>

<ItemDialog bind:open={dialogOpen} item={editing} onsave={save} />
