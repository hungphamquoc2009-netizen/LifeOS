// Lucian UX/UI Prompt #100 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#100
import { Fragment, useState } from "react";
import { CheckCircle2, Pause, Play, RotateCcw, Square } from "lucide-react";
import "./FlipFocusTimer.css";

function FlipDigit({ value }) {
  const [digit, setDigit] = useState({ value, previous: value, version: 0 });
  if (digit.value !== value) {
    setDigit({ value, previous: digit.value, version: digit.version + 1 });
  }

  return (
    <span className="u100-digit">
      <span className="u100-top">
        <b>{value}</b>
      </span>
      <span className="u100-bottom">
        <b>{value}</b>
      </span>
      {digit.version > 0 && (
        <Fragment key={digit.version}>
          <span className="u100-bottom u100-old-bottom">
            <b>{digit.previous}</b>
          </span>
          <span className="u100-top u100-fold">
            <b>{digit.previous}</b>
          </span>
          <span className="u100-bottom u100-unfold">
            <b>{value}</b>
          </span>
        </Fragment>
      )}
    </span>
  );
}

export default function FlipFocusTimer({
  seconds,
  progress,
  status,
  isStopwatch,
  completion,
  sessionCount,
  context,
  configuration,
  onToggle,
  onReset,
  onComplete,
}) {
  const [initialCompletion] = useState(completion);
  const running = status === "running";
  const idle = status === "idle";
  const finished = completion !== null;
  const justFinished = finished && completion !== initialCompletion;
  const warning = running && !isStopwatch && seconds > 0 && seconds <= 10;
  const minutes = String(Math.floor(seconds / 60)).padStart(2, "0");
  const remainder = String(seconds % 60).padStart(2, "0");
  const digits = minutes + remainder;
  const markedSessions = sessionCount ? ((sessionCount - 1) % 4) + 1 : 0;
  const actionLabel = running
    ? "Tạm dừng"
    : status === "paused"
      ? "Tiếp tục"
      : finished
        ? "Bắt đầu lại"
        : "Bắt đầu";
  const statusLabel = finished
    ? "Đã hoàn thành"
    : warning
      ? `Còn ${seconds} giây`
      : running
        ? "Đang tập trung"
        : status === "paused"
          ? "Đã tạm dừng"
          : "Sẵn sàng";
  const ToggleIcon = running ? Pause : Play;

  return (
    <section
      className="u100"
      aria-label="Đồng hồ tập trung"
      data-running={running}
      data-warning={warning}
      data-finished={finished}
    >
      <header className="u100-header">
        <h2>{isStopwatch ? "Đồng hồ bấm giờ" : "Đồng hồ tập trung"}</h2>
        <span role="status" className="u100-status">
          {statusLabel}
        </span>
      </header>
      <div
        className="u100-clock"
        data-shake={justFinished}
        role="timer"
        aria-live="off"
        aria-label={`${isStopwatch ? "Đã chạy" : "Thời gian còn lại"} ${Number(minutes)} phút ${Number(remainder)} giây`}
        style={{ "--u100-digit-count": digits.length }}
      >
        <span className="sr-only">
          {minutes}:{remainder}
        </span>
        <div className="u100-faces" aria-hidden="true">
          {[...digits].map((value, index) => {
            // Align place values from the right when minutes reach three digits.
            const place = digits.length - index;
            return (
              <Fragment key={place}>
                {place === 2 && (
                  <span className="u100-colon">
                    <i />
                    <i />
                  </span>
                )}
                <FlipDigit value={value} />
              </Fragment>
            );
          })}
        </div>
      </div>
      {!isStopwatch && (
        <div className="u100-progress" aria-hidden="true">
          <span style={{ "--u100-progress": progress }} />
        </div>
      )}
      {context}
      {configuration}
      <div className="u100-sessions">
        <span aria-hidden="true">
          {Array.from({ length: 4 }, (_, index) => (
            <i
              key={index}
              data-on={index < markedSessions}
              data-pop={justFinished && index === markedSessions - 1}
            />
          ))}
        </span>
        <b>{sessionCount} phiên tập trung hôm nay</b>
      </div>
      <div className="u100-controls">
        <button className="u100-go" type="button" onClick={onToggle}>
          <ToggleIcon aria-hidden="true" />
          {actionLabel}
        </button>
        {(!idle || finished) && (
          <button
            className="u100-reset"
            type="button"
            onClick={onReset}
            aria-label={finished ? "Đặt lại đồng hồ" : undefined}
          >
            {finished ? (
              <RotateCcw aria-hidden="true" />
            ) : (
              <>
                <Square aria-hidden="true" /> Hủy
              </>
            )}
          </button>
        )}
      </div>
      {!idle && (
        <button className="u100-complete" type="button" onClick={onComplete}>
          <CheckCircle2 aria-hidden="true" />
          {isStopwatch ? "Lưu phiên" : "Hoàn thành sớm"}
        </button>
      )}
    </section>
  );
}
