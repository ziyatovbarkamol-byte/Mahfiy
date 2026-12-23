import type {
  AuditDeltaResult,
  AuditFinding,
  AuditReport,
  SecurityEvent,
} from "../types";
import { nowTimeLabel } from "../engine/simulator";

const ALLOWED_SEVERITIES = new Set(["CRITICAL", "HIGH", "MEDIUM", "LOW", "INFO"]);

function stripDangerousKeys<T>(val: T, depth = 0): T {
  if (depth > 6 || val === null || typeof val !== "object") return val;
  if (Array.isArray(val)) {
    return val.map((item) => stripDangerousKeys(item, depth + 1)) as unknown as T;
  }
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
    if (k === "__proto__" || k === "constructor" || k === "prototype") continue;
    clean[k] = stripDangerousKeys(v, depth + 1);
  }
  return clean as T;
}

function clampStr(v: unknown, max = 500, fallback = ""): string {
  return typeof v === "string" ? v.slice(0, max) : fallback;
}

export function validateImportedAuditJson(raw: unknown): AuditReport {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("JSON fayl noto‘g‘ri tuzilgan.");
  }
  const safeRaw = stripDangerousKeys(raw) as Partial<AuditReport>;
  if (!safeRaw.meta || typeof safeRaw.meta !== "object") {
    throw new Error("Hisobotda 'meta' bo‘limi topilmadi. server_audit_v5.py JSON faylini yuklang.");
  }
  if (!Array.isArray(safeRaw.hosts) || !Array.isArray(safeRaw.findings)) {
    throw new Error("Hisobotda 'hosts' yoki 'findings' ro‘yxati topilmadi.");
  }

  const hosts = safeRaw.hosts.slice(0, 50).map((h) => ({
    ip: clampStr(h?.ip, 64, "—"),
    os: clampStr(h?.os, 120, "—"),
    ports: Array.isArray(h?.ports)
      ? h.ports.slice(0, 500).map((p) => ({
          port: Math.max(0, Math.min(65535, Number(p?.port) || 0)),
          proto: clampStr(p?.proto, 12, "tcp"),
          state: clampStr(p?.state, 24, "unknown"),
          service: clampStr(p?.service, 80, "unknown"),
          version: clampStr(p?.version, 200, "—"),
          risk: ALLOWED_SEVERITIES.has(String(p?.risk).toUpperCase())
            ? String(p.risk).toUpperCase()
            : "INFO",
          score: Number.isFinite(Number(p?.score)) ? Math.max(0, Math.min(100, Number(p.score))) : 0,
          recommendation: clampStr(p?.recommendation, 300, ""),
        }))
      : [],
    host_port_score: Number.isFinite(Number(h?.host_port_score)) ? Number(h.host_port_score) : 0,
  }));

  const findings = safeRaw.findings.slice(0, 1000).map((f) => ({
    severity: (ALLOWED_SEVERITIES.has(String(f?.severity).toUpperCase())
      ? String(f.severity).toUpperCase()
      : "INFO") as AuditReport["findings"][number]["severity"],
    category: clampStr(f?.category, 80, "General"),
    source: clampStr(f?.source, 40, "black-box"),
    host: clampStr(f?.host, 120, "—"),
    title: clampStr(f?.title, 260, "Topilma"),
    evidence: clampStr(f?.evidence, 600, ""),
    remediation: clampStr(f?.remediation, 500, ""),
    score: Number.isFinite(Number(f?.score)) ? Math.max(0, Math.min(100, Number(f.score))) : 0,
  }));

  const correlation = Array.isArray(safeRaw.correlation)
    ? safeRaw.correlation.slice(0, 500).map((c) => ({
        port: clampStr(c?.port, 32, ""),
        internal_bind: clampStr(c?.internal_bind, 80, ""),
        external_state: clampStr(c?.external_state, 60, ""),
        analysis: clampStr(c?.analysis, 400, ""),
      }))
    : [];

  return {
    meta: {
      tool_version: clampStr(safeRaw.meta.tool_version, 40, "5.0-imported"),
      engine: "imported-json",
      target: clampStr(safeRaw.meta.target || safeRaw.meta.ip, 253, "Noma’lum nishon"),
      ip: clampStr(safeRaw.meta.ip, 64, "—"),
      domain: safeRaw.meta.domain ? clampStr(safeRaw.meta.domain, 253) : null,
      generated_at: clampStr(safeRaw.meta.generated_at, 64, new Date().toISOString()),
      total_risk_score: Number.isFinite(Number(safeRaw.meta.total_risk_score))
        ? Math.max(0, Number(safeRaw.meta.total_risk_score))
        : 0,
      external_coverage_pct: Number.isFinite(Number(safeRaw.meta.external_coverage_pct))
        ? Math.max(0, Math.min(100, Number(safeRaw.meta.external_coverage_pct)))
        : 100,
      internal_coverage_pct:
        typeof safeRaw.meta.internal_coverage_pct === "number" &&
        Number.isFinite(safeRaw.meta.internal_coverage_pct)
          ? Math.max(0, Math.min(100, safeRaw.meta.internal_coverage_pct))
          : null,
      coverage_details: safeRaw.meta.coverage_details,
      cdn: Array.isArray(safeRaw.meta.cdn) ? safeRaw.meta.cdn.slice(0, 20).map((s) => clampStr(s, 60)) : [],
      waf: Array.isArray(safeRaw.meta.waf) ? safeRaw.meta.waf.slice(0, 20).map((s) => clampStr(s, 60)) : [],
      dns: safeRaw.meta.dns,
      firewall_probe: safeRaw.meta.firewall_probe,
      rate_limit: safeRaw.meta.rate_limit,
    },
    hosts,
    correlation,
    findings,
    ssl_results: Array.isArray(safeRaw.ssl_results) ? safeRaw.ssl_results.slice(0, 20) : undefined,
    ssh_results: Array.isArray(safeRaw.ssh_results) ? safeRaw.ssh_results.slice(0, 20) : undefined,
    http_results: Array.isArray(safeRaw.http_results) ? safeRaw.http_results.slice(0, 20) : undefined,
  };
}

