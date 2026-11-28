<script lang="ts">
  import { LONG_TOAST } from '$lib/utils';
  // The list's two links in one modal: the family link up front, your private link below.
  import { t } from '$lib/copy';
  import * as Dialog from '$lib/components/ui/dialog';
  import { Button } from '$lib/components/ui/button';
  import { Input } from '$lib/components/ui/input';
  import CopyIcon from '@lucide/svelte/icons/copy';
  import RefreshIcon from '@lucide/svelte/icons/refresh-cw';
  import UsersIcon from '@lucide/svelte/icons/users';
  import EyeOffIcon from '@lucide/svelte/icons/eye-off';
  import { toast } from 'svelte-sonner';
  import { askAfterClosing } from '$lib/confirm.svelte';
  import { api, shareUrl, type LinkKind, type List, type ListLinks } from '$lib/api';

  let { open = $bindable(false), list, links = $bindable() }: {
    open?: boolean;
    list: List;
    links: ListLinks;
  } = $props();

  async function copy(kind: LinkKind) {
    try {
      await navigator.clipboard.writeText(shareUrl(links[kind], list));
      toast.success(t('share.copied'));
    } catch { /* clipboard blocked: the link is still selectable in the field */ }
  }

  let resetting = $state<LinkKind | null>(null);
  async function reset(kind: LinkKind) {
    const ok = await askAfterClosing(() => (open = false),
      { title: t('share.confirmResetTitle'), message: t(`share.confirmReset.${kind}`), action: t('share.confirmResetAction') });
    open = true; // back to Share either way, so the new (or unchanged) link is right there
    if (!ok) return;
    resetting = kind;
    try {
      links = { ...links, [kind]: await api.resetLink(list.id, kind) };
      toast.success(t('share.resetDone'));
    } catch (e) { toast.error((e as Error).message, { duration: LONG_TOAST }); } finally { resetting = null; }
  }

  const selectAll = (e: Event) => (e.currentTarget as HTMLInputElement).select();
</script>

{#snippet refreshButton(kind: LinkKind)}
  <Button variant="ghost" size="icon" onclick={() => reset(kind)} disabled={resetting !== null}
    aria-label={t('share.reset')} title={t('share.reset')}>
    <RefreshIcon class={resetting === kind ? 'animate-spin' : ''} />
  </Button>
{/snippet}

<Dialog.Root bind:open>
  <Dialog.Content class="sm:max-w-lg">
    <Dialog.Header>
      <Dialog.Title>{t('share.title', { list: list.title })}</Dialog.Title>
    </Dialog.Header>

    <!-- Family link: the one you'll share most, so it gets the big button. -->
    <section class="grid gap-3 rounded-lg border bg-muted/40 p-4">
      <div>
        <h3 class="flex items-center gap-2 font-medium"><UsersIcon class="size-4" /> {t('share.family.title')}</h3>
        <p class="mt-1 text-sm text-muted-foreground">{t('share.family.detail')}</p>
      </div>
      <div class="flex gap-2">
        <Input readonly value={shareUrl(links.family, list)} onfocus={selectAll} onclick={selectAll} class="bg-background font-mono text-xs" />
        {@render refreshButton('family')}
      </div>
      <Button size="lg" onclick={() => copy('family')}><CopyIcon /> {t('share.family.copy')}</Button>
    </section>

    <!-- Private link: smaller, with a warning. -->
    <section class="grid gap-2 rounded-lg border border-amber-500/40 p-3">
      <div>
        <h3 class="flex items-center gap-2 text-sm font-medium"><EyeOffIcon class="size-4" /> {t('share.mine.title')}</h3>
        <p class="mt-1 text-xs text-muted-foreground">
          {t('share.mine.detail')} <strong class="text-amber-700 dark:text-amber-400">{t('share.mine.warning')}</strong>
        </p>
      </div>
      <div class="flex gap-2">
        <Input readonly value={shareUrl(links.owner, list)} onfocus={selectAll} onclick={selectAll} class="h-8 font-mono text-xs" />
        <Button variant="outline" size="sm" onclick={() => copy('owner')}><CopyIcon /> {t('share.mine.copy')}</Button>
        {@render refreshButton('owner')}
      </div>
    </section>
  </Dialog.Content>
</Dialog.Root>
