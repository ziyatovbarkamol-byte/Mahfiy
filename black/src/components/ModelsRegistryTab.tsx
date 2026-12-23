import { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Check, Loader2, Play, RotateCcw } from "lucide-react";
import type { ActiveLearningItem, ModelVersion, QuarantineItem } from "../types";
import { ARCHITECTURAL_MODEL_STACK, SELF_EVOLVING_STEPS } from "../data/initialData";

interface ModelsRegistryTabProps {
  models: ModelVersion[];
  quarantine: QuarantineItem[];
  activeLearning: ActiveLearningItem[];
  onRollbackModel: (version: string) => void;
  onPromoteShadow: (version: string) => void;
  onQuarantineDecision: (id: string, status: "verified" | "rejected") => void;
  onTrainNewModel: (newModel: ModelVersion) => void;
}

const STATUS_LABELS: Record<ModelVersion["status"], { text: string; className: string }> = {
  active: { text: "Faol", className: "text-emerald-300" },
  shadow: { text: "Shadow mode", className: "text-sky-300" },
  candidate: { text: "Nomzod", className: "text-amber-300" },
  rolled_back: { text: "Qaytarilgan", className: "text-rose-300" },
  archived: { text: "Arxiv", className: "text-slate-400" },
};

const TRAINING_STAGES = [
  "Shaxsiy ma’lumotlarni maskalash",
  "Karantin va dublikatlarni filtrlash",
  "Fizik signallarni qayta hisoblash",
  "Active Learning yorliqlarini qo‘shish",
  "Isolation Forest + XGBoost + GNN o‘qitish",
  "Benchmark va regression testi",
  "Shadow mode’ga joylashtirish",
];