export function computeAuditDelta(oldReport: AuditReport, newReport: AuditReport): AuditDeltaResult {
  const portSet = (r: AuditReport) => {
    const s = new Set<string>();
    for (const h of r.hosts || []) {
      for (const p of h.ports || []) {
        if (String(p.state).toLowerCase() === "open") {
          s.add(`${h.ip}:${p.port}/${String(p.proto).toUpperCase()}`);
        }
      }
    }
    return s;
  };

  const oldPorts = portSet(oldReport);
  const newPorts = portSet(newReport);

  const addedPorts = Array.from(newPorts).filter((p) => !oldPorts.has(p)).sort();
  const closedPorts = Array.from(oldPorts).filter((p) => !newPorts.has(p)).sort();

  const oldTitles = new Set((oldReport.findings || []).map((f) => f.title));
  const newTitles = new Set((newReport.findings || []).map((f) => f.title));

  const addedFindings = (newReport.findings || []).filter((f) => !oldTitles.has(f.title));
  const fixedFindings = (oldReport.findings || []).filter((f) => !newTitles.has(f.title));

  return {
    scoreDelta: (newReport.meta.total_risk_score || 0) - (oldReport.meta.total_risk_score || 0),
    addedPorts,
    closedPorts,
    addedFindings,
    fixedFindings,
  };
}

