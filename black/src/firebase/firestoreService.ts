import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  addDoc,
} from "firebase/firestore";
import { signInWithPopup, signOut, type User } from "firebase/auth";
import type { AuditReport, SecurityEvent } from "../types";
import {
  auth,
  BOOTSTRAP_ADMIN_EMAIL,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from "./config";

export type AppRole = "admin" | "analyst" | "viewer" | "unassigned";

export interface TeamRoleRecord {
  uid: string;
  email: string;
  role: "admin" | "analyst" | "viewer";
  assignedBy: string;
  updatedAtLabel: string;
}

export interface CloudAuditLog {
  id: string;
  actorUid: string;
  actorEmail: string;
  action: AuditLogAction;
  target: string;
  details: string;
  severity: "INFO" | "MEDIUM" | "HIGH" | "CRITICAL";
  createdAtLabel: string;
}

export type AuditLogAction =
  | "AUTH_LOGIN"
  | "AUTH_LOGOUT"
  | "ROLE_UPDATED"
  | "AUDIT_RUN"
  | "AUDIT_SAVED"
  | "AUDIT_DELETED"
  | "AUDIT_IMPORTED"
  | "REPORT_EXPORTED"
  | "EVENT_PROMOTED"
  | "EVENT_APPROVED"
  | "EVENT_REJECTED"
  | "KILL_SWITCH_TOGGLED"
  | "MODE_CHANGED";

export interface CloudAuditReportMeta {
  docId: string;
  ownerId: string;
  report: AuditReport;
}

export function formatFriendlyFirebaseError(error: unknown, fallback = "So‘rovni bajarishda xatolik yuz berdi."): string {
  const raw = error instanceof Error ? error.message : String(error || "");
  if (raw.includes("popup-closed-by-user") || raw.includes("cancelled-popup-request")) {
    return "Kirish oynasi yopildi. Qaytadan urinib ko‘ring.";
  }
  if (raw.includes("popup-blocked")) {
    return "Brauzer kirish oynasini blokladi. Qalqib chiquvchi oynalarga ruxsat bering.";
  }
  if (raw.includes("network-request-failed") || raw.includes("client is offline")) {
    return "Internet aloqasi uzilgan. Ulanishni tekshirib qayta urining.";
  }
  if (raw.includes("Quota exceeded")) {
    return "Ma’lumotlar bazasining kunlik limiti tugadi. Ertaga qaytadan urinib ko‘ring.";
  }
  if (raw.includes("Missing or insufficient permissions") || raw.includes("permission-denied")) {
    return "Bu amal uchun ruxsat yetarli emas. Tasdiqlangan akkaunt bilan kirganingizni tekshiring.";
  }
  // Never dump raw JSON payloads into user-facing UI
  if (raw.trim().startsWith("{") && raw.trim().endsWith("}")) {
    return fallback;
  }
  return raw ? raw.slice(0, 180) : fallback;
}

function clamp(value: unknown, max: number, fallback = ""): string {
  return typeof value === "string" ? value.slice(0, max) : fallback;
}

function formatTs(ts: unknown): string {
  if (ts && typeof ts === "object" && "toDate" in ts && typeof (ts as { toDate: () => Date }).toDate === "function") {
    return (ts as { toDate: () => Date }).toDate().toISOString().replace("T", " ").slice(0, 19);
  }
  return "—";
}

function safeDocId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 120);
  return cleaned || `doc_${Date.now()}`;
}

export async function signInWithGoogle(): Promise<User> {
  const cred = await signInWithPopup(auth, googleProvider);
  return cred.user;
}

export async function signOutFirebase(): Promise<void> {
  await signOut(auth);
}

const inFlightProfileSync = new Map<string, Promise<AppRole>>();

