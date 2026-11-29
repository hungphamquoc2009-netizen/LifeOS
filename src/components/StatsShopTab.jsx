import DayDetails from "./DayDetails.jsx";
import { useState } from "react";
import { Coins, Gift, Shield, Trash2 } from "lucide-react";
import { STREAK_FREEZE_PRICE } from "../utils/gameMath.js";
import ActivityStats from "./ActivityStats.jsx";

const panel = "rounded-2xl border border-zinc-800 bg-zinc-900 p-4";
const field = "w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2";
export default function StatsShopTab({
  tab,
  onTabChange,
  todayKey,
  dailyLogs,
  tags,
  habits,
  tasks,
  coins,
  streakFreezes,
  rewards,
  redemptions,
  onBuyStreakFreeze,
  onRedeemReward,
  onAddReward,
  onDeleteReward,
  visible,
}) {
  const [showAdd, setShowAdd] = useState(false);
  const [title, setTitle] = useState("");
  const [cost, setCost] = useState("30");
  const [selectedDay, setSelectedDay] = useState(null);
  const [limit, setLimit] = useState(8);
  const submitReward = async (event) => {
    event.preventDefault();
    if (
      !title.trim() ||
      !Number.isSafeInteger(Number(cost)) ||
      Number(cost) < 1
    )
      return;
    if (await onAddReward({ title: title.trim(), cost: Number(cost) })) {
      setTitle("");
      setCost("30");
      setShowAdd(false);
    }
  };
  const confirmBuy = (title, price, buy) => {
    if (window.confirm(`Đổi ${price} Xu lấy “${title}”?`)) buy();
  };
  return (
    <section className="space-y-5 px-4 pt-4 text-zinc-100">
      <h1 className="text-2xl font-bold">Thống kê & Cửa hàng</h1>
      <div className="grid grid-cols-2 rounded-2xl border border-zinc-800 bg-zinc-900 p-1">
        {[
          ["stats", "Thống kê"],
          ["shop", "Cửa hàng"],
        ].map(([id, label]) => (
          <button
            key={id}
            aria-pressed={id === tab}
            onClick={() => onTabChange(id)}
            className="rounded-xl py-3 text-sm font-bold"
          >
            {label}
          </button>
        ))}
      </div>
      {tab === "stats" && visible && (
        <ActivityStats
          {...{ todayKey, dailyLogs, tags }}
          selected={selectedDay}
          onSelectDay={setSelectedDay}
        />
      )}
      <div hidden={tab !== "shop"}>
        <div className="space-y-4">
          <div className={panel}>
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-zinc-400">Số dư</p>
                <p className="text-2xl font-bold text-yellow-400">{coins} Xu</p>
              </div>
              <Coins className="text-yellow-400" />
            </div>
          </div>
          <button
            onClick={() => setShowAdd(!showAdd)}
            aria-expanded={showAdd}
            className="flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-zinc-600 py-3"
          >
            <Gift size={18} />
            Thêm phần thưởng
          </button>
          {showAdd && (
            <form onSubmit={submitReward} className={panel + " space-y-3"}>
              <label className="block">
                Tên phần thưởng
                <input
                  className={field}
                  value={title}
                  required
                  onChange={(e) => setTitle(e.target.value)}
                />
              </label>
              <label className="block">
                Giá Xu
                <input
                  className={field}
                  type="number"
                  min="1"
                  step="1"
                  required
                  value={cost}
                  onChange={(e) => setCost(e.target.value)}
                />
              </label>
              <button className="w-full rounded-xl bg-blue-600 py-2 font-semibold">
                Lưu phần thưởng
              </button>
            </form>
          )}
          <div className={panel + " flex items-center justify-between gap-3"}>
            <div>
              <h2 className="flex items-center gap-2 font-bold">
                <Shield size={18} />
                Khiên Streak Freeze
              </h2>
              <p className="mt-1 text-sm text-zinc-400">
                Đang có {streakFreezes} Khiên
              </p>
            </div>
            <button
              disabled={coins < STREAK_FREEZE_PRICE}
              onClick={() =>
                confirmBuy("Khiên", STREAK_FREEZE_PRICE, onBuyStreakFreeze)
              }
              className="p-2 font-bold text-yellow-300 disabled:text-zinc-400"
            >
              {STREAK_FREEZE_PRICE} Xu
            </button>
          </div>
          {rewards.map((r) => (
            <div
              key={r.id}
              className={panel + " flex items-center justify-between gap-2"}
            >
              <strong className="min-w-0 break-words">{r.title}</strong>
              <div className="flex shrink-0 items-center">
                <button
                  disabled={coins < r.cost}
                  onClick={() =>
                    confirmBuy(r.title, r.cost, () => onRedeemReward(r.id))
                  }
                  className="p-2 font-bold text-yellow-300 disabled:text-zinc-400"
                >
                  {r.cost} Xu
                </button>
                <button
                  aria-label={"Xóa " + r.title}
                  className="grid h-11 w-11 place-items-center"
                  onClick={() => {
                    if (window.confirm("Xóa phần thưởng “" + r.title + "”?"))
                      onDeleteReward(r.id);
                  }}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </div>
          ))}
          <section className={panel}>
            <h2 className="font-bold">Lịch sử đổi thưởng</h2>
            {redemptions.length === 0 && (
              <p className="mt-2 text-sm text-zinc-400">Chưa có giao dịch.</p>
            )}
            <ul>
              {redemptions.slice(0, limit).map((r) => (
                <li key={r.id} className="border-b border-zinc-800">
                  <button
                    className="flex w-full items-center justify-between gap-2 py-3 text-left text-sm"
                    onClick={() => setSelectedDay(r.dateKey)}
                  >
                    <span>
                      {r.title}
                      <time
                        className="block text-xs text-zinc-400"
                        dateTime={r.redeemedAt}
                      >
                        {new Date(r.redeemedAt).toLocaleString("vi-VN")}
                      </time>
                    </span>
                    <span>−{r.cost} Xu ›</span>
                  </button>
                </li>
              ))}
            </ul>
            {limit < redemptions.length && (
              <button
                className="mt-2 p-2 text-blue-300"
                onClick={() => setLimit((n) => n + 8)}
              >
                Xem thêm giao dịch
              </button>
            )}
          </section>
        </div>
      </div>
      {visible && selectedDay && (
        <DayDetails
          day={selectedDay}
          log={dailyLogs[selectedDay]}
          {...{ habits, tasks, tags }}
          onClose={() => setSelectedDay(null)}
        />
      )}
    </section>
  );
}
