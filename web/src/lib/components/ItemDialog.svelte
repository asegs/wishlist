<script lang="ts">
  import * as Dialog from '$lib/components/ui/dialog';
  import { Button } from '$lib/components/ui/button';
  import { Input } from '$lib/components/ui/input';
  import { Label } from '$lib/components/ui/label';
  import { Textarea } from '$lib/components/ui/textarea';
  import type { Item, ItemInput } from '$lib/api';

  let { open = $bindable(false), item, onsave }: {
    open?: boolean;
    item?: Item;
    onsave: (data: ItemInput) => Promise<void>;
  } = $props();

  let form = $state<Required<{ [K in keyof ItemInput]: string }>>({ url: '', title: '', price: '', image_url: '', notes: '' });
  let saving = $state(false);

  // Reset the form each time the dialog opens.
  $effect(() => {
    if (open) form = {
      url: item?.url ?? '', title: item?.title ?? '', price: item?.price ?? '',
      image_url: item?.image_url ?? '', notes: item?.notes ?? '',
    };
  });

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    saving = true;
    try { await onsave(form); open = false; } finally { saving = false; }
  }
</script>

<Dialog.Root bind:open>
  <Dialog.Content class="sm:max-w-lg">
    <form onsubmit={submit} class="grid gap-4">
      <Dialog.Header>
        <Dialog.Title>{item ? 'Edit item' : 'Add item by hand'}</Dialog.Title>
        {#if !item}<Dialog.Description>Anything you fill in wins over what's fetched from the link.</Dialog.Description>{/if}
      </Dialog.Header>
      <div class="grid gap-2"><Label for="f-url">Link</Label><Input id="f-url" type="url" bind:value={form.url} placeholder="https://…" /></div>
      <div class="grid gap-2"><Label for="f-title">Name</Label><Input id="f-title" bind:value={form.title} /></div>
      <div class="grid grid-cols-2 gap-4">
        <div class="grid gap-2"><Label for="f-price">Price</Label><Input id="f-price" bind:value={form.price} placeholder="£20" /></div>
        <div class="grid gap-2"><Label for="f-img">Image URL</Label><Input id="f-img" type="url" bind:value={form.image_url} /></div>
      </div>
      <div class="grid gap-2"><Label for="f-notes">Notes</Label><Textarea id="f-notes" bind:value={form.notes} placeholder="Size, colour, anything useful…" /></div>
      <Dialog.Footer>
        <Button type="button" variant="outline" onclick={() => (open = false)}>Cancel</Button>
        <Button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save'}</Button>
      </Dialog.Footer>
    </form>
  </Dialog.Content>
</Dialog.Root>
