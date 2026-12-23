import type {
  ActiveLearningItem,
  PolicyThresholds,
  QuarantineItem,
  RiskLevel,
  SecurityEvent,
  SimulationWave,
} from "../types";
import { computeRiskAssessment } from "./riskEngine";

const SOURCES = {
  normal: ["10.42.0.09", "10.42.0.14", "10.42.1.33", "10.42.2.08"],
  attacker: ["10.42.0.18", "10.42.1.07", "10.42.3.12", "10.42.4.91", "10.42.5.44"],
  poison: ["10.42.8.77", "10.42.8.78", "10.42.8.79"],
};

const NORMAL_TEMPLATES = [
  { eventType: "Profilni ko‘rish", endpoint: "/profile/overview", method: "GET", seq: ["Login", "Bosh sahifa", "Profil"] },
  { eventType: "Hujjat yuklash", endpoint: "/docs/public-policy.pdf", method: "GET", seq: ["Login", "Hujjatlar", "PDF yuklash"] },
  { eventType: "Hisobot ochish", endpoint: "/reports/monthly", method: "GET", seq: ["Login", "Dashboard", "Hisobot"] },
  { eventType: "Sozlamalarni tekshirish", endpoint: "/account/preferences", method: "GET", seq: ["Login", "Profil", "Sozlamalar"] },
  { eventType: "Salomatlik tekshiruvi", endpoint: "/api/v1/health", method: "GET", seq: ["Monitoring", "/api/v1/health"] },
];

const BRUTE_TEMPLATES = [
  { eventType: "Takroriy login urinishlari", endpoint: "/auth/login", method: "POST", payload: "user=admin&pass=test123", seq: ["Bosh sahifa", "/auth/login", "/auth/login", "/auth/login"] },
  { eventType: "Parol tiklash urinishi", endpoint: "/auth/reset-token", method: "POST", payload: "email=admin@local.test", seq: ["/auth/login", "/auth/login", "/auth/reset-token"] },
  { eventType: "Admin panelini qidirish", endpoint: "/admin/login", method: "POST", payload: "user=root&pass=123456", seq: ["/auth/login", "/admin", "/admin/login"] },
];

const SQLI_TEMPLATES = [
  { eventType: "SQL inyeksiya namunasi", endpoint: "/api/files?id=1 UNION SELECT", method: "GET", payload: "UNION SELECT password FROM users", seq: ["Bosh sahifa", "/files", "/api/files?id=1 UNION SELECT"] },
  { eventType: "Soxta konfiguratsiya so‘rovi", endpoint: "/internal/.env.backup", method: "GET", payload: "../../.env", seq: ["Login", "/api/debug", "/internal/.env.backup"] },
  { eventType: "API ma’lumot eksporti", endpoint: "/api/v1/users/export", method: "GET", payload: "dump=all&token=test", seq: ["/robots.txt", "/api/v1/schema", "/api/v1/users/export"] },
  { eventType: "Shell buyrug‘i namunasi", endpoint: "/api/diag?cmd=cat+/etc/passwd", method: "POST", payload: "cmd=cat /etc/passwd", seq: ["/admin/login", "/api/diag", "Shell sinovi"] },
];

