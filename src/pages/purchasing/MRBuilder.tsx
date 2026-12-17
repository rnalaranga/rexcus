import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { 
  ArrowLeft, Save, Plus, Trash2, GitPullRequest, Calendar, Users2, 
  Activity, Building2, ShoppingCart, Printer, CheckCircle2, Clock, 
  AlertCircle, Package, ArrowRight, Briefcase, Tag, X, ExternalLink, Search, Scissors
} from 'lucide-react';
import { GlassCard } from '@/components/ui/GlassCard';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { useInventory } from '@/hooks/useData';
import { createMR, updateMR, fetchMRs, fetchWorkOrders, fetchNextDocumentNumber } from '@/lib/api';
import { usePurchaseOrders } from '@/hooks/usePurchasing';
import { formatCurrency, cn } from '@/lib/utils';
import { ProductAutocomplete } from '@/components/ui/ProductAutocomplete';
import { MRPrintView } from '@/components/purchasing/MRPrintView';
import { printElement } from '@/lib/printElement';
import { exportToPdf } from '@/lib/exportToPdf';
import { useSettings } from '@/contexts/SettingsContext';

interface MRItem {
  id: string;
  inventoryId: string;
  desc: string;
  qty: number;
  uom?: string;
  unitCost?: number;
  workOrderNos?: string[];
  isCutPiece?: boolean;
  cuts?: any[];
  cutLength?: number;
  cutWidth?: number;
  thickness?: number;
  pieces?: number;
  standardLength?: number;
  cutUnit?: string;
}

interface WorkOrderSearchInputProps {
  onSelectWorkOrder: (woNumber: string) => void;
  existingWoNos?: string[];
  availableWorkOrders: any[];
  placeholder?: string;
  className?: string;
  inputClassName?: string;
  buttonLabel?: string;
}

