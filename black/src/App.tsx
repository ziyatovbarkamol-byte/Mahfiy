import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  GitBranch,
  LayoutDashboard,
  Layers,
  ListChecks,
  Lock,
  Menu,
  MessageSquareWarning,
  Power,
  Radar,
  ScrollText,
  Shield,
  ShieldCheck,
  Snowflake,
  X,
} from "lucide-react";
import { WinterSnowCanvas } from "./components/WinterSnowCanvas";
import type {
  ActiveLearningItem,
  AppWorkspaceMode,
  AuditFinding,
  AuditReport,
  DeploymentMode,
  ModelVersion,
  PhysicsPoint,
  PolicyThresholds,
  QuarantineItem,
  SandboxSnapshot,
  SecurityEvent,
  SimulationWave,
  TabId,
} from "./types";
import {
  INITIAL_ACTIVE_LEARNING,
  INITIAL_EVENTS,
  INITIAL_QUARANTINE,
  INITIAL_SNAPSHOTS,
  MODEL_VERSIONS,
  PHYSICS_TIMESERIES,
} from "./data/initialData";
import { deploymentModeLabel } from "./engine/riskEngine";
import { generateSyntheticTick } from "./engine/simulator";
import { OverviewTab } from "./components/OverviewTab";
import { HoneypotLabTab } from "./components/HoneypotLabTab";
import { BehaviorGraphTab } from "./components/BehaviorGraphTab";
import { EventsAuditTab } from "./components/EventsAuditTab";
import { ModelsRegistryTab } from "./components/ModelsRegistryTab";
import { ActiveLearningTab } from "./components/ActiveLearningTab";
import { FraudAnalyzerTab } from "./components/FraudAnalyzerTab";
import { ArchitectureTab } from "./components/ArchitectureTab";
import { ServerAuditView } from "./components/ServerAuditView";
import { SecurityAccessModal } from "./components/SecurityAccessModal";
import { auditFindingToAddsEvent } from "./utils/auditUtils";
import { onAuthStateChanged, type User } from "firebase/auth";
import { auth, testConnection } from "./firebase/config";
import {
  appendAuditLog,
  ensureUserProfileAndFetchRole,
  listCloudAuditReports,
  saveAuditReportToCloud,
  signInWithGoogle,
  signOutFirebase,
  type AppRole,
} from "./firebase/firestoreService";

const STORAGE_KEY = "adds_sandbox_state_v2";
const AUDIT_STORAGE_KEY = "adds_audit_history_v1";

const INITIAL_PHYSICS: PhysicsPoint[] = PHYSICS_TIMESERIES.map((p) => ({
  time: p.time,
  entropy: p.entropy,
  energy: p.energy,
  density: p.density,
  changeRate: Math.round((p.entropy + p.energy) / 2),
  risk: Math.round(p.entropy * 0.45 + p.energy * 0.35 + p.density * 0.2),
  threshold: p.threshold,
}));

const NAV_ITEMS: Array<{ id: TabId; label: string; icon: typeof LayoutDashboard }> = [
  { id: "overview", label: "Umumiy ko‘rinish", icon: LayoutDashboard },
  { id: "honeypot", label: "Demo-ilova va Honeypot", icon: Shield },
  { id: "graph", label: "Xatti-harakat grafigi", icon: GitBranch },
  { id: "events", label: "Hodisalar va Audit", icon: ScrollText },
  { id: "models", label: "Modellar va Taqqoslash", icon: Activity },
  { id: "active_learning", label: "Active Learning", icon: ListChecks },
  { id: "fraud", label: "Firibgarlik tahlili", icon: MessageSquareWarning },
  { id: "architecture", label: "Arxitektura va Xavfsizlik", icon: Layers },
];

