<script lang="ts">
  import { LONG_TOAST } from '$lib/utils';
  import { t, tn } from '$lib/copy';
  import * as Card from '$lib/components/ui/card';
  import { Badge } from '$lib/components/ui/badge';
  import { Button } from '$lib/components/ui/button';
  import { Input } from '$lib/components/ui/input';
  import { Skeleton } from '$lib/components/ui/skeleton';
  import ClipboardPasteIcon from '@lucide/svelte/icons/clipboard-paste';
  import BookmarkPlusIcon from '@lucide/svelte/icons/bookmark-plus';
  import XIcon from '@lucide/svelte/icons/x';
  import { toast } from 'svelte-sonner';
  import { api, sharePath, type SavedList } from '$lib/api';
  import { loginUrl, session } from '$lib/session.svelte';
  import { ask } from '$lib/confirm.svelte';
  import ListTabs from '$lib/components/ListTabs.svelte';

  let saved = $state<SavedList[] | null>(null);
  let link = $state('');
  let busy = $state(false);
  // iOS asks before handing over the clipboard; browsers without readText just use the box.
  const canPaste = typeof navigator.clipboard?.readText === 'function';

  const load = () => api.saved().then(s => (saved = s)).catch(e => toast.error(e.message, { duration: LONG_TOAST }));
  $effect(() => { if (session.user) load(); });

  async function add(e?: SubmitEvent) {
    e?.preventDefault();
    if (!link.trim()) return;
    busy = true;
    try {
      const s = await api.save(link);
      toast.success(t(s.added ? 'saved.added' : 'saved.already', { title: s.title }));
      link = '';
      await load();
    } catch (err) { toast.error((err as Error).message, { duration: LONG_TOAST }); }
    finally { busy = false; }
  }

  async function paste() {
    try { link = (await navigator.clipboard.readText()).trim(); }
    catch { toast(t('saved.pasteFailed'), { duration: LONG_TOAST }); return; }
    if (link) await add();
  }

  async function remove(s: SavedList) {
    const ok = await ask({
      title: t('saved.confirmRemoveTitle'), message: t('saved.confirmRemove', { title: s.title }),
      action: t('saved.confirmRemoveAction'), cancel: t('common.cancel'), destructive: true,
    });
    if (!ok) return;
    try { await api.unsave(s.code); saved = saved!.filter(x => x.code !== s.code); }
    catch (err) { toast.error((err as Error).message, { duration: LONG_TOAST }); }
  }
</script>

{#if !session.loaded}
  <Skeleton class="h-32 w-full" />
{:else if !session.user}
  <section class="py-20 text-center">
    <h1 class="text-2xl font-semibold tracking-tight">{t('saved.title')}</h1>
    <p class="mx-auto mt-3 max-w-md text-muted-foreground">{t('saved.logIn')}</p>
    <Button href={loginUrl()} class="mt-6">{t('nav.logIn')}</Button>
  </section>
{:else}
  <ListTabs />
  <div class="mb-6 flex flex-wrap items-end justify-between gap-4">
    <div>
      <h1 class="text-2xl font-semibold tracking-tight">{t('saved.title')}</h1>
      <p class="text-muted-foreground">{t('saved.subtitle')}</p>
    </div>
    <form onsubmit={add} class="flex w-full gap-2 sm:w-auto">
      <Input bind:value={link} placeholder={t('saved.placeholder')} class="flex-1 sm:w-72 sm:flex-none"
        autocapitalize="off" autocorrect="off" spellcheck={false} enterkeyhint="go" />
      {#if canPaste && !link}
        <Button type="button" variant="outline" onclick={paste} disabled={busy} title={t('saved.pasteTitle')}>
          <ClipboardPasteIcon /> {t('saved.paste')}
        </Button>
      {:else}
        <Button type="submit" disabled={busy || !link.trim()}><BookmarkPlusIcon /> {t('saved.add')}</Button>
      {/if}
    </form>
  </div>

  {#if saved === null}
    <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {#each [1, 2, 3] as _}<Skeleton class="h-28" />{/each}
    </div>
  {:else if saved.length === 0}
    <Card.Root><Card.Content class="py-10 text-center text-muted-foreground">{t('saved.empty')}</Card.Content></Card.Root>
  {:else}
    <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {#each saved as s (s.code)}
        <a href={sharePath(s.code, s)} class="block transition-transform hover:-translate-y-0.5">
          <Card.Root class="h-full hover:border-foreground/20">
            <Card.Header>
              <Card.Title class="flex flex-wrap items-center gap-2">
                {s.title}
                {#if s.revealed_at}<Badge variant="secondary">{t('lists.completed')}</Badge>{/if}
              </Card.Title>
              <Card.Description>
                {s.ownerName ? `${t('shared.ownersList', { name: s.ownerName })} · ` : ''}{tn('lists.itemCount', s.item_count)}
              </Card.Description>
              <Card.Action>
                <Button variant="ghost" size="icon" class="-mt-1 -mr-2 size-8 text-muted-foreground" title={t('saved.removeTitle')}
                  aria-label={t('saved.removeTitle')} onclick={(e: MouseEvent) => { e.preventDefault(); e.stopPropagation(); remove(s); }}>
                  <XIcon />
                </Button>
              </Card.Action>
            </Card.Header>
          </Card.Root>
        </a>
      {/each}
    </div>
  {/if}
{/if}
