import { execFile } from "child_process";
import dns from "dns/promises";
import http from "http";
import https from "https";
import net from "net";
import tls from "tls";
import { promisify } from "util";

const execFileAsync = promisify(execFile);

export type AuditSeverity = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW" | "INFO";

export interface AuditFinding {
  severity: AuditSeverity;
  category: string;
  source: "black-box" | "grey-box" | "white-box" | "correlation";
  host: string;
  title: string;
  evidence: string;
  remediation: string;
  score: number;
}

export interface AuditPort {
  port: number;
  proto: string;
  state: "open" | "closed" | "filtered" | string;
  service: string;
  version: string;
  risk: AuditSeverity;
  score: number;
  recommendation: string;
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
  cnames: string[];
}

export interface EngineCapabilities {
  nmap: boolean;
  openssl: boolean;
  dig: boolean;
  whois: boolean;
  python3: boolean;
  mode: "nmap-hybrid" | "native-hybrid";
}

export const SEVERITY_RANK: Record<AuditSeverity, number> = {
  CRITICAL: 5,
  HIGH: 4,
  MEDIUM: 3,
  LOW: 2,
  INFO: 1,
};

const RISK_PORTS: Record<number, [string, AuditSeverity, number, string, string]> = {
  21: ["FTP", "CRITICAL", 10, "Shifrsiz fayl uzatish", "SFTP ga o‘ting, FTP o‘chiring"],
  22: ["SSH", "MEDIUM", 4, "Brute-force xavfi", "Key auth, PermitRootLogin no, fail2ban"],
  23: ["Telnet", "CRITICAL", 10, "Shifrsiz protokol", "Darhol o‘chiring, SSH ishlating"],
  25: ["SMTP", "HIGH", 7, "Open relay / spam xavfi", "SPF/DKIM/DMARC, relay cheklang"],
  53: ["DNS", "MEDIUM", 5, "DDoS amplification xavfi", "Rekursiv so‘rovlarni cheklang"],
  80: ["HTTP", "MEDIUM", 3, "Shifrsiz web — MITM", "HTTPS ga yo‘naltiring"],
  110: ["POP3", "HIGH", 7, "Shifrsiz mail olish", "POP3S (995) ishlating"],
  111: ["RPCbind", "HIGH", 7, "NFS exploit xavfi", "Firewall bilan yoping"],
  135: ["RPC/DCOM", "HIGH", 7, "Windows RPC xavfi", "Faqat ichki tarmoqqa cheklang"],
  139: ["NetBIOS", "HIGH", 7, "Ma’lumot sizishi", "Tashqi tarmoqdan bloklang"],
  143: ["IMAP", "MEDIUM", 4, "Shifrsiz mail", "IMAPS (993) ishlating"],
  161: ["SNMP", "HIGH", 7, "Community string xavfi", "SNMPv3 ishlating, firewall yoping"],
  443: ["HTTPS", "LOW", 0, "Xavfsiz web", "TLS 1.2+, sertifikat muddati"],
  445: ["SMB", "CRITICAL", 10, "SMB tarmoq xavfi", "Tashqaridan bloklang! VPN ishlating"],
  465: ["SMTPS", "LOW", 1, "Xavfsiz SMTP", "Konfiguratsiyani tekshiring"],
  587: ["SMTP/TLS", "LOW", 1, "Mail submission", "Auth majburiy qiling"],
  993: ["IMAPS", "LOW", 1, "Xavfsiz IMAP", "Normal"],
  995: ["POP3S", "LOW", 1, "Xavfsiz POP3", "Normal"],
  1433: ["MSSQL", "CRITICAL", 10, "DB internetga ochiq", "127.0.0.1 bind, VPN orqali ulang"],
  1521: ["Oracle DB", "CRITICAL", 10, "Oracle DB ochiq", "Firewall bilan yoping"],
  2049: ["NFS", "HIGH", 7, "Fayl tizimi ochiq", "Faqat ichki tarmoqqa cheklang"],
  2181: ["ZooKeeper", "CRITICAL", 10, "Auth yo‘q — klaster", "Tashqaridan bloklang"],
  2375: ["Docker API", "CRITICAL", 10, "Docker auth yo‘q", "Darhol o‘chiring! TLS/socket ishlating"],
  2376: ["Docker TLS", "HIGH", 7, "Docker TLS porti", "Client cert auth majburiy qiling"],
  3000: ["Dev Server", "MEDIUM", 5, "Dev server internetda", "Production da 127.0.0.1 ga bind qiling"],
  3306: ["MySQL", "CRITICAL", 10, "DB internetga ochiq", "bind-address = 127.0.0.1 qiling"],
  3389: ["RDP", "CRITICAL", 10, "Brute-force / RDP xavfi", "VPN orqali cheklang, NLA yoqing"],
  4444: ["Suspicious", "CRITICAL", 10, "Nostandart / backdoor porti", "Jarayonni darhol tekshiring (ss -tulpn)"],
  5432: ["PostgreSQL", "CRITICAL", 10, "DB ochiq", "listen_addresses='localhost', pg_hba.conf"],
  5601: ["Kibana", "HIGH", 7, "Log dashboard ochiq", "Auth qo‘shing, reverse proxy orqali yoping"],
  5900: ["VNC", "CRITICAL", 10, "Shifrsiz masofadan ekran", "O‘chiring yoki SSH tunnel ishlating"],
  6379: ["Redis", "CRITICAL", 10, "Redis tashqariga ochiq", "requirepass + bind 127.0.0.1"],
  7001: ["WebLogic", "CRITICAL", 10, "Application server ochiq", "Patch qo‘ying, tashqaridan yoping"],
  8080: ["HTTP-Alt", "MEDIUM", 4, "Alternativ web port", "Nginx TLS reverse proxy orqali bering"],
  8443: ["HTTPS-Alt", "LOW", 1, "Alternativ HTTPS", "TLS konfiguratsiyani tekshiring"],
  8888: ["Jupyter", "CRITICAL", 10, "Notebook server internetda", "Token/parol, faqat localhost/VPN"],
  9000: ["PHP-FPM/Admin", "CRITICAL", 10, "Ichki FastCGI/admin port", "Hech qachon internetga ochmang"],
  9200: ["Elasticsearch", "CRITICAL", 10, "ES API ochiq", "xpack.security.enabled: true + localhost"],
  9300: ["ES Cluster", "CRITICAL", 10, "Elasticsearch cluster", "Tashqaridan bloklang"],
  11211: ["Memcached", "CRITICAL", 10, "DDoS amplification xavfi", "127.0.0.1 bind qiling, UDP o‘chiring"],
  27017: ["MongoDB", "CRITICAL", 10, "NoSQL DB internetda", "authorization: enabled + bindIp: 127.0.0.1"],
  27018: ["MongoDB", "CRITICAL", 10, "MongoDB shard", "Tashqaridan bloklang"],
  50000: ["Jenkins", "CRITICAL", 10, "CI/CD boshqaruvi ochiq", "Auth sozlang, VPN orqali cheklang"],
};

const QUICK_PORTS = [21, 22, 23, 25, 53, 80, 110, 143, 443, 445, 3306, 3389, 5432, 6379, 8080, 8443];
const NORMAL_PORTS = [
  21, 22, 23, 25, 53, 80, 110, 111, 139, 143, 443, 445, 465, 587, 993, 995,
  1433, 2375, 3000, 3306, 3389, 5432, 5900, 6379, 8080, 8443, 9200, 27017,
];

