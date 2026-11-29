import Modal from "./Modal.jsx";
import { useState } from "react";
import { BookHeart, Sparkles, X } from "lucide-react";
import { DAILY_REVIEW_REWARD } from "../utils/gameMath.js";

function getMoodLabel(score) {
  if (score <= 3) return "Hơi đuối — cần nghỉ ngơi";
  if (score <= 6) return "Ổn định — giữ nhịp đều";
  if (score <= 8) return "Khá tốt — năng suất cao";
  return "Xuất sắc — bùng nổ!";
}

export default function ReviewModal({
  isOpen,
  existingReview,
  draft,
  onClose,
  onSave,
}) {
  const initial = draft || existingReview;
  const [mood, setMood] = useState(initial?.mood ?? 7);
  const [highlight, setHighlight] = useState(initial?.highlight || "");
  const [improvement, setImprovement] = useState(initial?.improvement || "");

  const keepDraft = () => onClose({ mood, highlight, improvement });
  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (await onSave({ mood, highlight, improvement })) onClose();
  };

  return (
    <Modal label="1-Minute Review" onClose={keepDraft}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-t-3xl border border-[#27272A] bg-[#18181B] p-5 pb-safe shadow-2xl sm:rounded-3xl"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-[#A855F7]/20 text-[#A855F7]">
              <BookHeart className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#FAFAFA]">
                1-Minute Review
              </h2>
              <p className="text-[11px] text-[#A1A1AA]">
                {existingReview
                  ? "Đã nhận thưởng hôm nay • Cập nhật nhật ký"
                  : `Thưởng tối đa 1 lần/ngày: +${DAILY_REVIEW_REWARD.xp} DIS XP, +${DAILY_REVIEW_REWARD.coins} Xu`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={keepDraft}
            aria-label="Đóng modal"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-[#27272A] text-[#A1A1AA] hover:text-[#FAFAFA]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {/* Mood Slider 1-10 */}
          <div className="rounded-2xl border border-[#27272A] bg-[#09090B] p-4">
            <div className="flex items-center justify-between">
              <label
                htmlFor="review-mood"
                className="text-xs font-semibold text-[#A1A1AA]"
              >
                Mức độ hài lòng hôm nay
              </label>
              <span className="text-lg font-extrabold text-[#A855F7]">
                {mood}/10
              </span>
            </div>

            <input
              id="review-mood"
              type="range"
              min="1"
              max="10"
              value={mood}
              onChange={(e) => setMood(Number(e.target.value))}
              className="mt-3 w-full cursor-pointer accent-[#A855F7]"
            />

            <div className="mt-1.5 flex items-center justify-between text-[11px] text-[#A1A1AA]">
              <span>1</span>
              <span className="font-medium text-purple-300">
                {getMoodLabel(mood)}
              </span>
              <span>10</span>
            </div>
          </div>

          {/* Short Text 1 */}
          <div>
            <label
              htmlFor="review-highlight"
              className="mb-1.5 block text-xs font-medium text-[#A1A1AA]"
            >
              1. Điều bạn tự hào / làm tốt hôm nay
            </label>
            <textarea
              id="review-highlight"
              rows={2}
              maxLength={200}
              value={highlight}
              onChange={(e) => setHighlight(e.target.value)}
              placeholder="VD: Hoàn thành trọn 50 phút học sâu không lướt điện thoại..."
              className="w-full resize-none rounded-2xl border border-[#27272A] bg-[#09090B] px-3.5 py-2.5 text-sm text-[#FAFAFA] placeholder-zinc-500 focus:border-[#A855F7] focus:outline-none"
            />
          </div>

          {/* Short Text 2 */}
          <div>
            <label
              htmlFor="review-improvement"
              className="mb-1.5 block text-xs font-medium text-[#A1A1AA]"
            >
              2. Một điều nhỏ để ngày mai tốt hơn
            </label>
            <textarea
              id="review-improvement"
              rows={2}
              maxLength={200}
              value={improvement}
              onChange={(e) => setImprovement(e.target.value)}
              placeholder="VD: Đặt điện thoại ra xa bàn học trước 21:00..."
              className="w-full resize-none rounded-2xl border border-[#27272A] bg-[#09090B] px-3.5 py-2.5 text-sm text-[#FAFAFA] placeholder-zinc-500 focus:border-[#A855F7] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#A855F7] py-3 text-sm font-bold text-white transition-transform hover:bg-purple-500 active:scale-[0.98]"
          >
            <Sparkles className="h-4 w-4" />
            <span>
              {existingReview ? "Cập nhật Review" : "Lưu Review & Nhận thưởng"}
            </span>
          </button>
        </form>
      </div>
    </Modal>
  );
}
