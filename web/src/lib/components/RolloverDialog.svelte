<script lang="ts">
  // Roll over, with two tabs: from my lists (warn first, since what's left over hints at what was
  // reserved, then pick items), or from a link to another site's wishlist.
  import { t, tn } from '$lib/copy';
  import * as Dialog from '$lib/components/ui/dialog';
  import { Button } from '$lib/components/ui/button';
  import { Skeleton } from '$lib/components/ui/skeleton';
  import TriangleAlertIcon from '@lucide/svelte/icons/triangle-alert';
  import { toast } from 'svelte-sonner';
  import { LONG_TOAST } from '$lib/utils';
  import { api, type Item } from '$lib/api';
  import ImportForm from './ImportForm.svelte';
  import ItemPicker from './ItemPicker.svelte';

  let { open = $bindable(false), listId, hasOtherLists, ondone }: {
    open?: boolean;
    listId: number;
    /** Without other lists there's nothing to roll over, so it opens on the link tab. */
    hasOtherLists: boolean;
    ondone: (items: Item[]) => void;
  } = $props();

  let tab = $state<'lists' | 'link'>('lists');

  type Candidate = Awaited<ReturnType<typeof api.rolloverCandidates>>[number];
  let step = $state<'warn' | 'pick'>('warn');
  let candidates = $state<Candidate[] | null>(null);
  let selected = $state<number[]>([]);
  let busy = $state(false);

  // Start from the warning every time the dialog opens.
  $effect(() => { if (open) { tab = hasOtherLists ? 'lists' : 'link'; step = 'warn'; candidates = null; selected = []; } });

  async function proceed() {
    step = 'pick';
    try {
      candidates = await api.rolloverCandidates(listId);
      selected = candidates.flatMap(c => c.items.map(i => i.id)); // everything ticked by default
    } catch (e) { toast.error((e as Error).message, { duration: LONG_TOAST }); open = false; }
  }

  async function submit() {
    busy = true;
    try {
      const items = await api.rollOver(listId, selected);
      ondone(items);
      toast.success(tn('rollover.done', items.length));
      open = false;
    } catch (e) { toast.error((e as Error).message, { duration: LONG_TOAST }); } finally { busy = false; }
  }
</script>

<Dialog.Root bind:open>
  <Dialog.Content class="sm:max-w-lg">
    <div class="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1 text-sm font-medium" role="tablist">
      {#each [['lists', t('rollover.tabs.lists')], ['link', t('rollover.tabs.link')]] as [id, label] (id)}
        <button type="button" role="tab" aria-selected={tab === id} onclick={() => (tab = id as typeof tab)}
          class="rounded-md px-3 py-1.5 transition-colors {tab === id ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground'}">
          {label}
        </button>
      {/each}
    </div>
    {#if tab === 'link'}
      <ImportForm {listId} oncancel={() => (open = false)} ondone={r => { open = false; ondone(r.added); }} />
    {:else if step === 'warn'}
      <Dialog.Header>
        <Dialog.Title class="flex items-center gap-2">
          <TriangleAlertIcon class="size-5 text-amber-500" /> {t('rollover.warnTitle')}
        </Dialog.Title>
        <Dialog.Description>{t('rollover.warnDetail')}</Dialog.Description>
      </Dialog.Header>
      <Dialog.Footer>
        <Button variant="outline" onclick={() => (open = false)}>{t('common.cancel')}</Button>
        <Button onclick={proceed}>{t('rollover.continue')}</Button>
      </Dialog.Footer>
    {:else}
      <Dialog.Header>
        <Dialog.Title>{t('rollover.pickTitle')}</Dialog.Title>
        <Dialog.Description>{t('rollover.pickDetail')}</Dialog.Description>
      </Dialog.Header>
      {#if candidates === null}
        <div class="grid gap-2"><Skeleton class="h-10" /><Skeleton class="h-10" /></div>
      {:else if candidates.length === 0}
        <p class="text-sm text-muted-foreground">{t('rollover.none')}</p>
      {:else}
        <ItemPicker bind:selected
          groups={candidates.map(c => ({ ...c, badge: c.completed ? t('lists.completed') : undefined }))} />
      {/if}
      <Dialog.Footer>
        <Button variant="outline" onclick={() => (open = false)}>{t('common.cancel')}</Button>
        {#if candidates?.length}
          <Button onclick={submit} disabled={busy || selected.length === 0}>{tn('rollover.submit', selected.length)}</Button>
        {/if}
      </Dialog.Footer>
    {/if}
  </Dialog.Content>
</Dialog.Root>
