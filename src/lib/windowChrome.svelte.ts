import { getCurrentWindow } from "@tauri-apps/api/window";

export type ResizeDirection =
  | "East"
  | "North"
  | "NorthEast"
  | "NorthWest"
  | "South"
  | "SouthEast"
  | "SouthWest"
  | "West";

const INTERACTIVE_SELECTOR =
  'button, a, input, textarea, select, label, [role="button"], [role="listbox"], [role="option"], [role="menuitem"], [contenteditable="true"], [data-no-drag]';

function detectTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

class WindowChromeState {
  isTauri = $state(detectTauri());
  isMaximized = $state(false);
}

export const windowChrome = new WindowChromeState();

export function initWindowChrome(): () => void {
  windowChrome.isTauri = detectTauri();
  if (!windowChrome.isTauri) return () => {};

  let unlistenResize: (() => void) | null = null;
  let disposed = false;

  const syncMaximized = async () => {
    try {
      const maximized = await getCurrentWindow().isMaximized();
      if (!disposed) windowChrome.isMaximized = maximized;
    } catch {
      // Ignore outside Tauri runtime
    }
  };

  void syncMaximized();

  try {
    void getCurrentWindow()
      .onResized(() => {
        void syncMaximized();
      })
      .then((fn) => {
        if (disposed) {
          fn();
        } else {
          unlistenResize = fn;
        }
      })
      .catch(() => {});
  } catch {
    // Ignore outside Tauri runtime
  }

  return () => {
    disposed = true;
    unlistenResize?.();
  };
}

export async function minimizeWindow(): Promise<void> {
  if (!windowChrome.isTauri) return;
  try {
    await getCurrentWindow().minimize();
  } catch {
    // ignore
  }
}

export async function toggleMaximizeWindow(): Promise<void> {
  if (!windowChrome.isTauri) return;
  try {
    const win = getCurrentWindow();
    await win.toggleMaximize();
    windowChrome.isMaximized = await win.isMaximized();
  } catch {
    // ignore
  }
}

export async function closeWindow(): Promise<void> {
  if (!windowChrome.isTauri) return;
  try {
    await getCurrentWindow().close();
  } catch {
    // ignore
  }
}

export function startWindowResize(direction: ResizeDirection, e: MouseEvent): void {
  if (!windowChrome.isTauri || windowChrome.isMaximized || e.button !== 0) return;
  e.preventDefault();
  e.stopPropagation();
  void getCurrentWindow()
    .startResizeDragging(direction)
    .catch(() => {});
}

export function handleTitlebarMouseDown(e: MouseEvent): void {
  if (!windowChrome.isTauri || e.button !== 0 || e.defaultPrevented) return;
  const target = e.target as HTMLElement | null;
  if (target?.closest(INTERACTIVE_SELECTOR)) return;

  e.preventDefault();
  if (e.detail === 2) {
    void toggleMaximizeWindow();
  } else {
    void getCurrentWindow()
      .startDragging()
      .catch(() => {});
  }
}
