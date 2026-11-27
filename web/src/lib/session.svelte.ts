import { api, type User } from './api';

export const session = $state({ user: null as User | null, loaded: false });

api.me()
  .then(u => { session.user = u; })
  .catch(() => {})
  .finally(() => { session.loaded = true; });

export const loginUrl = (signup = false) =>
  `/${signup ? 'signup' : 'login'}?returnTo=${encodeURIComponent(location.pathname)}`;
