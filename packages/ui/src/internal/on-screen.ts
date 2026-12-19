import { useId, useLayoutEffect, useSyncExternalStore } from 'react';

/**
 * Billing messages that the SDK's components render side by side, which only
 * one of them should show at a time:
 *
 *  - `creditsResolution`: an out-of-credits alert that carries the link to fix
 *    it. While one is on screen, the subscription status leaves out its own
 *    link to the same page.
 *  - `loadFailure`: a "couldn't load" line with its retry. Its retry reloads
 *    every failed status, so one line covers them all.
 */
export type OnScreenMessage = 'creditsResolution' | 'loadFailure';

const shown: Record<OnScreenMessage, readonly string[]> = {
  creditsResolution: [],
  loadFailure: [],
};
const listeners = new Set<() => void>();

function update(message: OnScreenMessage, holders: readonly string[]): void {
  shown[message] = holders;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function useHolders(message: OnScreenMessage): readonly string[] {
  return useSyncExternalStore(subscribe, () => shown[message]);
}

/**
 * Report `message` as on screen while `active`, and say whether this component
 * is the first to report it, in mount order: the one that shows it where only
 * one should. Reported in a layout effect, so the components that give way do
 * so before the first paint.
 */
export function useReportOnScreen(message: OnScreenMessage, active = true): boolean {
  const id = useId();
  const holders = useHolders(message);

  useLayoutEffect(() => {
    if (!active) return;
    update(message, [...shown[message], id]);
    return () => {
      update(
        message,
        shown[message].filter((holder) => holder !== id),
      );
    };
  }, [message, active, id]);

  return holders.length === 0 || holders[0] === id;
}

/** Whether some component is showing `message`. */
export function useIsOnScreen(message: OnScreenMessage): boolean {
  return useHolders(message).length > 0;
}
