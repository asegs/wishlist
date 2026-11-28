// A styled replacement for window.confirm(): `if (!(await ask({ ... }))) return;`
// One <ConfirmDialog /> in App.svelte shows whatever is currently being asked.

export interface ConfirmOptions {
  title: string;
  message?: string;
  /** Label for the confirm button. */
  action: string;
  /** Label for the button that backs out (defaults to "Cancel"). */
  cancel?: string;
  /** Red confirm button, for deletes. */
  destructive?: boolean;
}

export const confirmState = $state<{ open: boolean; options: ConfirmOptions | null }>({ open: false, options: null });
let resolve: ((ok: boolean) => void) | null = null;

export function ask(options: ConfirmOptions): Promise<boolean> {
  resolve?.(false); // a new question cancels any unanswered one
  confirmState.options = options;
  confirmState.open = true;
  return new Promise(r => { resolve = r; });
}

export function answer(ok: boolean) {
  confirmState.open = false;
  resolve?.(ok);
  resolve = null;
}
