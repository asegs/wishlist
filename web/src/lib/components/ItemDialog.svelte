<script lang="ts">
  import { t } from '$lib/copy';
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
        <Dialog.Title>{item ? t('itemDialog.editTitle') : t('itemDialog.addTitle')}</Dialog.Title>
        {#if !item}<Dialog.Description>{t('itemDialog.addDetail')}</Dialog.Description>{/if}
      </Dialog.Header>
      <div class="grid gap-2"><Label for="f-url">{t('itemDialog.link')}</Label><Input id="f-url" type="url" bind:value={form.url} placeholder="https://…" /></div>
      <div class="grid gap-2"><Label for="f-title">{t('itemDialog.name')}</Label><Input id="f-title" bind:value={form.title} /></div>
      <div class="grid grid-cols-2 gap-4">
        <div class="grid gap-2"><Label for="f-price">{t('itemDialog.price')}</Label><Input id="f-price" bind:value={form.price} placeholder={t('itemDialog.pricePlaceholder')} /></div>
        <div class="grid gap-2"><Label for="f-img">{t('itemDialog.image')}</Label><Input id="f-img" type="url" bind:value={form.image_url} /></div>
      </div>
      <div class="grid gap-2"><Label for="f-notes">{t('itemDialog.notes')}</Label><Textarea id="f-notes" bind:value={form.notes} placeholder={t('itemDialog.notesPlaceholder')} /></div>
      <Dialog.Footer>
        <Button type="button" variant="outline" onclick={() => (open = false)}>{t('common.cancel')}</Button>
        <Button type="submit" disabled={saving}>{saving ? t('common.saving') : t('common.save')}</Button>
      </Dialog.Footer>
    </form>
  </Dialog.Content>
</Dialog.Root>
