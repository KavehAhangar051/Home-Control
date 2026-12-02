"use client";

/**
 * The React side of the dissolve web components, from dissolve (dissolve-ui). This file is yours.
 * Each component is a framework free core (<name>.core.ts) that owns its DOM; this hook mounts it
 * on a host element and keeps it in sync with the React props.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

/** What every core returns: the component, live. */
export type DissolveInstance<P> = {
  /** Applies changed props. An undefined value puts the default back. */
  update: (props: Partial<P>) => void;
  /** Stops every listener, frame and timer, and removes what the core added to the host. */
  destroy: () => void;
};

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

export interface UseDissolveCoreOptions {
  /** Set true only when the caller needs reactive `instance` state for React portals (e.g. ElasticSlider icons). */
  portal?: boolean;
}

/**
 * Creates the core on mount, passes changed props on subsequent renders (props removed since the
 * last render go back to their default), and destroys it on unmount.
 * `host` is the ref of the element the core mounts into. `instance` is populated only when
 * `options.portal` is true, avoiding an unnecessary mount-time re-render for non-portal cores.
 */
export function useDissolveCore<P extends object, I extends DissolveInstance<P>>(
  create: (el: HTMLElement, props: P) => I,
  props: P,
  options?: UseDissolveCoreOptions,
) {
  const trackPortal = Boolean(options?.portal);
  const node = useRef<HTMLElement | null>(null);

  const host = useCallback((el: HTMLElement | null) => {
    node.current = el;
  }, []);

  const current = useRef<I | null>(null);
  const last = useRef<P>(props);
  const didMount = useRef(false);
  const [instance, setInstance] = useState<I | null>(null);

  useIsomorphicLayoutEffect(() => {
    const el = node.current;

    if (!el) return;
    const i = create(el, last.current);
    current.current = i;
    didMount.current = false;

    if (trackPortal) setInstance(i);

    return () => {
      i.destroy();
      current.current = null;
      didMount.current = false;

      if (trackPortal) setInstance(null);
    };
  }, [create, trackPortal]);

  useIsomorphicLayoutEffect(() => {
    if (!didMount.current) {
      didMount.current = true;
      last.current = props;

      return;
    }

    const next = { ...props } as Record<string, unknown>;

    for (const k of Object.keys(last.current)) if (!(k in next)) next[k] = undefined;
    last.current = props;
    current.current?.update(next as Partial<P>);
  });

  return { host, instance, current };
}