const CDN_IPV4_RANGES: Array<{ name: string; cidrs: string[] }> = [
  {
    name: "Cloudflare",
    cidrs: [
      "173.245.48.0/20", "103.21.244.0/22", "103.22.200.0/22", "103.31.4.0/22",
      "141.101.64.0/18", "108.162.192.0/18", "190.93.240.0/20", "188.114.96.0/20",
      "197.234.240.0/22", "198.41.128.0/17", "162.158.0.0/15", "104.16.0.0/13",
      "104.24.0.0/14", "172.64.0.0/13", "131.0.72.0/22",
    ],
  },
  {
    name: "Akamai",
    cidrs: [
      "23.32.0.0/11", "23.64.0.0/14", "23.192.0.0/11", "72.246.0.0/15",
      "96.16.0.0/15", "96.6.0.0/15", "2.16.0.0/13", "92.122.0.0/15",
    ],
  },
  {
    name: "Fastly",
    cidrs: [
      "23.235.32.0/20", "43.249.72.0/22", "103.244.50.0/24", "103.245.222.0/23",
      "103.245.224.0/24", "104.156.80.0/20", "151.101.0.0/16", "157.52.64.0/18",
      "167.82.0.0/17", "167.82.128.0/20", "172.111.64.0/18", "185.31.16.0/22",
      "199.27.72.0/21", "199.232.0.0/16",
    ],
  },
  {
    name: "AWS CloudFront",
    cidrs: [
      "13.32.0.0/15", "13.35.0.0/16", "52.46.0.0/18", "52.84.0.0/15",
      "54.182.0.0/16", "54.192.0.0/16", "54.230.0.0/16", "54.239.128.0/18",
      "64.252.64.0/18", "204.246.164.0/22", "205.251.192.0/19",
    ],
  },
  { name: "Sucuri", cidrs: ["192.88.134.0/23", "185.93.228.0/22", "66.248.200.0/22", "208.109.0.0/18"] },
  { name: "Imperva", cidrs: ["199.83.128.0/21", "198.143.32.0/21", "149.126.72.0/21", "103.28.248.0/22"] },
];

const WAF_SIGNATURES: Record<string, { headers: string[]; server: string[]; cookies: string[] }> = {
  Cloudflare: { headers: ["cf-ray", "cf-cache-status", "cf-request-id"], server: ["cloudflare"], cookies: ["__cf_bm", "cf_clearance"] },
  "AWS CloudFront/WAF": { headers: ["x-amzn-requestid", "x-amz-cf-id", "x-amz-rid"], server: ["cloudfront", "awselb"], cookies: ["awsalb", "awsalbcors"] },
  "Imperva/Incapsula": { headers: ["x-iinfo", "x-cdn"], server: ["incapsula"], cookies: ["incap_ses_", "visid_incap_"] },
  Sucuri: { headers: ["x-sucuri-id", "x-sucuri-cache"], server: ["sucuri"], cookies: ["sucuri_cloudproxy"] },
  Akamai: { headers: ["x-akamai-request-id", "akamai-origin-hop", "x-check-cacheable"], server: ["akamaisite", "akamaighost"], cookies: ["ak_bmsc", "bm_sz"] },
  "F5 BIG-IP ASM": { headers: ["x-wa-info"], server: ["big-ip", "bigip"], cookies: ["ts", "bigipserver"] },
};

async function hasCommand(cmd: string): Promise<boolean> {
  try {
    await execFileAsync("which", [cmd], { timeout: 2000 });
    return true;
  } catch {
    return false;
  }
}

export async function getEngineCapabilities(): Promise<EngineCapabilities> {
  const [nmap, openssl, dig, whois, python3] = await Promise.all([
    hasCommand("nmap"),
    hasCommand("openssl"),
    hasCommand("dig"),
    hasCommand("whois"),
    hasCommand("python3"),
  ]);
  return {
    nmap,
    openssl,
    dig,
    whois,
    python3,
    mode: nmap ? "nmap-hybrid" : "native-hybrid",
  };
}

