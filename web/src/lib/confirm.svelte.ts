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

/**
 * ask() from inside another dialog. Two open dialogs fight over focus, and the confirmation
 * closes itself at once (as a "no"). So close the current dialog, let its close animation
 * finish, then ask. The caller reopens it afterwards if it should.
 */
export async function askAfterClosing(close: () => void, options: ConfirmOptions): Promise<boolean> {
  close();
  await new Promise(resolve => setTimeout(resolve, 250));
  return ask(options);
}

export function answer(ok: boolean) {
  confirmState.open = false;
  resolve?.(ok);
  resolve = null;
}
