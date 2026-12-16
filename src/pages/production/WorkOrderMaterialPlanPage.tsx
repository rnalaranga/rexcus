import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  Plus,
  Trash2,
  CheckCircle2,
  GitBranch,
  AlertTriangle,
  Layers,
  FileText,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Save,
  Copy,
  Info,
  Link2,
  Link2Off,
  RefreshCw,
  ShoppingCart,
  PanelRightClose,
  PanelRightOpen,
  Search,
  Package,
} from 'lucide-react';
import {
  fetchWorkOrderById,
  fetchWorkOrders,
  fetchQuotations,
  fetchInventory,
  createInventoryItem,
  adjustWorkOrderFullBom,
  fetchWorkOrderMaterialReservations,
  createMRForShortage,
} from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { useDialog } from '@/components/ui/DialogProvider';

/* ────────────────────────────────────────────────────────────────────────────
 * TYPES
 * ──────────────────────────────────────────────────────────────────────────── */
interface PlanMaterial {
  id: string;
  matNumber: string; // number as stored in the saved BOM (used only to resolve workflow links)
  itemId: string;
  material: string;
  spec: string;
  profile: string;
  qty: number;
  unit: string;
  unitCost: number;
  storesStatus?: string;
  storesConfirmedBy?: string;
  storesConfirmedAt?: string;
  mrId?: string;
  mrNo?: string;
  mrQty?: number;
}

interface PlanPart {
  key: string;
  partId: string | number;
  partName: string;
  description: string;
  drawingNo: string;
  partNo: string;
  qty: number;
  materials: PlanMaterial[];
  rawOps: any[]; // workflow operations saved inside the BOM (kept intact on save)
}

interface QuotedPart {
  partName: string;
  materials: PlanMaterial[];
}

interface FlatRow {
  part: PlanPart;
  pIdx: number;
  mat: PlanMaterial;
  mIdx: number;
  matNo: string;
}

const ROW_H = 36;
const HEADER_H = 34;
const PROFILE_OPTIONS = ['Raw Stock', 'Round Bar', 'Plate / Sheet', 'Hollow / Tube', 'Bought-out'];
const MAT_REF_RE = /^Mat #\d+$/i;

