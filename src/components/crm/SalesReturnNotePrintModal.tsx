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
  const logoSrc = resolveFileUrl(settings?.company_logo || settings?.logo || settings?.companyLogo || '') || '/rex-logo.png'
  const companyName = settings?.company_name || settings?.companyName || 'REX INDUSTRIES (PVT) LTD'
  const companyAddress = settings?.company_address || settings?.companyAddress || 'No.451/2, Chilaw Road, Kattuwa, Negombo, 11500, Sri Lanka'
  const companyPhone = settings?.company_phone || settings?.companyPhone || '0094-31-2233117 / 2233315 / 2223136'
  const companyEmail = settings?.company_email || settings?.companyEmail || 'info@rexgroup.lk'
  const companyTin = settings?.company_tin || settings?.company_vat || settings?.tax_id || settings?.tin || '114106470-7000'

  const customerCompany = returnNote.customerCompany || customer?.company || returnNote.customerName || customer?.name || 'Customer'
  const contactPerson = returnNote.customerName && customerCompany && returnNote.customerName !== customerCompany ? returnNote.customerName : ''

  const totalOrdered = Number(returnNote.totalOrderedQty || items.reduce((s, it) => s + Number(it.orderedQty || 0), 0))
  const totalDispatched = Number(returnNote.totalDispatchedQty || items.reduce((s, it) => s + Number(it.dispatchedQty || 0), 0))
  const totalReturned = Number(returnNote.totalReturnedQty || items.reduce((s, it) => s + Number(it.returnQty || 0), 0))
  const netDelivered = Math.max(0, totalDispatched - totalReturned)
  const returnTotal = Number(returnNote.returnTotal || items.reduce((s, it) => s + Number(it.lineTotal || 0), 0))
  const isHalfPage = items.length <= 6

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Sales Return Note — ${returnNote.returnNo || returnNote.id}`}
      size="2xl"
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

        <style>{`
          #sales-return-note-print, #sales-return-note-print * {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          #sales-return-note-print table {
            border-collapse: collapse !important;
            width: 100% !important;
          }
          #sales-return-note-print .border-b { border-bottom: 1px solid #000000 !important; }
          #sales-return-note-print .border-r { border-right: 1px solid #000000 !important; }
          #sales-return-note-print .border-t { border-top: 1px solid #000000 !important; }
          #sales-return-note-print .flex { display: flex !important; }
          #sales-return-note-print .bg-gray-50 { background-color: #f9fafb !important; }
          #sales-return-note-print .print-no-break { page-break-inside: avoid !important; break-inside: avoid !important; }
          @media print {
            @page {
              size: A4 portrait;
              margin: 6mm 8mm;
            }
          }
        `}</style>

        <div className="w-full flex flex-col justify-start">
          <div
            id="sales-return-note-print"
            className="bg-white mx-auto border border-black flex flex-col text-black shadow-sm print:shadow-none"
            style={{
              width: '100%',
              maxWidth: '794px',
              minHeight: 'auto',
              color: '#000',
              fontFamily: 'Arial, Helvetica, sans-serif',
              fontSize: '10.5px',
              boxSizing: 'border-box',
            }}
          >
            {/* Header Row (Compact Letterhead matching Dispatch Note) */}
            <div className="flex border-b border-black items-center p-2.5 print-no-break">
              <div className="w-[28%] flex items-center justify-center p-1.5 border-r border-black bg-white">
                <img
                  src={logoSrc}
                  alt="Logo"
                  className="max-h-12 max-w-full object-contain"
                  crossOrigin="anonymous"
                  onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none' }}
                />
              </div>
              <div className="w-[72%] pl-3 text-[10px] leading-tight bg-white">
                <h1 className="text-[16px] font-black uppercase text-black mb-0.5 leading-tight" style={{ fontFamily: 'Arial Black, Impact, sans-serif' }}>
                  {companyName}
                </h1>
                <table className="w-full text-[10px] leading-tight" style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}>
                  <tbody>
                    <tr>
                      <td className="font-bold align-top w-12 pb-0.5 whitespace-nowrap">Office</td>
                      <td className="pb-0.5 align-top">
                        <div className="flex items-start">
                          <span className="font-bold mr-1 shrink-0">:</span>
                          <span className="flex-1 whitespace-pre-line">{companyAddress}</span>
                        </div>
                      </td>
                    </tr>
                    <tr>
                      <td className="font-bold align-top w-12 pb-0.5 whitespace-nowrap">Tel.</td>
                      <td className="pb-0.5 align-top">
                        <div className="flex items-start">
                          <span className="font-bold mr-1 shrink-0">:</span>
                          <span className="flex-1">{companyPhone}</span>
                        </div>
                      </td>
                    </tr>
                    <tr>
                      <td className="font-bold align-top w-12 pb-0.5 whitespace-nowrap">E-mail</td>
                      <td className="pb-0.5 align-top">
                        <div className="flex items-start">
                          <span className="font-bold mr-1 shrink-0">:</span>
                          <span className="flex-1">{companyEmail}</span>
                        </div>
                      </td>
                    </tr>
                    <tr>
                      <td className="font-bold align-top w-12 whitespace-nowrap">TIN</td>
                      <td className="align-top font-bold">
                        <div className="flex items-start">
                          <span className="font-bold mr-1 shrink-0">:</span>
                          <span className="flex-1 font-mono">{companyTin}</span>
                        </div>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* Title Bar */}
            <div className="bg-gray-50 border-b border-black text-center py-1 font-bold text-[12px] uppercase tracking-wider print-no-break">
              SALES RETURN NOTE
            </div>

            {/* Details Section: 2 Columns */}
            <div className="flex border-b border-black text-[10.5px] print-no-break">
              {/* Left Side: Customer Details */}
              <div className="w-[52%] p-2 border-r border-black flex flex-col justify-between">
                <div>
                  <span className="font-bold italic text-[9.5px] text-gray-700 mb-0.5 block uppercase">Customer / Consignee Details :</span>
                  <div className="font-bold text-[11.5px] text-black uppercase leading-tight">{customerCompany}</div>
                  {contactPerson && (
                    <div className="text-[10px] font-semibold text-gray-800 mt-0.5">
                      <span className="font-bold">Attn:</span> {contactPerson}
                    </div>
                  )}
                  {customer?.address && (
                    <div className="text-gray-800 whitespace-pre-line text-[10px] leading-snug mt-0.5">{customer.address}</div>
                  )}
                </div>
                <div className="mt-1.5 space-y-0.5 text-[10px]">
                  {customer?.phone && (
                    <div className="flex items-start">
                      <span className="font-bold shrink-0 whitespace-nowrap" style={{ width: '48px', whiteSpace: 'nowrap', flexShrink: 0 }}>Tel</span>
                      <span className="font-bold mr-1 shrink-0">:</span>
                      <span className="flex-1">{customer.phone}</span>
                    </div>
                  )}
                  {customer?.email && (
                    <div className="flex items-start">
                      <span className="font-bold shrink-0 whitespace-nowrap" style={{ width: '48px', whiteSpace: 'nowrap', flexShrink: 0 }}>Email</span>
                      <span className="font-bold mr-1 shrink-0">:</span>
                      <span className="flex-1">{customer.email}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Right Side: Return Note Metadata Table */}
              <div className="w-[48%] p-0">
                <table className="w-full h-full text-[10.5px]">
                  <tbody>
                    <tr className="border-b border-black">
                      <td className="p-1 px-2 border-r border-black font-bold whitespace-nowrap" style={{ width: '130px', whiteSpace: 'nowrap' }}>RETURN NOTE NO</td>
                      <td className="p-1 px-2 font-bold font-mono">
                        <div className="flex items-center">
                          <span className="font-bold mr-1 shrink-0">:</span>
                          <span className="flex-1 text-neutral-900">{returnNote.returnNo || returnNote.id}</span>
                        </div>
                      </td>
                    </tr>
                    <tr className="border-b border-black">
                      <td className="p-1 px-2 border-r border-black font-bold whitespace-nowrap" style={{ width: '130px', whiteSpace: 'nowrap' }}>DATED</td>
                      <td className="p-1 px-2 font-mono">
                        <div className="flex items-center">
                          <span className="font-bold mr-1 shrink-0">:</span>
                          <span className="flex-1">{formatDate(returnNote.returnDate || returnNote.createdAt)}</span>
                        </div>
                      </td>
                    </tr>
                    <tr className="border-b border-black">
                      <td className="p-1 px-2 border-r border-black font-bold whitespace-nowrap" style={{ width: '130px', whiteSpace: 'nowrap' }}>SO REF</td>
                      <td className="p-1 px-2 font-mono font-bold text-blue-900">
                        <div className="flex items-center">
                          <span className="font-bold mr-1 shrink-0">:</span>
                          <span className="flex-1">{returnNote.orderNo || returnNote.orderId}</span>
                        </div>
                      </td>
                    </tr>
                    <tr className={returnNote.createdBy ? 'border-b border-black' : ''}>
                      <td className="p-1 px-2 border-r border-black font-bold whitespace-nowrap" style={{ width: '130px', whiteSpace: 'nowrap' }}>INVENTORY</td>
                      <td className="p-1 px-2 font-semibold">
                        <div className="flex items-center">
                          <span className="font-bold mr-1 shrink-0">:</span>
                          <span className={`flex-1 ${returnNote.restockToInventory ? 'text-emerald-800' : 'text-amber-800'}`}>
                            {returnNote.restockToInventory ? 'Restocked to Inventory' : 'Not Restocked'}
                          </span>
                        </div>
                      </td>
                    </tr>
                    {returnNote.createdBy && (
                      <tr>
                        <td className="p-1 px-2 border-r border-black font-bold whitespace-nowrap" style={{ width: '130px', whiteSpace: 'nowrap' }}>RECORDED BY</td>
                        <td className="p-1 px-2 font-semibold">
                          <div className="flex items-center">
                            <span className="font-bold mr-1 shrink-0">:</span>
                            <span className="flex-1">{returnNote.createdBy}</span>
                          </div>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Line Items Table */}
            <div className="w-full">
              <table className="w-full text-[10.5px] border-collapse">
                <thead>
                  <tr className="border-b border-black text-center font-bold text-[10px] bg-gray-50/80">
                    <th className="py-1 px-1.5 border-r border-black text-center w-8">#</th>
                    <th className="py-1 px-2 border-r border-black text-left">Item &amp; Description</th>
                    <th className="py-1 px-1.5 border-r border-black text-right">Ordered</th>
                    <th className="py-1 px-1.5 border-r border-black text-right">Dispatched</th>
                    <th className="py-1 px-1.5 border-r border-black text-right">Returned</th>
                    <th className="py-1 px-1.5 border-r border-black text-right">Net Qty</th>
                    <th className="py-1 px-2 border-r border-black text-right">Unit Price</th>
                    <th className="py-1 px-2 text-right">Return Value</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((it: any, idx: number) => {
                    const ordQ = Number(it.orderedQty || 0)
                    const dispQ = Number(it.dispatchedQty || 0)
                    const retQ = Number(it.returnQty || 0)
                    const netQ = it.netQty !== undefined ? Number(it.netQty) : Math.max(0, dispQ - retQ)
                    const uPrice = Number(it.unitPrice || 0)
                    const lTotal = it.lineTotal !== undefined ? Number(it.lineTotal) : retQ * uPrice
                    return (
                      <tr key={idx} className="border-b border-black text-[10px] leading-snug">
                        <td className="py-1.5 px-1.5 text-center border-r border-black font-mono font-semibold align-top">{idx + 1}</td>
                        <td className="py-1.5 px-2 border-r border-black align-top font-medium whitespace-pre-wrap">
                          {it.name || it.desc || it.description || 'Item'}
                        </td>
                        <td className="py-1.5 px-1.5 border-r border-black text-right font-mono align-top">{ordQ}</td>
                        <td className="py-1.5 px-1.5 border-r border-black text-right font-mono align-top">{dispQ}</td>
                        <td className="py-1.5 px-1.5 border-r border-black text-right font-mono font-bold align-top">{retQ}</td>
                        <td className="py-1.5 px-1.5 border-r border-black text-right font-mono font-bold align-top">{netQ}</td>
                        <td className="py-1.5 px-2 border-r border-black text-right font-mono align-top">
                          {formatCurrency(uPrice, false, currency)}
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono font-bold align-top">
                          {formatCurrency(lTotal, false, currency)}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
                <tfoot>
                  <tr className="bg-gray-50 font-bold border-b border-black text-[10px]">
                    <td colSpan={2} className="py-1.5 px-2 border-r border-black uppercase tracking-wider">Totals</td>
                    <td className="py-1.5 px-1.5 border-r border-black text-right font-mono">{totalOrdered}</td>
                    <td className="py-1.5 px-1.5 border-r border-black text-right font-mono">{totalDispatched}</td>
                    <td className="py-1.5 px-1.5 border-r border-black text-right font-mono">{totalReturned}</td>
                    <td className="py-1.5 px-1.5 border-r border-black text-right font-mono">{netDelivered}</td>
                    <td className="py-1.5 px-2 border-r border-black text-right">—</td>
                    <td className="py-1.5 px-2 text-right font-mono font-black">
                      {formatCurrency(returnTotal, false, currency)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* Remarks / Return Notice Bar */}
            <div className="bg-gray-50/70 px-2.5 py-1 text-[9px] text-gray-700 flex items-center justify-between gap-2 print-no-break">
              <span>
                <strong>Return Remarks:</strong>{' '}
                {returnNote.reason ? returnNote.reason : 'Goods returned and verified against the above Sales Order.'}
              </span>
              <span className="font-mono text-[8px] text-gray-500 font-bold uppercase tracking-wider shrink-0">REX-F-SRN-01</span>
            </div>

            {/* 3-Column Formal Signatures Block matching Dispatch Note */}
            <div className="border-t border-black grid grid-cols-3 divide-x divide-black text-[10px] bg-white print-no-break">
              <div className="p-2 flex flex-col justify-between" style={{ minHeight: '92px' }}>
                <div>
                  <div className="font-bold uppercase text-black text-[9.5px] flex items-center justify-between">
                    <span>1. Prepared By</span>
                    <span className="text-[8px] text-gray-500 font-normal">Internal</span>
                  </div>
                </div>
                <div className="mt-auto pt-2">
                  <div className="border-b border-dotted border-black mb-1"></div>
                  <div className="flex justify-between items-center text-[8.5px] text-gray-700">
                    <span className="font-bold">Authorized Signature</span>
                    <span>Date: ................</span>
                  </div>
                </div>
              </div>

              <div className="p-2 flex flex-col justify-between bg-gray-50/30" style={{ minHeight: '92px' }}>
                <div>
                  <div className="font-bold uppercase text-black text-[9.5px] flex items-center justify-between">
                    <span>2. Storekeeper / QC</span>
                    <span className="text-[8px] font-semibold text-emerald-800 bg-emerald-50 px-1 border border-emerald-300">Checked</span>
                  </div>
                </div>
                <div className="mt-auto pt-2">
                  <div className="border-b border-dotted border-black mb-1"></div>
                  <div className="flex justify-between items-center text-[8.5px] text-gray-700">
                    <span className="font-bold">Stores / QC Signature</span>
                    <span>Date: ................</span>
                  </div>
                </div>
              </div>

              <div className="p-2 flex flex-col justify-between" style={{ minHeight: '92px' }}>
                <div>
                  <div className="font-bold uppercase text-black text-[9.5px] flex items-center justify-between">
                    <span>3. Customer Acknowledgment</span>
                    <span className="text-[8px] text-gray-500 font-normal">Consignee</span>
                  </div>
                  <div className="text-[8.5px] text-gray-600 mt-0.5">
                    Name: ............................................
                  </div>
                  <div className="text-[8.5px] text-gray-600 mt-1">
                    NIC / Tel: .......................................
                  </div>
                </div>
                <div className="mt-auto pt-2">
                  <div className="border-b border-dotted border-black mb-1"></div>
                  <div className="flex justify-between items-center text-[8.5px] text-gray-700">
                    <span className="font-bold">Signature &amp; Rubber Stamp</span>
                    <span>Date: ................</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {isHalfPage && (
            <div className="hidden print:flex items-center justify-between text-[8.5px] text-gray-400 mt-2 px-1 pt-1 border-t border-dashed border-gray-400 w-full max-w-[794px] mx-auto">
              <span>✂ Cut here (Half Page Return Slip)</span>
              <span>REX INDUSTRIES (PVT) LTD - ERP SYSTEM</span>
            </div>
          )}
        </div>
      </div>
    </Modal>
  )
}
