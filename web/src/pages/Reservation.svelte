<script lang="ts">
  import { LONG_TOAST } from '$lib/utils';
  import { t } from '$lib/copy';
  import { Button } from '$lib/components/ui/button';
  import { Skeleton } from '$lib/components/ui/skeleton';
  import { toast } from 'svelte-sonner';
  import { api, type Item } from '$lib/api';
  import ItemCard from '$lib/components/ItemCard.svelte';
  import NotFound from './NotFound.svelte';

  let { token }: { token: string } = $props();

  let data = $state<{ name: string; item: Item; listTitle: string } | null>(null);
  let missing = $state(false);
  let cancelled = $state(false);
  const load = () => api.reservation(token).then(d => (data = d)).catch(() => (missing = true));
  load();

  async function cancel() {
    try { await api.cancelReservation(token); cancelled = true; } catch (e) { toast.error((e as Error).message, { duration: LONG_TOAST }); }
  }
</script>

{#if cancelled}
  <div class="py-24 text-center">
    <h1 class="text-2xl font-semibold">{t('reservation.cancelledTitle')}</h1>
    <p class="mt-2 text-muted-foreground">{t('reservation.cancelledDetail')}</p>
  </div>
{:else if missing}
  <NotFound message={t('reservation.missing')} />
{:else if !data}
  <Skeleton class="h-64 w-full" />
{:else}
  <div class="mx-auto max-w-sm">
    <h1 class="text-2xl font-semibold tracking-tight">{t('reservation.title')}</h1>
    <p class="mb-6 text-muted-foreground">{t('reservation.detail', { name: data.name, list: data.listTitle })}</p>
    <ItemCard item={data.item}>
      <Button variant="destructive" class="w-full" onclick={cancel}>{t('reservation.cancel')}</Button>
    </ItemCard>
  </div>
{/if}