function ipToInt(ip: string): number | null {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return null;
  return (((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3]) >>> 0;
}

function ipInCidrV4(ip: string, cidr: string): boolean {
  const [range, bitsStr] = cidr.split("/");
  const bits = Number(bitsStr);
  const ipNum = ipToInt(ip);
  const rangeNum = ipToInt(range);
  if (ipNum === null || rangeNum === null || Number.isNaN(bits)) return false;
  const mask = bits === 0 ? 0 : ((~0 << (32 - bits)) >>> 0);
  return (ipNum & mask) === (rangeNum & mask);
}

function extractEmbeddedIpv4FromIpv6(ip: string): string | null {
  const low = ip.toLowerCase();
  // Dotted IPv4-mapped (e.g. ::ffff:127.0.0.1)
  const dottedMatch = low.match(/:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/);
  if (dottedMatch && net.isIPv4(dottedMatch[1])) {
    return dottedMatch[1];
  }
  // Hex IPv4-mapped (e.g. ::ffff:7f00:1 or 0:0:0:0:0:ffff:a9fe:a9fe)
  const mappedHex = low.match(/(?:^|:)ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (mappedHex) {
    const hi = parseInt(mappedHex[1], 16);
    const lo = parseInt(mappedHex[2], 16);
    if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
      return `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
    }
  }
  return null;
}

function isBlockedInternalIp(ip: string): boolean {
  const clean = ip.trim().toLowerCase();
  if (net.isIPv6(clean)) {
    const embedded = extractEmbeddedIpv4FromIpv6(clean);
    if (embedded) return isBlockedInternalIp(embedded);
    return (
      clean === "::1" ||
      clean === "::" ||
      clean.startsWith("fe80:") ||
      clean.startsWith("fec0:") ||
      clean.startsWith("fc") ||
      clean.startsWith("fd") ||
      clean.startsWith("ff") || // Multicast
      clean.startsWith("64:ff9b:") || // NAT64
      clean.startsWith("2002:") || // 6to4 tunnel
      clean.includes("169.254.") ||
      clean.includes("127.0.0.")
    );
  }
  const parts = clean.split(".").map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return true;
  const [a, b, c] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true; // Cloud metadata / link-local
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT / shared metadata range
  if (a === 172 && b >= 16 && b <= 31) return true; // RFC1918
  if (a === 192 && b === 168) return true; // RFC1918
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true; // IETF / TEST-NET-1
  if (a === 198 && (b === 18 || b === 19)) return true; // Benchmarking
  if (a >= 224) return true; // Multicast & reserved
  return false;
}

export async function validateAndResolveTarget(rawInput: string): Promise<{
  ip: string;
  domain: string | null;
  customPort: number | null;
  isIpv6: boolean;
}> {
  const raw = rawInput.trim();
  if (!raw || raw.length > 253) {
    throw new Error("Manzil bo‘sh yoki juda uzun (maks. 253 belgi).");
  }
  if (raw.startsWith("-") || /\s/.test(raw) || /[;&|`$<>\\'"()]/.test(raw)) {
    throw new Error("Xavfsizlik tekshiruvi: manzilda taqiqlangan belgilar mavjud.");
  }

  let hostPart = raw;
  let customPort: number | null = null;

  if (raw.includes("://")) {
    let u: URL;
    try {
      u = new URL(raw);
    } catch {
      throw new Error("Noto‘g‘ri URL formati.");
    }
    if (u.protocol !== "http:" && u.protocol !== "https:") {
      throw new Error("Faqat http:// yoki https:// protokoli ruxsat etiladi.");
    }
    if (u.username || u.password) {
      throw new Error("URL ichida foydalanuvchi nomi yoki parol ko‘rsatish taqiqlangan.");
    }
    hostPart = u.hostname;
    customPort = u.port ? Number(u.port) : null;
  } else if (raw.startsWith("[") && raw.includes("]")) {
    hostPart = raw.slice(1, raw.indexOf("]"));
    const rest = raw.slice(raw.indexOf("]") + 1);
    if (rest.startsWith(":") && /^\d+$/.test(rest.slice(1))) {
      customPort = Number(rest.slice(1));
    }
  } else if (raw.split(":").length === 2 && /^\d+$/.test(raw.split(":")[1])) {
    const [h, p] = raw.split(":");
    hostPart = h;
    customPort = Number(p);
  }

  // Strip trailing dot on FQDN to normalize
  hostPart = hostPart.replace(/\.+$/, "");

  if (customPort !== null && (customPort < 1 || customPort > 65535)) {
    throw new Error("Port 1 dan 65535 gacha bo‘lishi kerak.");
  }

  // Block localhost aliases and numeric/hex/octal obfuscated IPv4 literals
  const lowHost = hostPart.toLowerCase();
  if (
    lowHost === "localhost" ||
    lowHost.endsWith(".localhost") ||
    lowHost.endsWith(".internal") ||
    lowHost.endsWith(".local") ||
    /^0x[0-9a-f]+$/i.test(lowHost) ||
    /^\d+$/.test(lowHost)
  ) {
    throw new Error("Xavfsizlik chegarasi: ichki yoki nostandart manzillarni skanerlash taqiqlangan.");
  }

  if (net.isIP(hostPart)) {
    if (isBlockedInternalIp(hostPart)) {
      throw new Error("Xavfsizlik chegarasi: ichki/loopback/metadata IP manzillarini bulutli previewdan skanerlash taqiqlangan. Lokal tarmoq uchun server_audit_v5.py ni --local bilan ishlating.");
    }
    return {
      ip: hostPart,
      domain: null,
      customPort,
      isIpv6: net.isIPv6(hostPart),
    };
  }

  if (!/^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(hostPart)) {
    throw new Error("Noto‘g‘ri domen yoki IP formati (masalan: example.com yoki 93.184.216.34).");
  }

  let records: Array<{ address: string; family: number }> = [];
  try {
    records = await dns.lookup(hostPart, { all: true });
  } catch {
    throw new Error(`Domen topilmadi (DNS xatosi): ${hostPart}`);
  }

  if (records.length === 0) {
    throw new Error(`Domen IP manziliga yechilmadi: ${hostPart}`);
  }
  // Enforce ALL resolved DNS records are public (prevents multi-A/AAAA DNS bypass)
  for (const r of records) {
    if (isBlockedInternalIp(r.address)) {
      throw new Error(`Xavfsizlik chegarasi: ${hostPart} ichki yoki metadata manziliga (${r.address}) yechilmoqda.`);
    }
  }

  const chosen = records.find((r) => r.family === 4) || records[0];
  return {
    ip: chosen.address,
    domain: hostPart,
    customPort,
    isIpv6: chosen.family === 6,
  };
}

function formatUrlHost(host: string): string {
  return net.isIPv6(host) ? `[${host}]` : host;
}

function addFinding(list: AuditFinding[], finding: AuditFinding) {
  const exists = list.some(
    (f) => f.host === finding.host && f.category === finding.category && f.title === finding.title && f.source === finding.source
  );
  if (!exists) list.push(finding);
}

function httpRequestOnce(
  urlStr: string,
  timeoutMs = 7000,
  pinnedIp?: string
): Promise<{ status: number; headers: http.IncomingHttpHeaders; url: string } | null> {
  return new Promise((resolve) => {
    try {
      const u = new URL(urlStr);
      if (u.protocol !== "http:" && u.protocol !== "https:") {
        resolve(null);
        return;
      }
      if (pinnedIp && isBlockedInternalIp(pinnedIp)) {
        resolve(null);
        return;
      }
      const isHttps = u.protocol === "https:";
      const mod = isHttps ? https : http;
      const pinnedFamily = pinnedIp && net.isIPv6(pinnedIp) ? 6 : 4;
      const req = mod.request(
        u,
        {
          method: "GET",
          timeout: timeoutMs,
          headers: { "User-Agent": "ServerAudit/5.0 (Defensive Security Check)" },
          ...(isHttps ? { rejectUnauthorized: false } : {}),
          // Pin socket destination to pre-validated IP to prevent DNS rebinding (TOCTOU)
          ...(pinnedIp
            ? {
                lookup: (_hostname, _opts, cb) => {
                  cb(null, pinnedIp, pinnedFamily);
                },
              }
            : {}),
        },
        (res) => {
          res.resume();
          resolve({ status: res.statusCode || 0, headers: res.headers, url: urlStr });
        }
      );
      req.on("timeout", () => {
        req.destroy();
        resolve(null);
      });
      req.on("error", () => resolve(null));
      req.end();
    } catch {
      resolve(null);
    }
  });
}

async function auditDns(domain: string | null, findings: AuditFinding[]): Promise<DnsAuditResult> {
  const res: DnsAuditResult = { checked: false, spf: null, dmarc: null, caa: null, mx: [], cnames: [] };
  if (!domain) return res;
  res.checked = true;

  try {
    const txts = await dns.resolveTxt(domain);
    const flat = txts.map((t) => t.join(""));
    res.spf = flat.find((t) => t.toLowerCase().includes("v=spf1")) || null;
  } catch {
    res.spf = null;
  }

  try {
    const dmarcs = await dns.resolveTxt(`_dmarc.${domain}`);
    const flat = dmarcs.map((t) => t.join(""));
    res.dmarc = flat.find((t) => t.toLowerCase().includes("v=dmarc1")) || null;
  } catch {
    res.dmarc = null;
  }

  try {
    const mx = await dns.resolveMx(domain);
    res.mx = mx.sort((a, b) => a.priority - b.priority).map((m) => `${m.priority} ${m.exchange}`);
  } catch {
    res.mx = [];
  }

  try {
    const cnames = await dns.resolveCname(domain);
    res.cnames = cnames;
  } catch {
    res.cnames = [];
  }

  try {
    const caa = await dns.resolveCaa(domain);
    res.caa = caa.length > 0 ? caa.map((c) => c.issue || c.issuewild || c.iodef || JSON.stringify(c)) : null;
  } catch {
    res.caa = null;
  }

  if (!res.spf) {
    addFinding(findings, {
      severity: "MEDIUM",
      category: "DNS/Email",
      source: "black-box",
      host: domain,
      title: "SPF yozuvi topilmadi",
      evidence: `${domain} TXT yozuvlarida v=spf1 mavjud emas`,
      remediation: "Email spoofingdan himoya uchun TXT SPF yozuvini qo‘shing",
      score: 4,
    });
  } else if (res.spf.toLowerCase().includes("+all")) {
    addFinding(findings, {
      severity: "HIGH",
      category: "DNS/Email",
      source: "black-box",
      host: domain,
      title: "Zaif SPF konfiguratsiyasi (+all)",
      evidence: res.spf,
      remediation: "SPF da +all o‘rniga -all yoki ~all ishlating",
      score: 7,
    });
  }

  if (!res.dmarc) {
    addFinding(findings, {
      severity: "MEDIUM",
      category: "DNS/Email",
      source: "black-box",
      host: domain,
      title: "DMARC yozuvi topilmadi",
      evidence: `_dmarc.${domain} TXT mavjud emas`,
      remediation: "_dmarc uchun v=DMARC1; p=quarantine (yoki reject) sozlang",
      score: 4,
    });
  } else if (res.dmarc.toLowerCase().includes("p=none")) {
    addFinding(findings, {
      severity: "LOW",
      category: "DNS/Email",
      source: "black-box",
      host: domain,
      title: "DMARC faqat kuzatuv rejimida (p=none)",
      evidence: res.dmarc,
      remediation: "DMARC siyosatini p=quarantine yoki p=reject ga o‘tkazing",
      score: 2,
    });
  }

  if (!res.caa) {
    addFinding(findings, {
      severity: "LOW",
      category: "DNS/SSL",
      source: "black-box",
      host: domain,
      title: "CAA DNS yozuvi yo‘q",
      evidence: `${domain} uchun sertifikat beruvchi CA cheklanmagan`,
      remediation: "Ruxsat etilgan CA ni ko‘rsatish uchun DNS CAA yozuvi qo‘shing",
      score: 1,
    });
  }

  return res;
}

function detectCdnAndWaf(
  ip: string,
  domain: string | null,
  dnsRes: DnsAuditResult,
  headers: http.IncomingHttpHeaders | null,
  findings: AuditFinding[]
): { cdn: string[]; waf: string[] } {
  const cdn: string[] = [];
  const waf: string[] = [];

  if (net.isIPv4(ip)) {
    for (const group of CDN_IPV4_RANGES) {
      if (group.cidrs.some((cidr) => ipInCidrV4(ip, cidr))) {
        if (!cdn.includes(group.name)) cdn.push(group.name);
      }
    }
  } else if (ip.toLowerCase().startsWith("2606:4700:") || ip.toLowerCase().startsWith("2400:cb00:")) {
    cdn.push("Cloudflare");
  }

  const cnameJoined = dnsRes.cnames.join(" ").toLowerCase();
  for (const [pat, name] of [
    ["cloudflare", "Cloudflare"],
    ["akamai", "Akamai"],
    ["edgekey", "Akamai"],
    ["fastly", "Fastly"],
    ["cloudfront", "AWS CloudFront"],
    ["sucuri", "Sucuri"],
    ["incapsula", "Imperva"],
  ]) {
    if (cnameJoined.includes(pat) && !cdn.includes(name)) cdn.push(name);
  }

  if (headers) {
    const hLow: Record<string, string> = {};
    for (const [k, v] of Object.entries(headers)) {
      hLow[k.toLowerCase()] = Array.isArray(v) ? v.join("; ").toLowerCase() : String(v || "").toLowerCase();
    }
    const serverHdr = hLow["server"] || "";
    const cookiesRaw = hLow["set-cookie"] || "";

    const strongHeaders: Record<string, string> = {
      "cf-ray": "Cloudflare",
      "x-amz-cf-id": "AWS CloudFront",
      "x-akamai-request-id": "Akamai",
      "x-fastly-request-id": "Fastly",
      "x-sucuri-id": "Sucuri",
      "x-iinfo": "Imperva",
    };
    for (const [hk, name] of Object.entries(strongHeaders)) {
      if (hk in hLow && !cdn.includes(name)) cdn.push(name);
    }

    for (const [wafName, sig] of Object.entries(WAF_SIGNATURES)) {
      let score = 0;
      for (const hk of sig.headers) if (hk in hLow) score += 2;
      for (const sv of sig.server) if (serverHdr.includes(sv)) score += 3;
      for (const ck of sig.cookies) if (cookiesRaw.includes(ck)) score += 1;
      if (score >= 2 && !waf.includes(wafName)) waf.push(wafName);
    }
  }

  const hostLabel = domain || ip;
  if (cdn.length > 0) {
    addFinding(findings, {
      severity: "INFO",
      category: "CDN/Proxy",
      source: "black-box",
      host: hostLabel,
      title: `CDN/Reverse Proxy aniqlandi: ${cdn.join(", ")}`,
      evidence: "IP range / DNS CNAME / HTTP sarlavhalar",
      remediation: "Origin server firewalli faqat CDN IP laridan 80/443 trafikni qabul qilishiga ishonch hosil qiling",
      score: 0,
    });
  }
  if (waf.length > 0) {
    addFinding(findings, {
      severity: "INFO",
      category: "WAF",
      source: "black-box",
      host: hostLabel,
      title: `WAF aniqlandi: ${waf.join(", ")}`,
      evidence: "Passiv HTTP sarlavha va cookie imzolari",
      remediation: "WAF qoidalari bloklash va loglash rejimida ekanini tekshiring",
      score: 0,
    });
  }

  return { cdn, waf };
}

function tcpProbePort(host: string, port: number, timeoutMs = 1700): Promise<{ state: "open" | "closed" | "filtered"; banner: string }> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (state: "open" | "closed" | "filtered", banner = "") => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve({ state, banner });
    };

    const socket = new net.Socket();
    socket.setTimeout(timeoutMs);

    socket.once("connect", () => {
      // Light passive banner grab only for text services
      if ([21, 22, 25, 110, 143, 80, 8080, 3000].includes(port)) {
        if ([80, 8080, 3000].includes(port)) {
          socket.write("HEAD / HTTP/1.0\r\n\r\n");
        }
        let collected = "";
        const bannerTimer = setTimeout(() => finish("open", collected.split(/\r?\n/)[0]?.slice(0, 72) || ""), 700);
        socket.on("data", (buf) => {
          collected += buf.slice(0, 256).toString("utf8");
          if (collected.includes("\n") || collected.length > 160) {
            clearTimeout(bannerTimer);
            finish("open", collected.split(/\r?\n/)[0]?.slice(0, 72) || "");
          }
        });
      } else {
        finish("open", "");
      }
    });

    socket.once("timeout", () => finish("filtered", ""));
    socket.once("error", (err: NodeJS.ErrnoException) => {
      if (err.code === "ECONNREFUSED") finish("closed", "");
      else finish("filtered", "");
    });

    socket.connect(port, host);
  });
}