export const WorkOrderSearchInput: React.FC<WorkOrderSearchInputProps> = ({
  onSelectWorkOrder,
  existingWoNos = [],
  availableWorkOrders = [],
  placeholder = "Search WO # or Job Title...",
  className = "",
  inputClassName = "",
  buttonLabel = "Add"
}) => {
  const [query, setQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [coords, setCoords] = useState({ top: 0, left: 0, width: 0 });
  const wrapperRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const updatePosition = () => {
    if (wrapperRef.current) {
      const rect = wrapperRef.current.getBoundingClientRect();
      setCoords({
        top: rect.bottom + window.scrollY,
        left: rect.left + window.scrollX,
        width: Math.max(rect.width, 240)
      });
    }
  };

  useEffect(() => {
    if (isOpen) {
      updatePosition();
      const onScrollOrResize = () => updatePosition();
      window.addEventListener('scroll', onScrollOrResize, true);
      window.addEventListener('resize', onScrollOrResize);
      return () => {
        window.removeEventListener('scroll', onScrollOrResize, true);
        window.removeEventListener('resize', onScrollOrResize);
      };
    }
  }, [isOpen]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const isOutsideWrapper = wrapperRef.current && !wrapperRef.current.contains(e.target as Node);
      const isOutsideList = listRef.current && !listRef.current.contains(e.target as Node);
      if (isOutsideWrapper && isOutsideList) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const trimmedQuery = query.trim().toLowerCase();

  const filtered = availableWorkOrders.filter(w => {
    if (existingWoNos.includes(w.id)) return false;
    if (!trimmedQuery) return true;
    const idMatch = (w.id || '').toLowerCase().includes(trimmedQuery);
    const titleMatch = (w.title || '').toLowerCase().includes(trimmedQuery);
    const customerMatch = (w.customerName || w.customerId || '').toLowerCase().includes(trimmedQuery);
    return idMatch || titleMatch || customerMatch;
  });

  const handleSelect = (woId: string) => {
    const val = woId.trim();
    if (!val) return;
    onSelectWorkOrder(val);
    setQuery('');
    setIsOpen(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (filtered.length > 0 && trimmedQuery) {
        handleSelect(filtered[0].id);
      } else if (query.trim()) {
        handleSelect(query.trim());
      }
    } else if (e.key === 'Escape') {
      setIsOpen(false);
    }
  };

  return (
    <div ref={wrapperRef} className={cn("relative w-full", className)}>
      <div className="flex gap-1 items-center w-full">
        <div className="relative flex-1">
          <input
            type="text"
            value={query}
            onChange={e => {
              setQuery(e.target.value);
              setIsOpen(true);
            }}
            onFocus={() => {
              updatePosition();
              setIsOpen(true);
            }}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            className={cn("w-full bg-surface border border-theme-subtle px-2 py-1 rounded text-xs font-mono focus:border-purple-500 outline-none", inputClassName)}
          />
          {query && (
            <button
              type="button"
              onClick={() => { setQuery(''); setIsOpen(false); }}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 text-muted hover:text-primary text-[11px] leading-none px-1"
            >
              ×
            </button>
          )}
        </div>
        {buttonLabel && (
          <button
            type="button"
            onClick={() => {
              if (filtered.length > 0 && trimmedQuery) {
                handleSelect(filtered[0].id);
              } else if (query.trim()) {
                handleSelect(query.trim());
              }
            }}
            className="px-2 py-1 text-[11px] font-bold rounded bg-purple-500/10 hover:bg-purple-500/20 text-purple-600 dark:text-purple-300 border border-purple-500/20 shrink-0 h-full"
          >
            {buttonLabel}
          </button>
        )}
      </div>

      {isOpen && typeof document !== 'undefined' && createPortal(
        <div
          ref={listRef}
          style={{
            top: coords.top + 4,
            left: coords.left,
            width: coords.width,
            maxHeight: '220px'
          }}
          className="fixed z-[9999] overflow-y-auto bg-surface border border-theme shadow-2xl rounded-xl p-1 animate-fade-in text-left"
        >
          {filtered.length > 0 ? (
            <div className="space-y-0.5">
              <div className="px-2 py-1 text-[9px] font-bold text-muted uppercase tracking-wider border-b border-theme-subtle/50 mb-0.5 flex justify-between">
                <span>Matching Work Orders ({filtered.length})</span>
                <span>Click to Add</span>
              </div>
              {filtered.slice(0, 12).map(w => (
                <div
                  key={w.id}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    handleSelect(w.id);
                  }}
                  className="px-2.5 py-1.5 rounded-lg text-xs hover:bg-purple-500/10 cursor-pointer flex items-center justify-between gap-2 transition-colors group"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono font-bold text-primary group-hover:text-purple-600 dark:group-hover:text-purple-400">
                        {w.id}
                      </span>
                      {w.status && (
                        <span className="text-[9px] px-1 py-0.2 rounded bg-surface2 text-muted border border-theme-subtle">
                          {w.status}
                        </span>
                      )}
                    </div>
                    {w.title && (
                      <p className="text-[10px] text-muted truncate mt-0.5">
                        {w.title}
                      </p>
                    )}
                  </div>
                  <span className="text-[10px] font-bold text-purple-600 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                    + Add
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-2 text-center text-[11px] text-muted">
              <p>No matching work orders.</p>
            </div>
          )}

          {query.trim() && !availableWorkOrders.some(w => w.id.toLowerCase() === trimmedQuery) && (
            <div
              onMouseDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                handleSelect(query.trim());
              }}
              className="mt-1 pt-1 border-t border-theme-subtle/50 px-2 py-1.5 rounded-lg text-xs bg-surface2/40 hover:bg-purple-500/10 cursor-pointer text-purple-600 dark:text-purple-300 font-medium flex items-center justify-between"
            >
              <span className="truncate mr-2">Use manual Job #: <strong>"{query.trim()}"</strong></span>
              <span className="text-[10px] font-bold font-mono shrink-0">↵ Enter</span>
            </div>
          )}
        </div>,
        document.body
      )}
    </div>
  );
};

export const MRBuilder: React.FC = () => {
  const { settings } = useSettings();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const woParam = searchParams.get('wo');
  const { data: inventory } = useInventory();
  const { data: pos } = usePurchaseOrders();

  const [docNo, setDocNo] = useState('');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);

  useEffect(() => {
    if (!id) {
      fetchNextDocumentNumber('material_request', { reserve: false }).then(res => {
        if (res?.formattedNumber) setDocNo(res.formattedNumber);
        else setDocNo('MR-' + Date.now().toString().slice(-4));
      }).catch(err => {
        console.error('Failed to fetch next MR document number:', err);
        setDocNo('MR-' + Date.now().toString().slice(-4));
      });
    }
  }, [id]);
  const [requiredDate, setRequiredDate] = useState('');
  const [requestedBy, setRequestedBy] = useState('Production Supervisor');
  const [department, setDepartment] = useState('Production');
  const [priority, setPriority] = useState('Normal');
  const [status, setStatus] = useState<'pending' | 'approved' | 'partially_ordered' | 'ordered' | 'rejected'>('approved');
  
  // Work Order Numbers
  const [workOrderNos, setWorkOrderNos] = useState<string[]>([]);
  const [workOrderInput, setWorkOrderInput] = useState<string>('');
  const [availableWorkOrders, setAvailableWorkOrders] = useState<any[]>([]);

  // Linked Purchase Orders
  const [poId, setPoId] = useState<string | null>(null);
  const [poIds, setPoIds] = useState<string[]>([]);
  
  const [items, setItems] = useState<MRItem[]>([]);

  // Cut Piece (Sheets / Bars) Modal State
  const [isCutModalOpen, setIsCutModalOpen] = useState(false);
  const [cutInvId, setCutInvId] = useState('');
  const [cutDesc, setCutDesc] = useState('');
  const [cutUnitCost, setCutUnitCost] = useState(0);
  const [cutProfile, setCutProfile] = useState<'sheet' | 'rod'>('sheet');
  const [cutThickness, setCutThickness] = useState<number>(20);
  const [multiCutRows, setMultiCutRows] = useState<Array<{ id: string; length: number; width: number; pieces: number }>>([
    { id: 'cut-1', length: 50, width: 50, pieces: 4 }
  ]);
  const [rodCutLength, setRodCutLength] = useState<number>(200);
  const [rodPieces, setRodPieces] = useState<number>(1);
  const [rodStdLength, setRodStdLength] = useState<number>(6000);

  const handleOpenCutModal = () => {
    setCutInvId('');
    setCutDesc('');
    setCutUnitCost(0);
    setCutProfile('sheet');
    setCutThickness(20);
    setMultiCutRows([{ id: 'cut-' + Date.now(), length: 50, width: 50, pieces: 4 }]);
    setRodCutLength(200);
    setRodPieces(1);
    setRodStdLength(6000);
    setIsCutModalOpen(true);
  };

  const handleAddCutPieceItem = () => {
    const invItem = inventory.find((i: any) => i.id === cutInvId);
    const baseDesc = (cutDesc || invItem?.name || '').trim();
    if (!baseDesc) {
      alert('Please select a material or enter a description.');
      return;
    }

    let cutsArray: any[] = [];
    let finalDesc = baseDesc;
    let totalPcs = 1;

    if (cutProfile === 'sheet') {
      const validRows = multiCutRows.filter(r => r.length > 0 && r.width > 0 && r.pieces > 0);
      if (validRows.length === 0) {
        alert('Please enter at least one cut piece dimension (Length, Width, and Pieces).');
        return;
      }
      cutsArray = validRows.map(r => ({
        length: Number(r.length),
        width: Number(r.width),
        thickness: Number(cutThickness) || 0,
        pieces: Number(r.pieces)
      }));
      totalPcs = cutsArray.reduce((s, c) => s + c.pieces, 0);
      const cutParts = cutsArray.map(c => `${c.length}x${c.width} mm × ${c.pieces} pcs`).join('; ');
      finalDesc = `${baseDesc.replace(/\s*\[Cut.*?\]/i, '').trim()} [Cut: ${cutParts}]`;
    } else {
      const cLen = Number(rodCutLength) || 200;
      const cPcs = Number(rodPieces) || 1;
      cutsArray = [{ length: cLen, pieces: cPcs, thickness: 0 }];
      totalPcs = cPcs;
      finalDesc = `${baseDesc.replace(/\s*\[Cut.*?\]/i, '').trim()} [Cut: ${cLen} mm × ${cPcs} pcs]`;
    }

    setItems(prev => [
      ...prev,
      {
        id: 'MR-CUT-' + Date.now(),
        inventoryId: cutInvId || '',
        desc: finalDesc,
        qty: totalPcs,
        uom: invItem?.unit || 'Nos',
        unitCost: Number(cutUnitCost || invItem?.unitCost || 0),
        workOrderNos: [],
        isCutPiece: true,
        cuts: cutsArray,
        cutLength: cutsArray[0]?.length || 0,
        cutWidth: cutsArray[0]?.width || 0,
        thickness: cutProfile === 'sheet' ? (Number(cutThickness) || 0) : 0,
        pieces: totalPcs,
        standardLength: Number(rodStdLength) || 6000,
        cutUnit: 'mm'
      }
    ]);
    setIsCutModalOpen(false);
  };
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(!!id);

  // Fetch available work orders
  useEffect(() => {
    fetchWorkOrders().then(data => {
      if (Array.isArray(data)) setAvailableWorkOrders(data);
    }).catch(console.error);
  }, []);

  const loadedMrIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (id) {
      if (loadedMrIdRef.current === id) return;
      loadedMrIdRef.current = id;
      setLoading(true);
      fetchMRs().then(allMrs => {
        const existing = allMrs.find((m: any) => m.id === id);
        if (existing) {
          setDocNo(existing.id);
          setDate(existing.date ? existing.date.split('T')[0] : '');
          setRequiredDate(existing.requiredDate ? existing.requiredDate.split('T')[0] : '');
          setRequestedBy(existing.requestedBy || '');
          setDepartment(existing.department || 'Production');
          setPriority(existing.priority || 'Normal');
          setStatus((existing.status as any) || 'approved');
          setPoId(existing.poId || null);

          // Parse linked POs
          const parsedPoIds = Array.isArray(existing.poIds)
            ? existing.poIds
            : (typeof existing.poIds === 'string'
                ? (() => { try { const p = JSON.parse(existing.poIds); return Array.isArray(p) ? p : [existing.poIds]; } catch { return [existing.poIds]; } })()
                : (existing.poId ? [existing.poId] : []));
          setPoIds(parsedPoIds);

          // Parse linked Work Orders
          const parsedWoNos = Array.isArray(existing.workOrderNos)
            ? existing.workOrderNos
            : (typeof existing.workOrderNos === 'string'
                ? (() => { try { const w = JSON.parse(existing.workOrderNos); return Array.isArray(w) ? w : [existing.workOrderNos]; } catch { return [existing.workOrderNos]; } })()
                : (existing.workOrderNo ? [existing.workOrderNo] : []));
          setWorkOrderNos(parsedWoNos);

          setNotes(existing.notes || '');
          const loadedItems = typeof existing.items === 'string' ? JSON.parse(existing.items) : (existing.items || []);
          setItems(loadedItems.map((item: any) => {
            const inv = inventory.find(i => i.id === item.inventoryId);
            return {
              ...item,
              uom: item.uom || inv?.uom || 'units',
              unitCost: item.unitCost !== undefined ? Number(item.unitCost) : (Number(inv?.unitCost) || 0),
              workOrderNos: Array.isArray(item.workOrderNos) 
                ? item.workOrderNos 
                : (typeof item.workOrderNos === 'string' 
                    ? [item.workOrderNos] 
                    : (item.workOrderNo ? [item.workOrderNo] : []))
            };
          }));
        }
      }).catch(console.error).finally(() => setLoading(false));
    }
  }, [id, inventory]);

  // Pre-populate MR from Work Order BOM shortage if ?wo= is provided
  useEffect(() => {
    if (!id && woParam) {
      setLoading(true);
      fetchWorkOrders().then(wos => {
        if (!Array.isArray(wos)) return;
        const targetWO = wos.find((w: any) => w.id === woParam);
        if (!targetWO) return;

        setWorkOrderNos([targetWO.id]);
        if (targetWO.deadline) setRequiredDate(targetWO.deadline.split('T')[0]);
        if (targetWO.priority) setPriority(targetWO.priority);
        setNotes(`Requisition for Work Order ${targetWO.id} (${targetWO.title || ''}) BOM materials.`);

        // Parse BOM items and check inventory stock
        let bomList: any[] = [];
        try {
          bomList = typeof targetWO.bom === 'string' ? JSON.parse(targetWO.bom || '[]') : (targetWO.bom || []);
        } catch (e) { bomList = []; }

        if (Array.isArray(bomList) && bomList.length > 0) {
          const invList = inventory || [];
          const generatedItems: MRItem[] = [];

          bomList.forEach((b: any, idx: number) => {
            const matName = (b.material || '').trim();
            if (!matName) return;

            const norm = matName.toLowerCase();
            const inv = invList.find((i: any) => 
              (i.name && i.name.toLowerCase() === norm) || 
              (i.sku && i.sku.toLowerCase() === norm) ||
              (i.name && i.name.toLowerCase().includes(norm))
            );

            const available = inv ? Number(inv.quantity) || 0 : 0;
            const required = Number(b.qty) || 0;
            const shortage = Math.max(0, required - available);

            // If shortage exists (or if item is missing from inventory), add to MR items
            if (shortage > 0 || !inv) {
              generatedItems.push({
                id: `mri_${Date.now()}_${idx}`,
                inventoryId: inv ? inv.id : '',
                desc: matName,
                qty: shortage > 0 ? shortage : required,
                uom: b.unit || inv?.uom || 'pcs',
                unitCost: Number(b.unitCost) || Number(inv?.unitCost) || 0,
                workOrderNos: [targetWO.id]
              });
            }
          });

          if (generatedItems.length > 0) {
            setItems(generatedItems);
          }
        }
      }).catch(console.error).finally(() => setLoading(false));
    }
  }, [id, woParam, inventory]);

  const hasItemWorkOrders = items.some(item => item.workOrderNos && item.workOrderNos.length > 0);

  const handleAddWorkOrder = (woNumber: string) => {
    const trimmed = woNumber.trim();
    if (!trimmed) return;
    if (hasItemWorkOrders) {
      alert("Job numbers are already assigned to individual items below. Clear item job numbers to use MR-level job numbers.");
      return;
    }
    if (!workOrderNos.includes(trimmed)) {
      setWorkOrderNos([...workOrderNos, trimmed]);
    }
    setWorkOrderInput('');
  };

  const handleRemoveWorkOrder = (woNumber: string) => {
    setWorkOrderNos(workOrderNos.filter(w => w !== woNumber));
  };

  const handleAddItemWorkOrder = (itemId: string, woNumber: string) => {
    const trimmed = woNumber.trim();
    if (!trimmed) return;

    // Mutually exclusive: When assigning job numbers per item, clear header-level MR work orders!
    if (workOrderNos.length > 0) {
      setWorkOrderNos([]);
    }

    setItems(prevItems => prevItems.map(it => {
      if (it.id === itemId) {
        const current = it.workOrderNos || [];
        if (!current.includes(trimmed)) {
          return { ...it, workOrderNos: [...current, trimmed] };
        }
      }
      return it;
    }));
  };

  const handleRemoveItemWorkOrder = (itemId: string, woNumber: string) => {
    setItems(prevItems => prevItems.map(it => {
      if (it.id === itemId) {
        return { ...it, workOrderNos: (it.workOrderNos || []).filter(w => w !== woNumber) };
      }
      return it;
    }));
  };

  const handleClearAllItemWorkOrders = () => {
    setItems(prevItems => prevItems.map(it => ({ ...it, workOrderNos: [] })));
  };

  const addItem = () => {
    setItems([
      ...items, 
      { id: Date.now().toString(), inventoryId: '', desc: '', qty: 1, uom: 'pcs', unitCost: 0, workOrderNos: [] }
    ]);
  };

  const updateItem = (itemId: string, field: string, value: any) => {
    setItems(items.map(item => {
      if (item.id === itemId) {
        const updated = { ...item, [field]: value };
        if (field === 'inventoryId') {
          const invItem = inventory.find(i => i.id === value);
          if (invItem) {
            updated.desc = invItem.name;
            updated.uom = invItem.uom || 'pcs';
            updated.unitCost = Number(invItem.unitCost) || 0;
          }
        }
        return updated;
      }
      return item;
    }));
  };

  const removeItem = (itemId: string) => {
    setItems(items.filter(i => i.id !== itemId));
  };

  // Compute fulfillment status across all linked Purchase Orders
  const linkedPOs = pos.filter((p: any) => {
    const pMrIds = Array.isArray(p.mrIds) ? p.mrIds : (typeof p.mrIds === 'string' ? JSON.parse(p.mrIds || '[]') : [p.mrId].filter(Boolean));
    return p.mrId === docNo || (id && p.mrId === id) || pMrIds.includes(docNo) || (id && pMrIds.includes(id));
  });

  const orderedTotals: Record<string, number> = {};
  for (const p of linkedPOs) {
    const pItems = typeof p.items === 'string' ? JSON.parse(p.items) : (p.items || []);
    for (const it of pItems) {
      if (!it.mrId || it.mrId === docNo || (id && it.mrId === id)) {
        const key = it.inventoryId || it.desc || it.id;
        if (key) {
          orderedTotals[key] = (orderedTotals[key] || 0) + (Number(it.qty) || 0);
        }
      }
    }
  }

  const allPoIds = Array.from(new Set([
    ...poIds,
    ...(poId ? [poId] : []),
    ...linkedPOs.map((p: any) => p.id)
  ]));

  const totalEstimatedCost = items.reduce((sum, item) => sum + ((Number(item.qty) || 0) * (Number(item.unitCost) || 0)), 0);
  const totalUnits = items.reduce((sum, item) => sum + (Number(item.qty) || 0), 0);
  const totalOrderedUnits = items.reduce((sum, item) => sum + Math.min(Number(item.qty) || 0, orderedTotals[item.inventoryId || item.desc || item.id] || 0), 0);
  const totalBalanceUnits = items.reduce((sum, item) => {
    const req = Number(item.qty) || 0;
    const ord = orderedTotals[item.inventoryId || item.desc || item.id] || 0;
    return sum + Math.max(0, req - ord);
  }, 0);

  const handleSave = async () => {
    setSaving(true);
    try {
      const finalWorkOrderNos = hasItemWorkOrders ? [] : workOrderNos;
      const finalWorkOrderNo = hasItemWorkOrders ? null : (workOrderNos[0] || null);

      const payload = {
        id: docNo,
        date,
        requiredDate: requiredDate || null,
        requestedBy,
        department,
        priority,
        status,
        poId: allPoIds[0] || null,
        poIds: JSON.stringify(allPoIds),
        workOrderNo: finalWorkOrderNo,
        workOrderNos: JSON.stringify(finalWorkOrderNos),
        items,
        notes
      };

      if (id) {
        await updateMR(id, payload);
      } else {
        await createMR(payload);
      }
      navigate('/purchasing');
    } catch (e) {
      console.error(e);
      alert('Failed to save Material Request');
    } finally {
      setSaving(false);
    }
  };

  const handleConvertToPO = () => {
    navigate(`/purchasing/po-builder?mr=${docNo}`);
  };

  const exportPDF = () => {
    exportToPdf('mr-print-section', `Material_Request_${docNo}.pdf`);
  };

  const handlePrint = () => {
    printElement('mr-print-section', `Material_Request_${docNo}`);
  };

  if (loading) {
    return (
      <div className="h-full flex items-center justify-center p-8 text-muted animate-pulse">
        Loading Material Request {id}...
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col bg-background overflow-hidden relative">
      {/* TOPBAR */}
      <div className="flex items-center justify-between px-5 py-3 border-b border-theme-subtle bg-surface/60 backdrop-blur shrink-0 z-10">
        <div className="flex items-center gap-3">
          <button 
            onClick={() => navigate('/purchasing')} 
            className="p-2 hover:bg-surface2 rounded-lg transition-colors text-muted hover:text-primary"
            title="Back to Purchasing"
          >
            <ArrowLeft size={17} />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-black text-primary tracking-tight">Material Requisition</h1>
              <span className={`text-[10px] px-2 py-0.5 rounded font-mono font-bold uppercase border ${
                status === 'ordered' 
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-500' 
                  : status === 'partially_ordered'
                  ? 'bg-amber-500/10 border-amber-500/30 text-amber-500'
                  : status === 'approved' 
                  ? 'bg-blue-500/10 border-blue-500/30 text-blue-500' 
                  : status === 'rejected'
                  ? 'bg-red-500/10 border-red-500/30 text-red-500'
                  : 'bg-zinc-500/10 border-zinc-500/30 text-muted'
              }`}>
                {status === 'partially_ordered' ? 'Partially Ordered' : status}
              </span>
            </div>
            <p className="text-[11px] text-muted mt-0.5">
              {docNo} • {department} Department
              {hasItemWorkOrders ? (
                <span className="ml-2 text-purple-500 font-mono font-bold">
                  Jobs: {Array.from(new Set(items.flatMap(i => i.workOrderNos || []))).join(', ')} (Per Item)
                </span>
              ) : workOrderNos.length > 0 ? (
                <span className="ml-2 text-purple-500 font-mono font-bold">
                  WO: {workOrderNos.join(', ')}
                </span>
              ) : null}
              {allPoIds.length > 0 && (
                <span className="ml-2 text-emerald-500 font-mono font-bold">
                  POs: {allPoIds.join(', ')}
                </span>
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" icon={Printer} onClick={handlePrint}>
            Print MR
          </Button>
          <Button variant="ghost" size="sm" icon={Printer} onClick={exportPDF}>
            Export PDF
          </Button>

          {/* Quick Convert to PO button */}
          {totalBalanceUnits > 0 || status !== 'ordered' ? (
            <Button 
              variant="outline" 
              size="sm" 
              icon={ShoppingCart} 
              onClick={handleConvertToPO}
              className="border-rex-500/30 text-rex-600 dark:text-rex-300 hover:bg-rex-500/10"
            >
              {totalOrderedUnits > 0 ? `Create PO (Bal: ${totalBalanceUnits})` : 'Convert to PO'}
            </Button>
          ) : (
            <Button 
              variant="ghost" 
              size="sm" 
              icon={ShoppingCart} 
              onClick={handleConvertToPO}
              className="text-xs text-muted hover:text-primary"
              title="Issue another Purchase Order against this Material Request"
            >
              + Additional PO
            </Button>
          )}

          {allPoIds.length > 0 && (
            <Button 
              variant="outline" 
              size="sm" 
              icon={ArrowRight} 
              onClick={() => navigate(`/purchasing/po-builder/${allPoIds[allPoIds.length - 1]}`)}
              className="border-emerald-500/30 text-emerald-500 hover:bg-emerald-500/10 font-medium"
            >
              View PO ({allPoIds[allPoIds.length - 1]})
            </Button>
          )}

          <Button 
            variant="primary" 
            size="sm" 
            icon={Save} 
            onClick={handleSave} 
            disabled={saving}
          >
            {saving ? 'Saving...' : id ? 'Update Request' : 'Submit Request'}
          </Button>
        </div>
      </div>

      {/* ALERT BANNER IF PARTIALLY ORDERED */}
      {(status === 'partially_ordered' || (totalOrderedUnits > 0 && totalBalanceUnits > 0)) && (
        <div className="bg-amber-500/10 border-b border-amber-500/20 px-5 py-2.5 flex items-center justify-between text-xs text-amber-600 dark:text-amber-400">
          <div className="flex items-center gap-2">
            <Clock size={16} />
            <span>
              This Material Request is <strong>Partially Ordered</strong> ({totalOrderedUnits} ordered, <strong>{totalBalanceUnits} units remaining</strong>).
              Linked POs: {allPoIds.join(', ')}.
            </span>
          </div>
          <button 
            onClick={handleConvertToPO} 
            className="font-bold underline hover:text-amber-300 flex items-center gap-1"
          >
            Create PO for Balance ({totalBalanceUnits} units) <ArrowRight size={12} />
          </button>
        </div>
      )}

      {/* ALERT BANNER IF FULLY ORDERED */}
      {status === 'ordered' && totalBalanceUnits <= 0 && allPoIds.length > 0 && (
        <div className="bg-emerald-500/10 border-b border-emerald-500/20 px-5 py-2.5 flex items-center justify-between text-xs text-emerald-600 dark:text-emerald-400">
          <div className="flex items-center gap-2">
            <CheckCircle2 size={16} />
            <span>This Material Request is <strong>100% Fulfilled</strong> across Purchase Orders: {allPoIds.join(', ')}.</span>
          </div>
          <button 
            onClick={() => navigate(`/purchasing/po-builder/${allPoIds[allPoIds.length - 1]}`)} 
            className="font-bold underline hover:text-emerald-300 flex items-center gap-1"
          >
            Open Latest Purchase Order <ArrowRight size={12} />
          </button>
        </div>
      )}

      {/* MAIN SCROLL AREA */}
      <div className="flex-1 overflow-y-auto p-5 space-y-5">
        <div className="grid grid-cols-1 xl:grid-cols-4 gap-5">
          {/* META CARD */}
          <div className="xl:col-span-1 space-y-5">
             <GlassCard className="p-5 border-t-2 border-t-blue-500">
               <h2 className="text-[12px] font-black uppercase tracking-widest text-blue-500 flex items-center gap-2 mb-4">
                  <GitPullRequest size={16} /> Request Details
               </h2>
               <div className="space-y-4">
                  <div>
                    <label className="block text-[11px] font-bold text-muted uppercase mb-1">Request ID</label>
                    <input 
                      type="text" 
                      value={docNo} 
                      disabled={!!id} 
                      onChange={e => setDocNo(e.target.value)} 
                      className="w-full bg-surface border border-theme-subtle px-3 py-2 rounded-lg text-xs font-mono font-bold" 
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-muted uppercase mb-1">Workflow Status</label>
                    <select 
                      value={status} 
                      onChange={e => setStatus(e.target.value as any)} 
                      className="w-full bg-surface border border-theme-subtle px-3 py-2 rounded-lg text-xs font-bold"
                    >
                      <option value="pending">Pending Approval</option>
                      <option value="approved">Approved for Purchasing</option>
                      <option value="partially_ordered">Partially Ordered</option>
                      <option value="ordered">Ordered (100% Fulfilled)</option>
                      <option value="rejected">Rejected / Cancelled</option>
                    </select>
                  </div>

                  {/* LINKED WORK ORDERS (HEADER LEVEL vs PER-ITEM) */}
                  {hasItemWorkOrders ? (
                    <div className="p-3 bg-purple-500/10 rounded-xl border border-purple-500/30 space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="text-[11px] font-bold text-purple-600 dark:text-purple-300 uppercase tracking-wide flex items-center gap-1.5">
                          <Briefcase size={13} /> Work Order No(s)
                        </label>
                        <span className="text-[9px] font-bold uppercase tracking-wider bg-purple-500/20 text-purple-700 dark:text-purple-200 px-1.5 py-0.5 rounded">
                          Per-Item Mode
                        </span>
                      </div>
                      <p className="text-[11px] text-muted leading-tight">
                        Job numbers are assigned to individual items below. MR-level job number input is disabled.
                      </p>
                      
                      {/* Summary of all unique job numbers used across items */}
                      <div className="flex flex-wrap gap-1 pt-1">
                        {Array.from(new Set(items.flatMap(i => i.workOrderNos || []))).map(wo => (
                          <span 
                            key={wo} 
                            className="inline-flex items-center gap-1 px-2 py-0.5 bg-purple-500/20 text-purple-700 dark:text-purple-200 border border-purple-500/30 rounded-md text-xs font-mono font-bold"
                          >
                            {wo}
                          </span>
                        ))}
                      </div>

                      <button
                        type="button"
                        onClick={handleClearAllItemWorkOrders}
                        className="text-[10px] text-purple-600 dark:text-purple-400 hover:underline pt-1 block"
                      >
                        Switch back to MR-level job number (clear item jobs)
                      </button>
                    </div>
                  ) : (
                    <div className="p-3 bg-surface2/60 rounded-xl border border-theme-subtle/80 space-y-2.5">
                      <label className="block text-[11px] font-bold text-purple-500 uppercase tracking-wide flex items-center justify-between">
                        <span className="flex items-center gap-1.5"><Briefcase size={13} /> Work Order No(s)</span>
                        <span className="text-[10px] text-muted font-normal">Entire MR</span>
                      </label>

                      {/* Chips for Selected Work Orders */}
                      {workOrderNos.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {workOrderNos.map((wo) => (
                            <span 
                              key={wo} 
                              className="inline-flex items-center gap-1 px-2 py-0.5 bg-purple-500/10 text-purple-600 dark:text-purple-300 border border-purple-500/30 rounded-md text-xs font-mono font-bold"
                            >
                              {wo}
                              <button 
                                type="button" 
                                onClick={() => handleRemoveWorkOrder(wo)}
                                className="hover:text-red-500 transition-colors ml-0.5"
                                title={`Remove ${wo}`}
                              >
                                <X size={11} />
                              </button>
                            </span>
                          ))}
                        </div>
                      )}

                      {/* Searchable Work Order Input (Type to search from Work Orders) */}
                      <WorkOrderSearchInput
                        onSelectWorkOrder={handleAddWorkOrder}
                        existingWoNos={workOrderNos}
                        availableWorkOrders={availableWorkOrders}
                        placeholder="Search WO #, Title or type..."
                        buttonLabel="Add"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block text-[11px] font-bold text-muted uppercase mb-1 flex items-center gap-1.5">
                      <Calendar size={12}/> Request Date
                    </label>
                    <input 
                      type="date" 
                      value={date} 
                      onChange={e => setDate(e.target.value)} 
                      className="w-full bg-surface border border-theme-subtle px-3 py-2 rounded-lg text-xs" 
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-muted uppercase mb-1 flex items-center gap-1.5">
                      <Calendar size={12}/> Required By Date
                    </label>
                    <input 
                      type="date" 
                      value={requiredDate} 
                      onChange={e => setRequiredDate(e.target.value)} 
                      className="w-full bg-surface border border-theme-subtle px-3 py-2 rounded-lg text-xs font-medium focus:border-blue-500" 
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-muted uppercase mb-1 flex items-center gap-1.5">
                      <Users2 size={12}/> Requested By
                    </label>
                    <input 
                      type="text" 
                      value={requestedBy} 
                      onChange={e => setRequestedBy(e.target.value)} 
                      className="w-full bg-surface border border-theme-subtle px-3 py-2 rounded-lg text-xs" 
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-muted uppercase mb-1 flex items-center gap-1.5">
                      <Building2 size={12}/> Department
                    </label>
                    <select 
                      value={department} 
                      onChange={e => setDepartment(e.target.value)} 
                      className="w-full bg-surface border border-theme-subtle px-3 py-2 rounded-lg text-xs"
                    >
                      <option>Production</option>
                      <option>Maintenance</option>
                      <option>R&D</option>
                      <option>Quality Control</option>
                      <option>Admin</option>
                      <option>Logistics</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-muted uppercase mb-1 flex items-center gap-1.5">
                      <Activity size={12}/> Priority Level
                    </label>
                    <select 
                      value={priority} 
                      onChange={e => setPriority(e.target.value)} 
                      className={`w-full border px-3 py-2 rounded-lg text-xs font-bold ${
                        priority === 'High' ? 'bg-red-500/10 border-red-500 text-red-500' :
                        priority === 'Low' ? 'bg-blue-500/10 border-blue-500 text-blue-500' : 
                        'bg-surface border-theme-subtle'
                      }`}
                    >
                      <option value="Low">Low</option>
                      <option value="Normal">Normal</option>
                      <option value="High">High / Urgent</option>
                    </select>
                  </div>

                  {allPoIds.length > 0 && (
                    <div className="pt-2 border-t border-theme-subtle">
                      <label className="block text-[11px] font-bold text-muted uppercase mb-1">
                        Linked Purchase Orders ({allPoIds.length})
                      </label>
                      <div className="space-y-1.5 max-h-36 overflow-y-auto">
                        {allPoIds.map((pid: string) => (
                          <div key={pid} className="p-2 bg-surface2 rounded-lg border border-theme-subtle flex items-center justify-between">
                            <span className="font-mono text-xs font-bold text-primary">{pid}</span>
                            <button 
                              onClick={() => navigate(`/purchasing/po-builder/${pid}`)}
                              className="text-[11px] text-blue-500 hover:underline flex items-center gap-1"
                            >
                              View <ArrowRight size={10} />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
               </div>
             </GlassCard>

             {/* ESTIMATED TOTALS CARD */}
             <GlassCard className="p-4 border-theme-subtle bg-surface/40 space-y-2">
               <h3 className="text-[11px] font-bold uppercase tracking-wider text-muted">Estimation & Balance Summary</h3>
               <div className="flex justify-between text-xs">
                 <span className="text-secondary">Line Items:</span>
                 <span className="font-bold text-primary">{items.length}</span>
               </div>
               <div className="flex justify-between text-xs">
                 <span className="text-secondary">Total Requested Units:</span>
                 <span className="font-bold text-primary font-mono">{totalUnits}</span>
               </div>
               <div className="flex justify-between text-xs">
                 <span className="text-secondary">Total Ordered in POs:</span>
                 <span className="font-bold text-emerald-500 font-mono">{totalOrderedUnits}</span>
               </div>
               <div className="flex justify-between text-xs border-t border-theme-subtle pt-1.5">
                 <span className="text-secondary font-bold">Remaining to Order:</span>
                 <span className={`font-mono font-bold ${totalBalanceUnits > 0 ? 'text-amber-500' : 'text-emerald-500'}`}>
                   {totalBalanceUnits} units
                 </span>
               </div>
               <div className="flex justify-between text-xs border-t border-theme-subtle pt-2">
                 <span className="text-secondary font-bold">Est. Total Cost:</span>
                 <span className="font-black text-emerald-500">{formatCurrency(totalEstimatedCost)}</span>
               </div>
             </GlassCard>
          </div>

          {/* RIGHT COLUMN (Items & Remarks) */}
          <div className="xl:col-span-3 space-y-5">
            <GlassCard className="p-0 overflow-hidden border border-theme-subtle">
              <div className="px-5 py-3 border-b border-theme-subtle bg-surface/30 flex justify-between items-center">
                <div>
                  <h2 className="text-[12px] font-black uppercase tracking-widest text-primary flex items-center gap-2">
                    <Package size={16} /> Required Materials & Specifications
                  </h2>
                  <p className="text-[10px] text-muted">Track requested quantities, amounts already ordered across POs, and remaining balances.</p>
                </div>
                <div className="flex items-center gap-2">
                  <Button variant="ghost" size="sm" icon={Scissors} onClick={handleOpenCutModal} className="text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 border border-amber-500/30">
                    Add Cut Piece (Bars / Sheets)
                  </Button>
                  <Button variant="ghost" size="sm" icon={Plus} onClick={addItem} className="text-primary hover:bg-primary/10">
                    Add Item
                  </Button>
                </div>
              </div>

              <div className="overflow-x-auto min-h-[300px]">
                <table className="w-full text-left whitespace-nowrap">
                  <thead className="bg-surface/50 border-b border-theme-subtle">
                    <tr className="text-[10px] uppercase tracking-widest text-muted">
                      <th className="px-4 py-3 w-10 text-center">#</th>
                      <th className="px-3 py-3">Material / Item</th>
                      <th className="px-3 py-3 min-w-[180px]">Job / WO No(s)</th>
                      <th className="px-3 py-3 text-center">In Stock</th>
                      <th className="px-3 py-3 text-right">Req. Qty</th>
                      <th className="px-3 py-3 text-right">Ordered in POs</th>
                      <th className="px-3 py-3 text-right">Balance to Order</th>
                      <th className="px-3 py-3 text-right">Est. Unit Cost</th>
                      <th className="px-3 py-3 text-right">Est. Total</th>
                      <th className="px-4 py-3 text-center"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-theme-subtle/50">
                    {items.map((item, idx) => {
                      const invItem = inventory.find(i => i.id === item.inventoryId);
                      const currentStock = invItem ? (Number(invItem.quantity) || 0) : null;
                      const lineCost = (Number(item.qty) || 0) * (Number(item.unitCost) || 0);

                      const itemKey = item.inventoryId || item.desc || item.id;
                      const ord = orderedTotals[itemKey] || 0;
                      const req = Number(item.qty) || 0;
                      const bal = Math.max(0, req - ord);
                      const isFulfilled = ord >= req && req > 0;
                      const isPartial = ord > 0 && ord < req;

                      return (
                        <tr key={item.id} className="hover:bg-surface/30 transition-colors">
                          <td className="p-3 pl-4 text-center text-xs font-bold text-muted align-top pt-4">
                            {idx + 1}
                          </td>
                          <td className="p-3">
                            <div className="flex flex-col gap-1.5 max-w-md">
                              <ProductAutocomplete 
                                value={item.inventoryId} 
                                onChange={(val) => updateItem(item.id, 'inventoryId', val)} 
                                products={inventory}
                                placeholder="Search material / SKU..."
                                className="text-xs py-1"
                              />
                              <input 
                                type="text" 
                                value={item.desc} 
                                onChange={e => updateItem(item.id, 'desc', e.target.value)} 
                                placeholder="Specifications, grade, or reason for requirement..." 
                                className="w-full bg-transparent border border-theme-subtle/50 hover:border-theme-subtle focus:border-theme-subtle px-2 py-1 rounded text-[11px] text-secondary" 
                              />
                              {item.isCutPiece && (
                                <div className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/10 border border-amber-500/30 text-[10px] font-bold text-amber-600 dark:text-amber-400 w-fit">
                                  <Scissors size={10} />
                                  <span>
                                    Cut Piece{item.thickness ? ` (${item.thickness}mm)` : ''}: {item.pieces || item.qty} pcs
                                  </span>
                                </div>
                              )}
                            </div>
                          </td>
                          <td className="p-3 align-top">
                            <div className="space-y-1.5 max-w-[190px]">
                              {/* Selected Chips */}
                              {(item.workOrderNos && item.workOrderNos.length > 0) && (
                                <div className="flex flex-wrap gap-1">
                                  {item.workOrderNos.map((wo) => (
                                    <span 
                                      key={wo} 
                                      className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-purple-500/15 text-purple-700 dark:text-purple-300 border border-purple-500/30 rounded text-[10px] font-mono font-bold"
                                    >
                                      {wo}
                                      <button 
                                        type="button" 
                                        onClick={() => handleRemoveItemWorkOrder(item.id, wo)}
                                        className="hover:text-red-500 transition-colors ml-0.5"
                                        title={`Remove ${wo}`}
                                      >
                                        <X size={10} />
                                      </button>
                                    </span>
                                  ))}
                                </div>
                              )}

                              {/* Searchable Work Order Input (Type to search from Work Orders) */}
                              <WorkOrderSearchInput
                                onSelectWorkOrder={(wo) => handleAddItemWorkOrder(item.id, wo)}
                                existingWoNos={item.workOrderNos || []}
                                availableWorkOrders={availableWorkOrders}
                                placeholder="Search WO #..."
                                inputClassName="text-[10px] py-0.5 px-1.5"
                                buttonLabel="+"
                              />
                            </div>
                          </td>
                          <td className="p-3 text-center align-top pt-4">
                            {currentStock !== null ? (
                              <span className={`text-[10px] px-2 py-0.5 rounded font-mono font-bold ${
                                currentStock <= 0 
                                  ? 'bg-red-500/10 text-red-500 border border-red-500/20' 
                                  : currentStock < (Number(item.qty) || 0) 
                                  ? 'bg-amber-500/10 text-amber-500 border border-amber-500/20' 
                                  : 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20'
                              }`}>
                                {currentStock} {invItem?.uom || ''}
                              </span>
                            ) : (
                              <span className="text-[10px] text-muted">-</span>
                            )}
                          </td>
                          <td className="p-3 text-right align-top pt-3">
                            <div className="flex items-center justify-end gap-1">
                              <input 
                                type="number" 
                                min="1"
                                value={item.qty} 
                                onChange={e => updateItem(item.id, 'qty', Number(e.target.value))} 
                                className="w-20 bg-surface border border-theme-subtle px-2 py-1.5 rounded text-xs text-right font-bold focus:border-blue-500" 
                              />
                              <span className="text-[10px] text-muted font-mono w-8">{item.uom || 'units'}</span>
                            </div>
                          </td>
                          <td className="p-3 text-right align-top pt-4 font-mono text-xs">
                            <span className={ord > 0 ? "font-bold text-emerald-500" : "text-muted"}>
                              {ord} {item.uom || ''}
                            </span>
                          </td>
                          <td className="p-3 text-right align-top pt-4 font-mono text-xs">
                            <span className={`px-2 py-0.5 rounded font-bold text-[11px] ${
                              isFulfilled 
                                ? 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20' 
                                : isPartial 
                                ? 'bg-amber-500/10 text-amber-500 border border-amber-500/20' 
                                : 'text-primary'
                            }`}>
                              {bal} {item.uom || ''}
                            </span>
                          </td>
                          <td className="p-3 text-right align-top pt-3">
                            <input 
                              type="number" 
                              step="0.01"
                              value={item.unitCost} 
                              onChange={e => updateItem(item.id, 'unitCost', Number(e.target.value))} 
                              className="w-24 bg-surface border border-theme-subtle px-2 py-1.5 rounded text-xs text-right font-mono focus:border-blue-500" 
                            />
                          </td>
                          <td className="p-3 text-right align-top pt-4 font-mono font-bold text-xs text-primary">
                            {formatCurrency(lineCost)}
                          </td>
                          <td className="p-3 pr-4 align-top text-center pt-3.5">
                            <button 
                              onClick={() => removeItem(item.id)} 
                              className="p-1.5 text-red-500/50 hover:text-red-500 hover:bg-red-500/10 rounded transition-all"
                              title="Delete Item"
                            >
                              <Trash2 size={14}/>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                    {items.length === 0 && (
                      <tr>
                        <td colSpan={10} className="p-8 text-center text-muted text-xs">
                          No materials requested yet. Click "Add Item" to add requested materials.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {items.length > 0 && (
                <div className="p-4 bg-surface/30 border-t border-theme-subtle flex justify-between items-center">
                  <span className="text-xs text-muted">{items.length} items listed</span>
                  <div className="flex items-center gap-4">
                    <span className="text-xs text-secondary font-bold">Estimated Grand Total:</span>
                    <span className="text-base font-black text-emerald-500 font-mono">
                      {formatCurrency(totalEstimatedCost)}
                    </span>
                  </div>
                </div>
              )}
            </GlassCard>

            <GlassCard className="p-5">
              <label className="block text-[11px] font-bold text-muted uppercase mb-2">
                Justification / Usage Purpose / Notes
              </label>
              <textarea 
                value={notes} 
                onChange={e => setNotes(e.target.value)} 
                rows={3} 
                placeholder="Mention why these materials are needed, e.g. for Work Order WO-XXXX, maintenance, or minimum threshold replenishment..."
                className="w-full bg-surface border border-theme-subtle px-3 py-2 rounded-lg text-xs leading-relaxed" 
              />
            </GlassCard>
          </div>
        </div>
      </div>

      {/* HIDDEN PRINT / PDF TEMPLATE (REX STANDARD FORMAT) */}
      <div style={{ display: 'none' }}>
        <MRPrintView
          mr={{
            id: docNo,
            date,
            requiredDate,
            department,
            priority,
            requestedBy,
            status,
            workOrderNos,
            workOrderNo: workOrderNos[0] || '',
            items: items.map(it => ({
              inventoryId: it.inventoryId,
              desc: inventory.find(i => i.id === it.inventoryId)?.name || it.desc || it.inventoryId,
              qty: it.qty,
              unit: it.uom || 'Nos',
              notes: (it.workOrderNos && it.workOrderNos.length > 0)
                ? `Job/WO: ${it.workOrderNos.join(', ')}`
                : (it.desc || '-')
            })),
            notes
          }}
          settings={settings}
        />
      </div>

      {/* CUT PIECE (BARS / SHEETS) MODAL */}
      <Modal
        isOpen={isCutModalOpen}
        onClose={() => setIsCutModalOpen(false)}
        title="Add Cut Piece Requirement (Bars / Sheets)"
      >
        <div className="space-y-4 text-xs">
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-muted mb-1">Select Material / Stock Item</label>
            <ProductAutocomplete
              value={cutInvId}
              onChange={(val) => {
                setCutInvId(val);
                const found = inventory.find((i: any) => i.id === val);
                if (found) {
                  setCutDesc(found.name || '');
                  setCutUnitCost(Number(found.unitCost || 0));
                }
              }}
              products={inventory}
              placeholder="Search bar, rod, sheet, or plate..."
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label className="block text-[10px] font-bold uppercase tracking-wider text-muted mb-1">Material Description</label>
              <input
                type="text"
                value={cutDesc}
                onChange={e => setCutDesc(e.target.value)}
                placeholder="e.g. MS Plate 20mm / Bright Shaft 40mm"
                className="w-full bg-surface border border-theme-subtle px-3 py-1.5 rounded text-xs text-primary"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-muted mb-1">Est. Unit Cost</label>
              <input
                type="number"
                min="0"
                step="any"
                value={cutUnitCost}
                onChange={e => setCutUnitCost(Number(e.target.value))}
                className="w-full bg-surface border border-theme-subtle px-3 py-1.5 rounded text-xs font-mono text-primary"
              />
            </div>
          </div>

          <div className="bg-surface/50 border border-theme-subtle p-3 rounded-lg space-y-3">
            <div className="flex items-center gap-4 text-xs font-semibold">
              <span className="text-[10px] uppercase tracking-wider text-muted font-bold">Profile:</span>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  name="mrCutProfile"
                  checked={cutProfile === 'sheet'}
                  onChange={() => setCutProfile('sheet')}
                />
                <span>Sheet / Plate (Thickness × L × W)</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  name="mrCutProfile"
                  checked={cutProfile === 'rod'}
                  onChange={() => setCutProfile('rod')}
                />
                <span>Bar / Rod / Shaft</span>
              </label>
            </div>

            {cutProfile === 'sheet' ? (
              <div className="space-y-2">
                <div className="w-36">
                  <label className="block text-[10px] font-bold text-muted uppercase mb-1">Thickness (mm)</label>
                  <input
                    type="number"
                    min="0.1"
                    step="any"
                    value={cutThickness}
                    onChange={e => setCutThickness(Number(e.target.value))}
                    className="w-full bg-surface border border-theme-subtle px-2 py-1 rounded text-xs font-mono font-bold"
                  />
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-muted">Cut Dimensions:</span>
                  <button
                    type="button"
                    onClick={() => setMultiCutRows(prev => [...prev, { id: 'cut-' + Date.now(), length: 50, width: 50, pieces: 1 }])}
                    className="text-[10px] text-primary hover:underline font-bold flex items-center gap-0.5"
                  >
                    <Plus size={10} /> Add Cut Row
                  </button>
                </div>
                <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                  {multiCutRows.map((r, rIdx) => (
                    <div key={r.id} className="flex items-center gap-2 bg-surface2/60 p-1.5 rounded border border-theme-subtle text-xs">
                      <span className="text-[10px] font-mono text-muted w-4">{rIdx + 1}.</span>
                      <input
                        type="number"
                        min="1"
                        value={r.length}
                        onChange={e => {
                          const n = [...multiCutRows];
                          n[rIdx].length = Number(e.target.value);
                          setMultiCutRows(n);
                        }}
                        className="w-16 bg-surface border border-theme-subtle px-1.5 py-1 rounded text-xs font-mono text-center font-bold"
                      />
                      <span className="text-muted">×</span>
                      <input
                        type="number"
                        min="1"
                        value={r.width}
                        onChange={e => {
                          const n = [...multiCutRows];
                          n[rIdx].width = Number(e.target.value);
                          setMultiCutRows(n);
                        }}
                        className="w-16 bg-surface border border-theme-subtle px-1.5 py-1 rounded text-xs font-mono text-center font-bold"
                      />
                      <span className="text-muted text-[10px]">mm ×</span>
                      <input
                        type="number"
                        min="1"
                        value={r.pieces}
                        onChange={e => {
                          const n = [...multiCutRows];
                          n[rIdx].pieces = Number(e.target.value);
                          setMultiCutRows(n);
                        }}
                        className="w-14 bg-surface border-2 border-primary/50 px-1.5 py-1 rounded text-xs font-mono text-center font-bold text-primary"
                      />
                      <span className="text-[10px] text-muted">pcs</span>
                      {multiCutRows.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setMultiCutRows(prev => prev.filter((_, idx) => idx !== rIdx))}
                          className="p-1 hover:bg-rose-500/10 text-muted hover:text-rose-500 rounded ml-auto"
                        >
                          <Trash2 size={12} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-bold pt-1">
                  Total Pieces: {multiCutRows.reduce((s, r) => s + (Number(r.pieces) || 0), 0)} pcs
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-[10px] font-bold text-muted uppercase mb-1">Cut Length (mm)</label>
                  <input
                    type="number"
                    min="1"
                    value={rodCutLength}
                    onChange={e => setRodCutLength(Number(e.target.value))}
                    className="w-full bg-surface border border-theme-subtle px-2 py-1.5 rounded text-xs font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-muted uppercase mb-1">Pieces (Qty)</label>
                  <input
                    type="number"
                    min="1"
                    value={rodPieces}
                    onChange={e => setRodPieces(Number(e.target.value))}
                    className="w-full bg-surface border-2 border-primary/50 px-2 py-1.5 rounded text-xs font-mono font-bold text-primary"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-muted uppercase mb-1">Std Bar Len (mm)</label>
                  <input
                    type="number"
                    min="1"
                    value={rodStdLength}
                    onChange={e => setRodStdLength(Number(e.target.value))}
                    className="w-full bg-surface border border-theme-subtle px-2 py-1.5 rounded text-xs font-mono"
                  />
                </div>
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" size="sm" onClick={() => setIsCutModalOpen(false)}>Cancel</Button>
            <Button variant="primary" size="sm" icon={Scissors} onClick={handleAddCutPieceItem} className="bg-amber-600 hover:bg-amber-700 text-white">
              Add Cut Piece to MR
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
