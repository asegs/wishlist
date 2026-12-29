<script lang="ts">
  import { LONG_TOAST } from '$lib/utils';
  import { t, tn } from '$lib/copy';
  import * as Card from '$lib/components/ui/card';
  import { Button } from '$lib/components/ui/button';
  import { Badge } from '$lib/components/ui/badge';
  import { Input } from '$lib/components/ui/input';
  import { Skeleton } from '$lib/components/ui/skeleton';
  import PlusIcon from '@lucide/svelte/icons/plus';
  import { toast } from 'svelte-sonner';
  import { api, listPath, type List, type Person } from '$lib/api';
  import { ask } from '$lib/confirm.svelte';
  import XIcon from '@lucide/svelte/icons/x';
  import UsersIcon from '@lucide/svelte/icons/users';
  import { navigate } from '$lib/router.svelte';
  import { loginUrl, session } from '$lib/session.svelte';
  import { suggestListName } from '$lib/suggest';
  import NameDialog from '$lib/components/NameDialog.svelte';
  import ImportDialog from '$lib/components/ImportDialog.svelte';
  import LightbulbIcon from '@lucide/svelte/icons/lightbulb';
  import UserIcon from '@lucide/svelte/icons/user';
  import ImportIcon from '@lucide/svelte/icons/import';
  import ListTabs from '$lib/components/ListTabs.svelte';

  let nameOpen = $state(false);
  let importOpen = $state(false);

  let lists = $state<List[] | null>(null);
  let title = $state('');
  // Shown as the placeholder, and used if you create a list without typing a name.
  const suggestion = $derived(suggestListName(lists ?? []));

  $effect(() => {
    if (session.user) api.lists().then(l => (lists = l)).catch(e => toast.error(e.message, { duration: LONG_TOAST }));
  });

  // People following you: they see all your lists in their Saved tab. Not worth an error if it fails.
  let followers = $state<Person[]>([]);
  $effect(() => { if (session.user) api.followers().then(f => (followers = f)).catch(() => {}); });
  const personName = (p: Person) => p.name ?? t('follow.noName');
  async function removeFollower(p: Person) {
    const ok = await ask({
      title: t('follow.confirmRemoveFollowerTitle'), message: t('follow.confirmRemoveFollower', { name: personName(p) }),
      action: t('follow.confirmRemoveFollowerAction'), cancel: t('common.cancel'), destructive: true,
    });
    if (!ok) return;
    try { await api.removeFollower(p.id); followers = followers.filter(f => f.id !== p.id); }
    catch (err) { toast.error((err as Error).message, { duration: LONG_TOAST }); }
  }

  async function create(e: SubmitEvent) {
    e.preventDefault();
    try {
      const name = title.trim() || suggestion;
      if (!name) return;
      const list = await api.createList(name);
      navigate(`/lists/${list.id}`);
    } catch (err) { toast.error((err as Error).message, { duration: LONG_TOAST }); }
  }
</script>

{#if !session.loaded}
  <Skeleton class="h-32 w-full" />
{:else if !session.user}
  <section class="py-20 text-center">
    <h1 class="text-4xl font-bold tracking-tight">{t('landing.title')}</h1>
    <p class="mx-auto mt-4 max-w-xl text-lg text-muted-foreground">{t('landing.subtitle')}</p>
    <div class="mt-8 flex justify-center gap-3">
      <Button href={loginUrl(true)} size="lg">{t('landing.start')}</Button>
      <Button href={loginUrl()} size="lg" variant="outline">{t('landing.logIn')}</Button>
    </div>
  </section>
{:else}
  <ListTabs />
  <div class="mb-6 flex flex-wrap items-end justify-between gap-4">
    <div>
      <h1 class="text-2xl font-semibold tracking-tight">{t('lists.title')}</h1>
      <p class="text-muted-foreground">{session.user.displayName ? t('lists.greeting', { name: session.user.displayName }) : t('lists.greetingNoName')}</p>
    </div>
    <form onsubmit={create} class="flex w-full gap-2 sm:w-auto">
      <div class="relative flex-1 sm:w-64 sm:flex-none">
        {#if !title && suggestion}
          <LightbulbIcon class="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-amber-500"
            aria-label={t('lists.suggested')} />
        {/if}
        <Input bind:value={title} placeholder={suggestion ?? t('lists.namePlaceholder')} required={!suggestion}
          title={suggestion ? t('lists.suggested') : undefined} class={title || !suggestion ? '' : 'pl-8'} />
      </div>
      <Button type="submit"><PlusIcon /> {t('lists.newList')}</Button>
      <Button type="button" variant="outline" onclick={() => (importOpen = true)} title={t('import.buttonTitle')}>
        <ImportIcon /> {t('import.button')}
      </Button>
    </form>
  </div>

  {#if !session.user.displayName}
    <Card.Root class="mb-6 border-primary/30">
      <Card.Header>
        <Card.Title class="flex items-center gap-2"><UserIcon class="size-4" /> {t('profile.prompt.title')}</Card.Title>
        <Card.Description>{t('profile.prompt.detail')}</Card.Description>
        <Card.Action><Button size="sm" onclick={() => (nameOpen = true)}>{t('profile.yourName')}</Button></Card.Action>
      </Card.Header>
    </Card.Root>
  {/if}

  {#if lists === null}
    <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {#each [1, 2, 3] as _}<Skeleton class="h-28" />{/each}
    </div>
  {:else if lists.length === 0}
    <Card.Root><Card.Content class="py-10 text-center text-muted-foreground">{t('lists.empty')}</Card.Content></Card.Root>
  {:else}
    <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {#each lists as list (list.id)}
        <a href={listPath(list)} class="block transition-transform hover:-translate-y-0.5">
          <Card.Root class="h-full hover:border-foreground/20">
            <Card.Header>
              <Card.Title class="flex flex-wrap items-center gap-2">
                {list.title}
                {#if list.revealed_at}<Badge variant="secondary">{t('lists.completed')}</Badge>{/if}
              </Card.Title>
              <Card.Description>{tn('lists.itemCount', list.item_count ?? 0)}</Card.Description>
            </Card.Header>
          </Card.Root>
        </a>
      {/each}
    </div>
  {/if}
  {#if followers.length}
    <div class="mt-8 flex flex-wrap items-center gap-2 text-sm">
      <span class="flex items-center gap-1.5 text-muted-foreground" title={t('follow.followersDetail')}>
        <UsersIcon class="size-4" /> {t('follow.followersLabel')}:
      </span>
      {#each followers as p (p.id)}
        <Badge variant="secondary" class="gap-1 py-0.5 pr-0.5">
          {personName(p)}
          <button type="button" class="rounded-full p-0.5 hover:bg-foreground/10" onclick={() => removeFollower(p)}
            title={t('follow.removeFollower', { name: personName(p) })} aria-label={t('follow.removeFollower', { name: personName(p) })}>
            <XIcon class="size-3" />
          </button>
        </Badge>
      {/each}
      <p class="basis-full text-xs text-muted-foreground">{t('follow.followersDetail')}</p>
    </div>
  {/if}
  <ImportDialog bind:open={importOpen} lists={lists ?? []} ondone={r => navigate(`/lists/${r.list.id}`)} />
{/if}

<NameDialog bind:open={nameOpen} />