async function scanWithNmap(ip: string, ports: number[], isIpv6: boolean): Promise<AuditPort[] | null> {
  try {
    const args = ["-sT", "-sV", "-Pn", "-T4", "--max-retries", "1", "-p", ports.join(","), "-oX", "-"];
    if (isIpv6) args.push("-6");
    args.push("--", ip);

    const { stdout } = await execFileAsync("nmap", args, { timeout: 35000, maxBuffer: 4 * 1024 * 1024 });
    const parsed: AuditPort[] = [];
    const portRegex = /<port protocol="([^"]+)" portid="(\d+)">[\s\S]*?<state state="([^"]+)"[\s\S]*?(?:<service name="([^"]*)"(?:\s+product="([^"]*)")?(?:\s+version="([^"]*)")?)?/g;
    let m: RegExpExecArray | null;
    while ((m = portRegex.exec(stdout)) !== null) {
      const port = Number(m[2]);
      const proto = m[1];
      const state = m[3];
      const meta = RISK_PORTS[port];
      const service = m[4] || meta?.[0] || "unknown";
      const version = [m[5], m[6]].filter(Boolean).join(" ").trim() || "—";
      const risk: AuditSeverity = meta ? meta[1] : "LOW";
      const score = meta ? meta[2] : 1;
      const recommendation = meta ? meta[4] : "Zarurat bo‘lmasa yoping";
      parsed.push({ port, proto, state, service, version, risk, score, recommendation });
    }
    return parsed.length > 0 ? parsed.sort((a, b) => a.port - b.port) : null;
  } catch {
    return null;
  }
}

