export function isWakeLockSupported() {
  return typeof navigator !== "undefined" && Boolean(navigator.wakeLock?.request);
}

export async function requestScreenWakeLock() {
  try {
    if (isWakeLockSupported()) {
      const sentinel = await navigator.wakeLock.request("screen");
      let released = false;
      return {
        get active() {
          return !released && !sentinel.released;
        },
        async release() {
          if (released || sentinel.released) return;
          try {
            await sentinel.release();
            released = true;
          } catch {
            // A later call may retry if the browser still holds the lock.
          }
        },
      };
    }
  } catch {
    // The browser can deny a request when the document is hidden.
  }
  return { active: false, release: async () => {} };
}
