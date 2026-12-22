import React, { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  X, Building2, Calendar, DollarSign, FileText,
  AlertCircle, ShieldCheck
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useDialog } from '@/components/ui/DialogProvider';
import { useSuppliers } from '@/hooks/useData';
import { createBill } from '@/lib/api';
import { formatCurrency } from '@/lib/utils';

interface CreateOpeningPayableModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  initialSupplierId?: string;
}

export const CreateOpeningPayableModal: React.FC<CreateOpeningPayableModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  initialSupplierId
}) => {
  const { toast } = useDialog();
  const { data: suppliers = [] } = useSuppliers();

  const defaultDate = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 60);
    return d.toISOString().slice(0, 10);
  }, []);

  const defaultDueDate = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return d.toISOString().slice(0, 10);
  }, []);

  const [supplierId, setSupplierId] = useState(initialSupplierId || '');
  const [invoiceNo, setInvoiceNo] = useState('');
  const [date, setDate] = useState(defaultDate);
  const [dueDate, setDueDate] = useState(defaultDueDate);
  const [amount, setAmount] = useState('');
  const [notes, setNotes] = useState('Opening balance brought forward from legacy system');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (initialSupplierId) {
      setSupplierId(initialSupplierId);
    }
  }, [initialSupplierId]);

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }
    return () => {
      document.body.style.overflow = 'unset';
    };
  }, [isOpen]);

  const selectedSupplier = useMemo(() => {
    return suppliers.find((s: any) => s.id === supplierId) || null;
  }, [suppliers, supplierId]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!supplierId) {
      toast('Please select a supplier', 'error');
      return;
    }

    const cleanInvoiceNo = invoiceNo.trim();
    if (!cleanInvoiceNo) {
      toast('Please enter the old supplier bill / invoice reference number', 'error');
      return;
    }

    const numAmount = parseFloat(amount);
    if (isNaN(numAmount) || numAmount <= 0) {
      toast('Please enter a valid outstanding amount greater than zero', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        invoiceNo: cleanInvoiceNo,
        supplierId,
        date,
        dueDate,
        amount: numAmount,
        subtotal: numAmount,
        taxAmount: 0,
        paidAmount: 0,
        status: 'unpaid',
        billCategory: 'Opening',
        isOpeningBalance: true,
        items: [
          {
            description: `Historical Opening Payable: ${cleanInvoiceNo}`,
            qty: 1,
            unitCost: numAmount,
            total: numAmount
          }
        ],
        notes: notes || 'Historical opening payable from previous accounting system'
      };

      const res = await createBill(payload);
      if (res && (res.id || res.success)) {
        toast(`Opening payable ${cleanInvoiceNo} recorded successfully!`, 'success');
        onSuccess?.();
        onClose();
      } else {
        throw new Error(res?.error || 'Failed to record opening payable');
      }
    } catch (err: any) {
      console.error('Error creating opening payable:', err);
      toast(err.message || 'Failed to record opening payable', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/60 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto">
      <div className="w-full max-w-lg bg-surface border border-theme shadow-2xl flex flex-col animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-theme-subtle bg-surface2">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-amber-500/10 text-amber-600 border border-amber-500/20">
              <Building2 size={18} />
            </div>
            <div>
              <h3 className="font-bold text-sm text-primary tracking-tight">
                Add Supplier Opening Balance (පෙර ශේෂය)
              </h3>
              <p className="text-[11px] text-muted">
                Record historical unpaid vendor bill brought forward
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 text-muted hover:text-primary hover:bg-surface3 transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="p-2.5 bg-amber-500/10 border border-amber-500/20 text-[11px] text-amber-700 dark:text-amber-300 flex items-start gap-2">
            <AlertCircle size={14} className="shrink-0 mt-0.5" />
            <span>
              Posts directly to <strong>Accounts Payable</strong> &amp; <strong>Opening Balance Equity</strong> without affecting current period expenses or tax.
            </span>
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-bold text-primary uppercase tracking-wider">
              Supplier *
            </label>
            <select
              required
              value={supplierId}
              onChange={e => setSupplierId(e.target.value)}
              className="w-full px-3 py-2 bg-background border border-theme-subtle text-xs font-semibold text-primary outline-none focus:border-amber-500"
            >
              <option value="">-- Select Supplier --</option>
              {suppliers.map((s: any) => (
                <option key={s.id} value={s.id}>
                  {s.company || s.name} {s.code ? `(${s.code})` : ''}
                </option>
              ))}
            </select>
            {selectedSupplier && (
              <p className="text-[10px] text-muted">
                Current Opening Balance on Profile: {formatCurrency(Number(selectedSupplier.openingBalance || 0))}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-primary flex items-center gap-1 uppercase tracking-wider">
                <FileText size={12} className="text-amber-500" />
                Old Bill / Invoice No *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. INV-OLD-001"
                value={invoiceNo}
                onChange={e => setInvoiceNo(e.target.value)}
                className="w-full px-3 py-2 bg-background border border-theme-subtle text-xs font-semibold text-primary outline-none focus:border-amber-500"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-bold text-primary flex items-center gap-1 uppercase tracking-wider">
                <DollarSign size={12} className="text-emerald-500" />
                Outstanding Amount (LKR) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                placeholder="0.00"
                value={amount}
                onChange={e => setAmount(e.target.value)}
                className="w-full px-3 py-2 bg-background border border-theme-subtle text-xs font-mono font-bold text-primary outline-none focus:border-amber-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-primary flex items-center gap-1 uppercase tracking-wider">
                <Calendar size={12} className="text-muted" />
                Original Bill Date *
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={e => setDate(e.target.value)}
                className="w-full px-3 py-2 bg-background border border-theme-subtle text-xs font-semibold text-primary outline-none focus:border-amber-500"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-bold text-primary flex items-center gap-1 uppercase tracking-wider">
                <Calendar size={12} className="text-rose-500" />
                Due Date *
              </label>
              <input
                type="date"
                required
                value={dueDate}
                onChange={e => setDueDate(e.target.value)}
                className="w-full px-3 py-2 bg-background border border-theme-subtle text-xs font-semibold text-primary outline-none focus:border-amber-500"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-bold text-primary uppercase tracking-wider">
              Notes
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={e => setNotes(e.target.value)}
              className="w-full px-3 py-2 bg-background border border-theme-subtle text-xs text-primary outline-none focus:border-amber-500 resize-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-theme-subtle">
            <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting} className="bg-amber-600 hover:bg-amber-700 text-white">
              <ShieldCheck size={14} className="mr-1.5" />
              {submitting ? 'Saving...' : 'Record Opening Balance'}
            </Button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};
