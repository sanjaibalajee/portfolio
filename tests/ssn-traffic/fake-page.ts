/** Just enough of a browser for the walker to be built without one. */
const quiet = { addEventListener() {}, removeEventListener() {} };
const page = globalThis as unknown as Record<string, unknown>;
page.window ??= quiet;
page.document ??= { ...quiet, hidden: false, pointerLockElement: null, exitPointerLock() {} };
page.HTMLElement ??= class {};
export const canvas = quiet as unknown as HTMLElement;