export async function ensureUserProfileAndFetchRole(user: User): Promise<AppRole> {
  if (!user.emailVerified || !user.email) {
    return "unassigned";
  }

  const uid = safeDocId(user.uid);
  const existingPromise = inFlightProfileSync.get(uid);
  if (existingPromise) {
    return existingPromise;
  }

  const task = (async (): Promise<AppRole> => {
    const profilePath = `users/${uid}`;
    const userRef = doc(db, "users", uid);
    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(userRef);
        if (!snap.exists()) {
          tx.set(userRef, {
            uid,
            displayName: clamp(user.displayName || user.email!.split("@")[0], 80, "Foydalanuvchi"),
            email: clamp(user.email!, 120),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      });
    } catch (error) {
      // Log full diagnostic details to console; do not break signed-in bootstrap admin access
      const msg = error instanceof Error ? error.message : String(error);
      if (user.email!.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase() && msg.includes("permission")) {
        console.warn("Profile sync skipped due to rule timing:", msg);
      } else {
        handleFirestoreError(error, OperationType.WRITE, profilePath);
      }
    }

    // Bootstrap admin email check (matches firestore.rules)
    if (user.email!.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase()) {
      return "admin";
    }

    try {
      const roleSnap = await getDoc(doc(db, "roles", uid));
      if (roleSnap.exists()) {
        const r = roleSnap.data()?.role;
        if (r === "admin" || r === "analyst" || r === "viewer") {
          return r;
        }
      }
    } catch {
      // User without assigned role stays unassigned (least privilege)
    }
    return "unassigned";
  })().finally(() => {
    inFlightProfileSync.delete(uid);
  });

  inFlightProfileSync.set(uid, task);
  return task;
}

