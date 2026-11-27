<script lang="ts">
  import { Button } from '$lib/components/ui/button';
  import GiftIcon from '@lucide/svelte/icons/gift';
  import { loginUrl, session } from '$lib/session.svelte';
</script>

<header class="border-b bg-background">
  <div class="mx-auto flex h-14 max-w-5xl items-center justify-between px-4">
    <a href="/" class="flex items-center gap-2 font-semibold"><GiftIcon class="size-5" /> Wishlist</a>
    {#if session.loaded}
      <nav class="flex items-center gap-2">
        {#if session.user}
          <Button href="/" variant="ghost" size="sm">My lists</Button>
          <Button href="/logout" variant="outline" size="sm">Log out</Button>
        {:else}
          <Button href={loginUrl()} variant="ghost" size="sm">Log in</Button>
          <Button href={loginUrl(true)} size="sm">Sign up</Button>
        {/if}
      </nav>
    {/if}
  </div>
</header>
