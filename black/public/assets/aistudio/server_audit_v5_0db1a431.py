#!/usr/bin/env python3
"""
Server Security Audit Tool v5.0 — Hybrid (Black-box + Grey-box + White-box)
Faqat o'z server va infratuzilmangizni himoya va audit qilish uchun.

v4 -> v5 YANGILANISHLAR VA TUZATISHLAR:
  + Gibrid arxitektura: Tashqi (Black-box) + Ichki (--local / --ssh White-box) + Korrelyatsiya
  + --min-rate / --max-rate to'qnashuvi tuzatildi (Nmap crash bartaraf etildi)
  + Firewall tahlili uchun alohida --open siz tezkor probe (filtered portlar aniq ko'rinadi)
  + Root bo'lmaganda avtomatik -sT rejimi va Windows/macOS/Linux mosligi
  + Multi-host / CIDR subnet uchun to'g'ri host-by-host sikl va ball hisoblash
  + IPv6 to'liq qo'llab-quvvatlash (-6, [ipv6] URL, IPv6 CDN rangelar)
  + Yagona Finding va Coverage (Qamrov %) tizimi — SSL/HTTP/SSH/DNS/White-box hammasi hisobotga kiradi
  + Pure-Python SSH KEXINIT tahlili (barcha topilgan SSH portlarida ishlaydi)
  + SSL: muddati o'tgan/self-signed sertifikatlarda ham tafsilotlarni o'qish + barcha TLS portlar
  + HTTP: barcha Set-Cookie headerlarini tekshirish (get_all), CORS va HTTP->HTTPS redirect
  + DNS xavfsizlik auditi (SPF, DMARC, CAA)
  + HTML hisobotda to'liq html.escape() (XSS himoyasi) + qidiruv/filtr
  + CLI flaglar (argparse) va --compare <old.json> Delta solishtirish
"""

from __future__ import annotations

import argparse
import concurrent.futures
import datetime
import html
import ipaddress
import json
import os
import re
import shlex
import shutil
import socket
import ssl
import struct
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any, Optional

try:
    import nmap
except ImportError:
    print("[!] python-nmap topilmadi. O'rnatish: pip install python-nmap")
    sys.exit(1)

try:
    from rich.console import Console
    from rich.panel import Panel
    from rich.progress import (
        BarColumn,
        Progress,
        SpinnerColumn,
        TextColumn,
        TimeElapsedColumn,
    )
    from rich.prompt import Confirm, Prompt
    from rich.rule import Rule
    from rich.table import Table
    from rich.text import Text
    from rich import box
except ImportError:
    try:
        subprocess.run([sys.executable, "-m", "pip", "install", "rich"], check=True)
        from rich.console import Console
        from rich.panel import Panel
        from rich.progress import (
            BarColumn,
            Progress,
            SpinnerColumn,
            TextColumn,
            TimeElapsedColumn,
        )
        from rich.prompt import Confirm, Prompt
        from rich.rule import Rule
        from rich.table import Table
        from rich.text import Text
        from rich import box
    except Exception:
        print("[!] 'rich' kutubxonasi topilmadi. O'rnatish: pip install rich (yoki apt install python3-rich)")
        sys.exit(1)

console = Console()
REPORTS_DIR = Path(__file__).resolve().parent / "audit_reports"
REPORTS_DIR.mkdir(exist_ok=True)

BANNER = """\
███████╗███████╗██████╗ ██╗   ██╗███████╗██████╗      █████╗ ██╗   ██╗██████╗ ██╗████████╗
██╔════╝██╔════╝██╔══██╗██║   ██║██╔════╝██╔══██╗    ██╔══██╗██║   ██║██╔══██╗██║╚══██╔══╝
███████╗█████╗  ██████╔╝██║   ██║█████╗  ██████╔╝    ███████║██║   ██║██║  ██║██║   ██║
╚════██║██╔══╝  ██╔══██╗╚██╗ ██╔╝██╔══╝  ██╔══██╗    ██╔══██║██║   ██║██║  ██║██║   ██║
███████║███████╗██║  ██║ ╚████╔╝ ███████╗██║  ██║    ██║  ██║╚██████╔╝██████╔╝██║   ██║
╚══════╝╚══════╝╚═╝  ╚═╝  ╚═══╝  ╚══════╝╚═╝  ╚═╝    ╚═╝  ╚═╝ ╚═════╝ ╚═════╝ ╚═╝   ╚═╝
            v5.0 — Hybrid Security Audit (Black-box + White-box + Correlation)"""

# ═══════════════════════════════════════════════════════════════════════════════
#  MA'LUMOT MODELLARI VA BAZALAR
# ═══════════════════════════════════════════════════════════════════════════════

SEVERITY_RANK = {"CRITICAL": 5, "HIGH": 4, "MEDIUM": 3, "LOW": 2, "INFO": 1}
SEVERITY_STYLE = {
    "CRITICAL": "bold red",
    "HIGH": "bold yellow",
    "MEDIUM": "bold cyan",
    "LOW": "bold green",
    "INFO": "dim",
}

RISK_PORTS = {
    21:    ("FTP",           "CRITICAL", 10, "Shifrsiz fayl uzatish",             "SFTP ga o'ting, FTP o'chiring"),
    22:    ("SSH",           "MEDIUM",    4, "Brute-force xavfi",                  "Key auth, PermitRootLogin no, fail2ban"),
    23:    ("Telnet",        "CRITICAL", 10, "Shifrsiz protokol",                  "Darhol o'chiring, SSH ishlating"),
    25:    ("SMTP",          "HIGH",      7, "Open relay / spam xavfi",            "SPF/DKIM/DMARC, relay cheklang"),
    53:    ("DNS",           "MEDIUM",    5, "DDoS amplification xavfi",           "Rekursiv so'rovlarni cheklang"),
    80:    ("HTTP",          "MEDIUM",    3, "Shifrsiz web — MITM",                "HTTPS ga yo'naltiring"),
    110:   ("POP3",          "HIGH",      7, "Shifrsiz mail olish",                "POP3S (995) ishlating"),
    111:   ("RPCbind",       "HIGH",      7, "NFS exploit xavfi",                  "Firewall bilan yoping"),
    135:   ("RPC/DCOM",      "HIGH",      7, "Windows RPC xavfi",                  "Faqat ichki tarmoqqa cheklang"),
    139:   ("NetBIOS",       "HIGH",      7, "Ma'lumot sizishi",                   "Tashqi tarmoqdan bloklang"),
    143:   ("IMAP",          "MEDIUM",    4, "Shifrsiz mail",                      "IMAPS (993) ishlating"),
    161:   ("SNMP",          "HIGH",      7, "Community string xavfi",             "SNMPv3 ishlating, firewall yoping"),
    443:   ("HTTPS",         "LOW",       0, "Xavfsiz web",                        "TLS 1.2+, sertifikat muddati"),
    445:   ("SMB",           "CRITICAL", 10, "SMB tarmoq xavfi",                   "Tashqaridan BLOKLANG! VPN ishlating"),
    465:   ("SMTPS",         "LOW",       1, "Xavfsiz SMTP",                       "Konfiguratsiyani tekshiring"),
    587:   ("SMTP/TLS",      "LOW",       1, "Mail submission",                    "Auth majburiy qiling"),
    993:   ("IMAPS",         "LOW",       1, "Xavfsiz IMAP",                       "Normal"),
    995:   ("POP3S",         "LOW",       1, "Xavfsiz POP3",                       "Normal"),
    1433:  ("MSSQL",         "CRITICAL", 10, "DB internetga ochiq",                "127.0.0.1 bind, VPN orqali ulang"),
    1521:  ("Oracle DB",     "CRITICAL", 10, "Oracle DB ochiq",                    "Firewall bilan yoping"),
    2049:  ("NFS",           "HIGH",      7, "Fayl tizimi ochiq",                  "Faqat ichki tarmoqqa cheklang"),
    2181:  ("ZooKeeper",     "CRITICAL", 10, "Auth yo'q — klaster",                "Tashqaridan BLOKLANG"),
    2375:  ("Docker API",    "CRITICAL", 10, "Docker auth yo'q",                   "DARHOL o'chiring! TLS/socket ishlating"),
    2376:  ("Docker TLS",    "HIGH",      7, "Docker TLS porti",                   "Client cert auth majburiy qiling"),
    3000:  ("Dev Server",    "MEDIUM",    5, "Dev server internetda",              "Production da 127.0.0.1 ga bind qiling"),
    3306:  ("MySQL",         "CRITICAL", 10, "DB internetga ochiq",                "bind-address = 127.0.0.1 qiling"),
    3389:  ("RDP",           "CRITICAL", 10, "Brute-force / RDP xavfi",            "VPN orqali cheklang, NLA yoqing"),
    4444:  ("Suspicious",    "CRITICAL", 10, "Nostandart / backdoor porti",        "Jarayonni DARHOL tekshiring (ss -tulpn)"),
    5432:  ("PostgreSQL",    "CRITICAL", 10, "DB ochiq",                           "listen_addresses='localhost', pg_hba.conf"),
    5601:  ("Kibana",        "HIGH",      7, "Log dashboard ochiq",                "Auth qo'shing, reverse proxy orqali yoping"),
    5900:  ("VNC",           "CRITICAL", 10, "Shifrsiz masofadan ekran",           "O'chiring yoki SSH tunnel ishlating"),
    6379:  ("Redis",         "CRITICAL", 10, "Redis tashqariga ochiq",             "requirepass + bind 127.0.0.1"),
    7001:  ("WebLogic",      "CRITICAL", 10, "Application server ochiq",           "Patch qo'ying, tashqaridan yoping"),
    8080:  ("HTTP-Alt",      "MEDIUM",    4, "Alternativ web port",                "Nginx TLS reverse proxy orqali bering"),
    8443:  ("HTTPS-Alt",     "LOW",       1, "Alternativ HTTPS",                   "TLS konfiguratsiyani tekshiring"),
    8888:  ("Jupyter",       "CRITICAL", 10, "Notebook server internetda",         "Token/parol, faqat localhost/VPN"),
    9000:  ("PHP-FPM/Admin", "CRITICAL", 10, "Ichki FastCGI/admin port",           "HECH QACHON internetga ochmang"),
    9200:  ("Elasticsearch", "CRITICAL", 10, "ES API ochiq",                       "xpack.security.enabled: true + localhost"),
    9300:  ("ES Cluster",    "CRITICAL", 10, "Elasticsearch cluster",              "Tashqaridan BLOKLANG"),
    11211: ("Memcached",     "CRITICAL", 10, "DDoS amplification xavfi",           "127.0.0.1 bind qiling, UDP o'chiring"),
    27017: ("MongoDB",       "CRITICAL", 10, "NoSQL DB internetda",                "authorization: enabled + bindIp: 127.0.0.1"),
    27018: ("MongoDB",       "CRITICAL", 10, "MongoDB shard",                      "Tashqaridan BLOKLANG"),
    50000: ("Jenkins",       "CRITICAL", 10, "CI/CD boshqaruvi ochiq",             "Auth sozlang, VPN orqali cheklang"),
}

CDN_RANGES = {
    "Cloudflare": [
        "173.245.48.0/20", "103.21.244.0/22", "103.22.200.0/22", "103.31.4.0/22",
        "141.101.64.0/18", "108.162.192.0/18", "190.93.240.0/20", "188.114.96.0/20",
        "197.234.240.0/22", "198.41.128.0/17", "162.158.0.0/15", "104.16.0.0/13",
        "104.24.0.0/14", "172.64.0.0/13", "131.0.72.0/22",
        "2400:cb00::/32", "2606:4700::/32", "2803:f800::/32", "2405:b500::/32",
        "2405:8100::/32", "2a06:98c0::/29", "2c0f:f248::/32",
    ],
    "Akamai": [
        "23.32.0.0/11", "23.64.0.0/14", "23.192.0.0/11", "72.246.0.0/15",
        "96.16.0.0/15", "96.6.0.0/15", "2.16.0.0/13", "92.122.0.0/15",
    ],
    "Fastly": [
        "23.235.32.0/20", "43.249.72.0/22", "103.244.50.0/24", "103.245.222.0/23",
        "103.245.224.0/24", "104.156.80.0/20", "151.101.0.0/16", "157.52.64.0/18",
        "167.82.0.0/17", "167.82.128.0/20", "172.111.64.0/18", "185.31.16.0/22",
        "199.27.72.0/21", "199.232.0.0/16", "2a04:4e40::/32", "2a04:4e42::/32",
    ],
    "AWS CloudFront": [
        "13.32.0.0/15", "13.35.0.0/16", "52.46.0.0/18", "52.84.0.0/15",
        "54.182.0.0/16", "54.192.0.0/16", "54.230.0.0/16", "54.239.128.0/18",
        "64.252.64.0/18", "204.246.164.0/22", "205.251.192.0/19",
    ],
    "Sucuri": ["192.88.134.0/23", "185.93.228.0/22", "66.248.200.0/22", "208.109.0.0/18"],
    "Imperva": ["199.83.128.0/21", "198.143.32.0/21", "149.126.72.0/21", "103.28.248.0/22"],
}