async function scanPortsNative(ip: string, ports: number[]): Promise<AuditPort[]> {
  const results: AuditPort[] = [];
  const concurrency = 10;
  for (let i = 0; i < ports.length; i += concurrency) {
    const batch = ports.slice(i, i + concurrency);
    const batchRes = await Promise.all(
      batch.map(async (port) => {
        const probe = await tcpProbePort(ip, port, 1800);
        const meta = RISK_PORTS[port];
        return {
          port,
          proto: "tcp",
          state: probe.state,
          service: meta?.[0] || "unknown",
          version: probe.banner ? `[banner] ${probe.banner}` : "—",
          risk: meta ? meta[1] : ("LOW" as AuditSeverity),
          score: meta ? meta[2] : 1,
          recommendation: meta ? meta[4] : "Zarurat bo‘lmasa yoping",
        };
      })
    );
    results.push(...batchRes);
  }
  return results.sort((a, b) => a.port - b.port);
}

function checkTlsVersion(host: string, port: number, sni: string, version: "TLSv1" | "TLSv1.1" | "TLSv1.2" | "TLSv1.3"): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = tls.connect(
      {
        host,
        port,
        servername: sni,
        rejectUnauthorized: false,
        minVersion: version,
        maxVersion: version,
        timeout: 4500,
      },
      () => {
        socket.end();
        resolve(true);
      }
    );
    socket.on("timeout", () => {
      socket.destroy();
      resolve(false);
    });
    socket.on("error", () => resolve(false));
  });
}

async function auditSsl(hostIp: string, domain: string | null, port: number, findings: AuditFinding[]): Promise<SslAuditResult> {
  const sni = domain || hostIp;
  const info: SslAuditResult = {
    port,
    reachable: false,
    verified: false,
    verify_error: "",
    cn: "—",
    issuer: "—",
    not_after: "",
    days_left: null,
    protocol: "",
    cipher: "",
    tls_versions: {},
  };

  const inspectOnce = (rejectUnauthorized: boolean) =>
    new Promise<tls.TLSSocket>((resolve, reject) => {
      const sock = tls.connect(
        { host: hostIp, port, servername: sni, rejectUnauthorized, timeout: 6000 },
        () => resolve(sock)
      );
      sock.once("timeout", () => {
        sock.destroy();
        reject(new Error("timeout"));
      });
      sock.once("error", reject);
    });

  const asCertStr = (val?: string | string[]): string =>
    Array.isArray(val) ? val.join(", ") : val || "";

  try {
    const sock = await inspectOnce(true);
    info.reachable = true;
    info.verified = true;
    const cert = sock.getPeerCertificate();
    const cip = sock.getCipher();
    info.protocol = sock.getProtocol() || "";
    info.cipher = cip ? `${cip.name} (${cip.version})` : "";
    info.cn = asCertStr(cert.subject?.CN) || "—";
    info.issuer = asCertStr(cert.issuer?.O) || asCertStr(cert.issuer?.CN) || "—";
    if (cert.valid_to) {
      info.not_after = cert.valid_to;
      const expMs = Date.parse(cert.valid_to);
      if (!Number.isNaN(expMs)) {
        info.days_left = Math.floor((expMs - Date.now()) / 86400000);
      }
    }
    sock.end();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg === "timeout" || msg.includes("ECONNREFUSED")) {
      return info;
    }
    info.reachable = true;
    info.verified = false;
    info.verify_error = msg;
    addFinding(findings, {
      severity: "HIGH",
      category: "SSL/TLS",
      source: "black-box",
      host: `${hostIp}:${port}`,
      title: "SSL sertifikat verifikatsiyadan o‘tmadi",
      evidence: msg,
      remediation: "Ishonchli CA dan haqiqiy sertifikat o‘rnating va intermediate zanjirni to‘liq ulang",
      score: 8,
    });

    try {
      const sock = await inspectOnce(false);
      const cert = sock.getPeerCertificate();
      const cip = sock.getCipher();
      info.protocol = sock.getProtocol() || "";
      info.cipher = cip ? `${cip.name} (${cip.version})` : "";
      info.cn = asCertStr(cert.subject?.CN) || "—";
      info.issuer = asCertStr(cert.issuer?.O) || asCertStr(cert.issuer?.CN) || "—";
      if (cert.valid_to) {
        info.not_after = cert.valid_to;
        const expMs = Date.parse(cert.valid_to);
        if (!Number.isNaN(expMs)) {
          info.days_left = Math.floor((expMs - Date.now()) / 86400000);
        }
      }
      sock.end();
    } catch {
      // Unreachable
    }
  }

  if (info.days_left !== null) {
    if (info.days_left < 0) {
      addFinding(findings, {
        severity: "CRITICAL",
        category: "SSL/TLS",
        source: "black-box",
        host: `${hostIp}:${port}`,
        title: `SSL sertifikat muddati o‘tgan (${Math.abs(info.days_left)} kun oldin)`,
        evidence: `notAfter: ${info.not_after}`,
        remediation: "Sertifikatni darhol yangilang (certbot / ACME)",
        score: 10,
      });
    } else if (info.days_left < 14) {
      addFinding(findings, {
        severity: "HIGH",
        category: "SSL/TLS",
        source: "black-box",
        host: `${hostIp}:${port}`,
        title: `SSL sertifikat muddati tugashiga ${info.days_left} kun qoldi`,
        evidence: `notAfter: ${info.not_after}`,
        remediation: "Avtomatik yangilanish (certbot renew) ishlayotganini tekshiring",
        score: 6,
      });
    }
  }

  const weakCiphers = ["RC4", "DES", "3DES", "MD5", "NULL", "EXPORT", "ANON"];
  if (weakCiphers.some((w) => info.cipher.toUpperCase().includes(w))) {
    addFinding(findings, {
      severity: "HIGH",
      category: "SSL/TLS",
      source: "black-box",
      host: `${hostIp}:${port}`,
      title: `Zaif SSL/TLS shifr ishlatilmoqda: ${info.cipher}`,
      evidence: info.cipher,
      remediation: "Faqat zamonaviy AEAD shifrlarni (AES-GCM, CHACHA20-POLY1305) qoldiring",
      score: 7,
    });
  }

  const [v13, v12, v11, v10] = await Promise.all([
    checkTlsVersion(hostIp, port, sni, "TLSv1.3"),
    checkTlsVersion(hostIp, port, sni, "TLSv1.2"),
    checkTlsVersion(hostIp, port, sni, "TLSv1.1"),
    checkTlsVersion(hostIp, port, sni, "TLSv1"),
  ]);
  info.tls_versions = { "TLS 1.3": v13, "TLS 1.2": v12, "TLS 1.1": v11, "TLS 1.0": v10 };

  if (v10) {
    addFinding(findings, {
      severity: "HIGH",
      category: "SSL/TLS",
      source: "black-box",
      host: `${hostIp}:${port}`,
      title: "Eskirgan TLS 1.0 protokoli yoqilgan",
      evidence: `${sni}:${port} TLS 1.0 ulanishni qabul qildi`,
      remediation: "Web serverda ssl_protocols TLSv1.2 TLSv1.3; qilib cheklang",
      score: 7,
    });
  }
  if (v11) {
    addFinding(findings, {
      severity: "HIGH",
      category: "SSL/TLS",
      source: "black-box",
      host: `${hostIp}:${port}`,
      title: "Eskirgan TLS 1.1 protokoli yoqilgan",
      evidence: `${sni}:${port} TLS 1.1 ulanishni qabul qildi`,
      remediation: "Web serverda ssl_protocols TLSv1.2 TLSv1.3; qilib cheklang",
      score: 7,
    });
  }

  return info;
}

