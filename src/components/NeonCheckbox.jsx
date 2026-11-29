// From Uiverse.io by 00Kubi - https://uiverse.io/00Kubi/hot-dragonfly-56
// MIT License, Copyright (c) 00Kubi (Kubi)

import { useEffect, useRef, useState } from "react";
import "./NeonCheckbox.css";

const BORDER_COUNT = 4;
const PARTICLE_COUNT = 12;
const RING_COUNT = 3;
const SPARK_COUNT = 4;
const BURST_DURATION_MS = 650;

function renderSpans(count) {
  return Array.from({ length: count }, (_, index) => <span key={index} />);
}

function CheckboxVisual() {
  return (
    <span className="u056-frame" aria-hidden="true">
      <span className="u056-box">
        <span className="u056-check-container">
          <svg viewBox="0 0 24 24" className="u056-check">
            <path d="M3,12.5l7,7L21,5" />
          </svg>
        </span>
        <span className="u056-glow" />
        <span className="u056-borders">{renderSpans(BORDER_COUNT)}</span>
      </span>
      <span className="u056-effects">
        <span className="u056-particles">{renderSpans(PARTICLE_COUNT)}</span>
        <span className="u056-rings">
          {Array.from({ length: RING_COUNT }, (_, index) => (
            <span key={index} className="u056-ring" />
          ))}
        </span>
        <span className="u056-sparks">{renderSpans(SPARK_COUNT)}</span>
      </span>
    </span>
  );
}

/**
 * Reusable neon checkbox ported from Uiverse.io #hot-dragonfly-56.
 * Triggers particle/ring/spark burst only on false -> true transitions.
 */
export default function NeonCheckbox({
  checked = false,
  onChange,
  label,
  variant = "input",
  className = "",
}) {
  const [bursting, setBursting] = useState(false);
  const prevCheckedRef = useRef(checked);

  useEffect(() => {
    const wasChecked = prevCheckedRef.current;
    prevCheckedRef.current = checked;
    if (!wasChecked && checked) {
      setBursting(true);
      const timer = setTimeout(() => setBursting(false), BURST_DURATION_MS);
      return () => clearTimeout(timer);
    }
    setBursting(false);
    return undefined;
  }, [checked]);

  const rootClass = `u056-cb${bursting ? " is-burst" : ""}${className ? ` ${className}` : ""}`;

  if (variant === "button") {
    return (
      <button
        type="button"
        role="checkbox"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange?.(!checked)}
        className={rootClass}
      >
        <CheckboxVisual />
      </button>
    );
  }

  return (
    <span className={rootClass}>
      <input
        type="checkbox"
        className="u056-input"
        checked={checked}
        aria-label={label}
        onChange={(event) => onChange?.(event.target.checked, event)}
      />
      <CheckboxVisual />
    </span>
  );
}
