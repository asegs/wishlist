<script lang="ts">
  // Roll over, with two tabs: from my lists (warn first, since what's left over hints at what was
  // reserved, then pick items), or from a link to another site's wishlist.
  import { t, tn } from '$lib/copy';
  import * as Dialog from '$lib/components/ui/dialog';
  import { Button } from '$lib/components/ui/button';
  import { Skeleton } from '$lib/components/ui/skeleton';
  import { Badge } from '$lib/components/ui/badge';
  import TriangleAlertIcon from '@lucide/svelte/icons/triangle-alert';
  import GiftIcon from '@lucide/svelte/icons/gift';
  import { toast } from 'svelte-sonner';
  import { LONG_TOAST } from '$lib/utils';
  import { api, type Item } from '$lib/api';
  import ImportForm from './ImportForm.svelte';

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

  const isOn = (id: number) => selected.includes(id);
  function toggleItem(id: number) {
    selected = isOn(id) ? selected.filter(x => x !== id) : [...selected, id];
  }
  /** List checkbox: ticks every item in the list, or clears them if they're all ticked. */
  function toggleList(c: Candidate) {
    const ids = c.items.map(i => i.id);
    const allOn = ids.every(isOn);
    selected = allOn ? selected.filter(x => !ids.includes(x)) : [...new Set([...selected, ...ids])];
  }
  const countOn = (c: Candidate) => c.items.filter(i => isOn(i.id)).length;

  /** Lets a list checkbox show "some selected". */
  function indeterminate(node: HTMLInputElement, value: boolean) {
    node.indeterminate = value;
    return { update: (v: boolean) => { node.indeterminate = v; } };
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
      <Dialog.Header><Dialog.Title>{t('import.title')}</Dialog.Title></Dialog.Header>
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
        <div class="grid max-h-[55vh] gap-3 overflow-auto pr-1">
          {#each candidates as c (c.id)}
            {@const on = countOn(c)}
            <section class="rounded-lg border">
              <label class="flex cursor-pointer items-center gap-3 border-b bg-muted/40 px-3 py-2">
                <input type="checkbox" class="size-4 accent-primary" checked={on === c.items.length}
                  use:indeterminate={on > 0 && on < c.items.length} onchange={() => toggleList(c)} />
                <span class="flex flex-1 items-center gap-2 font-medium">
                  {c.title}
                  {#if c.completed}<Badge variant="secondary">{t('lists.completed')}</Badge>{/if}
                </span>
                <span class="text-xs text-muted-foreground">{t('rollover.selectedOf', { selected: on, total: c.items.length })}</span>
              </label>
              <ul class="divide-y">
                {#each c.items as item (item.id)}
                  <li>
                    <label class="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-muted/30">
                      <input type="checkbox" class="size-4 accent-primary" checked={isOn(item.id)} onchange={() => toggleItem(item.id)} />
                      <span class="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded border bg-white">
                        {#if item.image_url}
                          <img src={item.image_url} alt="" loading="lazy" referrerpolicy="no-referrer" class="size-full object-contain" />
                        {:else}
                          <GiftIcon class="size-4 text-muted-foreground/50" />
                        {/if}
                      </span>
                      <span class="line-clamp-2 flex-1 text-sm">{item.title}</span>
                      {#if item.price}<span class="text-sm text-muted-foreground">{item.price}</span>{/if}
                    </label>
                  </li>
                {/each}
              </ul>
            </section>
          {/each}
        </div>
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
