export function isAlwaysBlockedInputTarget(target: HTMLElement | null): boolean {
  if (!target) return false;

  return Boolean(
    target.closest(
      "input, textarea, select, [contenteditable='true'], [role='slider'], [data-canvas-slider='true'], [data-canvas-resize='true'], [data-canvas-chrome='true'], [data-canvas-drag-handle='true'], [data-canvas-shape-toolbar='true'], [data-canvas-rotate-control='true'], [data-canvas-rotate-handle='true']",
    ),
  );
}

export function isInteractiveControlTarget(target: HTMLElement | null): boolean {
  if (!target) return false;

  return Boolean(target.closest("button, a, [role='button'], [role='slider']"));
}

export function canScrollElementVertically(scrollEl: HTMLElement | null, deltaY: number): boolean {
  if (!scrollEl?.isConnected) return false;

  if (scrollEl.scrollHeight <= scrollEl.clientHeight + 2) return false;

  if (deltaY > 0) {
    return scrollEl.scrollTop > 1;
  }

  if (deltaY < 0) {
    return scrollEl.scrollTop + scrollEl.clientHeight < scrollEl.scrollHeight - 1;
  }

  return false;
}

export function installOneShotClickSuppressor(container: HTMLElement) {
  let timerId: number | null = null;

  const suppressClick = (clickEvent: MouseEvent) => {
    clickEvent.preventDefault();
    clickEvent.stopPropagation();
    cleanup();
  };

  const cleanup = () => {
    if (timerId !== null) {
      window.clearTimeout(timerId);
      timerId = null;
    }

    container.removeEventListener("click", suppressClick, true);
  };

  container.addEventListener("click", suppressClick, true);
  timerId = window.setTimeout(cleanup, 320);
}
