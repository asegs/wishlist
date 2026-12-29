<script lang="ts">
  import { LONG_TOAST } from '$lib/utils';
  import { t } from '$lib/copy';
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
  import ShareIcon from '@lucide/svelte/icons/share-2';
  import BookmarkIcon from '@lucide/svelte/icons/bookmark';
  import BookmarkCheckIcon from '@lucide/svelte/icons/bookmark-check';
  import UserPlusIcon from '@lucide/svelte/icons/user-plus';
  import UserCheckIcon from '@lucide/svelte/icons/user-check';
  import { api, sharePath, type Item, type SharedList } from '$lib/api';
  import ItemCard from '$lib/components/ItemCard.svelte';
  import EditableItems from '$lib/components/EditableItems.svelte';
  import { ask } from '$lib/confirm.svelte';
  import NotFound from './NotFound.svelte';
  import ListEditor from './ListEditor.svelte';

  let { code }: { code: string; slug?: string } = $props();

  let data = $state<SharedList | null>(null);
  let missing = $state(false);
  const load = () => api.shared(code).then(d => (data = d)).catch(() => (missing = true));
  load();

  /** Private link: copy the family link (this page's own address must not be passed on). */
  async function shareFamily() {
    const url = `${location.origin}${sharePath(data!.familyCode!, data!.list)}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success(t('shared.mine.copied'), { duration: LONG_TOAST });
    } catch {
      toast(t('shared.mine.copyFailed'), { description: url, duration: Infinity, closeButton: true });
    }
  }

  /** Family link, logged in: keep this list in (or take it out of) the Saved tab. */
  async function toggleSaved() {
    try {
      if (data!.saved) await api.unsave(code);
      else { await api.save(code); toast.success(t('saved.added', { title: data!.list.title })); }
      data!.saved = !data!.saved;
    } catch (err) { toast.error((err as Error).message, { duration: LONG_TOAST }); }
  }

  /** Family link, logged in: follow the owner, so all their lists (new ones too) show in Saved. */
  async function toggleFollowing() {
    try {
      if (data!.following) await api.unfollowOwner(code);
      else {
        await api.follow(code);
        toast.success(data!.ownerName ? t('follow.followed', { name: data!.ownerName }) : t('follow.followedNoName'));
      }
      data!.following = !data!.following;
    } catch (err) { toast.error((err as Error).message, { duration: LONG_TOAST }); }
  }

  // ---- "you look familiar": logged out, on a device the owner has used ----
  // Reservations are held back until answered; closing the dialog keeps them hidden.
  let askedFamiliar = $state(false);
  async function answerFamiliar(mine: boolean) {
    askedFamiliar = true;
    try { await api.familiar(code, mine); await load(); }
    catch (err) { toast.error((err as Error).message, { duration: LONG_TOAST }); }
  }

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
      toast.success(email ? t('shared.reservedEmailed') : t('shared.reserved'));
      reserving = null;
    } catch (err) { toast.error((err as Error).message, { duration: LONG_TOAST }); }
    finally { busy = false; await load(); }
  }

  async function release(item: Item) {
    const ok = await ask({
      title: t('shared.confirmUndoTitle'), message: t('shared.confirmUndo', { title: item.title }),
      action: t('shared.confirmUndoAction'), cancel: t('shared.confirmUndoKeep'), destructive: true,
    });
    if (!ok) return;
    try { await api.release(code, item.id); await load(); } catch (err) { toast.error((err as Error).message, { duration: LONG_TOAST }); }
  }
</script>

{#if missing}
  <NotFound />
{:else if !data}
  <Skeleton class="mb-6 h-10 w-64" />
  <Skeleton class="h-64 w-full" />
{:else if data.isOwner}
  <!-- Your own list's family link, while logged in: the editor, at the family address, so
       copying the address bar gives family the right link. -->
  <ListEditor id={String(data.list.id)} />
{:else}
  <div class="mb-6 flex items-start justify-between gap-4">
    <div>
      <h1 class="text-2xl font-semibold tracking-tight">{data.list.title}</h1>
      <p class="text-muted-foreground">
        {data.ownerName ? t('shared.ownersList', { name: data.ownerName }) : t('shared.list')}{data.list.description ? ` · ${data.list.description}` : ''}
      </p>
    </div>
    {#if data.familyCode}
      <Button size="sm" class="shrink-0" onclick={shareFamily} title={t('shared.mine.shareTitle')}><ShareIcon /> {t('shared.mine.share')}</Button>
    {:else if data.saved !== null}
      <div class="flex shrink-0 flex-col gap-2 sm:flex-row">
        <Button size="sm" variant={data.saved ? 'secondary' : 'outline'} onclick={toggleSaved}
          title={t(data.saved ? 'saved.unsaveTitle' : 'saved.saveTitle')} aria-pressed={data.saved}>
          {#if data.saved}<BookmarkCheckIcon /> {t('saved.savedButton')}{:else}<BookmarkIcon /> {t('saved.save')}{/if}
        </Button>
        {#if data.following !== null}
          <Button size="sm" variant={data.following ? 'secondary' : 'outline'} onclick={toggleFollowing} aria-pressed={data.following}
            title={data.following ? t('follow.unfollowTitle') : data.ownerName ? t('follow.followTitle', { name: data.ownerName }) : t('follow.followTitleNoName')}>
            {#if data.following}<UserCheckIcon /> {t('follow.following')}{:else}<UserPlusIcon /> {t('follow.follow')}{/if}
          </Button>
        {/if}
      </div>
    {/if}
  </div>

  {#if data.canEdit}
    <Alert.Root class="mb-6 border-amber-500/50 bg-amber-50 text-amber-950 dark:bg-amber-950/30 dark:text-amber-100">
      <EyeOffIcon />
      <Alert.Title>{t('shared.mine.title')}</Alert.Title>
      <Alert.Description class="text-current/80">{data.list.revealed_at ? t('shared.mine.detailRevealed') : t('shared.mine.detail')}</Alert.Description>
    </Alert.Root>
  {:else if data.hidden}
    <Alert.Root class="mb-6">
      <EyeOffIcon />
      <Alert.Title>{t('shared.hidden.title')}</Alert.Title>
      <Alert.Description>{t('shared.hidden.detail')}</Alert.Description>
    </Alert.Root>
  {/if}

  {#if data.canEdit}
    <EditableItems listId={data.list.id} bind:items={data.items} editCode={code} reservations={data.reservations} />
  {:else if data.items.length === 0}
    <p class="py-10 text-center text-muted-foreground">{t('shared.empty')}</p>
  {:else}
    <div class="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
      {#each data.items as item (item.id)}
        {@const r = reservationFor(item)}
        <ItemCard {item} muted={!!r && !r.mine} reserved={!!r}>
          {#if data.reservations}
            {#if r?.mine}
              <!-- The whole strip is the button (fits narrow phone cards); tapping it offers to cancel. -->
              <Button variant="secondary" class="w-full bg-emerald-50 text-emerald-900 hover:bg-emerald-100 active:bg-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-100"
                onclick={() => release(item)}>
                <CheckIcon class="text-emerald-600" /> {t('shared.reservedByYou')}
              </Button>
            {:else if r}
              <Badge variant="secondary">{t('shared.reservedBy', { name: r.name })}</Badge>
            {:else}
              <Button class="w-full" onclick={() => openReserve(item)}>{t('shared.reserve')}</Button>
            {/if}
          {/if}
        </ItemCard>
      {/each}
    </div>
    {#if data.affiliate}<p class="mt-8 text-center text-xs text-muted-foreground">{t('shared.affiliate')}</p>{/if}
  {/if}

  <Dialog.Root open={data.familiar && !askedFamiliar} onOpenChange={o => { if (!o) askedFamiliar = true; }}>
    <Dialog.Content>
      <Dialog.Header>
        <Dialog.Title>{t('shared.familiar.title')}</Dialog.Title>
        <Dialog.Description>{t('shared.familiar.detail', { name: data.ownerName ?? t('shared.familiar.theOwner') })}</Dialog.Description>
      </Dialog.Header>
      <div class="grid gap-2">
        <Button onclick={() => answerFamiliar(true)}>{t('shared.familiar.mine')}</Button>
        <Button variant="outline" onclick={() => answerFamiliar(false)}>{t('shared.familiar.notMine')}</Button>
        <Button variant="link" size="sm" href={`/login?returnTo=${encodeURIComponent(location.pathname)}`}>{t('shared.familiar.logIn')}</Button>
      </div>
    </Dialog.Content>
  </Dialog.Root>

  <Dialog.Root open={!!reserving} onOpenChange={o => { if (!o) reserving = null; }}>
    <Dialog.Content>
      <form onsubmit={reserve} class="grid gap-4">
        <Dialog.Header>
          <Dialog.Title>{t('shared.reserveTitle', { title: reserving?.title ?? '' })}</Dialog.Title>
          <Dialog.Description>{t('shared.reserveDetail')}</Dialog.Description>
        </Dialog.Header>
        <div class="grid gap-2"><Label for="r-name">{t('shared.yourName')}</Label><Input id="r-name" bind:value={name} required /></div>
        <div class="grid gap-2">
          <Label for="r-email">{t('shared.email')} <span class="font-normal text-muted-foreground">({t('common.optional')})</span></Label>
          <Input id="r-email" type="email" bind:value={email} placeholder={t('shared.emailPlaceholder')} />
        </div>
        <Dialog.Footer>
          <Button type="button" variant="outline" onclick={() => (reserving = null)}>{t('common.cancel')}</Button>
          <Button type="submit" disabled={busy}>{t('shared.reserve')}</Button>
        </Dialog.Footer>
      </form>
    </Dialog.Content>
  </Dialog.Root>
{/if}
