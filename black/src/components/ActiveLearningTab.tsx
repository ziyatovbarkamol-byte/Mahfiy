import { CheckCircle2, HelpCircle, ShieldAlert } from "lucide-react";
import type { ActiveLearningItem } from "../types";

interface ActiveLearningTabProps {
  items: ActiveLearningItem[];
  onResolve: (id: string, resolution: "benign_test" | "malicious" | "unclear") => void;
}

export function ActiveLearningTab({ items, onResolve }: ActiveLearningTabProps) {
  const pendingCount = items.filter((i) => !i.resolution).length;
  const resolvedCount = items.length - pendingCount;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-sky-200/12 pb-5">
        <div>
          <p className="text-xs font-medium text-sky-300">Inson tajribasini modelga uzatish</p>
          <h1 className="text-2xl font-semibold text-sky-50 mt-1">Active Learning navbati</h1>
          <p className="text-sm text-slate-400 mt-1">
            Model eng noaniq deb topgan sessiyalarni administratorga yuboradi. Tasdiqlangan javoblar keyingi dataset versiyasiga qo‘shiladi.
          </p>
        </div>

        <div className="text-xs font-mono tabular-nums text-slate-300 shrink-0">
          Kutilmoqda: <span className="text-amber-300 font-semibold">{pendingCount}</span>
          <span className="mx-2 text-slate-600">·</span>
          Belgilangan: <span className="text-emerald-300 font-semibold">{resolvedCount}</span>
        </div>
      </div>

      <div className="space-y-4">
        {items.map((item) => (
          <div
            key={item.id}
            className="frost-panel rounded-2xl p-6 space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div>
                <p className="text-xs font-mono text-slate-400">
                  {item.id} · {item.sessionId} · {item.timestamp} · {item.predictedLabel}
                </p>
                <h2 className="text-base font-semibold text-slate-100 mt-1.5">{item.question}</h2>
                <p className="text-xs text-slate-400 mt-1.5 max-w-3xl leading-relaxed">{item.summary}</p>
              </div>
              <div className="text-left sm:text-right font-mono tabular-nums shrink-0">
                <div className="text-xs text-slate-500">Noaniqlik</div>
                <div className="text-xl font-semibold text-amber-300">{item.uncertainty}%</div>
              </div>
            </div>

            <div className="text-xs font-mono text-slate-400 bg-slate-900/70 border border-sky-200/12 rounded-lg px-4 py-2.5">
              Ketma-ketlik: {item.sequence.join("  →  ")}
            </div>

            {!item.resolution ? (
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  onClick={() => onResolve(item.id, "benign_test")}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700/80 hover:bg-emerald-600 text-xs font-medium text-white transition-colors cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Avtomatlashtirilgan xavfsiz test
                </button>
                <button
                  onClick={() => onResolve(item.id, "malicious")}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-red-700/80 hover:bg-red-600 text-xs font-medium text-white transition-colors cursor-pointer"
                >
                  <ShieldAlert className="w-3.5 h-3.5" />
                  Xavfli xatti-harakat
                </button>
                <button
                  onClick={() => onResolve(item.id, "unclear")}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-sky-200/18 bg-slate-900 hover:bg-sky-200/10 text-xs font-medium text-slate-300 transition-colors cursor-pointer"
                >
                  <HelpCircle className="w-3.5 h-3.5" />
                  Qo‘shimcha kuzatish
                </button>
              </div>
            ) : (
              <div className="pt-2 border-t border-sky-200/12 flex items-center justify-between text-xs">
                <span className="text-slate-300">
                  Administrator qarori:{" "}
                  <strong
                    className={
                      item.resolution === "malicious"
                        ? "text-rose-300"
                        : item.resolution === "benign_test"
                          ? "text-emerald-300"
                          : "text-amber-300"
                    }
                  >
                    {item.resolution === "malicious"
                      ? "Xavfli xatti-harakat (karantin → dataset)"
                      : item.resolution === "benign_test"
                        ? "Xavfsiz test (false positive kamaytirish)"
                        : "Qo‘shimcha kuzatishga qoldirildi"}
                  </strong>
                </span>
                <span className="font-mono text-slate-500">{item.resolvedAt}</span>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