export function ModelsRegistryTab({
  models,
  quarantine,
  activeLearning,
  onRollbackModel,
  onPromoteShadow,
  onQuarantineDecision,
  onTrainNewModel,
}: ModelsRegistryTabProps) {
  const [trainingStage, setTrainingStage] = useState<number>(-1);
  const [compareA, setCompareA] = useState<string>(models[1]?.version || models[0]?.version || "");
  const [compareB, setCompareB] = useState<string>(models[0]?.version || "");
  const [lastTrainNote, setLastTrainNote] = useState<string | null>(null);

  const verifiedCount = quarantine.filter((q) => q.status === "verified").length;
  const labeledAL = activeLearning.filter((a) => Boolean(a.resolution)).length;

  const modelA = models.find((m) => m.version === compareA) || models[0];
  const modelB = models.find((m) => m.version === compareB) || models[0];

  const chartData = useMemo(
    () =>
      models
        .slice()
        .reverse()
        .map((m) => ({
          version: m.version,
          F1: m.f1,
          Precision: m.precision,
          Recall: m.recall,
        })),
    [models]
  );

  function startTraining() {
    if (trainingStage >= 0) return;
    setLastTrainNote(null);
    setTrainingStage(0);

    let step = 0;
    const timer = window.setInterval(() => {
      step += 1;
      if (step >= TRAINING_STAGES.length) {
        window.clearInterval(timer);
        setTrainingStage(-1);

        const active = models.find((m) => m.status === "active") || models[0];
        const nextNum = 4 + Math.max(0, models.length - 4);
        const newVersion = `v2.${nextNum}-shadow`;
        const gain = Math.min(2.4, 0.4 + labeledAL * 0.35 + verifiedCount * 0.25);
        const fpDrop = Math.min(1.1, 0.2 + labeledAL * 0.15);

        const nextModel: ModelVersion = {
          version: newVersion,
          datasetVersion: `ds-${new Date().toISOString().slice(0, 10)}.${models.length + 1}`,
          features: "Klassik + Fizik signallar + GNN + Active Learning",
          precision: Number(Math.min(98.5, active.precision + gain).toFixed(1)),
          recall: Number(Math.min(97.8, active.recall + gain * 0.9).toFixed(1)),
          f1: Number(Math.min(98.1, active.f1 + gain * 0.95).toFixed(1)),
          falsePositive: Number(Math.max(0.6, active.falsePositive - fpDrop).toFixed(1)),
          falseNegative: Number(Math.max(1.2, active.falseNegative - fpDrop * 0.8).toFixed(1)),
          latencyMs: Math.max(24, active.latencyMs + 2),
          releasedAt: new Date().toISOString().slice(0, 10),
          approver: "Kutilmoqda (Inson tekshiruvi)",
          status: "shadow",
          rollbackAvailable: true,
          notes: `${verifiedCount} ta tasdiqlangan karantin va ${labeledAL} ta Active Learning yorlig‘i asosida o‘qitildi.`,
        };

        onTrainNewModel(nextModel);
        setCompareA(active.version);
        setCompareB(newVersion);
        setLastTrainNote(
          `${newVersion} muvaffaqiyatli o‘qitildi va shadow mode’ga qo‘yildi (F1: ${nextModel.f1}%, FP: ${nextModel.falsePositive}%).`
        );
      } else {
        setTrainingStage(step);
      }
    }, 650);
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-sky-200/12 pb-5">
        <div>
          <p className="text-xs font-medium text-sky-300">Self-evolving o‘qitish, versiyalash va poisoning himoyasi</p>
          <h1 className="text-2xl font-semibold text-sky-50 mt-1">Modellar va Taqqoslash</h1>
          <p className="text-sm text-slate-400 mt-1">
            Karantindan tasdiqlangan va Active Learning’da belgilangan ma’lumotlar bilan yangi nomzod modelni hoziroq o‘qitib ko‘ring.
          </p>
        </div>

        <button
          onClick={startTraining}
          disabled={trainingStage >= 0}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl frost-button-primary disabled:opacity-50 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {trainingStage >= 0 ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              O‘qitilmoqda ({trainingStage + 1}/{TRAINING_STAGES.length})
            </>
          ) : (
            <>
              <Play className="w-3.5 h-3.5" />
              Yangi modelni o‘qitish
            </>
          )}
        </button>
      </div>

      {/* Live Training Pipeline Progress */}
      {(trainingStage >= 0 || lastTrainNote) && (
        <div className="bg-[#0C192C]/80 border border-sky-900/70 rounded-xl p-5 space-y-3">
          {trainingStage >= 0 ? (
            <>
              <div className="flex items-center justify-between text-xs">
                <span className="text-sky-300 font-medium">
                  Bosqich {trainingStage + 1}/{TRAINING_STAGES.length}: {TRAINING_STAGES[trainingStage]}
                </span>
                <span className="font-mono text-slate-400">
                  {Math.round(((trainingStage + 1) / TRAINING_STAGES.length) * 100)}%
                </span>
              </div>
              <div className="h-2 w-full bg-slate-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-sky-500 transition-all duration-500"
                  style={{ width: `${((trainingStage + 1) / TRAINING_STAGES.length) * 100}%` }}
                />
              </div>
              <p className="text-xs text-slate-400 font-mono">
                Manba: {verifiedCount} tasdiqlangan karantin · {labeledAL} Active Learning yorlig‘i
              </p>
            </>
          ) : (
            <div className="text-xs text-emerald-300 font-medium">{lastTrainNote}</div>
          )}
        </div>
      )}

      {/* Side-by-Side Model Diff Comparator */}
      <div className="frost-panel rounded-2xl p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-100">Ikki modelni yonma-yon taqqoslash</h2>
            <p className="text-xs text-slate-400 mt-0.5">Farq (delta) ustuni yangi model yaxshilangan yoki yomonlashganini ko‘rsatadi</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={modelA.version}
              onChange={(e) => setCompareA(e.target.value)}
              className="px-3 py-1.5 rounded-lg bg-slate-900 border border-sky-200/18 font-mono text-slate-100"
            >
              {models.map((m) => (
                <option key={m.version} value={m.version}>A: {m.version}</option>
              ))}
            </select>
            <span className="text-slate-500">vs</span>
            <select
              value={modelB.version}
              onChange={(e) => setCompareB(e.target.value)}
              className="px-3 py-1.5 rounded-lg bg-slate-900 border border-sky-200/18 font-mono text-slate-100"
            >
              {models.map((m) => (
                <option key={m.version} value={m.version}>B: {m.version}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-6 gap-3 text-xs">
          {[
            { label: "Precision", a: modelA.precision, b: modelB.precision, unit: "%", higherBetter: true },
            { label: "Recall", a: modelA.recall, b: modelB.recall, unit: "%", higherBetter: true },
            { label: "F1", a: modelA.f1, b: modelB.f1, unit: "%", higherBetter: true },
            { label: "False Positive", a: modelA.falsePositive, b: modelB.falsePositive, unit: "%", higherBetter: false },
            { label: "False Negative", a: modelA.falseNegative, b: modelB.falseNegative, unit: "%", higherBetter: false },
            { label: "Kechikish", a: modelA.latencyMs, b: modelB.latencyMs, unit: " ms", higherBetter: false },
          ].map((row) => {
            const diff = Number((row.b - row.a).toFixed(1));
            const improved = row.higherBetter ? diff > 0 : diff < 0;
            const worsened = row.higherBetter ? diff < 0 : diff > 0;
            return (
              <div key={row.label} className="p-3.5 rounded-lg bg-slate-900/70 border border-sky-200/12 space-y-1">
                <p className="text-slate-500">{row.label}</p>
                <p className="font-mono tabular-nums text-slate-400">
                  {row.a}{row.unit} → <span className="text-slate-100 font-semibold">{row.b}{row.unit}</span>
                </p>
                <p
                  className={`font-mono tabular-nums text-[11px] font-medium ${
                    improved ? "text-emerald-300" : worsened ? "text-rose-300" : "text-slate-500"
                  }`}
                >
                  {diff > 0 ? `+${diff}` : diff}{row.unit}
                </p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Model Versions Registry Table */}
      <div className="frost-panel rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-sky-200/12">
          <h2 className="text-base font-semibold text-slate-100">Model versiyalari va Rollback boshqaruvi</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-sky-200/12 text-slate-400">
                <th className="py-3 px-6 font-medium">Versiya / Dataset</th>
                <th className="py-3 px-3 font-medium">Xususiyatlar</th>
                <th className="py-3 px-3 font-medium text-right">Precision</th>
                <th className="py-3 px-3 font-medium text-right">Recall</th>
                <th className="py-3 px-3 font-medium text-right">F1</th>
                <th className="py-3 px-3 font-medium text-right">FP / FN</th>
                <th className="py-3 px-3 font-medium">Holat</th>
                <th className="py-3 px-6 font-medium text-right">Amal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-sky-200/10">
              {models.map((m) => {
                const st = STATUS_LABELS[m.status];
                return (
                  <tr key={m.version} className="hover:bg-sky-200/6 transition-colors">
                    <td className="py-3.5 px-6 whitespace-nowrap">
                      <div className="font-mono font-semibold text-slate-100">{m.version}</div>
                      <div className="font-mono text-slate-500">{m.datasetVersion}</div>
                    </td>
                    <td className="py-3.5 px-3 text-slate-300 max-w-[260px]">
                      <div>{m.features}</div>
                      <div className="text-slate-500 mt-0.5">{m.notes}</div>
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono tabular-nums text-slate-200">{m.precision}%</td>
                    <td className="py-3.5 px-3 text-right font-mono tabular-nums text-slate-200">{m.recall}%</td>
                    <td className="py-3.5 px-3 text-right font-mono tabular-nums font-semibold text-emerald-300">{m.f1}%</td>
                    <td className="py-3.5 px-3 text-right font-mono tabular-nums text-slate-300 whitespace-nowrap">
                      {m.falsePositive}% / {m.falseNegative}%
                    </td>
                    <td className={`py-3.5 px-3 font-medium whitespace-nowrap ${st.className}`}>{st.text}</td>
                    <td className="py-3.5 px-6 text-right whitespace-nowrap">
                      {m.status === "shadow" && (
                        <button
                          onClick={() => onPromoteShadow(m.version)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md frost-button-primary text-xs font-semibold cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Faol qilish
                        </button>
                      )}
                      {m.status !== "active" && m.status !== "shadow" && (
                        <button
                          onClick={() => onRollbackModel(m.version)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md border border-sky-200/18 bg-slate-900 hover:bg-sky-200/10 text-slate-200 text-xs font-medium cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Rollback
                        </button>
                      )}
                      {m.status === "active" && <span className="text-slate-500">Ishlab turibdi</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Chart + Quarantine */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="frost-panel rounded-2xl p-6">
          <h2 className="text-base font-semibold text-slate-100">Versiyalar bo‘yicha dinamika</h2>
          <p className="text-xs text-slate-400 mt-0.5 mb-5">Precision, Recall va F1 taqqoslanishi</p>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 4, right: 8, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="version" stroke="#64748b" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis domain={[70, 100]} stroke="#64748b" fontSize={11} tickLine={false} axisLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0f172a",
                    borderColor: "#334155",
                    borderRadius: "8px",
                    fontSize: "12px",
                  }}
                />
                <Bar dataKey="Precision" fill="#38bdf8" radius={[3, 3, 0, 0]} />
                <Bar dataKey="Recall" fill="#f59e0b" radius={[3, 3, 0, 0]} />
                <Bar dataKey="F1" fill="#10b981" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="frost-panel rounded-2xl p-6 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-100">Karantin va Poisoning himoyasi</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Tasdiqlangan yozuvlar keyingi o‘qitish sikliga qo‘shiladi ({verifiedCount} ta tayyor)
            </p>
          </div>
          <div className="divide-y divide-sky-200/10/80 text-xs max-h-60 overflow-y-auto">
            {quarantine.map((item) => (
              <div key={item.id} className="py-3 flex items-center justify-between gap-3">
                <div>
                  <div className="font-mono text-slate-100 font-medium">
                    {item.id} · {item.sessionId}
                  </div>
                  <div className="text-slate-400 mt-0.5">
                    {item.category} · Dublikat {item.duplicateRate}% · Drift {item.driftScore}%
                  </div>
                </div>
                {item.status === "quarantined" ? (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      onClick={() => onQuarantineDecision(item.id, "verified")}
                      className="px-2.5 py-1 rounded bg-emerald-700/80 hover:bg-emerald-600 text-white cursor-pointer"
                    >
                      Ruxsat
                    </button>
                    <button
                      onClick={() => onQuarantineDecision(item.id, "rejected")}
                      className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                    >
                      Rad etish
                    </button>
                  </div>
                ) : (
                  <span className={item.status === "verified" ? "text-emerald-300" : "text-rose-300"}>
                    {item.status === "verified" ? "Tasdiqlangan" : "Rad etilgan"}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 15-Step Self-Evolving Cycle */}
      <div className="frost-panel rounded-2xl p-6 space-y-4">
        <h2 className="text-base font-semibold text-slate-100">Self-evolving o‘qitish sikli (15 bosqich)</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
          {SELF_EVOLVING_STEPS.map((s) => (
            <div
              key={s.step}
              className={`p-3 rounded-lg border ${
                s.active
                  ? "border-sky-500/60 bg-sky-950/30"
                  : s.done
                    ? "border-sky-200/12 bg-slate-900/50"
                    : "border-sky-200/12/60 bg-slate-950/40 opacity-70"
              }`}
            >
              <div className="flex items-center justify-between font-mono text-[11px]">
                <span className="text-slate-500">{String(s.step).padStart(2, "0")}.</span>
                <span className={s.active ? "text-sky-300" : s.done ? "text-emerald-300" : "text-slate-500"}>
                  {s.active ? "Jarayonda" : s.done ? "Tayyor" : "Navbatda"}
                </span>
              </div>
              <p className="text-slate-100 font-medium mt-1">{s.title}</p>
              <p className="text-slate-400 mt-1 leading-snug">{s.desc}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Architectural Model Stack */}
      <div className="frost-panel rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-sky-200/12">
          <h2 className="text-base font-semibold text-slate-100">Arxitektura model xaritasi (Maqsadli konfiguratsiya)</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-sky-200/12 text-slate-400">
                <th className="py-3 px-6 font-medium">Vazifa</th>
                <th className="py-3 px-4 font-medium">Belgilangan model / komponent</th>
                <th className="py-3 px-6 font-medium">Qo‘llanish sohasi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-sky-200/10">
              {ARCHITECTURAL_MODEL_STACK.map((row) => (
                <tr key={row.role}>
                  <td className="py-3 px-6 text-slate-200 font-medium">{row.role}</td>
                  <td className="py-3 px-4 font-mono text-sky-300 whitespace-nowrap">{row.model}</td>
                  <td className="py-3 px-6 text-slate-400">{row.scope}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
