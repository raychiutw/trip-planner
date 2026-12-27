/**
 * Find the actual scrolling ancestor of `el`. AppShell uses a constrained
 * `.app-shell-main { overflow-y: auto }` as the scroll container, so the
 * window doesn't scroll. Fall back to document if no ancestor scrolls.
 */
export function findScrollContainer(el: HTMLElement): HTMLElement | Window {
  let parent: HTMLElement | null = el.parentElement;
  while (parent) {
    const cs = getComputedStyle(parent);
    const overflowY = cs.overflowY;
    if ((overflowY === 'auto' || overflowY === 'scroll') && parent.scrollHeight > parent.clientHeight) {
      return parent;
    }
    parent = parent.parentElement;
  }
  return window;
}
