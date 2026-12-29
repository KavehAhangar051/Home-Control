/**
 * Priority-ordered Capacitor Android hardware Back / system back-gesture stack.
 * Ensures the topmost transient layer (picker -> modal -> drawer -> dock panel -> sub-view)
 * consumes the first Back press before delegating to native minimize/exit or history back.
 */

export const ANDROID_BACK_PRIORITY = {
  SUB_VIEW: 10,
  DOCK_PANEL: 20,
  DRAWER: 30,
  MODAL: 40,
  PICKER: 50,
} as const;

export type AndroidBackPriority =
  (typeof ANDROID_BACK_PRIORITY)[keyof typeof ANDROID_BACK_PRIORITY];

export type AndroidBackHandler = () => boolean;

export type AndroidBackOutcome = "handled" | "history" | "minimized" | "exited" | "noop";

export interface AndroidBackFallbackActions {
  canGoBack: boolean;
  historyBack?: () => void;
  minimizeApp?: () => Promise<void> | void;
  exitApp?: () => Promise<void> | void;
}

interface BackEntry {
  id: number;
  priority: AndroidBackPriority;
  handler: AndroidBackHandler;
}

export interface AndroidBackStack {
  register: (priority: AndroidBackPriority, handler: AndroidBackHandler) => () => void;
  dispatch: (fallback: AndroidBackFallbackActions) => Promise<AndroidBackOutcome>;
  getRegisteredCount: () => number;
}

export function createAndroidBackStack(): AndroidBackStack {
  const entries: BackEntry[] = [];
  let nextId = 1;

  const register = (priority: AndroidBackPriority, handler: AndroidBackHandler): (() => void) => {
    const id = nextId;
    nextId += 1;
    entries.push({ id, priority, handler });

    let isRemoved = false;

    return () => {
      if (isRemoved) return;

      isRemoved = true;
      const index = entries.findIndex((entry) => entry.id === id);

      if (index !== -1) {
        entries.splice(index, 1);
      }
    };
  };

  const dispatch = async (fallback: AndroidBackFallbackActions): Promise<AndroidBackOutcome> => {
    const ordered = [...entries].sort((a, b) => {
      if (b.priority !== a.priority) return b.priority - a.priority;

      return b.id - a.id;
    });

    for (let i = 0; i < ordered.length; i += 1) {
      if (ordered[i]?.handler()) {
        return "handled";
      }
    }

    if (fallback.canGoBack && fallback.historyBack) {
      fallback.historyBack();

      return "history";
    }

    if (fallback.minimizeApp) {
      try {
        await fallback.minimizeApp();

        return "minimized";
      } catch {
        if (fallback.exitApp) {
          await fallback.exitApp();

          return "exited";
        }
      }
    }

    if (fallback.exitApp) {
      await fallback.exitApp();

      return "exited";
    }

    return "noop";
  };

  return {
    register,
    dispatch,
    getRegisteredCount: () => entries.length,
  };
}

const globalAndroidBackStack = createAndroidBackStack();

export function registerAndroidBackHandler(
  priority: AndroidBackPriority,
  handler: AndroidBackHandler,
): () => void {
  return globalAndroidBackStack.register(priority, handler);
}

export function dispatchAndroidBackPress(
  fallback: AndroidBackFallbackActions,
): Promise<AndroidBackOutcome> {
  return globalAndroidBackStack.dispatch(fallback);
}
