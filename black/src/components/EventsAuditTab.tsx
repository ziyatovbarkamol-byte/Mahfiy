import { useMemo, useState } from "react";
import { Check, Download, Loader2, Search, ShieldCheck, X } from "lucide-react";
import type { SecurityEvent } from "../types";
import { riskLevelColorClass, riskLevelLabel } from "../engine/riskEngine";

interface EventsAuditTabProps {
  events: SecurityEvent[];
  selectedEvent: SecurityEvent | null;
  onSelectEvent: (event: SecurityEvent | null) => void;
  onApproveAction: (eventId: string, approved: boolean) => void;
}

interface ExplanationPayload {
  summary: string;
  riskReason: string;
  physicsInterpretation: string;
  policyRationale: string;
  recommendation: string;
  uncertaintyNote: string;
}

export function EventsAuditTab({
  events,
  selectedEvent,
  onSelectEvent,
  onApproveAction,
}: EventsAuditTabProps) {
  const [query, setQuery] = useState("");
  const [riskFilter, setRiskFilter] = useState<string>("all");
  const [explanations, setExplanations] = useState<Record<string, ExplanationPayload>>({});
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [explainError, setExplainError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return events.filter((e) => {
      if (riskFilter === "honeypot" && !e.inHoneypot) return false;
      if (riskFilter === "pending" && e.humanApproval !== "Kutilmoqda") return false;
      if (riskFilter !== "all" && riskFilter !== "honeypot" && riskFilter !== "pending" && e.riskLevel !== riskFilter) {
        return false;
      }
      if (!q) return true;
      return (
        e.id.toLowerCase().includes(q) ||
        e.sessionId.toLowerCase().includes(q) ||
        e.endpoint.toLowerCase().includes(q) ||
        e.eventType.toLowerCase().includes(q) ||
        e.virtualSource.toLowerCase().includes(q)
      );
    });
  }, [events, query, riskFilter]);

  const active = selectedEvent || filtered[0] || null;

  function exportCsv() {
    const headers = [
      "id",
      "timestamp",
      "sessionId",
      "virtualSource",
      "userType",
      "eventType",
      "requestType",
      "endpoint",
      "riskScore",
      "riskLevel",
      "modelDecision",
      "humanApproval",
      "inHoneypot",
    ];
    const rows = filtered.map((e) =>
      headers
        .map((h) => `"${String(e[h as keyof SecurityEvent] ?? "").replace(/"/g, '""')}"`)
        .join(",")
    );
    const blob = new Blob([[headers.join(","), ...rows].join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `adds-event-store-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function exportJson() {
    const blob = new Blob([JSON.stringify(filtered, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `adds-event-store-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function requestExplanation(event: SecurityEvent) {
    setLoadingId(event.id);
    setExplainError(null);
    try {
      const res = await fetch("/api/explain/event", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ event }),
      });
      const data = await res.json();
      if (!res.ok) {
        setExplainError(data.error || "Izoh olishda xatolik yuz berdi.");
      } else {
        setExplanations((prev) => ({ ...prev, [event.id]: data.explanation }));
      }
    } catch {
      setExplainError("Server bilan bog‘lanib bo‘lmadi.");
    } finally {
      setLoadingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-sky-200/12 pb-5">
        <div>
          <p className="text-xs font-medium text-sky-300">Yagona formatdagi log va audit ombori</p>
          <h1 className="text-2xl font-semibold text-sky-50 mt-1">Hodisalar va Audit</h1>
          <p className="text-sm text-slate-400 mt-1">
            Filtrlash, CSV/JSON eksport, inson tasdig‘i va AI orqali har bir qaror sababini o‘zbek tilida izohlash.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-sky-200/18 bg-slate-900 hover:bg-sky-200/10 text-xs font-medium text-slate-200 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            CSV eksport
          </button>
          <button
            onClick={exportJson}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-sky-200/18 bg-slate-900 hover:bg-sky-200/10 text-xs font-medium text-slate-200 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            JSON
          </button>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative w-full lg:max-w-sm">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Sessiya ID, endpoint yoki IP bo‘yicha qidirish..."
            className="w-full pl-9 pr-3 py-2 frost-panel rounded-xl text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-300/70"
          />
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-slate-900 border border-sky-200/12 rounded-lg overflow-x-auto">
          {[
            { id: "all", label: `Barchasi (${events.length})` },
            { id: "honeypot", label: "Honeypotda" },
            { id: "pending", label: "Tasdiq kutilmoqda" },
            { id: "juda_yuqori", label: "Juda yuqori" },
            { id: "yuqori", label: "Yuqori" },
            { id: "orta", label: "O‘rta" },
            { id: "past", label: "Past" },
          ].map((item) => (
            <button
              key={item.id}
              onClick={() => setRiskFilter(item.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                riskFilter === item.id ? "bg-slate-700 text-sky-50" : "text-slate-400 hover:text-slate-100"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Table & Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-7 frost-panel rounded-2xl overflow-hidden">
          <div className="overflow-x-auto max-h-[640px] overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-[#0C192C]/80 z-10">
                <tr className="border-b border-sky-200/12 text-slate-400">
                  <th className="py-3 px-4 font-medium">Vaqt / ID</th>
                  <th className="py-3 px-3 font-medium">Sessiya / Manba</th>
                  <th className="py-3 px-3 font-medium">Hodisa</th>
                  <th className="py-3 px-3 font-medium text-right">Risk</th>
                  <th className="py-3 px-4 font-medium">Tasdiq</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sky-200/10">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-500">
                      Qidiruv shartiga mos hodisa topilmadi.
                    </td>
                  </tr>
                ) : (
                  filtered.map((evt) => {
                    const isSelected = active?.id === evt.id;
                    return (
                      <tr
                        key={evt.id}
                        onClick={() => onSelectEvent(evt)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? "bg-sky-950/35" : "hover:bg-sky-200/6"
                        }`}
                      >
                        <td className="py-3 px-4 font-mono tabular-nums whitespace-nowrap">
                          <div className="text-slate-200">{evt.id}</div>
                          <div className="text-slate-500">{evt.timestamp}</div>
                        </td>
                        <td className="py-3 px-3 font-mono whitespace-nowrap">
                          <div className="text-slate-200">{evt.sessionId}</div>
                          <div className="text-slate-500">{evt.virtualSource}</div>
                        </td>
                        <td className="py-3 px-3">
                          <div className="text-slate-100 font-medium truncate max-w-[200px]">{evt.eventType}</div>
                          <div className="font-mono text-slate-500 truncate max-w-[200px]">
                            {evt.requestType} {evt.endpoint}
                          </div>
                        </td>
                        <td className={`py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap font-medium ${riskLevelColorClass(evt.riskLevel)}`}>
                          {evt.riskScore} · {riskLevelLabel(evt.riskLevel)}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap text-slate-300">{evt.humanApproval}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Event Inspector */}
        <div className="xl:col-span-5 frost-panel rounded-2xl p-6 space-y-5">
          {!active ? (
            <p className="text-xs text-slate-500">Hodisani tanlang.</p>
          ) : (
            <>
              <div className="flex items-start justify-between gap-3 border-b border-sky-200/12 pb-4">
                <div>
                  <p className="text-xs font-mono text-slate-400">
                    {active.id} · {active.sessionId} · {active.timestamp}
                  </p>
                  <h2 className="text-lg font-semibold text-sky-50 mt-1">{active.eventType}</h2>
                  <p className="text-xs font-mono text-slate-400 mt-1 break-all">
                    {active.requestType} {active.endpoint}
                  </p>
                </div>
                <div className={`text-right font-mono tabular-nums shrink-0 ${riskLevelColorClass(active.riskLevel)}`}>
                  <div className="text-2xl font-semibold">{active.riskScore}</div>
                  <div className="text-xs">{riskLevelLabel(active.riskLevel)}</div>
                </div>
              </div>

              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-xs">
                <div>
                  <dt className="text-slate-500">Virtual manba</dt>
                  <dd className="font-mono text-slate-200 mt-0.5">{active.virtualSource}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Foydalanuvchi turi</dt>
                  <dd className="text-slate-200 mt-0.5">{active.userType}</dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-slate-500">Honeypot javobi</dt>
                  <dd className="font-mono text-slate-200 mt-0.5">{active.honeypotResponse}</dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-slate-500">Policy Engine qarori</dt>
                  <dd className="text-slate-100 font-medium mt-0.5">{active.modelDecision}</dd>
                </div>
              </dl>

              {/* Physics Signal Bars */}
              <div className="pt-4 border-t border-sky-200/12 space-y-2 text-xs">
                <p className="font-medium text-slate-300">Fizik signal ko‘rsatkichlari</p>
                {[
                  { label: "Entropiya", val: active.physics.entropy, color: "bg-sky-500" },
                  { label: "Signal energiyasi", val: active.physics.energy, color: "bg-amber-500" },
                  { label: "Hodisalar zichligi", val: active.physics.density, color: "bg-emerald-500" },
                  { label: "O‘zgarish tezligi", val: active.physics.changeRate, color: "bg-orange-500" },
                ].map((bar) => (
                  <div key={bar.label} className="grid grid-cols-12 items-center gap-2">
                    <span className="col-span-5 text-slate-400">{bar.label}</span>
                    <div className="col-span-5 h-1.5 bg-slate-800 rounded-full overflow-hidden">
                      <div className={`h-full rounded-full ${bar.color}`} style={{ width: `${bar.val}%` }} />
                    </div>
                    <span className="col-span-2 text-right font-mono tabular-nums text-slate-200">{bar.val}</span>
                  </div>
                ))}
              </div>

              <div className="pt-3 border-t border-sky-200/12 text-xs">
                <p className="text-slate-400 font-medium mb-1">Xatti-harakat ketma-ketligi</p>
                <p className="font-mono text-slate-300">{active.sequence.join(" → ")}</p>
              </div>

              {active.humanApproval === "Kutilmoqda" && (
                <div className="pt-4 border-t border-sky-200/12 space-y-3">
                  <div className="flex items-center gap-2 text-xs text-amber-300">
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                    <span>Inson tasdig‘isiz uzoq muddatli bloklanmaydi.</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => onApproveAction(active.id, true)}
                      className="flex-1 py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-medium text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Tasdiqlash
                    </button>
                    <button
                      onClick={() => onApproveAction(active.id, false)}
                      className="flex-1 py-2 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      Rad etish
                    </button>
                  </div>
                </div>
              )}

              <div className="pt-4 border-t border-sky-200/12 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium text-slate-200">O‘zbekcha qaror tushuntirishi</p>
                  <button
                    onClick={() => requestExplanation(active)}
                    disabled={loadingId === active.id}
                    className="py-1.5 px-3 rounded-xl frost-button-primary disabled:opacity-50 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {loadingId === active.id && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    {explanations[active.id] ? "Qayta izohlash" : "Sababini tushuntirish"}
                  </button>
                </div>

                {explainError && <p className="text-xs text-rose-300">{explainError}</p>}

                {explanations[active.id] && (
                  <div className="space-y-2 text-xs leading-relaxed text-slate-300 bg-slate-900/70 border border-sky-200/12 rounded-lg p-4">
                    <div><span className="text-slate-400 font-medium">Xulosa: </span>{explanations[active.id].summary}</div>
                    <div><span className="text-slate-400 font-medium">Risk sababi: </span>{explanations[active.id].riskReason}</div>
                    <div><span className="text-slate-400 font-medium">Fizik signallar: </span>{explanations[active.id].physicsInterpretation}</div>
                    <div><span className="text-slate-400 font-medium">Policy Engine: </span>{explanations[active.id].policyRationale}</div>
                    <div><span className="text-sky-300 font-medium">Tavsiya: </span>{explanations[active.id].recommendation}</div>
                    <div className="pt-2 border-t border-sky-200/12 text-slate-500">Cheklov: {explanations[active.id].uncertaintyNote}</div>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
