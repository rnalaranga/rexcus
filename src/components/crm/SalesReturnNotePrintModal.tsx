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

  const company = returnNote.customerCompany || customer?.company || returnNote.customerName || customer?.name || 'N/A'
  const person = (returnNote.customerName && returnNote.customerName !== company) ? returnNote.customerName : ''
  const address = customer?.address || ''
  const phone = customer?.phone || ''
  const email = customer?.email || ''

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
      size="xl"
    >
      <div className="space-y-3">
        <div className="flex items-center justify-end gap-2 print:hidden">
          <Button
            variant="outline"
            size="sm"
            icon={Printer}
            onClick={() => printElement('sales-return-note-section', `Sales_Return_${returnNote.returnNo || returnNote.id}`)}
          >
            Print Return Note
          </Button>
          <Button
            variant="primary"
            size="sm"
            icon={Download}
            onClick={() => exportToPdf('sales-return-note-section', `Sales_Return_${returnNote.returnNo || returnNote.id}.pdf`)}
          >
            Download PDF
          </Button>
        </div>

        <style>{`
          #sales-return-note-section {
            width: 100% !important;
            max-width: 794px !important;
            margin: 0 auto !important;
            font-family: Arial, Helvetica, sans-serif !important;
            color: #000000 !important;
            background: #ffffff !important;
            border: 1px solid #000000 !important;
            box-sizing: border-box !important;
            font-size: 10.5px !important;
            line-height: 1.3 !important;
          }
          #sales-return-note-section * {
            box-sizing: border-box !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          #sales-return-note-section table {
            border-collapse: collapse !important;
            width: 100% !important;
          }
          #sales-return-note-section .border-b { border-bottom: 1px solid #000000 !important; }
          #sales-return-note-section .border-r { border-right: 1px solid #000000 !important; }
          #sales-return-note-section .border-t { border-top: 1px solid #000000 !important; }
          #sales-return-note-section .flex { display: flex !important; }
          #sales-return-note-section .bg-gray-50 { background-color: #f9fafb !important; }
          #sales-return-note-section .print-no-break { page-break-inside: avoid !important; break-inside: avoid !important; }
        `}</style>

        <div id="sales-return-note-wrapper" className="w-full flex flex-col justify-start">
          <div
            id="sales-return-note-section"
            className="bg-white mx-auto border border-black flex flex-col text-black shadow-sm print:shadow-none"
            style={{ width: '100%', maxWidth: '794px', color: '#000', fontFamily: 'Arial, Helvetica, sans-serif', fontSize: '10.5px', boxSizing: 'border-box' }}
          >
            {/* Header Row (Matching Dispatch Note / Gate Pass) */}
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
              SALES RETURN NOTE / GOODS RETURN RECEIPT
            </div>

            {/* Details Section: 2 Columns */}
            <div className="flex border-b border-black text-[10.5px] print-no-break">
              {/* Left Side: Customer Details */}
              <div className="w-[52%] p-2 border-r border-black flex flex-col justify-between">
                <div>
                  <span className="font-bold italic text-[9.5px] text-gray-700 mb-0.5 block uppercase">Customer / Returned By :</span>
                  <div className="font-bold text-[11.5px] text-black uppercase leading-tight">{company}</div>
                  {person && (
                    <div className="text-[10px] font-semibold text-gray-800 mt-0.5">
                      <span className="font-bold">Attn:</span> {person}
                    </div>
                  )}
                  {address && (
                    <div className="text-gray-800 whitespace-pre-line text-[10px] leading-snug mt-0.5">{address}</div>
                  )}
                </div>
                <div className="mt-1.5 space-y-0.5 text-[10px]">
                  {phone && (
                    <div className="flex items-start">
                      <span className="font-bold shrink-0 whitespace-nowrap" style={{ width: '48px' }}>Tel</span>
                      <span className="font-bold mr-1 shrink-0">:</span>
                      <span className="flex-1">{phone}</span>
                    </div>
                  )}
                  {email && (
                    <div className="flex items-start">
                      <span className="font-bold shrink-0 whitespace-nowrap" style={{ width: '48px' }}>Email</span>
                      <span className="font-bold mr-1 shrink-0">:</span>
                      <span className="flex-1">{email}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Right Side: Return Note Metadata Table */}
              <div className="w-[48%] p-0">
                <table className="w-full h-full text-[10.5px]">
                  <tbody>
                    <tr className="border-b border-black">
                      <td className="p-1 px-2 border-r border-black font-bold whitespace-nowrap" style={{ width: '130px' }}>RETURN NOTE NO</td>
                      <td className="p-1 px-2 font-bold font-mono">
                        <div className="flex items-center">
                          <span className="font-bold mr-1 shrink-0">:</span>
                          <span className="flex-1 text-neutral-900">{returnNote.returnNo || returnNote.id}</span>
                        </div>
                      </td>
                    </tr>
                    <tr className="border-b border-black">
                      <td className="p-1 px-2 border-r border-black font-bold whitespace-nowrap" style={{ width: '130px' }}>DATED</td>
                      <td className="p-1 px-2 font-mono">
                        <div className="flex items-center">
                          <span className="font-bold mr-1 shrink-0">:</span>
                          <span className="flex-1">{formatDate(returnNote.returnDate || returnNote.createdAt)}</span>
                        </div>
                      </td>
                    </tr>
                    <tr className="border-b border-black">
                      <td className="p-1 px-2 border-r border-black font-bold whitespace-nowrap" style={{ width: '130px' }}>SO REF</td>
                      <td className="p-1 px-2 font-mono font-bold text-blue-900">
                        <div className="flex items-center">
                          <span className="font-bold mr-1 shrink-0">:</span>
                          <span className="flex-1">{returnNote.orderNo || returnNote.orderId}</span>
                        </div>
                      </td>
                    </tr>
                    <tr>
                      <td className="p-1 px-2 border-r border-black font-bold whitespace-nowrap" style={{ width: '130px' }}>INVENTORY</td>
                      <td className="p-1 px-2 font-semibold">
                        <div className="flex items-center">
                          <span className="font-bold mr-1 shrink-0">:</span>
                          <span className="flex-1">{returnNote.restockToInventory ? 'Restocked to Inventory' : 'Not Restocked'}</span>
                        </div>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* Line Items Table */}
            <div className="w-full">
              <table className="w-full text-[10.5px] border-collapse" style={{ tableLayout: 'fixed' }}>
                <colgroup>
                  <col style={{ width: '6%' }} />
                  <col style={{ width: '38%' }} />
                  <col style={{ width: '11%' }} />
                  <col style={{ width: '11%' }} />
                  <col style={{ width: '10%' }} />
                  <col style={{ width: '8%' }} />
                  <col style={{ width: '16%' }} />
                </colgroup>
                <thead>
                  <tr className="border-b border-black text-center font-bold text-[10px] bg-gray-50/80">
                    <th className="py-1 border-r border-black text-center">#</th>
                    <th className="py-1 border-r border-black text-left px-2">Item &amp; Description</th>
                    <th className="py-1 border-r border-black text-center">Dispatched</th>
                    <th className="py-1 border-r border-black text-center">Returned</th>
                    <th className="py-1 border-r border-black text-center">Net Qty</th>
                    <th className="py-1 border-r border-black text-center">Unit</th>
                    <th className="py-1 text-right px-2">Return Value</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item: any, idx: number) => {
                    const dispQ = Number(item.dispatchedQty || 0)
                    const retQ = Number(item.returnQty || 0)
                    const netQ = item.netQty !== undefined ? Number(item.netQty) : Math.max(0, dispQ - retQ)
                    const unit = item.unit || item.uom || 'Nos'
                    const uPrice = Number(item.unitPrice || 0)
                    const lTotal = item.lineTotal !== undefined ? Number(item.lineTotal) : retQ * uPrice
                    const desc = item.name || item.productName || item.description || item.desc || 'Item'

                    return (
                      <tr key={idx} className="border-b border-black text-[10px] leading-snug">
                        <td className="py-1.5 text-center border-r border-black font-mono font-semibold align-top">
                          {idx + 1}
                        </td>
                        <td className="py-1.5 px-2 border-r border-black align-top font-medium whitespace-pre-wrap">
                          {desc}
                        </td>
                        <td className="py-1.5 text-center border-r border-black font-mono align-top">
                          {dispQ}
                        </td>
                        <td className="py-1.5 text-center border-r border-black font-mono font-bold align-top">
                          {retQ}
                        </td>
                        <td className="py-1.5 text-center border-r border-black font-mono font-bold align-top">
                          {netQ}
                        </td>
                        <td className="py-1.5 text-center border-r border-black align-top">
                          {unit}
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono font-bold align-top">
                          {formatCurrency(lTotal, false, currency)}
                        </td>
                      </tr>
                    )
                  })}
                  <tr className="border-b border-black bg-gray-50 font-bold text-[10.5px]">
                    <td colSpan={2} className="py-1.5 px-2 border-r border-black uppercase text-right">Totals</td>
                    <td className="py-1.5 text-center border-r border-black font-mono">{totalDispatched}</td>
                    <td className="py-1.5 text-center border-r border-black font-mono">{totalReturned}</td>
                    <td className="py-1.5 text-center border-r border-black font-mono">{netDelivered}</td>
                    <td className="py-1.5 text-center border-r border-black">—</td>
                    <td className="py-1.5 px-2 text-right font-mono">{formatCurrency(returnTotal, false, currency)}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Reason / Remarks Row */}
            {returnNote.reason && (
              <div className="border-b border-black px-2.5 py-1.5 text-[10px] bg-white print-no-break">
                <span className="font-bold uppercase mr-1.5">Return Reason / Remarks:</span>
                <span>{returnNote.reason}</span>
              </div>
            )}

            {/* Acceptance Notice */}
            <div className="bg-gray-50/70 px-2.5 py-1 text-[9px] text-gray-700 flex items-center justify-between print-no-break">
              <span><strong>Return Verification:</strong> Above returned goods inspected, verified, and recorded against the referenced Sales Order.</span>
              <span className="font-mono text-[8px] text-gray-500 font-bold uppercase tracking-wider">REX-F-SRN-01</span>
            </div>

            {/* 3-Column Formal Signatures Block */}
            <div className="border-t border-black grid grid-cols-3 divide-x divide-black text-[10px] bg-white print-no-break">
              <div className="p-2 flex flex-col justify-between" style={{ minHeight: '92px' }}>
                <div className="font-bold uppercase text-black text-[9.5px] flex items-center justify-between">
                  <span>1. Stores / Received By</span>
                  <span className="text-[8px] text-gray-500 font-normal">Internal</span>
                </div>
                <div className="mt-auto pt-2">
                  <div className="border-b border-dotted border-black mb-1"></div>
                  <div className="flex justify-between items-center text-[8.5px] text-gray-700">
                    <span className="font-bold">Stores Officer Signature</span>
                    <span>Date: ................</span>
                  </div>
                </div>
              </div>

              <div className="p-2 flex flex-col justify-between bg-gray-50/30" style={{ minHeight: '92px' }}>
                <div className="font-bold uppercase text-black text-[9.5px] flex items-center justify-between">
                  <span>2. QC / Inspection Check</span>
                  <span className="text-[8px] text-gray-500 font-normal">Verified</span>
                </div>
                <div className="mt-auto pt-2">
                  <div className="border-b border-dotted border-black mb-1"></div>
                  <div className="flex justify-between items-center text-[8.5px] text-gray-700">
                    <span className="font-bold">QC Officer Signature</span>
                    <span>Date: ................</span>
                  </div>
                </div>
              </div>

              <div className="p-2 flex flex-col justify-between" style={{ minHeight: '92px' }}>
                <div>
                  <div className="font-bold uppercase text-black text-[9.5px] flex items-center justify-between">
                    <span>3. Customer / Returned By</span>
                    <span className="text-[8px] text-gray-500 font-normal">Consignee</span>
                  </div>
                  <div className="text-[8.5px] text-gray-600 mt-0.5">Name: ............................................</div>
                  <div className="text-[8.5px] text-gray-600 mt-1">NIC / Tel: .......................................</div>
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
