import { StorageErrorContext } from "./storageErrorContext.js";
import { useContext, useLayoutEffect, useRef } from "react";

export default function Modal({ label, onClose, children, centered = false }) {
  const storageError = useContext(StorageErrorContext);
  const ref = useRef(null);
  useLayoutEffect(() => {
    const element = ref.current;
    const opener = document.activeElement;
    element.showModal();
    return () => {
      element.close();
      if (opener instanceof HTMLElement && opener.isConnected)
        opener.focus({ preventScroll: true });
    };
  }, []);
  const trapTab = (event) => {
    if (event.key !== "Tab") return;
    const items = [
      ...ref.current.querySelectorAll(
        'button:not(:disabled), input:not(:disabled), select, textarea, [tabindex="0"]',
      ),
    ].filter((node) => node.getClientRects().length);
    const first = items[0],
      last = items.at(-1);
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    }
    if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  };
  return (
    <dialog
      ref={ref}
      aria-label={label}
      className="life-dialog"
      onKeyDown={trapTab}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div
        className={`flex min-h-full justify-center sm:items-center sm:p-4 ${centered ? "items-center p-4" : "items-end"}`}
        onClick={(event) => {
          if (event.target === event.currentTarget) onClose();
        }}
      >
        {children}
        {storageError && (
          <p
            role="alert"
            className="fixed inset-x-3 top-3 mx-auto max-w-md rounded-lg bg-amber-950 p-3 text-sm text-amber-100"
          >
            {storageError}
          </p>
        )}
      </div>
    </dialog>
  );
}
