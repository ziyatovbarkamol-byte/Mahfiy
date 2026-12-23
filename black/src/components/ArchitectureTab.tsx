import { RotateCcw, Plus } from "lucide-react";
import type { SandboxSnapshot } from "../types";
import {
  DEVELOPMENT_PHASES,
  FUTURE_ROADMAP,
  READINESS_CRITERIA,
  SECURITY_REQUIREMENTS,
} from "../data/initialData";
import { deploymentModeLabel } from "../engine/riskEngine";

interface ArchitectureTabProps {
  snapshots: SandboxSnapshot[];
  outboundBlocked: boolean;
  onToggleOutbound: () => void;
  onCreateSnapshot: () => void;
  onRestoreSnapshot: (id: string) => void;
}

export function ArchitectureTab({
  snapshots,
  outboundBlocked,
  onToggleOutbound,
  onCreateSnapshot,
  onRestoreSnapshot,
}: ArchitectureTabProps) {
  return (
    <div className="space-y-8">
      <div className="border-b border-sky-200/12 pb-5">
        <p className="text-xs font-medium text-sky-300">Tizim chegaralari, sandbox va rivojlanish rejasi</p>
        <h1 className="text-2xl font-semibold text-sky-50 mt-1">Arxitektura va Xavfsizlik</h1>
        <p className="text-sm text-slate-400 mt-1">
          “AI mustaqil va nazoratsiz harakat qilmaydi. AI kuzatadi, tahlil qiladi, xavfni baholaydi, tushuntiradi va inson nazorati ostida modelni takomillashtiradi.”
        </p>
      </div>

      {/* Architecture Flow Diagram */}
      <div className="frost-panel rounded-2xl p-6 space-y-5">
        <h2 className="text-base font-semibold text-slate-100">Asosiy arxitektura oqimi</h2>
        <div className="grid grid-cols-1 md:grid-cols-5 gap-3 text-xs items-stretch">
          <div className="p-4 rounded-lg border border-sky-200/12 bg-slate-900/70">
            <p className="text-slate-500">1. Kirish qatlami</p>
            <p className="text-slate-100 font-semibold mt-1">Foydalanuvchi → CDN / Load Balancer</p>
          </div>
          <div className="p-4 rounded-lg border border-sky-200/12 bg-slate-900/70">
            <p className="text-slate-500">2. Filtratsiya</p>
            <p className="text-slate-100 font-semibold mt-1">WAF / API Gateway</p>
            <p className="text-slate-400 mt-1">Real saytga yoki aniqlash qatlamiga yo‘naltiradi</p>
          </div>
          <div className="p-4 rounded-lg border border-sky-800/70 bg-sky-950/30">
            <p className="text-sky-300">3. Detection Layer</p>
            <p className="text-slate-100 font-semibold mt-1">Anomaly · Behavior · Graph · Fizik signal</p>
            <p className="text-slate-400 mt-1">Risk Engine → Policy Engine</p>
          </div>
          <div className="p-4 rounded-lg border border-amber-800/60 bg-amber-950/20">
            <p className="text-amber-300">4. Izolyatsiya qatlami</p>
            <p className="text-slate-100 font-semibold mt-1">Smart Honeypot</p>
            <p className="text-slate-400 mt-1">Alohida virtual tarmoq, real ma’lumotsiz</p>
          </div>
          <div className="p-4 rounded-lg border border-sky-200/12 bg-slate-900/70">
            <p className="text-slate-500">5. Audit va rivojlanish</p>
            <p className="text-slate-100 font-semibold mt-1">Event Store · Dashboard · Training</p>
            <p className="text-slate-400 mt-1">Karantin → Shadow mode → Rollback</p>
          </div>
        </div>
      </div>

      {/* Sandbox Controls & Snapshots */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 frost-panel rounded-2xl p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-100">Sandbox izolyatsiyasi</h2>
          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between py-2 border-b border-sky-200/12">
              <span className="text-slate-300">Chiquvchi trafik cheklovi</span>
              <button
                onClick={onToggleOutbound}
                className={`px-3 py-1 rounded font-medium cursor-pointer transition-colors ${
                  outboundBlocked
                    ? "bg-emerald-700/80 text-white"
                    : "bg-amber-700/80 text-white"
                }`}
              >
                {outboundBlocked ? "Cheklangan (Tavsiya)" : "Cheklanmagan"}
              </button>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-sky-200/12">
              <span className="text-slate-300">Real ma’lumotlar bilan aloqa</span>
              <span className="font-mono text-emerald-300">0% (Taqiqlangan)</span>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-sky-200/12">
              <span className="text-slate-300">Virtual tarmoq izolyatsiyasi</span>
              <span className="font-mono text-emerald-300">Faol</span>
            </div>
            <div className="flex items-center justify-between py-2">
              <span className="text-slate-300">Foydalanuvchi profili</span>
              <span className="font-mono text-slate-200">Faqat sintetik</span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 frost-panel rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-100">Sandbox snapshot va rollback</h2>
              <p className="text-xs text-slate-400">Sinovdan oldingi holatni saqlang yoki unga qayting</p>
            </div>
            <button
              onClick={onCreateSnapshot}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl frost-button-primary text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Snapshot olish
            </button>
          </div>
          <div className="divide-y divide-sky-200/10/80 text-xs">
            {snapshots.map((snap) => (
              <div key={snap.id} className="py-3 flex items-center justify-between gap-4">
                <div>
                  <div className="text-slate-100 font-medium">
                    <span className="font-mono text-sky-300 mr-2">{snap.id}</span>
                    {snap.name}
                  </div>
                  <div className="text-slate-400 mt-0.5 font-mono">
                    {snap.createdAt} · {snap.activeModel} · {deploymentModeLabel(snap.mode)} · {snap.eventCount} ta hodisa
                  </div>
                </div>
                <button
                  onClick={() => onRestoreSnapshot(snap.id)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md border border-sky-200/18 bg-slate-900 hover:bg-sky-200/10 text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Qaytish
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Security Requirements + Readiness Criteria */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="frost-panel rounded-2xl p-6 space-y-3">
          <h2 className="text-base font-semibold text-slate-100">10 ta asosiy xavfsizlik talabi</h2>
          <ol className="space-y-2 text-xs text-slate-300 list-decimal list-inside leading-relaxed">
            {SECURITY_REQUIREMENTS.map((req, idx) => (
              <li key={idx}>{req}</li>
            ))}
          </ol>
        </div>

        <div className="frost-panel rounded-2xl p-6 space-y-3">
          <h2 className="text-base font-semibold text-slate-100">Loyiha tayyorligi mezonlari (12 band)</h2>
          <ul className="divide-y divide-sky-200/10 text-xs">
            {READINESS_CRITERIA.map((c, idx) => (
              <li key={idx} className="py-2 flex items-center justify-between gap-3">
                <span className="text-slate-300">{c.label}</span>
                <span className={`font-mono shrink-0 ${c.checked ? "text-emerald-300" : "text-slate-500"}`}>
                  {c.checked ? "Bajarilgan" : "Kutilmoqda"}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Development Phases */}
      <div className="frost-panel rounded-2xl p-6 space-y-4">
        <h2 className="text-base font-semibold text-slate-100">Ishlab chiqish bosqichlari (1–9)</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          {DEVELOPMENT_PHASES.map((phase) => (
            <div key={phase.id} className="p-4 rounded-lg border border-sky-200/12 bg-slate-900/50">
              <div className="flex items-center justify-between font-mono text-[11px]">
                <span className="text-slate-500">{phase.id}-bosqich</span>
                <span
                  className={
                    phase.status === "Bajarildi"
                      ? "text-emerald-300"
                      : phase.status === "Jarayonda"
                        ? "text-sky-300"
                        : "text-slate-500"
                  }
                >
                  {phase.status}
                </span>
              </div>
              <p className="text-slate-100 font-semibold mt-1">{phase.title}</p>
              <p className="text-slate-400 mt-1">{phase.detail}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Limitations + Future Roadmap */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 frost-panel rounded-2xl p-6 space-y-3">
          <h2 className="text-base font-semibold text-slate-100">Muhim cheklovlar</h2>
          <p className="text-xs text-slate-400 leading-relaxed">
            Tizimning maqsadi barcha hujumlarni mukammal aniqlash emas, balki xatolarni o‘lchash, yangi namunaga moslashish, noto‘g‘ri qarorlarni kamaytirish va xavfsiz holatga qaytishdir.
          </p>
          <ul className="space-y-1.5 text-xs text-slate-300 list-disc list-inside">
            <li>Barcha yangi hujumlarni darhol aniqlay olmaydi</li>
            <li>Yangi xatti-harakatlarda xato signal (false positive) berishi mumkin</li>
            <li>LLM noto‘g‘ri izoh berishi ehtimoli saqlanadi</li>
            <li>Zaharlangan ma’lumot self-learning sifatiga ta’sir qilishi mumkin</li>
          </ul>
        </div>

        <div className="lg:col-span-7 frost-panel rounded-2xl p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-100">Kelajakdagi rivojlantirish</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            {FUTURE_ROADMAP.map((item) => (
              <div key={item.title} className="p-3.5 rounded-lg border border-sky-200/12 bg-slate-900/50">
                <p className="text-slate-100 font-semibold">{item.title}</p>
                <p className="text-slate-400 mt-1">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
