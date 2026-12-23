import { useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ArrowRight,
  FileText,
  Loader2,
  Pause,
  Play,
  ShieldAlert,
  Sliders,
  Zap,
} from "lucide-react";
import winterHeroImg from "../assets/images/winter_frost_hero_bg_1797842881280.jpg";
import type {
  DeploymentMode,
  ModelVersion,
  PhysicsPoint,
  PolicyThresholds,
  SecurityEvent,
  SimulationWave,
  TabId,
} from "../types";
import {
  deploymentModeLabel,
  riskLevelColorClass,
  riskLevelLabel,
} from "../engine/riskEngine";
import { classifyWithThresholds } from "../engine/simulator";

interface OverviewTabProps {
  events: SecurityEvent[];
  physicsSeries: PhysicsPoint[];
  models: ModelVersion[];
  mode: DeploymentMode;
  onModeChange: (mode: DeploymentMode) => void;
  onNavigate: (tab: TabId) => void;
  onSelectEvent: (event: SecurityEvent) => void;
  killSwitchActive: boolean;
  simRunning: boolean;
  onToggleSim: () => void;
  simSpeed: 1 | 3;
  onSetSimSpeed: (speed: 1 | 3) => void;
  simWave: SimulationWave;
  onSetSimWave: (wave: SimulationWave) => void;
  onInjectBurst: (wave: Exclude<SimulationWave, "mixed">) => void;
  thresholds: PolicyThresholds;
  onThresholdsChange: (next: PolicyThresholds) => void;
  authToken: string | null;
  onRequireAuth: () => void;
}

const WAVE_OPTIONS: Array<{ id: SimulationWave; label: string }> = [
  { id: "mixed", label: "Aralash trafik" },
  { id: "normal", label: "Normal foydalanuvchi" },
  { id: "bruteforce", label: "Brute-force" },
  { id: "sqli_recon", label: "SQLi va skaner" },
  { id: "poisoning", label: "Poisoning / Drift" },
];