function auditSshKexinit(hostIp: string, port: number, findings: AuditFinding[]): Promise<SshAuditResult> {
  return new Promise((resolve) => {
    const result: SshAuditResult = {
      port,
      banner: "",
      kex: [],
      host_keys: [],
      ciphers_s2c: [],
      macs_s2c: [],
      weak_items: [],
    };
    const sock = new net.Socket();
    sock.setTimeout(5000);
    let buffer = Buffer.alloc(0);
    let bannerRead = false;

    const finish = () => {
      sock.destroy();
      const weakKex = ["diffie-hellman-group1-sha1", "diffie-hellman-group14-sha1", "diffie-hellman-group-exchange-sha1", "rsa1024-sha1"];
      const weakCiphers = ["arcfour", "blowfish-cbc", "cast128-cbc", "3des-cbc", "aes128-cbc", "aes192-cbc", "aes256-cbc"];
      const weakMacs = ["hmac-md5", "hmac-sha1", "hmac-md5-96", "hmac-sha1-96", "umac-64@openssh.com"];

      const fKex = result.kex.filter((k) => weakKex.some((w) => k.toLowerCase().includes(w)));
      const fCph = result.ciphers_s2c.filter((c) => weakCiphers.some((w) => c.toLowerCase().includes(w)));
      const fMac = result.macs_s2c.filter((m) => weakMacs.some((w) => m.toLowerCase() === w || m.toLowerCase().startsWith(w)));
      const fHk = result.host_keys.filter((h) => h.toLowerCase().includes("ssh-dss"));

      if (fKex.length) {
        result.weak_items.push(...fKex);
        addFinding(findings, {
          severity: "MEDIUM",
          category: "SSH",
          source: "black-box",
          host: `${hostIp}:${port}`,
          title: `Zaif SSH KEX algoritmlari: ${fKex.slice(0, 3).join(", ")}`,
          evidence: fKex.join(", "),
          remediation: "sshd_config da KexAlgorithms faqat curve25519 va group16/18-sha512 ga cheklang",
          score: 5,
        });
      }
      if (fCph.length) {
        result.weak_items.push(...fCph);
        addFinding(findings, {
          severity: "MEDIUM",
          category: "SSH",
          source: "black-box",
          host: `${hostIp}:${port}`,
          title: `Eskirgan SSH CBC/RC4 shifrlari: ${fCph.slice(0, 3).join(", ")}`,
          evidence: fCph.join(", "),
          remediation: "sshd_config da Ciphers chacha20-poly1305@openssh.com,aes256-gcm@openssh.com qo‘ying",
          score: 4,
        });
      }
      if (fHk.length) {
        addFinding(findings, {
          severity: "HIGH",
          category: "SSH",
          source: "black-box",
          host: `${hostIp}:${port}`,
          title: "Eskirgan ssh-dss (DSA) host kaliti yoqilgan",
          evidence: fHk.join(", "),
          remediation: "DSA host kalitini o‘chirib, ed25519 ishlating",
          score: 6,
        });
      }
      if (fMac.length) {
        result.weak_items.push(...fMac);
        addFinding(findings, {
          severity: "LOW",
          category: "SSH",
          source: "black-box",
          host: `${hostIp}:${port}`,
          title: `Zaif SSH MAC (MD5/SHA1): ${fMac.slice(0, 3).join(", ")}`,
          evidence: fMac.join(", "),
          remediation: "MACs hmac-sha2-512-etm@openssh.com,hmac-sha2-256-etm@openssh.com ishlating",
          score: 2,
        });
      }
      resolve(result);
    };

    sock.on("data", (chunk) => {
      if (buffer.length + chunk.length > 65536) {
        finish();
        return;
      }
      buffer = Buffer.concat([buffer, chunk]);
      if (!bannerRead) {
        const nl = buffer.indexOf("\n");
        if (nl !== -1) {
          result.banner = buffer.slice(0, nl).toString("utf8").trim();
          buffer = buffer.slice(nl + 1);
          bannerRead = true;
          if (!result.banner.startsWith("SSH-")) {
            finish();
            return;
          }
          sock.write("SSH-2.0-ServerAudit_5.0\r\n");
        }
      }
      if (bannerRead && buffer.length >= 5) {
        const pktLen = buffer.readUInt32BE(0);
        if (pktLen > 65536 || pktLen < 20) {
          finish();
          return;
        }
        if (buffer.length >= pktLen + 4) {
          const payload = buffer.slice(5, 4 + pktLen);
          if (payload[0] === 20) {
            let offset = 1 + 16;
            const lists: string[][] = [];
            for (let i = 0; i < 10; i++) {
              if (offset + 4 > payload.length) break;
              const slen = payload.readUInt32BE(offset);
              offset += 4;
              if (offset + slen > payload.length) break;
              const val = payload.slice(offset, offset + slen).toString("utf8");
              offset += slen;
              lists.push(val.split(",").filter(Boolean));
            }
            if (lists.length >= 8) {
              result.kex = lists[0];
              result.host_keys = lists[1];
              result.ciphers_s2c = lists[3];
              result.macs_s2c = lists[5];
            }
          }
          finish();
        }
      }
    });

    sock.on("timeout", finish);
    sock.on("error", finish);
    sock.connect(port, hostIp);
  });
}

