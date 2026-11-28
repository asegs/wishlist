<script lang="ts">
  import { t } from '$lib/copy';
  import type { Snippet } from 'svelte';
  import * as Card from '$lib/components/ui/card';
  import GiftIcon from '@lucide/svelte/icons/gift';
  import ExternalLinkIcon from '@lucide/svelte/icons/external-link';
  import LoaderIcon from '@lucide/svelte/icons/loader-2';
  import CheckIcon from '@lucide/svelte/icons/check';
  import type { Item } from '$lib/api';

  let { item, muted = false, reserved = false, children }: {
    item: Item;
    muted?: boolean;
    /** Show a big check mark over the picture. Only ever set on family views. */
    reserved?: boolean;
    children?: Snippet;
  } = $props();
</script>

<Card.Root class="gap-0 overflow-hidden py-0 transition-opacity {muted ? 'opacity-60' : ''}">
  <!-- The image opens the product link too, not just the title. -->
  <svelte:element this={item.url ? 'a' : 'div'}
    href={item.url ?? undefined} target={item.url ? '_blank' : undefined} rel={item.url ? 'noopener noreferrer' : undefined}
    aria-label={item.url ? item.title : undefined}
    class="relative flex aspect-square items-center justify-center border-b bg-white {item.url ? 'cursor-pointer transition-opacity hover:opacity-90' : ''}">
    {#if item.fetch_status === 'pending'}
      <div class="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-background/80 p-4 text-center backdrop-blur-[1px]">
        <LoaderIcon class="size-6 animate-spin text-muted-foreground" />
        <p class="text-sm font-medium">{t('items.fetching')}</p>
        <p class="text-xs text-muted-foreground">{t('items.fetchingHint')}</p>
      </div>
    {/if}
    {#if reserved}
      <div class="pointer-events-none absolute inset-0 z-[5] flex items-center justify-center bg-emerald-500/10">
        <CheckIcon class="size-3/5 text-emerald-500/50 drop-shadow-sm" strokeWidth={3} aria-label={t('shared.reservedBadge')} />
      </div>
    {/if}
    {#if item.image_url}
      <img src={item.image_url} alt="" loading="lazy" referrerpolicy="no-referrer" class="size-full object-contain p-4" />
    {:else}
      <GiftIcon class="size-12 text-muted-foreground/40" />
    {/if}
  </svelte:element>
  <div class="flex flex-1 flex-col gap-2 p-4">
    <h3 class="line-clamp-2 font-medium leading-snug">
      {#if item.url}
        <a href={item.url} target="_blank" rel="noopener noreferrer" class="hover:underline">
          {item.title}<ExternalLinkIcon class="ml-1 inline size-3 text-muted-foreground" />
        </a>
      {:else}
        {item.title}
      {/if}
    </h3>
    {#if item.price}<p class="text-lg font-semibold">{item.price}</p>{/if}
    {#if item.notes}<p class="text-sm whitespace-pre-line text-muted-foreground">{item.notes}</p>{/if}
    {#if children}<div class="mt-auto pt-2">{@render children()}</div>{/if}
  </div>
</Card.Root>
