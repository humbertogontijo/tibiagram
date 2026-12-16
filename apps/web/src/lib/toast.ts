/**
 * Toasts from outside React (e.g. automatic network sharing): {@link ToastProvider} registers a
 * sink; {@link notifyToast} forwards to it. No-op until the provider mounts.
 */
export type ToastAction = { label: string; run: () => void }

type ToastFn = (text: string, action?: ToastAction) => void

let sink: ToastFn | null = null

/** Called by {@link ToastProvider}; pass `null` on unmount. */
export function setToastSink(fn: ToastFn | null): void {
  sink = fn
}

/** Shows a toast when the provider is mounted; otherwise does nothing. */
export function notifyToast(text: string, action?: ToastAction): void {
  sink?.(text, action)
}
