<script lang="ts">
  import * as Alert from '$lib/components/ui/alert';
  import * as Dialog from '$lib/components/ui/dialog';
  import { Badge } from '$lib/components/ui/badge';
  import { Button } from '$lib/components/ui/button';
  import { Input } from '$lib/components/ui/input';
  import { Label } from '$lib/components/ui/label';
  import { Skeleton } from '$lib/components/ui/skeleton';
  import EyeOffIcon from '@lucide/svelte/icons/eye-off';
  import CheckIcon from '@lucide/svelte/icons/check';
  import { toast } from 'svelte-sonner';
  import { api, type Item, type SharedList } from '$lib/api';
  import ItemCard from '$lib/components/ItemCard.svelte';
  import EditableItems from '$lib/components/EditableItems.svelte';
  import NotFound from './NotFound.svelte';

  let { code }: { code: string; slug?: string } = $props();

  let data = $state<SharedList | null>(null);
  let missing = $state(false);
  const load = () => api.shared(code).then(d => (data = d)).catch(() => (missing = true));
  load();

  const reservationFor = (item: Item) => data?.reservations?.find(r => r.item_id === item.id);

  // ---- reserve dialog ----
  let reserving = $state<Item | null>(null);
  let name = $state(localStorage.getItem('wishlist:name') ?? '');
  let email = $state('');
  let busy = $state(false);

  function openReserve(item: Item) {
    reserving = item;
    if (!name) name = data?.defaultName ?? '';
  }

  async function reserve(e: SubmitEvent) {
    e.preventDefault();
    busy = true;
    try {
      await api.reserve(code, reserving!.id, name, email);
      localStorage.setItem('wishlist:name', name);
      toast.success(email ? "Reserved! We've emailed you a link to cancel if needed." : 'Reserved!');
      reserving = null;
    } catch (err) { toast.error((err as Error).message); }
    finally { busy = false; await load(); }
  }

  async function release(item: Item) {
    try { await api.release(code, item.id); await load(); } catch (err) { toast.error((err as Error).message); }
  }
</script>

{#if missing}
  <NotFound />
{:else if !data}
  <Skeleton class="mb-6 h-10 w-64" />
  <Skeleton class="h-64 w-full" />
{:else}
  <div class="mb-6">
    <h1 class="text-2xl font-semibold tracking-tight">{data.list.title}</h1>
    <p class="text-muted-foreground">
      {data.ownerName ? `${data.ownerName}'s wishlist` : 'Wishlist'}{data.list.description ? ` · ${data.list.description}` : ''}
    </p>
  </div>

  {#if data.canEdit}
    <Alert.Root class="mb-6 border-amber-500/50 bg-amber-50 text-amber-950 dark:bg-amber-950/30 dark:text-amber-100">
      <EyeOffIcon />
      <Alert.Title>This is your private link</Alert.Title>
      <Alert.Description class="text-current/80">
        You can add, edit and remove items here without logging in, and reservations are hidden.
        Don't share this link. Send family a family link instead.
      </Alert.Description>
    </Alert.Root>
  {:else if data.hidden}
    <Alert.Root class="mb-6">
      <EyeOffIcon />
      <Alert.Title>Spoiler-free view</Alert.Title>
      <Alert.Description>Reservations are hidden here, so everything shows as available. No peeking!</Alert.Description>
    </Alert.Root>
  {/if}

  {#if data.canEdit}
    <EditableItems listId={data.list.id} bind:items={data.items} editCode={code} />
  {:else if data.items.length === 0}
    <p class="py-10 text-center text-muted-foreground">Nothing on this list yet.</p>
  {:else}
    <div class="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
      {#each data.items as item (item.id)}
        {@const r = reservationFor(item)}
        <ItemCard {item} muted={!!r && !r.mine}>
          {#if data.reservations}
            {#if r?.mine}
              <div class="flex items-center justify-between gap-2">
                <Badge><CheckIcon /> Reserved by you</Badge>
                <Button variant="ghost" size="sm" onclick={() => release(item)}>Undo</Button>
              </div>
            {:else if r}
              <Badge variant="secondary">Reserved by {r.name}</Badge>
            {:else}
              <Button class="w-full" onclick={() => openReserve(item)}>Reserve</Button>
            {/if}
          {/if}
        </ItemCard>
      {/each}
    </div>
  {/if}

  <Dialog.Root open={!!reserving} onOpenChange={o => { if (!o) reserving = null; }}>
    <Dialog.Content>
      <form onsubmit={reserve} class="grid gap-4">
        <Dialog.Header>
          <Dialog.Title>Reserve "{reserving?.title}"</Dialog.Title>
          <Dialog.Description>Others will see it's taken. The list owner won't.</Dialog.Description>
        </Dialog.Header>
        <div class="grid gap-2"><Label for="r-name">Your name</Label><Input id="r-name" bind:value={name} required /></div>
        <div class="grid gap-2">
          <Label for="r-email">Email <span class="font-normal text-muted-foreground">(optional)</span></Label>
          <Input id="r-email" type="email" bind:value={email} placeholder="So you can cancel from another device" />
        </div>
        <Dialog.Footer>
          <Button type="button" variant="outline" onclick={() => (reserving = null)}>Cancel</Button>
          <Button type="submit" disabled={busy}>Reserve</Button>
        </Dialog.Footer>
      </form>
    </Dialog.Content>
  </Dialog.Root>
{/if}
