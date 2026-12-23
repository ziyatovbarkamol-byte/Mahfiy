import { useState } from "react";
import { AlertTriangle, Loader2, ShieldCheck } from "lucide-react";
import { FRAUD_SAMPLE_MESSAGES } from "../data/initialData";
import type { FraudAnalysisResult } from "../types";
import { riskLevelBarColor, riskLevelColorClass, riskLevelLabel } from "../engine/riskEngine";

function renderHighlightedText(text: string, result: FraudAnalysisResult) {
  const suspiciousTokens = new Set<string>();
  const l = result.linguistic;
  for (const w of [...l.mixedScriptWords, ...l.urls, ...l.phones, ...l.codeHits, ...l.urgencyHits, ...l.threatHits]) {
    if (w.trim()) suspiciousTokens.add(w.toLowerCase());
  }

  const parts = text.split(/(\s+)/);
  return parts.map((part, i) => {
    const clean = part.toLowerCase().replace(/[.,!?;:"'()]+$/g, "");
    const isUrl = /https?:\/\/|www\./i.test(part);
    const isMixed = /[A-Za-z]/.test(part) && /[\u0400-\u04FF]/.test(part);
    const isMatch =
      isUrl ||
      isMixed ||
      Array.from(suspiciousTokens).some((tok) => tok.length >= 3 && clean.includes(tok));

    if (!isMatch || !part.trim()) {
      return <span key={i}>{part}</span>;
    }

    const highlightClass = isMixed || isUrl
      ? "bg-red-900/60 text-red-200 px-1 rounded underline decoration-red-400"
      : "bg-amber-900/50 text-amber-200 px-1 rounded";

    return (
      <mark key={i} className={highlightClass}>
        {part}
      </mark>
    );
  });
}

export function FraudAnalyzerTab() {
  const [message, setMessage] = useState(FRAUD_SAMPLE_MESSAGES[0].text);
  const [result, setResult] = useState<FraudAnalysisResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function analyzeMessage() {
    if (!message.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/fraud/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Xabarni tahlil qilishda xatolik yuz berdi.");
      } else {
        setResult(data);
      }
    } catch {
      setError("Server bilan bog‘lanib bo‘lmadi.");
    } finally {
      setLoading(false);
    }
  }

  const checklist = result
    ? [
        { label: "Shoshilinchlik", hit: result.linguistic.urgencyHits.length > 0 },
        { label: "Qo‘rqitish / bosim", hit: result.linguistic.threatHits.length > 0 },
        { label: "Pul / karta so‘rash", hit: result.linguistic.moneyHits.length > 0 },
        { label: "Parol / SMS kod", hit: result.linguistic.codeHits.length > 0 },
        { label: "Noma’lum havola", hit: result.linguistic.urls.length > 0 },
        { label: "Tashkilot nomi", hit: result.linguistic.orgHits.length > 0 },
        { label: "Telefon raqami", hit: result.linguistic.phones.length > 0 },
        { label: "Lotin + kirill aralash", hit: result.linguistic.mixedScriptWords.length > 0 },
        { label: "Undov / katta harf bosimi", hit: result.linguistic.exclamationCount >= 2 || result.linguistic.upperRatio >= 35 },
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="border-b border-sky-200/12 pb-5">
        <p className="text-xs font-medium text-sky-300">O‘zbekcha xavfsizlik yordamchisi</p>
        <h1 className="text-2xl font-semibold text-sky-50 mt-1">Firibgarlik xabarlari tahlili</h1>
        <p className="text-sm text-slate-400 mt-1">
          Xabardagi shubhali so‘zlar, havolalar va lotin-kirill aralashuvini matn ichida ajratib ko‘rsatadi va 9 ta mezon bo‘yicha tekshiradi.
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-6 space-y-5">
          <div className="frost-panel rounded-2xl p-6 space-y-4">
            <div className="space-y-2">
              <label htmlFor="fraud-input" className="block text-sm font-medium text-slate-100">
                Shubhali xabar matni
              </label>
              <textarea
                id="fraud-input"
                rows={6}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="SMS, Telegram yoki email xabarini shu yerga joylashtiring..."
                className="w-full p-4 rounded-lg bg-slate-900 border border-sky-200/12 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-300/70 leading-relaxed resize-y"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {FRAUD_SAMPLE_MESSAGES.map((sample) => (
                <button
                  key={sample.title}
                  onClick={() => {
                    setMessage(sample.text);
                    setResult(null);
                    setError(null);
                  }}
                  className="text-left px-3 py-2.5 rounded-lg border border-sky-200/12 bg-slate-900/60 hover:bg-sky-200/10 text-xs text-slate-300 transition-colors cursor-pointer"
                >
                  {sample.title}
                </button>
              ))}
            </div>

            {error && (
              <div className="p-3 rounded-lg bg-rose-500/12 border border-rose-400/25 text-xs text-rose-200">{error}</div>
            )}

            <button
              onClick={analyzeMessage}
              disabled={loading || !message.trim()}
              className="w-full py-2.5 px-4 rounded-xl frost-button-primary disabled:opacity-50 text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Tahlil qilinmoqda...
                </>
              ) : (
                "Xabarni tahlil qilish"
              )}
            </button>
          </div>

          {result && (
            <div className="frost-panel rounded-2xl p-6 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold text-slate-200">Matn ichida aniqlangan shubhali bo‘laklar</h2>
                <span className="text-[11px] text-slate-500">Maskalangan: {result.maskedCount}</span>
              </div>
              <p className="p-4 rounded-lg bg-slate-950 border border-sky-200/12 text-sm text-slate-200 leading-relaxed break-words">
                {renderHighlightedText(message, result)}
              </p>
            </div>
          )}
        </div>

        <div className="xl:col-span-6 frost-panel rounded-2xl p-6 space-y-5 min-h-[420px]">
          {!result && !loading && (
            <div className="py-16 text-center space-y-2">
              <ShieldCheck className="w-8 h-8 text-slate-600 mx-auto" />
              <p className="text-sm font-medium text-slate-300">Tahlil natijasi shu yerda chiqadi</p>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                Tayyor namunani tanlang yoki o‘z xabaringizni kiritib tekshiring.
              </p>
            </div>
          )}

          {loading && (
            <div className="py-16 text-center space-y-3">
              <Loader2 className="w-6 h-6 text-sky-300 animate-spin mx-auto" />
              <p className="text-xs text-slate-400">9 ta firibgarlik mezoni bo‘yicha tekshirilmoqda...</p>
            </div>
          )}

          {result && !loading && (
            <>
              <div className="flex items-start justify-between gap-4 border-b border-sky-200/12 pb-4">
                <div>
                  <p className="text-xs text-slate-400">Xavf darajasi</p>
                  <h2 className="text-lg font-semibold text-sky-50 mt-0.5">{result.analysis.verdictTitle}</h2>
                </div>
                <div className={`text-right font-mono tabular-nums shrink-0 ${riskLevelColorClass(result.analysis.riskLevel)}`}>
                  <div className="text-3xl font-semibold">{result.analysis.riskScore}</div>
                  <div className="text-xs">{riskLevelLabel(result.analysis.riskLevel)}</div>
                </div>
              </div>

              <div className="h-2 w-full bg-slate-800 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full ${riskLevelBarColor(result.analysis.riskLevel)}`}
                  style={{ width: `${result.analysis.riskScore}%` }}
                />
              </div>

              {/* 9-Criterion Matrix */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                {checklist.map((item) => (
                  <div
                    key={item.label}
                    className={`px-3 py-2 rounded-lg border ${
                      item.hit
                        ? "border-rose-400/25 bg-rose-500/10 text-red-200"
                        : "border-sky-200/12 bg-slate-900/40 text-slate-400"
                    }`}
                  >
                    <div className="font-medium truncate">{item.label}</div>
                    <div className={`font-mono text-[10px] mt-0.5 ${item.hit ? "text-rose-300" : "text-emerald-300"}`}>
                      {item.hit ? "Aniqlandi" : "Yo‘q"}
                    </div>
                  </div>
                ))}
              </div>

              {result.linguistic.mixedScriptWords.length > 0 && (
                <div className="flex items-start gap-2.5 text-xs text-amber-300">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    Lotin va kirill aralash so‘zlar:{" "}
                    <span className="font-mono text-slate-100">{result.linguistic.mixedScriptWords.join(", ")}</span>
                  </span>
                </div>
              )}

              <div className="space-y-2 text-xs">
                <h3 className="font-semibold text-slate-200">Shubhali belgilar</h3>
                <ul className="divide-y divide-sky-200/10/80">
                  {result.analysis.signals.map((sig, i) => (
                    <li key={i} className="py-2 flex items-start justify-between gap-4">
                      <div>
                        <span className="text-slate-200 font-medium">{sig.category}: </span>
                        <span className="text-slate-400">{sig.finding}</span>
                      </div>
                      <span
                        className={`shrink-0 font-medium ${
                          sig.severity === "yuqori" ? "text-rose-300" : sig.severity === "orta" ? "text-amber-300" : "text-emerald-300"
                        }`}
                      >
                        {sig.severity === "yuqori" ? "Yuqori" : sig.severity === "orta" ? "O‘rta" : "Past"}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="pt-3 border-t border-sky-200/12 space-y-1.5 text-xs leading-relaxed">
                <h3 className="font-semibold text-slate-200">Batafsil izoh</h3>
                <p className="text-slate-300">{result.analysis.explanation}</p>
              </div>

              <div className="pt-3 border-t border-sky-200/12 space-y-1.5 text-xs">
                <h3 className="font-semibold text-sky-300">Tavsiya</h3>
                <ul className="space-y-1 text-slate-200 list-disc list-inside">
                  {result.analysis.advice.map((tip, i) => (
                    <li key={i}>{tip}</li>
                  ))}
                </ul>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