export default function App() {
  const [workspaceMode, setWorkspaceMode] = useState<AppWorkspaceMode>("adds");
  const [activeTab, setActiveTab] = useState<TabId>("overview");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [snowEnabled, setSnowEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem("adds_winter_snow") !== "off";
    } catch {
      return true;
    }
  });
  const [auditHistory, setAuditHistory] = useState<AuditReport[]>([]);

  // Firebase Auth & RBAC state
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userRole, setUserRole] = useState<AppRole>("unassigned");
  const [firebaseIdToken, setFirebaseIdToken] = useState<string | null>(null);

  // In-memory Admin passcode fallback state (never stored in localStorage/sessionStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authConfigured, setAuthConfigured] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);

  const [mode, setMode] = useState<DeploymentMode>("shadow_mode");
  const [killSwitchActive, setKillSwitchActive] = useState(false);
  const [outboundBlocked, setOutboundBlocked] = useState(true);
  const [showKillModal, setShowKillModal] = useState(false);

  // Live Simulation Engine state
  const [simRunning, setSimRunning] = useState(true);
  const [simSpeed, setSimSpeed] = useState<1 | 3>(1);
  const [simWave, setSimWave] = useState<SimulationWave>("mixed");
  const [thresholds, setThresholds] = useState<PolicyThresholds>({
    extraLogAt: 34,
    honeypotAt: 58,
    isolateAt: 80,
    entropyWeight: 1.0,
  });

  const [events, setEvents] = useState<SecurityEvent[]>(INITIAL_EVENTS);
  const [physicsSeries, setPhysicsSeries] = useState<PhysicsPoint[]>(INITIAL_PHYSICS);
  const [selectedEvent, setSelectedEvent] = useState<SecurityEvent | null>(null);
  const [models, setModels] = useState<ModelVersion[]>(MODEL_VERSIONS);
  const [activeLearning, setActiveLearning] = useState<ActiveLearningItem[]>(INITIAL_ACTIVE_LEARNING);
  const [quarantine, setQuarantine] = useState<QuarantineItem[]>(INITIAL_QUARANTINE);
  const [snapshots, setSnapshots] = useState<SandboxSnapshot[]>(INITIAL_SNAPSHOTS);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.mode) setMode(parsed.mode);
        if (parsed.thresholds) setThresholds(parsed.thresholds);
        if (Array.isArray(parsed.events) && parsed.events.length > 0) setEvents(parsed.events);
        if (Array.isArray(parsed.models) && parsed.models.length > 0) setModels(parsed.models);
        if (Array.isArray(parsed.activeLearning)) setActiveLearning(parsed.activeLearning);
        if (Array.isArray(parsed.quarantine)) setQuarantine(parsed.quarantine);
        if (Array.isArray(parsed.snapshots)) setSnapshots(parsed.snapshots);
        if (parsed.workspaceMode === "adds" || parsed.workspaceMode === "audit") {
          setWorkspaceMode(parsed.workspaceMode);
        }
      }
      const savedAudit = localStorage.getItem(AUDIT_STORAGE_KEY);
      if (savedAudit) {
        const parsedAudit = JSON.parse(savedAudit);
        if (Array.isArray(parsedAudit)) setAuditHistory(parsedAudit);
      }
    } catch {
      // Ignore corrupt local state
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          workspaceMode,
          mode,
          thresholds,
          events: events.slice(0, 60),
          models,
          activeLearning,
          quarantine,
          snapshots,
        })
      );
    } catch {
      // Ignore quota errors
    }
  }, [workspaceMode, mode, thresholds, events, models, activeLearning, quarantine, snapshots]);

  useEffect(() => {
    try {
      localStorage.setItem(AUDIT_STORAGE_KEY, JSON.stringify(auditHistory.slice(0, 20)));
    } catch {
      // Ignore quota errors
    }
  }, [auditHistory]);

  useEffect(() => {
    void testConnection();
    let cancelled = false;

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (cancelled) return;
      setFirebaseUser(user);
      if (!user) {
        setUserRole("unassigned");
        setFirebaseIdToken(null);
        return;
      }
      try {
        const [role, idToken] = await Promise.all([
          ensureUserProfileAndFetchRole(user),
          user.getIdToken(),
        ]);
        if (cancelled) return;
        setUserRole(role);
        setFirebaseIdToken(idToken);
        if (role === "admin" || role === "analyst" || role === "viewer") {
          const cloudReports = await listCloudAuditReports(20);
          if (!cancelled && cloudReports.length > 0) {
            setAuditHistory((prev) => {
              const seen = new Set(prev.map((r) => `${r.meta.target}|${r.meta.generated_at}`));
              const merged = [...prev];
              for (const item of cloudReports) {
                const key = `${item.report.meta.target}|${item.report.meta.generated_at}`;
                if (!seen.has(key)) merged.push(item.report);
              }
              return merged.slice(0, 30);
            });
          }
        }
      } catch (err) {
        console.error("Auth initialization error:", err);
      }
    });

    fetch("/api/auth/status")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data) {
          setAuthConfigured(Boolean(data.configured));
        }
      })
      .catch(() => {
        // Ignore network status failure on boot
      });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  const pushTick = useCallback(
    (waveOverride?: SimulationWave) => {
      const { event, newActiveLearning, newQuarantine } = generateSyntheticTick(
        waveOverride ?? simWave,
        thresholds
      );
      setEvents((prev) => [event, ...prev].slice(0, 120));
      setPhysicsSeries((prev) => [
        ...prev.slice(-17),
        {
          time: event.timestamp,
          entropy: event.physics.entropy,
          energy: event.physics.energy,
          density: event.physics.density,
          changeRate: event.physics.changeRate,
          risk: event.riskScore,
          threshold: thresholds.honeypotAt,
        },
      ]);
      if (newActiveLearning) {
        setActiveLearning((prev) => [newActiveLearning, ...prev].slice(0, 16));
      }
      if (newQuarantine) {
        setQuarantine((prev) => [newQuarantine, ...prev].slice(0, 20));
      }
    },
    [simWave, thresholds]
  );

  // Real-time background simulation interval
  useEffect(() => {
    if (!simRunning || killSwitchActive) return;
    const intervalMs = simSpeed === 3 ? 1200 : 3200;
    const timer = window.setInterval(() => {
      pushTick();
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [simRunning, simSpeed, killSwitchActive, pushTick]);

  function handleInjectBurst(wave: Exclude<SimulationWave, "mixed">) {
    for (let i = 0; i < 5; i++) {
      pushTick(wave);
    }
    const label = wave === "bruteforce" ? "Brute-force" : wave === "sqli_recon" ? "SQLi + Recon" : "Poisoning / Drift";
    notify(`${label} to‘lqini yuborildi (5 ta sintetik hodisa).`);
  }

  function handleAddEvent(event: SecurityEvent) {
    setEvents((prev) => [event, ...prev].slice(0, 120));
    setPhysicsSeries((prev) => [
      ...prev.slice(-17),
      {
        time: event.timestamp,
        entropy: event.physics.entropy,
        energy: event.physics.energy,
        density: event.physics.density,
        changeRate: event.physics.changeRate,
        risk: event.riskScore,
        threshold: thresholds.honeypotAt,
      },
    ]);
    notify(`Yangi hodisa: ${event.endpoint} (Risk ${event.riskScore})`);
  }

  function handleApproveAction(eventId: string, approved: boolean) {
    setEvents((prev) =>
      prev.map((e) =>
        e.id === eventId
          ? {
              ...e,
              humanApproval: approved ? "Tasdiqlangan" : "Rad etilgan",
              nextAction: approved
                ? "Administrator tasdig‘i bilan izolyatsiya yakunlandi"
                : "Bloklash bekor qilindi, faqat kuzatuv qoldirildi",
            }
          : e
      )
    );
    if (selectedEvent?.id === eventId) {
      setSelectedEvent((prev) =>
        prev ? { ...prev, humanApproval: approved ? "Tasdiqlangan" : "Rad etilgan" } : null
      );
    }
    notify(approved ? `${eventId} qarori tasdiqlandi.` : `${eventId} qarori rad etildi.`);
  }

  function handleRollbackModel(version: string) {
    setModels((prev) =>
      prev.map((m) => {
        if (m.version === version) return { ...m, status: "active" };
        if (m.status === "active") return { ...m, status: "rolled_back" };
        return m;
      })
    );
    notify(`Model ${version} versiyasiga qaytarildi (rollback).`);
  }

  function handlePromoteShadow(version: string) {
    setModels((prev) =>
      prev.map((m) => {
        if (m.version === version) {
          return { ...m, status: "active", approver: "Administrator (qo‘lda tasdiqlangan)" };
        }
        if (m.status === "active") return { ...m, status: "archived" };
        return m;
      })
    );
    notify(`${version} shadow mode’dan faol holatga o‘tkazildi.`);
  }

  function handleTrainNewModel(newModel: ModelVersion) {
    setModels((prev) => [newModel, ...prev]);
    notify(`Yangi model o‘qitildi: ${newModel.version} (F1 ${newModel.f1}%)`);
  }

  function handleQuarantineDecision(id: string, status: "verified" | "rejected") {
    setQuarantine((prev) => prev.map((q) => (q.id === id ? { ...q, status } : q)));
    notify(status === "verified" ? `${id} dataset uchun tasdiqlandi.` : `${id} karantinda rad etildi.`);
  }

  function handleActiveLearningResolve(id: string, resolution: "benign_test" | "malicious" | "unclear") {
    const now = new Date();
    const resolvedAt = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    setActiveLearning((prev) =>
      prev.map((item) => (item.id === id ? { ...item, resolution, resolvedAt } : item))
    );
    notify(`${id} bo‘yicha qaror saqlandi va datasetga qo‘shildi.`);
  }

  function handleCreateSnapshot() {
    const activeModel = models.find((m) => m.status === "active")?.version || "v2.2-active";
    const now = new Date();
    const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")} ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    const snap: SandboxSnapshot = {
      id: `SNP-${Math.floor(104 + Math.random() * 890)}`,
      name: `Qo‘lda olingan nuqta (${deploymentModeLabel(mode)})`,
      createdAt: stamp,
      eventCount: events.length,
      activeModel,
      mode,
      note: "Administrator tomonidan saqlangan sandbox holati.",
    };
    setSnapshots((prev) => [snap, ...prev]);
    notify(`Yangi snapshot yaratildi: ${snap.id}`);
  }

  function handleRestoreSnapshot(id: string) {
    const snap = snapshots.find((s) => s.id === id);
    if (!snap) return;
    setMode(snap.mode);
    setKillSwitchActive(false);
    setEvents(INITIAL_EVENTS.slice(0, Math.min(INITIAL_EVENTS.length, Math.max(5, snap.eventCount))));
    notify(`Sandbox ${snap.id} holatiga qaytarildi.`);
  }

  function handleAddAuditReport(report: AuditReport) {
    setAuditHistory((prev) => [report, ...prev].slice(0, 30));
    notify(`Audit hisoboti saqlandi: ${report.meta.target} (Skor ${report.meta.total_risk_score})`);
    if (firebaseUser && (userRole === "admin" || userRole === "analyst")) {
      saveAuditReportToCloud(report, firebaseUser)
        .then(() =>
          appendAuditLog(firebaseUser, {
            action: report.meta.engine === "imported-json" ? "AUDIT_IMPORTED" : "AUDIT_SAVED",
            target: report.meta.target,
            details: `Xavf skori: ${report.meta.total_risk_score}, topilmalar: ${report.findings.length}`,
            severity: report.meta.total_risk_score >= 50 ? "HIGH" : "INFO",
          })
        )
        .then(() => notify(`Bulutga saqlandi: ${report.meta.target}`))
        .catch((err) => console.error("Cloud audit save failed:", err));
    }
  }

  function handleDeleteAuditReport(index: number) {
    const removed = auditHistory[index];
    setAuditHistory((prev) => prev.filter((_, idx) => idx !== index));
    notify("Audit hisoboti tarixdan o‘chirildi.");
    if (firebaseUser && removed && (userRole === "admin" || userRole === "analyst")) {
      appendAuditLog(firebaseUser, {
        action: "AUDIT_DELETED",
        target: removed.meta.target,
        details: "Lokal tarixdan hisobot o‘chirildi.",
        severity: "MEDIUM",
      }).catch(() => {});
    }
  }

  function handleSendFindingToAdds(finding: AuditFinding, report: AuditReport) {
    const ev = auditFindingToAddsEvent(finding, report);
    handleAddEvent(ev);
    notify(`«${finding.title}» ADDS Hodisalar jurnaliga yuborildi.`);
  }

  function handleSendAllHighToAdds(report: AuditReport) {
    const targets = report.findings.filter((f) => f.severity === "CRITICAL" || f.severity === "HIGH");
    if (targets.length === 0) return;
    const newEvents = targets.map((f) => auditFindingToAddsEvent(f, report));
    setEvents((prev) => [...newEvents, ...prev].slice(0, 120));
    const latest = newEvents[0];
    setPhysicsSeries((prev) => [
      ...prev.slice(-17),
      {
        time: latest.timestamp,
        entropy: latest.physics.entropy,
        energy: latest.physics.energy,
        density: latest.physics.density,
        changeRate: latest.physics.changeRate,
        risk: latest.riskScore,
        threshold: thresholds.honeypotAt,
      },
    ]);
    notify(`${newEvents.length} ta yuqori/kritik topilma ADDS Hodisalar jurnaliga yuborildi.`);
  }

  async function handleGoogleSignIn() {
    const user = await signInWithGoogle();
    const role = await ensureUserProfileAndFetchRole(user);
    const idToken = await user.getIdToken(true);
    setFirebaseUser(user);
    setUserRole(role);
    setFirebaseIdToken(idToken);
    if (role === "admin" || role === "analyst" || role === "viewer") {
      await appendAuditLog(user, {
        action: "AUTH_LOGIN",
        target: user.email || "google-auth",
        details: `Google orqali tizimga kirildi (rol: ${role}).`,
        severity: "INFO",
      }).catch(() => {});
    }
    notify(`Xush kelibsiz, ${user.displayName || user.email} (${role})`);
  }

  async function handleGoogleSignOut() {
    if (firebaseUser && (userRole === "admin" || userRole === "analyst" || userRole === "viewer")) {
      await appendAuditLog(firebaseUser, {
        action: "AUTH_LOGOUT",
        target: firebaseUser.email || "google-auth",
        details: "Google akkauntdan chiqildi.",
        severity: "INFO",
      }).catch(() => {});
    }
    await signOutFirebase();
    setFirebaseUser(null);
    setUserRole("unassigned");
    setFirebaseIdToken(null);
    notify("Google akkauntdan chiqildi.");
  }

  async function handlePasscodeSubmit(password: string) {
    if (!authConfigured && password.length < 8) {
      throw new Error("Parol kamida 8 ta belgidan iborat bo‘lsin.");
    }
    const endpoint = authConfigured ? "/api/auth/login" : "/api/auth/setup";
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error || "Tasdiqlash amalga oshmadi.");
    }
    setAuthToken(String(data.token));
    setAuthConfigured(true);
    notify(authConfigured ? "Admin parol sessiyasi ochildi." : "Admin paroli o‘rnatildi va qulflandi.");
  }

  async function handleLogout() {
    if (authToken) {
      fetch("/api/auth/logout", {
        method: "POST",
        headers: { Authorization: `Bearer ${authToken}` },
      }).catch(() => {});
    }
    setAuthToken(null);
    notify("Parol sessiyasi yopildi.");
  }

  const effectiveBearerToken =
    (userRole === "admin" ? firebaseIdToken : null) || authToken;

  const currentNav = NAV_ITEMS.find((n) => n.id === activeTab) || NAV_ITEMS[0];
  const activeModel = models.find((m) => m.status === "active") || models[0];
  const pendingALCount = activeLearning.filter((i) => !i.resolution).length;

  function toggleSnow() {
    setSnowEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("adds_winter_snow", next ? "on" : "off");
      } catch {
        // Ignore storage error
      }
      return next;
    });
  }

  return (
    <div className="min-h-screen text-slate-100 flex relative">
      <WinterSnowCanvas enabled={snowEnabled} />

      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 frost-sidebar sticky top-0 h-screen z-20">
        <div className="h-16 px-6 flex items-center gap-2.5 border-b border-sky-200/10">
          <div className="w-8 h-8 rounded-xl bg-sky-300/12 border border-sky-200/20 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4 text-sky-200" />
          </div>
          <span className="font-display font-semibold text-[15px] tracking-tight text-sky-50 whitespace-nowrap shrink-0">
            ADDS Himoya
          </span>
        </div>

        <div className="px-4 pt-5 pb-2">
          <div className="grid grid-cols-2 gap-1 bg-[#070E1A]/80 border border-sky-200/12 rounded-xl p-1">
            <button
              onClick={() => setWorkspaceMode("adds")}
              className={`px-2 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                workspaceMode === "adds"
                  ? "bg-sky-300/18 text-sky-100 border border-sky-200/25"
                  : "text-slate-400 hover:text-sky-100 border border-transparent"
              }`}
            >
              ADDS
            </button>
            <button
              onClick={() => setWorkspaceMode("audit")}
              className={`px-2 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                workspaceMode === "audit"
                  ? "bg-sky-300/18 text-sky-100 border border-sky-200/25"
                  : "text-slate-400 hover:text-sky-100 border border-transparent"
              }`}
            >
              Audit v5
            </button>
          </div>
        </div>

        <nav className="flex-1 px-4 py-3 space-y-1 overflow-y-auto">
          {workspaceMode === "adds" ? (
            NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? "bg-sky-300/14 text-sky-100 border border-sky-200/20"
                      : "text-slate-300/80 hover:text-sky-50 hover:bg-sky-100/6 border border-transparent"
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className={`w-4 h-4 shrink-0 ${active ? "text-sky-200" : "text-slate-400"}`} />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.id === "active_learning" && pendingALCount > 0 && (
                    <span className="font-mono tabular-nums text-[11px] text-amber-300 shrink-0">{pendingALCount}</span>
                  )}
                </button>
              );
            })
          ) : (
            <div className="space-y-3 px-2 py-2 text-xs text-slate-400 leading-relaxed">
              <div className="flex items-center gap-2 text-sky-300 font-medium">
                <Radar className="w-4 h-4 shrink-0" />
                <span>Server Hybrid Audit v5</span>
              </div>
              <p>
                Ruxsat etilgan serverlarda DNS, SSL/TLS, HTTP, SSH KEXINIT va TCP port tekshiruvlari hamda JSON import/Delta taqqoslash.
              </p>
              <button
                onClick={() => {
                  setWorkspaceMode("adds");
                  setActiveTab("events");
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-700 bg-[#0B1120] hover:bg-slate-800 text-slate-200 font-medium cursor-pointer text-left"
              >
                ADDS Hodisalar jurnaliga o‘tish
              </button>
            </div>
          )}
        </nav>

        <div className="p-4 border-t border-sky-200/10 space-y-2.5 text-xs">
          {workspaceMode === "adds" ? (
            <>
              <div className="flex items-center justify-between text-slate-400">
                <span>Faol model</span>
                <span className="font-mono text-sky-100">{activeModel.version}</span>
              </div>
              <div className="flex items-center justify-between text-slate-400">
                <span>Jonli oqim</span>
                <span className={simRunning && !killSwitchActive ? "text-emerald-300" : "text-slate-400"}>
                  {killSwitchActive ? "To‘xtatilgan" : simRunning ? `Faol (${simSpeed}x)` : "Pauzada"}
                </span>
              </div>
              <div className="flex items-center justify-between text-slate-400">
                <span>Rejim</span>
                <span className="text-sky-200">{deploymentModeLabel(mode)}</span>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center justify-between text-slate-400">
                <span>Saqlangan hisobot</span>
                <span className="font-mono text-sky-100 tabular-nums">{auditHistory.length}</span>
              </div>
              <div className="flex items-center justify-between text-slate-400">
                <span>Oxirgi nishon</span>
                <span className="font-mono text-sky-100 truncate max-w-[120px]">
                  {auditHistory[0]?.meta.target || "—"}
                </span>
              </div>
              <div className="flex items-center justify-between text-slate-400">
                <span>Xavf skori</span>
                <span className="font-mono text-sky-200 tabular-nums">
                  {auditHistory[0] ? auditHistory[0].meta.total_risk_score : "—"}
                </span>
              </div>
            </>
          )}

          <button
            onClick={toggleSnow}
            className="w-full mt-2 pt-2.5 border-t border-sky-200/10 flex items-center justify-between text-xs text-slate-300 hover:text-sky-100 transition-colors cursor-pointer"
          >
            <span className="inline-flex items-center gap-2">
              <Snowflake className={`w-3.5 h-3.5 ${snowEnabled ? "text-sky-200" : "text-slate-500"}`} />
              Qor yog‘ishi
            </span>
            <span className="font-mono text-[11px] text-sky-200/85">
              {snowEnabled ? "Yoqilgan" : "O‘chiq"}
            </span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-[#040812]/70 backdrop-blur-xs" onClick={() => setMobileMenuOpen(false)} />
          <aside className="relative z-10 w-64 max-w-[82vw] frost-sidebar flex flex-col h-full">
            <div className="h-16 px-5 flex items-center justify-between border-b border-sky-200/12">
              <span className="font-display font-semibold text-base text-sky-50">ADDS Himoya</span>
              <button
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-sky-50 hover:bg-sky-200/10 cursor-pointer"
                aria-label="Menyuni yopish"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="px-4 pt-4 pb-2">
              <div className="grid grid-cols-2 gap-1 bg-[#070E1A]/80 border border-sky-200/12 rounded-xl p-1">
                <button
                  onClick={() => setWorkspaceMode("adds")}
                  className={`px-2 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                    workspaceMode === "adds" ? "bg-sky-300/18 text-sky-100" : "text-slate-400"
                  }`}
                >
                  ADDS
                </button>
                <button
                  onClick={() => {
                    setWorkspaceMode("audit");
                    setMobileMenuOpen(false);
                  }}
                  className={`px-2 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                    workspaceMode === "audit" ? "bg-sky-300/18 text-sky-100" : "text-slate-400"
                  }`}
                >
                  Audit v5
                </button>
              </div>
            </div>
            <nav className="flex-1 px-4 py-3 space-y-1 overflow-y-auto">
              {workspaceMode === "adds" &&
                NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => {
                        setActiveTab(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium cursor-pointer ${
                        active ? "bg-sky-300/14 text-sky-100" : "text-slate-300 hover:text-sky-50"
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 relative z-10">
        <header className="h-16 px-4 lg:px-8 frost-header sticky top-0 z-30 flex items-center justify-between gap-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-300 hover:text-sky-50 cursor-pointer"
              aria-label="Menyuni ochish"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-xs sm:text-sm whitespace-nowrap truncate">
              <span className="text-slate-400 hidden sm:inline">
                {workspaceMode === "adds" ? "Sandbox" : "Server Audit"}
              </span>
              <span className="text-sky-200/30 hidden sm:inline">/</span>
              <span className="font-medium text-sky-50 truncate">
                {workspaceMode === "adds" ? currentNav.label : "Hybrid Security Audit v5"}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              onClick={() => setShowAuthModal(true)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                effectiveBearerToken || firebaseUser
                  ? "border-emerald-300/30 bg-emerald-400/10 text-emerald-200 hover:bg-emerald-400/16"
                  : "border-sky-200/20 bg-sky-300/10 text-sky-100 hover:bg-sky-300/16"
              }`}
            >
              <Lock className="w-3.5 h-3.5" />
              {firebaseUser
                ? `${
                    userRole === "admin"
                      ? "Admin"
                      : userRole === "analyst"
                        ? "Tahlilchi"
                        : userRole === "viewer"
                          ? "Kuzatuvchi"
                          : "Akkaunt"
                  }`
                : authToken
                  ? "Admin"
                  : "Kirish"}
            </button>
            <button
              onClick={handleCreateSnapshot}
              className="hidden sm:inline-flex px-3.5 py-2 rounded-xl border border-sky-200/16 bg-[#0F1E34]/75 hover:bg-[#162946] text-xs font-medium text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Snapshot
            </button>
            <button
              onClick={() => {
                if (killSwitchActive) {
                  setKillSwitchActive(false);
                  notify("Tizim odatiy sandbox rejimiga qaytarildi.");
                } else {
                  setShowKillModal(true);
                }
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                killSwitchActive
                  ? "bg-emerald-500/90 hover:bg-emerald-400 text-[#051a14]"
                  : "bg-rose-500/90 hover:bg-rose-400 text-white"
              }`}
            >
              <Power className="w-3.5 h-3.5" />
              {killSwitchActive ? "Qayta yoqish" : "Favqulodda o‘chirish"}
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-8 max-w-[1400px] w-full mx-auto">
          {workspaceMode === "audit" ? (
            <ServerAuditView
              auditHistory={auditHistory}
              onAddReport={handleAddAuditReport}
              onDeleteReport={handleDeleteAuditReport}
              onSendFindingToAdds={handleSendFindingToAdds}
              onSendAllHighToAdds={handleSendAllHighToAdds}
              onSwitchToAddsEvents={() => {
                setWorkspaceMode("adds");
                setActiveTab("events");
              }}
              authToken={effectiveBearerToken}
              authConfigured={authConfigured}
              onRequireAuth={() => setShowAuthModal(true)}
            />
          ) : (
            <>
              {activeTab === "overview" && (
                <OverviewTab
                  events={events}
                  physicsSeries={physicsSeries}
                  models={models}
                  mode={mode}
                  onModeChange={(next) => {
                    setMode(next);
                    notify(`Rejim o‘zgartirildi: ${deploymentModeLabel(next)}`);
                  }}
                  onNavigate={setActiveTab}
                  onSelectEvent={setSelectedEvent}
                  killSwitchActive={killSwitchActive}
                  simRunning={simRunning}
                  onToggleSim={() => setSimRunning((v) => !v)}
                  simSpeed={simSpeed}
                  onSetSimSpeed={setSimSpeed}
                  simWave={simWave}
                  onSetSimWave={setSimWave}
                  onInjectBurst={handleInjectBurst}
                  thresholds={thresholds}
                  onThresholdsChange={setThresholds}
                  authToken={effectiveBearerToken}
                  onRequireAuth={() => setShowAuthModal(true)}
                />
              )}

              {activeTab === "honeypot" && (
                <HoneypotLabTab
                  onAddEvent={handleAddEvent}
                  killSwitchActive={killSwitchActive}
                  thresholds={thresholds}
                />
              )}

              {activeTab === "graph" && <BehaviorGraphTab events={events} />}

              {activeTab === "events" && (
                <EventsAuditTab
                  events={events}
                  selectedEvent={selectedEvent}
                  onSelectEvent={setSelectedEvent}
                  onApproveAction={handleApproveAction}
                />
              )}

              {activeTab === "models" && (
                <ModelsRegistryTab
                  models={models}
                  quarantine={quarantine}
                  activeLearning={activeLearning}
                  onRollbackModel={handleRollbackModel}
                  onPromoteShadow={handlePromoteShadow}
                  onQuarantineDecision={handleQuarantineDecision}
                  onTrainNewModel={handleTrainNewModel}
                />
              )}

              {activeTab === "active_learning" && (
                <ActiveLearningTab items={activeLearning} onResolve={handleActiveLearningResolve} />
              )}

              {activeTab === "fraud" && <FraudAnalyzerTab />}

              {activeTab === "architecture" && (
                <ArchitectureTab
                  snapshots={snapshots}
                  outboundBlocked={outboundBlocked}
                  onToggleOutbound={() => {
                    setOutboundBlocked((v) => !v);
                    notify(!outboundBlocked ? "Chiquvchi trafik cheklandi." : "Diqqat: chiquvchi trafik cheklovi olib tashlandi.");
                  }}
                  onCreateSnapshot={handleCreateSnapshot}
                  onRestoreSnapshot={handleRestoreSnapshot}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Kill Switch Modal */}
      {showKillModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#040812]/80 backdrop-blur-sm">
          <div className="w-full max-w-md frost-panel-solid rounded-2xl p-6 space-y-4">
            <h2 className="text-lg font-semibold text-sky-50">Favqulodda o‘chirishni tasdiqlang</h2>
            <p className="text-xs text-slate-300/85 leading-relaxed">
              Bu amal jonli simulyatsiyani, Smart Honeypot LLM dialogini va faol yo‘naltirishni darhol to‘xtatadi. Audit loglash saqlanib qoladi.
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                onClick={() => setShowKillModal(false)}
                className="px-4 py-2 rounded-xl border border-sky-200/18 bg-[#0B1628] hover:bg-[#132440] text-xs font-medium text-slate-100 cursor-pointer"
              >
                Bekor qilish
              </button>
              <button
                onClick={() => {
                  setKillSwitchActive(true);
                  setShowKillModal(false);
                  notify("Favqulodda o‘chirish (Kill Switch) faollashtirildi.");
                }}
                className="px-4 py-2 rounded-xl bg-rose-500 hover:bg-rose-400 text-xs font-medium text-white cursor-pointer"
              >
                O‘chirishni tasdiqlash
              </button>
            </div>
          </div>
        </div>
      )}

      <SecurityAccessModal
        open={showAuthModal}
        onClose={() => setShowAuthModal(false)}
        firebaseUser={firebaseUser}
        userRole={userRole}
        onGoogleSignIn={handleGoogleSignIn}
        onGoogleSignOut={handleGoogleSignOut}
        authConfigured={authConfigured}
        passcodeUnlocked={Boolean(authToken)}
        onPasscodeSubmit={handlePasscodeSubmit}
        onPasscodeLogout={handleLogout}
      />

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl frost-panel-solid text-xs text-sky-50 shadow-xl max-w-sm">
          {toast}
        </div>
      )}
    </div>
  );
}
