import { formatDisplayDate } from "../utils/dateUtils.js";
import Modal from "./Modal.jsx";
const labelTime = (value) =>
  new Date(value).toLocaleTimeString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
  });

function FinishedItems({ title, ids, receipts, items }) {
  return (
    <div>
      <h3 className="font-semibold">{title}</h3>
      {ids.length ? (
        <ul className="mt-1 list-disc pl-5">
          {ids.map((id) => (
            <li key={id}>
              {receipts?.[id]?.title ||
                items.find((i) => i.id === id)?.title ||
                "Mục đã xóa"}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-zinc-400">Chưa có.</p>
      )}
    </div>
  );
}

export default function DayDetails({ day, log, tags, habits, tasks, onClose }) {
  return (
    <Modal label={"Hoạt động ngày " + formatDisplayDate(day)} onClose={onClose}>
      <div className="w-full max-w-md space-y-4 rounded-t-3xl border border-zinc-700 bg-zinc-900 p-5 pb-safe text-sm sm:rounded-3xl">
        <header className="flex items-center justify-between">
          <h2 className="text-lg font-bold">{formatDisplayDate(day)}</h2>
          <button
            onClick={onClose}
            className="rounded-lg bg-zinc-800 px-3 py-2"
          >
            Đóng
          </button>
        </header>
        <p>
          {log?.focusMinutes || 0} phút Focus · {log?.xpEarned || 0} XP ·{" "}
          {log?.coinsEarned || 0} Xu
        </p>
        <div>
          <h3 className="font-semibold">Phiên Focus</h3>
          {log?.focusSessions.length ? (
            <ul>
              {log.focusSessions.map((s) => (
                <li key={s.id} className="py-1">
                  {labelTime(s.completedAt)} ·{" "}
                  {s.tagName ||
                    tags.find((t) => t.id === s.tagId)?.name ||
                    "Nhãn đã xóa"}{" "}
                  · {s.minutes} phút ·{" "}
                  {s.isComplete ? "Trọn phiên" : "Kết thúc sớm"}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-zinc-400">Chưa có phiên.</p>
          )}
        </div>
        <FinishedItems
          title="Thói quen đã xong"
          ids={log?.completedHabitIds || []}
          items={habits}
          receipts={log?.habitAwards}
        />
        <FinishedItems
          title="Nhiệm vụ đã xong"
          ids={log?.completedTaskIds || []}
          items={tasks}
          receipts={log?.taskAwards}
        />
        <div>
          <h3 className="font-semibold">Review</h3>
          {log?.review ? (
            <dl className="mt-1 space-y-1 break-words whitespace-pre-wrap">
              <dt>Mức hài lòng</dt>
              <dd>{log.review.mood}/10</dd>
              <dt>Điều làm tốt</dt>
              <dd>{log.review.highlight || "Chưa ghi"}</dd>
              <dt>Điều muốn cải thiện</dt>
              <dd>{log.review.improvement || "Chưa ghi"}</dd>
            </dl>
          ) : (
            <p className="text-zinc-400">Chưa có Review.</p>
          )}
        </div>
      </div>
    </Modal>
  );
}
