<script lang="ts">
  import { Button } from '$lib/components/ui/button';
  let { message = "That page doesn't exist, or the link was revoked." }: { message?: string } = $props();
</script>

<div class="py-24 text-center">
  <h1 class="text-2xl font-semibold">Not found</h1>
  <p class="mt-2 text-muted-foreground">{message}</p>
  <Button href="/" variant="outline" class="mt-6">Go home</Button>
</div>
