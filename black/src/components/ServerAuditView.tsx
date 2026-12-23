import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRightLeft,
  Check,
  Copy,
  Download,
  FileJson,
  FileText,
  Globe,
  HardDrive,
  Lock,
  Play,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  Terminal,
  Trash2,
  Upload,
} from "lucide-react";
import winterAuditImg from "../assets/images/winter_audit_banner_1797842881793.jpg";
import type {
  AuditFinding,
  AuditReport,
  AuditSeverity,
  EngineCapabilities,
} from "../types";
import {
  buildExportHtml,
  buildExportTxt,
  computeAuditDelta,
  triggerFileDownload,
  validateImportedAuditJson,
} from "../utils/auditUtils";

interface AuditAiPlan {
  executiveSummary: string;
  urgentActions: string[];
  hardeningTips: string[];
  deceptionRecommendation: string;
}

type AuditSubTab = "scan" | "protocols" | "import" | "correlation" | "cli";

interface ServerAuditViewProps {
  auditHistory: AuditReport[];
  onAddReport: (report: AuditReport) => void;
  onDeleteReport: (index: number) => void;
  onSendFindingToAdds: (finding: AuditFinding, report: AuditReport) => void;
  onSendAllHighToAdds: (report: AuditReport) => void;
  onSwitchToAddsEvents: () => void;
  authToken: string | null;
  authConfigured: boolean;
  onRequireAuth: () => void;
}

const SEVERITY_ORDER: Record<string, number> = {
  CRITICAL: 0,
  HIGH: 1,
  MEDIUM: 2,
  LOW: 3,
  INFO: 4,
};

const SEVERITY_COLOR: Record<string, string> = {
  CRITICAL: "text-rose-300",
  HIGH: "text-orange-400",
  MEDIUM: "text-sky-300",
  LOW: "text-emerald-300",
  INFO: "text-slate-400",
};

const SCAN_STAGES = [
  "Nishon tekshiruvi va DNS SPF / DMARC / CAA tahlili...",
  "Portlar skanerlash (Nmap / Native TCP) va CDN / WAF aniqlash...",
  "SSL/TLS sertifikat va TLS 1.0–1.3 protokol sinovi...",
  "HTTP sarlavhalari, Cookie, CORS va SSH KEXINIT tekshiruvi...",
  "Topilmalarni tartiblash va xavf skorini hisoblash...",
];