async function auditHttp(
  hostIp: string,
  domain: string | null,
  openTcpPorts: number[],
  customPort: number | null,
  findings: AuditFinding[]
): Promise<{ results: HttpAuditResult[]; sampleHeaders: http.IncomingHttpHeaders | null }> {
  const hostHeader = domain || formatUrlHost(hostIp);
  const targets: Array<{ scheme: "http" | "https"; port: number }> = [];

  if (customPort) {
    targets.push({ scheme: customPort === 443 || customPort === 8443 ? "https" : "http", port: customPort });
  } else {
    for (const p of openTcpPorts) {
      if (p === 443 || p === 8443) targets.push({ scheme: "https", port: p });
      else if (p === 80 || p === 8080 || p === 3000) targets.push({ scheme: "http", port: p });
    }
  }
  if (targets.length === 0) {
    targets.push({ scheme: "https", port: 443 }, { scheme: "http", port: 80 });
  }

  const secHeaders: Record<string, [string, AuditSeverity, number, string]> = {
    "strict-transport-security": ["HSTS", "HIGH", 6, "HTTPS ni majburlaydi"],
    "content-security-policy": ["CSP", "HIGH", 6, "XSS va injection himoyasi"],
    "x-frame-options": ["X-Frame-Options", "MEDIUM", 3, "Clickjacking himoyasi"],
    "x-content-type-options": ["X-Content-Type-Options", "MEDIUM", 3, "MIME sniffing himoyasi"],
    "referrer-policy": ["Referrer-Policy", "LOW", 1, "Referer ma’lumotini cheklaydi"],
    "permissions-policy": ["Permissions-Policy", "LOW", 1, "Brauzer API larini cheklaydi"],
  };

  const results: HttpAuditResult[] = [];
  let sampleHeaders: http.IncomingHttpHeaders | null = null;

  for (const t of targets) {
    const isDefault = (t.scheme === "https" && t.port === 443) || (t.scheme === "http" && t.port === 80);
    const url = `${t.scheme}://${hostHeader}${isDefault ? "" : `:${t.port}`}/`;
    const first = await httpRequestOnce(url, 7000, hostIp);
    if (!first) continue;
    if (!sampleHeaders) sampleHeaders = first.headers;

    let redirectToHttps: boolean | null = null;
    let activeRes = first;
    if (t.scheme === "http") {
      const loc = String(first.headers.location || "").toLowerCase();
      if ([301, 302, 307, 308].includes(first.status) && loc.startsWith("https://")) {
        redirectToHttps = true;
      } else {
        redirectToHttps = false;
        addFinding(findings, {
          severity: "MEDIUM",
          category: "HTTP",
          source: "grey-box",
          host: `${hostIp}:${t.port}`,
          title: "HTTP dan HTTPS ga majburiy yo‘naltirish (redirect) yo‘q",
          evidence: `GET ${url} -> HTTP ${first.status}`,
          remediation: "80-portdan 301 redirect bilan https:// ga yo‘naltiring",
          score: 5,
        });
      }
    }

    if ([301, 302, 307, 308].includes(first.status) && first.headers.location) {
      try {
        const nextParsed = new URL(String(first.headers.location), url);
        if (nextParsed.protocol === "http:" || nextParsed.protocol === "https:") {
          // Re-validate redirect destination against SSRF blocklist and pin resolved IP
          const nextResolved = await validateAndResolveTarget(nextParsed.toString());
          const followed = await httpRequestOnce(nextParsed.toString(), 7000, nextResolved.ip);
          if (followed) activeRes = followed;
        }
      } catch {
        // Blocked or invalid redirect destination
      }
    }

    const hLow: Record<string, string> = {};
    for (const [k, v] of Object.entries(activeRes.headers)) {
      hLow[k.toLowerCase()] = Array.isArray(v) ? v.join("; ") : String(v || "");
    }

    const present: Record<string, string> = {};
    const missing: HttpAuditResult["missing"] = [];

    for (const [hk, [label, sev, sc, desc]] of Object.entries(secHeaders)) {
      if (hk in hLow) {
        present[label] = hLow[hk];
      } else {
        if (hk === "strict-transport-security" && !activeRes.url.startsWith("https://")) continue;
        missing.push({ label, severity: sev, score: sc, desc });
        addFinding(findings, {
          severity: sev,
          category: "HTTP Headers",
          source: "black-box",
          host: `${hostIp}:${t.port}`,
          title: `Xavfsizlik sarlavhasi yo‘q: ${label}`,
          evidence: `${activeRes.url} javobida '${hk}' mavjud emas`,
          remediation: `Web serverda '${label}' sarlavhasini qo‘shing (${desc})`,
          score: sc,
        });
      }
    }

    for (const exp of ["server", "x-powered-by", "x-aspnet-version"]) {
      if (exp in hLow && /\d/.test(hLow[exp])) {
        addFinding(findings, {
          severity: "LOW",
          category: "Info Leak",
          source: "black-box",
          host: `${hostIp}:${t.port}`,
          title: `Server texnologiya/versiya sarlavhasi ochiq: ${exp}`,
          evidence: `${exp}: ${hLow[exp]}`,
          remediation: "Nginx da 'server_tokens off;' va X-Powered-By ni o‘chiring",
          score: 2,
        });
      }
    }

    const rawCookies = activeRes.headers["set-cookie"] || [];
    const cookieIssues: string[] = [];
    for (const ck of rawCookies) {
      const name = ck.split("=")[0].trim();
      const clow = ck.toLowerCase();
      const probs: string[] = [];
      if (!clow.includes("httponly")) probs.push("HttpOnly");
      if (activeRes.url.startsWith("https://") && !clow.includes("secure")) probs.push("Secure");
      if (!clow.includes("samesite")) probs.push("SameSite");
      if (probs.length > 0) cookieIssues.push(`${name} (${probs.join(", ")} yo‘q)`);
    }
    if (cookieIssues.length > 0) {
      addFinding(findings, {
        severity: "HIGH",
        category: "HTTP Cookies",
        source: "grey-box",
        host: `${hostIp}:${t.port}`,
        title: `Cookie xavfsizlik bayroqlari yetishmaydi (${cookieIssues.length} ta)`,
        evidence: cookieIssues.slice(0, 3).join("; "),
        remediation: "Barcha sessiya cookielariga HttpOnly; Secure; SameSite=Lax/Strict qo‘ying",
        score: 6,
      });
    }

    const acao = hLow["access-control-allow-origin"] || "";
    const acac = (hLow["access-control-allow-credentials"] || "").toLowerCase();
    const corsIssue = acao === "*" && acac === "true";
    if (corsIssue) {
      addFinding(findings, {
        severity: "HIGH",
        category: "CORS",
        source: "grey-box",
        host: `${hostIp}:${t.port}`,
        title: "Xavfli CORS konfiguratsiyasi (* + Allow-Credentials: true)",
        evidence: `ACAO: ${acao}, ACAC: ${acac}`,
        remediation: "Faqat aniq ishonchli domenlarni Allow-Origin ro‘yxatiga qo‘shing",
        score: 7,
      });
    }

    results.push({
      url: activeRes.url,
      status: activeRes.status,
      present,
      missing,
      cookie_issues: cookieIssues,
      redirect_to_https: redirectToHttps,
      cors_issue: corsIssue,
    });
  }

  return { results, sampleHeaders };
}

