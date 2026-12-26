import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";

export interface SegmentMenuPosition {
  top: number;
  left: number;
  placement: "top" | "bottom";
}

export function useCardHeaderLayout(segmentId: string) {
  const isSettingsOpen = useIoTStore((s) => s.openSegmentMenuId === segmentId);
  const setOpenSegmentMenuId = useIoTStore((s) => s.setOpenSegmentMenuId);
  const [showAutoOffMenuState, setShowAutoOffMenuState] = useState(false);
  const [menuPositionState, setMenuPositionState] = useState<SegmentMenuPosition | null>(null);

  const showAutoOffMenu = isSettingsOpen && showAutoOffMenuState;
  const menuPosition = menuPositionState;

  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const autoOffButtonRef = useRef<HTMLButtonElement>(null);
  const autoOffMenuRef = useRef<HTMLDivElement>(null);

  const setIsSettingsOpen = useCallback(
    (open: boolean) => {
      setShowAutoOffMenuState(false);

      if (open) setMenuPositionState(null);
      setOpenSegmentMenuId(open ? segmentId : null);
    },
    [segmentId, setOpenSegmentMenuId],
  );

  useEffect(() => {
    if (!isSettingsOpen && !showAutoOffMenu) return;

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;

      if (!(target instanceof Node)) return;

      const inMenu = menuRef.current?.contains(target) ?? false;
      const inTrigger = buttonRef.current?.contains(target) ?? false;

      if (!inMenu && !inTrigger) {
        setOpenSegmentMenuId(null);
        setShowAutoOffMenuState(false);

        return;
      }

      if (
        showAutoOffMenu &&
        autoOffMenuRef.current &&
        !autoOffMenuRef.current.contains(target) &&
        autoOffButtonRef.current &&
        !autoOffButtonRef.current.contains(target)
      ) {
        setShowAutoOffMenuState(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;

      if (showAutoOffMenu) {
        setShowAutoOffMenuState(false);
      } else {
        setOpenSegmentMenuId(null);
      }
    };

    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isSettingsOpen, showAutoOffMenu, setOpenSegmentMenuId]);

  const updateMenuPosition = useCallback(() => {
    const button = buttonRef.current;

    if (!button) return;

    const rect = button.getBoundingClientRect();
    const menuEl = menuRef.current;
    const margin = 8;
    const gap = 6;
    const viewportWidth = document.documentElement.clientWidth || window.innerWidth;
    const viewportHeight = window.innerHeight;
    const maxMenuWidth = Math.max(0, viewportWidth - margin * 2);
    const rawMenuWidth = menuEl?.offsetWidth || (viewportWidth < 640 ? 256 : 280);
    const menuWidth = Math.min(rawMenuWidth, maxMenuWidth);

    const menuHeight = Math.min(
      menuEl?.offsetHeight || 220,
      Math.max(0, viewportHeight - margin * 2),
    );

    const maxLeft = Math.max(margin, viewportWidth - margin - menuWidth);
    const left = Math.min(Math.max(rect.left, margin), maxLeft);

    const spaceBelow = viewportHeight - rect.bottom - margin;
    const spaceAbove = rect.top - margin;
    const openUpward = spaceBelow < menuHeight + gap && spaceAbove > spaceBelow;

    const maxTop = Math.max(margin, viewportHeight - margin - menuHeight);

    const top = openUpward
      ? Math.max(margin, rect.top - menuHeight - gap)
      : Math.max(margin, Math.min(maxTop, rect.bottom + gap));

    setMenuPositionState((prev) => {
      const nextPlacement = openUpward ? "top" : "bottom";

      if (
        prev &&
        Math.abs(prev.top - top) < 0.5 &&
        Math.abs(prev.left - left) < 0.5 &&
        prev.placement === nextPlacement
      ) {
        return prev;
      }

      return { top, left, placement: nextPlacement };
    });
  }, []);

  useLayoutEffect(() => {
    if (!isSettingsOpen) return;

    updateMenuPosition();

    let rafId: number | null = window.requestAnimationFrame(() => {
      rafId = null;
      updateMenuPosition();
    });

    const scheduleUpdate = () => {
      if (rafId !== null) return;

      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        updateMenuPosition();
      });
    };

    window.addEventListener("resize", scheduleUpdate, { passive: true });
    window.addEventListener("scroll", scheduleUpdate, { capture: true, passive: true });

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", scheduleUpdate);
      window.removeEventListener("scroll", scheduleUpdate, true);
    };
  }, [isSettingsOpen, updateMenuPosition]);

  return {
    isSettingsOpen,
    setIsSettingsOpen,
    showAutoOffMenu,
    setShowAutoOffMenu: setShowAutoOffMenuState,
    menuPosition,
    buttonRef,
    menuRef,
    autoOffButtonRef,
    autoOffMenuRef,
  };
}
