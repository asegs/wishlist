<script lang="ts">
  // Roll over: warn first (what's left over hints at what was reserved), then pick lists.
  import { t, tn } from '$lib/copy';
  import * as Dialog from '$lib/components/ui/dialog';
  import { Button } from '$lib/components/ui/button';
  import { Skeleton } from '$lib/components/ui/skeleton';
  import TriangleAlertIcon from '@lucide/svelte/icons/triangle-alert';
  import { toast } from 'svelte-sonner';
  import { LONG_TOAST } from '$lib/utils';
  import { api, type Item } from '$lib/api';

  let { open = $bindable(false), listId, ondone }: {
    open?: boolean;
    listId: number;
    ondone: (items: Item[]) => void;
  } = $props();

  type Candidate = Awaited<ReturnType<typeof api.rolloverCandidates>>[number];
  let step = $state<'warn' | 'pick'>('warn');
  let candidates = $state<Candidate[] | null>(null);
  let selected = $state<number[]>([]);
  let busy = $state(false);

  // Start from the warning every time the dialog opens.
  $effect(() => { if (open) { step = 'warn'; candidates = null; selected = []; } });

  async function proceed() {
    step = 'pick';
    try {
      candidates = await api.rolloverCandidates(listId);
      selected = candidates.map(c => c.id); // all ticked by default
    } catch (e) { toast.error((e as Error).message, { duration: LONG_TOAST }); open = false; }
  }

  function toggle(id: number) {
    selected = selected.includes(id) ? selected.filter(x => x !== id) : [...selected, id];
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
  <Dialog.Content class="sm:max-w-md">
    {#if step === 'warn'}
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
        <div class="grid max-h-[50vh] gap-2 overflow-auto">
          {#each candidates as c (c.id)}
            <label class="flex cursor-pointer items-center gap-3 rounded-md border p-3 hover:bg-muted/50">
              <input type="checkbox" class="size-4 accent-primary" checked={selected.includes(c.id)} onchange={() => toggle(c.id)} />
              <span class="flex-1 font-medium">{c.title}</span>
              <span class="text-sm text-muted-foreground">{tn('rollover.listCount', c.count)}</span>
            </label>
          {/each}
        </div>
      {/if}
      <Dialog.Footer>
        <Button variant="outline" onclick={() => (open = false)}>{t('common.cancel')}</Button>
        {#if candidates?.length}
          <Button onclick={submit} disabled={busy || selected.length === 0}>{t('rollover.submit')}</Button>
        {/if}
      </Dialog.Footer>
    {/if}
  </Dialog.Content>
</Dialog.Root>
