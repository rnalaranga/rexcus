import React, { useMemo } from 'react';
import { Package, Layers, ShieldCheck, CheckCircle2, Clock, ArrowRight, X, Printer } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { formatDate } from '@/lib/utils';

interface ActualBomModalProps {
  workOrder: any | null;
  onClose: () => void;
  onPrint?: (wo: any) => void;
}

export const ActualBomModal: React.FC<ActualBomModalProps> = ({ workOrder, onClose, onPrint }) => {
  const parts = useMemo(() => {
    if (!workOrder) return [];
    let rawBom: any[] = [];
    try {
      rawBom = typeof workOrder.bom === 'string' ? JSON.parse(workOrder.bom || '[]') : workOrder.bom || [];
    } catch {
      rawBom = [];
    }
    if (!Array.isArray(rawBom)) return [];

    let matIdx = 1;
    if (rawBom.length > 0 && (rawBom[0]?.autoMats || rawBom[0]?.manualMats || rawBom[0]?.materials)) {
      return rawBom.map((b: any, idx: number) => {
        const list = [...(b.autoMats || []), ...(b.manualMats || []), ...(b.materials || [])];
        return {
          title: b.title || b.partName || `Part ${idx + 1}`,
          qty: Number(b.qty || 1),
          materials: list.map((m: any) => ({
            matNumber: m.matNumber || `Mat #${matIdx++}`,
            material: m.material || m.name || 'Raw Material',
            profile: m.profile || 'Raw Stock',
            spec: m.rawSpec !== undefined ? m.rawSpec : String(m.spec || '').replace(/^\[Mat #\d+\]\s*/, ''),
            qty: Number(m.qty || 1),
            unit: m.unit || 'pcs',
          })),
        };
      });
    }

    return [
      {
        title: workOrder.title || workOrder.productName || 'Job Assembly',
        qty: Number(workOrder.jobQty || 1),
        materials: rawBom.map((m: any) => ({
          matNumber: m.matNumber || `Mat #${matIdx++}`,
          material: m.material || m.name || 'Raw Material',
          profile: m.profile || 'Raw Stock',
          spec: m.rawSpec || m.spec || m.notes || '-',
          qty: Number(m.qty || 1),
          unit: m.unit || 'pcs',
        })),
      },
    ];
  }, [workOrder]);

  const operations = useMemo(() => {
    if (!workOrder) return [];
    if (Array.isArray(workOrder.operations) && workOrder.operations.length > 0) {
      return workOrder.operations;
    }
    try {
      const r = typeof workOrder.routes === 'string' ? JSON.parse(workOrder.routes || '[]') : workOrder.routes || [];
      return Array.isArray(r) ? r : [];
    } catch {
      return [];
    }
  }, [workOrder]);

  const checkpoints = useMemo(() => {
    if (!workOrder) return [];
    try {
      return typeof workOrder.qcCheckpoints === 'string'
        ? JSON.parse(workOrder.qcCheckpoints || '[]')
        : Array.isArray(workOrder.qcCheckpoints)
        ? workOrder.qcCheckpoints
        : [];
    } catch {
      return [];
    }
  }, [workOrder]);

  return (
    <Modal
      isOpen={Boolean(workOrder)}
      onClose={onClose}
      title={workOrder ? `Actual BOM & Planned Workflow — ${workOrder.orderNo || workOrder.id}` : 'Actual BOM'}
      size="xl"
    >
      {workOrder && (
        <div className="space-y-4 max-h-[82vh] overflow-y-auto pr-1">
          {/* Header Summary */}
          <div className="p-4 rounded-xl bg-surface2/50 border border-theme-subtle flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2.5 py-0.5 rounded-md bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 font-mono font-bold text-xs">
                  {workOrder.orderNo || workOrder.id}
                </span>
                {workOrder.qcReadyForFloor ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 text-[11px] font-bold">
                    <CheckCircle2 size={12} /> Ready for Floor
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-500/30 text-[11px] font-bold">
                    <Clock size={12} /> Planned &amp; Submitted
                  </span>
                )}
              </div>
              <h3 className="text-sm font-black text-primary mt-1.5">
                {workOrder.title || workOrder.productName || 'Production Job'}
              </h3>
              <p className="text-xs text-secondary mt-0.5">
                {workOrder.customerCompany || workOrder.customerName || workOrder.customer || 'Customer'} &middot; Batch Qty:{' '}
                <strong className="font-mono text-primary">{workOrder.jobQty || 1}</strong>
                {workOrder.bomSubmittedAt && (
                  <span className="text-muted">
                    {' '}
                    &middot; Submitted {formatDate(workOrder.bomSubmittedAt)}
                    {workOrder.bomSubmittedBy ? ` by ${workOrder.bomSubmittedBy}` : ''}
                  </span>
                )}
              </p>
            </div>

            {onPrint && (
              <Button variant="outline" size="sm" icon={Printer} onClick={() => onPrint(workOrder)} className="text-xs">
                Print Traveler
              </Button>
            )}
          </div>

          {/* Adjusted / Actual BOM Parts */}
          <div className="space-y-3">
            <h4 className="text-xs font-black uppercase tracking-wider text-primary flex items-center gap-1.5">
              <Package size={14} className="text-amber-500" /> Actual Production BOM
            </h4>

            {parts.length === 0 ? (
              <div className="p-6 text-center text-xs text-muted border border-dashed border-theme-subtle rounded-xl">
                No BOM materials recorded.
              </div>
            ) : (
              parts.map((part, pIdx) => (
                <div key={pIdx} className="rounded-xl border border-theme-subtle bg-surface overflow-hidden">
                  <div className="px-4 py-2.5 bg-surface2/60 border-b border-theme-subtle flex items-center justify-between">
                    <span className="text-xs font-bold text-primary">
                      Part {pIdx + 1}: {part.title}
                    </span>
                    <span className="text-[11px] font-mono font-bold text-secondary">
                      Part Qty: {part.qty}
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-surface2/30 text-[10px] uppercase tracking-wider text-muted border-b border-theme-subtle">
                        <tr>
                          <th className="px-3.5 py-2">Mat #</th>
                          <th className="px-3.5 py-2">Material</th>
                          <th className="px-3.5 py-2">Profile / Type</th>
                          <th className="px-3.5 py-2">Dimensions / Spec</th>
                          <th className="px-3.5 py-2 text-right">Qty</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-theme-subtle/50">
                        {part.materials.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="px-3.5 py-4 text-center text-muted italic">
                              No materials in this part group.
                            </td>
                          </tr>
                        ) : (
                          part.materials.map((m: any, mIdx: number) => (
                            <tr key={mIdx}>
                              <td className="px-3.5 py-2 font-mono font-bold text-amber-600 dark:text-amber-400">
                                {m.matNumber}
                              </td>
                              <td className="px-3.5 py-2 font-semibold text-primary">{m.material}</td>
                              <td className="px-3.5 py-2 text-secondary">{m.profile}</td>
                              <td className="px-3.5 py-2 font-mono text-secondary">{m.spec || '-'}</td>
                              <td className="px-3.5 py-2 text-right font-mono font-bold text-primary">
                                {m.qty} {m.unit}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Planned Workflow Steps + QC Points */}
          <div className="space-y-2.5">
            <h4 className="text-xs font-black uppercase tracking-wider text-primary flex items-center gap-1.5">
              <Layers size={14} className="text-rex-500" /> Planned Workflow Steps ({operations.length})
            </h4>

            {operations.length === 0 ? (
              <div className="p-6 text-center text-xs text-muted border border-dashed border-theme-subtle rounded-xl">
                No workflow steps planned yet.
              </div>
            ) : (
              <div className="flex items-center gap-2 overflow-x-auto pb-2">
                {operations.map((op: any, idx: number) => {
                  const opName = op.operationName || op.procName || op.displayOpName || `Step ${idx + 1}`;
                  const stepCps = checkpoints.filter(
                    (c: any) =>
                      String(c.opId || '') === String(op.id) ||
                      String(c.operationName || '').toLowerCase() === String(opName).toLowerCase()
                  );
                  return (
                    <React.Fragment key={op.id || idx}>
                      {idx > 0 && <ArrowRight size={14} className="text-muted shrink-0" />}
                      <div className="p-3 rounded-xl bg-surface2/50 border border-theme-subtle min-w-[175px] shrink-0 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-mono font-bold text-muted">STEP {idx + 1}</span>
                          <span className="text-[10.5px] font-mono font-bold text-emerald-600 dark:text-emerald-400">
                            {Number(op.plannedHours || op.durationValue || 1)}h
                          </span>
                        </div>
                        <div className="text-xs font-bold text-primary truncate">{opName}</div>
                        {stepCps.length > 0 && (
                          <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[10px] font-bold">
                            <ShieldCheck size={10} /> {stepCps.length} QC Point{stepCps.length > 1 ? 's' : ''}
                          </div>
                        )}
                      </div>
                    </React.Fragment>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex justify-end pt-3 border-t border-theme-subtle">
            <Button variant="outline" size="sm" icon={X} onClick={onClose}>
              Close
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
};
