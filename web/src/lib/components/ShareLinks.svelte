<script lang="ts">
  import { t } from '$lib/copy';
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
      toast.success(t('share.copied'));
    } catch { /* clipboard blocked; the link is still shown */ }
  }

  async function revoke(link: ShareLink) {
    if (!confirm(t('share.confirmRevoke'))) return;
    await api.deleteLink(link.id);
    links = links.filter(l => l.id !== link.id);
    toast.success(t('share.revoked'));
  }
</script>

<Card.Root>
  <Card.Header>
    <Card.Title>{t('share.title')}</Card.Title>
    <Card.Description>{t('share.detail')}</Card.Description>
  </Card.Header>
  <Card.Content class="grid gap-4">
    <div class="grid gap-3 sm:grid-cols-2">
      <button onclick={() => generate('family')} class="rounded-lg border p-4 text-left transition-colors hover:bg-muted">
        <div class="flex items-center gap-2 font-medium"><UsersIcon class="size-4" /> {t('share.family.title')}</div>
        <p class="mt-1 text-sm text-muted-foreground">{t('share.family.detail')}</p>
      </button>
      <button onclick={() => generate('owner')} class="rounded-lg border border-amber-500/40 p-4 text-left transition-colors hover:bg-amber-50 dark:hover:bg-amber-950/30">
        <div class="flex items-center gap-2 font-medium"><EyeOffIcon class="size-4" /> {t('share.mine.title')}</div>
        <p class="mt-1 text-sm text-muted-foreground">
          {t('share.mine.detail')} <strong>{t('share.mine.warning')}</strong>
        </p>
      </button>
    </div>

    {#each links as link (link.id)}
      <div class="flex items-center gap-2">
        <Badge variant="secondary" class="w-16 justify-center {link.kind === 'owner' ? 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100' : ''}">
          {link.kind === 'family' ? t('share.family.badge') : t('share.mine.badge')}
        </Badge>
        <Input readonly value={shareUrl(link, list)} onfocus={e => e.currentTarget.select()} class="font-mono text-xs" />
        <Button variant="outline" size="icon" onclick={() => copy(link)} aria-label={t('share.copy')} title={t('share.copy')}><CopyIcon /></Button>
        <Button variant="ghost" size="icon" onclick={() => revoke(link)} aria-label={t('share.revoke')} title={t('share.revoke')}><TrashIcon /></Button>
      </div>
    {/each}
  </Card.Content>
</Card.Root>