WAF_PASSIVE_SIGNATURES = {
    "Cloudflare": {
        "headers": ["cf-ray", "cf-cache-status", "cf-request-id"],
        "server": ["cloudflare"],
        "cookies": ["__cf_bm", "cf_clearance"],
    },
    "AWS CloudFront/WAF": {
        "headers": ["x-amzn-requestid", "x-amz-cf-id", "x-amz-rid"],
        "server": ["cloudfront", "awselb"],
        "cookies": ["awsalb", "awsalbcors"],
    },
    "Imperva/Incapsula": {
        "headers": ["x-iinfo", "x-cdn"],
        "server": ["incapsula"],
        "cookies": ["incap_ses_", "visid_incap_"],
    },
    "Sucuri": {
        "headers": ["x-sucuri-id", "x-sucuri-cache"],
        "server": ["sucuri"],
        "cookies": ["sucuri_cloudproxy"],
    },
    "Akamai": {
        "headers": ["x-akamai-request-id", "akamai-origin-hop", "x-check-cacheable"],
        "server": ["akamaisite", "akamaighost"],
        "cookies": ["ak_bmsc", "bm_sz"],
    },
    "F5 BIG-IP ASM": {
        "headers": ["x-wa-info"],
        "server": ["big-ip", "bigip"],
        "cookies": ["ts", "bigipserver"],
    },
}


@dataclass
class Finding:
    severity: str
    category: str
    source: str  # black-box | grey-box | white-box | correlation
    title: str
    evidence: str = ""
    remediation: str = ""
    score: int = 0
    host: str = ""

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass
class AuditContext:
    target_input: str
    ip: str
    domain: Optional[str]
    custom_port: Optional[int]
    is_cidr: bool
    is_ipv6: bool
    mode: int
    findings: list[Finding] = field(default_factory=list)
    coverage: dict[str, Any] = field(default_factory=lambda: {
        "external_checks_total": 0,
        "external_checks_ok": 0,
        "external_notes": [],
        "internal_checks_total": 0,
        "internal_checks_ok": 0,
        "internal_skipped": [],
    })
    internal_data: dict[str, Any] = field(default_factory=dict)

    def add_finding(self, f: Finding) -> None:
        # Dublikatlarni oldini olish
        key = (f.host, f.category, f.title, f.source)
        for existing in self.findings:
            if (existing.host, existing.category, existing.title, existing.source) == key:
                return
        self.findings.append(f)


# ═══════════════════════════════════════════════════════════════════════════════
#  YORDAMCHI FUNKSIYALAR
# ═══════════════════════════════════════════════════════════════════════════════

def utc_now() -> datetime.datetime:
    return datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None)


def is_root() -> bool:
    euid_fn = getattr(os, "geteuid", None)
    return euid_fn() == 0 if euid_fn else False


def check_nmap() -> nmap.PortScanner:
    try:
        return nmap.PortScanner()
    except nmap.PortScannerError:
        console.print("[red]✗ Nmap topilmadi! O'rnatish: sudo apt install nmap[/red]")
        sys.exit(1)


def format_url_host(host: str) -> str:
    try:
        ip_obj = ipaddress.ip_address(host)
        if ip_obj.version == 6:
            return f"[{host}]"
    except ValueError:
        pass
    return host


def validate_target(target: str) -> bool:
    target = target.strip()
    if not target or len(target) > 253:
        return False
    if target.startswith("-"):
        return False
    if any(ch.isspace() for ch in target):
        return False
    forbidden = [";", "&", "|", "`", "$", "<", ">", "\\", '"', "'", "(", ")"]
    if any(ch in target for ch in forbidden):
        return False
    return True


def resolve_target(target: str) -> tuple[Optional[str], Optional[str], Optional[int], bool, bool]:
    """
    Qaytaradi: (ip_or_cidr, domain, custom_port, is_cidr, is_ipv6)
    """
    raw = target.strip()
    custom_port: Optional[int] = None

    if "://" in raw:
        parsed = urllib.parse.urlparse(raw)
        host_part = parsed.hostname or ""
        custom_port = parsed.port
    else:
        clean = raw.split("/")[0] if not re.match(r"^[0-9a-fA-F:.]+/\d+$", raw) else raw
        # CIDR tekshiruvi
        try:
            net = ipaddress.ip_network(raw, strict=False)
            if net.num_addresses > 1:
                return str(net), None, None, True, (net.version == 6)
            return str(net.network_address), None, None, False, (net.version == 6)
        except ValueError:
            pass

        # [IPv6]:port
        if clean.startswith("[") and "]" in clean:
            host_part = clean[1:clean.index("]")]
            rest = clean[clean.index("]") + 1:]
            if rest.startswith(":") and rest[1:].isdigit():
                custom_port = int(rest[1:])
        elif clean.count(":") == 1 and clean.split(":")[1].isdigit():
            host_part, p = clean.split(":", 1)
            custom_port = int(p)
        else:
            host_part = clean

    if not host_part or not validate_target(host_part):
        return None, None, None, False, False

    try:
        ip_obj = ipaddress.ip_address(host_part)
        return str(ip_obj), None, custom_port, False, (ip_obj.version == 6)
    except ValueError:
        pass

    try:
        infos = socket.getaddrinfo(host_part, None, proto=socket.IPPROTO_TCP)
        # IPv4 ni birinchi afzal ko'ramiz, bo'lmasa IPv6
        v4 = [i[4][0] for i in infos if i[0] == socket.AF_INET]
        v6 = [i[4][0] for i in infos if i[0] == socket.AF_INET6]
        chosen = v4[0] if v4 else (v6[0] if v6 else None)
        if not chosen:
            return None, None, None, False, False
        is_v6 = ipaddress.ip_address(chosen).version == 6
        return chosen, host_part, custom_port, False, is_v6
    except socket.gaierror:
        return None, None, None, False, False


def _http_get(
    url: str,
    timeout: int = 8,
    follow_redirects: bool = True,
) -> tuple[Optional[int], Any, str, str]:
    """
    Qaytaradi: (status_code, headers_obj, body_snippet, final_url)
    headers_obj orqali headers.get_all("Set-Cookie") ishlatish mumkin.
    """
    headers = {"User-Agent": "ServerAudit/5.0 (Defensive Security Check)"}
    req = urllib.request.Request(url, headers=headers)
    ctx = ssl.create_default_context()
    ctx.check_hostname = False
    ctx.verify_mode = ssl.CERT_NONE

    class _NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, req, fp, code, msg, headers, newurl):
            return None

    handlers = [urllib.request.HTTPSHandler(context=ctx)]
    if not follow_redirects:
        handlers.append(_NoRedirect())
    opener = urllib.request.build_opener(*handlers)

    try:
        with opener.open(req, timeout=timeout) as r:
            body = r.read(8192).decode("utf-8", errors="replace")
            return r.status, r.headers, body, r.geturl()
    except urllib.error.HTTPError as e:
        body = ""
        try:
            body = e.read(4096).decode("utf-8", errors="replace")
        except Exception:
            pass
        return e.code, e.headers, body, e.geturl()
    except Exception:
        return None, None, "", url


# ═══════════════════════════════════════════════════════════════════════════════
#  1. HOST / SUBNET DISCOVERY
# ═══════════════════════════════════════════════════════════════════════════════

def discover_hosts(ctx: AuditContext, interactive: bool = True) -> tuple[list[str], str]:
    """
    Qaytaradi: (live_hosts, pn_flag)
    """
    console.print(Rule("[bold cyan]1. Host Mavjudligi Tekshiruvi[/bold cyan]"))
    v6_flag = "-6" if ctx.is_ipv6 else ""

    if ctx.is_cidr:
        console.print(f"  [dim]Subnet skanerlanmoqda: {ctx.ip}[/dim]")
        try:
            nm = nmap.PortScanner()
            nm.scan(ctx.ip, arguments=f"-sn -T4 {v6_flag}".strip())
            hosts = [h for h in nm.all_hosts() if nm[h].state() == "up"]
            if not hosts:
                # TCP discovery fallback (top ports)
                nm.scan(ctx.ip, arguments=f"-PS22,80,443 -T4 {v6_flag}".strip())
                hosts = [h for h in nm.all_hosts() if nm[h].state() == "up"]
            console.print(f"  [green]✓ {len(hosts)} ta faol host topildi[/green]")
            return hosts, "-Pn" if not hosts else ""
        except Exception as e:
            console.print(f"  [yellow]⚠ Subnet discovery xatosi: {e}[/yellow]")
            return [ctx.ip], "-Pn"

    # Yagona IP tekshiruvi: ICMP -> TCP -> Nmap ACK/SYN
    ping_cmd = ["ping", "-6" if ctx.is_ipv6 else "-4", "-c", "2", "-W", "2", ctx.ip]
    if sys.platform.startswith("win"):
        ping_cmd = ["ping", "-n", "2", "-w", "2000", ctx.ip]
    try:
        r = subprocess.run(ping_cmd, capture_output=True, text=True, timeout=8)
        if r.returncode == 0:
            console.print("  [green]✓ ICMP ping muvaffaqiyatli[/green]")
            return [ctx.ip], ""
    except Exception:
        pass

    console.print("  [yellow]⚠ ICMP javob bermadi — TCP fallback tekshirilmoqda...[/yellow]")
    probe_ports = [443, 80, 22, 8443, 8080, 25, 3389, 21]
    if ctx.custom_port and ctx.custom_port not in probe_ports:
        probe_ports.insert(0, ctx.custom_port)

    for port in probe_ports:
        try:
            with socket.create_connection((ctx.ip, port), timeout=3):
                console.print(f"  [green]✓ TCP:{port} orqali online (-Pn ishlatiladi)[/green]")
                return [ctx.ip], "-Pn"
        except Exception:
            continue

    console.print("  [yellow]⚠ Ping ham, asosiy TCP portlar ham javob bermadi.[/yellow]")
    if interactive:
        if not Confirm.ask("  Baribir -Pn bilan davom etasizmi?", default=True):
            sys.exit(0)
    return [ctx.ip], "-Pn"


# ═══════════════════════════════════════════════════════════════════════════════
#  2. PASSIV CDN & WAF ANIQLASH (Hujum payloadlarisiz!)
# ═══════════════════════════════════════════════════════════════════════════════

def detect_cdn_and_waf(ctx: AuditContext, host_ip: str) -> tuple[list[str], list[str]]:
    """
    Passiv usullar: IP range + HTTP headerlar + Cookie nomlari + DNS CNAME.
    """
    cdn_found: list[str] = []
    waf_found: list[str] = []

    try:
        ip_obj = ipaddress.ip_address(host_ip)
        for cdn_name, ranges in CDN_RANGES.items():
            for cidr in ranges:
                try:
                    if ip_obj in ipaddress.ip_network(cidr, strict=False):
                        if cdn_name not in cdn_found:
                            cdn_found.append(cdn_name)
                        break
                except ValueError:
                    continue
    except ValueError:
        pass

    target_host = ctx.domain if ctx.domain else format_url_host(host_ip)
    schemes = ["https", "http"]
    for scheme in schemes:
        port_part = f":{ctx.custom_port}" if ctx.custom_port else ""
        status, hdrs, _, _ = _http_get(f"{scheme}://{target_host}{port_part}/", timeout=6)
        if status is None or hdrs is None:
            continue

        h_low = {k.lower(): v.lower() for k, v in hdrs.items()}
        cookies_raw = " ".join(hdrs.get_all("Set-Cookie") or []).lower()
        srv = h_low.get("server", "")

        # Passiv CDN headerlar (oddiy nginx/varnish x-cache larni CDN deb aldamaslik uchun aniqroq)
        strong_cdn_headers = {
            "cf-ray": "Cloudflare",
            "x-amz-cf-id": "AWS CloudFront",
            "x-akamai-request-id": "Akamai",
            "x-fastly-request-id": "Fastly",
            "x-sucuri-id": "Sucuri",
            "x-iinfo": "Imperva",
        }
        for hk, cname in strong_cdn_headers.items():
            if hk in h_low and cname not in cdn_found:
                cdn_found.append(cname)

        # Passiv WAF imzolari
        for waf_name, sig in WAF_PASSIVE_SIGNATURES.items():
            score = 0
            for hk in sig["headers"]:
                if hk in h_low:
                    score += 2
            for sv in sig["server"]:
                if sv in srv:
                    score += 3
            for ck in sig["cookies"]:
                if ck in cookies_raw:
                    score += 1
            if score >= 2 and waf_name not in waf_found:
                waf_found.append(waf_name)
        break

    # DNS CNAME tekshiruvi
    if ctx.domain and shutil.which("dig"):
        try:
            r = subprocess.run(
                ["dig", "+short", "CNAME", ctx.domain],
                capture_output=True,
                text=True,
                timeout=5,
            )
            cname = r.stdout.strip().lower()
            for pat, name in [
                ("cloudflare", "Cloudflare"),
                ("akamai", "Akamai"),
                ("edgekey", "Akamai"),
                ("fastly", "Fastly"),
                ("cloudfront", "AWS CloudFront"),
                ("sucuri", "Sucuri"),
                ("incapsula", "Imperva"),
            ]:
                if pat in cname and name not in cdn_found:
                    cdn_found.append(name)
        except Exception:
            pass

    if cdn_found:
        ctx.add_finding(
            Finding(
                severity="INFO",
                category="CDN/Proxy",
                source="black-box",
                host=host_ip,
                title=f"CDN/Reverse Proxy aniqlandi: {', '.join(cdn_found)}",
                evidence="IP range / DNS CNAME / HTTP sarlavhalar",
                remediation="Origin server firewalli faqat CDN IP laridan 80/443 trafikni qabul qilishiga ishonch hosil qiling",
                score=0,
            )
        )
    if waf_found:
        ctx.add_finding(
            Finding(
                severity="INFO",
                category="WAF",
                source="black-box",
                host=host_ip,
                title=f"WAF aniqlandi: {', '.join(waf_found)}",
                evidence="Passiv HTTP sarlavha va cookie imzolari",
                remediation="WAF qoidalari loglash va bloklash rejimida ekanini tekshiring",
                score=0,
            )
        )

    return cdn_found, waf_found


