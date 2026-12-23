export type AppWorkspaceMode = "adds" | "audit";

export type RiskLevel = "past" | "orta" | "yuqori" | "juda_yuqori";

export type DeploymentMode = "observe_only" | "shadow_mode" | "limited_active";

export type AuditSeverity = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW" | "INFO";

export type TabId =
  | "overview"
  | "honeypot"
  | "graph"
  | "events"
  | "models"
  | "active_learning"
  | "fraud"
  | "architecture";

export type SimulationWave =
  | "mixed"
  | "normal"
  | "bruteforce"
  | "sqli_recon"
  | "poisoning";

export interface PolicyThresholds {
  extraLogAt: number;    // default 34
  honeypotAt: number;    // default 58
  isolateAt: number;     // default 80
  entropyWeight: number; // default 1.0 (0.5 .. 1.8)
}

export interface PhysicsSignals {
  entropy: number;        // 0..100
  energy: number;         // 0..100
  density: number;        // 0..100
  changeRate: number;     // 0..100
  stateSwitches: number;  // count
  timeOscillation: number;// 0..100
}

export interface PhysicsPoint {
  time: string;
  entropy: number;
  energy: number;
  density: number;
  changeRate: number;
  risk: number;
  threshold: number;
}

export interface ModelScores {
  anomaly: number;
  behavior: number;
  graph: number;
  physics: number;
  confidence: number;
}

export interface SecurityEvent {
  id: string;
  timestamp: string;
  sessionId: string;
  virtualSource: string;
  userType: "Sintetik normal" | "Noma'lum mijoz" | "Avto-skaner" | "Shubhali sessiya";
  eventType: string;
  requestType: string;
  endpoint: string;
  honeypotResponse: string;
  riskScore: number;
  riskLevel: RiskLevel;
  modelDecision: string;
  humanApproval: "Kutilmoqda" | "Tasdiqlangan" | "Rad etilgan" | "Talab etilmaydi";
  nextAction: string;
  inHoneypot: boolean;
  sequence: string[];
  physics: PhysicsSignals;
  scores: ModelScores;
  marker?: string;
  isGroundTruthMalicious?: boolean;
  payloadPreview?: string;
}

export interface ModelVersion {
  version: string;
  datasetVersion: string;
  features: string;
  precision: number;
  recall: number;
  f1: number;
  falsePositive: number;
  falseNegative: number;
  latencyMs: number;
  releasedAt: string;
  approver: string;
  status: "active" | "shadow" | "candidate" | "rolled_back" | "archived";
  rollbackAvailable: boolean;
  notes: string;
}

export interface ActiveLearningItem {
  id: string;
  sessionId: string;
  timestamp: string;
  question: string;
  summary: string;
  sequence: string[];
  uncertainty: number; // 0..100
  predictedLabel: string;
  resolution?: "benign_test" | "malicious" | "unclear";
  resolvedAt?: string;
}

export interface QuarantineItem {
  id: string;
  sessionId: string;
  source: string;
  capturedAt: string;
  maskedFields: number;
  duplicateRate: number;
  driftScore: number;
  status: "quarantined" | "verified" | "rejected";
  category: string;
}

export interface GraphNode {
  id: string;
  label: string;
  sublabel: string;
  kind: "subject" | "session" | "device" | "endpoint" | "resource" | "response";
  x: number;
  y: number;
  risk: number;
  details: string;
}

export interface GraphEdge {
  from: string;
  to: string;
  label: string;
  suspicious?: boolean;
}

export interface SandboxSnapshot {
  id: string;
  name: string;
  createdAt: string;
  eventCount: number;
  activeModel: string;
  mode: DeploymentMode;
  note: string;
}

export interface FraudAnalysisResult {
  analysis: {
    riskLevel: RiskLevel;
    riskScore: number;
    verdictTitle: string;
    signals: Array<{
      category: string;
      finding: string;
      severity: "past" | "orta" | "yuqori";
    }>;
    explanation: string;
    advice: string[];
  };
  linguistic: {
    mixedScriptWords: string[];
    urls: string[];
    phones: string[];
    urgencyHits: string[];
    codeHits: string[];
    moneyHits: string[];
    threatHits: string[];
    orgHits: string[];
    exclamationCount: number;
    upperRatio: number;
  };
  maskedCount: number;
}

export interface AuditFinding {
  severity: AuditSeverity;
  category: string;
  source: "black-box" | "grey-box" | "white-box" | "correlation" | string;
  host: string;
  title: string;
  evidence: string;
  remediation: string;
  score: number;
}

export interface AuditPort {
  port: number;
  proto: string;
  state: string;
  service: string;
  version: string;
  risk: AuditSeverity | string;
  score: number;
  recommendation: string;
}

export interface AuditHost {
  ip: string;
  os: string;
  ports: AuditPort[];
  host_port_score?: number;
}

export interface AuditCorrelationRow {
  port: string;
  internal_bind: string;
  external_state: string;
  analysis: string;
}

export interface SslAuditResult {
  port: number;
  reachable: boolean;
  verified: boolean;
  verify_error: string;
  cn: string;
  issuer: string;
  not_after: string;
  days_left: number | null;
  protocol: string;
  cipher: string;
  tls_versions: Record<string, boolean | null>;
}

export interface SshAuditResult {
  port: number;
  banner: string;
  kex: string[];
  host_keys: string[];
  ciphers_s2c: string[];
  macs_s2c: string[];
  weak_items: string[];
}

export interface HttpAuditResult {
  url: string;
  status: number;
  present: Record<string, string>;
  missing: Array<{ label: string; severity: AuditSeverity; score: number; desc: string }>;
  cookie_issues: string[];
  redirect_to_https: boolean | null;
  cors_issue: boolean;
}

export interface DnsAuditResult {
  checked: boolean;
  spf: string | null;
  dmarc: string | null;
  caa: string[] | null;
  mx: string[];
  cnames?: string[];
}

export interface EngineCapabilities {
  nmap: boolean;
  openssl: boolean;
  dig: boolean;
  whois: boolean;
  python3: boolean;
  mode: "nmap-hybrid" | "native-hybrid";
}

export interface AuditReport {
  meta: {
    tool_version: string;
    engine?: "nmap-hybrid" | "native-hybrid" | "imported-json" | string;
    target: string;
    ip: string;
    domain: string | null;
    generated_at: string;
    duration_ms?: number;
    total_risk_score: number;
    external_coverage_pct: number;
    internal_coverage_pct: number | null;
    coverage_details?: {
      external_checks_total: number;
      external_checks_ok: number;
      external_notes: string[];
      internal_checks_total: number;
      internal_checks_ok: number;
      internal_skipped: string[];
    };
    cdn?: string[];
    waf?: string[];
    dns?: DnsAuditResult;
    firewall_probe?: { open: number; closed: number; filtered: number };
    rate_limit?: { active: boolean; statuses: number[]; headersFound: boolean };
  };
  hosts: AuditHost[];
  correlation: AuditCorrelationRow[];
  findings: AuditFinding[];
  ssl_results?: SslAuditResult[];
  ssh_results?: SshAuditResult[];
  http_results?: HttpAuditResult[];
}

export interface AuditDeltaResult {
  scoreDelta: number;
  addedPorts: string[];
  closedPorts: string[];
  addedFindings: AuditFinding[];
  fixedFindings: AuditFinding[];
}

