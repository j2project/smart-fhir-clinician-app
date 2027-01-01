/**
 * All project pages of one GitHub account share an address, and with it this tab’s storage.
 * So every link out of the app opens in a new tab that can’t reach this one. The shared header and footer have such links too.
 */
export function leavesTheApp(a: HTMLAnchorElement): boolean {
  if (!/^https?:$/.test(a.protocol)) return false;
  return a.origin !== location.origin || a.pathname !== location.pathname;
}

/** Listens before the link is followed, for a mouse and for a keyboard. Returns what stops it. */
export function keepTabApart(): () => void {
  const mark = (e: Event) => {
    const a = e.target instanceof Element ? e.target.closest('a') : null;
    if (!a || !leavesTheApp(a)) return;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
  };
  document.addEventListener('click', mark, true);
  return () => document.removeEventListener('click', mark, true);
}