async function checkRateLimit(hostIp: string, domain: string | null, findings: AuditFinding[]): Promise<{ active: boolean; statuses: number[]; headersFound: boolean }> {
  const hostHeader = domain || formatUrlHost(hostIp);
  for (const scheme of ["https", "http"]) {
    const url = `${scheme}://${hostHeader}/`;
    const statuses: number[] = [];
    let headersFound = false;
    for (let i = 0; i < 4; i++) {
      const res = await httpRequestOnce(url, 3500, hostIp);
      if (res) {
        statuses.push(res.status);
        for (const hk of Object.keys(res.headers)) {
          if (hk.toLowerCase().includes("ratelimit") || hk.toLowerCase().includes("retry-after")) {
            headersFound = true;
          }
        }
      }
      await new Promise((r) => setTimeout(r, 120));
    }
    if (statuses.length > 0) {
      const active = statuses.includes(429) || headersFound;
      if (active) {
        addFinding(findings, {
          severity: "INFO",
          category: "Rate-Limit",
          source: "grey-box",
          host: hostIp,
          title: "HTTP Rate Limiting faol",
          evidence: `Statuslar: [${statuses.join(", ")}], Header: ${headersFound}`,
          remediation: "Normal himoya holati",
          score: 0,
        });
      }
      return { active, statuses, headersFound };
    }
  }
  return { active: false, statuses: [], headersFound: false };
}

export async function runHybridAudit(rawTarget: string, mode: 1 | 2 | 3) {
  const startedAt = Date.now();
  const caps = await getEngineCapabilities();
  const { ip, domain, customPort, isIpv6 } = await validateAndResolveTarget(rawTarget);

  const findings: AuditFinding[] = [];
  const externalNotes: string[] = [];
  let extTotal = 0;
  let extOk = 0;

  // 1. DNS Audit
  let dnsRes: DnsAuditResult = { checked: false, spf: null, dmarc: null, caa: null, mx: [], cnames: [] };
  if (domain) {
    extTotal += 1;
    dnsRes = await auditDns(domain, findings);
    extOk += 1;
  }

  // 2. Port Scan (Nmap auto-detect or native TCP RISK_PORTS)
  extTotal += 1;
  const baseList =
    mode === 1 ? QUICK_PORTS : mode === 2 ? NORMAL_PORTS : Object.keys(RISK_PORTS).map(Number);
  const scanPortList = Array.from(new Set(customPort ? [customPort, ...baseList] : baseList)).sort((a, b) => a - b);

  let ports: AuditPort[] = [];
  let usedEngine: "nmap-hybrid" | "native-hybrid" = "native-hybrid";
  if (caps.nmap) {
    const nmapRes = await scanWithNmap(ip, scanPortList, isIpv6);
    if (nmapRes) {
      ports = nmapRes;
      usedEngine = "nmap-hybrid";
    }
  }
  if (ports.length === 0) {
    ports = await scanPortsNative(ip, scanPortList);
    if (!caps.nmap) {
      externalNotes.push("Serverda nmap binar dasturi o‘rnatilmagan — Node.js real TCP connect skaneri ishlatildi. To‘liq -sS / UDP / OS fingerprint uchun server_audit_v5.py ni lokal ishlating.");
    }
  }
  extOk += 1;

  const fwProbe = {
    open: ports.filter((p) => p.state === "open").length,
    closed: ports.filter((p) => p.state === "closed").length,
    filtered: ports.filter((p) => p.state.includes("filtered")).length,
  };
  if (fwProbe.filtered === 0 && fwProbe.open > 5) {
    addFinding(findings, {
      severity: "MEDIUM",
      category: "Firewall",
      source: "black-box",
      host: ip,
      title: "Tashqi firewall cheklovi aniqlanmadi (filtered portlar 0)",
      evidence: `Probe: open=${fwProbe.open}, closed=${fwProbe.closed}, filtered=0`,
      remediation: "Keraksiz portlarni firewall (DROP) bilan yoping",
      score: 4,
    });
  }

  for (const p of ports) {
    if (p.state === "open" && ["CRITICAL", "HIGH", "MEDIUM"].includes(p.risk)) {
      addFinding(findings, {
        severity: p.risk,
        category: "Open Port",
        source: "black-box",
        host: `${ip}:${p.port}/${p.proto}`,
        title: `Ochiq port: ${p.port}/${p.proto.toUpperCase()} (${p.service})`,
        evidence: `Versiya/Banner: ${p.version}`,
        remediation: p.recommendation,
        score: p.score,
      });
    }
  }

  const openTcp = ports.filter((p) => p.state === "open" && p.proto === "tcp").map((p) => p.port);

  // 3. SSH KEXINIT on all open SSH ports
  const sshPorts = openTcp.filter((p) => p === 22);
  const sshResults: SshAuditResult[] = [];
  for (const sp of sshPorts) {
    extTotal += 1;
    const sr = await auditSshKexinit(ip, sp, findings);
    sshResults.push(sr);
    if (sr.banner) extOk += 1;
  }

  // 4. SSL/TLS Audit
  const sslPorts = Array.from(
    new Set([
      ...openTcp.filter((p) => p === 443 || p === 8443),
      ...(customPort === 443 || customPort === 8443 ? [customPort] : []),
    ])
  );
  const sslResults: SslAuditResult[] = [];
  for (const tp of sslPorts) {
    extTotal += 1;
    const res = await auditSsl(ip, domain, tp, findings);
    sslResults.push(res);
    if (res.reachable) extOk += 1;
  }

  // 5. HTTP Security Headers / Cookies / CORS
  extTotal += 1;
  const { results: httpResults, sampleHeaders } = await auditHttp(ip, domain, openTcp, customPort, findings);
  if (httpResults.length > 0) extOk += 1;

  // 6. Passive CDN & WAF
  const { cdn, waf } = detectCdnAndWaf(ip, domain, dnsRes, sampleHeaders, findings);

  // 7. Gentle Rate-Limit Check
  const rateLimit = mode >= 2 ? await checkRateLimit(ip, domain, findings) : { active: false, statuses: [], headersFound: false };

  const sortedFindings = findings.sort(
    (a, b) => (SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity]) || (b.score - a.score)
  );
  const totalScore = sortedFindings.reduce((acc, f) => acc + f.score, 0);
  const extPct = Math.round((extOk / Math.max(extTotal, 1)) * 100);

  return {
    meta: {
      tool_version: "5.0-hybrid",
      engine: usedEngine,
      target: rawTarget.trim(),
      ip,
      domain,
      generated_at: new Date().toISOString(),
      duration_ms: Date.now() - startedAt,
      total_risk_score: totalScore,
      external_coverage_pct: extPct,
      internal_coverage_pct: null,
      coverage_details: {
        external_checks_total: extTotal,
        external_checks_ok: extOk,
        external_notes: externalNotes,
        internal_checks_total: 0,
        internal_checks_ok: 0,
        internal_skipped: ["White-box (--local / --ssh) brauzer konteyneridan ishga tushirilmaydi; JSON import orqali qo‘shing."],
      },
      cdn,
      waf,
      dns: dnsRes,
      firewall_probe: fwProbe,
      rate_limit: rateLimit,
    },
    hosts: [
      {
        ip,
        os: usedEngine === "nmap-hybrid" ? "Nmap tekshiruvi bajarildi" : "Root huquqisiz aniqlanmadi",
        ports,
        host_port_score: ports.filter((p) => p.state === "open").reduce((acc, p) => acc + p.score, 0),
      },
    ],
    ssl_results: sslResults,
    ssh_results: sshResults,
    http_results: httpResults,
    correlation: [],
    findings: sortedFindings,
  };
}
