import Modal from "./Modal.jsx";
import { useEffect } from "react";
import confetti from "canvas-confetti";
import { ArrowUp, Sparkles, X } from "lucide-react";

export default function LevelUpModal({ isOpen, levelUpInfo, onClose }) {
  useEffect(() => {
    if (!isOpen || !levelUpInfo) return undefined;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    confetti({
      disableForReducedMotion: true,
      particleCount: 120,
      spread: 80,
      origin: { y: 0.55 },
      colors: ["#3B82F6", "#A855F7", "#EAB308"],
    });
    return undefined;
  }, [isOpen, levelUpInfo]);

  if (!isOpen || !levelUpInfo) return null;

  return (
    <Modal label="Lên cấp" onClose={onClose} centered>
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-sm overflow-hidden rounded-3xl border border-yellow-500/30 bg-[#18181B] p-7 text-center shadow-2xl shadow-yellow-500/10"
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full bg-[#27272A] text-[#A1A1AA] hover:text-[#FAFAFA]"
          aria-label="Đóng"
        >
          <X size={18} />
        </button>

        <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-yellow-500/15 text-yellow-400">
          <div className="relative">
            <Sparkles size={34} />
            <ArrowUp size={18} className="absolute -right-3 -top-3" />
          </div>
        </div>

        <p className="mt-6 text-xs font-bold uppercase tracking-[0.25em] text-yellow-400">
          Level up!
        </p>
        <h2 className="mt-2 text-4xl font-black text-[#FAFAFA]">
          Cấp {levelUpInfo.newLevel}
        </h2>
        <p className="mt-3 text-sm text-[#A1A1AA]">
          Bạn đã vượt qua cấp {levelUpInfo.prevLevel}. Mỗi ngày một phiên bản
          mạnh hơn.
        </p>

        <button
          type="button"
          onClick={onClose}
          className="mt-7 w-full rounded-2xl bg-[#EAB308] py-3 font-bold text-zinc-950 transition-transform active:scale-[0.98]"
        >
          Tiếp tục hành trình
        </button>
      </div>
    </Modal>
  );
}
