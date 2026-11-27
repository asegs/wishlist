<script lang="ts">
  import type { Snippet } from 'svelte';
  import * as Card from '$lib/components/ui/card';
  import GiftIcon from '@lucide/svelte/icons/gift';
  import ExternalLinkIcon from '@lucide/svelte/icons/external-link';
  import type { Item } from '$lib/api';

  let { item, muted = false, children }: { item: Item; muted?: boolean; children?: Snippet } = $props();
</script>

<Card.Root class="gap-0 overflow-hidden py-0 transition-opacity {muted ? 'opacity-60' : ''}">
  <div class="flex aspect-square items-center justify-center border-b bg-white">
    {#if item.image_url}
      <img src={item.image_url} alt="" loading="lazy" referrerpolicy="no-referrer" class="size-full object-contain p-4" />
    {:else}
      <GiftIcon class="size-12 text-muted-foreground/40" />
    {/if}
  </div>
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
