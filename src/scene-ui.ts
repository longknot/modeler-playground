/** Native buttons and links retain their default actions inside the popup. */
export function createActionMenu(trigger: HTMLButtonElement, menu: HTMLElement, container: HTMLElement): void {
  const items = () => Array.from(menu.querySelectorAll<HTMLElement>('button:not(:disabled), a[href][role="menuitem"]'));
  const close = (restoreFocus = false) => {
    menu.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    if (restoreFocus) trigger.focus();
  };
  const open = (last = false) => {
    menu.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    const enabled = items();
    (last ? enabled.at(-1) : enabled[0])?.focus();
  };
  trigger.addEventListener('click', () => menu.hidden ? open() : close(true));
  trigger.addEventListener('keydown', event => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      open(event.key === 'ArrowUp');
    } else if (event.key === 'Escape') close(true);
    else if (event.key === 'Tab') close();
  });
  menu.addEventListener('keydown', event => {
    if (event.key === ' ' && event.target instanceof HTMLAnchorElement) {
      event.preventDefault();
      event.target.click();
      return;
    }
    if (event.key === 'Escape' || event.key === 'Tab') {
      if (event.key === 'Escape') event.preventDefault();
      close(true);
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const enabled = items();
    if (!enabled.length) return;
    const current = enabled.indexOf(document.activeElement as HTMLElement);
    const index = event.key === 'Home' ? 0 : event.key === 'End' ? enabled.length - 1
      : (current + (event.key === 'ArrowDown' ? 1 : -1) + enabled.length) % enabled.length;
    enabled[index]?.focus();
  });
  menu.addEventListener('click', event => {
    if (event.target instanceof Element && event.target.closest('[role="menuitem"]')) close(true);
  });
  document.addEventListener('pointerdown', event => {
    if (event.target instanceof Node && !container.contains(event.target)) close();
  });
}

/** Hover reveals controls; pinning supplies the same controls to touch/keyboard. */
export function createParameterOverlay(
  view: HTMLElement, wrapper: HTMLElement, trigger: HTMLButtonElement, panel: HTMLElement,
): { refresh(): void } {
  let available = false;
  let hovered = false;
  let pinned = false;
  let dismissed = false;
  const render = () => {
    wrapper.hidden = !available;
    const focused = panel.contains(document.activeElement);
    const visible = available && !dismissed && (hovered || pinned || focused);
    panel.hidden = !visible;
    trigger.setAttribute('aria-expanded', String(visible));
  };
  view.addEventListener('pointerenter', event => {
    if (event.pointerType === 'touch') return;
    hovered = true;
    dismissed = false;
    render();
  });
  view.addEventListener('pointerleave', () => { hovered = false; dismissed = false; render(); });
  trigger.addEventListener('click', () => {
    pinned = !pinned;
    dismissed = !pinned;
    render();
  });
  panel.addEventListener('focusout', () => queueMicrotask(render));
  wrapper.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    pinned = false;
    dismissed = true;
    trigger.focus();
    render();
  });
  document.addEventListener('pointerdown', event => {
    if (event.target instanceof Node && !wrapper.contains(event.target)) {
      pinned = false;
      dismissed = true;
      render();
    }
  });
  return {
    refresh() {
      available = Array.from(panel.querySelectorAll('#params, #presets')).some(el => el.childElementCount > 0);
      if (!available) { pinned = false; dismissed = false; }
      render();
    },
  };
}
