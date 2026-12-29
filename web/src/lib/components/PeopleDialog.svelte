<script lang="ts">
  // People you follow (Saved tab) or who follow you (My lists), with a way to remove each.
  // Removing asks inline (a second dialog on top of this one would be clumsy on a phone).
  import { t, tn } from '$lib/copy';
  import * as Dialog from '$lib/components/ui/dialog';
  import { Button } from '$lib/components/ui/button';
  import UserIcon from '@lucide/svelte/icons/user';
  import type { Person } from '$lib/api';

  let { open = $bindable(false), title, detail, empty, people, action, confirm, onremove }: {
    open?: boolean; title: string; detail: string; empty: string; people: Person[];
    /** The remove button's label, e.g. "Unfollow". */
    action: string;
    /** What removing means, shown before it happens. */
    confirm: (name: string) => string;
    onremove: (p: Person) => Promise<void>;
  } = $props();

  let confirming = $state<number | null>(null);
  let busy = $state(false);
  $effect(() => { if (!open) confirming = null; });
  const nameOf = (p: Person) => p.name ?? t('follow.noName');

  async function remove(p: Person) {
    busy = true;
    try { await onremove(p); confirming = null; } finally { busy = false; }
  }
</script>

<Dialog.Root bind:open>
  <Dialog.Content class="sm:max-w-md">
    <Dialog.Header>
      <Dialog.Title>{title}</Dialog.Title>
      <Dialog.Description>{people.length ? detail : empty}</Dialog.Description>
    </Dialog.Header>
    {#if people.length}
      <ul class="-mx-2 max-h-[60vh] divide-y overflow-y-auto">
        {#each people as p (p.id)}
          <li class="px-2 py-3">
            <div class="flex items-center gap-3">
              <span class="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <UserIcon class="size-4" />
              </span>
              <div class="min-w-0 flex-1">
                <div class="truncate font-medium">{nameOf(p)}</div>
                {#if p.list_count !== undefined}
                  <div class="text-sm text-muted-foreground">{tn('lists.listCount', p.list_count)}</div>
                {/if}
              </div>
              {#if confirming !== p.id}
                <Button size="sm" variant="outline" onclick={() => (confirming = p.id)}>{action}</Button>
              {/if}
            </div>
            {#if confirming === p.id}
              <div class="mt-3 rounded-md bg-muted p-3 text-sm">
                <p>{confirm(nameOf(p))}</p>
                <div class="mt-3 flex justify-end gap-2">
                  <Button size="sm" variant="ghost" onclick={() => (confirming = null)} disabled={busy}>{t('common.cancel')}</Button>
                  <Button size="sm" variant="destructive" onclick={() => remove(p)} disabled={busy}>{action}</Button>
                </div>
              </div>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
  </Dialog.Content>
</Dialog.Root>
