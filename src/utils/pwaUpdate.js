// The UI can ask detail.worker to SKIP_WAITING after the user accepts the update.
export function watchForUpdate(registration) {
  let announced;
  function announceWaiting() {
    const worker = registration.waiting;
    if (!registration.active || !worker || worker === announced) return;
    announced = worker;
    window.dispatchEvent(
      new CustomEvent("lifeos:sw-update", {
        detail: { registration, worker },
      }),
    );
  }
  function watchInstalling() {
    const worker = registration.installing;
    if (worker) {
      const onStateChange = () => {
        if (worker.state === "installed") announceWaiting();
        if (worker.state !== "installing") {
          worker.removeEventListener("statechange", onStateChange);
        }
      };
      worker.addEventListener("statechange", onStateChange);
    }
    announceWaiting();
  }
  registration.addEventListener("updatefound", watchInstalling);
  watchInstalling();
}
