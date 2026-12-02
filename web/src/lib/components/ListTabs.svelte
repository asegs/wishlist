<script lang="ts">
  // My lists | Saved: two pages that read as tabs, so each has its own address and Back works.
  import { t } from '$lib/copy';
  import { route } from '$lib/router.svelte';
  import { cn } from '$lib/utils';

  const tabs = [
    { href: '/', label: t('nav.myLists') },
    { href: '/saved', label: t('saved.tab') },
  ];
</script>

<nav class="mb-6 inline-flex rounded-lg bg-muted p-1 text-sm">
  {#each tabs as tab (tab.href)}
    <a href={tab.href} aria-current={route.path === tab.href ? 'page' : undefined}
      class={cn('rounded-md px-4 py-1.5 font-medium text-muted-foreground transition-colors hover:text-foreground',
        route.path === tab.href && 'bg-background text-foreground shadow-sm')}>
      {tab.label}
    </a>
  {/each}
</nav>
