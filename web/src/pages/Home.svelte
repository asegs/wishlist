<script lang="ts">
  import * as Card from '$lib/components/ui/card';
  import { Button } from '$lib/components/ui/button';
  import { Input } from '$lib/components/ui/input';
  import { Skeleton } from '$lib/components/ui/skeleton';
  import PlusIcon from '@lucide/svelte/icons/plus';
  import { toast } from 'svelte-sonner';
  import { api, type List } from '$lib/api';
  import { navigate } from '$lib/router.svelte';
  import { loginUrl, session } from '$lib/session.svelte';
  import { suggestListName } from '$lib/suggest';

  let lists = $state<List[] | null>(null);
  let title = $state('');
  // Shown as the placeholder, and used if you create a list without typing a name.
  const suggestion = $derived(suggestListName(lists ?? []));

  $effect(() => {
    if (session.user) api.lists().then(l => (lists = l)).catch(e => toast.error(e.message));
  });

  async function create(e: SubmitEvent) {
    e.preventDefault();
    try {
      const list = await api.createList(title.trim() || suggestion);
      navigate(`/lists/${list.id}`);
    } catch (err) { toast.error((err as Error).message); }
  }
</script>

{#if !session.loaded}
  <Skeleton class="h-32 w-full" />
{:else if !session.user}
  <section class="py-20 text-center">
    <h1 class="text-4xl font-bold tracking-tight">Family wishlists, minus the spoilers</h1>
    <p class="mx-auto mt-4 max-w-xl text-lg text-muted-foreground">
      Paste product links, share a link with family. They can reserve gifts without an account,
      and you get your own link that never shows what's been picked.
    </p>
    <div class="mt-8 flex justify-center gap-3">
      <Button href={loginUrl(true)} size="lg">Create your list</Button>
      <Button href={loginUrl()} size="lg" variant="outline">Log in</Button>
    </div>
  </section>
{:else}
  <div class="mb-6 flex flex-wrap items-end justify-between gap-4">
    <div>
      <h1 class="text-2xl font-semibold tracking-tight">My lists</h1>
      <p class="text-muted-foreground">Hi {session.user.name ?? 'there'} 👋</p>
    </div>
    <form onsubmit={create} class="flex w-full gap-2 sm:w-auto">
      <Input bind:value={title} placeholder={suggestion} class="sm:w-64" />
      <Button type="submit"><PlusIcon /> New list</Button>
    </form>
  </div>

  {#if lists === null}
    <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {#each [1, 2, 3] as _}<Skeleton class="h-28" />{/each}
    </div>
  {:else if lists.length === 0}
    <Card.Root><Card.Content class="py-10 text-center text-muted-foreground">No lists yet. Create one above.</Card.Content></Card.Root>
  {:else}
    <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {#each lists as list (list.id)}
        <a href="/lists/{list.id}" class="block transition-transform hover:-translate-y-0.5">
          <Card.Root class="h-full hover:border-foreground/20">
            <Card.Header>
              <Card.Title>{list.title}</Card.Title>
              <Card.Description>{list.item_count} item{list.item_count === 1 ? '' : 's'}</Card.Description>
            </Card.Header>
          </Card.Root>
        </a>
      {/each}
    </div>
  {/if}
{/if}
