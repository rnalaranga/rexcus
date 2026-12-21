import React, { useState } from 'react';
import { Layers, PenTool, ArrowRight } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';

interface MaterialPlanRouteModalProps {
  isOpen: boolean;
  onClose: () => void;
  workOrder: any | null;
  onSelectDesigner: (wo: any) => Promise<void>;
  onSelectDirectBom: (wo: any) => void;
}

export const MaterialPlanRouteModal: React.FC<MaterialPlanRouteModalProps> = ({
  isOpen,
  onClose,
  workOrder,
  onSelectDesigner,
  onSelectDirectBom,
}) => {
  const [submitting, setSubmitting] = useState(false);

  if (!workOrder) return null;

  const handleDesigner = async () => {
    setSubmitting(true);
    try {
      await onSelectDesigner(workOrder);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const handleDirectBom = () => {
    onClose();
    onSelectDirectBom(workOrder);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Material Plan — ${workOrder.orderNo || workOrder.id}`}
    >
      <div className="space-y-4">
        <div className="p-3 bg-surface2/60 border border-theme-subtle text-xs text-secondary">
          <div className="font-bold text-primary text-sm mb-0.5">
            {workOrder.title || workOrder.productName || 'Work Order'}
          </div>
          <div>
            Customer: <span className="font-medium text-primary">{workOrder.customerName || workOrder.customerCompany || '—'}</span>
          </div>
        </div>

        <p className="text-xs text-muted">
          Select how you want to proceed with the Material Plan for this Work Order:
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            disabled={submitting}
            onClick={handleDesigner}
            className="group p-4 text-left border border-theme-subtle bg-surface hover:bg-blue-500/5 hover:border-blue-500/50 transition-all flex flex-col justify-between gap-3 disabled:opacity-50"
          >
            <div className="flex items-center justify-between">
              <div className="p-2 bg-blue-500/10 text-blue-600 dark:text-blue-400">
                <PenTool size={18} />
              </div>
              <ArrowRight size={14} className="text-muted group-hover:text-blue-500 transition-colors" />
            </div>
            <div>
              <div className="font-bold text-sm text-primary">Designer</div>
              <div className="text-[11px] text-muted mt-1 leading-relaxed">
                Send to Designer Dashboard to upload design drawings and complete the material plan.
              </div>
            </div>
          </button>

          <button
            type="button"
            disabled={submitting}
            onClick={handleDirectBom}
            className="group p-4 text-left border border-theme-subtle bg-surface hover:bg-emerald-500/5 hover:border-emerald-500/50 transition-all flex flex-col justify-between gap-3 disabled:opacity-50"
          >
            <div className="flex items-center justify-between">
              <div className="p-2 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                <Layers size={18} />
              </div>
              <ArrowRight size={14} className="text-muted group-hover:text-emerald-500 transition-colors" />
            </div>
            <div>
              <div className="font-bold text-sm text-primary">Direct BOM</div>
              <div className="text-[11px] text-muted mt-1 leading-relaxed">
                Open the Material Planning screen directly to plan BOM materials and raise MRs.
              </div>
            </div>
          </button>
        </div>

        <div className="flex justify-end pt-2 border-t border-theme-subtle">
          <Button variant="ghost" size="sm" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
        </div>
      </div>
    </Modal>
  );
};