# ═══════════════════════════════════════════════════════════════════════════════
#  3. DNS XAVFSIZLIK AUDITI (SPF / DMARC / CAA)
# ═══════════════════════════════════════════════════════════════════════════════

def dns_security_audit(ctx: AuditContext) -> dict[str, Any]:
    res: dict[str, Any] = {"checked": False, "spf": None, "dmarc": None, "caa": None, "mx": []}
    if not ctx.domain:
        return res
    if not shutil.which("dig"):
        ctx.coverage["external_notes"].append("dig topilmadi — DNS SPF/DMARC/CAA tekshiruvi o'tkazib yuborildi")
        return res

    ctx.coverage["external_checks_total"] += 1
    res["checked"] = True

    def _dig(rtype: str, qname: str) -> list[str]:
        try:
            r = subprocess.run(
                ["dig", "+short", rtype, qname],
                capture_output=True,
                text=True,
                timeout=6,
            )
            return [line.strip() for line in r.stdout.splitlines() if line.strip()]
        except Exception:
            return []

    txts = _dig("TXT", ctx.domain)
    spf_recs = [t for t in txts if "v=spf1" in t.lower()]
    res["spf"] = spf_recs[0] if spf_recs else None

    dmarc_txts = _dig("TXT", f"_dmarc.{ctx.domain}")
    dmarc_recs = [t for t in dmarc_txts if "v=dmarc1" in t.lower()]
    res["dmarc"] = dmarc_recs[0] if dmarc_recs else None

    caa_recs = _dig("CAA", ctx.domain)
    res["caa"] = caa_recs if caa_recs else None
    res["mx"] = _dig("MX", ctx.domain)

    if not res["spf"]:
        ctx.add_finding(
            Finding(
                severity="MEDIUM",
                category="DNS/Email",
                source="black-box",
                host=ctx.domain,
                title="SPF yozuvi topilmadi",
                evidence=f"{ctx.domain} TXT yozuvlarida v=spf1 yo'q",
                remediation="Email spoofingdan himoya uchun TXT SPF yozuvini qo'shing",
                score=4,
            )
        )
    elif "+all" in (res["spf"] or "").lower():
        ctx.add_finding(
            Finding(
                severity="HIGH",
                category="DNS/Email",
                source="black-box",
                host=ctx.domain,
                title="Zaif SPF konfiguratsiyasi (+all)",
                evidence=res["spf"],
                remediation="SPF da +all o'rniga -all yoki ~all ishlating",
                score=7,
            )
        )

    if not res["dmarc"]:
        ctx.add_finding(
            Finding(
                severity="MEDIUM",
                category="DNS/Email",
                source="black-box",
                host=ctx.domain,
                title="DMARC yozuvi topilmadi",
                evidence=f"_dmarc.{ctx.domain} TXT mavjud emas",
                remediation="_dmarc uchun v=DMARC1; p=quarantine (yoki reject) sozlang",
                score=4,
            )
        )
    elif "p=none" in (res["dmarc"] or "").lower():
        ctx.add_finding(
            Finding(
                severity="LOW",
                category="DNS/Email",
                source="black-box",
                host=ctx.domain,
                title="DMARC faqat kuzatuv rejimida (p=none)",
                evidence=res["dmarc"],
                remediation="DMARC siyosatini p=quarantine yoki p=reject ga o'tkazing",
                score=2,
            )
        )

    if not res["caa"]:
        ctx.add_finding(
            Finding(
                severity="LOW",
                category="DNS/SSL",
                source="black-box",
                host=ctx.domain,
                title="CAA DNS yozuvi yo'q",
                evidence=f"{ctx.domain} uchun sertifikat beruvchi CA cheklanmagan",
                remediation="Ruxsat etilgan CA ni ko'rsatish uchun DNS CAA yozuvi qo'shing",
                score=1,
            )
        )

    ctx.coverage["external_checks_ok"] += 1
    return res


# ═══════════════════════════════════════════════════════════════════════════════
#  4. SSL / TLS SERTIFIKAT TEKSHIRUVI (Har qanday port, muddati o'tgan ham)
# ═══════════════════════════════════════════════════════════════════════════════

def ssl_check(ctx: AuditContext, host_ip: str, port: int = 443) -> dict[str, Any]:
    ctx.coverage["external_checks_total"] += 1
    sni_host = ctx.domain if ctx.domain else host_ip
    info: dict[str, Any] = {
        "port": port,
        "reachable": False,
        "verified": False,
        "verify_error": "",
        "cn": "—",
        "issuer": "—",
        "not_after": "",
        "days_left": None,
        "protocol": "",
        "cipher": "",
        "tls_versions": {},
    }

    # 1. Qat'iy verifikatsiya bilan tekshirish
    try:
        strict_ctx = ssl.create_default_context()
        with socket.create_connection((host_ip, port), timeout=8) as sock:
            with strict_ctx.wrap_socket(sock, server_hostname=sni_host) as ss:
                info["reachable"] = True
                info["verified"] = True
                cert = ss.getpeercert() or {}
                info["protocol"] = ss.version() or ""
                c_name, _, bits = ss.cipher() or ("", "", 0)
                info["cipher"] = f"{c_name} ({bits} bit)"
                _extract_cert_fields(cert, info)
    except ssl.SSLCertVerificationError as e:
        info["reachable"] = True
        info["verified"] = False
        info["verify_error"] = str(e)
        ctx.add_finding(
            Finding(
                severity="HIGH",
                category="SSL/TLS",
                source="black-box",
                host=f"{host_ip}:{port}",
                title="SSL sertifikat verifikatsiyadan o'tmadi",
                evidence=str(e),
                remediation="Ishonchli CA dan haqiqiy sertifikat o'rnating va intermediate zanjirni to'liq ulang",
                score=8,
            )
        )
        # Muddati o'tgan/self-signed sertifikat tafsilotlarini ham olish (CERT_NONE + openssl fallback)
        _inspect_unverified_cert(host_ip, sni_host, port, info)
    except (ConnectionRefusedError, TimeoutError, socket.timeout, OSError):
        return info

    # Sertifikat muddati tekshiruvi
    days = info.get("days_left")
    if days is not None:
        if days < 0:
            ctx.add_finding(
                Finding(
                    severity="CRITICAL",
                    category="SSL/TLS",
                    source="black-box",
                    host=f"{host_ip}:{port}",
                    title=f"SSL sertifikat muddati o'tgan ({abs(days)} kun oldin)",
                    evidence=f"notAfter: {info['not_after']}",
                    remediation="Sertifikatni darhol yangilang (masalan certbot / ACME)",
                    score=10,
                )
            )
        elif days < 14:
            ctx.add_finding(
                Finding(
                    severity="HIGH",
                    category="SSL/TLS",
                    source="black-box",
                    host=f"{host_ip}:{port}",
                    title=f"SSL sertifikat muddati tugashiga {days} kun qoldi",
                    evidence=f"notAfter: {info['not_after']}",
                    remediation="Avtomatik yangilanish (certbot renew) ishlayotganini tekshiring",
                    score=6,
                )
            )

    # Zaif cipher
    weak_ciphers = ["RC4", "DES", "3DES", "MD5", "NULL", "EXPORT", "ANON"]
    if any(w in info["cipher"].upper() for w in weak_ciphers):
        ctx.add_finding(
            Finding(
                severity="HIGH",
                category="SSL/TLS",
                source="black-box",
                host=f"{host_ip}:{port}",
                title=f"Zaif SSL/TLS shifr ishlatilmoqda: {info['cipher']}",
                evidence=info["cipher"],
                remediation="Faqat zamonaviy AEAD shifrlarni (AES-GCM, CHACHA20-POLY1305) qoldiring",
                score=7,
            )
        )

    # Eski TLS versiyalari (1.0 / 1.1) tekshiruvi
    if shutil.which("openssl"):
        for ver, flag in [("TLS 1.3", "-tls1_3"), ("TLS 1.2", "-tls1_2"), ("TLS 1.1", "-tls1_1"), ("TLS 1.0", "-tls1")]:
            try:
                r = subprocess.run(
                    ["openssl", "s_client", flag, "-connect", f"{format_url_host(host_ip)}:{port}", "-servername", sni_host],
                    input="Q\n",
                    capture_output=True,
                    text=True,
                    timeout=5,
                )
                ok = "CONNECTED" in r.stdout or "CONNECTED" in r.stderr
                # Ba'zi openssl versiyalarida handshake xato bo'lsa ham CONNECTED chiqadi -> Cipher: 0000 emasligini tekshiramiz
                if ok and "Cipher is (NONE)" not in r.stdout and "Cipher    : 0000" not in r.stdout:
                    info["tls_versions"][ver] = True
                    if ver in ("TLS 1.0", "TLS 1.1"):
                        ctx.add_finding(
                            Finding(
                                severity="HIGH",
                                category="SSL/TLS",
                                source="black-box",
                                host=f"{host_ip}:{port}",
                                title=f"Eskirgan {ver} protokoli yoqilgan",
                                evidence=f"{sni_host}:{port} {ver} ulanishni qabul qildi",
                                remediation="Nginx/Apache da ssl_protocols TLSv1.2 TLSv1.3; qilib cheklang",
                                score=7,
                            )
                        )
                else:
                    info["tls_versions"][ver] = False
            except Exception:
                info["tls_versions"][ver] = None

    ctx.coverage["external_checks_ok"] += 1
    return info


