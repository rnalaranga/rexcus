import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useParams, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  Plus,
  Trash2,
  CheckCircle2,
  Package,
  Link2,
  Unlink2,
  GitBranch,
  AlertTriangle,
  Layers,
  ZoomIn,
  ZoomOut,
  Flame,
  FileText,
  ChevronDown,
  ChevronUp,
  Save,
  Rows3,
  Clock,
  Timer,
  Sparkles,
  Info,
  Search,
} from 'lucide-react';
import {
  fetchWorkOrderById,
  fetchWorkOrders,
  fetchQuotations,
  fetchFinishedGoodsOrders,
  adjustWorkOrderFullBom,
} from '@/lib/api';
import { useMachiningOperations } from '@/hooks/useData';
import { useAuth } from '@/contexts/AuthContext';

const API_URL = import.meta.env.VITE_API_URL || '/api';

const DEFAULT_PROCESS_OPTIONS = [
  { name: 'Cutting / Band Saw', rate: 1200 },
  { name: 'Lathe Turning', rate: 1500 },
  { name: 'CNC Lathe / Turning', rate: 2500 },
  { name: 'Milling', rate: 1600 },
  { name: 'CNC Milling', rate: 2800 },
  { name: 'Drilling / Tapping', rate: 1000 },
  { name: 'Boring', rate: 1800 },
  { name: 'Surface / Cylindrical Grinding', rate: 1800 },
  { name: 'Slotting / Keyway', rate: 1500 },
  { name: 'Welding (MIG / TIG / Arc)', rate: 1500 },
  { name: 'Bending / Pressing', rate: 1400 },
  { name: 'Heat Treatment', rate: 2000 },
  { name: 'Fitting & Sub-Assembly', rate: 1200 },
  { name: 'Surface Finish / Painting', rate: 1200 },
  { name: 'Final QC Inspection', rate: 1000 },
];

export interface GanttTask {
  id: string;
  taskNo: number;
  partIndex: number;
  processName: string;
  materialRefs: string[];
  pieceNote: string;
  machineId: string;
  machineName?: string;
  durationValue: number;
  durationUnit: 'mins' | 'hrs';
  predecessors: string;
  hourlyRate: number;
  instruction: string;
  matchedOpId?: string;
}

interface ScheduledTask extends GanttTask {
  durationHrs: number;
  startHrs: number;
  endHrs: number;
  predNos: number[];
  isCritical: boolean;
  slackHrs: number;
}

type DisplayRow =
  | { kind: 'summary'; key: string; name: string; start: number; end: number }
  | { kind: 'task'; key: string; task: ScheduledTask };

const ROW_H = 32;
const HEADER_H = 56;
const BAR_H = 16;

const formatJobTime = (hrs: number): string => {
  const totalMins = Math.max(0, Math.round(hrs * 60));
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
};

const formatDurationReadable = (hrs: number): string => {
  const totalMins = Math.max(0, Math.round(hrs * 60));
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  if (h > 0 && m > 0) return `${h}h ${m}m`;
  if (h > 0) return `${h}h`;
  return `${m}m`;
};

const parsePredecessors = (raw: string, currentTaskNo: number): number[] => {
  if (!raw || !raw.trim()) return [];
  return Array.from(
    new Set(
      raw
        .split(/[\s,;]+/)
        .map((s) => parseInt(s.trim(), 10))
        .filter((n) => Number.isFinite(n) && n >= 1 && n < currentTaskNo)
    )
  );
};

const pad2 = (n: number) => String(n).padStart(2, '0');

/** Distinct operation-category colors so Lathe, Milling, Cutting, Grinding, QC etc. stand out visually */
const getOperationColor = (name: string) => {
  const n = (name || '').toLowerCase();
  if (n.includes('lathe') || n.includes('turning') || n.includes('turnmill')) {
    return { bar: 'bg-red-600', dot: 'bg-red-500', text: 'text-red-700 dark:text-red-300' };
  }
  if (n.includes('mill') || n.includes('3 axis') || n.includes('axis')) {
    return { bar: 'bg-emerald-600', dot: 'bg-emerald-500', text: 'text-emerald-700 dark:text-emerald-300' };
  }
  if (n.includes('cut') || n.includes('saw')) {
    return { bar: 'bg-amber-600', dot: 'bg-amber-500', text: 'text-amber-700 dark:text-amber-300' };
  }
  if (n.includes('drill') || n.includes('tap') || n.includes('bor')) {
    return { bar: 'bg-cyan-600', dot: 'bg-cyan-500', text: 'text-cyan-700 dark:text-cyan-300' };
  }
  if (n.includes('grind')) {
    return { bar: 'bg-purple-600', dot: 'bg-purple-500', text: 'text-purple-700 dark:text-purple-300' };
  }
  if (n.includes('edm') || n.includes('wedm') || n.includes('slot') || n.includes('keyway')) {
    return { bar: 'bg-pink-600', dot: 'bg-pink-500', text: 'text-pink-700 dark:text-pink-300' };
  }
  if (n.includes('weld') || n.includes('bend') || n.includes('press')) {
    return { bar: 'bg-orange-600', dot: 'bg-orange-500', text: 'text-orange-700 dark:text-orange-300' };
  }
  if (n.includes('heat') || n.includes('harden')) {
    return { bar: 'bg-violet-600', dot: 'bg-violet-500', text: 'text-violet-700 dark:text-violet-300' };
  }
  if (n.includes('qc') || n.includes('inspect')) {
    return { bar: 'bg-teal-600', dot: 'bg-teal-500', text: 'text-teal-700 dark:text-teal-300' };
  }
  if (n.includes('fit') || n.includes('assemb') || n.includes('finish') || n.includes('paint')) {
    return { bar: 'bg-indigo-600', dot: 'bg-indigo-500', text: 'text-indigo-700 dark:text-indigo-300' };
  }
  return { bar: 'bg-blue-600', dot: 'bg-blue-500', text: 'text-blue-700 dark:text-blue-300' };
};

