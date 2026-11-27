<script lang="ts">
  import * as Card from '$lib/components/ui/card';
  import { Button } from '$lib/components/ui/button';
  import { Badge } from '$lib/components/ui/badge';
  import { Input } from '$lib/components/ui/input';
  import CopyIcon from '@lucide/svelte/icons/copy';
  import TrashIcon from '@lucide/svelte/icons/trash-2';
  import UsersIcon from '@lucide/svelte/icons/users';
  import EyeOffIcon from '@lucide/svelte/icons/eye-off';
  import { toast } from 'svelte-sonner';
  import { api, shareUrl, type LinkKind, type List, type ShareLink } from '$lib/api';

  let { list, links = $bindable() }: { list: List; links: ShareLink[] } = $props();

  async function generate(kind: LinkKind) {
    try {
      const link = await api.createLink(list.id, kind);
      links = [...links, link];
      await copy(link);
    } catch (e) { toast.error((e as Error).message); }
  }

  async function copy(link: ShareLink) {
    try {
      await navigator.clipboard.writeText(shareUrl(link, list));
      toast.success('Link copied');
    } catch { /* clipboard blocked; the link is still shown */ }
  }

  async function revoke(link: ShareLink) {
    if (!confirm('Revoke this link? Anyone using it will lose access.')) return;
    await api.deleteLink(link.id);
    links = links.filter(l => l.id !== link.id);
    toast.success('Link revoked');
  }
</script>

<Card.Root>
  <Card.Header>
    <Card.Title>Share links</Card.Title>
    <Card.Description>Links only exist once you make one, and you can revoke any of them.</Card.Description>
  </Card.Header>
  <Card.Content class="grid gap-4">
    <div class="grid gap-3 sm:grid-cols-2">
      <button onclick={() => generate('family')} class="rounded-lg border p-4 text-left transition-colors hover:bg-muted">
        <div class="flex items-center gap-2 font-medium"><UsersIcon class="size-4" /> Generate family link</div>
        <p class="mt-1 text-sm text-muted-foreground">For everyone else. They can see what's reserved and reserve gifts. No account needed.</p>
      </button>
      <button onclick={() => generate('owner')} class="rounded-lg border border-amber-500/40 p-4 text-left transition-colors hover:bg-amber-50 dark:hover:bg-amber-950/30">
        <div class="flex items-center gap-2 font-medium"><EyeOffIcon class="size-4" /> Generate my link</div>
        <p class="mt-1 text-sm text-muted-foreground">
          Just for you: add, edit and remove items without logging in. It never shows reservations, and
          once opened it hides them on family links in that browser too. <strong>Don't share it.</strong>
        </p>
      </button>
    </div>

    {#each links as link (link.id)}
      <div class="flex items-center gap-2">
        <Badge variant="secondary" class="w-16 justify-center {link.kind === 'owner' ? 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100' : ''}">
          {link.kind === 'family' ? 'Family' : 'Mine'}
        </Badge>
        <Input readonly value={shareUrl(link, list)} onfocus={e => e.currentTarget.select()} class="font-mono text-xs" />
        <Button variant="outline" size="icon" onclick={() => copy(link)} aria-label="Copy"><CopyIcon /></Button>
        <Button variant="ghost" size="icon" onclick={() => revoke(link)} aria-label="Revoke"><TrashIcon /></Button>
      </div>
    {/each}
  </Card.Content>
</Card.Root>