function escapeHtml(text: string): string {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function buildExportTxt(report: AuditReport): string {
  const lines = [
    "SERVER HYBRID SECURITY AUDIT v5.0",
    "=".repeat(64),
    `Nishon:        ${report.meta.target} (${report.meta.ip})`,
    `Sana:          ${report.meta.generated_at}`,
    `Dvigatel:      ${report.meta.engine || report.meta.tool_version}`,
    `Xavf skori:    ${report.meta.total_risk_score}`,
    `Tashqi qamrov: ${report.meta.external_coverage_pct}%`,
    `Ichki qamrov:  ${report.meta.internal_coverage_pct !== null ? `${report.meta.internal_coverage_pct}%` : "Ishlatilmadi"}`,
    "",
    "TOPILMALAR:",
    "-".repeat(48),
  ];

  for (const fi of report.findings) {
    lines.push(`[${fi.severity}] (${fi.source}) ${fi.host} — ${fi.title}`);
    if (fi.evidence) lines.push(`  Dalil:  ${fi.evidence}`);
    if (fi.remediation) lines.push(`  Yechim: ${fi.remediation}`);
  }
  return lines.join("\n");
}

export function buildExportHtml(report: AuditReport): string {
  const m = report.meta;
  const score = m.total_risk_score;
  const scoreCol = score >= 50 ? "#ef4444" : score >= 20 ? "#f59e0b" : score >= 8 ? "#eab308" : "#22c55e";

  const findingsRows = report.findings
    .map((fi) => {
      const col =
        fi.severity === "CRITICAL"
          ? "#ef4444"
          : fi.severity === "HIGH"
            ? "#f97316"
            : fi.severity === "MEDIUM"
              ? "#06b6d4"
              : fi.severity === "LOW"
                ? "#22c55e"
                : "#94a3b8";
      return `<tr data-sev="${escapeHtml(fi.severity)}">
        <td style="color:${col};font-weight:bold">${escapeHtml(fi.severity)}</td>
        <td>${escapeHtml(fi.source)}</td>
        <td>${escapeHtml(fi.category)}</td>
        <td>${escapeHtml(fi.host)}</td>
        <td><b>${escapeHtml(fi.title)}</b><br><small style="color:#94a3b8">${escapeHtml(fi.evidence)}</small></td>
        <td>${escapeHtml(fi.remediation)}</td>
      </tr>`;
    })
    .join("\n");

  const portsRows = report.hosts
    .flatMap((h) =>
      h.ports.map(
        (p) =>
          `<tr><td>${escapeHtml(h.ip)}</td><td><b>${p.port}</b></td><td>${escapeHtml(String(p.proto).toUpperCase())}</td><td>${escapeHtml(String(p.state).toUpperCase())}</td><td>${escapeHtml(p.service)}</td><td>${escapeHtml(p.version)}</td><td>${escapeHtml(p.risk)}</td><td>${escapeHtml(p.recommendation)}</td></tr>`
      )
    )
    .join("\n");

  const corrRows = (report.correlation || [])
    .map(
      (c) =>
        `<tr><td>${escapeHtml(c.port)}</td><td>${escapeHtml(c.internal_bind)}</td><td>${escapeHtml(c.external_state)}</td><td>${escapeHtml(c.analysis)}</td></tr>`
    )
    .join("\n");

  return `<!DOCTYPE html>
<html lang="uz"><head><meta charset="UTF-8"><title>Hybrid Audit v5 — ${escapeHtml(m.target)}</title>
<style>
body{font-family:system-ui,-apple-system,sans-serif;background:#0b1120;color:#e2e8f0;margin:0;padding:24px}
h1,h2{color:#38bdf8}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px;margin:16px 0}
.card{background:#111827;border:1px solid #1e293b;border-radius:8px;padding:14px}.val{font-size:1.6em;font-weight:700;margin-top:4px}
table{width:100%;border-collapse:collapse;margin-top:10px;font-size:.88em}
th{background:#111827;color:#7dd3fc;padding:8px;text-align:left;border:1px solid #1e293b}
td{padding:7px 8px;border:1px solid #1e293b;vertical-align:top}
input,select{background:#111827;color:#e2e8f0;border:1px solid #334155;padding:6px 10px;border-radius:6px;margin-right:8px}
</style></head><body>
<h1>Server Hybrid Security Audit v5.0</h1>
<p><b>Nishon:</b> ${escapeHtml(m.target)} (${escapeHtml(m.ip)}) · <b>Sana:</b> ${escapeHtml(m.generated_at)}</p>
<div class="grid">
  <div class="card"><div>Xavf Skori</div><div class="val" style="color:${scoreCol}">${score}</div></div>
  <div class="card"><div>Topilmalar</div><div class="val">${report.findings.length}</div></div>
  <div class="card"><div>Tashqi Qamrov</div><div class="val">${m.external_coverage_pct}%</div></div>
  <div class="card"><div>Ichki Qamrov</div><div class="val">${m.internal_coverage_pct !== null ? `${m.internal_coverage_pct}%` : "Yo‘q"}</div></div>
</div>
<h2>Topilmalar</h2>
<div><input id="q" placeholder="Qidirish..." oninput="flt()"><select id="sev" onchange="flt()"><option value="">Barcha darajalar</option><option>CRITICAL</option><option>HIGH</option><option>MEDIUM</option><option>LOW</option><option>INFO</option></select></div>
<table id="ft"><thead><tr><th>Daraja</th><th>Manba</th><th>Kategoriya</th><th>Host</th><th>Topilma & Dalil</th><th>Tavsiya</th></tr></thead><tbody>${findingsRows || "<tr><td colspan='6'>Topilma yo‘q</td></tr>"}</tbody></table>
<h2>Tashqi ↔ Ichki Korrelyatsiya</h2>
<table><thead><tr><th>Port</th><th>Ichki Bind</th><th>Tashqi Holat</th><th>Tahlil</th></tr></thead><tbody>${corrRows || "<tr><td colspan='4'>White-box ulanmagan</td></tr>"}</tbody></table>
<h2>Portlar</h2>
<table><thead><tr><th>Host</th><th>Port</th><th>Proto</th><th>Holat</th><th>Xizmat</th><th>Versiya</th><th>Xavf</th><th>Tavsiya</th></tr></thead><tbody>${portsRows}</tbody></table>
<script>function flt(){const q=document.getElementById('q').value.toLowerCase(),s=document.getElementById('sev').value;document.querySelectorAll('#ft tbody tr').forEach(r=>{const ok=(!s||r.dataset.sev===s)&&(!q||r.innerText.toLowerCase().includes(q));r.style.display=ok?'':'none';});}</script>
</body></html>`;
}

export function auditFindingToAddsEvent(finding: AuditFinding, report: AuditReport): SecurityEvent {
  const riskScore =
    finding.severity === "CRITICAL"
      ? 92
      : finding.severity === "HIGH"
        ? 76
        : finding.severity === "MEDIUM"
          ? 52
          : finding.severity === "LOW"
            ? 28
            : 14;
  const riskLevel =
    riskScore >= 80 ? "juda_yuqori" : riskScore >= 58 ? "yuqori" : riskScore >= 34 ? "orta" : "past";
  const inHoneypot = riskScore >= 58;

  return {
    id: `AUD-${Math.floor(10000 + Math.random() * 89999)}`,
    timestamp: nowTimeLabel(),
    sessionId: `SR-${report.meta.ip.replace(/[^0-9A-Za-z]/g, "").slice(-4).toUpperCase() || "V5"}`,
    virtualSource: report.meta.ip,
    userType: inHoneypot ? "Shubhali sessiya" : "Noma'lum mijoz",
    eventType: `[Audit v5] ${finding.title}`,
    requestType: finding.source.toUpperCase(),
    endpoint: finding.host || report.meta.target,
    honeypotResponse: inHoneypot
      ? "Tavsiya: Smart Honeypot tuzog‘i qo‘shilsin"
      : "Kuzatuvga olindi",
    riskScore,
    riskLevel,
    modelDecision:
      riskScore >= 80
        ? "Sessiyani izolyatsiya qilish"
        : riskScore >= 58
          ? "Rate limit / Honeypot"
          : "Qo‘shimcha loglash",
    humanApproval: riskScore >= 80 ? "Kutilmoqda" : "Talab etilmaydi",
    nextAction: finding.remediation || "Administrator tekshiruvi",
    inHoneypot,
    sequence: ["Server Audit v5", finding.category, finding.host || report.meta.target],
    physics: {
      entropy: Math.min(98, riskScore + 4),
      energy: Math.min(96, Math.round(riskScore * 0.9)),
      density: Math.min(95, Math.round(riskScore * 0.78)),
      changeRate: Math.min(94, Math.round(riskScore * 0.85)),
      stateSwitches: 3,
      timeOscillation: Math.min(92, Math.round(riskScore * 0.72)),
    },
    scores: {
      anomaly: Math.min(98, riskScore + 2),
      behavior: Math.min(95, Math.round(riskScore * 0.88)),
      graph: Math.min(96, Math.round(riskScore * 0.92)),
      physics: Math.min(95, Math.round(riskScore * 0.84)),
      confidence: 92,
    },
    isGroundTruthMalicious: riskScore >= 58,
    payloadPreview: finding.evidence,
  };
}

export function triggerFileDownload(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
