import { useEffect, useState } from "react";
import type { User } from "firebase/auth";
import {
  Check,
  Copy,
  KeyRound,
  Lock,
  LogOut,
  RefreshCw,
  ScrollText,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import {
  appendAuditLog,
  assignTeamRole,
  formatFriendlyFirebaseError,
  listCloudAuditLogs,
  listTeamRoles,
  type AppRole,
  type CloudAuditLog,
  type TeamRoleRecord,
} from "../firebase/firestoreService";

type ModalTab = "auth" | "roles" | "logs";

interface SecurityAccessModalProps {
  open: boolean;
  onClose: () => void;
  firebaseUser: User | null;
  userRole: AppRole;
  onGoogleSignIn: () => Promise<void>;
  onGoogleSignOut: () => Promise<void>;
  authConfigured: boolean;
  passcodeUnlocked: boolean;
  onPasscodeSubmit: (password: string) => Promise<void>;
  onPasscodeLogout: () => Promise<void>;
}

const ROLE_LABELS: Record<AppRole, string> = {
  admin: "Administrator",
  analyst: "Tahlilchi",
  viewer: "Kuzatuvchi",
  unassigned: "Ruxsat kutilmoqda",
};

const ROLE_DESCRIPTIONS: Record<AppRole, string> = {
  admin: "To‘liq boshqaruv va ruxsatlar",
  analyst: "Skanerlash va qaror tasdiqlash",
  viewer: "Faqat hisobotlarni ko‘rish",
  unassigned: "Admin rol berishini kuting",
};

const ACTION_LABELS: Record<string, string> = {
  AUTH_LOGIN: "Tizimga kirildi",
  AUTH_LOGOUT: "Tizimdan chiqildi",
  ROLE_UPDATED: "Rol yangilandi",
  AUDIT_RUN: "Audit bajarildi",
  AUDIT_SAVED: "Hisobot saqlandi",
  AUDIT_DELETED: "Hisobot o‘chirildi",
  AUDIT_IMPORTED: "JSON import qilindi",
  REPORT_EXPORTED: "Hisobot yuklab olindi",
  EVENT_PROMOTED: "Hodisa bulutga saqlandi",
  EVENT_APPROVED: "Hodisa tasdiqlandi",
  EVENT_REJECTED: "Hodisa rad etildi",
  KILL_SWITCH_TOGGLED: "Favqulodda holat o‘zgardi",
  MODE_CHANGED: "Rejim o‘zgartirildi",
};

export function SecurityAccessModal({
  open,
  onClose,
  firebaseUser,
  userRole,
  onGoogleSignIn,
  onGoogleSignOut,
  authConfigured,
  passcodeUnlocked,
  onPasscodeSubmit,
  onPasscodeLogout,
}: SecurityAccessModalProps) {
  const [tab, setTab] = useState<ModalTab>("auth");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copiedUid, setCopiedUid] = useState(false);

  // RBAC state
  const [roles, setRoles] = useState<TeamRoleRecord[]>([]);
  const [rolesLoading, setRolesLoading] = useState(false);
  const [newUid, setNewUid] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newRole, setNewRole] = useState<"admin" | "analyst" | "viewer">("analyst");

  // Immutable Audit Logs state
  const [logs, setLogs] = useState<CloudAuditLog[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);

  const isAdmin = userRole === "admin";
  const isTeam = userRole === "admin" || userRole === "analyst" || userRole === "viewer";

  useEffect(() => {
    if (!open) return;
    setError(null);
    setNotice(null);
    if (tab === "roles" && isAdmin && firebaseUser) {
      setRolesLoading(true);
      listTeamRoles()
        .then(setRoles)
        .catch((err) => setError(formatFriendlyFirebaseError(err, "Rollarni yuklab bo‘lmadi.")))
        .finally(() => setRolesLoading(false));
    }
    if (tab === "logs" && isTeam && firebaseUser) {
      setLogsLoading(true);
      listCloudAuditLogs(40)
        .then(setLogs)
        .catch((err) => setError(formatFriendlyFirebaseError(err, "Audit jurnalini yuklab bo‘lmadi.")))
        .finally(() => setLogsLoading(false));
    }
  }, [open, tab, isAdmin, isTeam, firebaseUser]);

  if (!open) return null;

  function handleCopyUid() {
    if (!firebaseUser?.uid) return;
    navigator.clipboard?.writeText(firebaseUser.uid).catch(() => {});
    setCopiedUid(true);
    setTimeout(() => setCopiedUid(false), 1800);
  }

  async function handleGoogleLogin() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await onGoogleSignIn();
      setNotice("Google akkaunt orqali muvaffaqiyatli kirildi.");
    } catch (err) {
      setError(formatFriendlyFirebaseError(err, "Google bilan kirishda xatolik yuz berdi."));
    } finally {
      setBusy(false);
    }
  }

  async function handlePasscodeForm(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!password) {
      setError("Admin parolini kiriting.");
      return;
    }
    setBusy(true);
    try {
      await onPasscodeSubmit(password);
      setPassword("");
      setNotice(authConfigured ? "Admin sessiyasi ochildi." : "Admin paroli muvaffaqiyatli o‘rnatildi.");
    } catch (err) {
      setError(formatFriendlyFirebaseError(err, "Parolni tasdiqlab bo‘lmadi."));
    } finally {
      setBusy(false);
    }
  }

  async function handleAssignRole(e: React.FormEvent) {
    e.preventDefault();
    if (!firebaseUser || !isAdmin) return;
    setError(null);
    setNotice(null);
    if (!newUid.trim() || !newEmail.trim()) {
      setError("Foydalanuvchi identifikatori (UID) va elektron pochtani kiriting.");
      return;
    }
    setBusy(true);
    try {
      await assignTeamRole(newUid.trim(), newEmail.trim(), newRole, firebaseUser);
      await appendAuditLog(firebaseUser, {
        action: "ROLE_UPDATED",
        target: newEmail.trim(),
        details: `Rol «${ROLE_LABELS[newRole]}» etib belgilandi`,
        severity: "HIGH",
      });
      const updated = await listTeamRoles();
      setRoles(updated);
      setNewUid("");
      setNewEmail("");
      setNotice("Yangi rol saqlandi va audit jurnaliga yozildi.");
    } catch (err) {
      setError(formatFriendlyFirebaseError(err, "Rolni saqlashda xatolik yuz berdi."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-[#040812]/80 backdrop-blur-sm overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[88vh] my-auto flex flex-col frost-panel-solid rounded-2xl overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-6 py-4 border-b border-sky-200/12 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-sky-300/12 border border-sky-200/20 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4 h-4 text-sky-200" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-sky-50 leading-snug truncate">
                Xavfsizlik va kirish
              </h2>
              <p className="text-xs text-slate-400 truncate">
                Akkaunt boshqaruvi, jamoa rollari va audit jurnali
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-sky-50 hover:bg-sky-200/10 transition-colors cursor-pointer shrink-0"
            aria-label="Yopish"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-6 flex items-center gap-6 border-b border-sky-200/10 overflow-x-auto shrink-0">
          {(
            [
              { id: "auth", label: "Akkaunt", icon: Lock },
              { id: "roles", label: "Jamoa va rollar", icon: Users },
              { id: "logs", label: "Audit jurnali", icon: ScrollText },
            ] as Array<{ id: ModalTab; label: string; icon: typeof Lock }>
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-2 py-3 text-xs font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  active
                    ? "border-sky-300 text-sky-100"
                    : "border-transparent text-slate-400 hover:text-slate-100"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto space-y-4 flex-1">
          {error && (
            <div className="text-xs text-rose-100 border border-rose-400/25 bg-rose-500/12 rounded-xl px-4 py-3 leading-relaxed">
              {error}
            </div>
          )}
          {notice && (
            <div className="text-xs text-emerald-100 border border-emerald-400/25 bg-emerald-500/12 rounded-xl px-4 py-3 leading-relaxed">
              {notice}
            </div>
          )}

          {tab === "auth" && (
            <div className="space-y-4">
              {/* Primary: Google Account */}
              <div className="bg-[#081222]/85 border border-sky-200/12 rounded-xl p-5 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-0.5">
                    <h3 className="text-sm font-semibold text-sky-50">Google akkaunt</h3>
                    <p className="text-xs text-slate-400">
                      Bulut bazasiga ulanish va rol asosida kirish
                    </p>
                  </div>
                  <span
                    className={`text-xs font-medium shrink-0 ${
                      firebaseUser ? "text-emerald-300" : "text-slate-400"
                    }`}
                  >
                    {firebaseUser ? "Ulangan" : "Ulanmagan"}
                  </span>
                </div>

                {firebaseUser ? (
                  <div className="space-y-4 pt-3 border-t border-sky-200/10">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                      <div className="space-y-1">
                        <span className="text-slate-400 block">Elektron pochta</span>
                        <span className="text-sky-50 font-medium break-all">
                          {firebaseUser.email}
                        </span>
                      </div>
                      <div className="space-y-1">
                        <span className="text-slate-400 block">Ruxsat darajasi</span>
                        <span className="text-sky-200 font-medium">
                          {ROLE_LABELS[userRole]}
                        </span>
                        <span className="text-[11px] text-slate-400 block">
                          {ROLE_DESCRIPTIONS[userRole]}
                        </span>
                      </div>
                      <div className="sm:col-span-2 space-y-1">
                        <span className="text-slate-400 block">Foydalanuvchi identifikatori (UID)</span>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px] text-slate-300 break-all select-all">
                            {firebaseUser.uid}
                          </span>
                          <button
                            type="button"
                            onClick={handleCopyUid}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-sky-200/15 bg-[#0E1B30] hover:bg-[#162946] text-[11px] font-medium text-slate-200 transition-colors cursor-pointer shrink-0"
                          >
                            {copiedUid ? <Check className="w-3 h-3 text-emerald-300" /> : <Copy className="w-3 h-3" />}
                            {copiedUid ? "Nusxalandi" : "Nusxalash"}
                          </button>
                        </div>
                      </div>
                    </div>

                    <button
                      onClick={onGoogleSignOut}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-sky-200/16 bg-[#0E1B30] hover:bg-[#162946] text-xs font-medium text-slate-100 transition-colors cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Akkauntdan chiqish
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3 pt-1">
                    <p className="text-xs text-slate-300/85 leading-relaxed">
                      Hisobotlarni bulutda saqlash, jamoa a’zolariga rol biriktirish va audit jurnalini yuritish uchun Google akkauntingiz bilan kiring.
                    </p>
                    <button
                      onClick={handleGoogleLogin}
                      disabled={busy}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl frost-button-primary disabled:opacity-50 text-xs cursor-pointer transition-colors"
                    >
                      <ShieldCheck className="w-4 h-4" />
                      {busy ? "Kirilmoqda..." : "Google bilan kirish"}
                    </button>
                  </div>
                )}
              </div>

              {/* Secondary: Optional Server Passcode fallback */}
              <div className="bg-[#081222]/85 border border-sky-200/12 rounded-xl p-5 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2 text-sm font-semibold text-sky-50">
                      <KeyRound className="w-4 h-4 text-amber-300 shrink-0" />
                      <span>Zaxira admin paroli</span>
                    </div>
                    <p className="text-xs text-slate-400">
                      Google akkauntsiz server tekshiruvlarini bajarish uchun
                    </p>
                  </div>
                  <span
                    className={`text-xs font-medium shrink-0 ${
                      passcodeUnlocked ? "text-emerald-300" : "text-slate-400"
                    }`}
                  >
                    {passcodeUnlocked ? "Faol" : authConfigured ? "O‘rnatilgan" : "Sozlanmagan"}
                  </span>
                </div>

                {passcodeUnlocked ? (
                  <button
                    onClick={onPasscodeLogout}
                    className="px-4 py-2 rounded-xl border border-sky-200/16 bg-[#0E1B30] hover:bg-[#162946] text-xs font-medium text-slate-100 cursor-pointer"
                  >
                    Parol sessiyasini yopish
                  </button>
                ) : (
                  <form onSubmit={handlePasscodeForm} className="flex flex-col sm:flex-row gap-2.5 pt-1">
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={authConfigured ? "Admin parolini kiriting" : "Yangi parol (kamida 8 belgi)"}
                      className="flex-1 frost-input rounded-xl px-3.5 py-2.5 text-xs focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={busy}
                      className="px-4 py-2.5 rounded-xl border border-sky-200/18 bg-[#12243E] hover:bg-[#1a3154] text-xs font-medium text-sky-50 whitespace-nowrap cursor-pointer transition-colors"
                    >
                      {authConfigured ? "Kirish" : "O‘rnatish"}
                    </button>
                  </form>
                )}
              </div>
            </div>
          )}

          {tab === "roles" && (
            <div className="space-y-4">
              {!isAdmin ? (
                <div className="text-xs text-slate-300 bg-[#081222]/85 border border-sky-200/12 rounded-xl p-5 leading-relaxed">
                  Jamoa rollarini ko‘rish va tahrirlash faqat Administrator huquqiga ega Google akkaunt uchun ochiq.
                </div>
              ) : (
                <>
                  <form
                    onSubmit={handleAssignRole}
                    className="bg-[#081222]/85 border border-sky-200/12 rounded-xl p-5 space-y-3.5 text-xs"
                  >
                    <div className="space-y-0.5">
                      <h3 className="text-sm font-semibold text-sky-50">Xodimga rol biriktirish</h3>
                      <p className="text-xs text-slate-400">
                        Xodim birinchi marta kirib, o‘zining UID kodini yuborishi kerak
                      </p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <input
                        type="text"
                        value={newUid}
                        onChange={(e) => setNewUid(e.target.value)}
                        placeholder="Foydalanuvchi UID"
                        className="frost-input rounded-xl px-3 py-2.5 font-mono text-[11px] focus:outline-none"
                      />
                      <input
                        type="email"
                        value={newEmail}
                        onChange={(e) => setNewEmail(e.target.value)}
                        placeholder="xodim@kompaniya.uz"
                        className="frost-input rounded-xl px-3 py-2.5 focus:outline-none"
                      />
                      <select
                        value={newRole}
                        onChange={(e) => setNewRole(e.target.value as "admin" | "analyst" | "viewer")}
                        className="frost-input rounded-xl px-3 py-2.5 focus:outline-none cursor-pointer"
                      >
                        <option value="viewer">Kuzatuvchi (o‘qish)</option>
                        <option value="analyst">Tahlilchi (skan + tasdiq)</option>
                        <option value="admin">Administrator (to‘liq)</option>
                      </select>
                    </div>
                    <button
                      type="submit"
                      disabled={busy}
                      className="px-4 py-2 rounded-xl frost-button-primary cursor-pointer"
                    >
                      Rolni saqlash
                    </button>
                  </form>

                  <div className="bg-[#081222]/85 border border-sky-200/12 rounded-xl overflow-hidden">
                    <div className="px-5 py-3.5 border-b border-sky-200/10 text-xs font-semibold text-sky-50 flex items-center justify-between">
                      <span>Biriktirilgan foydalanuvchilar ({roles.length})</span>
                      {rolesLoading && <RefreshCw className="w-3.5 h-3.5 animate-spin text-sky-300" />}
                    </div>
                    {roles.length === 0 ? (
                      <div className="p-6 text-xs text-slate-400 text-center">
                        Hozircha faqat asosiy administrator faol.
                      </div>
                    ) : (
                      <div className="divide-y divide-sky-200/10 text-xs">
                        {roles.map((r) => (
                          <div key={r.uid} className="px-5 py-3 flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <div className="font-medium text-sky-50 truncate">{r.email}</div>
                              <div className="text-[11px] font-mono text-slate-400 truncate mt-0.5">{r.uid}</div>
                            </div>
                            <span className="text-sky-200 font-medium shrink-0">
                              {ROLE_LABELS[r.role]}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          )}

          {tab === "logs" && (
            <div className="space-y-3">
              {!isTeam ? (
                <div className="text-xs text-slate-300 bg-[#081222]/85 border border-sky-200/12 rounded-xl p-5 leading-relaxed">
                  Audit jurnalini ko‘rish uchun Google akkaunt bilan kiring va administrator tomonidan rol berilishini kuting.
                </div>
              ) : (
                <div className="bg-[#081222]/85 border border-sky-200/12 rounded-xl overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-sky-200/10 text-xs font-semibold text-sky-50 flex items-center justify-between">
                    <span>Oxirgi harakatlar ({logs.length})</span>
                    {logsLoading && <RefreshCw className="w-3.5 h-3.5 animate-spin text-sky-300" />}
                  </div>
                  {logs.length === 0 ? (
                    <div className="p-6 text-xs text-slate-400 text-center">
                      Hali birorta yozuv mavjud emas.
                    </div>
                  ) : (
                    <div className="divide-y divide-sky-200/10 text-xs max-h-[340px] overflow-y-auto">
                      {logs.map((l) => (
                        <div key={l.id} className="px-5 py-3.5 space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-sky-50">
                              {ACTION_LABELS[l.action] || l.action}
                            </span>
                            <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                              {l.createdAtLabel}
                            </span>
                          </div>
                          <div className="text-slate-200/90 leading-relaxed">{l.details}</div>
                          <div className="text-[11px] text-slate-400">
                            {l.actorEmail} · {l.target}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
