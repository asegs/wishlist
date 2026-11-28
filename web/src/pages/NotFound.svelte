<script lang="ts">
  import { t } from '$lib/copy';
  import { Button } from '$lib/components/ui/button';
  let { message = t('notFound.detail') }: { message?: string } = $props();
</script>

<div class="py-24 text-center">
  <h1 class="text-2xl font-semibold">{t('notFound.title')}</h1>
  <p class="mt-2 text-muted-foreground">{message}</p>
  <Button href="/" variant="outline" class="mt-6">{t('common.goHome')}</Button>
</div>
