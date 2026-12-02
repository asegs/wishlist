<script lang="ts">
  import { Toaster } from '$lib/components/ui/sonner';
  import Header from '$lib/components/Header.svelte';
  import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
  import { match, route } from '$lib/router.svelte';
  import Home from './pages/Home.svelte';
  import ListEditor from './pages/ListEditor.svelte';
  import SharedList from './pages/SharedList.svelte';
  import Reservation from './pages/Reservation.svelte';
  import NotFound from './pages/NotFound.svelte';
  import Saved from './pages/Saved.svelte';

  // First match wins. "/:code/:slug?" is the catch-all for share links, so it goes last.
  const routes = [
    { pattern: '/', page: Home },
    { pattern: '/saved', page: Saved },
    { pattern: '/lists/:id', page: ListEditor },
    { pattern: '/r/:token', page: Reservation },
    { pattern: '/:code/:slug?', page: SharedList },
  ];

  const current = $derived.by(() => {
    for (const r of routes) {
      const params = match(r.pattern, route.path);
      if (params) return { page: r.page, params };
    }
    return { page: NotFound, params: {} };
  });
</script>

<!-- Confirmations disappear after 2 s; errors and warnings pass { duration: LONG_TOAST } so there is time to read them. -->
<Toaster richColors position="top-center" duration={2000} />
<ConfirmDialog />
<div class="min-h-screen bg-muted/30">
  <Header />
  <main class="mx-auto max-w-5xl px-4 py-8">
    {#key route.path}
      <current.page {...current.params as any} />
    {/key}
  </main>
</div>
