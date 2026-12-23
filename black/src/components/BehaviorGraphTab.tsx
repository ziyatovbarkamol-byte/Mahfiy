import { useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import type { GraphEdge, GraphNode, SecurityEvent } from "../types";

interface BehaviorGraphTabProps {
  events: SecurityEvent[];
}

const KIND_LABELS: Record<GraphNode["kind"], string> = {
  subject: "Subyekt",
  session: "Sessiya",
  device: "Qurilma",
  endpoint: "Endpoint",
  resource: "Soxta resurs",
  response: "Javob",
};

function nodeStroke(risk: number): string {
  if (risk >= 80) return "#ef4444";
  if (risk >= 58) return "#f59e0b";
  return "#38bdf8";
}

export function BehaviorGraphTab({ events }: BehaviorGraphTabProps) {
  const [minRisk, setMinRisk] = useState(0);
  const [selectedId, setSelectedId] = useState<string>("");
  const [chainExplanation, setChainExplanation] = useState<string | null>(null);
  const [explainLoading, setExplainLoading] = useState(false);

  // Dynamically build the live graph from the latest events!
  const { nodes, edges } = useMemo(() => {
    const filtered = events.filter((e) => e.riskScore >= minRisk).slice(0, 8);
    const uniqueSources = Array.from(new Set(filtered.map((e) => e.virtualSource))).slice(0, 3);
    const uniqueSessions = Array.from(new Set(filtered.map((e) => e.sessionId))).slice(0, 4);
    const uniqueEndpoints = Array.from(new Set(filtered.map((e) => e.endpoint))).slice(0, 4);

    const dynamicNodes: GraphNode[] = [];
    const dynamicEdges: GraphEdge[] = [];

    const ySpread = (idx: number, total: number) => {
      if (total <= 1) return 210;
      const top = 80;
      const bottom = 340;
      return Math.round(top + (idx / (total - 1)) * (bottom - top));
    };

    uniqueSources.forEach((src, idx) => {
      const related = filtered.filter((e) => e.virtualSource === src);
      const maxRisk = Math.max(...related.map((e) => e.riskScore), 20);
      dynamicNodes.push({
        id: `src:${src}`,
        label: "Subyekt",
        sublabel: src,
        kind: "subject",
        x: 95,
        y: ySpread(idx, uniqueSources.length),
        risk: maxRisk,
        details: `${related.length} ta hodisa qayd etilgan. Maksimal risk: ${maxRisk}.`,
      });
    });

    uniqueSessions.forEach((ses, idx) => {
      const related = filtered.filter((e) => e.sessionId === ses);
      const maxRisk = Math.max(...related.map((e) => e.riskScore), 20);
      dynamicNodes.push({
        id: `ses:${ses}`,
        label: "Sessiya",
        sublabel: ses,
        kind: "session",
        x: 300,
        y: ySpread(idx, uniqueSessions.length),
        risk: maxRisk,
        details: `Ketma-ketlik: ${related[0]?.sequence.join(" → ") || "—"}`,
      });
    });

    uniqueEndpoints.forEach((ep, idx) => {
      const related = filtered.filter((e) => e.endpoint === ep);
      const maxRisk = Math.max(...related.map((e) => e.riskScore), 20);
      dynamicNodes.push({
        id: `ep:${ep}`,
        label: "Endpoint",
        sublabel: ep,
        kind: "endpoint",
        x: 530,
        y: ySpread(idx, uniqueEndpoints.length),
        risk: maxRisk,
        details: `Murojaatlar: ${related.length} ta. Oxirgi qaror: ${related[0]?.modelDecision || "—"}`,
      });
    });

    const hasHoneypot = filtered.some((e) => e.inHoneypot);
    const hasNormal = filtered.some((e) => !e.inHoneypot);

    if (hasHoneypot) {
      dynamicNodes.push({
        id: "res:honeypot",
        label: "Javob",
        sublabel: "Smart Honeypot",
        kind: "response",
        x: 785,
        y: hasNormal ? 140 : 210,
        risk: 90,
        details: "Shubhali sessiyalar izolyatsiyalangan soxta resursga yo‘naltirilgan.",
      });
    }
    if (hasNormal) {
      dynamicNodes.push({
        id: "res:observe",
        label: "Javob",
        sublabel: "Oddiy kuzatuv",
        kind: "response",
        x: 785,
        y: hasHoneypot ? 280 : 210,
        risk: 22,
        details: "Past riskli trafik odatiy kuzatuvda qoldirilgan.",
      });
    }

    const edgeSet = new Set<string>();
    for (const e of filtered) {
      const srcId = `src:${e.virtualSource}`;
      const sesId = `ses:${e.sessionId}`;
      const epId = `ep:${e.endpoint}`;
      const resId = e.inHoneypot ? "res:honeypot" : "res:observe";

      if (dynamicNodes.some((n) => n.id === srcId) && dynamicNodes.some((n) => n.id === sesId)) {
        const key = `${srcId}->${sesId}`;
        if (!edgeSet.has(key)) {
          edgeSet.add(key);
          dynamicEdges.push({ from: srcId, to: sesId, label: "boshladi", suspicious: e.riskScore >= 58 });
        }
      }
      if (dynamicNodes.some((n) => n.id === sesId) && dynamicNodes.some((n) => n.id === epId)) {
        const key = `${sesId}->${epId}`;
        if (!edgeSet.has(key)) {
          edgeSet.add(key);
          dynamicEdges.push({ from: sesId, to: epId, label: e.requestType, suspicious: e.riskScore >= 58 });
        }
      }
      if (dynamicNodes.some((n) => n.id === epId) && dynamicNodes.some((n) => n.id === resId)) {
        const key = `${epId}->${resId}`;
        if (!edgeSet.has(key)) {
          edgeSet.add(key);
          dynamicEdges.push({
            from: epId,
            to: resId,
            label: e.inHoneypot ? "tuzoq" : "kuzatuv",
            suspicious: e.inHoneypot,
          });
        }
      }
    }

    return { nodes: dynamicNodes, edges: dynamicEdges };
  }, [events, minRisk]);

  const selectedNode = nodes.find((n) => n.id === selectedId) || nodes.find((n) => n.kind === "session") || nodes[0];
  const connectedEdges = selectedNode
    ? edges.filter((e) => e.from === selectedNode.id || e.to === selectedNode.id)
    : [];

  async function explainNodeChain() {
    if (!selectedNode) return;
    setExplainLoading(true);
    setChainExplanation(null);
    try {
      const res = await fetch("/api/explain/event", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          event: {
            graphNode: selectedNode.sublabel,
            kind: KIND_LABELS[selectedNode.kind],
            risk: selectedNode.risk,
            details: selectedNode.details,
            connectedLinks: connectedEdges.map((e) => `${e.from} --${e.label}--> ${e.to}`),
          },
        }),
      });
      const data = await res.json();
      if (res.ok && data.explanation) {
        setChainExplanation(`${data.explanation.summary} ${data.explanation.recommendation}`);
      } else {
        setChainExplanation(data.error || "Izoh olishda xatolik yuz berdi.");
      }
    } catch {
      setChainExplanation("Server bilan bog‘lanib bo‘lmadi.");
    } finally {
      setExplainLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-sky-200/12 pb-5">
        <div>
          <p className="text-xs font-medium text-sky-300">Jonli Graph Neural Network ko‘rinishi</p>
          <h1 className="text-2xl font-semibold text-sky-50 mt-1">Xatti-harakat grafigi</h1>
          <p className="text-sm text-slate-400 mt-1">
            Grafik real vaqtda Event Store va simulyatordagi hodisalardan qayta quriladi.
          </p>
        </div>

        <div className="flex items-center gap-3 text-xs shrink-0">
          <span className="text-slate-400 whitespace-nowrap">Min. risk filtri:</span>
          <input
            type="range"
            min={0}
            max={85}
            step={5}
            value={minRisk}
            onChange={(e) => setMinRisk(Number(e.target.value))}
            className="w-36 accent-sky-500 cursor-pointer"
          />
          <span className="font-mono tabular-nums text-sky-300 w-7">{minRisk}</span>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-8 frost-panel rounded-2xl p-4 overflow-x-auto">
          <div className="flex items-center justify-between text-xs text-slate-400 px-2 pb-3 border-b border-sky-200/12/80 mb-3">
            <div className="flex items-center gap-4">
              <span className="text-rose-300">Risk ≥ 80</span>
              <span aria-hidden="true">·</span>
              <span className="text-amber-300">Risk 58–79</span>
              <span aria-hidden="true">·</span>
              <span className="text-sky-300">Oddiy</span>
            </div>
            <span className="font-mono">{nodes.length} tugun · {edges.length} bog‘lanish</span>
          </div>

          {nodes.length === 0 ? (
            <div className="py-20 text-center text-xs text-slate-500">
              Ushbu risk darajasidan yuqori tugunlar topilmadi. Filtrni pasaytiring.
            </div>
          ) : (
            <svg viewBox="0 0 900 420" className="w-full min-w-[680px] h-auto select-none">
              <defs>
                <marker id="arr-m" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                  <path d="M 0 0 L 10 5 L 0 10 z" fill="#475569" />
                </marker>
                <marker id="arr-w" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                  <path d="M 0 0 L 10 5 L 0 10 z" fill="#f59e0b" />
                </marker>
              </defs>

              {edges.map((edge, idx) => {
                const from = nodes.find((n) => n.id === edge.from);
                const to = nodes.find((n) => n.id === edge.to);
                if (!from || !to) return null;
                const related = selectedNode && (edge.from === selectedNode.id || edge.to === selectedNode.id);
                const mx = (from.x + to.x) / 2;
                const my = (from.y + to.y) / 2;
                return (
                  <g key={idx} opacity={selectedNode && !related ? 0.25 : 1}>
                    <line
                      x1={from.x + 68}
                      y1={from.y}
                      x2={to.x - 72}
                      y2={to.y}
                      stroke={edge.suspicious ? "#f59e0b" : "#475569"}
                      strokeWidth={related ? 2.2 : 1.3}
                      strokeDasharray={edge.suspicious ? undefined : "4 4"}
                      markerEnd={edge.suspicious ? "url(#arr-w)" : "url(#arr-m)"}
                    />
                    <rect x={mx - 30} y={my - 9} width="60" height="16" rx="3" fill="#0b1120" />
                    <text x={mx} y={my + 2.5} textAnchor="middle" fill={edge.suspicious ? "#fcd34d" : "#94a3b8"} fontSize="9.5" fontFamily="IBM Plex Mono, monospace">
                      {edge.label}
                    </text>
                  </g>
                );
              })}

              {nodes.map((node) => {
                const selected = node.id === selectedNode?.id;
                const stroke = nodeStroke(node.risk);
                return (
                  <g
                    key={node.id}
                    transform={`translate(${node.x}, ${node.y})`}
                    onClick={() => {
                      setSelectedId(node.id);
                      setChainExplanation(null);
                    }}
                    className="cursor-pointer"
                  >
                    <rect
                      x="-68"
                      y="-27"
                      width="136"
                      height="54"
                      rx="8"
                      fill={selected ? "#1e293b" : "#0f172a"}
                      stroke={selected ? "#38bdf8" : stroke}
                      strokeWidth={selected ? 2.2 : 1.2}
                    />
                    <text x="0" y="-8" textAnchor="middle" fill="#94a3b8" fontSize="9.5" fontFamily="Manrope, sans-serif">
                      {KIND_LABELS[node.kind]}
                    </text>
                    <text x="0" y="9" textAnchor="middle" fill="#f8fafc" fontSize="10.5" fontWeight="600" fontFamily="IBM Plex Mono, monospace">
                      {node.sublabel.length > 18 ? `${node.sublabel.slice(0, 17)}…` : node.sublabel}
                    </text>
                    <text x="0" y="21" textAnchor="middle" fill={stroke} fontSize="9" fontFamily="IBM Plex Mono, monospace">
                      Risk {node.risk}
                    </text>
                  </g>
                );
              })}
            </svg>
          )}
        </div>

        <div className="xl:col-span-4 frost-panel rounded-2xl p-6 space-y-5">
          {selectedNode && (
            <>
              <div className="border-b border-sky-200/12 pb-4">
                <p className="text-xs text-slate-400">{KIND_LABELS[selectedNode.kind]}</p>
                <h2 className="text-base font-semibold font-mono text-sky-50 mt-1 break-all">{selectedNode.sublabel}</h2>
                <p className="text-xs text-slate-400 mt-2 leading-relaxed">{selectedNode.details}</p>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400">Risk ulushi</span>
                  <span className="font-mono font-semibold text-slate-100">{selectedNode.risk} / 100</span>
                </div>
                <div className="h-2 w-full bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${selectedNode.risk >= 80 ? "bg-red-500" : selectedNode.risk >= 58 ? "bg-amber-500" : "bg-sky-500"}`}
                    style={{ width: `${selectedNode.risk}%` }}
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-sky-200/12 space-y-3">
                <button
                  onClick={explainNodeChain}
                  disabled={explainLoading}
                  className="w-full py-2 px-3 rounded-xl frost-button-primary disabled:opacity-50 text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  {explainLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Zanjirni AI bilan izohlash
                </button>
                {chainExplanation && (
                  <p className="p-3 rounded-lg bg-slate-900 border border-sky-200/12 text-xs text-slate-300 leading-relaxed">
                    {chainExplanation}
                  </p>
                )}
              </div>

              <div className="pt-3 border-t border-sky-200/12 space-y-2 text-xs">
                <p className="font-medium text-slate-200">Bog‘lanishlar ({connectedEdges.length})</p>
                <ul className="divide-y divide-sky-200/10/80 max-h-40 overflow-y-auto">
                  {connectedEdges.map((edge, idx) => {
                    const otherId = edge.from === selectedNode.id ? edge.to : edge.from;
                    const other = nodes.find((n) => n.id === otherId);
                    if (!other) return null;
                    return (
                      <li key={idx} className="py-2 flex items-center justify-between gap-2">
                        <button onClick={() => setSelectedId(other.id)} className="text-left hover:text-sky-300 cursor-pointer truncate">
                          <span className="font-mono text-slate-200">{other.sublabel}</span>
                          <span className="text-slate-500 ml-2">{edge.label}</span>
                        </button>
                        <span className="font-mono text-slate-400 shrink-0">{other.risk}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