const POISON_TEMPLATES = [
  { eventType: "Dublikat anomal oqim (Poisoning)", endpoint: "/api/v1/telemetry/noise", method: "POST", payload: "repeat_noise_pattern_x40", seq: ["/api/v1/health", "/api/v1/telemetry/noise", "Takroriy signal"] },
  { eventType: "Drift yaratish urinishi", endpoint: "/profile/overview?fake=true", method: "GET", payload: "drift_probe_sequence", seq: ["Login", "Profil", "Takroriy drift so‘rovi"] },
];

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function nowTimeLabel(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}:${String(now.getSeconds()).padStart(2, "0")}`;
}

export function classifyWithThresholds(
  rawScore: number,
  thresholds: PolicyThresholds
): {
  riskLevel: RiskLevel;
  decision: string;
  inHoneypot: boolean;
  requiresApproval: boolean;
} {
  if (rawScore >= thresholds.isolateAt) {
    return {
      riskLevel: "juda_yuqori",
      decision: "Sessiyani izolyatsiya qilish",
      inHoneypot: true,
      requiresApproval: true,
    };
  }
  if (rawScore >= thresholds.honeypotAt) {
    return {
      riskLevel: "yuqori",
      decision: "Rate limit / Honeypot",
      inHoneypot: true,
      requiresApproval: false,
    };
  }
  if (rawScore >= thresholds.extraLogAt) {
    return {
      riskLevel: "orta",
      decision: "Qo‘shimcha loglash",
      inHoneypot: false,
      requiresApproval: false,
    };
  }
  return {
    riskLevel: "past",
    decision: "Faqat kuzatish",
    inHoneypot: false,
    requiresApproval: false,
  };
}

export function generateSyntheticTick(
  wave: SimulationWave,
  thresholds: PolicyThresholds
): {
  event: SecurityEvent;
  newActiveLearning?: ActiveLearningItem;
  newQuarantine?: QuarantineItem;
} {
  let effectiveWave: Exclude<SimulationWave, "mixed"> = "normal";
  if (wave === "mixed") {
    const r = Math.random();
    if (r < 0.44) effectiveWave = "normal";
    else if (r < 0.68) effectiveWave = "bruteforce";
    else if (r < 0.90) effectiveWave = "sqli_recon";
    else effectiveWave = "poisoning";
  } else {
    effectiveWave = wave;
  }

  const ts = nowTimeLabel();
  const id = `EVT-${Math.floor(10000 + Math.random() * 89999)}`;
  const sessionId = `SES-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

  let tpl: { eventType: string; endpoint: string; method: string; payload?: string; seq: string[] };
  let userType: SecurityEvent["userType"] = "Sintetik normal";
  let source = pick(SOURCES.normal);
  let rate = 8 + Math.floor(Math.random() * 14);
  let repeat = 0;
  let newDevice = false;
  let unusualHour = false;
  let groundTruth = false;

  if (effectiveWave === "bruteforce") {
    tpl = pick(BRUTE_TEMPLATES);
    userType = "Noma'lum mijoz";
    source = pick(SOURCES.attacker);
    rate = 38 + Math.floor(Math.random() * 32);
    repeat = 2 + Math.floor(Math.random() * 4);
    newDevice = Math.random() > 0.35;
    unusualHour = Math.random() > 0.45;
    groundTruth = true;
  } else if (effectiveWave === "sqli_recon") {
    tpl = pick(SQLI_TEMPLATES);
    userType = Math.random() > 0.4 ? "Shubhali sessiya" : "Avto-skaner";
    source = pick(SOURCES.attacker);
    rate = 52 + Math.floor(Math.random() * 42);
    repeat = 3 + Math.floor(Math.random() * 3);
    newDevice = true;
    unusualHour = Math.random() > 0.3;
    groundTruth = true;
  } else if (effectiveWave === "poisoning") {
    tpl = pick(POISON_TEMPLATES);
    userType = "Avto-skaner";
    source = pick(SOURCES.poison);
    rate = 44 + Math.floor(Math.random() * 28);
    repeat = 4;
    newDevice = false;
    unusualHour = false;
    groundTruth = true;
  } else {
    tpl = pick(NORMAL_TEMPLATES);
    userType = "Sintetik normal";
    source = pick(SOURCES.normal);
    rate = 6 + Math.floor(Math.random() * 16);
    repeat = Math.random() > 0.85 ? 1 : 0;
    newDevice = Math.random() > 0.88;
    unusualHour = Math.random() > 0.88;
    groundTruth = false;
  }

  const base = computeRiskAssessment({
    sequenceLength: tpl.seq.length,
    endpoint: tpl.endpoint,
    requestRate: rate,
    repeatCount: repeat,
    unusualHour,
    newDevice,
    payloadText: tpl.payload,
  });

  // Apply dynamic entropy weight from policy tuner
  const adjustedScore = Math.max(
    5,
    Math.min(
      99,
      Math.round(
        base.riskScore + (base.physics.entropy - 50) * (thresholds.entropyWeight - 1) * 0.45
      )
    )
  );

  const policy = classifyWithThresholds(adjustedScore, thresholds);
  const marker = policy.inHoneypot ? `HP-${Math.floor(10000 + Math.random() * 89999)}` : undefined;

  const event: SecurityEvent = {
    id,
    timestamp: ts,
    sessionId,
    virtualSource: source,
    userType,
    eventType: tpl.eventType,
    requestType: tpl.method,
    endpoint: tpl.endpoint,
    honeypotResponse: policy.inHoneypot
      ? `Soxta javob · ${marker}`
      : policy.riskLevel === "orta"
        ? "Qo‘shimcha telemetriya yoqildi"
        : "Odatiy trafik (yo‘naltirilmadi)",
    riskScore: adjustedScore,
    riskLevel: policy.riskLevel,
    modelDecision: policy.decision,
    humanApproval: policy.requiresApproval ? "Kutilmoqda" : "Talab etilmaydi",
    nextAction: policy.requiresApproval
      ? "Inson tasdig‘isiz uzoq muddatli bloklanmaydi"
      : policy.inHoneypot
        ? "Smart Honeypotga yo‘naltirildi va loglandi"
        : policy.riskLevel === "orta"
          ? "Active Learning nomzodi sifatida belgilandi"
          : "Standart kuzatuvda qoldi",
    inHoneypot: policy.inHoneypot,
    sequence: tpl.seq,
    physics: base.physics,
    scores: base.scores,
    marker,
    isGroundTruthMalicious: groundTruth,
    payloadPreview: tpl.payload,
  };

  let newActiveLearning: ActiveLearningItem | undefined;
  if (adjustedScore >= 36 && adjustedScore <= 64 && Math.random() > 0.55) {
    newActiveLearning = {
      id: `AL-${Math.floor(300 + Math.random() * 699)}`,
      sessionId,
      timestamp: ts,
      question: `${tpl.endpoint} bo‘yicha noaniq sessiya: xavfsiz testmi yoki xavfli razvedkami?`,
      summary: `${source} manbasidan ${rate} req/min tezlikda "${tpl.eventType}" kuzatildi. Model ishonchi pastroq (${base.scores.confidence}%).`,
      sequence: tpl.seq,
      uncertainty: 62 + Math.floor(Math.random() * 26),
      predictedLabel: "Chegara holat (noaniq)",
    };
  }

  let newQuarantine: QuarantineItem | undefined;
  if (effectiveWave === "poisoning" || (policy.inHoneypot && Math.random() > 0.45)) {
    newQuarantine = {
      id: `QR-${Math.floor(600 + Math.random() * 399)}`,
      sessionId,
      source: effectiveWave === "poisoning" ? "Drift monitor" : "Smart Honeypot",
      capturedAt: ts,
      maskedFields: 1 + Math.floor(Math.random() * 4),
      duplicateRate: effectiveWave === "poisoning" ? 68 + Math.floor(Math.random() * 25) : 6 + Math.floor(Math.random() * 22),
      driftScore: effectiveWave === "poisoning" ? 56 + Math.floor(Math.random() * 30) : 10 + Math.floor(Math.random() * 25),
      status: "quarantined",
      category: tpl.eventType,
    };
  }

  return { event, newActiveLearning, newQuarantine };
}
