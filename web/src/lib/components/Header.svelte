<script lang="ts">
  import { t } from '$lib/copy';
  import { Button } from '$lib/components/ui/button';
  import GiftIcon from '@lucide/svelte/icons/gift';
  import { loginUrl, session } from '$lib/session.svelte';
  import NameDialog from './NameDialog.svelte';
  import UserIcon from '@lucide/svelte/icons/user';

  let nameOpen = $state(false);
</script>

<header class="border-b bg-background">
  <div class="mx-auto flex h-14 max-w-5xl items-center justify-between px-4">
    <a href="/" class="flex items-center gap-2 font-semibold"><GiftIcon class="size-5" /> {t('app.name')}</a>
    {#if session.loaded}
      <nav class="flex items-center gap-2">
        {#if session.user}
          <Button variant="ghost" size="sm" onclick={() => (nameOpen = true)} title={t('profile.edit')}>
            <UserIcon /> {session.user.displayName ?? t('profile.yourName')}
          </Button>
          <Button href="/" variant="ghost" size="sm">{t('nav.myLists')}</Button>
          <Button href="/logout" variant="outline" size="sm">{t('nav.logOut')}</Button>
        {:else}
          <Button href={loginUrl()} variant="ghost" size="sm">{t('nav.logIn')}</Button>
          <Button href={loginUrl(true)} size="sm">{t('nav.signUp')}</Button>
        {/if}
      </nav>
    {/if}
  </div>
</header>

<NameDialog bind:open={nameOpen} />
