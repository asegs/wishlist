<script lang="ts" generics="K extends string | number">
  // Checkbox lists of items, grouped under a heading with an all/some/none checkbox. Used by
  // Roll over (one group per old list) and Import (one group: the other site's wishlist).
  import { t } from '$lib/copy';
  import { Badge } from '$lib/components/ui/badge';
  import GiftIcon from '@lucide/svelte/icons/gift';

  interface PickItem { id: K; title: string; price: string | null; image_url: string | null }
  interface Group { id: string | number; title: string; badge?: string; items: PickItem[] }

  let { groups, selected = $bindable([]) }: { groups: Group[]; selected?: K[] } = $props();

  const isOn = (id: K) => selected.includes(id);
  function toggleItem(id: K) {
    selected = isOn(id) ? selected.filter(x => x !== id) : [...selected, id];
  }
  /** Group checkbox: ticks every item in it, or clears them if they're all ticked. */
  function toggleGroup(g: Group) {
    const ids = g.items.map(i => i.id);
    const allOn = ids.every(isOn);
    selected = allOn ? selected.filter(x => !ids.includes(x)) : [...new Set([...selected, ...ids])];
  }
  const countOn = (g: Group) => g.items.filter(i => isOn(i.id)).length;

  /** Lets a group checkbox show "some selected". */
  function indeterminate(node: HTMLInputElement, value: boolean) {
    node.indeterminate = value;
    return { update: (v: boolean) => { node.indeterminate = v; } };
  }
</script>

<div class="grid max-h-[50dvh] gap-3 overflow-auto pr-1">
  {#each groups as g (g.id)}
    {@const on = countOn(g)}
    <section class="rounded-lg border">
      <label class="flex cursor-pointer items-center gap-3 border-b bg-muted/40 px-3 py-2">
        <input type="checkbox" class="size-4 accent-primary" checked={on === g.items.length}
          use:indeterminate={on > 0 && on < g.items.length} onchange={() => toggleGroup(g)} />
        <span class="flex flex-1 items-center gap-2 font-medium">
          {g.title}
          {#if g.badge}<Badge variant="secondary">{g.badge}</Badge>{/if}
        </span>
        <span class="text-xs text-muted-foreground">{t('rollover.selectedOf', { selected: on, total: g.items.length })}</span>
      </label>
      <ul class="divide-y">
        {#each g.items as item (item.id)}
          <li>
            <label class="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-muted/30">
              <input type="checkbox" class="size-4 accent-primary" checked={isOn(item.id)} onchange={() => toggleItem(item.id)} />
              <span class="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded border bg-white">
                {#if item.image_url}
                  <img src={item.image_url} alt="" loading="lazy" referrerpolicy="no-referrer" class="size-full object-contain" />
                {:else}
                  <GiftIcon class="size-4 text-muted-foreground/50" />
                {/if}
              </span>
              <span class="line-clamp-2 flex-1 text-sm">{item.title}</span>
              {#if item.price}<span class="text-sm text-muted-foreground">{item.price}</span>{/if}
            </label>
          </li>
        {/each}
      </ul>
    </section>
  {/each}
</div>