export function ServerAuditView({
  auditHistory,
  onAddReport,
  onDeleteReport,
  onSendFindingToAdds,
  onSendAllHighToAdds,
  onSwitchToAddsEvents,
  authToken,
  authConfigured,
  onRequireAuth,
}: ServerAuditViewProps) {
  const [subTab, setSubTab] = useState<AuditSubTab>("scan");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [capabilities, setCapabilities] = useState<EngineCapabilities | null>(null);
  const [capsError, setCapsError] = useState<string | null>(null);

  // Live scan form state
  const [target, setTarget] = useState("");
  const [mode, setMode] = useState<1 | 2 | 3>(2);
  const [authorized, setAuthorized] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanStageIdx, setScanStageIdx] = useState(0);
  const [scanError, setScanError] = useState<string | null>(null);

  // Findings filter state
  const [searchQuery, setSearchQuery] = useState("");
  const [severityFilter, setSeverityFilter] = useState<"" | AuditSeverity>("");
  const [sourceFilter, setSourceFilter] = useState("");

  // AI Remediation Plan state
  const [aiPlan, setAiPlan] = useState<AuditAiPlan | null>(null);
  const [aiPlanForKey, setAiPlanForKey] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  // Import & Delta state
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [deltaOldIdx, setDeltaOldIdx] = useState<number>(1);
  const [deltaNewIdx, setDeltaNewIdx] = useState<number>(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // CLI Bridge builder state
  const [cliTarget, setCliTarget] = useState("example.com");
  const [cliMode, setCliMode] = useState<1 | 2 | 3>(2);
  const [cliBoxMode, setCliBoxMode] = useState<"black" | "local" | "ssh">("local");
  const [cliSshUser, setCliSshUser] = useState("ubuntu");
  const [cliSshPort, setCliSshPort] = useState("22");
  const [cliSshKey, setCliSshKey] = useState("~/.ssh/id_ed25519");
  const [cliCompareFile, setCliCompareFile] = useState("");
  const [cliNoInteractive, setCliNoInteractive] = useState(true);
  const [copiedCmd, setCopiedCmd] = useState(false);

  const activeReport = auditHistory[selectedIndex] ?? auditHistory[0] ?? null;
  const activeReportKey = activeReport
    ? `${activeReport.meta.target}-${activeReport.meta.generated_at}`
    : "";

  useEffect(() => {
    let cancelled = false;
    fetch("/api/audit/capabilities")
      .then((res) => {
        if (!res.ok) throw new Error("Dvigatel holatini olib bo‘lmadi.");
        return res.json() as Promise<EngineCapabilities>;
      })
      .then((data) => {
        if (!cancelled) setCapabilities(data);
      })
      .catch((err) => {
        if (!cancelled) {
          setCapsError(err instanceof Error ? err.message : "Server bilan aloqa yo‘q.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!scanning) return;
    setScanStageIdx(0);
    const id = window.setInterval(() => {
      setScanStageIdx((prev) => (prev < SCAN_STAGES.length - 1 ? prev + 1 : prev));
    }, 1800);
    return () => window.clearInterval(id);
  }, [scanning]);

  useEffect(() => {
    if (selectedIndex >= auditHistory.length && auditHistory.length > 0) {
      setSelectedIndex(0);
    }
    if (auditHistory.length >= 2) {
      if (deltaNewIdx >= auditHistory.length) setDeltaNewIdx(0);
      if (deltaOldIdx >= auditHistory.length) setDeltaOldIdx(1);
    }
  }, [auditHistory.length, selectedIndex, deltaNewIdx, deltaOldIdx]);

  async function handleRunAudit(e: React.FormEvent) {
    e.preventDefault();
    setScanError(null);

    const cleaned = target.trim();
    if (!cleaned) {
      setScanError("Tekshirish uchun domen, URL yoki IP manzilni kiriting.");
      return;
    }
    if (!authorized) {
      setScanError("Faqat o‘zingizga tegishli yoki ruxsat etilgan serverni tekshirish tasdig‘ini belgilang.");
      return;
    }

    if (!authToken) {
      onRequireAuth();
      setScanError(
        authConfigured
          ? "Auditni boshlash uchun Admin qulfini oching."
          : "Auditni boshlashdan oldin bir martalik Admin parolini o‘rnating."
      );
      return;
    }

    setScanning(true);
    try {
      const res = await fetch("/api/audit/run", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ target: cleaned, mode, authorized }),
      });
      const data = await res.json();
      if (res.status === 401) {
        onRequireAuth();
        throw new Error(data?.error || "Admin autentifikatsiyasi talab qilinadi.");
      }
      if (!res.ok) {
        throw new Error(data?.error || "Audit bajarishda xatolik yuz berdi.");
      }
      if (!data?.report) {
        throw new Error("Server bo‘sh hisobot qaytardi.");
      }
      onAddReport(data.report as AuditReport);
      setSelectedIndex(0);
      setAiPlan(null);
      setAiPlanForKey(null);
      setAiError(null);
      setSubTab("scan");
    } catch (err) {
      setScanError(err instanceof Error ? err.message : "Audit bajarishda xatolik yuz berdi.");
    } finally {
      setScanning(false);
    }
  }

  async function handleRequestAiPlan() {
    if (!activeReport) return;
    if (!authToken) {
      onRequireAuth();
      setAiError("Ushbu amal uchun Admin autentifikatsiyasi talab qilinadi.");
      return;
    }
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await fetch("/api/audit/explain", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ report: activeReport }),
      });
      const data = await res.json();
      if (res.status === 401) {
        onRequireAuth();
        throw new Error(data?.error || "Admin autentifikatsiyasi talab qilinadi.");
      }
      if (!res.ok) {
        throw new Error(data?.error || "Tuzatish rejasini shakllantirib bo‘lmadi.");
      }
      setAiPlan(data.plan as AuditAiPlan);
      setAiPlanForKey(activeReportKey);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : "AI tahlilda xatolik yuz berdi.");
    } finally {
      setAiLoading(false);
    }
  }

  async function handleImportFile(file: File | null) {
    if (!file) return;
    setImportError(null);
    setImportSuccess(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const report = validateImportedAuditJson(parsed);
      onAddReport(report);
      setSelectedIndex(0);
      setImportSuccess(
        `«${file.name}» muvaffaqiyatli yuklandi (${report.meta.target} · ${report.findings.length} topilma).`
      );
      setAiPlan(null);
      setAiPlanForKey(null);
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : "JSON faylni o‘qishda xatolik yuz berdi."
      );
    }
  }

  const filteredFindings = useMemo(() => {
    if (!activeReport) return [];
    const q = searchQuery.trim().toLowerCase();
    return [...activeReport.findings]
      .filter((f) => {
        if (severityFilter && f.severity !== severityFilter) return false;
        if (sourceFilter && f.source !== sourceFilter) return false;
        if (q) {
          const hay = `${f.title} ${f.evidence} ${f.remediation} ${f.category} ${f.host}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => (SEVERITY_ORDER[a.severity] ?? 9) - (SEVERITY_ORDER[b.severity] ?? 9));
  }, [activeReport, searchQuery, severityFilter, sourceFilter]);

  const availableSources = useMemo(() => {
    if (!activeReport) return [];
    return Array.from(new Set(activeReport.findings.map((f) => f.source))).sort();
  }, [activeReport]);

  const allPorts = useMemo(() => {
    if (!activeReport) return [];
    return activeReport.hosts.flatMap((h) =>
      h.ports.map((p) => ({ host: h.ip, os: h.os, ...p }))
    );
  }, [activeReport]);

  const openPortCount = useMemo(
    () => allPorts.filter((p) => String(p.state).toLowerCase() === "open").length,
    [allPorts]
  );

  const highOrCritCount = useMemo(() => {
    if (!activeReport) return 0;
    return activeReport.findings.filter((f) => f.severity === "CRITICAL" || f.severity === "HIGH").length;
  }, [activeReport]);

  const deltaResult = useMemo(() => {
    if (auditHistory.length < 2) return null;
    const oldR = auditHistory[deltaOldIdx];
    const newR = auditHistory[deltaNewIdx];
    if (!oldR || !newR) return null;
    return computeAuditDelta(oldR, newR);
  }, [auditHistory, deltaOldIdx, deltaNewIdx]);

  const generatedCliCommand = useMemo(() => {
    const t = cliTarget.trim() || "example.com";
    const parts = ["python3 server_audit_v5.py", `-t ${t}`, `-m ${cliMode}`];
    if (cliBoxMode === "local") {
      parts.push("--local");
    } else if (cliBoxMode === "ssh") {
      parts.push(`--ssh ${cliSshUser.trim() || "ubuntu"}@${t}`);
      if (cliSshPort.trim() && cliSshPort.trim() !== "22") {
        parts.push(`--ssh-port ${cliSshPort.trim()}`);
      }
      if (cliSshKey.trim()) {
        parts.push(`--ssh-key ${cliSshKey.trim()}`);
      }
    }
    if (cliCompareFile.trim()) {
      parts.push(`--compare ${cliCompareFile.trim()}`);
    }
    if (cliNoInteractive) {
      parts.push("--no-interactive");
    }
    return parts.join(" ");
  }, [cliTarget, cliMode, cliBoxMode, cliSshUser, cliSshPort, cliSshKey, cliCompareFile, cliNoInteractive]);

  function handleCopyCli() {
    navigator.clipboard?.writeText(generatedCliCommand).catch(() => {});
    setCopiedCmd(true);
    setTimeout(() => setCopiedCmd(false), 2000);
  }

  function exportSlug(r: AuditReport): string {
    return (r.meta.target || "audit").replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 48);
  }

  const scoreColor = (score: number) =>
    score >= 50
      ? "text-rose-300"
      : score >= 20
        ? "text-amber-300"
        : score >= 8
          ? "text-yellow-300"
          : "text-emerald-300";

  return (
    <div className="space-y-6">
      {/* Creative Glacier Banner Header & Real Capabilities Strip */}
      <section className="relative overflow-hidden rounded-2xl border border-sky-200/15 bg-[#091322]">
        <img
          src={winterAuditImg}
          alt="Qishgi muz kristallari"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover object-right opacity-55"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#07101E]/95 via-[#07101E]/82 to-[#07101E]/40"
        />
        <div className="relative z-10 p-6 sm:p-7 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-1.5 max-w-2xl">
            <div className="flex items-center gap-2 text-xs text-sky-200/90 font-medium">
              <ShieldAlert className="w-4 h-4 text-sky-200 shrink-0" />
              <span>Gibrid Server Xavfsizlik Auditi</span>
              <span className="text-sky-200/40">·</span>
              <span className="font-mono text-sky-100">v5.0</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-sky-50">
              Server Audit va Nmap Integratsiyasi
            </h1>
            <p className="text-xs sm:text-sm text-slate-200/85 leading-relaxed">
              Ruxsat etilgan serverlarda DNS, SSL/TLS, HTTP sarlavhalari, SSH KEXINIT va TCP portlarni real tekshiring yoki{" "}
              <span className="font-mono text-sky-100">server_audit_v5.py</span> JSON hisobotlarini import qiling.
            </p>
          </div>

          {/* Real engine capabilities (unboxed text separators) */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-200 bg-[#071120]/80 backdrop-blur-md border border-sky-200/18 rounded-xl px-4 py-2.5 shrink-0">
            {capabilities ? (
              <>
                <span className="text-sky-50 font-medium">
                  {capabilities.mode === "nmap-hybrid" ? "Nmap Hybrid" : "Native Hybrid (Node.js)"}
                </span>
                <span className="text-sky-200/35">·</span>
                <span>
                  Nmap:{" "}
                  <span className={capabilities.nmap ? "text-emerald-300 font-medium" : "text-amber-300 font-medium"}>
                    {capabilities.nmap ? "mavjud" : "yo‘q"}
                  </span>
                </span>
                <span className="text-sky-200/35">·</span>
                <span>
                  OpenSSL:{" "}
                  <span className={capabilities.openssl ? "text-emerald-300 font-medium" : "text-slate-400 font-medium"}>
                    {capabilities.openssl ? "mavjud" : "yo‘q"}
                  </span>
                </span>
                <span className="text-sky-200/35">·</span>
                <span>
                  Python3:{" "}
                  <span className={capabilities.python3 ? "text-emerald-300 font-medium" : "text-slate-400 font-medium"}>
                    {capabilities.python3 ? "mavjud" : "yo‘q"}
                  </span>
                </span>
              </>
            ) : capsError ? (
              <span className="text-amber-300">{capsError}</span>
            ) : (
              <span>Dvigatel imkoniyatlari tekshirilmoqda...</span>
            )}
          </div>
        </div>
      </section>

      {/* Sub-navigation segmented bar + Active Report Export */}
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="inline-flex flex-wrap gap-1 frost-panel rounded-xl p-1 w-fit">
          {(
            [
              { id: "scan", label: "Skan va Natijalar" },
              { id: "protocols", label: "Portlar va Protokollar" },
              { id: "import", label: `Import va Delta (${auditHistory.length})` },
              { id: "correlation", label: "Korrelyatsiya" },
              { id: "cli", label: "Nmap va CLI Ko‘prik" },
            ] as Array<{ id: AuditSubTab; label: string }>
          ).map((item) => {
            const active = subTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setSubTab(item.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? "bg-sky-300/18 text-sky-100 border border-sky-200/25"
                    : "text-slate-400 hover:text-slate-100 border border-transparent"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        {activeReport && (
          <div className="flex flex-wrap items-center gap-2">
            {auditHistory.length > 1 && (
              <select
                value={selectedIndex}
                onChange={(e) => setSelectedIndex(Number(e.target.value))}
                className="bg-[#0C192C]/85 border border-sky-200/18 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-sky-300/70 max-w-[230px]"
                aria-label="Hisobotni tanlash"
              >
                {auditHistory.map((r, idx) => (
                  <option key={`${r.meta.target}-${r.meta.generated_at}-${idx}`} value={idx}>
                    {r.meta.target} ({r.meta.total_risk_score})
                  </option>
                ))}
              </select>
            )}
            <button
              onClick={() =>
                triggerFileDownload(
                  `audit_v5_${exportSlug(activeReport)}.json`,
                  JSON.stringify(activeReport, null, 2),
                  "application/json"
                )
              }
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-sky-200/18 bg-[#0C192C]/80 hover:bg-sky-200/10 text-xs text-slate-200 cursor-pointer"
            >
              <FileJson className="w-3.5 h-3.5 text-sky-300" />
              JSON
            </button>
            <button
              onClick={() =>
                triggerFileDownload(
                  `audit_v5_${exportSlug(activeReport)}.txt`,
                  buildExportTxt(activeReport),
                  "text/plain;charset=utf-8"
                )
              }
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-sky-200/18 bg-[#0C192C]/80 hover:bg-sky-200/10 text-xs text-slate-200 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 text-slate-300" />
              TXT
            </button>
            <button
              onClick={() =>
                triggerFileDownload(
                  `audit_v5_${exportSlug(activeReport)}.html`,
                  buildExportHtml(activeReport),
                  "text/html;charset=utf-8"
                )
              }
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-sky-200/18 bg-[#0C192C]/80 hover:bg-sky-200/10 text-xs text-slate-200 cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5 text-emerald-300" />
              HTML
            </button>
          </div>
        )}
      </div>

      {/* Live Scan Form (always accessible on Scan tab) */}
      {subTab === "scan" && (
        <div className="space-y-6">
          {!authToken && (
            <div className="frost-panel border-amber-300/25 rounded-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2.5 text-amber-200">
                <Lock className="w-4 h-4 text-amber-300 shrink-0" />
                <span>
                  {authConfigured
                    ? "Faol skanerlash va AI tuzatish rejasi Admin paroli bilan himoyalangan."
                    : "Himoya faol: birinchi ishga tushirishda o‘zingizning Admin parolingizni o‘rnating."}
                </span>
              </div>
              <button
                type="button"
                onClick={onRequireAuth}
                className="px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-medium whitespace-nowrap self-start sm:self-auto cursor-pointer"
              >
                {authConfigured ? "Admin qulfini ochish" : "Admin parolini o‘rnatish"}
              </button>
            </div>
          )}

          <form
            onSubmit={handleRunAudit}
            className="frost-panel rounded-2xl p-5 space-y-4"
          >
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
              <div className="lg:col-span-6 space-y-1.5">
                <label className="text-xs font-medium text-slate-300 block">
                  Nishon (domen, URL yoki ochiq IP)
                </label>
                <input
                  type="text"
                  value={target}
                  onChange={(e) => setTarget(e.target.value)}
                  placeholder="Masalan: example.com yoki https://sizning-domeningiz.uz"
                  className="w-full bg-[#07101E]/80 border border-sky-200/18 focus:border-sky-300/70 rounded-lg px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none font-mono"
                />
              </div>

              <div className="lg:col-span-3 space-y-1.5">
                <label className="text-xs font-medium text-slate-300 block">Tekshiruv rejimi</label>
                <select
                  value={mode}
                  onChange={(e) => setMode(Number(e.target.value) as 1 | 2 | 3)}
                  className="w-full bg-[#07101E]/80 border border-sky-200/18 focus:border-sky-300/70 rounded-lg px-3 py-2.5 text-sm text-slate-100 focus:outline-none"
                >
                  <option value={1}>1 — Tez (asosiy portlar + web/DNS)</option>
                  <option value={2}>2 — Normal (keng portlar + TLS/SSH)</option>
                  <option value={3}>3 — To‘liq (43 xavfli port + chuqur)</option>
                </select>
              </div>

              <div className="lg:col-span-3">
                <button
                  type="submit"
                  disabled={scanning}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl frost-button-primary disabled:bg-slate-700 disabled:text-slate-400 text-sm font-semibold transition-colors cursor-pointer"
                >
                  {scanning ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      Tekshirilmoqda...
                    </>
                  ) : (
                    <>
                      <Play className="w-4 h-4" />
                      Auditni boshlash
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pt-1">
              <label className="inline-flex items-start gap-2.5 text-xs text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={authorized}
                  onChange={(e) => setAuthorized(e.target.checked)}
                  className="mt-0.5 rounded border-slate-600 bg-[#07101E]/80 accent-sky-500"
                />
                <span>
                  Faqat o‘z serverim yoki yozma ruxsat etilgan tizim ekanligini tasdiqlayman (SSRF/lokal IP bloklangan).
                </span>
              </label>

              <button
                type="button"
                onClick={() => setSubTab("import")}
                className="text-xs text-sky-300 hover:text-sky-300 whitespace-nowrap self-start sm:self-auto cursor-pointer"
              >
                JSON hisobot yuklash
              </button>
            </div>

            {scanning && (
              <div className="border-t border-sky-200/12 pt-3 flex items-center gap-3 text-xs text-sky-300">
                <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                <span>
                  Bosqich {scanStageIdx + 1}/{SCAN_STAGES.length}: {SCAN_STAGES[scanStageIdx]}
                </span>
              </div>
            )}

            {scanError && (
              <div className="border border-rose-400/25 bg-rose-500/10 rounded-lg px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-rose-200">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-300" />
                <span>{scanError}</span>
              </div>
            )}
          </form>

          {/* Active Report Results */}
          {!activeReport ? (
            <div className="frost-panel rounded-2xl p-10 text-center space-y-3">
              <ShieldAlert className="w-8 h-8 text-slate-500 mx-auto" />
              <h2 className="text-base font-medium text-slate-200">
                Hali birorta real audit hisoboti yo‘q
              </h2>
              <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
                Yuqorida ruxsat etilgan domen yoki ochiq IP kiriting va auditni boshlang, yoki{" "}
                <span className="font-mono text-slate-300">server_audit_v5.py</span> orqali yaratilgan JSON faylni
                import qiling.
              </p>
              <div className="flex items-center justify-center gap-3 pt-2">
                <button
                  onClick={() => setSubTab("import")}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-sky-200/18 bg-[#07101E]/80 hover:bg-sky-200/10 text-xs font-medium text-slate-200 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  JSON import qilish
                </button>
                <button
                  onClick={() => setSubTab("cli")}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-sky-200/18 bg-[#07101E]/80 hover:bg-sky-200/10 text-xs font-medium text-slate-200 cursor-pointer"
                >
                  <Terminal className="w-3.5 h-3.5" />
                  Nmap / CLI qo‘llanma
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Summary Meta Row */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  <span className="font-mono text-slate-100 font-medium">{activeReport.meta.target}</span>
                  <span className="text-slate-700">·</span>
                  <span className="font-mono">{activeReport.meta.ip}</span>
                  <span className="text-slate-700">·</span>
                  <span>Dvigatel: {activeReport.meta.engine || activeReport.meta.tool_version}</span>
                  {activeReport.meta.duration_ms ? (
                    <>
                      <span className="text-slate-700">·</span>
                      <span className="font-mono tabular-nums">
                        {(activeReport.meta.duration_ms / 1000).toFixed(1)}s
                      </span>
                    </>
                  ) : null}
                  {activeReport.meta.cdn && activeReport.meta.cdn.length > 0 && (
                    <>
                      <span className="text-slate-700">·</span>
                      <span className="text-sky-300">CDN: {activeReport.meta.cdn.join(", ")}</span>
                    </>
                  )}
                  {activeReport.meta.waf && activeReport.meta.waf.length > 0 && (
                    <>
                      <span className="text-slate-700">·</span>
                      <span className="text-emerald-300">WAF: {activeReport.meta.waf.join(", ")}</span>
                    </>
                  )}
                </div>
                <span className="font-mono text-[11px] text-slate-500">
                  {activeReport.meta.generated_at}
                </span>
              </div>

              {/* KPI Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
                <div className="frost-panel rounded-2xl p-4 space-y-1">
                  <div className="text-xs text-slate-400">Xavf Skori</div>
                  <div className={`text-2xl font-semibold font-mono tabular-nums ${scoreColor(activeReport.meta.total_risk_score)}`}>
                    {activeReport.meta.total_risk_score}
                  </div>
                </div>
                <div className="frost-panel rounded-2xl p-4 space-y-1">
                  <div className="text-xs text-slate-400">Topilmalar</div>
                  <div className="text-2xl font-semibold font-mono tabular-nums text-sky-50">
                    {activeReport.findings.length}
                  </div>
                </div>
                <div className="frost-panel rounded-2xl p-4 space-y-1">
                  <div className="text-xs text-slate-400">Ochiq Portlar</div>
                  <div className="text-2xl font-semibold font-mono tabular-nums text-sky-50">
                    {openPortCount}
                  </div>
                </div>
                <div className="frost-panel rounded-2xl p-4 space-y-1">
                  <div className="text-xs text-slate-400">Tashqi Qamrov</div>
                  <div className="text-2xl font-semibold font-mono tabular-nums text-sky-300">
                    {activeReport.meta.external_coverage_pct}%
                  </div>
                </div>
                <div className="frost-panel rounded-2xl p-4 space-y-1 col-span-2 lg:col-span-1">
                  <div className="text-xs text-slate-400">Ichki Qamrov</div>
                  <div className="text-2xl font-semibold font-mono tabular-nums text-slate-200">
                    {activeReport.meta.internal_coverage_pct !== null
                      ? `${activeReport.meta.internal_coverage_pct}%`
                      : "—"}
                  </div>
                </div>
              </div>

              {/* Action Bar: AI Remediation + Send High/Crit to ADDS */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    onClick={handleRequestAiPlan}
                    disabled={aiLoading}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-sky-200/18 text-xs font-medium text-slate-100 cursor-pointer disabled:opacity-60"
                  >
                    {aiLoading ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin text-sky-300" />
                    ) : (
                      <Lock className="w-3.5 h-3.5 text-sky-300" />
                    )}
                    {aiLoading ? "Reja tayyorlanmoqda..." : "AI Tuzatish Rejasi"}
                  </button>

                  {highOrCritCount > 0 && (
                    <button
                      onClick={() => onSendAllHighToAdds(activeReport)}
                      className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-amber-800/70 bg-amber-950/30 hover:bg-amber-950/50 text-xs font-medium text-amber-300 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Yuqori/Kritikni ADDS ga yuborish ({highOrCritCount})
                    </button>
                  )}
                </div>

                <button
                  onClick={onSwitchToAddsEvents}
                  className="text-xs text-slate-400 hover:text-sky-300 cursor-pointer"
                >
                  ADDS Hodisalar jurnalini ochish
                </button>
              </div>

              {aiError && (
                <div className="border border-rose-400/25 bg-rose-500/10 rounded-lg px-3.5 py-2.5 text-xs text-rose-200">
                  {aiError}
                </div>
              )}

              {aiPlan && aiPlanForKey === activeReportKey && (
                <div className="frost-panel border-sky-200/25 rounded-2xl p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2 border-b border-sky-200/12 pb-3">
                    <h3 className="text-sm font-semibold text-sky-300">
                      Ustuvor Tuzatish Rejasi va Honeypot Tavsiyasi
                    </h3>
                    <span className="text-[11px] font-mono text-slate-500">
                      {activeReport.meta.target}
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                    {aiPlan.executiveSummary}
                  </p>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <div className="text-xs font-medium text-amber-300">Darhol bajariladigan qadamlar</div>
                      <ul className="space-y-1.5 text-xs text-slate-300 list-disc pl-4 leading-relaxed">
                        {aiPlan.urgentActions.map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="space-y-2">
                      <div className="text-xs font-medium text-emerald-300">Tizimni kuchaytirish (Hardening)</div>
                      <ul className="space-y-1.5 text-xs text-slate-300 list-disc pl-4 leading-relaxed">
                        {aiPlan.hardeningTips.map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                  <div className="border-t border-sky-200/12 pt-3 text-xs text-slate-300 leading-relaxed">
                    <span className="text-sky-300 font-medium">Smart Honeypot tavsiyasi: </span>
                    {aiPlan.deceptionRecommendation}
                  </div>
                </div>
              )}

              {/* Findings Table + Filters */}
              <div className="frost-panel rounded-2xl overflow-hidden">
                <div className="p-4 border-b border-sky-200/12 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-sm font-semibold text-slate-100">
                    Topilmalar ({filteredFindings.length})
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Qidirish..."
                        className="bg-[#07101E]/80 border border-sky-200/18 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-sky-300/70 w-44"
                      />
                    </div>
                    <select
                      value={severityFilter}
                      onChange={(e) => setSeverityFilter(e.target.value as "" | AuditSeverity)}
                      className="bg-[#07101E]/80 border border-sky-200/18 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-sky-300/70"
                    >
                      <option value="">Barcha darajalar</option>
                      <option value="CRITICAL">CRITICAL</option>
                      <option value="HIGH">HIGH</option>
                      <option value="MEDIUM">MEDIUM</option>
                      <option value="LOW">LOW</option>
                      <option value="INFO">INFO</option>
                    </select>
                    <select
                      value={sourceFilter}
                      onChange={(e) => setSourceFilter(e.target.value)}
                      className="bg-[#07101E]/80 border border-sky-200/18 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-sky-300/70"
                    >
                      <option value="">Barcha manbalar</option>
                      {availableSources.map((src) => (
                        <option key={src} value={src}>
                          {src}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-sky-200/12 bg-[#091425]/85 text-slate-400">
                        <th className="py-2.5 px-4 font-medium">Daraja</th>
                        <th className="py-2.5 px-3 font-medium">Manba</th>
                        <th className="py-2.5 px-3 font-medium">Topilma va Dalil</th>
                        <th className="py-2.5 px-3 font-medium">Tavsiya</th>
                        <th className="py-2.5 px-4 font-medium text-right">Integratsiya</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-sky-200/10">
                      {filteredFindings.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-8 px-4 text-center text-slate-500">
                            Filtrga mos topilma topilmadi.
                          </td>
                        </tr>
                      ) : (
                        filteredFindings.map((fi, idx) => (
                          <tr key={`${fi.title}-${idx}`} className="hover:bg-sky-200/6 align-top">
                            <td className="py-3 px-4 font-mono font-semibold whitespace-nowrap">
                              <span className={SEVERITY_COLOR[fi.severity] || "text-slate-300"}>
                                {fi.severity}
                              </span>
                            </td>
                            <td className="py-3 px-3 text-slate-400 whitespace-nowrap">
                              <div>{fi.source}</div>
                              <div className="text-[11px] font-mono text-slate-500">{fi.category}</div>
                            </td>
                            <td className="py-3 px-3 min-w-[260px]">
                              <div className="font-medium text-slate-100">{fi.title}</div>
                              {fi.evidence && (
                                <div className="text-[11px] font-mono text-slate-400 mt-1 break-all">
                                  {fi.evidence}
                                </div>
                              )}
                              <div className="text-[11px] font-mono text-slate-500 mt-0.5">{fi.host}</div>
                            </td>
                            <td className="py-3 px-3 text-slate-300 min-w-[220px] leading-relaxed">
                              {fi.remediation}
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <button
                                onClick={() => onSendFindingToAdds(fi, activeReport)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-sky-200/18 bg-[#07101E]/80 hover:bg-sky-200/10 text-[11px] font-medium text-sky-300 cursor-pointer"
                              >
                                <Send className="w-3 h-3" />
                                ADDS ga
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Coverage notes if present */}
              {activeReport.meta.coverage_details &&
                activeReport.meta.coverage_details.external_notes.length > 0 && (
                  <div className="frost-panel rounded-2xl p-4 space-y-1.5">
                    <div className="text-xs font-medium text-slate-300">Tekshiruv eslatmalari va cheklovlar</div>
                    <div className="text-xs text-slate-400 leading-relaxed">
                      {activeReport.meta.coverage_details.external_notes.join(" · ")}
                    </div>
                  </div>
                )}
            </>
          )}
        </div>
      )}

      {/* Sub-tab 2: Ports & Protocols */}
      {subTab === "protocols" && (
        <div className="space-y-6">
          {!activeReport ? (
            <div className="frost-panel rounded-2xl p-8 text-center text-xs text-slate-400">
              Portlar va protokol tafsilotlarini ko‘rish uchun avval audit bajaring yoki JSON import qiling.
            </div>
          ) : (
            <>
              {/* Ports table */}
              <div className="frost-panel rounded-2xl overflow-hidden">
                <div className="p-4 border-b border-sky-200/12 flex items-center justify-between gap-3">
                  <div className="text-sm font-semibold text-slate-100">
                    TCP Portlar ({allPorts.length})
                  </div>
                  {activeReport.meta.firewall_probe && (
                    <div className="text-xs text-slate-400 font-mono tabular-nums">
                      Ochiq: {activeReport.meta.firewall_probe.open} · Yopiq:{" "}
                      {activeReport.meta.firewall_probe.closed} · Filtrlangan:{" "}
                      {activeReport.meta.firewall_probe.filtered}
                    </div>
                  )}
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-sky-200/12 bg-[#091425]/85 text-slate-400">
                        <th className="py-2.5 px-4 font-medium">Host</th>
                        <th className="py-2.5 px-3 font-medium">Port</th>
                        <th className="py-2.5 px-3 font-medium">Holat</th>
                        <th className="py-2.5 px-3 font-medium">Xizmat</th>
                        <th className="py-2.5 px-3 font-medium">Versiya / Banner</th>
                        <th className="py-2.5 px-3 font-medium">Xavf</th>
                        <th className="py-2.5 px-4 font-medium">Tavsiya</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-sky-200/10">
                      {allPorts.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-6 px-4 text-center text-slate-500">
                            Ochiq TCP portlar aniqlanmadi.
                          </td>
                        </tr>
                      ) : (
                        allPorts.map((p, idx) => (
                          <tr key={`${p.host}-${p.port}-${idx}`} className="hover:bg-sky-200/6">
                            <td className="py-2.5 px-4 font-mono text-slate-400">{p.host}</td>
                            <td className="py-2.5 px-3 font-mono font-semibold text-slate-100 tabular-nums">
                              {p.port}/{String(p.proto).toUpperCase()}
                            </td>
                            <td className="py-2.5 px-3 font-mono uppercase text-emerald-300">{p.state}</td>
                            <td className="py-2.5 px-3 text-slate-200">{p.service}</td>
                            <td className="py-2.5 px-3 font-mono text-[11px] text-slate-400 max-w-[240px] truncate">
                              {p.version || "—"}
                            </td>
                            <td className={`py-2.5 px-3 font-mono font-medium ${SEVERITY_COLOR[String(p.risk).toUpperCase()] || "text-slate-300"}`}>
                              {p.risk}
                            </td>
                            <td className="py-2.5 px-4 text-slate-300">{p.recommendation}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* DNS + Passive CDN/WAF + Rate Limit */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="frost-panel rounded-2xl p-5 space-y-3">
                  <div className="text-sm font-semibold text-slate-100">DNS Xavfsizlik Yozuvlari</div>
                  {activeReport.meta.dns && activeReport.meta.dns.checked ? (
                    <dl className="space-y-2 text-xs">
                      <div>
                        <dt className="text-slate-500">SPF</dt>
                        <dd className={`font-mono break-all mt-0.5 ${activeReport.meta.dns.spf ? "text-emerald-300" : "text-amber-300"}`}>
                          {activeReport.meta.dns.spf || "Topilmadi"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-slate-500">DMARC</dt>
                        <dd className={`font-mono break-all mt-0.5 ${activeReport.meta.dns.dmarc ? "text-emerald-300" : "text-amber-300"}`}>
                          {activeReport.meta.dns.dmarc || "Topilmadi"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-slate-500">CAA</dt>
                        <dd className="font-mono break-all mt-0.5 text-slate-300">
                          {activeReport.meta.dns.caa && activeReport.meta.dns.caa.length > 0
                            ? activeReport.meta.dns.caa.join(" · ")
                            : "Belgilanmagan"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-slate-500">MX</dt>
                        <dd className="font-mono break-all mt-0.5 text-slate-300">
                          {activeReport.meta.dns.mx.length > 0
                            ? activeReport.meta.dns.mx.join(" · ")
                            : "Yo‘q"}
                        </dd>
                      </div>
                    </dl>
                  ) : (
                    <div className="text-xs text-slate-500">
                      Domen ko‘rsatilmagani yoki import qilingan hisobotda DNS bo‘limi yo‘qligi sababli ma’lumot mavjud emas.
                    </div>
                  )}
                </div>

                <div className="frost-panel rounded-2xl p-5 space-y-3">
                  <div className="text-sm font-semibold text-slate-100">CDN / WAF va Rate-Limit</div>
                  <dl className="space-y-2.5 text-xs">
                    <div className="flex items-center justify-between gap-3">
                      <dt className="text-slate-500">Aniqlangan CDN</dt>
                      <dd className="font-mono text-slate-200 text-right">
                        {activeReport.meta.cdn && activeReport.meta.cdn.length > 0
                          ? activeReport.meta.cdn.join(", ")
                          : "Aniqlanmadi"}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <dt className="text-slate-500">Aniqlangan WAF</dt>
                      <dd className="font-mono text-slate-200 text-right">
                        {activeReport.meta.waf && activeReport.meta.waf.length > 0
                          ? activeReport.meta.waf.join(", ")
                          : "Aniqlanmadi"}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <dt className="text-slate-500">Rate-Limit sinovi</dt>
                      <dd className="font-mono text-right">
                        {activeReport.meta.rate_limit ? (
                          <span className={activeReport.meta.rate_limit.active ? "text-emerald-300" : "text-amber-300"}>
                            {activeReport.meta.rate_limit.active ? "Faol" : "Topilmadi"} (
                            {activeReport.meta.rate_limit.statuses.join(", ")})
                          </span>
                        ) : (
                          <span className="text-slate-500">Tekshirilmagan</span>
                        )}
                      </dd>
                    </div>
                  </dl>
                </div>
              </div>

              {/* SSL/TLS Results */}
              {activeReport.ssl_results && activeReport.ssl_results.length > 0 && (
                <div className="frost-panel rounded-2xl p-5 space-y-4">
                  <div className="text-sm font-semibold text-slate-100">SSL/TLS Sertifikat va Protokollar</div>
                  <div className="space-y-4">
                    {activeReport.ssl_results.map((ssl, idx) => (
                      <div key={idx} className="border border-sky-200/12 rounded-lg p-4 space-y-3 bg-[#07101E]/80/60">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-mono font-semibold text-slate-100">Port {ssl.port}</span>
                          <span className={ssl.verified ? "text-emerald-300 font-medium" : "text-rose-300 font-medium"}>
                            {ssl.verified ? "Sertifikat tasdiqlangan" : `Tasdiqlanmagan: ${ssl.verify_error}`}
                          </span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                          <div>
                            <div className="text-slate-500">Common Name (CN)</div>
                            <div className="font-mono text-slate-200 mt-0.5 break-all">{ssl.cn || "—"}</div>
                          </div>
                          <div>
                            <div className="text-slate-500">Issuer</div>
                            <div className="font-mono text-slate-200 mt-0.5 break-all">{ssl.issuer || "—"}</div>
                          </div>
                          <div>
                            <div className="text-slate-500">Qolgan kunlar</div>
                            <div className={`font-mono tabular-nums mt-0.5 ${ssl.days_left !== null && ssl.days_left < 15 ? "text-amber-300" : "text-emerald-300"}`}>
                              {ssl.days_left !== null ? `${ssl.days_left} kun` : "—"}
                            </div>
                          </div>
                          <div>
                            <div className="text-slate-500">Protokol / Shifr</div>
                            <div className="font-mono text-slate-200 mt-0.5 break-all">
                              {ssl.protocol} · {ssl.cipher}
                            </div>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono pt-1 border-t border-sky-200/12/80">
                          {Object.entries(ssl.tls_versions).map(([ver, ok]) => {
                            const isLegacy = ver === "TLSv1" || ver === "TLSv1.1";
                            const color =
                              ok === null
                                ? "text-slate-500"
                                : ok
                                  ? isLegacy
                                    ? "text-rose-300"
                                    : "text-emerald-300"
                                  : isLegacy
                                    ? "text-emerald-300"
                                    : "text-slate-500";
                            return (
                              <span key={ver} className={color}>
                                {ver}: {ok === null ? "—" : ok ? "yoqilgan" : "yopiq"}
                              </span>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* HTTP Results */}
              {activeReport.http_results && activeReport.http_results.length > 0 && (
                <div className="frost-panel rounded-2xl p-5 space-y-4">
                  <div className="text-sm font-semibold text-slate-100">HTTP Xavfsizlik Sarlavhalari va Cookie</div>
                  <div className="space-y-4">
                    {activeReport.http_results.map((h, idx) => (
                      <div key={idx} className="border border-sky-200/12 rounded-lg p-4 space-y-3 bg-[#07101E]/80/60 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono text-sky-300 break-all">{h.url}</span>
                          <span className="font-mono text-slate-300">
                            HTTP {h.status}
                            {h.redirect_to_https !== null &&
                              ` · HTTPS redirect: ${h.redirect_to_https ? "bor" : "yo‘q"}`}
                            {h.cors_issue ? " · CORS xatosi!" : ""}
                          </span>
                        </div>
                        {h.missing.length > 0 && (
                          <div className="space-y-1">
                            <div className="text-amber-300 font-medium">Yetishmayotgan sarlavhalar:</div>
                            <div className="text-slate-300 font-mono leading-relaxed">
                              {h.missing.map((m) => `${m.label} (${m.severity})`).join(" · ")}
                            </div>
                          </div>
                        )}
                        {h.cookie_issues.length > 0 && (
                          <div className="space-y-1">
                            <div className="text-orange-300 font-medium">Cookie muammolari:</div>
                            <ul className="list-disc pl-4 text-slate-300 space-y-0.5 font-mono">
                              {h.cookie_issues.map((ci, i) => (
                                <li key={i}>{ci}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                        {Object.keys(h.present).length > 0 && (
                          <div className="space-y-1 border-t border-sky-200/12/80 pt-2">
                            <div className="text-emerald-300 font-medium">Mavjud sarlavhalar:</div>
                            <div className="text-slate-400 font-mono break-all">
                              {Object.keys(h.present).join(" · ")}
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* SSH KEXINIT Results */}
              {activeReport.ssh_results && activeReport.ssh_results.length > 0 && (
                <div className="frost-panel rounded-2xl p-5 space-y-4">
                  <div className="text-sm font-semibold text-slate-100">SSH KEXINIT Kriptografik Tahlil</div>
                  <div className="space-y-4">
                    {activeReport.ssh_results.map((ssh, idx) => (
                      <div key={idx} className="border border-sky-200/12 rounded-lg p-4 space-y-2.5 bg-[#07101E]/80/60 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono font-semibold text-slate-100">
                            Port {ssh.port} · {ssh.banner || "SSH"}
                          </span>
                          <span className={ssh.weak_items.length > 0 ? "text-amber-300 font-medium" : "text-emerald-300 font-medium"}>
                            {ssh.weak_items.length > 0
                              ? `${ssh.weak_items.length} ta zaif algoritm`
                              : "Kuchli algoritmlar"}
                          </span>
                        </div>
                        {ssh.weak_items.length > 0 && (
                          <div className="text-rose-200 font-mono break-all">
                            Zaif: {ssh.weak_items.join(" · ")}
                          </div>
                        )}
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-[11px] font-mono text-slate-400">
                          <div>
                            <div className="text-slate-500">KEX</div>
                            <div className="break-all">{ssh.kex.join(", ") || "—"}</div>
                          </div>
                          <div>
                            <div className="text-slate-500">Host Keys</div>
                            <div className="break-all">{ssh.host_keys.join(", ") || "—"}</div>
                          </div>
                          <div>
                            <div className="text-slate-500">Ciphers (S→C)</div>
                            <div className="break-all">{ssh.ciphers_s2c.join(", ") || "—"}</div>
                          </div>
                          <div>
                            <div className="text-slate-500">MACs (S→C)</div>
                            <div className="break-all">{ssh.macs_s2c.join(", ") || "—"}</div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Sub-tab 3: Import & Delta Compare */}
      {subTab === "import" && (
        <div className="space-y-6">
          {/* Dropzone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              const f = e.dataTransfer.files?.[0] ?? null;
              void handleImportFile(f);
            }}
            className={`bg-[#0C192C]/80 border-2 border-dashed rounded-xl p-8 text-center space-y-3 transition-colors ${
              dragActive ? "border-sky-400 bg-sky-950/20" : "border-sky-200/18"
            }`}
          >
            <Upload className="w-7 h-7 text-sky-300 mx-auto" />
            <div className="space-y-1">
              <div className="text-sm font-medium text-slate-100">
                <span className="font-mono">audit_v5_*.json</span> hisobotini yuklang
              </div>
              <p className="text-xs text-slate-400">
                Faylni shu yerga tashlang yoki tanlang — <span className="font-mono">server_audit_v5.py</span> black-box va white-box natijalari to‘liq qo‘llab-quvvatlanadi.
              </p>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null;
                void handleImportFile(f);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-4 py-2 rounded-xl frost-button-primary text-xs font-semibold cursor-pointer"
            >
              JSON fayl tanlash
            </button>
            {importError && <div className="text-xs text-rose-300 pt-1">{importError}</div>}
            {importSuccess && <div className="text-xs text-emerald-300 pt-1">{importSuccess}</div>}
          </div>

          {/* Saved History List */}
          <div className="frost-panel rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-sky-200/12 text-sm font-semibold text-slate-100">
              Saqlangan hisobotlar tarixi ({auditHistory.length})
            </div>
            {auditHistory.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                Tarix bo‘sh. Real skan bajaring yoki JSON hisobot yuklang.
              </div>
            ) : (
              <div className="divide-y divide-sky-200/10">
                {auditHistory.map((r, idx) => (
                  <div
                    key={`${r.meta.target}-${r.meta.generated_at}-${idx}`}
                    className={`px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs ${
                      idx === selectedIndex ? "bg-sky-950/25" : "hover:bg-sky-200/6"
                    }`}
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="font-mono font-medium text-slate-100">
                        {r.meta.target}{" "}
                        <span className="text-slate-500">({r.meta.ip})</span>
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {r.meta.generated_at} · {r.meta.engine || r.meta.tool_version} · {r.findings.length} topilma
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className={`font-mono font-semibold tabular-nums ${scoreColor(r.meta.total_risk_score)}`}>
                        Skor: {r.meta.total_risk_score}
                      </span>
                      <button
                        onClick={() => {
                          setSelectedIndex(idx);
                          setSubTab("scan");
                        }}
                        className="px-2.5 py-1.5 rounded-md border border-sky-200/18 bg-[#07101E]/80 hover:bg-sky-200/10 text-slate-200 cursor-pointer"
                      >
                        Ochish
                      </button>
                      <button
                        onClick={() => onDeleteReport(idx)}
                        className="p-1.5 rounded-md text-slate-500 hover:text-rose-300 cursor-pointer"
                        aria-label="Hisobotni o‘chirish"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Delta Comparison */}
          <div className="frost-panel rounded-2xl p-5 space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
              <ArrowRightLeft className="w-4 h-4 text-sky-300" />
              <span>Delta Taqqoslash (--compare)</span>
            </div>

            {auditHistory.length < 2 ? (
              <div className="text-xs text-slate-400">
                Taqqoslash uchun kamida 2 ta audit hisoboti (eski va yangi) bo‘lishi kerak.
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <label className="space-y-1">
                    <span className="text-slate-400 block">A — Eski hisobot</span>
                    <select
                      value={deltaOldIdx}
                      onChange={(e) => setDeltaOldIdx(Number(e.target.value))}
                      className="w-full bg-[#07101E]/80 border border-sky-200/18 rounded-lg px-3 py-2 text-slate-200"
                    >
                      {auditHistory.map((r, idx) => (
                        <option key={idx} value={idx}>
                          {r.meta.target} · {r.meta.generated_at} (Skor {r.meta.total_risk_score})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400 block">B — Yangi hisobot</span>
                    <select
                      value={deltaNewIdx}
                      onChange={(e) => setDeltaNewIdx(Number(e.target.value))}
                      className="w-full bg-[#07101E]/80 border border-sky-200/18 rounded-lg px-3 py-2 text-slate-200"
                    >
                      {auditHistory.map((r, idx) => (
                        <option key={idx} value={idx}>
                          {r.meta.target} · {r.meta.generated_at} (Skor {r.meta.total_risk_score})
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {deltaResult && (
                  <div className="space-y-4 pt-2 border-t border-sky-200/12">
                    <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
                      <div className="bg-[#07101E]/80 border border-sky-200/12 rounded-lg p-3">
                        <div className="text-slate-500">Skor o‘zgarishi</div>
                        <div
                          className={`text-xl font-mono font-semibold tabular-nums mt-0.5 ${
                            deltaResult.scoreDelta > 0
                              ? "text-rose-300"
                              : deltaResult.scoreDelta < 0
                                ? "text-emerald-300"
                                : "text-slate-300"
                          }`}
                        >
                          {deltaResult.scoreDelta > 0 ? `+${deltaResult.scoreDelta}` : deltaResult.scoreDelta}
                        </div>
                      </div>
                      <div className="bg-[#07101E]/80 border border-sky-200/12 rounded-lg p-3">
                        <div className="text-slate-500">Yangi portlar</div>
                        <div className="text-xl font-mono font-semibold tabular-nums text-amber-300 mt-0.5">
                          +{deltaResult.addedPorts.length}
                        </div>
                      </div>
                      <div className="bg-[#07101E]/80 border border-sky-200/12 rounded-lg p-3">
                        <div className="text-slate-500">Yopilgan portlar</div>
                        <div className="text-xl font-mono font-semibold tabular-nums text-emerald-300 mt-0.5">
                          -{deltaResult.closedPorts.length}
                        </div>
                      </div>
                      <div className="bg-[#07101E]/80 border border-sky-200/12 rounded-lg p-3">
                        <div className="text-slate-500">Yangi topilmalar</div>
                        <div className="text-xl font-mono font-semibold tabular-nums text-rose-300 mt-0.5">
                          +{deltaResult.addedFindings.length}
                        </div>
                      </div>
                      <div className="bg-[#07101E]/80 border border-sky-200/12 rounded-lg p-3">
                        <div className="text-slate-500">Tuzatilgan</div>
                        <div className="text-xl font-mono font-semibold tabular-nums text-emerald-300 mt-0.5">
                          {deltaResult.fixedFindings.length}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
                      <div className="space-y-1.5">
                        <div className="font-medium text-rose-200">Yangi qo‘shilgan muammolar / portlar</div>
                        {deltaResult.addedPorts.length === 0 && deltaResult.addedFindings.length === 0 ? (
                          <div className="text-slate-500">Yangi xavf qo‘shilmagan.</div>
                        ) : (
                          <ul className="space-y-1 font-mono text-slate-300">
                            {deltaResult.addedPorts.map((p) => (
                              <li key={p}>+ Port {p}</li>
                            ))}
                            {deltaResult.addedFindings.map((f, i) => (
                              <li key={i}>
                                + [{f.severity}] {f.title}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                      <div className="space-y-1.5">
                        <div className="font-medium text-emerald-300">Yopilgan portlar va tuzatilgan topilmalar</div>
                        {deltaResult.closedPorts.length === 0 && deltaResult.fixedFindings.length === 0 ? (
                          <div className="text-slate-500">O‘zgarish yo‘q.</div>
                        ) : (
                          <ul className="space-y-1 font-mono text-slate-300">
                            {deltaResult.closedPorts.map((p) => (
                              <li key={p}>- Port {p}</li>
                            ))}
                            {deltaResult.fixedFindings.map((f, i) => (
                              <li key={i}>
                                - [{f.severity}] {f.title}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* Sub-tab 4: White-box Correlation */}
      {subTab === "correlation" && (
        <div className="frost-panel rounded-2xl overflow-hidden">
          <div className="p-4 border-b border-sky-200/12 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
              <HardDrive className="w-4 h-4 text-sky-300" />
              <span>Tashqi ↔ Ichki Korrelyatsiya (White-box)</span>
            </div>
            {activeReport && activeReport.meta.internal_coverage_pct !== null && (
              <span className="font-mono text-xs text-emerald-300 tabular-nums">
                Ichki qamrov: {activeReport.meta.internal_coverage_pct}%
              </span>
            )}
          </div>

          {activeReport && activeReport.correlation.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-sky-200/12 bg-[#091425]/85 text-slate-400">
                    <th className="py-2.5 px-4 font-medium">Port</th>
                    <th className="py-2.5 px-3 font-medium">Ichki Bind</th>
                    <th className="py-2.5 px-3 font-medium">Tashqi Holat</th>
                    <th className="py-2.5 px-4 font-medium">Tahlil</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-sky-200/10">
                  {activeReport.correlation.map((row, idx) => (
                    <tr key={`${row.port}-${idx}`} className="hover:bg-sky-200/6">
                      <td className="py-3 px-4 font-mono font-semibold text-slate-100">{row.port}</td>
                      <td className="py-3 px-3 font-mono text-slate-300">{row.internal_bind}</td>
                      <td className="py-3 px-3 font-mono text-sky-300">{row.external_state}</td>
                      <td className="py-3 px-4 text-slate-300 leading-relaxed">{row.analysis}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-8 space-y-3 text-xs text-slate-400 leading-relaxed">
              <div className="text-sm font-medium text-slate-200">
                White-box korrelyatsiya ma’lumoti ulanmagan
              </div>
              <p>
                Bu hisobot faqat tashqi (Black-box / Grey-box) tekshiruvdan iborat. Server ichidagi{" "}
                <span className="font-mono text-slate-300">ss -tulpn</span>,{" "}
                <span className="font-mono text-slate-300">UFW/firewall</span> va{" "}
                <span className="font-mono text-slate-300">sshd_config</span> ma’lumotlarini tashqi ochiq portlar
                bilan solishtirish uchun <span className="font-mono text-slate-300">server_audit_v5.py</span> ni{" "}
                <span className="font-mono text-sky-300">--local</span> yoki{" "}
                <span className="font-mono text-sky-300">--ssh</span> bilan ishga tushiring va chiqqan JSON faylni
                «Import va Delta» bo‘limiga yuklang.
              </p>
              <button
                onClick={() => setSubTab("cli")}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-sky-200/18 bg-[#07101E]/80 hover:bg-sky-200/10 text-xs font-medium text-slate-200 cursor-pointer"
              >
                <Terminal className="w-3.5 h-3.5 text-sky-300" />
                Buyruq konstruktorini ochish
              </button>
            </div>
          )}
        </div>
      )}

      {/* Sub-tab 5: Nmap & CLI Bridge */}
      {subTab === "cli" && (
        <div className="space-y-6">
          <div className="frost-panel rounded-2xl p-5 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-sky-200/12 pb-4">
              <div className="space-y-1">
                <h2 className="text-sm font-semibold text-slate-100">
                  Nmap va <span className="font-mono">server_audit_v5.py</span> CLI Ko‘prik
                </h2>
                <p className="text-xs text-slate-400">
                  Lokal Linux serverda Nmap va SSH/Local White-box auditni ishga tushiring, so‘ng JSON hisobotni shu panelga import qiling.
                </p>
              </div>
              <a
                href="/assets/aistudio/server_audit_v5_0db1a431.py"
                download="server_audit_v5.py"
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl frost-button-primary text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                server_audit_v5.py yuklab olish
              </a>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <label className="space-y-1.5">
                <span className="text-slate-400 block">Nishon (-t)</span>
                <input
                  type="text"
                  value={cliTarget}
                  onChange={(e) => setCliTarget(e.target.value)}
                  className="w-full bg-[#07101E]/80 border border-sky-200/18 rounded-lg px-3 py-2 font-mono text-slate-200 focus:outline-none focus:border-sky-300/70"
                />
              </label>

              <label className="space-y-1.5">
                <span className="text-slate-400 block">Skan rejimi (-m)</span>
                <select
                  value={cliMode}
                  onChange={(e) => setCliMode(Number(e.target.value) as 1 | 2 | 3)}
                  className="w-full bg-[#07101E]/80 border border-sky-200/18 rounded-lg px-3 py-2 text-slate-200 focus:outline-none focus:border-sky-300/70"
                >
                  <option value={1}>1 — Tez</option>
                  <option value={2}>2 — Normal</option>
                  <option value={3}>3 — To‘liq (Nmap + chuqur)</option>
                </select>
              </label>

              <label className="space-y-1.5">
                <span className="text-slate-400 block">Audit turi</span>
                <select
                  value={cliBoxMode}
                  onChange={(e) => setCliBoxMode(e.target.value as "black" | "local" | "ssh")}
                  className="w-full bg-[#07101E]/80 border border-sky-200/18 rounded-lg px-3 py-2 text-slate-200 focus:outline-none focus:border-sky-300/70"
                >
                  <option value="black">Faqat tashqi (Black-box)</option>
                  <option value="local">Mahalliy server (--local)</option>
                  <option value="ssh">Masofaviy SSH (--ssh)</option>
                </select>
              </label>
            </div>

            {cliBoxMode === "ssh" && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                <label className="space-y-1.5">
                  <span className="text-slate-400 block">SSH foydalanuvchi</span>
                  <input
                    type="text"
                    value={cliSshUser}
                    onChange={(e) => setCliSshUser(e.target.value)}
                    className="w-full bg-[#07101E]/80 border border-sky-200/18 rounded-lg px-3 py-2 font-mono text-slate-200"
                  />
                </label>
                <label className="space-y-1.5">
                  <span className="text-slate-400 block">SSH port</span>
                  <input
                    type="text"
                    value={cliSshPort}
                    onChange={(e) => setCliSshPort(e.target.value)}
                    className="w-full bg-[#07101E]/80 border border-sky-200/18 rounded-lg px-3 py-2 font-mono text-slate-200"
                  />
                </label>
                <label className="space-y-1.5">
                  <span className="text-slate-400 block">SSH kalit yo‘li</span>
                  <input
                    type="text"
                    value={cliSshKey}
                    onChange={(e) => setCliSshKey(e.target.value)}
                    className="w-full bg-[#07101E]/80 border border-sky-200/18 rounded-lg px-3 py-2 font-mono text-slate-200"
                  />
                </label>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs items-end">
              <label className="space-y-1.5">
                <span className="text-slate-400 block">Oldingi hisobot bilan solishtirish (--compare, ixtiyoriy)</span>
                <input
                  type="text"
                  value={cliCompareFile}
                  onChange={(e) => setCliCompareFile(e.target.value)}
                  placeholder="Masalan: audit_v5_old.json"
                  className="w-full bg-[#07101E]/80 border border-sky-200/18 rounded-lg px-3 py-2 font-mono text-slate-200 placeholder:text-slate-600"
                />
              </label>

              <label className="inline-flex items-center gap-2 text-slate-300 pb-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cliNoInteractive}
                  onChange={(e) => setCliNoInteractive(e.target.checked)}
                  className="rounded border-slate-600 bg-[#07101E]/80 accent-sky-500"
                />
                <span>Interaktiv savollarsiz (--no-interactive)</span>
              </label>
            </div>

            <div className="bg-[#07101E]/80 border border-sky-200/12 rounded-lg p-4 flex items-center justify-between gap-3">
              <code className="font-mono text-xs text-emerald-300 break-all">{generatedCliCommand}</code>
              <button
                type="button"
                onClick={handleCopyCli}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-sky-200/18 bg-[#0C192C]/80 hover:bg-sky-200/10 text-xs text-slate-200 shrink-0 cursor-pointer"
              >
                {copiedCmd ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedCmd ? "Nusxalandi" : "Nusxalash"}
              </button>
            </div>

            <div className="text-xs text-slate-400 space-y-1.5 border-t border-sky-200/12 pt-4 leading-relaxed">
              <div className="font-medium text-slate-200">Lokal Nmap tayyorlash (Ubuntu/Debian):</div>
              <div className="font-mono text-slate-300 bg-[#07101E]/80 border border-sky-200/12 rounded-lg px-3 py-2">
                sudo apt install -y nmap openssl dnsutils && pip3 install python-nmap
              </div>
              <p>
                Ushbu ilovani Nmap o‘rnatilgan o‘z serveringizda ishga tushirsangiz, backend avtomatik ravishda{" "}
                <span className="font-mono text-sky-300">nmap-hybrid</span> rejimiga o‘tadi.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