def _extract_cert_fields(cert: dict[str, Any], info: dict[str, Any]) -> None:
    subj = dict(x[0] for x in cert.get("subject", []) if x)
    issuer = dict(x[0] for x in cert.get("issuer", []) if x)
    info["cn"] = subj.get("commonName", "—")
    info["issuer"] = issuer.get("organizationName") or issuer.get("commonName", "—")
    na_str = cert.get("notAfter", "")
    if na_str:
        info["not_after"] = na_str
        try:
            # Locale-independent!
            exp_ts = ssl.cert_time_to_seconds(na_str)
            days = int((exp_ts - time.time()) // 86400)
            info["days_left"] = days
        except Exception:
            pass


def _inspect_unverified_cert(host_ip: str, sni_host: str, port: int, info: dict[str, Any]) -> None:
    try:
        ctx_n = ssl.create_default_context()
        ctx_n.check_hostname = False
        ctx_n.verify_mode = ssl.CERT_NONE
        with socket.create_connection((host_ip, port), timeout=6) as sock:
            with ctx_n.wrap_socket(sock, server_hostname=sni_host) as ss:
                info["protocol"] = ss.version() or ""
                c_name, _, bits = ss.cipher() or ("", "", 0)
                info["cipher"] = f"{c_name} ({bits} bit)"
    except Exception:
        pass
    if shutil.which("openssl"):
        try:
            r = subprocess.run(
                ["openssl", "s_client", "-connect", f"{format_url_host(host_ip)}:{port}", "-servername", sni_host],
                input="Q\n",
                capture_output=True,
                text=True,
                timeout=6,
            )
            m_sub = re.search(r"subject=.*", r.stdout)
            m_iss = re.search(r"issuer=.*", r.stdout)
            if m_sub:
                info["cn"] = m_sub.group(0).replace("subject=", "").strip()[:60]
            if m_iss:
                info["issuer"] = m_iss.group(0).replace("issuer=", "").strip()[:60]
        except Exception:
            pass


# ═══════════════════════════════════════════════════════════════════════════════
#  5. PURE-PYTHON SSH KEXINIT AUDITI (Port 22 va barcha nostandart SSH portlar)
# ═══════════════════════════════════════════════════════════════════════════════

def ssh_kexinit_audit(ctx: AuditContext, host_ip: str, port: int = 22) -> dict[str, Any]:
    ctx.coverage["external_checks_total"] += 1
    result: dict[str, Any] = {
        "port": port,
        "banner": "",
        "kex": [],
        "host_keys": [],
        "ciphers_s2c": [],
        "macs_s2c": [],
        "weak_items": [],
    }
    try:
        with socket.create_connection((host_ip, port), timeout=6) as s:
            s.settimeout(5)
            banner = s.recv(512).decode("utf-8", errors="replace").strip()
            result["banner"] = banner
            if not banner.startswith("SSH-"):
                return result
            s.sendall(b"SSH-2.0-ServerAudit_5.0\r\n")

            # Binary packet o'qish
            header = _recv_exact(s, 5)
            if not header:
                return result
            pkt_len, pad_len = struct.unpack(">IB", header)
            if pkt_len > 65536 or pkt_len < 2:
                return result
            payload = _recv_exact(s, pkt_len - 1)
            if not payload:
                return result
            msg_code = payload[0]
            if msg_code != 20:  # SSH_MSG_KEXINIT
                return result

            # 16 byte cookie dan keyin 10 ta name-list keladi
            offset = 1 + 16
            lists: list[list[str]] = []
            for _ in range(10):
                if offset + 4 > len(payload):
                    break
                slen = struct.unpack(">I", payload[offset:offset + 4])[0]
                offset += 4
                val = payload[offset:offset + slen].decode("utf-8", errors="replace")
                offset += slen
                lists.append([x for x in val.split(",") if x])

            if len(lists) >= 8:
                result["kex"] = lists[0]
                result["host_keys"] = lists[1]
                result["ciphers_s2c"] = lists[3]
                result["macs_s2c"] = lists[5]
    except Exception:
        return result

    weak_kex = ("diffie-hellman-group1-sha1", "diffie-hellman-group14-sha1", "diffie-hellman-group-exchange-sha1", "rsa1024-sha1")
    weak_ciphers = ("arcfour", "blowfish-cbc", "cast128-cbc", "3des-cbc", "aes128-cbc", "aes192-cbc", "aes256-cbc")
    weak_macs = ("hmac-md5", "hmac-sha1", "hmac-md5-96", "hmac-sha1-96", "umac-64@openssh.com")

    found_weak_kex = [k for k in result["kex"] if any(w in k.lower() for w in weak_kex)]
    found_weak_cph = [c for c in result["ciphers_s2c"] if any(w in c.lower() for w in weak_ciphers)]
    found_weak_mac = [m for m in result["macs_s2c"] if any(w == m.lower() or m.lower().startswith(w) for w in weak_macs)]
    found_weak_hk = [h for h in result["host_keys"] if "ssh-dss" in h.lower()]

    if found_weak_kex:
        result["weak_items"].extend(found_weak_kex)
        ctx.add_finding(
            Finding(
                severity="MEDIUM",
                category="SSH",
                source="black-box",
                host=f"{host_ip}:{port}",
                title=f"Zaif SSH KEX algoritmlari: {', '.join(found_weak_kex[:4])}",
                evidence=f"Server taklif qilgan KEX: {', '.join(found_weak_kex)}",
                remediation="/etc/ssh/sshd_config da KexAlgorithms faqat curve25519 va group16/18-sha512 ga cheklang",
                score=5,
            )
        )
    if found_weak_cph:
        result["weak_items"].extend(found_weak_cph)
        ctx.add_finding(
            Finding(
                severity="MEDIUM",
                category="SSH",
                source="black-box",
                host=f"{host_ip}:{port}",
                title=f"Eskirgan SSH CBC/RC4 shifrlari: {', '.join(found_weak_cph[:4])}",
                evidence=f"Ciphers: {', '.join(found_weak_cph)}",
                remediation="/etc/ssh/sshd_config da Ciphers chacha20-poly1305@openssh.com,aes256-gcm@openssh.com qo'ying",
                score=4,
            )
        )
    if found_weak_hk:
        ctx.add_finding(
            Finding(
                severity="HIGH",
                category="SSH",
                source="black-box",
                host=f"{host_ip}:{port}",
                title="Eskirgan ssh-dss (DSA) host kaliti yoqilgan",
                evidence=", ".join(found_weak_hk),
                remediation="DSA host kalitini o'chirib, ed25519 / RSA-sha2 ishlating",
                score=6,
            )
        )
    if found_weak_mac:
        result["weak_items"].extend(found_weak_mac)
        ctx.add_finding(
            Finding(
                severity="LOW",
                category="SSH",
                source="black-box",
                host=f"{host_ip}:{port}",
                title=f"Zaif SSH MAC (MD5/SHA1): {', '.join(found_weak_mac[:4])}",
                evidence=", ".join(found_weak_mac),
                remediation="MACs hmac-sha2-512-etm@openssh.com,hmac-sha2-256-etm@openssh.com ishlating",
                score=2,
            )
        )

    ctx.coverage["external_checks_ok"] += 1
    return result


def _recv_exact(sock: socket.socket, n: int) -> bytes:
    buf = bytearray()
    while len(buf) < n:
        chunk = sock.recv(n - len(buf))
        if not chunk:
            return b""
        buf.extend(chunk)
    return bytes(buf)


# ═══════════════════════════════════════════════════════════════════════════════
#  6. HTTP XAVFSIZLIK SARLAVHALARI, COOKIE VA CORS TEKSHIRUVI
# ═══════════════════════════════════════════════════════════════════════════════

def http_security_audit(ctx: AuditContext, host_ip: str, ports: Optional[list[int]] = None) -> list[dict[str, Any]]:
    ctx.coverage["external_checks_total"] += 1
    host_header = ctx.domain if ctx.domain else format_url_host(host_ip)
    results: list[dict[str, Any]] = []

    check_targets: list[tuple[str, int]] = []
    if ctx.custom_port:
        check_targets.append(("https" if ctx.custom_port in (443, 8443) else "http", ctx.custom_port))
    elif ports:
        for p in ports:
            if p in (443, 8443):
                check_targets.append(("https", p))
            elif p in (80, 8080, 3000):
                check_targets.append(("http", p))
    if not check_targets:
        check_targets = [("https", 443), ("http", 80)]

    sec_headers = {
        "strict-transport-security": ("HSTS", "HIGH", 6, "HTTPS ni majburlaydi"),
        "content-security-policy": ("CSP", "HIGH", 6, "XSS va injection himoyasi"),
        "x-frame-options": ("X-Frame-Options", "MEDIUM", 3, "Clickjacking himoyasi"),
        "x-content-type-options": ("X-Content-Type-Options", "MEDIUM", 3, "MIME sniffing himoyasi"),
        "referrer-policy": ("Referrer-Policy", "LOW", 1, "Referer ma'lumotini cheklaydi"),
        "permissions-policy": ("Permissions-Policy", "LOW", 1, "Brauzer API larini cheklaydi"),
    }

    any_ok = False
    for scheme, port in check_targets:
        default_p = (scheme == "https" and port == 443) or (scheme == "http" and port == 80)
        url = f"{scheme}://{host_header}{'' if default_p else f':{port}'}/"
        st, hdrs, _, final_url = _http_get(url, timeout=8, follow_redirects=False)
        if st is None or hdrs is None:
            continue
        any_ok = True

        # HTTP -> HTTPS redirect tekshiruvi
        if scheme == "http":
            loc = (hdrs.get("Location") or "").lower()
            if st in (301, 302, 307, 308) and loc.startswith("https://"):
                pass
            else:
                ctx.add_finding(
                    Finding(
                        severity="MEDIUM",
                        category="HTTP",
                        source="grey-box",
                        host=f"{host_ip}:{port}",
                        title="HTTP dan HTTPS ga majburiy yo'naltirish (redirect) yo'q",
                        evidence=f"GET {url} -> HTTP {st}",
                        remediation="80-portdan 301 redirect bilan https:// ga yo'naltiring",
                        score=5,
                    )
                )

        # Redirect bo'lsa yakuniy sahifani ham tekshiramiz
        if st in (301, 302, 307, 308):
            st2, hdrs2, _, final_url = _http_get(url, timeout=8, follow_redirects=True)
            if st2 and hdrs2:
                st, hdrs = st2, hdrs2

        h = {k.lower(): v for k, v in hdrs.items()}
        missing = []
        present = {}
        for hk, (label, sev, sc, desc) in sec_headers.items():
            if hk in h:
                present[label] = h[hk]
            else:
                # HSTS faqat HTTPS da tekshiriladi
                if hk == "strict-transport-security" and not final_url.startswith("https://"):
                    continue
                missing.append((label, sev, sc, desc))
                ctx.add_finding(
                    Finding(
                        severity=sev,
                        category="HTTP Headers",
                        source="black-box",
                        host=f"{host_ip}:{port}",
                        title=f"Xavfsizlik sarlavhasi yo'q: {label}",
                        evidence=f"{final_url} javobida '{hk}' mavjud emas",
                        remediation=f"Web serverda '{label}' sarlavhasini qo'shing ({desc})",
                        score=sc,
                    )
                )

        # Server versiya oshkor bo'lishi
        for exp in ("server", "x-powered-by", "x-aspnet-version"):
            if exp in h and any(ch.isdigit() for ch in h[exp]):
                ctx.add_finding(
                    Finding(
                        severity="LOW",
                        category="Info Leak",
                        source="black-box",
                        host=f"{host_ip}:{port}",
                        title=f"Server texnologiya/versiya sarlavhasi ochiq: {exp}",
                        evidence=f"{exp}: {h[exp]}",
                        remediation="Nginx da 'server_tokens off;' va X-Powered-By ni o'chiring",
                        score=2,
                    )
                )

        # Barcha Set-Cookie larni tekshirish (BUG FIX: get_all)
        cookies = hdrs.get_all("Set-Cookie") or []
        cookie_issues: list[str] = []
        for ck in cookies:
            cname = ck.split("=", 1)[0].strip()
            clow = ck.lower()
            probs = []
            if "httponly" not in clow:
                probs.append("HttpOnly")
            if final_url.startswith("https://") and "secure" not in clow:
                probs.append("Secure")
            if "samesite" not in clow:
                probs.append("SameSite")
            if probs:
                cookie_issues.append(f"{cname} ({', '.join(probs)} yo'q)")
        if cookie_issues:
            ctx.add_finding(
                Finding(
                    severity="HIGH",
                    category="HTTP Cookies",
                    source="grey-box",
                    host=f"{host_ip}:{port}",
                    title=f"Cookie xavfsizlik bayroqlari yetishmaydi ({len(cookie_issues)} ta)",
                    evidence="; ".join(cookie_issues[:3]),
                    remediation="Barcha sessiya cookielariga HttpOnly; Secure; SameSite=Lax/Strict qo'ying",
                    score=6,
                )
            )

        # CORS xavfli konfiguratsiya tekshiruvi
        acao = h.get("access-control-allow-origin", "")
        acac = h.get("access-control-allow-credentials", "").lower()
        if acao == "*" and acac == "true":
            ctx.add_finding(
                Finding(
                    severity="HIGH",
                    category="CORS",
                    source="grey-box",
                    host=f"{host_ip}:{port}",
                    title="Xavfli CORS konfiguratsiyasi (* + Allow-Credentials: true)",
                    evidence=f"ACAO: {acao}, ACAC: {acac}",
                    remediation="Faqat aniq ishonchli domenlarni Allow-Origin ro'yxatiga qo'shing",
                    score=7,
                )
            )

        results.append({
            "url": final_url,
            "status": st,
            "present": present,
            "missing": missing,
            "cookie_issues": cookie_issues,
        })

    if any_ok:
        ctx.coverage["external_checks_ok"] += 1
    return results


# ═══════════════════════════════════════════════════════════════════════════════
#  7. WHOIS TEKSHIRUVI (Private IPlarni tashlab ketadi)
# ═══════════════════════════════════════════════════════════════════════════════

def whois_lookup(ctx: AuditContext, host_ip: str) -> list[tuple[str, str]]:
    try:
        ip_obj = ipaddress.ip_address(host_ip)
        if ip_obj.is_private or ip_obj.is_loopback or ip_obj.is_reserved:
            return [("Holat", f"Ichki/Maxsus IP ({host_ip}) — WHOIS shart emas")]
    except ValueError:
        pass

    if not shutil.which("whois"):
        return [("WHOIS", "whois o'rnatilmagan")]

    rows: list[tuple[str, str]] = []
    try:
        r = subprocess.run(["whois", host_ip], capture_output=True, text=True, timeout=12)
        kws = ("netname", "org", "country", "inetnum", "cidr", "netrange", "organization", "orgname", "abuse", "asn", "route")
        seen = set()
        for line in r.stdout.splitlines():
            if ":" in line and any(k in line.lower() for k in kws):
                k, v = line.split(":", 1)
                kl = k.strip().lower()
                if kl not in seen and v.strip():
                    seen.add(kl)
                    rows.append((k.strip(), v.strip()[:70]))
                if len(rows) >= 12:
                    break
    except Exception:
        pass
    return rows


# ═══════════════════════════════════════════════════════════════════════════════
#  8. FIREWALL PROBE + ADAPTIV 2-FAZALI NMAP SKAN
# ═══════════════════════════════════════════════════════════════════════════════

def firewall_probe(host_ip: str, pn_flag: str, is_ipv6: bool) -> dict[str, int]:
    """
    --open SIZ tezkor top-100 tekshiruv — filtered vs open vs closed nisbatini aniq olish uchun!
    """
    counts = {"open": 0, "closed": 0, "filtered": 0}
    scan_type = "-sS" if is_root() else "-sT"
    v6 = "-6" if is_ipv6 else ""
    try:
        nm = nmap.PortScanner()
        nm.scan(host_ip, arguments=f"{scan_type} -T4 --top-ports 100 {pn_flag} {v6} --max-retries=1".strip())
        if host_ip in nm.all_hosts():
            for pd in nm[host_ip].get("tcp", {}).values():
                st = pd.get("state", "")
                if st in counts:
                    counts[st] += 1
                elif "filtered" in st:
                    counts["filtered"] += 1
    except Exception:
        pass
    return counts


def run_nmap_scan(
    ctx: AuditContext,
    host_ip: str,
    pn_flag: str,
    polite_rate: bool = False,
) -> tuple[dict[str, Any], list[dict[str, Any]], list[str]]:
    """
    Xavfsiz 2-fazali Nmap skan.
    Hech qachon --min-rate va --max-rate to'qnashmaydi.
    Root bo'lmasa avtomatik -sT ga tushadi.
    """
    master: dict[str, Any] = {}
    os_matches: list[dict[str, Any]] = []
    errors: list[str] = []

    root_ok = is_root()
    scan_type = "-sS" if root_ok else "-sT"
    v6_flag = "-6" if ctx.is_ipv6 else ""

    # Rate konfiguratsiyasi (to'qnashuvsiz!)
    if polite_rate:
        rate_args = "--scan-delay 150ms --max-rate 150"
        port_scope = "--top-ports 1000" if ctx.mode == 1 else "-p-"
    else:
        if ctx.mode == 1:
            rate_args = "--min-rate 2000 --max-retries 1"
            port_scope = "--top-ports 2000"
        elif ctx.mode == 2:
            rate_args = "--min-rate 1500 --max-retries 2"
            port_scope = "-p-"
        else:
            rate_args = "--min-rate 1000 --max-retries 2"
            port_scope = "-p-"

    do_udp = root_ok and ctx.mode >= 2
    do_os = root_ok and ctx.mode >= 2

    def merge(nm_obj: nmap.PortScanner) -> None:
        nonlocal os_matches
        for h in nm_obj.all_hosts():
            master.setdefault(h, {})
            if not os_matches and nm_obj[h].get("osmatch"):
                os_matches = nm_obj[h]["osmatch"]
            for proto in nm_obj[h].all_protocols():
                master[h].setdefault(proto, {})
                for port, pd in nm_obj[h][proto].items():
                    if port not in master[h][proto]:
                        master[h][proto][port] = pd.copy()
                    else:
                        ex = master[h][proto][port]
                        for fld in ("product", "version", "extrainfo", "cpe", "name"):
                            if pd.get(fld) and (not ex.get(fld) or ex.get(fld) == "unknown"):
                                ex[fld] = pd[fld]

    ctx.coverage["external_checks_total"] += 1

    with Progress(
        SpinnerColumn("dots", style="cyan"),
        TextColumn("[bold cyan]{task.description}"),
        BarColumn(bar_width=24, style="cyan", complete_style="green"),
        TimeElapsedColumn(),
        console=console,
    ) as prog:
        t1 = prog.add_task(f"  1-faza: TCP portlarni aniqlash ({scan_type})...", total=None)
        open_ports: list[int] = []
        p1_args = f"{scan_type} -T4 {port_scope} --open {pn_flag} {v6_flag} {rate_args}".strip()
        try:
            nm1 = nmap.PortScanner()
            nm1.scan(host_ip, arguments=p1_args)
            merge(nm1)
            for h in nm1.all_hosts():
                for p, pd in nm1[h].get("tcp", {}).items():
                    if pd.get("state") == "open":
                        open_ports.append(p)
            open_ports = sorted(set(open_ports))
            prog.update(t1, completed=100, total=100, description=f"  [green]✓ 1-faza: {len(open_ports)} ta ochiq TCP port[/green]")
        except Exception as e:
            errors.append(f"1-faza xatosi: {e}")
            prog.update(t1, completed=100, total=100, description="  [red]✗ 1-faza xato bilan tugadi[/red]")

        if open_ports:
            port_str = ",".join(map(str, open_ports))
            os_flag = "-O --osscan-guess" if do_os else ""
            # Faqat xavfsiz info skriptlar (hech qanday dos/intrusive/brute yo'q)
            nse_flag = "--script=banner,ssl-cert" if ctx.mode >= 2 else ""
            p2_args = f"{scan_type} -sV -T4 {os_flag} {nse_flag} {pn_flag} {v6_flag} -p {port_str}".strip()
            t2 = prog.add_task(f"  2-faza: {len(open_ports)} portda versiya aniqlash...", total=None)
            try:
                nm2 = nmap.PortScanner()
                nm2.scan(host_ip, arguments=p2_args)
                merge(nm2)
                prog.update(t2, completed=100, total=100, description="  [green]✓ 2-faza: versiyalar aniqlandi[/green]")
            except Exception as e:
                errors.append(f"2-faza xatosi: {e}")
                prog.update(t2, completed=100, total=100, description="  [red]✗ 2-faza xato[/red]")

        if do_udp:
            t3 = prog.add_task("  UDP top-100 tekshiruvi...", total=None)
            try:
                nm_u = nmap.PortScanner()
                nm_u.scan(host_ip, arguments=f"-sU -T4 --top-ports 100 {pn_flag} {v6_flag}".strip())
                merge(nm_u)
                prog.update(t3, completed=100, total=100, description="  [green]✓ UDP tekshiruvi yakunlandi[/green]")
            except Exception as e:
                errors.append(f"UDP xatosi: {e}")
                prog.update(t3, completed=100, total=100, description="  [red]✗ UDP xato[/red]")
        elif not root_ok and ctx.mode >= 2:
            ctx.coverage["external_notes"].append("Root huquqi yo'q — UDP va OS fingerprint o'tkazib yuborildi")

    if not errors:
        ctx.coverage["external_checks_ok"] += 1
    else:
        ctx.coverage["external_notes"].extend(errors)

    return master, os_matches, errors


def banner_grab(host_ip: str, port: int, timeout: float = 2.5) -> str:
    try:
        with socket.create_connection((host_ip, port), timeout=timeout) as s:
            s.settimeout(timeout)
            if port in (80, 8080, 3000, 8000):
                s.sendall(b"HEAD / HTTP/1.0\r\n\r\n")
            data = s.recv(200).decode("utf-8", errors="replace").strip()
            return data.splitlines()[0][:80] if data else ""
    except Exception:
        return ""


# ═══════════════════════════════════════════════════════════════════════════════
#  9. XAVFSIZ RATE-LIMIT TEKSHIRUVI (Oxirgi tashqi bosqichda!)
# ═══════════════════════════════════════════════════════════════════════════════

def check_rate_limit(ctx: AuditContext, host_ip: str) -> bool:
    """
    Skan oxirida yengil tekshiruv: Retry-After / X-RateLimit sarlavhalari va 429 kuzatuvi.
    """
    target_host = ctx.domain if ctx.domain else format_url_host(host_ip)
    port_part = f":{ctx.custom_port}" if ctx.custom_port else ""
    for scheme in ("https", "http"):
        url = f"{scheme}://{target_host}{port_part}/"
        statuses: list[int] = []
        rl_headers_found = False
        for _ in range(6):
            st, hdrs, _, _ = _http_get(url, timeout=4)
            if st is not None:
                statuses.append(st)
                if hdrs:
                    for hk in hdrs.keys():
                        if "ratelimit" in hk.lower() or "retry-after" in hk.lower():
                            rl_headers_found = True
            time.sleep(0.15)
        if not statuses:
            continue
        if 429 in statuses or rl_headers_found:
            ctx.add_finding(
                Finding(
                    severity="INFO",
                    category="Rate-Limit",
                    source="grey-box",
                    host=host_ip,
                    title="HTTP Rate Limiting faol",
                    evidence=f"Statuslar: {statuses}, X-RateLimit header: {rl_headers_found}",
                    remediation="Normal himoya holati",
                    score=0,
                )
            )
            return True
        return False
    return False


# ═══════════════════════════════════════════════════════════════════════════════
#  10. WHITE-BOX ICHKI AUDIT MODULI (--local va --ssh)
# ═══════════════════════════════════════════════════════════════════════════════

class WhiteBoxExecutor:
    def run(self, cmd: str, timeout: int = 12) -> tuple[int, str, str]:
        raise NotImplementedError


class LocalExecutor(WhiteBoxExecutor):
    def run(self, cmd: str, timeout: int = 12) -> tuple[int, str, str]:
        try:
            r = subprocess.run(
                ["bash", "-c", cmd],
                capture_output=True,
                text=True,
                timeout=timeout,
            )
            return r.returncode, r.stdout, r.stderr
        except Exception as e:
            return 1, "", str(e)


class SSHExecutor(WhiteBoxExecutor):
    def __init__(self, target: str, port: int = 22, key_path: Optional[str] = None) -> None:
        self.target = target
        self.port = port
        self.key_path = key_path

    def run(self, cmd: str, timeout: int = 15) -> tuple[int, str, str]:
        ssh_cmd = [
            "ssh",
            "-o", "BatchMode=yes",
            "-o", "StrictHostKeyChecking=accept-new",
            "-o", "ConnectTimeout=7",
            "-p", str(self.port),
        ]
        if self.key_path:
            ssh_cmd.extend(["-i", self.key_path])
        ssh_cmd.extend([self.target, f"bash -c {shlex.quote(cmd)}"])
        try:
            r = subprocess.run(ssh_cmd, capture_output=True, text=True, timeout=timeout)
            return r.returncode, r.stdout, r.stderr
        except Exception as e:
            return 1, "", str(e)


def run_whitebox_audit(ctx: AuditContext, executor: WhiteBoxExecutor, label: str) -> dict[str, Any]:
    """
    Faqat o'qish (read-only) ichki Linux audit moduli.
    Root/sudo yo'qligini, konteyner muhitini va barcha edge-caselarni hisobga oladi.
    """
    console.print(Rule(f"[bold cyan]White-box Ichki Audit ({label})[/bold cyan]"))
    wb: dict[str, Any] = {
        "connected": False,
        "os_release": "Noma'lum",
        "is_container": False,
        "uid": -1,
        "has_sudo": False,
        "listening_ports": [],  # list of dicts {proto, addr, port, proc}
        "public_ips": [],
        "firewall_active": None,
        "sshd_issues": [],
        "security_updates": None,
        "fail2ban_active": None,
        "docker_issues": [],
    }

    # 1. Ulanish va UID/Sudo tekshiruvi
    rc, out, err = executor.run("id -u && cat /etc/os-release 2>/dev/null | head -n 5")
    if rc != 0 or not out.strip():
        console.print(f"  [bold red]✗ Ichki ulanish amalga oshmadi: {err.strip()}[/bold red]")
        ctx.coverage["internal_skipped"].append(f"Ulanish xatosi: {err.strip()}")
        return wb

    wb["connected"] = True
    lines = out.strip().splitlines()
    try:
        wb["uid"] = int(lines[0].strip())
    except ValueError:
        wb["uid"] = 1000

    for ln in lines[1:]:
        if ln.startswith("PRETTY_NAME="):
            wb["os_release"] = ln.split("=", 1)[1].strip().strip('"')

    is_privileged = wb["uid"] == 0
    if not is_privileged:
        rc_s, _, _ = executor.run("sudo -n true 2>/dev/null")
        wb["has_sudo"] = (rc_s == 0)
        is_privileged = wb["has_sudo"]
    else:
        wb["has_sudo"] = True

    sudo_pfx = "" if wb["uid"] == 0 else ("sudo -n " if wb["has_sudo"] else "")

    # Konteyner aniqlash
    rc_c, out_c, _ = executor.run(
        "test -f /.dockerenv && echo docker || (grep -qaE 'docker|lxc|kubepods' /proc/1/cgroup 2>/dev/null && echo container || echo host)"
    )
    wb["is_container"] = out_c.strip() in ("docker", "container")

    # Ichki IP manzillar
    _, out_ip, _ = executor.run("ip -o addr show 2>/dev/null | awk '{print $4}' | cut -d/ -f1")
    wb["public_ips"] = [x.strip() for x in out_ip.splitlines() if x.strip()]

    # Tekshiruv #1: Listening portlar (ss -tulpn)
    ctx.coverage["internal_checks_total"] += 1
    cmd_ss = f"{sudo_pfx}ss -tulpn 2>/dev/null || netstat -tulpn 2>/dev/null"
    rc_ss, out_ss, _ = executor.run(cmd_ss)
    if rc_ss == 0 and out_ss.strip():
        for ln in out_ss.splitlines()[1:]:
            parts = ln.split()
            if len(parts) < 5:
                continue
            proto = parts[0].lower()
            if not (proto.startswith("tcp") or proto.startswith("udp")):
                continue
            local = parts[4]
            if ":" not in local:
                continue
            addr, port_s = local.rsplit(":", 1)
            addr = addr.strip("[]")
            if not port_s.isdigit():
                continue
            proc = parts[-1] if "users:" in parts[-1] else ""
            wb["listening_ports"].append({
                "proto": "tcp" if proto.startswith("tcp") else "udp",
                "addr": addr,
                "port": int(port_s),
                "proc": proc[:60],
            })
        ctx.coverage["internal_checks_ok"] += 1
    else:
        ctx.coverage["internal_skipped"].append("ss/netstat o'qilmadi")

    # Tekshiruv #2: Host Firewall (UFW / firewalld / nftables / iptables)
    ctx.coverage["internal_checks_total"] += 1
    if is_privileged:
        rc_fw, out_fw, _ = executor.run(
            f"{sudo_pfx}ufw status 2>/dev/null || "
            f"{sudo_pfx}firewall-cmd --state 2>/dev/null || "
            f"{sudo_pfx}nft list ruleset 2>/dev/null | head -n 20 || "
            f"{sudo_pfx}iptables -S 2>/dev/null"
        )
        fw_txt = out_fw.lower()
        if "status: active" in fw_txt or "running" in fw_txt or "table " in fw_txt or "-a input -j drop" in fw_txt or "-p input drop" in fw_txt:
            wb["firewall_active"] = True
        elif "status: inactive" in fw_txt or rc_fw == 0:
            wb["firewall_active"] = False
            ctx.add_finding(
                Finding(
                    severity="HIGH",
                    category="White-box Firewall",
                    source="white-box",
                    host=label,
                    title="Ichki host firewall faol emas",
                    evidence=out_fw.strip()[:120] or "Qoidalar topilmadi",
                    remediation="UFW/nftables ni yoqing va faqat zarur portlarga ruxsat bering",
                    score=7,
                )
            )
        ctx.coverage["internal_checks_ok"] += 1
    else:
        ctx.coverage["internal_skipped"].append("Firewall tekshiruvi (sudo/root talab qiladi)")

    # Tekshiruv #3: SSHD konfiguratsiyasi
    ctx.coverage["internal_checks_total"] += 1
    rc_sh, out_sh, _ = executor.run(
        f"{sudo_pfx}sshd -T 2>/dev/null || grep -iE '^(permitrootlogin|passwordauthentication|permitemptypasswords|maxauthtries|x11forwarding)' /etc/ssh/sshd_config /etc/ssh/sshd_config.d/*.conf 2>/dev/null"
    )
    if rc_sh == 0 and out_sh.strip():
        sh_low = out_sh.lower()
        if re.search(r"permitrootlogin\s+yes\b", sh_low):
            wb["sshd_issues"].append("PermitRootLogin yes")
            ctx.add_finding(
                Finding(
                    severity="HIGH",
                    category="White-box SSH",
                    source="white-box",
                    host=label,
                    title="SSH da root bilan to'g'ridan-to'g'ri kirish yoqilgan (PermitRootLogin yes)",
                    evidence="sshd_config: permitrootlogin yes",
                    remediation="/etc/ssh/sshd_config da 'PermitRootLogin no' (yoki prohibit-password) qiling",
                    score=7,
                )
            )
        if re.search(r"passwordauthentication\s+yes\b", sh_low):
            wb["sshd_issues"].append("PasswordAuthentication yes")
            ctx.add_finding(
                Finding(
                    severity="MEDIUM",
                    category="White-box SSH",
                    source="white-box",
                    host=label,
                    title="SSH da parol bilan kirish yoqilgan (PasswordAuthentication yes)",
                    evidence="sshd_config: passwordauthentication yes",
                    remediation="SSH kalit (Key auth) sozlab 'PasswordAuthentication no' qiling",
                    score=5,
                )
            )
        if re.search(r"permitemptypasswords\s+yes\b", sh_low):
            wb["sshd_issues"].append("PermitEmptyPasswords yes")
            ctx.add_finding(
                Finding(
                    severity="CRITICAL",
                    category="White-box SSH",
                    source="white-box",
                    host=label,
                    title="SSH da bo'sh parolga ruxsat berilgan!",
                    evidence="sshd_config: permitemptypasswords yes",
                    remediation="Darhol 'PermitEmptyPasswords no' qo'ying",
                    score=10,
                )
            )
        ctx.coverage["internal_checks_ok"] += 1
    else:
        ctx.coverage["internal_skipped"].append("sshd_config o'qib bo'lmadi")

    # Tekshiruv #4: UID=0 foydalanuvchilar, sudoers NOPASSWD va fayl ruxsatlari
    ctx.coverage["internal_checks_total"] += 1
    rc_u, out_u, _ = executor.run("awk -F: '($3 == 0) {print $1}' /etc/passwd")
    if rc_u == 0:
        uid0 = [u.strip() for u in out_u.splitlines() if u.strip() and u.strip() != "root"]
        if uid0:
            ctx.add_finding(
                Finding(
                    severity="CRITICAL",
                    category="White-box Users",
                    source="white-box",
                    host=label,
                    title=f"Root dan tashqari UID=0 foydalanuvchilar topildi: {', '.join(uid0)}",
                    evidence="/etc/passwd UID=0",
                    remediation="Ruxsatsiz UID=0 hisoblarini darhol tekshiring va o'chiring",
                    score=10,
                )
            )
    if is_privileged:
        _, out_np, _ = executor.run(f"{sudo_pfx}grep -rnE 'NOPASSWD:\\s*ALL' /etc/sudoers /etc/sudoers.d/ 2>/dev/null")
        if out_np.strip():
            ctx.add_finding(
                Finding(
                    severity="MEDIUM",
                    category="White-box Sudo",
                    source="white-box",
                    host=label,
                    title="Parolsiz to'liq sudo (NOPASSWD: ALL) qoidasi mavjud",
                    evidence=out_np.strip().splitlines()[0][:100],
                    remediation="Sudo huquqini faqat aniq buyruqlar va parol bilan cheklang",
                    score=5,
                )
            )
    # .env fayllar hamma uchun o'qilishi (world-readable)
    _, out_env, _ = executor.run(
        "find /var/www /srv /opt -maxdepth 4 -name '.env*' -perm -o+r 2>/dev/null | head -n 10"
    )
    if out_env.strip():
        ctx.add_finding(
            Finding(
                severity="HIGH",
                category="White-box Permissions",
                source="white-box",
                host=label,
                title="World-readable (o+r) .env maxfiy fayllar topildi",
                evidence=", ".join(out_env.strip().splitlines()[:4]),
                remediation=".env fayllariga 'chmod 600' bering",
                score=7,
            )
        )
    ctx.coverage["internal_checks_ok"] += 1

    # Tekshiruv #5: Yangilanmagan xavfsizlik paketlari
    ctx.coverage["internal_checks_total"] += 1
    rc_pkg, out_pkg, _ = executor.run(
        "if command -v apt-get >/dev/null; then apt-get -s upgrade 2>/dev/null | grep -iE '^Inst .*security' | wc -l; "
        "elif command -v dnf >/dev/null; then dnf check-update --security -q 2>/dev/null | grep -v '^$' | wc -l; "
        "else echo NA; fi"
    )
    pkg_s = out_pkg.strip()
    if rc_pkg == 0 and pkg_s.isdigit():
        cnt = int(pkg_s)
        wb["security_updates"] = cnt
        if cnt > 0:
            ctx.add_finding(
                Finding(
                    severity="HIGH" if cnt >= 10 else "MEDIUM",
                    category="White-box Updates",
                    source="white-box",
                    host=label,
                    title=f"{cnt} ta xavfsizlik yangilanishi (security update) o'rnatilmagan",
                    evidence=f"Kutilayotgan security paketlar: {cnt}",
                    remediation="Tizim paketlarini yangilang (apt update && apt upgrade / dnf upgrade --security)",
                    score=7 if cnt >= 10 else 4,
                )
            )
        ctx.coverage["internal_checks_ok"] += 1
    else:
        ctx.coverage["internal_skipped"].append("Paket yangilanishlari tekshirilmadi")

    # Tekshiruv #6: Fail2Ban va Docker xavfsizligi
    ctx.coverage["internal_checks_total"] += 1
    _, out_f2b, _ = executor.run("systemctl is-active fail2ban 2>/dev/null || echo inactive")
    wb["fail2ban_active"] = (out_f2b.strip() == "active")
    if not wb["fail2ban_active"] and not wb["is_container"]:
        ctx.add_finding(
            Finding(
                severity="LOW",
                category="White-box Protection",
                source="white-box",
                host=label,
                title="Fail2Ban brute-force himoyasi faol emas",
                evidence=f"systemctl is-active fail2ban -> {out_f2b.strip()}",
                remediation="SSH va web auth himoyasi uchun fail2ban yoki crowdsec o'rnating",
                score=2,
            )
        )

    _, out_dk, _ = executor.run(
        "if command -v docker >/dev/null; then "
        "stat -c '%a' /var/run/docker.sock 2>/dev/null; "
        "docker ps --format '{{.Names}}|{{.Ports}}' 2>/dev/null; fi"
    )
    if out_dk.strip():
        dk_lines = out_dk.strip().splitlines()
        if dk_lines and dk_lines[0].strip() in ("666", "777"):
            wb["docker_issues"].append("docker.sock 666/777")
            ctx.add_finding(
                Finding(
                    severity="CRITICAL",
                    category="White-box Docker",
                    source="white-box",
                    host=label,
                    title="/var/run/docker.sock barcha foydalanuvchilar uchun ochiq (666/777)",
                    evidence=f"docker.sock ruxsati: {dk_lines[0].strip()}",
                    remediation="docker.sock ruxsatini root:docker (660) qiling",
                    score=10,
                )
            )
        for ln in dk_lines[1:]:
            if "0.0.0.0:" in ln and any(p in ln for p in (":3306->", ":5432->", ":6379->", ":27017->", ":9200->")):
                wb["docker_issues"].append(ln[:60])
                ctx.add_finding(
                    Finding(
                        severity="HIGH",
                        category="White-box Docker",
                        source="white-box",
                        host=label,
                        title="Docker konteyner DB portini 0.0.0.0 ga bog'lagan (iptables ni chetlab o'tishi mumkin!)",
                        evidence=ln[:80],
                        remediation="Docker port mappingni -p 127.0.0.1:PORT:PORT qilib cheklang",
                        score=8,
                    )
                )
    ctx.coverage["internal_checks_ok"] += 1

    # Qisqa jadval
    t = Table(box=box.SIMPLE, show_header=False, expand=False)
    t.add_column("", style="cyan", width=24)
    t.add_column("", style="white")
    t.add_row("OS", wb["os_release"])
    t.add_row("Muhit", "Konteyner" if wb["is_container"] else "Host / VM")
    t.add_row("Kirish huquqi", "Root/Sudo ✓" if is_privileged else "Oddiy user (cheklangan)")
    t.add_row("Lokal listening portlar", str(len(wb["listening_ports"])))
    t.add_row("Host Firewall", "✓ Faol" if wb["firewall_active"] else ("✗ Faol emas" if wb["firewall_active"] is False else "Tekshirilmadi"))
    t.add_row("Security updates", str(wb["security_updates"]) if wb["security_updates"] is not None else "—")
    console.print(t)

    return wb


# ═══════════════════════════════════════════════════════════════════════════════
#  11. KORRELYATSIYA ENGINE (TASHQI <-> ICHKI BOG'LASH)
# ═══════════════════════════════════════════════════════════════════════════════

def correlate_external_internal(
    ctx: AuditContext,
    master: dict[str, Any],
    wb: dict[str, Any],
    cdn_found: list[str],
    host_ip: str,
) -> list[dict[str, str]]:
    """
    Tashqi port skani va ichki `ss -tulpn` natijalarini taqqoslaydi.
    """
    if not wb.get("connected"):
        return []

    console.print(Rule("[bold cyan]Gibrid Korrelyatsiya (Tashqi ↔ Ichki)[/bold cyan]"))
    corr_rows: list[dict[str, str]] = []
    ext_tcp = master.get(host_ip, {}).get("tcp", {})

    for lp in wb.get("listening_ports", []):
        if lp["proto"] != "tcp":
            continue
        p = lp["port"]
        addr = lp["addr"]
        is_wildcard = addr in ("0.0.0.0", "*", "::")
        ext_state = ext_tcp.get(p, {}).get("state", "closed/filtered")

        if is_wildcard and ext_state != "open":
            status_note = "Firewall yopgan, lekin 0.0.0.0/:: ga bind qilingan"
            if p in RISK_PORTS and RISK_PORTS[p][1] in ("CRITICAL", "HIGH"):
                ctx.add_finding(
                    Finding(
                        severity="MEDIUM",
                        category="Correlation",
                        source="correlation",
                        host=f"{host_ip}:{p}",
                        title=f"Defense-in-Depth: {RISK_PORTS[p][0]} ({p}) 0.0.0.0 ga bog'langan",
                        evidence=f"Ichkarida {addr}:{p} ({lp['proc']}), tashqarida {ext_state}",
                        remediation="Xizmatni faqat 127.0.0.1 ga bog'lang — firewall xatosida ochilib qolmasin",
                        score=4,
                    )
                )
        elif is_wildcard and ext_state == "open":
            status_note = "Tashqaridan OCHIQ va ichkarida 0.0.0.0/::"
        else:
            status_note = "Faqat localhost (xavfsiz bind)"

        if addr == "::" and not ctx.is_ipv6:
            status_note += " (IPv6 wildcard!)"

        corr_rows.append({
            "port": f"{p}/tcp",
            "internal_bind": f"{addr}:{p} {lp['proc']}",
            "external_state": ext_state.upper(),
            "analysis": status_note,
        })

    # CDN Origin Exposure korrelyatsiyasi
    if cdn_found and wb.get("firewall_active") is False:
        ctx.add_finding(
            Finding(
                severity="HIGH",
                category="Correlation",
                source="correlation",
                host=host_ip,
                title="CDN mavjud, lekin origin serverda host firewall faol emas (Origin Bypass xavfi)",
                evidence=f"CDN: {', '.join(cdn_found)} | Ichki firewall: faol emas",
                remediation="Origin server firewallida 80/443 portlarni faqat CDN IP rangelari uchun oching",
                score=7,
            )
        )

    if corr_rows:
        t = Table(box=box.ROUNDED, header_style="bold cyan", expand=True)
        t.add_column("Port", width=9)
        t.add_column("Ichki Bind / Jarayon", width=34)
        t.add_column("Tashqi Holat", width=16)
        t.add_column("Korrelyatsiya Tahlili", width=40)
        for r in corr_rows[:25]:
            t.add_row(r["port"], r["internal_bind"][:34], r["external_state"], r["analysis"])
        console.print(t)

    return corr_rows


# ═══════════════════════════════════════════════════════════════════════════════
#  12. NATIJALARNI QAYTA ISHLASH, SOLISHTIRISH VA HISOBOT
# ═══════════════════════════════════════════════════════════════════════════════

def evaluate_ports_and_show(
    ctx: AuditContext,
    master: dict[str, Any],
    os_matches: list[dict[str, Any]],
    host_ip: str,
) -> dict[str, Any]:
    console.print(Rule(f"[bold green]Portlar Tahlili — {host_ip}[/bold green]"))
    os_str = "Aniqlanmadi"
    if os_matches:
        os_str = f"{os_matches[0].get('name', '—')} ({os_matches[0].get('accuracy', '?')}%)"

    host_ports: list[dict[str, Any]] = []
    host_score = 0

    for proto, ports_data in master.get(host_ip, {}).items():
        if not ports_data:
            continue
        pt = Table(title=f"{proto.upper()} Portlar ({host_ip})", box=box.ROUNDED, header_style="bold cyan", expand=True)
        pt.add_column("Port", justify="right", width=7, style="bold magenta")
        pt.add_column("Holat", width=12)
        pt.add_column("Xizmat", width=14)
        pt.add_column("Versiya", width=28, style="dim")
        pt.add_column("Xavf", width=10)
        pt.add_column("Tavsiya", width=36, style="dim yellow")

        for port in sorted(ports_data):
            pd = ports_data[port]
            state_str = pd.get("state", "—")
            service = pd.get("name", "—")
            ver = f"{pd.get('product', '')} {pd.get('version', '')}".strip() or "—"
            if ver == "—" and state_str == "open" and proto == "tcp":
                b = banner_grab(host_ip, port)
                if b:
                    ver = f"[banner] {b[:36]}"

            if port in RISK_PORTS:
                _, risk, sc, _, rec = RISK_PORTS[port]
            else:
                risk, sc, rec = "LOW", 1, "Zarurat bo'lmasa yoping"

            if state_str == "open":
                host_score += sc
                if risk in ("CRITICAL", "HIGH", "MEDIUM"):
                    ctx.add_finding(
                        Finding(
                            severity=risk,
                            category="Open Port",
                            source="black-box",
                            host=f"{host_ip}:{port}/{proto}",
                            title=f"Ochiq port: {port}/{proto.upper()} ({service})",
                            evidence=f"Versiya: {ver}",
                            remediation=rec,
                            score=sc,
                        )
                    )

            pt.add_row(
                str(port),
                Text(state_str.upper(), style="bold green" if state_str == "open" else "yellow"),
                service,
                ver[:28],
                Text(risk, style=SEVERITY_STYLE.get(risk, "white")),
                rec[:36],
            )
            host_ports.append({
                "port": port,
                "proto": proto,
                "state": state_str,
                "service": service,
                "version": ver,
                "risk": risk,
                "score": sc,
                "recommendation": rec,
            })
        console.print(pt)

    return {"ip": host_ip, "os": os_str, "ports": host_ports, "host_port_score": host_score}


def calculate_coverage(ctx: AuditContext) -> tuple[int, Optional[int]]:
    ext_t = max(ctx.coverage["external_checks_total"], 1)
    ext_pct = int(round(ctx.coverage["external_checks_ok"] / ext_t * 100))
    int_t = ctx.coverage["internal_checks_total"]
    int_pct = int(round(ctx.coverage["internal_checks_ok"] / int_t * 100)) if int_t > 0 else None
    return ext_pct, int_pct


def compare_with_previous(prev_path: Path, current_hosts: list[dict[str, Any]], current_findings: list[Finding]) -> None:
    console.print(Rule("[bold cyan]Oldingi Audit Bilan Solishtirish (Delta)[/bold cyan]"))
    try:
        old = json.loads(prev_path.read_text(encoding="utf-8"))
    except Exception as e:
        console.print(f"  [red]✗ Oldingi hisobot o'qilmadi: {e}[/red]")
        return

    old_ports = {
        (h["ip"], p["port"], p["proto"])
        for h in old.get("hosts", [])
        for p in h.get("ports", [])
        if p.get("state") == "open"
    }
    new_ports = {
        (h["ip"], p["port"], p["proto"])
        for h in current_hosts
        for p in h.get("ports", [])
        if p.get("state") == "open"
    }
    added_ports = sorted(new_ports - old_ports)
    closed_ports = sorted(old_ports - new_ports)

    old_f = {f.get("title", "") for f in old.get("findings", [])}
    new_f = {f.title for f in current_findings}
    added_f = sorted(new_f - old_f)
    fixed_f = sorted(old_f - new_f)

    t = Table(box=box.SIMPLE, show_header=False)
    t.add_column("", style="cyan", width=26)
    t.add_column("", style="white")
    t.add_row("Yangi ochilgan portlar", ", ".join(f"{h}:{p}/{pr}" for h, p, pr in added_ports) or "Yo'q")
    t.add_row("Yopilgan portlar", ", ".join(f"{h}:{p}/{pr}" for h, p, pr in closed_ports) or "Yo'q")
    t.add_row("Yangi topilmalar", str(len(added_f)))
    t.add_row("Bartaraf etilganlar", str(len(fixed_f)))
    console.print(t)


def save_reports(
    ctx: AuditContext,
    hosts_data: list[dict[str, Any]],
    corr_rows: list[dict[str, str]],
    meta_extra: dict[str, Any],
) -> tuple[str, str, str]:
    safe = re.sub(r"[^\w.-]", "_", ctx.domain or ctx.ip)
    ts = utc_now().strftime("%Y%m%d_%H%M%S")
    total_score = sum(f.score for f in ctx.findings)
    ext_pct, int_pct = calculate_coverage(ctx)

    sorted_findings = sorted(ctx.findings, key=lambda x: (-SEVERITY_RANK.get(x.severity, 0), -x.score))

    payload = {
        "meta": {
            "tool_version": "5.0-hybrid",
            "target": ctx.target_input,
            "ip": ctx.ip,
            "domain": ctx.domain,
            "generated_at": utc_now().isoformat(),
            "total_risk_score": total_score,
            "external_coverage_pct": ext_pct,
            "internal_coverage_pct": int_pct,
            "coverage_details": ctx.coverage,
            **meta_extra,
        },
        "hosts": hosts_data,
        "correlation": corr_rows,
        "findings": [f.to_dict() for f in sorted_findings],
    }

    jp = REPORTS_DIR / f"audit_v5_{safe}_{ts}.json"
    jp.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")

    tp = REPORTS_DIR / f"audit_v5_{safe}_{ts}.txt"
    with tp.open("w", encoding="utf-8") as f:
        f.write(f"SERVER HYBRID SECURITY AUDIT v5.0\n{'=' * 65}\n")
        f.write(f"Nishon:           {ctx.target_input} ({ctx.ip})\n")
        f.write(f"Sana:             {utc_now().strftime('%Y-%m-%d %H:%M:%S')} UTC\n")
        f.write(f"Xavf skori:       {total_score}\n")
        f.write(f"Tashqi qamrov:    {ext_pct}%\n")
        f.write(f"Ichki qamrov:     {f'{int_pct}%' if int_pct is not None else 'Ishlatilmadi'}\n\n")
        f.write("TOPILMALAR:\n" + "-" * 45 + "\n")
        for fi in sorted_findings:
            f.write(f"[{fi.severity}] ({fi.source}) {fi.host} — {fi.title}\n")
            if fi.evidence:
                f.write(f"   Dalil:   {fi.evidence}\n")
            if fi.remediation:
                f.write(f"   Yechim:  {fi.remediation}\n")

    hp = REPORTS_DIR / f"audit_v5_{safe}_{ts}.html"
    _save_html(hp, payload)
    return str(jp), str(tp), str(hp)


def _save_html(path: Path, payload: dict[str, Any]) -> None:
    e = html.escape
    meta = payload["meta"]
    score = meta["total_risk_score"]
    score_col = "#d32f2f" if score >= 50 else "#f57c00" if score >= 20 else "#fbc02d" if score >= 8 else "#388e3c"

    findings_html = ""
    for fi in payload["findings"]:
        sev = fi["severity"]
        col = {"CRITICAL": "#ef4444", "HIGH": "#f97316", "MEDIUM": "#06b6d4", "LOW": "#22c55e", "INFO": "#94a3b8"}.get(sev, "#cbd5e1")
        findings_html += (
            f"<tr data-sev='{e(sev)}'>"
            f"<td style='color:{col};font-weight:bold'>{e(sev)}</td>"
            f"<td>{e(fi['source'])}</td>"
            f"<td>{e(fi['category'])}</td>"
            f"<td>{e(fi['host'])}</td>"
            f"<td><b>{e(fi['title'])}</b><br><small style='color:#94a3b8'>{e(fi['evidence'])}</small></td>"
            f"<td>{e(fi['remediation'])}</td>"
            f"</tr>\n"
        )

    ports_html = ""
    for h in payload["hosts"]:
        for p in h["ports"]:
            ports_html += (
                f"<tr><td>{e(h['ip'])}</td><td><b>{p['port']}</b></td><td>{e(p['proto'].upper())}</td>"
                f"<td>{e(p['state'].upper())}</td><td>{e(p['service'])}</td>"
                f"<td>{e(p['version'])}</td><td>{e(p['risk'])}</td><td>{e(p['recommendation'])}</td></tr>\n"
            )

    corr_html = ""
    for c in payload.get("correlation", []):
        corr_html += (
            f"<tr><td>{e(c['port'])}</td><td>{e(c['internal_bind'])}</td>"
            f"<td>{e(c['external_state'])}</td><td>{e(c['analysis'])}</td></tr>\n"
        )

    int_cov = f"{meta['internal_coverage_pct']}%" if meta["internal_coverage_pct"] is not None else "Yo'q (faqat tashqi)"
    html_doc = f"""<!DOCTYPE html>
<html lang="uz"><head><meta charset="UTF-8">
<title>Hybrid Audit v5 — {e(meta['target'])}</title>
<style>
body{{font-family:system-ui,-apple-system,sans-serif;background:#0d1117;color:#e6edf3;margin:0;padding:24px}}
h1,h2{{color:#58a6ff}} .grid{{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px;margin:16px 0}}
.card{{background:#161b22;border:1px solid #30363d;border-radius:8px;padding:14px}}
.val{{font-size:1.6em;font-weight:bold;margin-top:4px}}
table{{width:100%;border-collapse:collapse;margin-top:10px;font-size:.9em}}
th{{background:#161b22;color:#79c0ff;padding:8px;text-align:left;border:1px solid #30363d}}
td{{padding:7px 8px;border:1px solid #21262d;vertical-align:top}}
tr:nth-child(even){{background:#12171e}}
input,select{{background:#161b22;color:#e6edf3;border:1px solid #30363d;padding:6px 10px;border-radius:6px;margin-right:8px}}
</style></head><body>
<h1>Server Hybrid Security Audit v5.0</h1>
<p><b>Nishon:</b> {e(meta['target'])} ({e(meta['ip'])}) &nbsp;|&nbsp; <b>Sana:</b> {e(meta['generated_at'])}</p>
<div class="grid">
  <div class="card"><div>Xavf Skori</div><div class="val" style="color:{score_col}">{score}</div></div>
  <div class="card"><div>Topilmalar</div><div class="val">{len(payload['findings'])}</div></div>
  <div class="card"><div>Tashqi Qamrov</div><div class="val">{meta['external_coverage_pct']}%</div></div>
  <div class="card"><div>Ichki Qamrov</div><div class="val">{e(int_cov)}</div></div>
</div>
<h2>Topilmalar</h2>
<div>
  <input id="q" placeholder="Qidirish..." oninput="flt()">
  <select id="sev" onchange="flt()">
    <option value="">Barcha darajalar</option>
    <option>CRITICAL</option><option>HIGH</option><option>MEDIUM</option><option>LOW</option><option>INFO</option>
  </select>
</div>
<table id="ft"><thead><tr><th>Daraja</th><th>Manba</th><th>Kategoriya</th><th>Host</th><th>Topilma & Dalil</th><th>Tavsiya</th></tr></thead>
<tbody>{findings_html or "<tr><td colspan='6'>Topilma yo'q</td></tr>"}</tbody></table>
<h2>Tashqi ↔ Ichki Korrelyatsiya</h2>
<table><thead><tr><th>Port</th><th>Ichki Bind</th><th>Tashqi Holat</th><th>Tahlil</th></tr></thead>
<tbody>{corr_html or "<tr><td colspan='4'>White-box rejim ulanmagan</td></tr>"}</tbody></table>
<h2>Portlar</h2>
<table><thead><tr><th>Host</th><th>Port</th><th>Proto</th><th>Holat</th><th>Xizmat</th><th>Versiya</th><th>Xavf</th><th>Tavsiya</th></tr></thead>
<tbody>{ports_html}</tbody></table>
<script>
function flt(){{
  const q=document.getElementById('q').value.toLowerCase(), s=document.getElementById('sev').value;
  document.querySelectorAll('#ft tbody tr').forEach(r=>{{
    const ok=(!s||r.dataset.sev===s)&&(!q||r.innerText.toLowerCase().includes(q));
    r.style.display=ok?'':'none';
  }});
}}
</script></body></html>"""
    path.write_text(html_doc, encoding="utf-8")


# ═══════════════════════════════════════════════════════════════════════════════
#  MAIN VA CLI
# ═══════════════════════════════════════════════════════════════════════════════

def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(description="Hybrid Server Security Audit v5.0")
    p.add_argument("-t", "--target", help="IP, domen, URL, IPv6 yoki CIDR")
    p.add_argument("-m", "--mode", type=int, choices=[1, 2, 3], default=None, help="1: Tez, 2: Normal, 3: To'liq")
    p.add_argument("--local", action="store_true", help="White-box ichki auditni lokal serverda ishga tushirish")
    p.add_argument("--ssh", help="White-box SSH nishon (masalan user@1.2.3.4)")
    p.add_argument("--ssh-port", type=int, default=22, help="SSH port (default 22)")
    p.add_argument("--ssh-key", help="SSH private key fayli yo'li")
    p.add_argument("--compare", help="Oldingi JSON hisobot bilan solishtirish")
    p.add_argument("--no-interactive", action="store_true", help="Savollarsiz avtomatik rejim (CI/cron)")
    return p.parse_args()


def main() -> None:
    args = parse_args()
    interactive = not args.no_interactive

    console.print(Text(BANNER, style="bold cyan"))
    console.print(Panel(
        "[bold white]Hybrid Server Security Audit v5.0[/bold white]\n"
        "[dim]Black-box + Grey-box + White-box (--local / --ssh) + Correlation[/dim]\n"
        "[bold red]⚠ Faqat o'z server va tizimingizni tekshiring![/bold red]",
        style="cyan",
        expand=False,
    ))

    if not is_root():
        console.print("[yellow]⚠ Root huquqi yo'q: Nmap -sT rejimida ishlaydi (UDP va OS detection o'chiriladi).[/yellow]")

    check_nmap()

    # Nishon tanlash
    if args.target:
        target_input = args.target.strip()
        ip, domain, custom_port, is_cidr, is_v6 = resolve_target(target_input)
        if not ip:
            console.print("[red]✗ Noto'g'ri yoki topilmagan nishon[/red]")
            sys.exit(1)
    else:
        while True:
            target_input = Prompt.ask(
                "\n[bold yellow]Nishon[/bold yellow] [dim](IP, domen, URL, IPv6 yoki CIDR)[/dim]"
            ).strip()
            ip, domain, custom_port, is_cidr, is_v6 = resolve_target(target_input)
            if ip:
                break
            console.print("[red]✗ Noto'g'ri manzil yoki host topilmadi[/red]")

    mode = args.mode or (2 if not interactive else int(Prompt.ask("Skan rejimi [1:Tez, 2:Normal, 3:To'liq]", choices=["1", "2", "3"], default="2")))

    # White-box rejimini aniqlash
    wb_executor: Optional[WhiteBoxExecutor] = None
    wb_label = ""
    if args.local:
        wb_executor = LocalExecutor()
        wb_label = "localhost"
    elif args.ssh:
        wb_executor = SSHExecutor(args.ssh, port=args.ssh_port, key_path=args.ssh_key)
        wb_label = args.ssh
    elif interactive and Confirm.ask("\nIchki White-box auditni (SSH yoki lokal) ham qo'shasizmi?", default=False):
        wb_choice = Prompt.ask("Tanlang", choices=["local", "ssh"], default="ssh")
        if wb_choice == "local":
            wb_executor = LocalExecutor()
            wb_label = "localhost"
        else:
            ssh_tgt = Prompt.ask("SSH manzil (user@host)", default=f"root@{domain or ip}")
            ssh_p = int(Prompt.ask("SSH port", default="22"))
            ssh_k = Prompt.ask("SSH kalit yo'li (ixtiyoriy, Enter o'tkazish)", default="").strip() or None
            wb_executor = SSHExecutor(ssh_tgt, port=ssh_p, key_path=ssh_k)
            wb_label = ssh_tgt

    ctx = AuditContext(
        target_input=target_input,
        ip=ip,
        domain=domain,
        custom_port=custom_port,
        is_cidr=is_cidr,
        is_ipv6=is_v6,
        mode=mode,
    )

    # 1. Host discovery
    live_hosts, pn_flag = discover_hosts(ctx, interactive=interactive)
    if not live_hosts:
        console.print("[red]✗ Hech qanday faol host topilmadi.[/red]")
        sys.exit(1)

    # 2. DNS auditi (domen bo'lsa)
    dns_res = dns_security_audit(ctx)

    # 3. Har bir host bo'yicha to'liq tashqi tekshiruv
    hosts_data: list[dict[str, Any]] = []
    all_master: dict[str, Any] = {}
    all_cdns: list[str] = []
    all_wafs: list[str] = []
    corr_rows: list[dict[str, str]] = []

    for host_ip in live_hosts:
        console.print(Rule(f"[bold magenta]Host Auditi: {host_ip}[/bold magenta]"))

        cdns, wafs = detect_cdn_and_waf(ctx, host_ip)
        all_cdns.extend(c for c in cdns if c not in all_cdns)
        all_wafs.extend(w for w in wafs if w not in all_wafs)

        # Firewall holatini --open siz aniqlash
        fw_counts = firewall_probe(host_ip, pn_flag, ctx.is_ipv6)
        polite = fw_counts["filtered"] > 75 and fw_counts["open"] <= 3
        if fw_counts["filtered"] == 0 and fw_counts["open"] > 5:
            ctx.add_finding(
                Finding(
                    severity="MEDIUM",
                    category="Firewall",
                    source="black-box",
                    host=host_ip,
                    title="Tashqi firewall aniqlanmadi (filtered portlar 0)",
                    evidence=f"Top-100 probe: open={fw_counts['open']}, closed={fw_counts['closed']}, filtered=0",
                    remediation="Keraksiz portlarni firewall (DROP) bilan yoping",
                    score=4,
                )
            )

        # Parallel passiv/yengil tekshiruvlar (natija yig'ib keyin chop etiladi — terminal aralashmaydi!)
        with concurrent.futures.ThreadPoolExecutor(max_workers=2) as ex:
            fut_whois = ex.submit(whois_lookup, ctx, host_ip)
            whois_rows = fut_whois.result()
        if whois_rows:
            wt = Table(box=box.SIMPLE, show_header=False)
            wt.add_column("", style="cyan", width=22)
            wt.add_column("", style="white")
            for k, v in whois_rows:
                wt.add_row(k, v)
            console.print(wt)

        # 2-fazali Nmap skan
        master, os_matches, _ = run_nmap_scan(ctx, host_ip, pn_flag, polite_rate=polite)
        all_master.update(master)

        # Topilgan barcha ochiq portlardan SSL va SSH portlarni ajratish
        tcp_ports = master.get(host_ip, {}).get("tcp", {})
        open_tcp = [p for p, pd in tcp_ports.items() if pd.get("state") == "open"]

        ssh_ports = [p for p in open_tcp if p == 22 or "ssh" in tcp_ports[p].get("name", "").lower()]
        for sp in ssh_ports:
            ssh_kexinit_audit(ctx, host_ip, sp)

        ssl_ports = [
            p for p in open_tcp
            if p in (443, 8443) or "https" in tcp_ports[p].get("name", "").lower() or "ssl" in tcp_ports[p].get("tunnel", "").lower()
        ]
        if not ssl_ports and ctx.custom_port in (443, 8443):
            ssl_ports = [ctx.custom_port]
        for tp in ssl_ports:
            ssl_check(ctx, host_ip, tp)

        http_ports = [p for p in open_tcp if p in (80, 443, 8080, 8443, 3000) or "http" in tcp_ports[p].get("name", "").lower()]
        http_security_audit(ctx, host_ip, http_ports or None)

        # Skan oxirida rate-limit tekshiruvi
        check_rate_limit(ctx, host_ip)

        host_res = evaluate_ports_and_show(ctx, master, os_matches, host_ip)
        hosts_data.append(host_res)

    # 4. White-box ichki audit va Korrelyatsiya
    if wb_executor:
        wb_res = run_whitebox_audit(ctx, wb_executor, wb_label)
        ctx.internal_data = wb_res
        corr_rows = correlate_external_internal(ctx, all_master, wb_res, all_cdns, live_hosts[0])

    # 5. Delta solishtirish
    if args.compare:
        compare_with_previous(Path(args.compare), hosts_data, ctx.findings)

    # 6. Yakuniy xulosa
    console.print(Rule("[bold red]Yakuniy Xulosa[/bold red]"))
    total_score = sum(f.score for f in ctx.findings)
    ext_pct, int_pct = calculate_coverage(ctx)
    sorted_f = sorted(ctx.findings, key=lambda x: (-SEVERITY_RANK.get(x.severity, 0), -x.score))

    if sorted_f:
        ft = Table(box=box.ROUNDED, header_style="bold cyan", expand=True)
        ft.add_column("Daraja", width=10)
        ft.add_column("Manba", width=12)
        ft.add_column("Host", width=18)
        ft.add_column("Topilma", width=44)
        ft.add_column("Tavsiya", width=38, style="dim")
        for fi in sorted_f:
            ft.add_row(
                Text(fi.severity, style=SEVERITY_STYLE.get(fi.severity, "white")),
                fi.source,
                fi.host[:18],
                fi.title,
                fi.remediation[:38],
            )
        console.print(ft)
    else:
        console.print("[bold green]✓ Hech qanday muammo topilmadi.[/bold green]")

    jp, tp, hp = save_reports(
        ctx,
        hosts_data,
        corr_rows,
        {"cdn": all_cdns, "waf": all_wafs, "dns": dns_res},
    )

    console.print(Panel(
        f"[bold green]✓ Gibrid Audit Yakunlandi![/bold green]\n\n"
        f"  Topilmalar:    [bold]{len(sorted_f)}[/bold]  |  Xavf skori: [bold]{total_score}[/bold]\n"
        f"  Tashqi qamrov: [cyan]{ext_pct}%[/cyan]  |  Ichki qamrov: [cyan]{f'{int_pct}%' if int_pct is not None else 'Yoq'}[/cyan]\n"
        f"  CDN: {', '.join(all_cdns) or 'Yoq'}  |  WAF: {', '.join(all_wafs) or 'Yoq'}\n\n"
        f"  [green]JSON:[/green] {jp}\n"
        f"  [green]TXT:[/green]  {tp}\n"
        f"  [green]HTML:[/green] {hp}",
        style="green",
        expand=False,
    ))

    if interactive:
        input("\nChiqish uchun Enter bosing...")


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        console.print("\n[yellow]Dastur to'xtatildi.[/yellow]")