const OperationAutocomplete: React.FC<{
  value: string;
  options: { name: string; rate: number }[];
  onChange: (name: string, rate?: number) => void;
}> = ({ value, options, onChange }) => {
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);

  const filtered = useMemo(() => {
    const q = (value || '').trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => o.name.toLowerCase().includes(q));
  }, [value, options]);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const rect = open ? wrapRef.current?.getBoundingClientRect() : undefined;
  const openUp = rect ? window.innerHeight - rect.bottom < 240 && rect.top > 240 : false;
  const color = getOperationColor(value);

  return (
    <div ref={wrapRef} className="relative w-full flex items-center gap-1.5">
      <span className={`w-2 h-2 rounded-full shrink-0 ${color.dot}`} />
      <input
        type="text"
        value={value}
        placeholder="Search or type operation…"
        onFocus={() => {
          setHi(0);
          setOpen(true);
        }}
        onChange={(e) => {
          onChange(e.target.value);
          setHi(0);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (!open || filtered.length === 0) return;
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setHi((p) => (p + 1) % filtered.length);
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setHi((p) => (p - 1 + filtered.length) % filtered.length);
          } else if (e.key === 'Enter' && filtered[hi]) {
            e.preventDefault();
            onChange(filtered[hi].name, filtered[hi].rate);
            setOpen(false);
          } else if (e.key === 'Escape') {
            setOpen(false);
          }
        }}
        className="w-full px-1.5 py-0.5 bg-transparent border border-transparent hover:border-theme-subtle focus:border-blue-500 focus:bg-surface rounded-sm outline-none font-semibold text-primary text-xs"
      />
      {open &&
        rect &&
        filtered.length > 0 &&
        createPortal(
          <div
            style={{
              position: 'fixed',
              top: openUp ? rect.top - 4 : rect.bottom + 4,
              left: rect.left,
              width: Math.max(rect.width + 40, 260),
              transform: openUp ? 'translateY(-100%)' : undefined,
            }}
            className="z-[99999] bg-surface border border-theme-subtle rounded-lg shadow-2xl py-1 max-h-60 overflow-y-auto"
          >
            <div className="px-2.5 py-1 text-[10px] font-mono uppercase tracking-wider text-muted border-b border-theme-subtle/60 flex items-center justify-between">
              <span className="flex items-center gap-1"><Search size={10} /> Operations</span>
              <span>Rate/hr</span>
            </div>
            {filtered.map((op, i) => {
              const c = getOperationColor(op.name);
              return (
                <div
                  key={op.name}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    onChange(op.name, op.rate);
                    setOpen(false);
                  }}
                  onMouseEnter={() => setHi(i)}
                  className={`px-2.5 py-1.5 text-xs cursor-pointer flex items-center justify-between gap-2 ${
                    i === hi ? 'bg-blue-500/10' : 'hover:bg-surface2/70'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span className={`w-2 h-2 rounded-full shrink-0 ${c.dot}`} />
                    <span className="font-semibold text-primary truncate">{op.name}</span>
                  </span>
                  <span className="text-[10px] font-mono text-muted shrink-0">
                    {op.rate}/h
                  </span>
                </div>
              );
            })}
          </div>,
          document.body
        )}
    </div>
  );
};

export const WorkOrderWorkflowPlanPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { data: rawOperations } = useMachiningOperations();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [toastMsg, setToastMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [workOrder, setWorkOrder] = useState<any>(null);
  const [quotations, setQuotations] = useState<any[]>([]);
  const [salesOrders, setSalesOrders] = useState<any[]>([]);
  const [machineries, setMachineries] = useState<any[]>([]);
  const [parts, setParts] = useState<any[]>([]);
  const [tasks, setTasks] = useState<GanttTask[]>([]);
  const [autoLoadedBanner, setAutoLoadedBanner] = useState<string | null>(null);

  const [zoomMode, setZoomMode] = useState<'hours' | 'detailed'>('hours');
  const [pxPerHour, setPxPerHour] = useState<number>(110);
  const [showCritical, setShowCritical] = useState<boolean>(true);
  const [showSlack, setShowSlack] = useState<boolean>(true);
  const [showLabels, setShowLabels] = useState<boolean>(true);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [detailsOpen, setDetailsOpen] = useState<boolean>(true);
  const [tableWidth, setTableWidth] = useState<number>(680);
  const initializedWoKeyRef = useRef<string | null>(null);

  const notify = (type: 'success' | 'error', text: string) => {
    setToastMsg({ type, text });
    setTimeout(() => setToastMsg(null), 4000);
  };

  /* ── DATA LOADING ───────────────────────────────────────────────────────── */
  useEffect(() => {
    if (!id) return;
    initializedWoKeyRef.current = null;
    setLoading(true);
    Promise.all([
      fetchWorkOrderById(id).catch(async () => {
        const list = await fetchWorkOrders().catch(() => []);
        return list.find((w: any) => w.id === id || w.orderNo === id) || null;
      }),
      fetchQuotations().catch(() => []),
      fetchFinishedGoodsOrders().catch(() => []),
      fetch(`${API_URL}/production/machineries`)
        .then((r) => r.json())
        .catch(() => []),
    ])
      .then(([woRes, quotesRes, ordersRes, machsRes]) => {
        setWorkOrder(woRes);
        setQuotations(Array.isArray(quotesRes) ? quotesRes : []);
        setSalesOrders(Array.isArray(ordersRes) ? ordersRes : []);
        setMachineries(Array.isArray(machsRes) ? machsRes : []);
      })
      .finally(() => setLoading(false));
  }, [id]);

  const processCatalog = useMemo(() => {
    const map = new Map<string, { name: string; rate: number }>();
    DEFAULT_PROCESS_OPTIONS.forEach((p) => map.set(p.name, p));
    if (Array.isArray(rawOperations)) {
      rawOperations.forEach((op: any) => {
        if (op?.name) map.set(op.name, { name: op.name, rate: Number(op.hrRate || op.rate || 1500) });
      });
    }
    return Array.from(map.values());
  }, [rawOperations]);

  const linkedSalesOrder = useMemo(() => {
    if (!workOrder || !salesOrders.length) return null;
    const woSoNo = String(workOrder.salesOrderNo || workOrder.orderNo || '').replace(/^WO-/i, '').trim().toLowerCase();
    return salesOrders.find((so: any) => {
      const soNo = String(so.orderNo || '').trim().toLowerCase();
      const soId = String(so.id || '').trim().toLowerCase();
      return (woSoNo && (soNo === woSoNo || soId === woSoNo)) ||
        (workOrder.salesOrderId && String(workOrder.salesOrderId) === String(so.id));
    }) || null;
  }, [workOrder, salesOrders]);

  const linkedQuote = useMemo(() => {
    if (!workOrder || !quotations.length) return null;
    const woQuoteId = String(workOrder.quoteId || workOrder.sourceQuoteId || linkedSalesOrder?.quoteId || '').trim().toLowerCase();
    const woQuoNo = String(workOrder.quotationNo || workOrder.sourceQuoteNo || linkedSalesOrder?.quotationNo || '').trim().toLowerCase();
    const woTitle = String(workOrder.title || '').trim().toLowerCase();

    return quotations.find((q: any) => {
      let qData: any = {};
      try {
        qData = typeof q.data === 'string' ? JSON.parse(q.data || '{}') : (q.data || {});
      } catch {}
      const qId = String(q.id || '').trim().toLowerCase();
      const qQuoNo = String(q.quotationNo || qData.quotationNo || '').trim().toLowerCase();
      const qDocNo = String(q.docNo || qData.docNo || '').trim().toLowerCase();

      if (woQuoteId && (qId === woQuoteId || qQuoNo === woQuoteId || qDocNo === woQuoteId)) return true;
      if (woQuoNo && (qQuoNo === woQuoNo || qDocNo === woQuoNo || qId === woQuoNo)) return true;
      if (qQuoNo && qQuoNo.length >= 3 && woTitle.includes(qQuoNo)) return true;
      return false;
    }) || null;
  }, [workOrder, quotations, linkedSalesOrder]);

  const extractQuotedTasksFromBoms = useCallback(
    (sourceBoms: any[], parsedPartsList: any[]): GanttTask[] => {
      if (!Array.isArray(sourceBoms) || sourceBoms.length === 0) return [];

      // Canonical workshop process order from Machining Operations master (fallback to DEFAULT_PROCESS_OPTIONS)
      const seqOrder = new Map<string, number>();
      if (Array.isArray(rawOperations) && rawOperations.length > 0) {
        rawOperations.forEach((op: any, i: number) => {
          if (op?.name) seqOrder.set(String(op.name).trim().toLowerCase(), i);
        });
      }
      DEFAULT_PROCESS_OPTIONS.forEach((op, i) => {
        const k = op.name.trim().toLowerCase();
        if (!seqOrder.has(k)) seqOrder.set(k, 1000 + i);
      });

      const matchMachineryForOp = (opName: string) => {
        const n = opName.toLowerCase();
        if (!machineries.length) return null;
        return (
          machineries.find((m: any) => {
            const mn = String(m.name || '').toLowerCase();
            const mt = String(m.type || '').toLowerCase();
            if (n.includes('cnc') && n.includes('lathe') && (mn.includes('cnc') || mt.includes('cnc')) && (mn.includes('lathe') || mt.includes('lathe') || mn.includes('turn'))) return true;
            if (n.includes('cnc') && n.includes('mill') && (mn.includes('cnc') || mt.includes('cnc')) && (mn.includes('mill') || mn.includes('vmc'))) return true;
            if ((n.includes('lathe') || n.includes('turn')) && !n.includes('cnc') && (mn.includes('lathe') || mt.includes('lathe'))) return true;
            if (n.includes('mill') && !n.includes('cnc') && (mn.includes('mill') || mt.includes('mill'))) return true;
            if ((n.includes('drill') || n.includes('tap')) && (mn.includes('drill') || mt.includes('drill'))) return true;
            if (n.includes('grind') && (mn.includes('grind') || mt.includes('grind'))) return true;
            if (n.includes('weld') && (mn.includes('weld') || mt.includes('weld'))) return true;
            if ((n.includes('saw') || n.includes('cut')) && (mn.includes('saw') || mn.includes('cut') || mt.includes('saw'))) return true;
            if (n.includes('bor') && (mn.includes('bor') || mt.includes('bor'))) return true;
            if (n.includes('slot') && (mn.includes('slot') || mt.includes('slot'))) return true;
            return false;
          }) || null
        );
      };

      const built: GanttTask[] = [];
      let taskSeq = 1;

      sourceBoms.forEach((b: any, bIdx: number) => {
        const partIdx = parsedPartsList.length > 1 ? Math.min(bIdx, parsedPartsList.length - 1) : 0;
        const partMats = parsedPartsList[partIdx]?.materials || [];
        const defaultMatRef = partMats[0]?.matNumber ? [partMats[0].matNumber] : [];

        const opsForPart: Array<{ name: string; hrs: number; rate: number; machineId?: string; instruction?: string }> = [];

        if (Array.isArray(b.machiningOps) && b.machiningOps.length > 0) {
          b.machiningOps.forEach((op: any) => {
            const hrs = Number(op.quoHr || op.estHr || op.plannedHours || op.setTime || 0);
            const rawName = String(op.procName || op.operationName || '').replace(/^Step \d+:\s*/i, '').replace(/\s*\[[^\]]+\]\s*$/i, '').trim();
            if (hrs > 0 && rawName) {
              const catMatch = processCatalog.find((p) => p.name.toLowerCase() === rawName.toLowerCase());
              const rawRate = Number(op.hrRate || op.hourlyMachineRate || op.rate || 0);
              opsForPart.push({
                name: rawName,
                hrs,
                rate: rawRate > 50 ? rawRate : (catMatch?.rate || 1500),
                machineId: op.machineId || '',
                instruction: op.instruction || '',
              });
            }
          });
        } else if (b.procState && typeof b.procState === 'object') {
          const entries = Object.entries(b.procState)
            .map(([procName, st]: [string, any], keyIdx) => {
              const quoHr = Number(st?.quoHr || 0);
              const estHr = Number(st?.estHr || 0);
              const setTime = Number(st?.setTime || 0);
              const hrs = quoHr > 0 ? quoHr : (estHr > 0 ? estHr : setTime);
              const catMatch = processCatalog.find((p) => p.name.toLowerCase() === procName.trim().toLowerCase());
              const rawRate = Number(st?.hrRate || st?.rate || 0);
              const orderRank = seqOrder.has(procName.trim().toLowerCase())
                ? seqOrder.get(procName.trim().toLowerCase())!
                : 5000 + keyIdx;
              return {
                procName: procName.trim(),
                hrs,
                rate: rawRate > 50 ? rawRate : (catMatch?.rate || 1500),
                orderRank,
                keyIdx,
              };
            })
            .filter((x) => x.hrs > 0)
            .sort((a, b) => a.orderRank - b.orderRank || a.keyIdx - b.keyIdx);

          entries.forEach((e) => {
            opsForPart.push({ name: e.procName, hrs: e.hrs, rate: e.rate });
          });
        }

        opsForPart.forEach((op) => {
          const mins = Math.round(op.hrs * 60);
          const useMins = op.hrs < 1 && mins >= 5;
          const matchedMach = op.machineId
            ? machineries.find((m: any) => String(m.id) === String(op.machineId))
            : matchMachineryForOp(op.name);

          built.push({
            id: `qtask-${Date.now()}-${taskSeq}`,
            taskNo: taskSeq,
            partIndex: partIdx,
            processName: op.name,
            materialRefs: defaultMatRef,
            pieceNote: b.title || '',
            machineId: matchedMach?.id ? String(matchedMach.id) : (op.machineId || ''),
            machineName: matchedMach?.name || '',
            durationValue: useMins ? mins : Number(op.hrs.toFixed(2)),
            durationUnit: useMins ? 'mins' : 'hrs',
            predecessors: taskSeq > 1 ? String(taskSeq - 1) : '',
            hourlyRate: op.rate,
            instruction: op.instruction || '',
          });
          taskSeq++;
        });
      });

      return built;
    },
    [rawOperations, machineries, processCatalog]
  );

  useEffect(() => {
    if (!workOrder || dirty) return;
    const opsCount = Array.isArray(rawOperations) ? rawOperations.length : 0;
    const woInitKey = `${workOrder.id}::${linkedQuote?.id || 'noq'}::${machineries.length}::${opsCount}`;
    if (initializedWoKeyRef.current === woInitKey) return;
    initializedWoKeyRef.current = woInitKey;

    let rawBom: any[] = [];
    try {
      rawBom = typeof workOrder.bom === 'string' ? JSON.parse(workOrder.bom || '[]') : workOrder.bom || [];
    } catch {
      rawBom = [];
    }

    let parsedParts: any[] = [];
    let runningMat = 1;
    if (
      Array.isArray(rawBom) &&
      rawBom.length > 0 &&
      (rawBom[0]?.autoMats || rawBom[0]?.manualMats || rawBom[0]?.materials)
    ) {
      parsedParts = rawBom.map((b: any, pIdx: number) => {
        const mats = [...(b.autoMats || []), ...(b.manualMats || []), ...(b.materials || [])].map((m: any) => ({
          id: m.id || `mat-${pIdx}-${runningMat}`,
          matNumber: m.matNumber || `Mat #${runningMat++}`,
          itemId: m.inventoryId || m.itemId || '',
          material: m.material || 'Raw Material',
          spec: m.rawSpec !== undefined ? m.rawSpec : String(m.spec || '').replace(/^\[Mat #\d+\]\s*/, ''),
          profile: m.profile || 'Raw Stock',
          qty: Number(m.qty || 1),
          unit: m.unit || 'pcs',
          unitCost: Number(m.unitCost || m.unitPrice || 0),
        }));
        return {
          partId: b.partId || pIdx + 1,
          partName: b.title || b.partName || `Part ${pIdx + 1}`,
          description: b.description || '',
          drawingNo: b.drawingNo || '',
          partNo: b.partNo || '',
          qty: Number(b.qty || 1),
          materials: mats,
          machiningOps: b.machiningOps || [],
          procState: b.procState || undefined,
        };
      });
    } else if (Array.isArray(rawBom) && rawBom.length > 0) {
      parsedParts = [
        {
          partId: 1,
          partName: workOrder.title || 'Main Assembly',
          qty: Number(workOrder.jobQty || 1),
          materials: rawBom.map((m: any, idx: number) => ({
            id: m.id || `mat-${idx}`,
            matNumber: m.matNumber || `Mat #${runningMat++}`,
            itemId: m.inventoryId || m.itemId || '',
            material: m.material || 'Raw Material',
            spec: m.rawSpec || m.spec || m.notes || '',
            profile: m.profile || 'Raw Stock',
            qty: Number(m.qty || 1),
            unit: m.unit || 'pcs',
            unitCost: Number(m.unitCost || m.unitPrice || 0),
          })),
          machiningOps: [],
        },
      ];
    } else {
      parsedParts = [
        {
          partId: 1,
          partName: workOrder.title || 'Main Assembly',
          qty: Number(workOrder.jobQty || 1),
          materials: [],
          machiningOps: [],
        },
      ];
    }
    setParts(parsedParts);

    const woOps = Array.isArray(workOrder.operations) ? workOrder.operations : [];
    const embeddedOps: any[] = [];
    parsedParts.forEach((p, pIdx) => {
      (p.machiningOps || []).forEach((op: any) => embeddedOps.push({ ...op, partIndex: pIdx }));
    });
    const sourceOps = woOps.length > 0 ? woOps : embeddedOps;

    const isPlaceholderOps =
      sourceOps.length === 0 ||
      (sourceOps.length === 1 &&
        /precision fabrication|custom machining|order material/i.test(
          String(sourceOps[0]?.procName || sourceOps[0]?.operationName || '')
        ));

    // Resolve Quoted Machine Hours in sequence from linked Quotation (procState / machiningOps)
    let quoteBoms: any[] = [];
    if (linkedQuote) {
      try {
        const qData = typeof linkedQuote.data === 'string' ? JSON.parse(linkedQuote.data || '{}') : (linkedQuote.data || {});
        if (Array.isArray(qData.boms)) quoteBoms = qData.boms;
      } catch {}
    }
    if (quoteBoms.length === 0 && Array.isArray(workOrder.originalBomSnapshot)) {
      quoteBoms = workOrder.originalBomSnapshot;
    }

    const quotedTasks = extractQuotedTasksFromBoms(quoteBoms, parsedParts);

    // Auto-populate sequential quoted machine hours when workflow hasn't been custom-saved yet OR only holds placeholder ops
    if ((!workOrder.workflowPlanned || isPlaceholderOps) && quotedTasks.length > 0) {
      setTasks(quotedTasks);
      if (quotedTasks[0]) setSelectedTaskId(quotedTasks[0].id);
      setAutoLoadedBanner(
        `Auto-loaded ${quotedTasks.length} quoted operation${quotedTasks.length > 1 ? 's' : ''} in sequence from ${linkedQuote?.quotationNo || linkedQuote?.docNo || 'Quotation'}`
      );
      setDirty(false);
      return;
    }

    if (sourceOps.length > 0 && !isPlaceholderOps) {
      const built: GanttTask[] = sourceOps.map((op: any, idx: number) => {
        const hrs = Number(op.plannedHours || op.estHr || op.quoHr || 1);
        const durMins = Math.round(hrs * 60);
        const useMins = op.durationUnit === 'mins' || (hrs < 1 && durMins > 0);
        const embeddedMatch = embeddedOps.find(
          (e) =>
            (op.id && (e.id === op.id || e.matchedOpId === op.id)) ||
            String(e.displayOpName || e.procName || '').toLowerCase() ===
              String(op.operationName || op.procName || '').toLowerCase()
        );
        const rawPred =
          op.predecessors !== undefined
            ? String(op.predecessors)
            : embeddedMatch?.predecessors !== undefined
            ? String(embeddedMatch.predecessors)
            : idx > 0
            ? String(idx)
            : '';

        const cleanName = String(op.procName || op.operationName || `Operation ${idx + 1}`)
          .replace(/^Step \d+:\s*/i, '')
          .replace(/\s*\[[^\]]+\]\s*$/i, '')
          .trim();

        return {
          id: op.id || `task-${Date.now()}-${idx}`,
          taskNo: idx + 1,
          partIndex: op.partIndex ?? embeddedMatch?.partIndex ?? 0,
          processName: cleanName,
          materialRefs: Array.isArray(op.materialRefs)
            ? op.materialRefs
            : Array.isArray(embeddedMatch?.materialRefs)
            ? embeddedMatch.materialRefs
            : [],
          pieceNote: op.pieceNote || embeddedMatch?.pieceNote || '',
          machineId: op.machineId || embeddedMatch?.machineId || '',
          machineName: op.machineName || '',
          durationValue: useMins ? durMins : Number(hrs.toFixed(2)),
          durationUnit: useMins ? 'mins' : 'hrs',
          predecessors: rawPred,
          hourlyRate: Number(op.hourlyMachineRate || op.hrRate || 1500),
          instruction: op.instruction || op.notes || '',
          matchedOpId: op.id,
        };
      });
      setTasks(built);
      if (built[0]) setSelectedTaskId(built[0].id);
      setAutoLoadedBanner(null);
    } else {
      const first: GanttTask = {
        id: `task-${Date.now()}-0`,
        taskNo: 1,
        partIndex: 0,
        processName: 'Cutting / Band Saw',
        materialRefs: parsedParts[0]?.materials?.[0] ? [parsedParts[0].materials[0].matNumber] : [],
        pieceNote: '',
        machineId: '',
        durationValue: 30,
        durationUnit: 'mins',
        predecessors: '',
        hourlyRate: 1200,
        instruction: '',
      };
      setTasks([first]);
      setSelectedTaskId(first.id);
      setAutoLoadedBanner(null);
    }
    setDirty(false);
  }, [workOrder, linkedQuote, machineries, extractQuotedTasksFromBoms]);

  const quotedTasksPreview = useMemo(() => {
    let quoteBoms: any[] = [];
    if (linkedQuote) {
      try {
        const qData = typeof linkedQuote.data === 'string' ? JSON.parse(linkedQuote.data || '{}') : (linkedQuote.data || {});
        if (Array.isArray(qData.boms)) quoteBoms = qData.boms;
      } catch {}
    }
    if (quoteBoms.length === 0 && Array.isArray(workOrder?.originalBomSnapshot)) {
      quoteBoms = workOrder.originalBomSnapshot;
    }
    return extractQuotedTasksFromBoms(quoteBoms, parts);
  }, [linkedQuote, workOrder, parts, extractQuotedTasksFromBoms]);

  const handleLoadQuotedSequence = () => {
    if (quotedTasksPreview.length === 0) {
      notify('error', 'No quoted machining hours found on the linked Quotation.');
      return;
    }
    const freshTasks = quotedTasksPreview.map((t, i) => ({
      ...t,
      id: `qtask-${Date.now()}-${i + 1}`,
      taskNo: i + 1,
      predecessors: i > 0 ? String(i) : '',
    }));
    setTasks(freshTasks);
    if (freshTasks[0]) setSelectedTaskId(freshTasks[0].id);
    setDirty(true);
    setAutoLoadedBanner(`Loaded ${freshTasks.length} quoted operations in exact sequence.`);
    notify('success', `Loaded ${freshTasks.length} quoted operations in sequence.`);
  };

  const quotedHours = useMemo(() => {
    if (quotedTasksPreview.length > 0) {
      return quotedTasksPreview.reduce(
        (sum, t) => sum + (t.durationUnit === 'mins' ? t.durationValue / 60 : t.durationValue),
        0
      );
    }
    if (!linkedQuote) return 0;
    try {
      const data = typeof linkedQuote.data === 'string' ? JSON.parse(linkedQuote.data || '{}') : linkedQuote.data || {};
      let sum = 0;
      (data.boms || []).forEach((b: any) => {
        if (Array.isArray(b.machiningOps) && b.machiningOps.length > 0) {
          b.machiningOps.forEach((op: any) => {
            sum += Number(op.quoHr || op.estHr || 0);
          });
        } else if (b.procState && typeof b.procState === 'object') {
          Object.values(b.procState).forEach((st: any) => {
            sum += Number(st?.quoHr || st?.estHr || 0);
          });
        }
      });
      return sum;
    } catch {
      return 0;
    }
  }, [quotedTasksPreview, linkedQuote]);

  /* ── SCHEDULING ENGINE (Forward / Backward pass → Critical Path) ───────── */
  const schedule = useMemo(() => {
    const numbered: ScheduledTask[] = tasks.map((t, idx) => {
      const taskNo = idx + 1;
      const durHrs =
        t.durationUnit === 'mins'
          ? Math.max(1 / 12, Number(t.durationValue || 0) / 60)
          : Math.max(1 / 12, Number(t.durationValue || 0));
      return {
        ...t,
        taskNo,
        durationHrs: durHrs,
        startHrs: 0,
        endHrs: durHrs,
        predNos: parsePredecessors(t.predecessors, taskNo),
        isCritical: false,
        slackHrs: 0,
      };
    });

    for (const task of numbered) {
      let maxEnd = 0;
      task.predNos.forEach((p) => {
        const pred = numbered[p - 1];
        if (pred && pred.endHrs > maxEnd) maxEnd = pred.endHrs;
      });
      task.startHrs = maxEnd;
      task.endHrs = maxEnd + task.durationHrs;
    }

    const span = numbered.reduce((m, t) => Math.max(m, t.endHrs), 0);
    const work = numbered.reduce((s, t) => s + t.durationHrs, 0);

    const lateFinish = numbered.map(() => span);
    const lateStart = numbered.map(() => span);
    for (let i = numbered.length - 1; i >= 0; i--) {
      const t = numbered[i];
      const succ = numbered.filter((o) => o.predNos.includes(t.taskNo));
      lateFinish[i] = succ.length ? Math.min(...succ.map((s) => lateStart[s.taskNo - 1])) : span;
      lateStart[i] = lateFinish[i] - t.durationHrs;
      t.slackHrs = Math.max(0, lateStart[i] - t.startHrs);
      t.isCritical = t.slackHrs < 0.01 && span > 0;
    }

    return {
      tasks: numbered,
      span,
      work,
      criticalCount: numbered.filter((t) => t.isCritical).length,
    };
  }, [tasks]);

  /* ── DISPLAY ROWS (with summary rows when the WO has several parts) ────── */
  const displayRows = useMemo<DisplayRow[]>(() => {
    if (parts.length <= 1) {
      return schedule.tasks.map((t) => ({ kind: 'task', key: t.id, task: t }));
    }
    const rows: DisplayRow[] = [];
    parts.forEach((p, pIdx) => {
      const group = schedule.tasks.filter((t) => (t.partIndex ?? 0) === pIdx);
      if (group.length === 0) return;
      rows.push({
        kind: 'summary',
        key: `sum-${pIdx}`,
        name: p.partName || `Part ${pIdx + 1}`,
        start: Math.min(...group.map((g) => g.startHrs)),
        end: Math.max(...group.map((g) => g.endHrs)),
      });
      group.forEach((t) => rows.push({ kind: 'task', key: t.id, task: t }));
    });
    return rows;
  }, [schedule.tasks, parts]);

  const rowIndexByTaskNo = useMemo(() => {
    const m: Record<number, number> = {};
    displayRows.forEach((r, i) => {
      if (r.kind === 'task') m[r.task.taskNo] = i;
    });
    return m;
  }, [displayRows]);

  const allMaterials = useMemo(() => {
    const list: any[] = [];
    parts.forEach((p) => (p.materials || []).forEach((m: any) => list.push(m)));
    return list;
  }, [parts]);

  /* ── TIMESCALE ──────────────────────────────────────────────────────────── */
  // Material ↔ workflow link health
  const matLinks = useMemo(() => {
    const valid = new Set<string>(allMaterials.map((m: any) => m.matNumber));
    const usage: Record<string, number[]> = {};
    let unlinked = 0;
    schedule.tasks.forEach((t) => {
      const good = t.materialRefs.filter((r) => valid.has(r));
      if (good.length === 0) unlinked++;
      good.forEach((r) => {
        (usage[r] = usage[r] || []).push(t.taskNo);
      });
    });
    return { valid, usage, unlinked };
  }, [allMaterials, schedule.tasks]);

  const px = zoomMode === 'detailed' ? Math.max(120, pxPerHour) : Math.max(48, pxPerHour);
  const totalTimelineHours = Math.max(8, Math.ceil(schedule.span + 2));
  const timelineWidth = totalTimelineHours * px;
  const subSlicesPerHour = zoomMode === 'detailed' ? 4 : 2; // 15-min slices vs 30-min slices
  const blockHours = 4; // top tier 4-hour block headers when in hours mode

  const stampLabel = useCallback(
    (hrs: number, _isFinish?: boolean) => formatJobTime(hrs),
    []
  );

  const durationLabel = (t: GanttTask) =>
    t.durationUnit === 'mins' ? `${Math.round(t.durationValue)} mins` : `${Number(t.durationValue)} hrs`;

  /* ── TASK EDITING ───────────────────────────────────────────────────────── */
  const updateTask = (idx: number, patch: Partial<GanttTask>) => {
    setTasks((prev) => prev.map((t, i) => (i === idx ? { ...t, ...patch } : t)));
    setDirty(true);
  };

  const addTask = (insertAfterIdx?: number) => {
    const newId = `task-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    setTasks((prev) => {
      const at = insertAfterIdx !== undefined ? insertAfterIdx + 1 : prev.length;
      const partIndex = at > 0 ? prev[at - 1]?.partIndex ?? 0 : 0;
      const newTask: GanttTask = {
        id: newId,
        taskNo: at + 1,
        partIndex,
        processName: 'Lathe Turning',
        materialRefs: allMaterials[0] ? [allMaterials[0].matNumber] : [],
        pieceNote: '',
        machineId: '',
        durationValue: 60,
        durationUnit: 'mins',
        predecessors: at > 0 ? String(at) : '',
        hourlyRate: 1500,
        instruction: '',
      };
      const copy = [...prev];
      copy.splice(at, 0, newTask);
      return copy.map((t, i) => ({ ...t, taskNo: i + 1 }));
    });
    setSelectedTaskId(newId);
    setDirty(true);
  };

  const removeTask = (idx: number) => {
    setTasks((prev) => {
      if (prev.length <= 1) return prev;
      const removedNo = idx + 1;
      return prev
        .filter((_, i) => i !== idx)
        .map((t, i) => {
          const fixed = parsePredecessors(t.predecessors, 9999)
            .filter((n) => n !== removedNo)
            .map((n) => (n > removedNo ? n - 1 : n))
            .join(',');
          return { ...t, taskNo: i + 1, predecessors: fixed };
        });
    });
    setDirty(true);
  };

  const moveTask = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= tasks.length) return;
    setTasks((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy.map((t, i) => ({ ...t, taskNo: i + 1 }));
    });
    setDirty(true);
  };

  const selectedIdx = useMemo(
    () => tasks.findIndex((t) => t.id === selectedTaskId),
    [tasks, selectedTaskId]
  );
  const selectedTask = selectedIdx >= 0 ? schedule.tasks[selectedIdx] : null;

  const linkToPrevious = () => {
    if (selectedIdx > 0) updateTask(selectedIdx, { predecessors: String(selectedIdx) });
  };
  const unlinkSelected = () => {
    if (selectedIdx >= 0) updateTask(selectedIdx, { predecessors: '' });
  };
  const parallelWithPrevious = () => {
    if (selectedIdx > 0) updateTask(selectedIdx, { predecessors: tasks[selectedIdx - 1].predecessors });
  };

  const toggleMatRef = (idx: number, matNum: string) => {
    const task = tasks[idx];
    if (!task) return;
    const next = task.materialRefs.includes(matNum)
      ? task.materialRefs.filter((r) => r !== matNum)
      : [...task.materialRefs, matNum];
    updateTask(idx, { materialRefs: next });
  };

  /* ── DRAG: bar-end resize & pane splitter ──────────────────────────────── */
  const dragRef = useRef<
    | { type: 'bar'; idx: number; startX: number; startHrs: number; unit: 'mins' | 'hrs' }
    | { type: 'split'; startX: number; startW: number }
    | null
  >(null);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const d = dragRef.current;
      if (!d) return;
      if (d.type === 'bar') {
        const deltaHrs = (e.clientX - d.startX) / px;
        const nextHrs = Math.max(1 / 12, d.startHrs + deltaHrs);
        setTasks((prev) =>
          prev.map((t, i) =>
            i === d.idx
              ? {
                  ...t,
                  durationValue:
                    d.unit === 'mins'
                      ? Math.max(5, Math.round((nextHrs * 60) / 5) * 5)
                      : Math.max(0.25, Math.round(nextHrs * 4) / 4),
                }
              : t
          )
        );
        setDirty(true);
      } else {
        setTableWidth(Math.min(1100, Math.max(420, d.startW + (e.clientX - d.startX))));
      }
    };
    const onUp = () => {
      dragRef.current = null;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [px]);

  const startBarResize = (e: React.MouseEvent, task: ScheduledTask) => {
    e.stopPropagation();
    e.preventDefault();
    dragRef.current = {
      type: 'bar',
      idx: task.taskNo - 1,
      startX: e.clientX,
      startHrs: task.durationHrs,
      unit: task.durationUnit,
    };
    document.body.style.cursor = 'ew-resize';
    document.body.style.userSelect = 'none';
  };

  const startSplit = (e: React.MouseEvent) => {
    e.preventDefault();
    dragRef.current = { type: 'split', startX: e.clientX, startW: tableWidth };
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
  };

  /* ── SAVE ───────────────────────────────────────────────────────────────── */
  const handleSaveWorkflow = async () => {
    if (!workOrder?.id) return;
    setSaving(true);
    try {
      const formattedBoms = parts.map((p, pIdx) => {
        const autoMats: any[] = [];
        const manualMats: any[] = [];
        (p.materials || []).forEach((m: any, mIdx: number) => {
          const matObj = {
            id: m.id || `auto-${pIdx}-${mIdx}`,
            matNumber: m.matNumber,
            inventoryId: m.itemId || undefined,
            material: m.material,
            spec: m.spec ? `[${m.matNumber}] ${m.spec}` : `[${m.matNumber}]`,
            rawSpec: m.spec || '',
            profile: m.profile || 'Raw Stock',
            qty: Number(m.qty || 1),
            unit: m.unit || 'pcs',
            unitPrice: Number(m.unitCost || 0),
            unitCost: Number(m.unitCost || 0),
            totalPrice: Number(m.qty || 1) * Number(m.unitCost || 0),
          };
          if (m.profile === 'Bought-out') manualMats.push(matObj);
          else autoMats.push(matObj);
        });

        const partTasks = schedule.tasks.filter((t) =>
          parts.length === 1 ? true : (t.partIndex ?? 0) === pIdx
        );

        const machiningOps = partTasks.map((t) => {
          const refsLabel = t.materialRefs.length > 0 ? t.materialRefs.join(' + ') : 'Material';
          const predLabel = t.predecessors ? ` [After #${t.predecessors}]` : '';
          const instrText = t.instruction ? ` - ${t.instruction}` : '';
          return {
            id: t.matchedOpId || t.id,
            matchedOpId: t.matchedOpId,
            stepNo: t.taskNo,
            procName: t.processName,
            displayOpName: `Step ${t.taskNo}: ${t.processName} [${refsLabel}]`,
            materialRefs: t.materialRefs,
            pieceNote: t.pieceNote,
            durationValue: t.durationValue,
            durationUnit: t.durationUnit,
            predecessors: t.predecessors,
            startHrs: t.startHrs,
            endHrs: t.endHrs,
            instruction: t.instruction,
            notes: `[${refsLabel}] -> ${t.processName} (${durationLabel(t)})${predLabel}${instrText}`,
            quoHr: t.durationHrs,
            estHr: t.durationHrs,
            plannedHours: t.durationHrs,
            setTime: 0,
            hrRate: Number(t.hourlyRate || 1500),
            machineRate: 0,
            machineId: t.machineId || null,
            cost: Math.round(t.durationHrs * Number(t.hourlyRate || 1500)),
          };
        });

        return {
          bIdx: pIdx,
          partId: p.partId || pIdx + 1,
          title: p.partName || `Part ${pIdx + 1}`,
          description: p.description || '',
          drawingNo: p.drawingNo || '',
          partNo: p.partNo || '',
          qty: Number(p.qty || 1),
          isCustomAdjusted: true,
          autoMats,
          manualMats,
          machiningOps,
        };
      });

      await adjustWorkOrderFullBom(workOrder.id, {
        boms: formattedBoms,
        syncRouting: true,
        planScope: 'workflow',
        submittedBy: user?.name || 'Workflow Planner',
      });

      setDirty(false);
      notify('success', 'Workflow plan saved & synced to the workshop schedule.');
      setTimeout(() => navigate('/production/work-orders'), 700);
    } catch (err: any) {
      notify('error', err?.message || 'Failed to save Workflow Plan');
    } finally {
      setSaving(false);
    }
  };

  /* ── LOADING / EMPTY ────────────────────────────────────────────────────── */
  if (loading) {
    return <div className="p-12 text-center text-sm text-muted animate-pulse">Loading project plan...</div>;
  }
  if (!workOrder) {
    return (
      <div className="p-12 text-center space-y-3">
        <p className="text-sm font-bold text-rose-500">Work Order not found.</p>
        <button
          type="button"
          onClick={() => navigate('/production/work-orders')}
          className="px-4 py-2 text-xs font-bold bg-rex-600 text-white rounded"
        >
          Back to Work Orders
        </button>
      </div>
    );
  }
  if (!workOrder.materialPlanned && !workOrder.bomSubmitted && !workOrder.workflowPlanned) {
    return (
      <div className="p-12 max-w-lg mx-auto text-center space-y-4">
        <div className="w-12 h-12 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-500 flex items-center justify-center mx-auto">
          <AlertTriangle size={22} />
        </div>
        <h2 className="text-base font-bold text-primary">Material Planning Required First</h2>
        <p className="text-xs text-secondary leading-relaxed">
          Work Order <strong className="font-mono">{workOrder.orderNo || workOrder.id}</strong> must complete{' '}
          <strong>Material Planning</strong> before Workflow Planning can begin.
        </p>
        <div className="flex items-center justify-center gap-2 pt-2">
          <button
            type="button"
            onClick={() => navigate('/production/work-orders')}
            className="px-4 py-2 text-xs font-semibold border border-theme-subtle rounded text-secondary hover:bg-surface2"
          >
            Back to Work Orders
          </button>
          <button
            type="button"
            onClick={() => navigate(`/production/work-orders/${workOrder.id}/material-plan`)}
            className="px-4 py-2 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded flex items-center gap-1.5"
          >
            <Layers size={13} /> Go to Material Plan
          </button>
        </div>
      </div>
    );
  }

  const isPlanningRoute = workOrder.routingType === 'planning';
  const missingDrawings =
    isPlanningRoute &&
    !workOrder.drawingsUploaded &&
    (!workOrder.attachments || workOrder.attachments.length === 0);

  const COL = { id: 40, name: 230, dur: 90, start: 78, finish: 78, pred: 74, machine: 140, mat: 84 };
  const tableMinWidth = Object.values(COL).reduce((a, b) => a + b, 0);
  const gridHeight = displayRows.length * ROW_H;

  const RibbonGroup: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
    <div className="flex flex-col items-stretch px-3 border-r border-theme-subtle last:border-r-0">
      <div className="flex items-center gap-1 flex-1 py-1.5">{children}</div>
      <div className="text-[10px] text-center text-muted font-medium pb-1 tracking-wide">{label}</div>
    </div>
  );

  const RibbonBtn: React.FC<{
    icon: React.ElementType;
    label: string;
    onClick: () => void;
    disabled?: boolean;
    active?: boolean;
    tone?: 'default' | 'danger' | 'accent';
    title?: string;
  }> = ({ icon: Icon, label, onClick, disabled, active, tone = 'default', title }) => (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title || label}
      className={`flex flex-col items-center justify-center gap-0.5 min-w-[54px] px-2 py-1 rounded text-[10.5px] font-medium transition-colors disabled:opacity-35 disabled:cursor-not-allowed ${
        active
          ? 'bg-blue-500/15 text-blue-700 dark:text-blue-300 ring-1 ring-blue-500/40'
          : tone === 'danger'
          ? 'text-rose-600 dark:text-rose-400 hover:bg-rose-500/10'
          : tone === 'accent'
          ? 'text-blue-700 dark:text-blue-300 hover:bg-blue-500/10'
          : 'text-secondary hover:bg-surface2'
      }`}
    >
      <Icon size={18} />
      <span className="leading-none whitespace-nowrap">{label}</span>
    </button>
  );

  return (
    <div className="flex flex-col gap-2 pb-4 animate-fade-in" style={{ minHeight: 'calc(100vh - 110px)' }}>
      {toastMsg && (
        <div
          className={`fixed top-5 right-5 z-50 px-4 py-3 rounded shadow-xl border text-xs font-bold flex items-center gap-2 ${
            toastMsg.type === 'success'
              ? 'bg-emerald-600 text-white border-emerald-400'
              : 'bg-rose-600 text-white border-rose-400'
          }`}
        >
          <CheckCircle2 size={15} />
          <span>{toastMsg.text}</span>
        </div>
      )}

      {/* ── TITLE BAR ─────────────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-surface border border-theme-subtle rounded px-3 py-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => navigate('/production/work-orders')}
            className="p-1.5 rounded hover:bg-surface2 text-secondary"
            title="Back to Work Orders"
          >
            <ArrowLeft size={16} />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-sm font-bold text-primary truncate">
              <GitBranch size={15} className="text-blue-600 shrink-0" />
              <span className="font-mono">{workOrder.orderNo || workOrder.id}</span>
              <span className="text-muted font-normal">—</span>
              <span className="truncate">{workOrder.customerCompany || workOrder.customerName || 'Customer'}</span>
              {dirty && (
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 border border-amber-500/30">
                  Unsaved changes
                </span>
              )}
            </div>
            <div className="text-[11px] text-muted truncate">
              {workOrder.title || 'Production Workflow'} · Batch {workOrder.jobQty || 1} pcs · Workflow Plan
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => navigate(`/production/work-orders/${workOrder.id}/material-plan`)}
            className="px-3 py-1.5 text-xs font-semibold rounded border border-emerald-500/40 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 flex items-center gap-1.5"
          >
            <Layers size={13} /> Material Plan
          </button>
          <button
            type="button"
            onClick={handleSaveWorkflow}
            disabled={saving}
            className="px-4 py-1.5 text-xs font-bold rounded bg-blue-600 hover:bg-blue-700 text-white flex items-center gap-1.5 disabled:opacity-60"
          >
            <Save size={13} /> {saving ? 'Saving…' : 'Save Workflow Plan'}
          </button>
        </div>
      </div>

      {missingDrawings && (
        <div className="px-3 py-2 rounded bg-amber-500/10 border border-amber-500/30 flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-amber-700 dark:text-amber-300 font-semibold">
            <AlertTriangle size={15} className="shrink-0" />
            Routed to <strong>Planning</strong> — technical drawings have not been uploaded yet.
          </div>
          <button
            type="button"
            onClick={() => navigate('/production/planner')}
            className="px-2.5 py-1 rounded border border-amber-500/40 text-amber-700 dark:text-amber-300 font-bold flex items-center gap-1 shrink-0"
          >
            <FileText size={12} /> Planner Queue
          </button>
        </div>
      )}

      {/* ── RIBBON ────────────────────────────────────────────────────────── */}
      <div className="bg-surface border border-theme-subtle rounded flex flex-wrap items-stretch overflow-x-auto">
        <RibbonGroup label="Insert">
          <RibbonBtn icon={Plus} label="Add Task" tone="accent" onClick={() => addTask()} />
          <RibbonBtn
            icon={Rows3}
            label="Insert Below"
            disabled={selectedIdx < 0}
            onClick={() => addTask(selectedIdx)}
          />
        </RibbonGroup>

        <RibbonGroup label="Tasks">
          <RibbonBtn
            icon={ArrowUp}
            label="Move Up"
            disabled={selectedIdx <= 0}
            onClick={() => moveTask(selectedIdx, -1)}
          />
          <RibbonBtn
            icon={ArrowDown}
            label="Move Down"
            disabled={selectedIdx < 0 || selectedIdx >= tasks.length - 1}
            onClick={() => moveTask(selectedIdx, 1)}
          />
          <RibbonBtn
            icon={Trash2}
            label="Delete"
            tone="danger"
            disabled={selectedIdx < 0 || tasks.length <= 1}
            onClick={() => removeTask(selectedIdx)}
          />
        </RibbonGroup>

        <RibbonGroup label="Schedule">
          <RibbonBtn
            icon={Link2}
            label="Link Prev."
            title="Finish-to-Start: run after the previous task"
            disabled={selectedIdx <= 0}
            onClick={linkToPrevious}
          />
          <RibbonBtn
            icon={Unlink2}
            label="Unlink"
            title="Remove predecessors (starts at project start)"
            disabled={selectedIdx < 0}
            onClick={unlinkSelected}
          />
          <RibbonBtn
            icon={GitBranch}
            label="Parallel"
            title="Run in parallel with previous task (same predecessors)"
            disabled={selectedIdx <= 0}
            onClick={parallelWithPrevious}
          />
        </RibbonGroup>

        <RibbonGroup label="Timescale (Time)">
          <RibbonBtn
            icon={Clock}
            label="Hours"
            title="Show job timeline by hour & 30-min intervals"
            active={zoomMode === 'hours'}
            onClick={() => setZoomMode('hours')}
          />
          <RibbonBtn
            icon={Timer}
            label="15-Min"
            title="Detailed 15-minute job timeline scale"
            active={zoomMode === 'detailed'}
            onClick={() => setZoomMode('detailed')}
          />
          <RibbonBtn icon={ZoomIn} label="Zoom In" onClick={() => setPxPerHour((p) => Math.min(260, p + 24))} />
          <RibbonBtn icon={ZoomOut} label="Zoom Out" onClick={() => setPxPerHour((p) => Math.max(48, p - 24))} />
        </RibbonGroup>

        <RibbonGroup label="Format">
          <RibbonBtn
            icon={Flame}
            label="Critical Path"
            active={showCritical}
            onClick={() => setShowCritical((v) => !v)}
          />
          <RibbonBtn icon={Info} label="Slack" active={showSlack} onClick={() => setShowSlack((v) => !v)} />
          <RibbonBtn icon={FileText} label="Labels" active={showLabels} onClick={() => setShowLabels((v) => !v)} />
        </RibbonGroup>

        <RibbonGroup label="Quotation Hours">
          <RibbonBtn
            icon={Sparkles}
            label={quotedTasksPreview.length ? `Sync (${quotedTasksPreview.length})` : 'Sync Quote'}
            tone="accent"
            disabled={quotedTasksPreview.length === 0}
            title={
              quotedTasksPreview.length
                ? `Auto-load ${quotedTasksPreview.length} quoted operations (${quotedHours.toFixed(2)} h) in sequence`
                : 'No quoted machine hours found in linked Quotation'
            }
            onClick={handleLoadQuotedSequence}
          />
          <div className="flex flex-col gap-0.5 pl-1.5 text-[10.5px] font-mono">
            <div className="text-muted">
              Job Span: <strong className="text-primary">{formatDurationReadable(schedule.span)}</strong>
            </div>
            <div className="text-muted">
              Quoted: <strong className="text-emerald-600 dark:text-emerald-400">{quotedHours.toFixed(2)} h</strong>
            </div>
          </div>
        </RibbonGroup>
      </div>

      {autoLoadedBanner && (
        <div className="px-3 py-1.5 rounded bg-blue-500/10 border border-blue-500/30 flex items-center justify-between gap-2 text-[11px] text-blue-700 dark:text-blue-300">
          <span className="flex items-center gap-1.5 font-semibold">
            <Sparkles size={13} className="shrink-0" />
            {autoLoadedBanner}
          </span>
          <button
            type="button"
            onClick={() => setAutoLoadedBanner(null)}
            className="text-[10px] underline opacity-80 hover:opacity-100"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* ── MATERIAL LINKS STRIP ─────────────────────────────────────────── */}
      <div className="bg-surface border border-theme-subtle rounded px-3 py-2 flex flex-wrap items-center gap-2 text-[11px]">
        <span className="font-bold text-muted uppercase tracking-wide flex items-center gap-1">
          <Package size={12} className="text-emerald-600" /> Materials &amp; workflow links
        </span>
        {allMaterials.length === 0 ? (
          <span className="text-amber-600 dark:text-amber-400 font-semibold">
            No materials planned yet — tasks cannot reference a material.
          </span>
        ) : (
          allMaterials.map((m: any) => {
            const steps = matLinks.usage[m.matNumber] || [];
            return (
              <span
                key={m.matNumber}
                title={steps.length ? `Used by steps ${steps.join(', ')}` : 'Not used by any workflow step'}
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border ${
                  steps.length
                    ? 'bg-blue-500/10 border-blue-500/30 text-blue-800 dark:text-blue-200'
                    : 'bg-amber-500/10 border-amber-500/40 text-amber-800 dark:text-amber-200'
                }`}
              >
                <strong className="font-mono">{m.matNumber}</strong>
                <span className="max-w-[150px] truncate">{m.material}</span>
                <span className="font-mono opacity-80">
                  {steps.length ? `→ #${steps.join(', #')}` : '→ unused'}
                </span>
              </span>
            );
          })
        )}
        <button
          type="button"
          onClick={() => navigate(`/production/work-orders/${workOrder.id}/material-plan`)}
          className="ml-auto px-2 py-0.5 rounded border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 font-semibold hover:bg-emerald-500/10"
        >
          Edit materials
        </button>
      </div>

      {/* ── PLAN: TASK TABLE | SPLITTER | GANTT CHART ─────────────────────── */}
      <div
        className="bg-surface border border-theme-subtle rounded overflow-hidden flex-1 flex flex-col"
        style={{ minHeight: 260 }}
      >
        <div className="flex-1 overflow-y-auto overflow-x-hidden" style={{ maxHeight: 'calc(100vh - 430px)', minHeight: 240 }}>
          <div className="flex items-stretch" style={{ minHeight: HEADER_H + gridHeight }}>
            {/* LEFT: ENTRY TABLE */}
            <div
              className="shrink-0 overflow-x-auto bg-surface border-r border-theme-subtle"
              style={{ width: tableWidth }}
            >
              <div style={{ minWidth: tableMinWidth }}>
                {/* header */}
                <div
                  className="sticky top-0 z-20 flex items-end bg-gradient-to-b from-surface to-surface2 border-b border-theme-subtle text-[11px] font-bold text-secondary"
                  style={{ height: HEADER_H }}
                >
                  <div style={{ width: COL.id }} className="px-2 pb-1.5 text-center border-r border-theme-subtle/60">ID</div>
                  <div style={{ width: COL.name }} className="px-2 pb-1.5 border-r border-theme-subtle/60">Task Name</div>
                  <div style={{ width: COL.dur }} className="px-2 pb-1.5 border-r border-theme-subtle/60">Duration</div>
                  <div style={{ width: COL.start }} className="px-2 pb-1.5 border-r border-theme-subtle/60">Start (Time)</div>
                  <div style={{ width: COL.finish }} className="px-2 pb-1.5 border-r border-theme-subtle/60">Finish (Time)</div>
                  <div style={{ width: COL.pred }} className="px-2 pb-1.5 border-r border-theme-subtle/60">Predecessors</div>
                  <div style={{ width: COL.machine }} className="px-2 pb-1.5 border-r border-theme-subtle/60">Resource (Machine)</div>
                  <div style={{ width: COL.mat }} className="px-2 pb-1.5">Material</div>
                </div>

                {displayRows.map((row, rIdx) => {
                  if (row.kind === 'summary') {
                    return (
                      <div
                        key={row.key}
                        style={{ height: ROW_H }}
                        className="flex items-center bg-surface2/70 border-b border-theme-subtle/60 text-xs font-extrabold text-primary"
                      >
                        <div style={{ width: COL.id }} className="text-center text-muted">
                          <ChevronDown size={13} className="inline" />
                        </div>
                        <div className="px-2 truncate">{row.name}</div>
                        <div className="ml-auto pr-3 text-[10.5px] font-mono font-semibold text-muted">
                          {(row.end - row.start).toFixed(1)} h
                        </div>
                      </div>
                    );
                  }

                  const t = row.task;
                  const idx = t.taskNo - 1;
                  const sel = t.id === selectedTaskId;
                  const crit = showCritical && t.isCritical;
                  return (
                    <div
                      key={row.key}
                      onClick={() => setSelectedTaskId(t.id)}
                      style={{ height: ROW_H }}
                      className={`flex items-center border-b border-theme-subtle/50 text-xs cursor-default ${
                        sel ? 'bg-blue-500/10' : rIdx % 2 ? 'bg-surface2/20' : ''
                      } hover:bg-blue-500/5`}
                    >
                      <div
                        style={{ width: COL.id }}
                        className={`text-center font-mono font-bold border-r border-theme-subtle/40 h-full flex items-center justify-center ${
                          crit ? 'text-rose-600' : 'text-secondary'
                        }`}
                      >
                        {t.taskNo}
                      </div>

                      <div style={{ width: COL.name }} className="px-1 border-r border-theme-subtle/40 h-full flex items-center">
                        <OperationAutocomplete
                          value={t.processName}
                          options={processCatalog}
                          onChange={(val, rate) =>
                            updateTask(idx, {
                              processName: val,
                              ...(rate !== undefined ? { hourlyRate: rate } : {}),
                            })
                          }
                        />
                      </div>

                      <div style={{ width: COL.dur }} className="px-1 border-r border-theme-subtle/40 h-full flex items-center gap-0.5">
                        <input
                          type="number"
                          min={1}
                          step="any"
                          value={t.durationValue}
                          onChange={(e) => updateTask(idx, { durationValue: Math.max(0.1, Number(e.target.value)) })}
                          className="w-12 px-1 py-0.5 text-right font-mono bg-transparent border border-transparent focus:border-blue-500 focus:bg-surface rounded-sm outline-none text-primary"
                        />
                        <button
                          type="button"
                          title="Toggle mins / hrs"
                          onClick={(e) => {
                            e.stopPropagation();
                            updateTask(
                              idx,
                              t.durationUnit === 'mins'
                                ? { durationUnit: 'hrs', durationValue: Number((t.durationValue / 60).toFixed(2)) }
                                : { durationUnit: 'mins', durationValue: Math.round(t.durationValue * 60) }
                            );
                          }}
                          className="px-1 py-0.5 font-mono text-[10.5px] text-blue-700 dark:text-blue-300 hover:bg-blue-500/10 rounded"
                        >
                          {t.durationUnit === 'mins' ? 'mins' : 'hrs'}
                        </button>
                      </div>

                      <div style={{ width: COL.start }} className="px-2 font-mono text-[11px] text-secondary border-r border-theme-subtle/40 h-full flex items-center whitespace-nowrap">
                        {stampLabel(t.startHrs, false)}
                      </div>
                      <div style={{ width: COL.finish }} className="px-2 font-mono text-[11px] text-secondary border-r border-theme-subtle/40 h-full flex items-center whitespace-nowrap">
                        {stampLabel(t.endHrs, true)}
                      </div>

                      <div style={{ width: COL.pred }} className="px-1 border-r border-theme-subtle/40 h-full flex items-center">
                        <input
                          value={t.predecessors}
                          onChange={(e) => updateTask(idx, { predecessors: e.target.value })}
                          placeholder="—"
                          title="Predecessor task IDs, e.g. 1 or 1,2 (Finish-to-Start)"
                          className="w-full px-1.5 py-0.5 text-center font-mono bg-transparent border border-transparent focus:border-blue-500 focus:bg-surface rounded-sm outline-none text-primary"
                        />
                      </div>

                      <div style={{ width: COL.machine }} className="px-1 border-r border-theme-subtle/40 h-full flex items-center">
                        <select
                          value={t.machineId}
                          onChange={(e) => {
                            const m = machineries.find((x) => String(x.id) === e.target.value);
                            updateTask(idx, { machineId: e.target.value, machineName: m?.name || '' });
                          }}
                          className="w-full px-1 py-0.5 bg-transparent border border-transparent hover:border-theme-subtle focus:border-blue-500 rounded-sm outline-none text-secondary"
                        >
                          <option value="">— Unassigned —</option>
                          {machineries.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div style={{ width: COL.mat }} className="px-1 h-full flex items-center">
                        <select
                          value={t.materialRefs.find((r) => matLinks.valid.has(r)) || ''}
                          title={
                            t.materialRefs.length
                              ? `Materials: ${t.materialRefs.join(' + ')}`
                              : 'No material linked to this step'
                          }
                          onChange={(e) => updateTask(idx, { materialRefs: e.target.value ? [e.target.value] : [] })}
                          className={`w-full px-1 py-0.5 border rounded-sm outline-none font-mono ${
                            t.materialRefs.some((r) => matLinks.valid.has(r))
                              ? 'bg-transparent border-transparent hover:border-theme-subtle focus:border-blue-500 text-secondary'
                              : 'bg-amber-500/10 border-amber-500/50 text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          <option value="">⚠ none</option>
                          {allMaterials.map((m) => (
                            <option key={m.matNumber} value={m.matNumber}>
                              {m.matNumber}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  );
                })}

                <div
                  onClick={() => addTask()}
                  style={{ height: ROW_H }}
                  className="flex items-center px-3 text-xs text-muted hover:text-blue-600 hover:bg-blue-500/5 cursor-pointer border-b border-theme-subtle/40"
                >
                  <Plus size={13} className="mr-1.5" /> Click to add a new task…
                </div>
              </div>
            </div>

            {/* SPLITTER */}
            <div
              onMouseDown={startSplit}
              className="w-1.5 shrink-0 cursor-col-resize bg-theme-subtle/50 hover:bg-blue-500/60 transition-colors"
              title="Drag to resize"
            />

            {/* RIGHT: GANTT */}
            <div className="flex-1 overflow-x-auto bg-surface" style={{ minWidth: 0 }}>
              <div style={{ width: timelineWidth, minWidth: '100%' }} className="relative">
                {/* two-tier job-time timescale (no calendar dates) */}
                <div
                  className="sticky top-0 z-20 bg-gradient-to-b from-surface to-surface2 border-b border-theme-subtle select-none"
                  style={{ height: HEADER_H }}
                >
                  <div className="flex" style={{ height: HEADER_H / 2 }}>
                    {zoomMode === 'detailed'
                      ? Array.from({ length: totalTimelineHours }).map((_, h) => (
                          <div
                            key={h}
                            style={{ width: px }}
                            className="shrink-0 px-2 flex items-center text-[11px] font-bold font-mono text-secondary border-r border-theme-subtle border-b border-theme-subtle/60 truncate"
                          >
                            {formatJobTime(h)} – {formatJobTime(h + 1)}
                          </div>
                        ))
                      : Array.from({ length: Math.ceil(totalTimelineHours / blockHours) }).map((_, blkIdx) => {
                          const startH = blkIdx * blockHours;
                          const spanH = Math.min(blockHours, totalTimelineHours - startH);
                          return (
                            <div
                              key={blkIdx}
                              style={{ width: spanH * px }}
                              className="shrink-0 px-2 flex items-center text-[11px] font-bold font-mono text-secondary border-r border-theme-subtle border-b border-theme-subtle/60 truncate"
                            >
                              Job Time: {formatJobTime(startH)} – {formatJobTime(startH + spanH)}
                            </div>
                          );
                        })}
                  </div>
                  <div className="flex" style={{ height: HEADER_H / 2 }}>
                    {zoomMode === 'detailed'
                      ? Array.from({ length: totalTimelineHours * subSlicesPerHour }).map((_, sliceIdx) => {
                          const mins = (sliceIdx % subSlicesPerHour) * (60 / subSlicesPerHour);
                          const isHourEnd = sliceIdx % subSlicesPerHour === subSlicesPerHour - 1;
                          return (
                            <div
                              key={sliceIdx}
                              style={{ width: px / subSlicesPerHour }}
                              className={`shrink-0 flex items-center justify-center text-[10px] font-mono text-muted border-r ${
                                isHourEnd ? 'border-theme-subtle font-semibold' : 'border-theme-subtle/35'
                              }`}
                            >
                              :{String(mins).padStart(2, '0')}
                            </div>
                          );
                        })
                      : Array.from({ length: totalTimelineHours }).map((_, h) => (
                          <div
                            key={h}
                            style={{ width: px }}
                            className={`shrink-0 flex items-center justify-center text-[10px] font-mono text-muted border-r ${
                              (h + 1) % blockHours === 0 ? 'border-theme-subtle font-semibold' : 'border-theme-subtle/40'
                            }`}
                          >
                            {formatJobTime(h)}
                          </div>
                        ))}
                  </div>
                </div>

                {/* chart body */}
                <div className="relative" style={{ height: gridHeight }}>
                  {/* gridlines */}
                  <div className="absolute inset-0 flex pointer-events-none">
                    {zoomMode === 'detailed'
                      ? Array.from({ length: totalTimelineHours * subSlicesPerHour }).map((_, sliceIdx) => (
                          <div
                            key={sliceIdx}
                            style={{ width: px / subSlicesPerHour }}
                            className={`shrink-0 h-full border-r ${
                              sliceIdx % subSlicesPerHour === subSlicesPerHour - 1 ? 'border-theme-subtle/70' : 'border-theme-subtle/25'
                            }`}
                          />
                        ))
                      : Array.from({ length: totalTimelineHours }).map((_, h) => (
                          <div
                            key={h}
                            style={{ width: px }}
                            className={`shrink-0 h-full border-r ${
                              (h + 1) % blockHours === 0 ? 'border-theme-subtle' : 'border-theme-subtle/30'
                            }`}
                          />
                        ))}
                  </div>

                  {/* row stripes */}
                  {displayRows.map((r, i) => (
                    <div
                      key={r.key}
                      onClick={() => r.kind === 'task' && setSelectedTaskId(r.task.id)}
                      style={{ top: i * ROW_H, height: ROW_H }}
                      className={`absolute left-0 right-0 border-b border-theme-subtle/40 ${
                        r.kind === 'summary'
                          ? 'bg-surface2/40'
                          : r.task.id === selectedTaskId
                          ? 'bg-blue-500/10'
                          : i % 2
                          ? 'bg-surface2/15'
                          : ''
                      }`}
                    />
                  ))}

                  {/* dependency links */}
                  <svg className="absolute inset-0 pointer-events-none" width={timelineWidth} height={gridHeight}>
                    <defs>
                      <marker id="wf-arrow" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto">
                        <path d="M0,0 L7,3.5 L0,7 Z" fill="#475569" />
                      </marker>
                      <marker id="wf-arrow-crit" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto">
                        <path d="M0,0 L7,3.5 L0,7 Z" fill="#dc2626" />
                      </marker>
                    </defs>
                    {schedule.tasks.map((task) =>
                      task.predNos.map((pNo) => {
                        const pred = schedule.tasks[pNo - 1];
                        const r1 = rowIndexByTaskNo[pNo];
                        const r2 = rowIndexByTaskNo[task.taskNo];
                        if (!pred || r1 === undefined || r2 === undefined) return null;
                        const x1 = pred.endHrs * px;
                        const y1 = r1 * ROW_H + ROW_H / 2;
                        const x2 = task.startHrs * px;
                        const y2 = r2 * ROW_H + ROW_H / 2;
                        const crit = showCritical && pred.isCritical && task.isCritical && Math.abs(pred.endHrs - task.startHrs) < 0.01;
                        const d =
                          x2 >= x1 + 10
                            ? `M ${x1} ${y1} H ${x1 + 6} V ${y2} H ${x2 - 1}`
                            : `M ${x1} ${y1} H ${x1 + 8} V ${(y1 + y2) / 2} H ${x2 - 8} V ${y2} H ${x2 - 1}`;
                        return (
                          <path
                            key={`${pNo}-${task.taskNo}`}
                            d={d}
                            fill="none"
                            stroke={crit ? '#dc2626' : '#475569'}
                            strokeWidth="1.25"
                            markerEnd={crit ? 'url(#wf-arrow-crit)' : 'url(#wf-arrow)'}
                          />
                        );
                      })
                    )}
                  </svg>

                  {/* bars */}
                  {displayRows.map((r, i) => {
                    const top = i * ROW_H + (ROW_H - BAR_H) / 2;
                    if (r.kind === 'summary') {
                      const left = r.start * px;
                      const width = Math.max(10, (r.end - r.start) * px);
                      return (
                        <div key={r.key} className="absolute" style={{ left, top: top + 3, width, height: BAR_H - 6 }}>
                          <div className="absolute inset-x-0 top-0 h-2 bg-slate-800 dark:bg-slate-300 rounded-[1px]" />
                          <div
                            className="absolute left-0 top-0 w-0 h-0"
                            style={{ borderLeft: '5px solid transparent', borderRight: '5px solid transparent', borderTop: '7px solid #1e293b', transform: 'translateY(6px)' }}
                          />
                          <div
                            className="absolute right-0 top-0 w-0 h-0"
                            style={{ borderLeft: '5px solid transparent', borderRight: '5px solid transparent', borderTop: '7px solid #1e293b', transform: 'translateY(6px)' }}
                          />
                        </div>
                      );
                    }

                    const t = r.task;
                    const left = t.startHrs * px;
                    const width = Math.max(10, t.durationHrs * px);
                    const crit = showCritical && t.isCritical;
                    const sel = t.id === selectedTaskId;
                    const opColor = getOperationColor(t.processName);
                    const machine = t.machineName || machineries.find((m) => String(m.id) === t.machineId)?.name || '';
                    return (
                      <React.Fragment key={r.key}>
                        {showSlack && t.slackHrs > 0.01 && (
                          <div
                            className="absolute border-t-2 border-dashed border-slate-400/70"
                            style={{ left: left + width, top: top + BAR_H / 2, width: t.slackHrs * px }}
                            title={`Slack: ${t.slackHrs.toFixed(2)} h`}
                          />
                        )}
                        <div
                          onClick={() => setSelectedTaskId(t.id)}
                          title={`${t.taskNo}. ${t.processName}${crit ? ' (Critical Path)' : ''}\n${durationLabel(t)}\n${stampLabel(t.startHrs, false)} → ${stampLabel(t.endHrs, true)}${machine ? `\n${machine}` : ''}`}
                          className={`absolute rounded-[3px] cursor-pointer shadow-sm ${opColor.bar} ${
                            sel
                              ? 'ring-2 ring-offset-1 ring-amber-400'
                              : crit
                              ? 'ring-2 ring-rose-500/80'
                              : ''
                          }`}
                          style={{ left, top, width, height: BAR_H }}
                        >
                          <div className="h-full overflow-hidden px-1.5 flex items-center text-[10px] font-semibold text-white whitespace-nowrap">
                            {width > 70 && t.processName}
                          </div>
                          <div
                            onMouseDown={(e) => startBarResize(e, t)}
                            className="absolute right-0 top-0 h-full w-1.5 cursor-ew-resize hover:bg-white/50 rounded-r-[3px]"
                            title="Drag to change duration"
                          />
                        </div>
                        {showLabels && (
                          <div
                            className="absolute whitespace-nowrap text-[10.5px] text-secondary pointer-events-none"
                            style={{
                              left: left + width + 6 + (showSlack ? t.slackHrs * px : 0),
                              top: top,
                              height: BAR_H,
                              display: 'flex',
                              alignItems: 'center',
                            }}
                          >
                            {width <= 70 ? `${t.processName} · ` : ''}
                            {machine || 'Unassigned'}
                          </div>
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ── TASK INFORMATION PANEL ────────────────────────────────────────── */}
        <div className="border-t border-theme-subtle bg-surface2/40">
          <button
            type="button"
            onClick={() => setDetailsOpen((v) => !v)}
            className="w-full flex items-center justify-between px-3 py-1.5 text-[11px] font-bold text-secondary hover:bg-surface2"
          >
            <span className="flex items-center gap-2">
              <Info size={13} className="text-blue-600" />
              Task Information
              {selectedTask && (
                <span className="font-mono text-primary">
                  #{selectedTask.taskNo} · {selectedTask.processName}
                  {showCritical && selectedTask.isCritical && (
                    <span className="ml-2 px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-600 border border-rose-500/30">Critical</span>
                  )}
                </span>
              )}
            </span>
            {detailsOpen ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
          </button>

          {detailsOpen && selectedTask && (
            <div className="px-3 pb-3 grid grid-cols-1 lg:grid-cols-12 gap-3 text-xs">
              <div className="lg:col-span-4 space-y-1">
                <div className="text-[10.5px] font-bold text-muted uppercase tracking-wide">Work Instruction</div>
                <textarea
                  rows={3}
                  value={selectedTask.instruction}
                  onChange={(e) => updateTask(selectedIdx, { instruction: e.target.value })}
                  placeholder="Tolerance, tooling, setup notes…"
                  className="w-full px-2 py-1.5 bg-surface border border-theme-subtle rounded outline-none focus:border-blue-500 text-primary resize-none"
                />
              </div>

              <div className="lg:col-span-4 space-y-1">
                <div className="text-[10.5px] font-bold text-muted uppercase tracking-wide">
                  Materials Used in this Task
                </div>
                <div className="flex flex-wrap gap-1.5 max-h-[78px] overflow-y-auto">
                  {allMaterials.length === 0 ? (
                    <span className="text-muted italic">No materials planned — open Material Plan first.</span>
                  ) : (
                    allMaterials.map((m) => {
                      const on = selectedTask.materialRefs.includes(m.matNumber);
                      return (
                        <button
                          key={m.matNumber}
                          type="button"
                          onClick={() => toggleMatRef(selectedIdx, m.matNumber)}
                          title={`${m.material} (${m.qty} ${m.unit})`}
                          className={`px-2 py-1 rounded border font-mono text-[11px] flex items-center gap-1 ${
                            on
                              ? 'bg-blue-600 text-white border-blue-600'
                              : 'bg-surface border-theme-subtle text-secondary hover:border-blue-500'
                          }`}
                        >
                          <Package size={11} />
                          {m.matNumber}
                          <span className="max-w-[110px] truncate font-sans opacity-90">{m.material}</span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="lg:col-span-4 grid grid-cols-2 gap-2">
                <div>
                  <div className="text-[10.5px] font-bold text-muted uppercase tracking-wide">Rate / hr</div>
                  <input
                    type="number"
                    value={selectedTask.hourlyRate}
                    onChange={(e) => updateTask(selectedIdx, { hourlyRate: Number(e.target.value) })}
                    className="w-full px-2 py-1 bg-surface border border-theme-subtle rounded font-mono text-right outline-none focus:border-blue-500 text-primary"
                  />
                </div>
                <div>
                  <div className="text-[10.5px] font-bold text-muted uppercase tracking-wide">Slack</div>
                  <div className="px-2 py-1 bg-surface border border-theme-subtle rounded font-mono text-right text-primary">
                    {selectedTask.slackHrs.toFixed(2)} h
                  </div>
                </div>
                <div>
                  <div className="text-[10.5px] font-bold text-muted uppercase tracking-wide">Start</div>
                  <div className="px-2 py-1 bg-surface border border-theme-subtle rounded font-mono text-primary">
                    {stampLabel(selectedTask.startHrs, false)}
                  </div>
                </div>
                <div>
                  <div className="text-[10.5px] font-bold text-muted uppercase tracking-wide">Finish</div>
                  <div className="px-2 py-1 bg-surface border border-theme-subtle rounded font-mono text-primary">
                    {stampLabel(selectedTask.endHrs, true)}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* ── STATUS BAR ────────────────────────────────────────────────────── */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 px-3 py-1.5 border-t border-theme-subtle bg-slate-800 text-slate-100 text-[11px] font-mono">
          <span>Tasks: <strong>{schedule.tasks.length}</strong></span>
          <span>Total Work Time: <strong>{formatDurationReadable(schedule.work)} ({schedule.work.toFixed(2)} h)</strong></span>
          <span>
            Job Span: <strong>{formatDurationReadable(schedule.span)}</strong>
          </span>
          <span className="text-red-300">Critical Tasks: <strong>{schedule.criticalCount}</strong></span>
          <span className={matLinks.unlinked > 0 ? 'text-amber-300' : 'text-emerald-300'}>
            Tasks without material: <strong>{matLinks.unlinked}</strong>
          </span>
          <span>
            Finish Time: <strong>{stampLabel(schedule.span, true)}</strong>
          </span>
          {quotedHours > 0 && (
            <span className={schedule.work > quotedHours ? 'text-amber-300' : 'text-emerald-300'}>
              Quoted: <strong>{quotedHours.toFixed(1)} h</strong>
              {schedule.work > quotedHours ? ' (over quote)' : ' (within quote)'}
            </span>
          )}
          <span className="ml-auto text-slate-400 hidden md:inline">
            Tip: drag a bar's right edge to change duration · drag the divider to resize the table
          </span>
        </div>
      </div>
    </div>
  );
};