const uid = (p: string) => `${p}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

/* ────────────────────────────────────────────────────────────────────────────
 * SMALL UI PIECES
 * ──────────────────────────────────────────────────────────────────────────── */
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
  tone?: 'default' | 'danger' | 'accent' | 'good';
  title?: string;
}> = ({ icon: Icon, label, onClick, disabled, active, tone = 'default', title }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    title={title || label}
    className={`flex flex-col items-center justify-center gap-0.5 min-w-[56px] px-2 py-1 rounded text-[10.5px] font-medium transition-colors disabled:opacity-35 disabled:cursor-not-allowed ${
      active
        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-500/40'
        : tone === 'danger'
        ? 'text-rose-600 dark:text-rose-400 hover:bg-rose-500/10'
        : tone === 'accent'
        ? 'text-blue-700 dark:text-blue-300 hover:bg-blue-500/10'
        : tone === 'good'
        ? 'text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10'
        : 'text-secondary hover:bg-surface2'
    }`}
  >
    <Icon size={18} />
    <span className="leading-none whitespace-nowrap">{label}</span>
  </button>
);

const MaterialCombo: React.FC<{
  value: string;
  inventory: any[];
  onText: (t: string) => void;
  onSelect: (item: any) => void;
  onCreate: (name: string) => Promise<void>;
}> = ({ value, inventory, onText, onSelect, onCreate }) => {
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const [creating, setCreating] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  const filtered = useMemo(() => {
    const q = (value || '').trim().toLowerCase();
    const src = !q
      ? inventory
      : inventory.filter(
          (it) =>
            (it.name || '').toLowerCase().includes(q) ||
            (it.sku || '').toLowerCase().includes(q) ||
            (it.category || '').toLowerCase().includes(q)
        );
    return src.slice(0, 12);
  }, [value, inventory]);

  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);

  const rect = open ? wrapRef.current?.getBoundingClientRect() : undefined;
  const canCreate =
    value.trim().length > 1 &&
    !inventory.some((it) => (it.name || '').trim().toLowerCase() === value.trim().toLowerCase());

  return (
    <div ref={wrapRef} className="relative w-full">
      <Search size={12} className="absolute left-1.5 top-1/2 -translate-y-1/2 text-muted pointer-events-none" />
      <input
        value={value}
        autoComplete="off"
        placeholder="Search inventory or type material…"
        onChange={(e) => {
          onText(e.target.value);
          setHi(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (!open) return;
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setHi((p) => (filtered.length ? (p + 1) % filtered.length : 0));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setHi((p) => (filtered.length ? (p - 1 + filtered.length) % filtered.length : 0));
          } else if (e.key === 'Enter' && filtered[hi]) {
            e.preventDefault();
            onSelect(filtered[hi]);
            setOpen(false);
          } else if (e.key === 'Escape') {
            setOpen(false);
          }
        }}
        className="w-full pl-6 pr-1.5 py-0.5 bg-transparent border border-transparent hover:border-theme-subtle focus:border-emerald-500 focus:bg-surface rounded-sm outline-none font-semibold text-primary"
      />
      {open &&
        rect &&
        (filtered.length > 0 || canCreate) &&
        createPortal(
          <div
            style={{ top: rect.bottom + 2, left: rect.left, width: Math.max(rect.width, 360) }}
            className="fixed z-[99999] bg-surface border border-theme-subtle shadow-2xl rounded py-1 max-h-64 overflow-y-auto"
          >
            {filtered.length > 0 && (
              <div className="px-3 py-1 text-[10px] font-mono uppercase tracking-wider text-muted border-b border-theme-subtle/60 flex justify-between">
                <span>Inventory Material</span>
                <span>On Hand</span>
              </div>
            )}
            {filtered.map((item, idx) => {
              const stock = Number(item.quantity ?? item.stock ?? 0);
              return (
                <div
                  key={item.id || idx}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    onSelect(item);
                    setOpen(false);
                  }}
                  onMouseEnter={() => setHi(idx)}
                  className={`px-3 py-1.5 text-xs cursor-pointer flex items-center justify-between gap-3 ${
                    idx === hi ? 'bg-emerald-500/10' : 'hover:bg-surface2/70'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-bold text-primary truncate">{item.name}</div>
                    <div className="text-[10px] text-muted font-mono truncate">
                      {item.sku && `SKU ${item.sku}`} {item.category && `· ${item.category}`}
                    </div>
                  </div>
                  <span
                    className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded border shrink-0 ${
                      stock > 0
                        ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25'
                        : 'bg-surface2 text-muted border-theme-subtle'
                    }`}
                  >
                    {stock} {item.unit || 'pcs'}
                  </span>
                </div>
              );
            })}
            {canCreate && (
              <div
                onMouseDown={async (e) => {
                  e.preventDefault();
                  if (creating) return;
                  setCreating(true);
                  try {
                    await onCreate(value.trim());
                    setOpen(false);
                  } finally {
                    setCreating(false);
                  }
                }}
                className="mx-1.5 mt-1 px-3 py-1.5 text-xs cursor-pointer rounded bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 font-bold flex items-center gap-2"
              >
                <Plus size={12} />
                {creating ? 'Adding to inventory…' : `Add "${value.trim()}" as new inventory material`}
              </div>
            )}
          </div>,
          document.body
        )}
    </div>
  );
};

/* ────────────────────────────────────────────────────────────────────────────
 * PAGE
 * ──────────────────────────────────────────────────────────────────────────── */
export const WorkOrderMaterialPlanPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const { showConfirm } = useDialog();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [toastMsg, setToastMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [workOrder, setWorkOrder] = useState<any>(null);
  const [quotations, setQuotations] = useState<any[]>([]);
  const [inventory, setInventory] = useState<any[]>([]);
  const [reservations, setReservations] = useState<{
    byItemId: Record<string, { totalReserved: number; workOrders: any[] }>;
    byMaterialName: Record<string, { totalReserved: number; workOrders: any[] }>;
  }>({ byItemId: {}, byMaterialName: {} });

  const [parts, setParts] = useState<PlanPart[]>([]);
  const [loadedNumToId, setLoadedNumToId] = useState<Record<string, string>>({});
  const [selectedMatId, setSelectedMatId] = useState<string | null>(null);
  const [collapsedParts, setCollapsedParts] = useState<Record<string, boolean>>({});
  const [newMatModalOpen, setNewMatModalOpen] = useState(false);
  const [newMatSaving, setNewMatSaving] = useState(false);
  const [newMatForm, setNewMatForm] = useState({
    name: '',
    sku: '',
    category: 'Raw Material',
    profile: 'Raw Stock',
    unit: 'pcs',
    unitCost: 0,
    spec: '',
    qty: 1,
  });
  const [showQuoted, setShowQuoted] = useState(true);
  const [detailsOpen, setDetailsOpen] = useState(true);
  const [raisingId, setRaisingId] = useState<string | null>(null);
  const [raisedMr, setRaisedMr] = useState<Record<string, string>>({});

  const notify = (type: 'success' | 'error', text: string) => {
    setToastMsg({ type, text });
    setTimeout(() => setToastMsg(null), 4200);
  };

  // legacy deep-links (?tab=workflow) go to the dedicated Gantt screen
  useEffect(() => {
    const tab = searchParams.get('tab');
    if ((tab === 'workflow' || tab === 'routes') && id) {
      navigate(`/production/work-orders/${id}/workflow-plan`, { replace: true });
    }
  }, [searchParams, id, navigate]);

  /* ── LOAD ─────────────────────────────────────────────────────────────── */
  const loadStockData = useCallback(async () => {
    if (!id) return;
    const [inv, resv] = await Promise.all([
      fetchInventory().catch(() => []),
      fetchWorkOrderMaterialReservations(id).catch(() => ({ byItemId: {}, byMaterialName: {} })),
    ]);
    setInventory(Array.isArray(inv) ? inv : []);
    setReservations(resv && resv.byItemId ? resv : { byItemId: {}, byMaterialName: {} });
  }, [id]);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    Promise.all([
      fetchWorkOrderById(id).catch(async () => {
        const list = await fetchWorkOrders().catch(() => []);
        return list.find((w: any) => w.id === id || w.orderNo === id) || null;
      }),
      fetchQuotations().catch(() => []),
      loadStockData(),
    ])
      .then(([wo, quotes]) => {
        setWorkOrder(wo);
        setQuotations(Array.isArray(quotes) ? quotes : []);
      })
      .finally(() => setLoading(false));
  }, [id, loadStockData]);

  useEffect(() => {
    if (!workOrder) return;
    let rawBom: any[] = [];
    try {
      rawBom = typeof workOrder.bom === 'string' ? JSON.parse(workOrder.bom || '[]') : workOrder.bom || [];
    } catch {
      rawBom = [];
    }

    const seenIds = new Set<string>();
    const safeId = (cand: any, fallbackPrefix: string) => {
      let v = cand ? String(cand) : uid(fallbackPrefix);
      while (seenIds.has(v)) v = uid(fallbackPrefix);
      seenIds.add(v);
      return v;
    };

    let counter = 1;
    const numToId: Record<string, string> = {};
    const mapMat = (m: any, pPrefix: string): PlanMaterial => {
      const matNumber = m.matNumber && MAT_REF_RE.test(m.matNumber) ? m.matNumber : `Mat #${counter}`;
      counter++;
      const mid = safeId(m.id, pPrefix);
      numToId[matNumber] = mid;
      return {
        id: mid,
        matNumber,
        itemId: m.inventoryId || m.itemId || '',
        material: m.material || m.name || '',
        spec: m.rawSpec !== undefined ? m.rawSpec : String(m.spec || '').replace(/^\[Mat #\d+\]\s*/, '') || m.notes || '',
        profile: m.profile || 'Raw Stock',
        qty: Number(m.qty || 1),
        unit: m.unit || 'pcs',
        unitCost: Number(m.unitCost ?? m.unitPrice ?? 0),
        storesStatus: m.storesStatus,
        storesConfirmedBy: m.storesConfirmedBy,
        storesConfirmedAt: m.storesConfirmedAt,
        mrId: m.mrId,
        mrNo: m.mrNo,
        mrQty: m.mrQty,
      };
    };

    let built: PlanPart[] = [];
    if (Array.isArray(rawBom) && rawBom.length > 0 && (rawBom[0]?.autoMats || rawBom[0]?.manualMats || rawBom[0]?.materials)) {
      built = rawBom.map((b: any, pIdx: number) => ({
        key: uid('part'),
        partId: b.partId || b.id || pIdx + 1,
        partName: b.title || b.partName || `Part ${pIdx + 1}`,
        description: b.description || '',
        drawingNo: b.drawingNo || '',
        partNo: b.partNo || '',
        qty: Number(b.qty || 1),
        materials: [...(b.autoMats || []), ...(b.manualMats || []), ...(b.materials || [])].map((m: any) =>
          mapMat(m, `mat-${pIdx}`)
        ),
        rawOps: Array.isArray(b.machiningOps) ? b.machiningOps : [],
      }));
    } else {
      const lines = Array.isArray(rawBom) ? rawBom.filter((m: any) => m && (m.material || m.name)) : [];
      built = [
        {
          key: uid('part'),
          partId: 1,
          partName: workOrder.title || 'Main Assembly',
          description: '',
          drawingNo: '',
          partNo: '',
          qty: Number(workOrder.jobQty || 1),
          materials: lines.map((m: any) => mapMat(m, 'mat')),
          rawOps: [],
        },
      ];
    }
    setParts(built);
    setLoadedNumToId(numToId);
    const first = built.flatMap((p) => p.materials)[0];
    setSelectedMatId(first ? first.id : null);
    setDirty(false);
  }, [workOrder]);

  /* ── DERIVED: numbering, flat rows ─────────────────────────────────────── */
  const flatRows = useMemo<FlatRow[]>(() => {
    const rows: FlatRow[] = [];
    let n = 1;
    parts.forEach((part, pIdx) =>
      part.materials.forEach((mat, mIdx) => rows.push({ part, pIdx, mat, mIdx, matNo: `Mat #${n++}` }))
    );
    return rows;
  }, [parts]);

  const matNoById = useMemo(() => {
    const m: Record<string, string> = {};
    flatRows.forEach((r) => (m[r.mat.id] = r.matNo));
    return m;
  }, [flatRows]);

  /* ── DERIVED: workflow link tracking ───────────────────────────────────── */
  const workflow = useMemo(() => {
    const ops: { stepNo: number; name: string; refs: string[] }[] = [];
    parts.forEach((p) =>
      (p.rawOps || []).forEach((op: any, i: number) =>
        ops.push({
          stepNo: Number(op.stepNo || i + 1),
          name: String(op.procName || op.operationName || `Operation ${i + 1}`),
          refs: Array.isArray(op.materialRefs) ? op.materialRefs : [],
        })
      )
    );
    ops.sort((a, b) => a.stepNo - b.stepNo);

    const usage: Record<string, { stepNo: number; name: string }[]> = {};
    const broken: { stepNo: number; name: string; ref: string }[] = [];
    let noMaterialSteps = 0;
    ops.forEach((op) => {
      let linked = 0;
      op.refs.forEach((r) => {
        if (!MAT_REF_RE.test(r)) return;
        const mid = loadedNumToId[r];
        const stillThere = mid && matNoById[mid];
        if (mid && stillThere) {
          (usage[mid] = usage[mid] || []).push({ stepNo: op.stepNo, name: op.name });
          linked++;
        } else {
          broken.push({ stepNo: op.stepNo, name: op.name, ref: r });
        }
      });
      if (linked === 0) noMaterialSteps++;
    });
    return { ops, usage, broken, noMaterialSteps, hasWorkflow: ops.length > 0 };
  }, [parts, loadedNumToId, matNoById]);

  /* ── STOCK INFO ────────────────────────────────────────────────────────── */
  const stockInfo = useCallback(
    (m: PlanMaterial) => {
      const name = String(m.material || '').trim().toLowerCase();
      const inv =
        (m.itemId && inventory.find((it) => String(it.id) === String(m.itemId))) ||
        (name ? inventory.find((it) => String(it.name || '').trim().toLowerCase() === name) : undefined);
      const onHand = inv ? Number(inv.quantity ?? inv.stock ?? 0) : 0;
      const resv =
        (inv?.id && reservations.byItemId[String(inv.id)]) || (name && reservations.byMaterialName[name]) || null;
      const reserved = resv ? Number(resv.totalReserved || 0) : 0;
      const free = Math.max(0, onHand - reserved);
      const req = Number(m.qty || 0);
      const shortage = Math.max(0, req - free);
      return {
        found: Boolean(inv),
        inv,
        onHand,
        reserved,
        reservedWos: (resv?.workOrders || []) as any[],
        free,
        shortage,
        status: !m.material.trim() ? 'empty' : !inv ? 'new' : shortage > 0 ? 'short' : 'ok',
      } as const;
    },
    [inventory, reservations]
  );

  const summary = useMemo(() => {
    let short = 0;
    let unlinked = 0;
    flatRows.forEach((r) => {
      if (!r.mat.material.trim()) return;
      const s = stockInfo(r.mat);
      if (s.status === 'short' || s.status === 'new') short++;
      if (workflow.hasWorkflow && !(workflow.usage[r.mat.id] || []).length) unlinked++;
    });
    return { short, unlinked, count: flatRows.filter((r) => r.mat.material.trim()).length };
  }, [flatRows, stockInfo, workflow]);

  /* ── QUOTED BOM REFERENCE ──────────────────────────────────────────────── */
  const quotedParts = useMemo<QuotedPart[]>(() => {
    if (!workOrder) return [];
    const linked = quotations.find(
      (q: any) =>
        (workOrder.quoteId && String(q.id) === String(workOrder.quoteId)) ||
        (workOrder.sourceQuoteId && String(q.id) === String(workOrder.sourceQuoteId)) ||
        (workOrder.quotationNo && (q.quotationNo === workOrder.quotationNo || q.docNo === workOrder.quotationNo))
    );
    let boms: any[] = [];
    if (linked) {
      try {
        const data = typeof linked.data === 'string' ? JSON.parse(linked.data || '{}') : linked.data || {};
        boms = Array.isArray(data.boms) ? data.boms : [];
      } catch {
        boms = [];
      }
    }
    if (boms.length === 0 && workOrder.originalBomSnapshot) {
      try {
        const snap =
          typeof workOrder.originalBomSnapshot === 'string'
            ? JSON.parse(workOrder.originalBomSnapshot)
            : workOrder.originalBomSnapshot;
        if (Array.isArray(snap)) boms = snap;
      } catch {
        boms = [];
      }
    }
    return boms.map((b: any, bIdx: number) => {
      const autos = (b.autoMats || []).map((m: any, i: number): PlanMaterial => {
        const spec = [
          m.dia ? `Ø${m.dia}mm` : '',
          m.thick ? `Thick ${m.thick}mm` : '',
          m.width ? `W ${m.width}mm` : '',
          m.length ? `L ${m.length}mm` : '',
        ]
          .filter(Boolean)
          .join(' | ');
        return {
          id: `q-a-${bIdx}-${i}`,
          matNumber: '',
          itemId: m.inventoryId || '',
          material: m.material || 'Raw Stock',
          spec: m.rawSpec || m.spec || spec,
          profile: m.profile || (m.dia ? 'Round Bar' : m.thick ? 'Plate / Sheet' : 'Raw Stock'),
          qty: Number(m.qty || 1),
          unit: m.unit || (m.dia ? 'rods' : m.thick ? 'plates' : 'pcs'),
          unitCost: 0,
        };
      });
      const mans = (b.manualMats || []).map(
        (m: any, i: number): PlanMaterial => ({
          id: `q-m-${bIdx}-${i}`,
          matNumber: '',
          itemId: m.inventoryId || '',
          material: m.material || 'Bought-out Component',
          spec: m.spec || (m.supplier ? `Supplier: ${m.supplier}` : ''),
          profile: 'Bought-out',
          qty: Number(m.qty || 1),
          unit: m.unit || 'pcs',
          unitCost: 0,
        })
      );
      const others = (b.materials || []).map(
        (m: any, i: number): PlanMaterial => ({
          id: `q-o-${bIdx}-${i}`,
          matNumber: '',
          itemId: m.inventoryId || m.itemId || '',
          material: m.material || m.name || 'Material',
          spec: m.rawSpec || m.spec || '',
          profile: m.profile || 'Raw Stock',
          qty: Number(m.qty || 1),
          unit: m.unit || 'pcs',
          unitCost: 0,
        })
      );
      return { partName: b.title || b.partName || `Part ${bIdx + 1}`, materials: [...autos, ...mans, ...others] };
    });
  }, [workOrder, quotations]);

  /* ── EDITING ───────────────────────────────────────────────────────────── */
  const patchMaterial = (matId: string, patch: Partial<PlanMaterial>) => {
    setParts((prev) =>
      prev.map((p) => ({ ...p, materials: p.materials.map((m) => (m.id === matId ? { ...m, ...patch } : m)) }))
    );
    setDirty(true);
  };

  const patchPart = (key: string, patch: Partial<PlanPart>) => {
    setParts((prev) => prev.map((p) => (p.key === key ? { ...p, ...patch } : p)));
    setDirty(true);
  };

  const newMaterial = (partial?: Partial<PlanMaterial>): PlanMaterial => ({
    id: uid('mat'),
    matNumber: '',
    itemId: '',
    material: '',
    spec: '',
    profile: 'Raw Stock',
    qty: 1,
    unit: 'pcs',
    unitCost: 0,
    ...partial,
  });

  const addMaterial = (partKey?: string, afterMatId?: string, partial?: Partial<PlanMaterial>) => {
    const mat = newMaterial(partial);
    setParts((prev) => {
      if (prev.length === 0) return prev;
      const targetKey =
        partKey ||
        (afterMatId ? prev.find((p) => p.materials.some((m) => m.id === afterMatId))?.key : undefined) ||
        prev[prev.length - 1].key;
      return prev.map((p) => {
        if (p.key !== targetKey) return p;
        const idx = afterMatId ? p.materials.findIndex((m) => m.id === afterMatId) : -1;
        const mats = [...p.materials];
        mats.splice(idx >= 0 ? idx + 1 : mats.length, 0, mat);
        return { ...p, materials: mats };
      });
    });
    setSelectedMatId(mat.id);
    setDirty(true);
  };

  const duplicateSelected = () => {
    const row = flatRows.find((r) => r.mat.id === selectedMatId);
    if (!row) return;
    addMaterial(row.part.key, row.mat.id, { ...row.mat, id: uid('mat'), matNumber: '' });
  };

  const removeMaterial = async (matId: string) => {
    const used = workflow.usage[matId] || [];
    if (used.length > 0) {
      const ok = await showConfirm(
        `This material is used by workflow step(s): ${used.map((u) => `#${u.stepNo} ${u.name}`).join(', ')}.\n\nDeleting it will remove it from those steps.`,
        'Material is linked to the workflow',
        { confirmLabel: 'Delete & Unlink' }
      );
      if (!ok) return;
    }
    setParts((prev) => prev.map((p) => ({ ...p, materials: p.materials.filter((m) => m.id !== matId) })));
    if (selectedMatId === matId) setSelectedMatId(null);
    setDirty(true);
  };

  const moveMaterial = (matId: string, dir: -1 | 1) => {
    setParts((prev) =>
      prev.map((p) => {
        const idx = p.materials.findIndex((m) => m.id === matId);
        if (idx < 0) return p;
        const t = idx + dir;
        if (t < 0 || t >= p.materials.length) return p;
        const mats = [...p.materials];
        const [it] = mats.splice(idx, 1);
        mats.splice(t, 0, it);
        return { ...p, materials: mats };
      })
    );
    setDirty(true);
  };

  const addPart = () => {
    const np: PlanPart = {
      key: uid('part'),
      partId: parts.length + 1,
      partName: `Part ${parts.length + 1}`,
      description: '',
      drawingNo: '',
      partNo: '',
      qty: 1,
      materials: [newMaterial()],
      rawOps: [],
    };
    setParts((prev) => [...prev, np]);
    setSelectedMatId(np.materials[0].id);
    setDirty(true);
  };

  const removePart = async (p: PlanPart) => {
    if (parts.length <= 1) return;
    if ((p.rawOps || []).length > 0) {
      notify('error', `"${p.partName}" has workflow steps. Remove them in the Workflow screen first.`);
      return;
    }
    const ok = await showConfirm(`Delete "${p.partName}" and its ${p.materials.length} material(s)?`, 'Delete Part', {
      confirmLabel: 'Delete Part',
    });
    if (!ok) return;
    setParts((prev) => prev.filter((x) => x.key !== p.key));
    setDirty(true);
  };

  const copyQuotedMaterial = (qm: PlanMaterial) => {
    if (parts.length === 0) return;
    addMaterial(undefined, undefined, { ...qm, id: uid('mat'), matNumber: '' });
    notify('success', `Added "${qm.material}"`);
  };

  const copyAllQuoted = async () => {
    if (quotedParts.length === 0) return;
    const hasData = flatRows.some((r) => r.mat.material.trim());
    if (hasData) {
      const ok = await showConfirm(
        'Replace the current material list with the quoted BOM? Workflow links to replaced materials will be removed.',
        'Copy Quoted BOM',
        { confirmLabel: 'Replace' }
      );
      if (!ok) return;
    }
    setParts((prev) =>
      quotedParts.map((qp, i) => ({
        key: prev[i]?.key || uid('part'),
        partId: prev[i]?.partId || i + 1,
        partName: qp.partName,
        description: prev[i]?.description || '',
        drawingNo: prev[i]?.drawingNo || '',
        partNo: prev[i]?.partNo || '',
        qty: prev[i]?.qty || 1,
        materials: qp.materials.map((m) => ({ ...m, id: uid('mat'), matNumber: '' })),
        rawOps: prev[i]?.rawOps || [],
      }))
    );
    setDirty(true);
    notify('success', 'Copied quoted BOM into the plan');
  };

  const createInvItem = async (matId: string, name: string, unit: string) => {
    const created = await createInventoryItem({
      name,
      category: 'Raw Material',
      type: 'raw_material',
      unit: unit || 'Nos',
      quantity: 0,
      unitPrice: 0,
    });
    const item = created?.item || created;
    if (item && item.id) {
      setInventory((prev) => [item, ...prev]);
      patchMaterial(matId, { itemId: item.id, material: item.name || name, unit: item.unit || unit });
    }
  };

  const handleCreateNewMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMatForm.name.trim()) {
      notify('error', 'Material name is required');
      return;
    }
    setNewMatSaving(true);
    try {
      const created = await createInventoryItem({
        name: newMatForm.name.trim(),
        sku: newMatForm.sku.trim() || undefined,
        category: newMatForm.category || 'Raw Material',
        type: newMatForm.profile === 'Bought-out' ? 'consumable' : 'raw_material',
        unit: newMatForm.unit || 'pcs',
        quantity: 0,
        unitPrice: Number(newMatForm.unitCost) || 0,
        costPrice: Number(newMatForm.unitCost) || 0,
      });
      const item = created?.item || created;
      if (item && item.id) {
        setInventory((prev) => [item, ...prev]);
        const selRow = flatRows.find((r) => r.mat.id === selectedMatId);
        if (selRow && !selRow.mat.material.trim()) {
          patchMaterial(selRow.mat.id, {
            itemId: item.id,
            material: item.name || newMatForm.name.trim(),
            profile: newMatForm.profile,
            spec: newMatForm.spec.trim(),
            qty: Math.max(0.01, Number(newMatForm.qty) || 1),
            unit: item.unit || newMatForm.unit || 'pcs',
            unitCost: Number(newMatForm.unitCost) || 0,
          });
        } else {
          const targetPart = selRow?.part || parts[0];
          if (targetPart) {
            const newRow: PlanMaterial = {
              id: uid('mat'),
              matNumber: '',
              itemId: item.id,
              material: item.name || newMatForm.name.trim(),
              spec: newMatForm.spec.trim(),
              profile: newMatForm.profile,
              qty: Math.max(0.01, Number(newMatForm.qty) || 1),
              unit: item.unit || newMatForm.unit || 'pcs',
              unitCost: Number(newMatForm.unitCost) || 0,
            };
            setParts((prev) =>
              prev.map((p) =>
                p.key === targetPart.key ? { ...p, materials: [...p.materials, newRow] } : p
              )
            );
            setSelectedMatId(newRow.id);
            setDirty(true);
          }
        }
        notify('success', `New material "${item.name || newMatForm.name}" added to Inventory & Material Plan`);
        setNewMatModalOpen(false);
        setNewMatForm({
          name: '',
          sku: '',
          category: 'Raw Material',
          profile: 'Raw Stock',
          unit: 'pcs',
          unitCost: 0,
          spec: '',
          qty: 1,
        });
      }
    } catch (err: any) {
      notify('error', err?.message || 'Failed to create new material');
    } finally {
      setNewMatSaving(false);
    }
  };

  const selectInventory = (matId: string, item: any) =>
    patchMaterial(matId, {
      itemId: item.id || '',
      material: item.name || '',
      unit: item.unit || 'pcs',
      unitCost: Number(item.costPrice || item.unitCost || item.price || 0),
    });

  const raiseMr = async (row: FlatRow, qty: number) => {
    if (!workOrder?.id || !row.mat.material.trim()) return;
    setRaisingId(row.mat.id);
    try {
      const res = await createMRForShortage(workOrder.id, {
        materialName: row.mat.material.trim(),
        itemId: row.mat.itemId || undefined,
        qty,
        unit: row.mat.unit || 'pcs',
        unitCost: row.mat.unitCost || 0,
        requestedBy: user?.name || 'Material Planner',
        department: 'Production Planning',
        priority: 'High',
        notes: `Raised from Material Plan of ${workOrder.orderNo || workOrder.id} (${row.matNo}: need ${row.mat.qty} ${row.mat.unit}, short ${qty})`,
      });
      const no = res?.mrNo || res?.mr?.mrNo || 'MR raised';
      setRaisedMr((p) => ({ ...p, [row.mat.id]: no }));
      notify('success', `Material Requisition ${no} created for ${row.mat.material}`);
    } catch (e: any) {
      notify('error', e?.message || 'Failed to raise MR');
    } finally {
      setRaisingId(null);
    }
  };

  const raiseAllShortages = async () => {
    const targets = flatRows.filter((r) => {
      if (raisedMr[r.mat.id] || !r.mat.material.trim()) return false;
      const s = stockInfo(r.mat);
      return s.status === 'short' || s.status === 'new';
    });
    if (targets.length === 0) {
      notify('success', 'No shortages to raise.');
      return;
    }
    const ok = await showConfirm(
      `Raise ${targets.length} Material Requisition(s) for all shortages?`,
      'Raise MRs for Shortages',
      { confirmLabel: 'Raise MRs' }
    );
    if (!ok) return;
    for (const r of targets) {
      const s = stockInfo(r.mat);
      await raiseMr(r, s.found ? s.shortage : Number(r.mat.qty || 1));
    }
  };

  /* ── SAVE (keeps workflow data and remaps Mat # references) ────────────── */
  const handleSave = async () => {
    if (!workOrder?.id) return;

    const finalParts = parts
      .map((p) => ({ ...p, materials: p.materials.filter((m) => m.material.trim() || m.itemId) }))
      .filter((p, _i, arr) => p.materials.length > 0 || arr.length === 1);

    const finalNo: Record<string, string> = {};
    let n = 1;
    finalParts.forEach((p) => p.materials.forEach((m) => (finalNo[m.id] = `Mat #${n++}`)));

    if (n === 1) {
      notify('error', 'Add at least one material before saving.');
      return;
    }

    setSaving(true);
    try {
      let refsChanged = false;
      let droppedRefs = 0;

      const remapOps = (ops: any[]) =>
        ops.map((op: any) => {
          const oldRefs: string[] = Array.isArray(op.materialRefs) ? op.materialRefs : [];
          const newRefs = oldRefs.flatMap((r) => {
            if (!MAT_REF_RE.test(r)) return [r];
            const mid = loadedNumToId[r];
            const nn = mid ? finalNo[mid] : undefined;
            if (!nn) {
              droppedRefs++;
              return [];
            }
            return [nn];
          });
          const changed = newRefs.join('|') !== oldRefs.join('|');
          if (!changed) return op;
          refsChanged = true;
          const oldLabel = oldRefs.length ? oldRefs.join(' + ') : 'Material';
          const newLabel = newRefs.length ? newRefs.join(' + ') : 'Material';
          const next = { ...op, materialRefs: newRefs };
          if (typeof op.displayOpName === 'string' && op.displayOpName.endsWith(`[${oldLabel}]`)) {
            next.displayOpName = `${op.displayOpName.slice(0, op.displayOpName.length - oldLabel.length - 2)}${newLabel}]`;
          }
          if (typeof op.notes === 'string' && op.notes.startsWith(`[${oldLabel}`)) {
            next.notes = `[${newLabel}${op.notes.slice(oldLabel.length + 1)}`;
          }
          return next;
        });

      const totalOps = finalParts.reduce((s, p) => s + (p.rawOps?.length || 0), 0);
      const tableOps: any[] = Array.isArray(workOrder.operations) ? workOrder.operations : [];

      const formatted = finalParts.map((p, pIdx) => {
        const autoMats: any[] = [];
        const manualMats: any[] = [];
        p.materials.forEach((m) => {
          const no = finalNo[m.id];
          const obj = {
            id: m.id,
            matNumber: no,
            inventoryId: m.itemId || undefined,
            material: m.material.trim() || 'Raw Material',
            spec: m.spec ? `[${no}] ${m.spec}` : `[${no}]`,
            rawSpec: m.spec || '',
            profile: m.profile || 'Raw Stock',
            qty: Number(m.qty) || 1,
            unit: m.unit || 'pcs',
            unitPrice: Number(m.unitCost) || 0,
            unitCost: Number(m.unitCost) || 0,
            totalPrice: (Number(m.qty) || 1) * (Number(m.unitCost) || 0),
            ...(m.storesStatus ? { storesStatus: m.storesStatus } : {}),
            ...(m.storesConfirmedBy ? { storesConfirmedBy: m.storesConfirmedBy } : {}),
            ...(m.storesConfirmedAt ? { storesConfirmedAt: m.storesConfirmedAt } : {}),
            ...(m.mrId ? { mrId: m.mrId } : {}),
            ...(m.mrNo ? { mrNo: m.mrNo } : {}),
            ...(m.mrQty !== undefined ? { mrQty: m.mrQty } : {}),
          };
          if (m.profile === 'Bought-out') manualMats.push(obj);
          else autoMats.push(obj);
        });

        let ops = remapOps(p.rawOps || []);
        // Older work orders: workflow only exists in the floor table → carry it so cost/routing is not lost
        if (totalOps === 0 && pIdx === 0 && tableOps.length > 0) {
          ops = tableOps.map((op: any, i: number) => ({
            id: op.id,
            matchedOpId: op.id,
            stepNo: Number(op.stepNumber || i + 1),
            procName: op.operationName || `Operation ${i + 1}`,
            displayOpName: op.operationName,
            notes: op.notes || '',
            quoHr: Number(op.plannedHours || 0),
            estHr: Number(op.plannedHours || 0),
            plannedHours: Number(op.plannedHours || 0),
            hrRate: Number(op.hourlyLaborRate || 0),
            machineRate: Number(op.hourlyMachineRate || 0),
            machineId: op.machineId || null,
          }));
        }

        return {
          bIdx: pIdx,
          partId: p.partId || pIdx + 1,
          title: p.partName || `Part ${pIdx + 1}`,
          description: p.description,
          drawingNo: p.drawingNo,
          partNo: p.partNo,
          qty: Number(p.qty) || 1,
          isCustomAdjusted: true,
          autoMats,
          manualMats,
          machiningOps: ops,
        };
      });

      await adjustWorkOrderFullBom(workOrder.id, {
        boms: formatted,
        syncRouting: false,
        resyncRouting: refsChanged,
        planScope: 'material',
        submittedBy: user?.name || 'Material Planner',
      });

      setDirty(false);
      notify(
        'success',
        droppedRefs > 0
          ? `Material plan saved & sent to Stores. ${droppedRefs} workflow link(s) to removed materials were cleared.`
          : refsChanged
          ? 'Material plan saved & sent to Stores. Workflow material references were renumbered.'
          : 'Material plan saved & sent to Stores for stock confirmation / MR.'
      );
      const fresh = await fetchWorkOrderById(workOrder.id).catch(() => null);
      if (fresh) setWorkOrder(fresh);
      await loadStockData();
    } catch (err: any) {
      notify('error', err?.message || 'Failed to save Material Plan');
    } finally {
      setSaving(false);
    }
  };

  /* ── RENDER ────────────────────────────────────────────────────────────── */
  if (loading) {
    return <div className="p-12 text-center text-sm text-muted animate-pulse">Loading material plan…</div>;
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

  const selectedRow = flatRows.find((r) => r.mat.id === selectedMatId) || null;
  const selectedInfo = selectedRow ? stockInfo(selectedRow.mat) : null;
  const selectedUsage = selectedRow ? workflow.usage[selectedRow.mat.id] || [] : [];

  const COL = { id: 64, mat: 290, prof: 124, spec: 180, qty: 80, unit: 64, hand: 76, resv: 88, free: 76, stock: 150, flow: 170, act: 40 };
  const gridMin = Object.values(COL).reduce((a, b) => a + b, 0);

  const isPlanningRoute = workOrder.routingType === 'planning';
  const missingDrawings =
    isPlanningRoute && !workOrder.drawingsUploaded && (!workOrder.attachments || workOrder.attachments.length === 0);

  return (
    <div className="flex flex-col gap-2 pb-4 animate-fade-in" style={{ minHeight: 'calc(100vh - 110px)' }}>
      {toastMsg && (
        <div
          className={`fixed top-5 right-5 z-50 max-w-md px-4 py-3 rounded shadow-xl border text-xs font-bold flex items-start gap-2 ${
            toastMsg.type === 'success'
              ? 'bg-emerald-600 text-white border-emerald-400'
              : 'bg-rose-600 text-white border-rose-400'
          }`}
        >
          <CheckCircle2 size={15} className="shrink-0 mt-0.5" />
          <span>{toastMsg.text}</span>
        </div>
      )}

      {/* TITLE BAR */}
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
              <Layers size={15} className="text-emerald-600 shrink-0" />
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
              {workOrder.title || 'Work Order'} · Batch {workOrder.jobQty || 1} pcs · Material Plan
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {workOrder.materialPlanned && (
            <span className={`px-2.5 py-1 rounded text-[11px] font-bold border ${
              workOrder.storesConfirmed
                ? 'bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-500/30'
                : 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30'
            }`}>
              {workOrder.mrRaised
                ? 'Stores: MR Raised ✓'
                : workOrder.storesConfirmed
                ? 'Stores: Confirmed ✓'
                : 'Sent to Stores (Pending Confirmation)'}
            </span>
          )}
          <button
            type="button"
            disabled={!workOrder.materialPlanned}
            onClick={() => navigate(`/production/work-orders/${workOrder.id}/workflow-plan`)}
            title={!workOrder.materialPlanned ? 'Save Material Plan first before Workflow' : 'Proceed to Workflow Planning'}
            className="px-3 py-1.5 text-xs font-semibold rounded border border-blue-500/40 text-blue-600 dark:text-blue-400 hover:bg-blue-500/10 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5"
          >
            <GitBranch size={13} /> Workflow Plan
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="px-4 py-1.5 text-xs font-bold rounded bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-1.5 disabled:opacity-60"
          >
            <Save size={13} /> {saving ? 'Saving…' : workOrder.materialPlanned ? 'Update Material Plan' : 'Save & Send to Stores'}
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

      {workflow.broken.length > 0 && (
        <div className="px-3 py-2 rounded bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
          <Link2Off size={15} className="shrink-0 mt-0.5" />
          <div>
            <strong>{workflow.broken.length} workflow link(s) point to materials that no longer exist:</strong>{' '}
            {workflow.broken.slice(0, 6).map((b) => `Step ${b.stepNo} (${b.name}) → ${b.ref}`).join(' · ')}
            {workflow.broken.length > 6 && ' …'}. They will be cleared when you save.
          </div>
        </div>
      )}

      {/* RIBBON */}
      <div className="bg-surface border border-theme-subtle rounded flex flex-wrap items-stretch overflow-x-auto">
        <RibbonGroup label="Insert">
          <RibbonBtn icon={Plus} label="Add Row" tone="good" onClick={() => addMaterial(undefined, selectedMatId || undefined)} />
          <RibbonBtn icon={Package} label="New Material" tone="accent" title="Create a brand-new material in Inventory & add to plan" onClick={() => setNewMatModalOpen(true)} />
          <RibbonBtn icon={Layers} label="Add Part" onClick={addPart} />
        </RibbonGroup>

        <RibbonGroup label="Materials">
          <RibbonBtn icon={Copy} label="Duplicate" disabled={!selectedRow} onClick={duplicateSelected} />
          <RibbonBtn icon={ArrowUp} label="Move Up" disabled={!selectedRow} onClick={() => selectedMatId && moveMaterial(selectedMatId, -1)} />
          <RibbonBtn icon={ArrowDown} label="Move Down" disabled={!selectedRow} onClick={() => selectedMatId && moveMaterial(selectedMatId, 1)} />
          <RibbonBtn icon={Trash2} label="Delete" tone="danger" disabled={!selectedRow} onClick={() => selectedMatId && removeMaterial(selectedMatId)} />
        </RibbonGroup>

        <RibbonGroup label="Source">
          <RibbonBtn
            icon={Copy}
            label="Copy Quoted BOM"
            disabled={quotedParts.length === 0}
            title={quotedParts.length === 0 ? 'No quoted BOM found for this Work Order' : 'Replace the plan with the quoted BOM'}
            onClick={copyAllQuoted}
          />
          <RibbonBtn
            icon={showQuoted ? PanelRightClose : PanelRightOpen}
            label="Quoted Panel"
            active={showQuoted}
            onClick={() => setShowQuoted((v) => !v)}
          />
        </RibbonGroup>

        <RibbonGroup label="Stock & Stores">
          <RibbonBtn icon={RefreshCw} label="Refresh Stock" onClick={() => loadStockData().then(() => notify('success', 'Stock & reservations refreshed'))} />
          <RibbonBtn
            icon={Package}
            label="Stores View"
            tone="accent"
            title="Open Stores Material Issue & Confirmation"
            onClick={() => navigate(`/inventory/material-issue?wo=${encodeURIComponent(workOrder.id)}`)}
          />
        </RibbonGroup>
      </div>

      {/* PLAN */}
      <div className="bg-surface border border-theme-subtle rounded overflow-hidden flex-1 flex flex-col" style={{ minHeight: 260 }}>
        <div className="flex flex-1 min-h-0">
          {/* GRID */}
          <div className="flex-1 min-w-0 overflow-auto" style={{ maxHeight: 'calc(100vh - 440px)', minHeight: 240 }}>
            <div style={{ minWidth: gridMin }}>
              <div
                className="sticky top-0 z-20 flex items-end bg-gradient-to-b from-surface to-surface2 border-b border-theme-subtle text-[11px] font-bold text-secondary"
                style={{ height: HEADER_H }}
              >
                <div style={{ width: COL.id }} className="px-2 pb-1.5 text-center border-r border-theme-subtle/60">ID</div>
                <div style={{ width: COL.mat }} className="px-2 pb-1.5 border-r border-theme-subtle/60">Material (Inventory)</div>
                <div style={{ width: COL.prof }} className="px-2 pb-1.5 border-r border-theme-subtle/60">Profile</div>
                <div style={{ width: COL.spec }} className="px-2 pb-1.5 border-r border-theme-subtle/60">Dimensions / Spec</div>
                <div style={{ width: COL.qty }} className="px-2 pb-1.5 text-right border-r border-theme-subtle/60">Required</div>
                <div style={{ width: COL.unit }} className="px-2 pb-1.5 text-center border-r border-theme-subtle/60">Unit</div>
                <div style={{ width: COL.hand }} className="px-2 pb-1.5 text-right border-r border-theme-subtle/60">On Hand</div>
                <div style={{ width: COL.resv }} className="px-2 pb-1.5 text-right border-r border-theme-subtle/60">Reserved</div>
                <div style={{ width: COL.free }} className="px-2 pb-1.5 text-right border-r border-theme-subtle/60">Free</div>
                <div style={{ width: COL.stock }} className="px-2 pb-1.5 border-r border-theme-subtle/60">Availability</div>
                <div style={{ width: COL.flow }} className="px-2 pb-1.5 border-r border-theme-subtle/60">Used in Workflow</div>
                <div style={{ width: COL.act }} />
              </div>

              {parts.map((part, pIdx) => {
                const collapsed = collapsedParts[part.key];
                const rows = flatRows.filter((r) => r.part.key === part.key);
                return (
                  <React.Fragment key={part.key}>
                    {/* part summary row */}
                    <div
                      style={{ height: ROW_H }}
                      className="flex items-center bg-surface2/70 border-b border-theme-subtle/60 text-xs"
                    >
                      <button
                        type="button"
                        onClick={() => setCollapsedParts((c) => ({ ...c, [part.key]: !c[part.key] }))}
                        style={{ width: COL.id }}
                        className="text-muted hover:text-primary flex items-center justify-center"
                      >
                        {collapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                      </button>
                      <input
                        value={part.partName}
                        onChange={(e) => patchPart(part.key, { partName: e.target.value })}
                        className="w-[290px] px-1.5 py-0.5 font-extrabold bg-transparent border border-transparent hover:border-theme-subtle focus:border-emerald-500 focus:bg-surface rounded-sm outline-none text-primary"
                      />
                      <span className="ml-3 text-[11px] text-muted">Part Qty</span>
                      <input
                        type="number"
                        min={1}
                        value={part.qty}
                        onChange={(e) => patchPart(part.key, { qty: Math.max(1, Number(e.target.value)) })}
                        className="ml-1.5 w-14 px-1 py-0.5 text-right font-mono bg-surface border border-theme-subtle rounded-sm outline-none focus:border-emerald-500 text-primary"
                      />
                      <span className="ml-3 text-[11px] text-muted font-mono">{part.materials.length} material(s)</span>
                      {(part.rawOps || []).length > 0 && (
                        <span className="ml-3 text-[11px] text-blue-600 dark:text-blue-400 font-mono flex items-center gap-1">
                          <GitBranch size={11} /> {part.rawOps.length} workflow step(s)
                        </span>
                      )}
                      {parts.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removePart(part)}
                          title="Delete part"
                          className="ml-auto mr-2 p-1 text-muted hover:text-rose-500"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>

                    {!collapsed &&
                      rows.map((r, rIdx) => {
                        const m = r.mat;
                        const s = stockInfo(m);
                        const sel = m.id === selectedMatId;
                        const used = workflow.usage[m.id] || [];
                        const mrNo = raisedMr[m.id];
                        const mrQty = s.found ? s.shortage : Number(m.qty || 1);
                        return (
                          <div
                            key={m.id}
                            onClick={() => setSelectedMatId(m.id)}
                            style={{ height: ROW_H }}
                            className={`flex items-center border-b border-theme-subtle/50 text-xs ${
                              sel ? 'bg-emerald-500/10' : rIdx % 2 ? 'bg-surface2/20' : ''
                            } hover:bg-emerald-500/5`}
                          >
                            <div
                              style={{ width: COL.id }}
                              className="text-center font-mono font-extrabold text-emerald-700 dark:text-emerald-300 border-r border-theme-subtle/40 h-full flex items-center justify-center"
                            >
                              {r.matNo.replace('Mat ', '')}
                            </div>

                            <div style={{ width: COL.mat }} className="px-1 border-r border-theme-subtle/40 h-full flex items-center">
                              <MaterialCombo
                                value={m.material}
                                inventory={inventory}
                                onText={(t) => patchMaterial(m.id, { material: t, itemId: '' })}
                                onSelect={(it) => selectInventory(m.id, it)}
                                onCreate={(name) => createInvItem(m.id, name, m.unit)}
                              />
                            </div>

                            <div style={{ width: COL.prof }} className="px-1 border-r border-theme-subtle/40 h-full flex items-center">
                              <select
                                value={m.profile}
                                onChange={(e) => patchMaterial(m.id, { profile: e.target.value })}
                                className="w-full px-1 py-0.5 bg-transparent border border-transparent hover:border-theme-subtle focus:border-emerald-500 rounded-sm outline-none text-secondary"
                              >
                                {PROFILE_OPTIONS.map((p) => (
                                  <option key={p} value={p}>{p}</option>
                                ))}
                              </select>
                            </div>

                            <div style={{ width: COL.spec }} className="px-1 border-r border-theme-subtle/40 h-full flex items-center">
                              <input
                                value={m.spec}
                                onChange={(e) => patchMaterial(m.id, { spec: e.target.value })}
                                placeholder="e.g. Ø50 x 300mm"
                                className="w-full px-1.5 py-0.5 font-mono bg-transparent border border-transparent hover:border-theme-subtle focus:border-emerald-500 focus:bg-surface rounded-sm outline-none text-primary"
                              />
                            </div>

                            <div style={{ width: COL.qty }} className="px-1 border-r border-theme-subtle/40 h-full flex items-center">
                              <input
                                type="number"
                                min={0}
                                step="any"
                                value={m.qty}
                                onChange={(e) => patchMaterial(m.id, { qty: Number(e.target.value) })}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') addMaterial(part.key, m.id);
                                }}
                                className="w-full px-1.5 py-0.5 text-right font-mono font-bold bg-transparent border border-transparent hover:border-theme-subtle focus:border-emerald-500 focus:bg-surface rounded-sm outline-none text-primary"
                              />
                            </div>

                            <div style={{ width: COL.unit }} className="px-1 border-r border-theme-subtle/40 h-full flex items-center">
                              <input
                                value={m.unit}
                                onChange={(e) => patchMaterial(m.id, { unit: e.target.value })}
                                className="w-full px-1 py-0.5 text-center font-mono bg-transparent border border-transparent hover:border-theme-subtle focus:border-emerald-500 focus:bg-surface rounded-sm outline-none text-secondary"
                              />
                            </div>

                            <div style={{ width: COL.hand }} className="px-2 text-right font-mono text-secondary border-r border-theme-subtle/40 h-full flex items-center justify-end">
                              {m.material.trim() ? s.onHand : '—'}
                            </div>
                            <div
                              style={{ width: COL.resv }}
                              title={s.reservedWos.map((w: any) => `${w.orderNo}: ${w.qty} ${w.unit}`).join('\n')}
                              className={`px-2 text-right font-mono border-r border-theme-subtle/40 h-full flex items-center justify-end ${
                                s.reserved > 0 ? 'text-amber-600 dark:text-amber-400 font-bold cursor-help' : 'text-muted'
                              }`}
                            >
                              {m.material.trim() ? s.reserved : '—'}
                              {s.reservedWos.length > 0 && <span className="ml-1 text-[10px]">({s.reservedWos.length})</span>}
                            </div>
                            <div
                              style={{ width: COL.free }}
                              className={`px-2 text-right font-mono font-bold border-r border-theme-subtle/40 h-full flex items-center justify-end ${
                                s.status === 'ok' ? 'text-emerald-600 dark:text-emerald-400' : s.status === 'empty' ? 'text-muted' : 'text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              {m.material.trim() ? s.free : '—'}
                            </div>

                            <div style={{ width: COL.stock }} className="px-1.5 border-r border-theme-subtle/40 h-full flex items-center">
                              {s.status === 'empty' ? (
                                <span className="text-muted">—</span>
                              ) : m.storesStatus === 'MR Raised' || m.mrNo || mrNo ? (
                                <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-700 dark:text-amber-300 font-mono font-bold text-[10.5px] flex items-center gap-1 truncate">
                                  <ShoppingCart size={10} /> {m.mrNo || mrNo || 'MR Raised'}
                                </span>
                              ) : m.storesStatus === 'Confirmed In Stock' ? (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 font-bold text-[10.5px] flex items-center gap-1">
                                  <CheckCircle2 size={10} /> Stores ✓
                                </span>
                              ) : s.status === 'ok' ? (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 font-semibold text-[10.5px]">
                                  In stock
                                </span>
                              ) : (
                                <span className="px-1.5 py-0.5 rounded bg-rose-500/10 border border-rose-500/25 text-rose-700 dark:text-rose-300 font-semibold text-[10.5px] whitespace-nowrap">
                                  {s.status === 'new' ? 'New (0 stock)' : `Short ${s.shortage}`}
                                </span>
                              )}
                            </div>

                            <div style={{ width: COL.flow }} className="px-1.5 border-r border-theme-subtle/40 h-full flex items-center gap-1 overflow-hidden">
                              {!workflow.hasWorkflow ? (
                                <span className="text-[10.5px] text-muted italic">No workflow yet</span>
                              ) : used.length > 0 ? (
                                <>
                                  <Link2 size={12} className="text-blue-600 dark:text-blue-400 shrink-0" />
                                  <span
                                    className="font-mono text-[11px] font-bold text-blue-700 dark:text-blue-300 truncate"
                                    title={used.map((u) => `Step ${u.stepNo}: ${u.name}`).join('\n')}
                                  >
                                    {used.map((u) => `#${u.stepNo}`).join(', ')}
                                  </span>
                                </>
                              ) : m.material.trim() ? (
                                <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-[10.5px] font-bold flex items-center gap-1">
                                  <Link2Off size={10} /> Not used
                                </span>
                              ) : null}
                            </div>

                            <div style={{ width: COL.act }} className="h-full flex items-center justify-center">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  removeMaterial(m.id);
                                }}
                                className="p-1 text-muted hover:text-rose-500"
                                title="Delete material"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </div>
                        );
                      })}

                    {!collapsed && (
                      <div
                        onClick={() => addMaterial(part.key)}
                        style={{ height: ROW_H }}
                        className="flex items-center px-4 text-xs text-muted hover:text-emerald-600 hover:bg-emerald-500/5 cursor-pointer border-b border-theme-subtle/40"
                      >
                        <Plus size={13} className="mr-1.5" /> Click to add a material to {part.partName || `Part ${pIdx + 1}`}…
                      </div>
                    )}
                  </React.Fragment>
                );
              })}
            </div>
          </div>

          {/* QUOTED PANEL */}
          {showQuoted && (
            <div className="w-[300px] shrink-0 border-l border-theme-subtle bg-surface2/30 overflow-y-auto" style={{ maxHeight: 'calc(100vh - 440px)', minHeight: 240 }}>
              <div className="sticky top-0 z-10 px-3 bg-gradient-to-b from-surface to-surface2 border-b border-theme-subtle flex items-center justify-between text-[11px] font-bold text-secondary" style={{ height: HEADER_H }}>
                <span>Quoted BOM (Reference)</span>
                <span className="font-mono text-muted">{quotedParts.reduce((s, p) => s + p.materials.length, 0)}</span>
              </div>
              {quotedParts.length === 0 ? (
                <div className="p-4 text-[11px] text-muted italic">
                  No linked quoted BOM for this Work Order. Build the plan directly in the grid.
                </div>
              ) : (
                quotedParts.map((qp, qi) => (
                  <div key={qi} className="border-b border-theme-subtle/60">
                    <div className="px-3 py-1.5 text-[11px] font-extrabold text-primary bg-surface2/60 truncate">{qp.partName}</div>
                    {qp.materials.map((qm) => (
                      <div key={qm.id} className="px-3 py-1.5 flex items-center gap-2 text-[11px] hover:bg-emerald-500/5">
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold text-primary truncate">{qm.material}</div>
                          <div className="font-mono text-[10px] text-muted truncate">
                            {qm.profile} · {qm.spec || '—'} · {qm.qty} {qm.unit}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => copyQuotedMaterial(qm)}
                          title="Add to plan"
                          className="p-1 rounded text-emerald-600 hover:bg-emerald-500/15 shrink-0"
                        >
                          <Plus size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        {/* MATERIAL INFORMATION PANEL */}
        <div className="border-t border-theme-subtle bg-surface2/40">
          <button
            type="button"
            onClick={() => setDetailsOpen((v) => !v)}
            className="w-full flex items-center justify-between px-3 py-1.5 text-[11px] font-bold text-secondary hover:bg-surface2"
          >
            <span className="flex items-center gap-2">
              <Info size={13} className="text-emerald-600" />
              Material Information
              {selectedRow && (
                <span className="font-mono text-primary">
                  {selectedRow.matNo} · {selectedRow.mat.material || 'Untitled'}
                </span>
              )}
            </span>
            {detailsOpen ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
          </button>

          {detailsOpen && selectedRow && selectedInfo && (
            <div className="px-3 pb-3 grid grid-cols-1 lg:grid-cols-3 gap-3 text-xs">
              <div className="space-y-1">
                <div className="text-[10.5px] font-bold text-muted uppercase tracking-wide">Stock Position</div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="p-2 rounded bg-surface border border-theme-subtle">
                    <div className="text-[10px] text-muted">On Hand</div>
                    <div className="font-mono font-bold text-primary">{selectedInfo.onHand}</div>
                  </div>
                  <div className="p-2 rounded bg-surface border border-amber-500/30">
                    <div className="text-[10px] text-muted">Reserved</div>
                    <div className="font-mono font-bold text-amber-600 dark:text-amber-400">{selectedInfo.reserved}</div>
                  </div>
                  <div className={`p-2 rounded bg-surface border ${selectedInfo.shortage > 0 ? 'border-rose-500/40' : 'border-emerald-500/30'}`}>
                    <div className="text-[10px] text-muted">Free</div>
                    <div className={`font-mono font-bold ${selectedInfo.shortage > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                      {selectedInfo.free}
                    </div>
                  </div>
                </div>
                <div className="text-[11px] text-muted">
                  Required <strong className="font-mono text-primary">{selectedRow.mat.qty} {selectedRow.mat.unit}</strong>
                  {selectedInfo.shortage > 0 && (
                    <span className="text-rose-600 dark:text-rose-400 font-bold"> · short {selectedInfo.shortage}</span>
                  )}
                </div>
              </div>

              <div className="space-y-1">
                <div className="text-[10.5px] font-bold text-muted uppercase tracking-wide">Reserved by Other Work Orders</div>
                {selectedInfo.reservedWos.length === 0 ? (
                  <div className="text-[11px] text-muted italic">Not reserved by any other work order.</div>
                ) : (
                  <div className="space-y-1 max-h-[88px] overflow-y-auto">
                    {selectedInfo.reservedWos.map((w: any) => (
                      <button
                        key={w.woId}
                        type="button"
                        onClick={() => navigate(`/production/work-orders?search=${encodeURIComponent(w.orderNo)}`)}
                        className="w-full flex items-center justify-between gap-2 px-2 py-1 rounded bg-surface border border-theme-subtle hover:border-amber-500/50 text-left"
                      >
                        <span className="font-mono font-bold text-primary truncate">{w.orderNo}</span>
                        <span className="font-mono text-amber-600 dark:text-amber-400 shrink-0">{w.qty} {w.unit}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-1">
                <div className="text-[10.5px] font-bold text-muted uppercase tracking-wide">Used in Workflow Steps</div>
                {!workflow.hasWorkflow ? (
                  <div className="text-[11px] text-muted italic">No workflow planned yet. Link steps in the Workflow screen.</div>
                ) : selectedUsage.length === 0 ? (
                  <div className="px-2 py-1.5 rounded bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-[11px] font-semibold">
                    This material is not used by any workflow step.
                  </div>
                ) : (
                  <div className="space-y-1 max-h-[88px] overflow-y-auto">
                    {selectedUsage.map((u) => (
                      <div key={u.stepNo} className="flex items-center gap-2 px-2 py-1 rounded bg-surface border border-theme-subtle">
                        <span className="px-1.5 rounded bg-blue-600 text-white font-mono font-bold text-[10.5px]">#{u.stepNo}</span>
                        <span className="truncate text-primary font-medium">{u.name}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* STATUS BAR */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 px-3 py-1.5 border-t border-theme-subtle bg-slate-800 text-slate-100 text-[11px] font-mono">
          <span>Parts: <strong>{parts.length}</strong></span>
          <span>Materials: <strong>{summary.count}</strong></span>
          <span className={summary.short > 0 ? 'text-red-300' : 'text-emerald-300'}>
            Shortages: <strong>{summary.short}</strong>
          </span>
          {workflow.hasWorkflow ? (
            <>
              <span className={summary.unlinked > 0 ? 'text-amber-300' : 'text-emerald-300'}>
                Unused in workflow: <strong>{summary.unlinked}</strong>
              </span>
              <span className={workflow.noMaterialSteps > 0 ? 'text-amber-300' : 'text-emerald-300'}>
                Workflow steps without material: <strong>{workflow.noMaterialSteps}</strong>
              </span>
              {workflow.broken.length > 0 && (
                <span className="text-red-300">Broken links: <strong>{workflow.broken.length}</strong></span>
              )}
            </>
          ) : (
            <span className="text-slate-400">Workflow not planned yet</span>
          )}
          <span className="ml-auto text-slate-400 hidden md:inline">
            Tip: Save &amp; Send to Stores so Stores can confirm stock or raise MR
          </span>
        </div>
      </div>

      {/* NEW MATERIAL MODAL */}
      {newMatModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-surface border border-theme-subtle rounded-lg shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-4 py-3 border-b border-theme-subtle flex items-center justify-between bg-surface2/50">
              <div className="flex items-center gap-2 font-bold text-sm text-primary">
                <Package size={16} className="text-emerald-600" />
                Add New Material to Inventory &amp; Plan
              </div>
              <button
                type="button"
                onClick={() => setNewMatModalOpen(false)}
                className="text-xs text-muted hover:text-primary px-1.5 py-0.5"
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleCreateNewMaterial} className="p-4 space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-secondary mb-1">Material Name *</label>
                <input
                  required
                  autoFocus
                  value={newMatForm.name}
                  onChange={(e) => setNewMatForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="e.g. EN24 Round Bar Ø50mm"
                  className="w-full px-2.5 py-1.5 rounded bg-surface border border-theme-subtle focus:border-emerald-500 outline-none text-primary"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-secondary mb-1">SKU / Code (Optional)</label>
                  <input
                    value={newMatForm.sku}
                    onChange={(e) => setNewMatForm((f) => ({ ...f, sku: e.target.value }))}
                    placeholder="e.g. RM-EN24-50"
                    className="w-full px-2.5 py-1.5 rounded bg-surface border border-theme-subtle focus:border-emerald-500 outline-none text-primary font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-secondary mb-1">Category</label>
                  <select
                    value={newMatForm.category}
                    onChange={(e) => setNewMatForm((f) => ({ ...f, category: e.target.value }))}
                    className="w-full px-2.5 py-1.5 rounded bg-surface border border-theme-subtle focus:border-emerald-500 outline-none text-primary"
                  >
                    <option value="Raw Material">Raw Material</option>
                    <option value="Hardware / Fasteners">Hardware / Fasteners</option>
                    <option value="Consumables">Consumables</option>
                    <option value="Bought-out">Bought-out</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-secondary mb-1">Profile</label>
                  <select
                    value={newMatForm.profile}
                    onChange={(e) => setNewMatForm((f) => ({ ...f, profile: e.target.value }))}
                    className="w-full px-2 py-1.5 rounded bg-surface border border-theme-subtle focus:border-emerald-500 outline-none text-primary"
                  >
                    {PROFILE_OPTIONS.map((p) => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-secondary mb-1">Unit</label>
                  <input
                    value={newMatForm.unit}
                    onChange={(e) => setNewMatForm((f) => ({ ...f, unit: e.target.value }))}
                    placeholder="pcs / kg / m"
                    className="w-full px-2.5 py-1.5 rounded bg-surface border border-theme-subtle focus:border-emerald-500 outline-none text-primary font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-secondary mb-1">Required Qty</label>
                  <input
                    type="number"
                    min={0.01}
                    step="any"
                    value={newMatForm.qty}
                    onChange={(e) => setNewMatForm((f) => ({ ...f, qty: Number(e.target.value) }))}
                    className="w-full px-2.5 py-1.5 rounded bg-surface border border-theme-subtle focus:border-emerald-500 outline-none text-primary font-mono text-right"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-secondary mb-1">Dimensions / Spec</label>
                  <input
                    value={newMatForm.spec}
                    onChange={(e) => setNewMatForm((f) => ({ ...f, spec: e.target.value }))}
                    placeholder="e.g. Ø50 x 300mm"
                    className="w-full px-2.5 py-1.5 rounded bg-surface border border-theme-subtle focus:border-emerald-500 outline-none text-primary font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-secondary mb-1">Est. Unit Cost</label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={newMatForm.unitCost}
                    onChange={(e) => setNewMatForm((f) => ({ ...f, unitCost: Number(e.target.value) }))}
                    className="w-full px-2.5 py-1.5 rounded bg-surface border border-theme-subtle focus:border-emerald-500 outline-none text-primary font-mono text-right"
                  />
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-theme-subtle">
                <button
                  type="button"
                  onClick={() => setNewMatModalOpen(false)}
                  className="px-3 py-1.5 rounded border border-theme-subtle text-secondary hover:bg-surface2 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={newMatSaving}
                  className="px-4 py-1.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-bold disabled:opacity-50"
                >
                  {newMatSaving ? 'Adding…' : 'Create & Add to Plan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
