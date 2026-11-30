// Lucian UX/UI Prompt #380 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#380
import { useEffect, useId, useRef, useState } from "react";
import "./HomeEnergySlider.css";

const LEVELS = ["Rất thấp", "Thấp", "Vừa phải", "Cao", "Rất cao"];
const SAVED_MESSAGE = "Cảm ơn bạn!";
const SAVED_POSITIONS = [0, 30, 55, 70, 100];
const mix = (a, b, ratio) => a + (b - a) * ratio;
const clamp = (value) => Math.max(0, Math.min(1, value));
const levelIndex = (value) => Math.min(4, Math.floor(value / 20));
const reducedMotion = () =>
  window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

function tint(position) {
  const from = position < 0.5 ? [255, 135, 135] : [255, 212, 59];
  const to = position < 0.5 ? [255, 212, 59] : [105, 219, 124];
  const ratio = position < 0.5 ? position * 2 : (position - 0.5) * 2;
  return `rgb(${from.map((value, i) => Math.round(mix(value, to[i], ratio))).join(",")})`;
}

function EnergyFace({ position, faceRef }) {
  const clipId = useId();
  const tilt = position < 0.5 ? mix(9, 0, position / 0.5) : 0;
  const browY = 40 - Math.max(0, position - 0.5) * 12;
  const browArc = position > 0.5 ? -(position - 0.5) * 9 : 0;
  const squint = clamp((position - 0.6) / 0.2);
  const crescentEyes = position >= 0.8;
  const opening = clamp((position - 0.68) / 0.28);
  const mouthCurve = mix(mix(-16, 14, clamp(position / 0.68)), 6, opening);
  const mouthDepth = mix(mouthCurve, 46, opening);
  const mouthWidth = mix(20, 27, position) + opening * 3;
  const mouthY = mix(98, 90, position);
  const mouth = `M${66 - mouthWidth} ${mouthY} Q66 ${mouthY + mouthCurve} ${66 + mouthWidth} ${mouthY}
    C${66 + mouthWidth * 0.8} ${mouthY + mouthDepth * 0.68} ${66 - mouthWidth * 0.8} ${mouthY + mouthDepth * 0.68} ${66 - mouthWidth} ${mouthY}Z`;

  return (
    <svg
      ref={faceRef}
      className="u380-face"
      viewBox="0 0 132 132"
      aria-hidden="true"
    >
      <circle className="u380-head" cx="66" cy="66" r="62" />
      {[34, 98].map((x) => (
        <ellipse
          key={x}
          cx={x}
          cy="82"
          rx="11"
          ry="7"
          fill="#FF6B6B"
          opacity={Math.max(0, (position - 0.5) * 1.6)}
        />
      ))}
      <path
        className="u380-line"
        d={`M34 ${browY - tilt} Q45 ${browY + browArc} 56 ${browY + tilt}`}
      />
      <path
        className="u380-line"
        d={`M98 ${browY - tilt} Q87 ${browY + browArc} 76 ${browY + tilt}`}
      />
      {crescentEyes ? (
        <path
          className="u380-line"
          d="M37 63 Q46 52 55 63 M77 63 Q86 52 95 63"
        />
      ) : (
        [46, 86].map((x) => (
          <ellipse
            key={x}
            cx={x}
            cy="60"
            rx={mix(6, 7.5, squint)}
            ry={mix(8, 2.2, squint)}
            fill="#2B2118"
          />
        ))
      )}
      <path className="u380-line u380-mouth" d={mouth} />
      <defs>
        <clipPath id={clipId}>
          <path d={mouth} />
        </clipPath>
      </defs>
      <ellipse
        cx="66"
        cy={mouthY + mouthDepth * 0.44}
        rx={mouthWidth * 0.46}
        ry="7"
        fill="#FF8A8A"
        clipPath={`url(#${clipId})`}
        opacity={clamp((opening - 0.3) * 2.5)}
      />
    </svg>
  );
}

export default function HomeEnergySlider({ reflection, onSave }) {
  const energy = reflection?.energy;
  const savedPosition = SAVED_POSITIONS[energy - 1] ?? 55;
  const [value, setValue] = useState(savedPosition);
  const [shown, setShown] = useState(savedPosition);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState("");
  const shownRef = useRef(savedPosition);
  const faceRef = useRef(null);
  const timeout = useRef(null);
  const rangeId = useId();

  useEffect(() => {
    if (energy == null) return;
    setValue((current) =>
      levelIndex(current) + 1 === energy ? current : savedPosition,
    );
  }, [energy, savedPosition]);

  useEffect(() => {
    if (reducedMotion()) {
      shownRef.current = value;
      setShown(value);
      return;
    }
    let frame;
    function tick() {
      const next = mix(shownRef.current, value, 0.25);
      shownRef.current = Math.abs(value - next) < 0.2 ? value : next;
      setShown(shownRef.current);
      if (shownRef.current !== value) frame = requestAnimationFrame(tick);
    }
    if (shownRef.current !== value) frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);

  useEffect(() => () => clearTimeout(timeout.current), []);

  async function save(event) {
    event.preventDefault();
    clearTimeout(timeout.current);
    setStatus("");
    setSaving(true);
    try {
      const saved = await onSave({
        energy: levelIndex(value) + 1,
        highlight: reflection?.highlight ?? "",
      });
      if (!saved) throw new Error();
      setStatus(SAVED_MESSAGE);
      timeout.current = setTimeout(() => setStatus(""), 1900);
      if (!reducedMotion()) {
        faceRef.current?.animate?.(
          [
            { transform: "none" },
            { transform: "translateY(8%) rotate(-3deg)", offset: 0.3 },
            { transform: "translateY(-4%)", offset: 0.6 },
            { transform: "translateY(6%)", offset: 0.8 },
            { transform: "none" },
          ],
          { duration: 900, easing: "ease-in-out" },
        );
      }
    } catch {
      setStatus("Chưa lưu được");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      className="u380"
      style={{ "--u380-tint": tint(shown / 100) }}
      onSubmit={save}
    >
      <EnergyFace position={shown / 100} faceRef={faceRef} />
      <div className="u380-control">
        <div className="u380-caption">
          <label htmlFor={rangeId}>Năng lượng</label>
          <div
            className="u380-level"
            aria-hidden="true"
            data-hidden={Boolean(status)}
          >
            <div
              style={{
                transform: `translateY(${(-100 * levelIndex(shown)) / LEVELS.length}%)`,
              }}
            >
              {LEVELS.map((level) => (
                <span key={level}>{level}</span>
              ))}
            </div>
          </div>
          <span
            role="status"
            className="u380-status"
            data-sent={status === SAVED_MESSAGE}
          >
            {status}
          </span>
        </div>
        <input
          id={rangeId}
          className="u380-range"
          type="range"
          min="0"
          max="100"
          value={value}
          aria-valuetext={LEVELS[levelIndex(value)]}
          onChange={(event) => {
            clearTimeout(timeout.current);
            timeout.current = null;
            setStatus("");
            setValue(Number(event.target.value));
          }}
        />
      </div>
      <button className="u380-send" type="submit" disabled={saving}>
        Lưu
      </button>
    </form>
  );
}
