<script lang="ts">
  import { t } from '$lib/copy';
  import * as Dialog from '$lib/components/ui/dialog';
  import { Button } from '$lib/components/ui/button';
  import { Input } from '$lib/components/ui/input';
  import { Label } from '$lib/components/ui/label';
  import { toast } from 'svelte-sonner';
  import { api } from '$lib/api';
  import { session } from '$lib/session.svelte';

  let { open = $bindable(false) }: { open?: boolean } = $props();
  let name = $state('');
  let saving = $state(false);
  $effect(() => { if (open) name = session.user?.displayName ?? ''; });

  async function save(e: SubmitEvent) {
    e.preventDefault();
    saving = true;
    try {
      session.user = await api.setDisplayName(name);
      toast.success(t('profile.saved'));
      open = false;
    } catch (err) { toast.error((err as Error).message); } finally { saving = false; }
  }
</script>

<Dialog.Root bind:open>
  <Dialog.Content class="sm:max-w-sm">
    <form onsubmit={save} class="grid gap-4">
      <Dialog.Header>
        <Dialog.Title>{t('profile.yourName')}</Dialog.Title>
        <Dialog.Description>{t('profile.nameDetail', { example: t('shared.ownersList', { name: name.trim() || t('profile.exampleName') }) })}</Dialog.Description>
      </Dialog.Header>
      <div class="grid gap-2">
        <Label for="display-name">{t('profile.yourName')}</Label>
        <Input id="display-name" bind:value={name} placeholder={t('profile.namePlaceholder')} maxlength={60} required />
      </div>
      <Dialog.Footer>
        <Button type="button" variant="outline" onclick={() => (open = false)}>{t('common.cancel')}</Button>
        <Button type="submit" disabled={saving}>{saving ? t('common.saving') : t('common.save')}</Button>
      </Dialog.Footer>
    </form>
  </Dialog.Content>
</Dialog.Root>
