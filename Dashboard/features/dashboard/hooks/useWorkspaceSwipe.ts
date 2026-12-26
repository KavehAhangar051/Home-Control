import { useRef } from "react";

export interface TouchPoint {
  x: number;
  y: number;
}

function resolveSwipeGroupFilter(params: {
  touchStart: TouchPoint;
  touchEnd: TouchPoint;
  selectedGroupFilter: string | null;
  groupsOrder: readonly string[];
  minSwipeDistance?: number;
}): string | null | undefined {
  const { touchStart, touchEnd, selectedGroupFilter, groupsOrder, minSwipeDistance = 50 } = params;

  const distanceX = touchStart.x - touchEnd.x;
  const distanceY = touchStart.y - touchEnd.y;

  // Only trigger horizontal swipe if X movement is greater than Y movement
  if (Math.abs(distanceX) <= Math.abs(distanceY)) return undefined;

  const isLeftSwipe = distanceX > minSwipeDistance;
  const isRightSwipe = distanceX < -minSwipeDistance;

  if (!isLeftSwipe && !isRightSwipe) return undefined;

  const allGroups: Array<string | null> = [null, ...groupsOrder];
  const currIndex = allGroups.indexOf(selectedGroupFilter);
  const safeCurrIndex = currIndex === -1 ? 0 : currIndex;

  if (isRightSwipe) {
    const nextIndex = (safeCurrIndex + 1) % allGroups.length;

    return allGroups[nextIndex];
  }

  const prevIndex = (safeCurrIndex - 1 + allGroups.length) % allGroups.length;

  return allGroups[prevIndex];
}

export function useWorkspaceSwipe(
  selectedGroupFilter: string | null,
  setSelectedGroupFilter: (val: string | null) => void,
  groupsOrder: string[],
  enabled = false,
) {
  const touchStart = useRef<(TouchPoint & { id: number }) | null>(null);

  const onTouchStart = (event: React.TouchEvent) => {
    if (!enabled) {
      touchStart.current = null;

      return;
    }

    const touch = event.touches.length === 1 ? event.changedTouches[0] : undefined;
    touchStart.current = touch
      ? { id: touch.identifier, x: touch.clientX, y: touch.clientY }
      : null;
  };

  const onTouchEnd = (event: React.TouchEvent) => {
    if (!enabled) {
      touchStart.current = null;

      return;
    }

    const start = touchStart.current;
    touchStart.current = null;
    const touch = event.changedTouches[0];

    if (!start || event.touches.length !== 0 || touch?.identifier !== start.id) return;

    const nextFilter = resolveSwipeGroupFilter({
      touchStart: start,
      touchEnd: { x: touch.clientX, y: touch.clientY },
      selectedGroupFilter,
      groupsOrder,
    });

    if (nextFilter !== undefined) {
      setSelectedGroupFilter(nextFilter);
    }
  };

  const onTouchCancel = () => {
    touchStart.current = null;
  };

  return { onTouchStart, onTouchEnd, onTouchCancel };
}
