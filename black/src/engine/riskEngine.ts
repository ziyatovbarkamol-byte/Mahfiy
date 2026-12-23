import type { DeploymentMode, ModelScores, PhysicsSignals, RiskLevel } from "../types";

export function scoreToRiskLevel(score: number): RiskLevel {
  if (score >= 80) return "juda_yuqori";
  if (score >= 58) return "yuqori";
  if (score >= 34) return "orta";
  return "past";
}

export function riskLevelLabel(level: RiskLevel): string {
  switch (level) {
    case "past":
      return "Past";
    case "orta":
      return "O‘rta";
    case "yuqori":
      return "Yuqori";
    case "juda_yuqori":
      return "Juda yuqori";
  }
}

export function riskLevelColorClass(level: RiskLevel): string {
  switch (level) {
    case "past":
      return "text-emerald-400";
    case "orta":
      return "text-amber-400";
    case "yuqori":
      return "text-orange-400";
    case "juda_yuqori":
      return "text-red-400";
  }
}

export function riskLevelBarColor(level: RiskLevel): string {
  switch (level) {
    case "past":
      return "bg-emerald-500";
    case "orta":
      return "bg-amber-500";
    case "yuqori":
      return "bg-orange-500";
    case "juda_yuqori":
      return "bg-red-500";
  }
}

export function deploymentModeLabel(mode: DeploymentMode): string {
  switch (mode) {
    case "observe_only":
      return "Observe-only";
    case "shadow_mode":
      return "Shadow mode";
    case "limited_active":
      return "Cheklangan faol himoya";
  }
}

export function computeRiskAssessment(input: {
  sequenceLength: number;
  endpoint: string;
  requestRate: number; // req/min
  repeatCount: number;
  unusualHour: boolean;
  newDevice: boolean;
  payloadText?: string;
}): {
  riskScore: number;
  riskLevel: RiskLevel;
  scores: ModelScores;
  physics: PhysicsSignals;
  decision: string;
  nextAction: string;
  redirectToHoneypot: boolean;
  requiresHumanApproval: boolean;
} {
  const lowerEndpoint = input.endpoint.toLowerCase();
  const payload = (input.payloadText || "").toLowerCase();

  const isSensitiveEndpoint = /admin|backup|config|secret|\.env|dump|debug|users|internal/.test(lowerEndpoint);
  const isSuspiciousPayload = /select|union|\.\.\/|passwd|root|token|apikey|script|cmd|bash|parol/.test(payload);

  const anomaly = Math.min(
    98,
    Math.round(
      14 +
        (input.requestRate > 40 ? 34 : input.requestRate * 0.7) +
        (input.newDevice ? 14 : 0) +
        (input.unusualHour ? 11 : 0) +
        (isSensitiveEndpoint ? 22 : 0) +
        Math.min(18, input.repeatCount * 5)
    )
  );

  const behavior = Math.min(
    97,
    Math.round(
      12 +
        input.sequenceLength * 11 +
        (isSensitiveEndpoint ? 24 : 0) +
        (isSuspiciousPayload ? 25 : 0)
    )
  );

  const graph = Math.min(
    96,
    Math.round(
      16 +
        (input.newDevice ? 18 : 4) +
        (isSensitiveEndpoint ? 32 : 8) +
        Math.min(26, input.repeatCount * 7)
    )
  );

  const entropy = Math.min(
    99,
    Math.round(
      24 +
        (isSuspiciousPayload ? 36 : 0) +
        (isSensitiveEndpoint ? 18 : 0) +
        Math.min(20, input.sequenceLength * 4)
    )
  );

  const energy = Math.min(
    99,
    Math.round(15 + Math.min(60, input.requestRate * 0.9) + (isSuspiciousPayload ? 20 : 0))
  );

  const density = Math.min(99, Math.round(10 + Math.min(72, input.requestRate * 1.1)));
  const changeRate = Math.min(98, Math.round(12 + input.repeatCount * 14 + (isSensitiveEndpoint ? 24 : 0)));
  const stateSwitches = Math.max(1, input.sequenceLength + (isSensitiveEndpoint ? 2 : 0));
  const timeOscillation = Math.min(95, Math.round(18 + (input.unusualHour ? 25 : 0) + Math.min(45, input.repeatCount * 9)));

  const physicsScore = Math.round(
    entropy * 0.28 + energy * 0.24 + density * 0.2 + changeRate * 0.16 + timeOscillation * 0.12
  );

  const riskScore = Math.min(
    99,
    Math.round(anomaly * 0.3 + behavior * 0.28 + graph * 0.24 + physicsScore * 0.18)
  );

  const riskLevel = scoreToRiskLevel(riskScore);
  const confidence = Math.max(62, Math.min(96, 91 - Math.abs(anomaly - behavior) * 0.3));

  let decision = "Faqat kuzatish";
  let nextAction = "Standart logga yozildi";
  let redirectToHoneypot = false;
  let requiresHumanApproval = false;

  if (riskLevel === "juda_yuqori") {
    decision = "Sessiyani izolyatsiya qilish";
    nextAction = "Smart Honeypotga qat'iy yo‘naltirish va inson tasdig‘ini kutish";
    redirectToHoneypot = true;
    requiresHumanApproval = true;
  } else if (riskLevel === "yuqori") {
    decision = "Rate limit / Honeypot";
    nextAction = "Shubhali sessiya Smart Honeypot muhitiga yo‘naltirildi";
    redirectToHoneypot = true;
  } else if (riskLevel === "orta") {
    decision = "Qo‘shimcha loglash";
    nextAction = "Kengaytirilgan telemetriya yoqildi";
  }

  return {
    riskScore,
    riskLevel,
    scores: {
      anomaly,
      behavior,
      graph,
      physics: physicsScore,
      confidence: Math.round(confidence),
    },
    physics: {
      entropy,
      energy,
      density,
      changeRate,
      stateSwitches,
      timeOscillation,
    },
    decision,
    nextAction,
    redirectToHoneypot,
    requiresHumanApproval,
  };
}