export async function appendAuditLog(
  user: User,
  entry: {
    action: AuditLogAction;
    target: string;
    details: string;
    severity?: "INFO" | "MEDIUM" | "HIGH" | "CRITICAL";
  }
): Promise<void> {
  if (!user.email || !user.emailVerified) return;
  const colPath = "auditLogs";
  try {
    await addDoc(collection(db, colPath), {
      actorUid: safeDocId(user.uid),
      actorEmail: clamp(user.email, 120),
      action: entry.action,
      target: clamp(entry.target, 253),
      details: clamp(entry.details, 500),
      severity: entry.severity || "INFO",
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, colPath);
  }
}

export async function listCloudAuditLogs(maxItems = 40): Promise<CloudAuditLog[]> {
  const colPath = "auditLogs";
  try {
    const q = query(collection(db, colPath), orderBy("createdAt", "desc"), limit(Math.min(maxItems, 100)));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        actorUid: clamp(data.actorUid, 128),
        actorEmail: clamp(data.actorEmail, 120),
        action: (data.action as AuditLogAction) || "AUDIT_SAVED",
        target: clamp(data.target, 253),
        details: clamp(data.details, 500),
        severity: (data.severity as CloudAuditLog["severity"]) || "INFO",
        createdAtLabel: formatTs(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function saveAuditReportToCloud(report: AuditReport, user: User): Promise<string> {
  const docId = safeDocId(`rep_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  const path = `auditReports/${docId}`;

  const summaryFindings = (report.findings || []).slice(0, 100).map((f) => ({
    severity: clamp(f.severity, 16, "INFO"),
    category: clamp(f.category, 60, "General"),
    source: clamp(f.source, 30, "black-box"),
    host: clamp(f.host, 120, "—"),
    title: clamp(f.title, 200, "Topilma"),
    evidence: clamp(f.evidence, 300, ""),
    remediation: clamp(f.remediation, 260, ""),
    score: Number.isFinite(Number(f.score)) ? Number(f.score) : 0,
  }));

  const summaryPorts = (report.hosts || [])
    .flatMap((h) => h.ports || [])
    .slice(0, 60)
    .map((p) => ({
      port: Number(p.port) || 0,
      proto: clamp(p.proto, 12, "tcp"),
      state: clamp(p.state, 20, "unknown"),
      service: clamp(p.service, 60, "unknown"),
      version: clamp(p.version, 120, "—"),
      risk: clamp(p.risk, 16, "INFO"),
      score: Number(p.score) || 0,
      recommendation: clamp(p.recommendation, 200, ""),
    }));

  const correlation = (report.correlation || []).slice(0, 60).map((c) => ({
    port: clamp(c.port, 32),
    internal_bind: clamp(c.internal_bind, 80),
    external_state: clamp(c.external_state, 60),
    analysis: clamp(c.analysis, 260),
  }));

  const openPortsCount = summaryPorts.filter((p) => String(p.state).toLowerCase() === "open").length;

  try {
    await setDoc(doc(db, "auditReports", docId), {
      ownerId: safeDocId(user.uid),
      target: clamp(report.meta.target, 253, "unknown"),
      ip: clamp(report.meta.ip, 64, "—"),
      domain: clamp(report.meta.domain || "", 253),
      engine: clamp(report.meta.engine || report.meta.tool_version, 40, "5.0-hybrid"),
      riskScore: Math.max(0, Math.min(10000, Number(report.meta.total_risk_score) || 0)),
      externalCoveragePct: Math.max(0, Math.min(100, Number(report.meta.external_coverage_pct) || 0)),
      internalCoveragePct:
        typeof report.meta.internal_coverage_pct === "number"
          ? Math.max(0, Math.min(100, report.meta.internal_coverage_pct))
          : -1,
      findingsCount: Math.min(1000, report.findings.length),
      openPortsCount,
      generatedAt: clamp(report.meta.generated_at, 64, new Date().toISOString()),
      summaryFindings,
      summaryPorts,
      correlation,
      createdAt: serverTimestamp(),
    });
    return docId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function listCloudAuditReports(maxItems = 20): Promise<CloudAuditReportMeta[]> {
  const colPath = "auditReports";
  try {
    const q = query(collection(db, colPath), orderBy("createdAt", "desc"), limit(Math.min(maxItems, 50)));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      const report: AuditReport = {
        meta: {
          tool_version: "5.0-cloud",
          engine: clamp(data.engine, 40, "cloud-saved"),
          target: clamp(data.target, 253, "—"),
          ip: clamp(data.ip, 64, "—"),
          domain: data.domain ? clamp(data.domain, 253) : null,
          generated_at: clamp(data.generatedAt, 64, formatTs(data.createdAt)),
          total_risk_score: Number(data.riskScore) || 0,
          external_coverage_pct: Number(data.externalCoveragePct) || 0,
          internal_coverage_pct: Number(data.internalCoveragePct) >= 0 ? Number(data.internalCoveragePct) : null,
        },
        hosts: [
          {
            ip: clamp(data.ip, 64, "—"),
            os: "Bulutda saqlangan snapshot",
            ports: Array.isArray(data.summaryPorts) ? data.summaryPorts : [],
          },
        ],
        correlation: Array.isArray(data.correlation) ? data.correlation : [],
        findings: Array.isArray(data.summaryFindings) ? data.summaryFindings : [],
      };
      return {
        docId: d.id,
        ownerId: clamp(data.ownerId, 128),
        report,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function deleteCloudAuditReport(docId: string): Promise<void> {
  const safeId = safeDocId(docId);
  try {
    await deleteDoc(doc(db, "auditReports", safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `auditReports/${safeId}`);
  }
}

export async function listTeamRoles(): Promise<TeamRoleRecord[]> {
  const colPath = "roles";
  try {
    const q = query(collection(db, colPath), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        uid: d.id,
        email: clamp(data.email, 120),
        role: (data.role === "admin" || data.role === "analyst" || data.role === "viewer"
          ? data.role
          : "viewer"),
        assignedBy: clamp(data.assignedBy, 128),
        updatedAtLabel: formatTs(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function assignTeamRole(
  targetUid: string,
  targetEmail: string,
  role: "admin" | "analyst" | "viewer",
  adminUser: User
): Promise<void> {
  const safeUid = safeDocId(targetUid);
  const path = `roles/${safeUid}`;
  try {
    await setDoc(doc(db, "roles", safeUid), {
      uid: safeUid,
      role,
      email: clamp(targetEmail, 120),
      assignedBy: safeDocId(adminUser.uid),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function promoteEventToCloud(event: SecurityEvent, user: User): Promise<string> {
  const docId = safeDocId(`ev_${event.id}_${Date.now()}`);
  const path = `securityEvents/${docId}`;
  try {
    await setDoc(doc(db, "securityEvents", docId), {
      ownerId: safeDocId(user.uid),
      eventId: clamp(event.id, 40),
      eventType: clamp(event.eventType, 180),
      endpoint: clamp(event.endpoint, 253),
      virtualSource: clamp(event.virtualSource, 64),
      riskScore: Math.max(0, Math.min(100, Number(event.riskScore) || 0)),
      riskLevel: event.riskLevel,
      humanApproval: event.humanApproval,
      nextAction: clamp(event.nextAction, 300),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return docId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateEventApprovalInCloud(
  docId: string,
  humanApproval: "Tasdiqlangan" | "Rad etilgan",
  nextAction: string
): Promise<void> {
  const safeId = safeDocId(docId);
  try {
    await updateDoc(doc(db, "securityEvents", safeId), {
      humanApproval,
      nextAction: clamp(nextAction, 300),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `securityEvents/${safeId}`);
  }
}
