import React from 'react'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/Button'
import { Printer, Download } from 'lucide-react'
import { formatCurrency, formatDate, resolveFileUrl } from '@/lib/utils'
import { printElement } from '@/lib/printElement'
import { exportToPdf } from '@/lib/exportToPdf'

interface SalesReturnNotePrintModalProps {
  isOpen: boolean
  onClose: () => void
  returnNote: any
  customer?: any
  settings?: any
}

export const SalesReturnNotePrintModal: React.FC<SalesReturnNotePrintModalProps> = ({
  isOpen,
  onClose,
  returnNote,
  customer,
  settings
}) => {
  if (!returnNote) return null

  const items: any[] = Array.isArray(returnNote.items)
    ? returnNote.items
    : (() => {
        try { return JSON.parse(returnNote.items || '[]') } catch { return [] }
      })()

  const currency = returnNote.currency || 'LKR'
  const logoSrc = settings?.companyLogo ? resolveFileUrl(settings.companyLogo) : '/rex-logo.png'
  const companyName = settings?.company_name || settings?.companyName || 'REX INDUSTRIES (PVT) LTD'
  const companyAddress = settings?.company_address || settings?.companyAddress || ''
  const companyPhone = settings?.company_phone || settings?.companyPhone || ''
  const companyEmail = settings?.company_email || settings?.companyEmail || ''

  const totalOrdered = Number(returnNote.totalOrderedQty || items.reduce((s, it) => s + Number(it.orderedQty || 0), 0))
  const totalDispatched = Number(returnNote.totalDispatchedQty || items.reduce((s, it) => s + Number(it.dispatchedQty || 0), 0))
  const totalReturned = Number(returnNote.totalReturnedQty || items.reduce((s, it) => s + Number(it.returnQty || 0), 0))
  const netDelivered = Math.max(0, totalDispatched - totalReturned)
  const returnTotal = Number(returnNote.returnTotal || items.reduce((s, it) => s + Number(it.lineTotal || 0), 0))

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Sales Return Note — ${returnNote.returnNo || returnNote.id}`}
      size="xl"
    >
      <div className="space-y-4">
        <div className="flex items-center justify-end gap-2 print:hidden">
          <Button
            variant="outline"
            size="sm"
            icon={Printer}
            onClick={() => printElement('sales-return-note-print', `Sales_Return_${returnNote.returnNo || returnNote.id}`)}
          >
            Print Return Note
          </Button>
          <Button
            variant="primary"
            size="sm"
            icon={Download}
            onClick={() => exportToPdf('sales-return-note-print', `Sales_Return_${returnNote.returnNo || returnNote.id}.pdf`)}
          >
            Download PDF
          </Button>
        </div>

        <div
          id="sales-return-note-print"
          className="bg-white text-slate-900 p-8 border border-slate-200 rounded-lg text-xs space-y-6"
        >
          {/* Header */}
          <div className="flex justify-between items-start border-b-2 border-slate-900 pb-4">
            <div className="flex items-center gap-3">
              <img
                src={logoSrc}
                alt="Logo"
                className="h-12 w-auto object-contain"
                onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none' }}
              />
              <div>
                <h2 className="text-lg font-black uppercase tracking-tight text-slate-900">{companyName}</h2>
                {companyAddress && <p className="text-[11px] text-slate-600">{companyAddress}</p>}
                {(companyPhone || companyEmail) && (
                  <p className="text-[11px] text-slate-600">
                    {companyPhone}{companyPhone && companyEmail ? ' • ' : ''}{companyEmail}
                  </p>
                )}
              </div>
            </div>
            <div className="text-right">
              <div className="inline-block px-3 py-1 bg-rose-600 text-white font-black uppercase tracking-widest text-xs rounded">
                Sales Return Note
              </div>
              <div className="mt-2 font-mono font-black text-base text-slate-900">
                {returnNote.returnNo || returnNote.id}
              </div>
              <div className="text-[11px] text-slate-600 font-mono">
                Date: {formatDate(returnNote.returnDate || returnNote.createdAt)}
              </div>
            </div>
          </div>

          {/* Customer & Reference Details */}
          <div className="grid grid-cols-2 gap-6 bg-slate-50 p-4 rounded border border-slate-200">
            <div className="space-y-1">
              <div className="text-[10px] uppercase font-bold text-slate-500 tracking-wider">Customer Details</div>
              <div className="font-bold text-sm text-slate-900">
                {returnNote.customerCompany || customer?.company || returnNote.customerName || customer?.name || 'Customer'}
              </div>
              {returnNote.customerName && returnNote.customerCompany && returnNote.customerName !== returnNote.customerCompany && (
                <div className="text-slate-700">Attn: {returnNote.customerName}</div>
              )}
              {customer?.address && <div className="text-slate-600">{customer.address}</div>}
              {customer?.phone && <div className="text-slate-600 font-mono">Tel: {customer.phone}</div>}
            </div>
            <div className="space-y-1 text-right">
              <div className="text-[10px] uppercase font-bold text-slate-500 tracking-wider">Reference Details</div>
              <div>
                <span className="text-slate-600">Sales Order #:</span>{' '}
                <strong className="font-mono text-slate-900">{returnNote.orderNo || returnNote.orderId}</strong>
              </div>
              <div>
                <span className="text-slate-600">Inventory Action:</span>{' '}
                <strong className={returnNote.restockToInventory ? 'text-emerald-700' : 'text-amber-700'}>
                  {returnNote.restockToInventory ? 'Restocked to Inventory' : 'Not Restocked'}
                </strong>
              </div>
              {returnNote.createdBy && (
                <div>
                  <span className="text-slate-600">Recorded By:</span> <strong>{returnNote.createdBy}</strong>
                </div>
              )}
            </div>
          </div>

          {/* Items Table */}
          <table className="w-full text-left border-collapse border border-slate-300">
            <thead>
              <tr className="bg-slate-100 text-slate-700 uppercase text-[10px] tracking-wider border-b border-slate-300">
                <th className="py-2 px-2.5 border-r border-slate-200 w-8">#</th>
                <th className="py-2 px-3 border-r border-slate-200">Item Description</th>
                <th className="py-2 px-2.5 border-r border-slate-200 text-right">Ordered</th>
                <th className="py-2 px-2.5 border-r border-slate-200 text-right">Dispatched</th>
                <th className="py-2 px-2.5 border-r border-slate-200 text-right text-rose-700">Returned</th>
                <th className="py-2 px-2.5 border-r border-slate-200 text-right text-emerald-700">Net Qty</th>
                <th className="py-2 px-2.5 border-r border-slate-200 text-right">Unit Price</th>
                <th className="py-2 px-3 text-right">Return Value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {items.map((it: any, idx: number) => {
                const ordQ = Number(it.orderedQty || 0)
                const dispQ = Number(it.dispatchedQty || 0)
                const retQ = Number(it.returnQty || 0)
                const netQ = it.netQty !== undefined ? Number(it.netQty) : Math.max(0, dispQ - retQ)
                const uPrice = Number(it.unitPrice || 0)
                const lTotal = it.lineTotal !== undefined ? Number(it.lineTotal) : retQ * uPrice
                return (
                  <tr key={idx}>
                    <td className="py-2 px-2.5 border-r border-slate-200 font-mono text-slate-500">{idx + 1}</td>
                    <td className="py-2 px-3 border-r border-slate-200 font-semibold text-slate-900">
                      {it.name || it.desc || it.description || 'Item'}
                    </td>
                    <td className="py-2 px-2.5 border-r border-slate-200 text-right font-mono">{ordQ}</td>
                    <td className="py-2 px-2.5 border-r border-slate-200 text-right font-mono">{dispQ}</td>
                    <td className="py-2 px-2.5 border-r border-slate-200 text-right font-mono font-bold text-rose-700">{retQ}</td>
                    <td className="py-2 px-2.5 border-r border-slate-200 text-right font-mono font-bold text-emerald-700">{netQ}</td>
                    <td className="py-2 px-2.5 border-r border-slate-200 text-right font-mono">
                      {formatCurrency(uPrice, false, currency)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono font-bold text-slate-900">
                      {formatCurrency(lTotal, false, currency)}
                    </td>
                  </tr>
                )
              })}
            </tbody>
            <tfoot>
              <tr className="bg-slate-100 font-bold border-t-2 border-slate-300 text-slate-900">
                <td colSpan={2} className="py-2.5 px-3 uppercase text-[10px] tracking-wider">Totals</td>
                <td className="py-2.5 px-2.5 text-right font-mono">{totalOrdered}</td>
                <td className="py-2.5 px-2.5 text-right font-mono">{totalDispatched}</td>
                <td className="py-2.5 px-2.5 text-right font-mono text-rose-700">{totalReturned}</td>
                <td className="py-2.5 px-2.5 text-right font-mono text-emerald-700">{netDelivered}</td>
                <td className="py-2.5 px-2.5 text-right">—</td>
                <td className="py-2.5 px-3 text-right font-mono text-sm font-black text-rose-700">
                  {formatCurrency(returnTotal, false, currency)}
                </td>
              </tr>
            </tfoot>
          </table>

          {/* Reason */}
          {returnNote.reason && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded">
              <div className="text-[10px] uppercase font-bold text-rose-700 tracking-wider mb-0.5">Return Reason / Remarks</div>
              <div className="text-slate-800">{returnNote.reason}</div>
            </div>
          )}

          {/* Signatures */}
          <div className="grid grid-cols-3 gap-8 pt-10 text-center text-[11px] text-slate-600">
            <div className="border-t border-slate-400 pt-1.5 font-semibold">Prepared By</div>
            <div className="border-t border-slate-400 pt-1.5 font-semibold">Storekeeper / QC Checked</div>
            <div className="border-t border-slate-400 pt-1.5 font-semibold">Customer Acknowledgment</div>
          </div>
        </div>
      </div>
    </Modal>
  )
}
