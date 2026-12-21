let target: HTMLElement | null = null;
export function setPortalTarget(el: HTMLElement | null): void {
  target = el;
}
export function getPortalTarget(): HTMLElement | null {
  return target;
}