export function OverviewTab({
  events,
  physicsSeries,
  models,
  mode,
  onModeChange,
  onNavigate,
  onSelectEvent,
  killSwitchActive,
  simRunning,
  onToggleSim,
  simSpeed,
  onSetSimSpeed,
  simWave,
  onSetSimWave,
  onInjectBurst,
  thresholds,
  onThresholdsChange,
  authToken,
  onRequireAuth,
}: OverviewTabProps) {
  const [report, setReport] = useState<string | null>(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);

  const uniqueSessions = new Set(events.map((e) => e.sessionId)).size;
  const activeModel = models.find((m) => m.status === "active") || models[0];

  // Live recalculated Policy Engine stats based on slider thresholds
  const liveStats = useMemo(() => {
    let past = 0;
    let orta = 0;
    let yuqori = 0;
    let judaYuqori = 0;
    let tp = 0;
    let fp = 0;
    let fn = 0;
    let tn = 0;
    let pendingApprovals = 0;

    for (const e of events) {
      const c = classifyWithThresholds(e.riskScore, thresholds);
      if (c.riskLevel === "past") past++;
      else if (c.riskLevel === "orta") orta++;
      else if (c.riskLevel === "yuqori") yuqori++;
      else judaYuqori++;

      if (c.requiresApproval && e.humanApproval !== "Tasdiqlangan" && e.humanApproval !== "Rad etilgan") {
        pendingApprovals++;
      }

      const actualMalicious =
        typeof e.isGroundTruthMalicious === "boolean"
          ? e.isGroundTruthMalicious
          : e.riskScore >= 55 || e.endpoint.includes("admin") || e.endpoint.includes(".env") || e.endpoint.includes("export") || e.endpoint.includes("OR 1=1");

      if (c.inHoneypot && actualMalicious) tp++;
      else if (c.inHoneypot && !actualMalicious) fp++;
      else if (!c.inHoneypot && actualMalicious) fn++;
      else tn++;
    }

    const precision = tp + fp > 0 ? Math.round((tp / (tp + fp)) * 100) : 100;
    const recall = tp + fn > 0 ? Math.round((tp / (tp + fn)) * 100) : 100;
    const f1 = precision + recall > 0 ? Math.round(((2 * precision * recall) / (precision + recall))) : 0;

    return {
      past,
      orta,
      yuqori,
      judaYuqori,
      honeypotCount: yuqori + judaYuqori,
      pendingApprovals,
      precision,
      recall,
      f1,
      fp,
      fn,
      tn,
      tp,
    };
  }, [events, thresholds]);

  // Average Physics Radar: Normal vs Suspicious/Attack
  const radarData = useMemo(() => {
    const normal = events.filter((e) => e.riskScore < thresholds.honeypotAt);
    const threat = events.filter((e) => e.riskScore >= thresholds.honeypotAt);

    const avg = (list: SecurityEvent[], key: keyof SecurityEvent["physics"]) =>
      list.length === 0
        ? 0
        : Math.round(list.reduce((acc, e) => acc + e.physics[key], 0) / list.length);

    return [
      { metric: "Entropiya", Normal: avg(normal, "entropy"), Hujum: avg(threat, "entropy") },
      { metric: "Energiya", Normal: avg(normal, "energy"), Hujum: avg(threat, "energy") },
      { metric: "Zichlik", Normal: avg(normal, "density"), Hujum: avg(threat, "density") },
      { metric: "Tezlik", Normal: avg(normal, "changeRate"), Hujum: avg(threat, "changeRate") },
      { metric: "Tebranish", Normal: avg(normal, "timeOscillation"), Hujum: avg(threat, "timeOscillation") },
    ];
  }, [events, thresholds.honeypotAt]);

  async function generateReport() {
    setReportLoading(true);
    setReportError(null);
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (authToken) headers.Authorization = `Bearer ${authToken}`;
      const res = await fetch("/api/report/executive", {
        method: "POST",
        headers,
        body: JSON.stringify({
          context: {
            mode: deploymentModeLabel(mode),
            killSwitchActive,
            simulationRunning: simRunning,
            activeModel: activeModel.version,
            thresholds,
            totalEvents: events.length,
            uniqueSessions,
            honeypotEvents: liveStats.honeypotCount,
            precision: liveStats.precision,
            recall: liveStats.recall,
            f1: liveStats.f1,
            falsePositives: liveStats.fp,
            falseNegatives: liveStats.fn,
            pendingApprovals: liveStats.pendingApprovals,
            recentHighRisk: events
              .filter((e) => e.riskScore >= thresholds.honeypotAt)
              .slice(0, 5)
              .map((e) => ({
                id: e.id,
                endpoint: e.endpoint,
                riskScore: e.riskScore,
                decision: e.modelDecision,
              })),
          },
        }),
      });
      const data = await res.json();
      if (res.status === 401) {
        onRequireAuth();
        throw new Error(data?.error || "Ushbu amal uchun Admin autentifikatsiyasi talab qilinadi.");
      }
      if (!res.ok) {
        setReportError(data.error || "Hisobot tayyorlashda xatolik yuz berdi.");
      } else {
        setReport(data.report);
      }
    } catch {
      setReportError("Server bilan bog‘lanib bo‘lmadi.");
    } finally {
      setReportLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Creative Winter Hero Banner + Deployment Stage */}
      <section className="relative overflow-hidden rounded-2xl border border-sky-200/15 bg-[#0A1526]">
        <img
          src={winterHeroImg}
          alt="Qishgi qutb manzarasi"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover object-center opacity-55"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#07101E]/95 via-[#07101E]/78 to-[#07101E]/45"
        />
        <div className="relative z-10 p-6 sm:p-8 flex flex-col lg:flex-row lg:items-end lg:justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <p className="text-xs font-medium text-sky-200/90">Jonli kiberhimoya boshqaruv markazi</p>
            <h1 className="text-2xl sm:text-3xl lg:text-[2.15rem] font-semibold tracking-tight text-sky-50 leading-tight">
              Moslashuvchan aqlli aldov va himoya tizimi
            </h1>
            <p className="text-sm text-slate-200/85 leading-relaxed max-w-xl">
              Real vaqtda sintetik trafikni kuzating, hujum to‘lqinlarini sinang va Policy Engine chegaralarini o‘zgartirib Precision/Recall o‘zgarishini darhol ko‘ring.
            </p>
          </div>

          <div className="inline-flex items-center gap-1 p-1 bg-[#071120]/85 backdrop-blur-md border border-sky-200/18 rounded-xl shrink-0 self-start lg:self-auto">
            {(
              [
                { id: "observe_only", label: "Observe-only" },
                { id: "shadow_mode", label: "Shadow mode" },
                { id: "limited_active", label: "Cheklangan faol" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                onClick={() => onModeChange(opt.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  mode === opt.id ? "frost-button-primary" : "text-slate-300 hover:text-sky-50"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Live Traffic & Attack Wave Control Bar */}
      <div className="frost-panel rounded-2xl p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={onToggleSim}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              simRunning
                ? "bg-amber-400/90 hover:bg-amber-300 text-[#1d1404]"
                : "bg-emerald-400/90 hover:bg-emerald-300 text-[#051d16]"
            }`}
          >
            {simRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {simRunning ? "Simulyatsiyani to‘xtatish" : "Jonli oqimni yoqish"}
          </button>

          <div className="inline-flex items-center gap-0.5 p-0.5 bg-[#07101E]/85 border border-sky-200/14 rounded-xl">
            {([1, 3] as const).map((sp) => (
              <button
                key={sp}
                onClick={() => onSetSimSpeed(sp)}
                className={`px-2.5 py-1.5 text-xs font-mono rounded-lg cursor-pointer transition-colors ${
                  simSpeed === sp ? "bg-sky-300/20 text-sky-100" : "text-slate-400 hover:text-sky-50"
                }`}
              >
                {sp}x
              </button>
            ))}
          </div>

          <select
            value={simWave}
            onChange={(e) => onSetSimWave(e.target.value as SimulationWave)}
            aria-label="Trafik turi"
            className="px-3.5 py-2 rounded-xl frost-input text-xs focus:outline-none cursor-pointer"
          >
            {WAVE_OPTIONS.map((w) => (
              <option key={w.id} value={w.id}>
                Oqim: {w.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-400 mr-1">Tezkor hujum sinovi (5x):</span>
          <button
            onClick={() => onInjectBurst("bruteforce")}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-amber-300/25 bg-amber-400/10 hover:bg-amber-400/18 text-xs text-amber-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Zap className="w-3 h-3" />
            Brute-force
          </button>
          <button
            onClick={() => onInjectBurst("sqli_recon")}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-rose-300/25 bg-rose-400/10 hover:bg-rose-400/18 text-xs text-rose-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Zap className="w-3 h-3" />
            SQLi + Recon
          </button>
          <button
            onClick={() => onInjectBurst("poisoning")}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-sky-200/25 bg-sky-300/10 hover:bg-sky-300/18 text-xs text-sky-100 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Zap className="w-3 h-3" />
            Poisoning / Drift
          </button>
        </div>
      </div>

      {killSwitchActive && (
        <div className="flex items-center gap-3 px-5 py-3.5 bg-rose-500/12 border border-rose-400/30 rounded-2xl text-xs text-rose-100">
          <ShieldAlert className="w-4 h-4 text-rose-300 shrink-0" />
          Favqulodda o‘chirish faol. Smart Honeypot dialogi va faol yo‘naltirish vaqtincha to‘xtatilgan, audit kuzatuvi ishlamoqda.
        </div>
      )}

      {/* Primary KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 frost-panel rounded-2xl divide-y lg:divide-y-0 lg:divide-x divide-sky-200/10 overflow-hidden">
        <div className="p-5">
          <p className="text-xs text-slate-300/80">Sessiyalar / Hodisalar</p>
          <p className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-sky-50">
            {uniqueSessions} <span className="text-slate-400 text-base">/ {events.length}</span>
          </p>
          <p className="mt-1 text-xs text-slate-400">Jonli event store</p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-300/80">Honeypotga yo‘naltirilgan</p>
          <p className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-sky-300">{liveStats.honeypotCount}</p>
          <p className="mt-1 text-xs text-slate-400">Chegara: ≥ {thresholds.honeypotAt}</p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-300/80">Tasdiq kutilmoqda</p>
          <p className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-amber-300">{liveStats.pendingApprovals}</p>
          <p className="mt-1 text-xs text-slate-400">Izolyatsiya: ≥ {thresholds.isolateAt}</p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-300/80">Jonli F1 (Precision / Recall)</p>
          <p className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-emerald-300">{liveStats.f1}%</p>
          <p className="mt-1 text-xs text-slate-400 font-mono">{liveStats.precision}% / {liveStats.recall}%</p>
        </div>
        <div className="p-5 col-span-2 lg:col-span-1">
          <p className="text-xs text-slate-300/80">Xato signallar (FP / FN)</p>
          <p className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-sky-50">
            <span className="text-amber-300">{liveStats.fp}</span>
            <span className="text-slate-500 mx-1">/</span>
            <span className="text-rose-300">{liveStats.fn}</span>
          </p>
          <p className="mt-1 text-xs text-slate-400 font-mono">TP {liveStats.tp} · TN {liveStats.tn}</p>
        </div>
      </div>

      {/* Live Waveform + Physics Radar + Interactive Policy Engine Tuner */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Live Area Chart */}
        <div className="xl:col-span-6 frost-panel rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-sky-50">Jonli fizik signal to‘lqini</h2>
              <p className="text-xs text-slate-400">Entropiya, signal energiyasi, zichlik va yakuniy risk</p>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-slate-300">
              <span className="text-sky-300">Entropiya</span>
              <span className="text-emerald-300">Energiya</span>
              <span className="text-rose-300">Risk</span>
            </div>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={physicsSeries} margin={{ top: 6, right: 6, left: -22, bottom: 0 }}>
                <defs>
                  <linearGradient id="entGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#7dd3fc" stopOpacity={0.32} />
                    <stop offset="95%" stopColor="#7dd3fc" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="riskGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#fb7185" stopOpacity={0.26} />
                    <stop offset="95%" stopColor="#fb7185" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(186,230,253,0.1)" />
                <XAxis dataKey="time" stroke="#94a3b8" fontSize={10} tickLine={false} axisLine={false} />
                <YAxis stroke="#94a3b8" fontSize={10} tickLine={false} axisLine={false} domain={[0, 100]} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0a1526",
                    borderColor: "rgba(186,230,253,0.22)",
                    borderRadius: "12px",
                    fontSize: "12px",
                    color: "#f0f9ff",
                  }}
                />
                <Area type="monotone" dataKey="entropy" name="Entropiya" stroke="#7dd3fc" fill="url(#entGrad)" strokeWidth={2} isAnimationActive={false} />
                <Area type="monotone" dataKey="energy" name="Energiya" stroke="#34d399" fill="transparent" strokeWidth={1.6} isAnimationActive={false} />
                <Area type="monotone" dataKey="risk" name="Risk" stroke="#fb7185" fill="url(#riskGrad)" strokeWidth={1.8} strokeDasharray="4 3" isAnimationActive={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Radar Signature Comparison */}
        <div className="xl:col-span-3 frost-panel rounded-2xl p-5 flex flex-col">
          <div>
            <h2 className="text-sm font-semibold text-sky-50">Fizik signal portreti</h2>
            <p className="text-xs text-slate-400">Oddiy va hujum sessiyalari farqi</p>
          </div>
          <div className="flex-1 min-h-[240px] w-full mt-2">
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart data={radarData}>
                <PolarGrid stroke="rgba(186,230,253,0.14)" />
                <PolarAngleAxis dataKey="metric" stroke="#cbd5e1" fontSize={10} />
                <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
                <Radar name="Normal" dataKey="Normal" stroke="#34d399" fill="#34d399" fillOpacity={0.22} isAnimationActive={false} />
                <Radar name="Hujum" dataKey="Hujum" stroke="#fb7185" fill="#fb7185" fillOpacity={0.25} isAnimationActive={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0a1526",
                    borderColor: "rgba(186,230,253,0.22)",
                    borderRadius: "12px",
                    fontSize: "12px",
                  }}
                />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Interactive Policy Engine Tuner */}
        <div className="xl:col-span-3 frost-panel rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-sky-50">Policy Engine sozlamasi</h2>
              <p className="text-xs text-slate-400">Chegarani suring — F1 jonli o‘zgaradi</p>
            </div>
            <Sliders className="w-4 h-4 text-sky-300 shrink-0" />
          </div>

          <div className="space-y-3.5 text-xs">
            <div className="space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-200">Qo‘shimcha log</span>
                <span className="font-mono text-amber-300">≥ {thresholds.extraLogAt}</span>
              </div>
              <input
                type="range"
                min={15}
                max={thresholds.honeypotAt - 5}
                value={thresholds.extraLogAt}
                onChange={(e) => onThresholdsChange({ ...thresholds, extraLogAt: Number(e.target.value) })}
                className="w-full accent-amber-400 cursor-pointer"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-200">Honeypotga yo‘naltirish</span>
                <span className="font-mono text-sky-300">≥ {thresholds.honeypotAt}</span>
              </div>
              <input
                type="range"
                min={thresholds.extraLogAt + 5}
                max={thresholds.isolateAt - 5}
                value={thresholds.honeypotAt}
                onChange={(e) => onThresholdsChange({ ...thresholds, honeypotAt: Number(e.target.value) })}
                className="w-full accent-sky-300 cursor-pointer"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-200">Izolyatsiya + inson tasdig‘i</span>
                <span className="font-mono text-rose-300">≥ {thresholds.isolateAt}</span>
              </div>
              <input
                type="range"
                min={thresholds.honeypotAt + 5}
                max={95}
                value={thresholds.isolateAt}
                onChange={(e) => onThresholdsChange({ ...thresholds, isolateAt: Number(e.target.value) })}
                className="w-full accent-rose-400 cursor-pointer"
              />
            </div>

            <div className="space-y-1 pt-2 border-t border-sky-200/12">
              <div className="flex justify-between">
                <span className="text-slate-200">Entropiya vazni</span>
                <span className="font-mono text-sky-200">{thresholds.entropyWeight.toFixed(1)}x</span>
              </div>
              <input
                type="range"
                min={0.5}
                max={1.8}
                step={0.1}
                value={thresholds.entropyWeight}
                onChange={(e) => onThresholdsChange({ ...thresholds, entropyWeight: Number(e.target.value) })}
                className="w-full accent-sky-300 cursor-pointer"
              />
            </div>
          </div>

          <button
            onClick={() =>
              onThresholdsChange({ extraLogAt: 34, honeypotAt: 58, isolateAt: 80, entropyWeight: 1.0 })
            }
            className="w-full py-2 text-xs text-slate-300 hover:text-sky-50 border border-sky-200/15 hover:bg-sky-200/8 rounded-xl transition-colors cursor-pointer"
          >
            Standart holatga qaytarish
          </button>
        </div>
      </div>

      {/* Live Stream Table + Executive Report */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-8 frost-panel rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-sky-200/12 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-sky-50">Oxirgi tutilgan va kuzatilgan hodisalar</h2>
              <p className="text-xs text-slate-400">To‘liq audit va AI izoh uchun qatorni bosing</p>
            </div>
            <button
              onClick={() => onNavigate("events")}
              className="inline-flex items-center gap-1 text-xs font-medium text-sky-300 hover:text-sky-200 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Event Store
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-sky-200/10 text-slate-400">
                  <th className="py-2.5 px-5 font-medium">Vaqt</th>
                  <th className="py-2.5 px-3 font-medium">Sessiya / Manba</th>
                  <th className="py-2.5 px-3 font-medium">Hodisa va Endpoint</th>
                  <th className="py-2.5 px-3 font-medium text-right">Risk</th>
                  <th className="py-2.5 px-5 font-medium">Policy Engine</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sky-200/8">
                {events.slice(0, 7).map((evt) => {
                  const reclassified = classifyWithThresholds(evt.riskScore, thresholds);
                  return (
                    <tr
                      key={evt.id}
                      onClick={() => {
                        onSelectEvent(evt);
                        onNavigate("events");
                      }}
                      className="hover:bg-sky-200/6 transition-colors cursor-pointer"
                    >
                      <td className="py-3 px-5 font-mono tabular-nums text-slate-400 whitespace-nowrap">{evt.timestamp}</td>
                      <td className="py-3 px-3 font-mono whitespace-nowrap">
                        <div className="text-sky-50">{evt.sessionId}</div>
                        <div className="text-slate-400 text-[11px]">{evt.virtualSource}</div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="text-slate-100 font-medium truncate max-w-[230px]">{evt.eventType}</div>
                        <div className="font-mono text-slate-400 text-[11px] truncate max-w-[230px]">
                          {evt.requestType} {evt.endpoint}
                        </div>
                      </td>
                      <td className={`py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap font-medium ${riskLevelColorClass(reclassified.riskLevel)}`}>
                        {evt.riskScore} · {riskLevelLabel(reclassified.riskLevel)}
                      </td>
                      <td className="py-3 px-5 text-slate-200 whitespace-nowrap">{reclassified.decision}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="xl:col-span-4 frost-panel rounded-2xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-sky-50">Administrator hisoboti</h2>
              <FileText className="w-4 h-4 text-sky-300/80 shrink-0" />
            </div>
            <p className="text-xs text-slate-300/85 leading-relaxed">
              Hozirgi simulyatsiya, Policy chegaralari va F1/FP/FN natijalari asosida o‘zbekcha qisqa xavfsizlik hisoboti yaratish.
            </p>
            {reportError && (
              <div className="p-3 rounded-xl bg-rose-500/12 border border-rose-400/30 text-xs text-rose-200">{reportError}</div>
            )}
            {report ? (
              <div className="p-3.5 rounded-xl bg-[#07101E]/85 border border-sky-200/12 text-xs text-slate-100 leading-relaxed whitespace-pre-line max-h-56 overflow-y-auto">
                {report}
              </div>
            ) : (
              <div className="p-4 rounded-xl border border-dashed border-sky-200/18 text-xs text-slate-400">
                Jonli trafikni biroz ishlatib yoki hujum to‘lqini yuborib, so‘ng hisobot yarating.
              </div>
            )}
          </div>
          <button
            onClick={generateReport}
            disabled={reportLoading}
            className="w-full py-2.5 px-4 rounded-xl frost-button-primary disabled:opacity-50 text-xs transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            {reportLoading ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Tayyorlanmoqda...
              </>
            ) : (
              "O‘zbekcha hisobot yaratish"
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
