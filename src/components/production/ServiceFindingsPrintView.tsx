import React from 'react';
import { formatDate, resolveFileUrl, formatCurrency } from '@/lib/utils';
import { ServiceInspectionJob } from '@/lib/api';

interface ServiceFindingsPrintViewProps {
  job: ServiceInspectionJob;
  settings?: any;
}

export const ServiceFindingsPrintView: React.FC<ServiceFindingsPrintViewProps> = ({ job, settings }) => {
  if (!job) return null;

  const itemsList = Array.isArray(job.items) && job.items.length > 0
    ? job.items
    : [{
        id: 'item-1',
        itemName: job.itemName || 'Industrial Equipment',
        itemCategory: job.itemCategory || 'Machinery / Equipment',
        modelNo: job.modelNo || '',
        serialNo: job.serialNo || '',
        qty: 1,
        customerProblem: job.customerProblem || '',
        initialCondition: job.initialCondition || '',
        findings: job.findings || '',
        recommendedAction: ''
      }];

  let parts: any[] = [];
  let ops: any[] = [];
  try {
    parts = typeof job.requiredParts === 'string' ? JSON.parse(job.requiredParts) : (job.requiredParts || []);
  } catch { parts = []; }
  try {
    ops = typeof job.requiredOperations === 'string' ? JSON.parse(job.requiredOperations) : (job.requiredOperations || []);
  } catch { ops = []; }

  const company = job.customerCompany || job.customerName || 'N/A';
  const woNo = job.dismantleWorkOrderNo || job.inspectionWorkOrderId || '-';

  return (
    <>
      <style>{`
        #service-findings-print-section {
          width: 100% !important;
          max-width: 794px !important;
          min-height: 1120px !important;
          margin: 0 auto !important;
          font-family: Arial, Helvetica, sans-serif !important;
          color: #000000 !important;
          background: #ffffff !important;
          border: 1px solid #000000 !important;
          box-sizing: border-box !important;
          font-size: 10.5px !important;
          line-height: 1.35 !important;
          display: flex !important;
          flex-direction: column !important;
          justify-content: space-between !important;
        }
        #service-findings-print-section * {
          box-sizing: border-box !important;
          -webkit-print-color-adjust: exact !important;
          print-color-adjust: exact !important;
        }
        #service-findings-print-section table {
          border-collapse: collapse !important;
          width: 100% !important;
        }
        #service-findings-print-section .print-no-break {
          page-break-inside: avoid !important;
          break-inside: avoid !important;
        }
        @media print {
          @page {
            size: A4 portrait;
            margin: 8mm;
          }
          html, body {
            margin: 0 !important;
            padding: 0 !important;
            background: #ffffff !important;
            color: #000000 !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          body * { visibility: hidden !important; }
          [class*="fixed"], [class*="backdrop"], [role="dialog"], .fixed {
            position: static !important;
            display: block !important;
            padding: 0 !important;
            margin: 0 !important;
            transform: none !important;
            filter: none !important;
            backdrop-filter: none !important;
            height: auto !important;
            max-height: none !important;
            overflow: visible !important;
          }
          #service-findings-print-wrapper, #service-findings-print-wrapper * {
            visibility: visible !important;
          }
          #service-findings-print-wrapper {
            position: static !important;
            width: 100% !important;
            max-width: 100% !important;
            margin: 0 !important;
            padding: 0 !important;
            box-shadow: none !important;
          }
          #service-findings-print-section {
            width: 100% !important;
            max-width: 100% !important;
            min-height: 277mm !important;
          }
        }
      `}</style>
      <div id="service-findings-print-wrapper" className="w-full flex flex-col justify-start">
        <div id="service-findings-print-section" className="bg-white mx-auto border border-black text-black shadow-sm print:shadow-none">
          <div>
            {/* REX Standard A4 Letterhead */}
            <div className="flex border-b border-black items-center p-2.5 print-no-break">
              <div className="w-[28%] flex items-center justify-center p-1.5 border-r border-black bg-white">
                <img
                  src={resolveFileUrl(settings?.company_logo || settings?.logo || settings?.companyLogo || '') || '/rex-logo.png'}
                  alt="REX Logo"
                  className="max-h-14 max-w-full object-contain"
                  crossOrigin="anonymous"
                />
              </div>
              <div className="w-[72%] pl-3 text-[10px] leading-tight bg-white">
                <h1 className="text-[16px] font-black uppercase text-black mb-0.5 leading-tight" style={{ fontFamily: 'Arial Black, Impact, sans-serif' }}>
                  {settings?.company_name || settings?.companyName || 'REX INDUSTRIES (PVT) LTD'}
                </h1>
                <table className="w-full text-[10px] leading-tight">
                  <tbody>
                    <tr>
                      <td className="font-bold align-top w-12 pb-0.5 whitespace-nowrap">Office</td>
                      <td className="pb-0.5 align-top">
                        <div className="flex items-start">
                          <span className="font-bold mr-1 shrink-0">:</span>
                          <span className="flex-1 whitespace-pre-line">{settings?.company_address || settings?.companyAddress || 'No.451/2, Chilaw Road, Kattuwa, Negombo, 11500, Sri Lanka'}</span>
                        </div>
                      </td>
                    </tr>
                    <tr>
                      <td className="font-bold align-top w-12 pb-0.5 whitespace-nowrap">Tel.</td>
                      <td className="pb-0.5 align-top">
                        <div className="flex items-start">
                          <span className="font-bold mr-1 shrink-0">:</span>
                          <span className="flex-1">{settings?.company_phone || settings?.companyPhone || '0094-31-2233117 / 2233315 / 2223136'}</span>
                        </div>
                      </td>
                    </tr>
                    <tr>
                      <td className="font-bold align-top w-12 pb-0.5 whitespace-nowrap">E-mail</td>
                      <td className="pb-0.5 align-top">
                        <div className="flex items-start">
                          <span className="font-bold mr-1 shrink-0">:</span>
                          <span className="flex-1">{settings?.company_email || settings?.companyEmail || 'info@rexgroup.lk'}</span>
                        </div>
                      </td>
                    </tr>
                    <tr>
                      <td className="font-bold align-top w-12 whitespace-nowrap">TIN</td>
                      <td className="align-top font-bold">
                        <div className="flex items-start">
                          <span className="font-bold mr-1 shrink-0">:</span>
                          <span className="flex-1 font-mono">{settings?.company_tin || settings?.company_vat || settings?.tax_id || settings?.tin || '114106470-7000'}</span>
                        </div>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* Title Bar */}
            <div className="bg-gray-100 border-b border-black text-center py-1.5 font-bold text-[12px] uppercase tracking-wider print-no-break">
              TECHNICAL DISMANTLING &amp; INSPECTION FINDINGS REPORT
            </div>

            {/* Metadata 2-column */}
            <div className="flex border-b border-black text-[10px] print-no-break">
              <div className="w-[52%] p-2.5 border-r border-black flex flex-col justify-between">
                <div>
                  <span className="font-bold italic text-[9px] text-gray-700 mb-0.5 block uppercase">Customer / Client Details :</span>
                  <div className="font-bold text-[11.5px] text-black uppercase leading-tight">{company}</div>
                  {job.contactPerson && (
                    <div className="text-[10px] font-semibold text-gray-800 mt-0.5">
                      <span className="font-bold">Attn:</span> {job.contactPerson}
                    </div>
                  )}
                  {job.customerName && job.customerName !== company && (
                    <div className="text-[10px] text-gray-800 mt-0.5">
                      <span className="font-bold">Customer:</span> {job.customerName}
                    </div>
                  )}
                </div>
                <div className="mt-2 space-y-0.5">
                  {job.contactPhone && (
                    <div className="flex items-start">
                      <span className="font-bold shrink-0 w-14">Tel</span>
                      <span className="font-bold mr-1">:</span>
                      <span>{job.contactPhone}</span>
                    </div>
                  )}
                  {job.inwardGatePassNo && (
                    <div className="flex items-start">
                      <span className="font-bold shrink-0 w-14">Inward GP</span>
                      <span className="font-bold mr-1">:</span>
                      <span className="font-mono font-bold">{job.inwardGatePassNo}</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="w-[48%] p-2.5 space-y-1 bg-white">
                <div className="flex items-start">
                  <span className="font-bold shrink-0 w-28">SRN Reference</span>
                  <span className="font-bold mr-1">:</span>
                  <span className="font-mono font-bold text-[11px]">{job.jobNo}</span>
                </div>
                <div className="flex items-start">
                  <span className="font-bold shrink-0 w-28">Work Order No</span>
                  <span className="font-bold mr-1">:</span>
                  <span className="font-mono font-bold text-[11px]">{woNo}</span>
                </div>
                <div className="flex items-start">
                  <span className="font-bold shrink-0 w-28">Intake Date</span>
                  <span className="font-bold mr-1">:</span>
                  <span>{formatDate(job.intakeDate)}</span>
                </div>
                <div className="flex items-start">
                  <span className="font-bold shrink-0 w-28">Inspection Date</span>
                  <span className="font-bold mr-1">:</span>
                  <span>{job.diagnosisCompletedAt ? formatDate(job.diagnosisCompletedAt) : formatDate(new Date().toISOString())}</span>
                </div>
                <div className="flex items-start">
                  <span className="font-bold shrink-0 w-28">Inspected By</span>
                  <span className="font-bold mr-1">:</span>
                  <span className="font-semibold">{job.assignedTechnician || job.diagnosisCompletedBy || 'Workshop Engineer'}</span>
                </div>
                <div className="flex items-start">
                  <span className="font-bold shrink-0 w-28">Priority</span>
                  <span className="font-bold mr-1">:</span>
                  <span className="uppercase font-bold">{job.priority || 'Medium'}</span>
                </div>
              </div>
            </div>

            {/* Item-wise Equipment & Findings Table */}
            <div className="p-2.5">
              <div className="font-bold text-[10px] uppercase tracking-wider mb-1.5 text-black">
                1. Equipment &amp; Item-Wise Technical Inspection Findings
              </div>
              <table className="w-full border border-black text-[10px]">
                <thead>
                  <tr className="bg-gray-100 border-b border-black font-bold uppercase text-[9px]">
                    <th className="border-r border-black p-1.5 text-center w-8">#</th>
                    <th className="border-r border-black p-1.5 text-left w-[22%]">Equipment / Item</th>
                    <th className="border-r border-black p-1.5 text-left w-[16%]">Model &amp; S/N</th>
                    <th className="border-r border-black p-1.5 text-left w-[20%]">Reported Problem</th>
                    <th className="border-r border-black p-1.5 text-left">Technical Findings &amp; Diagnosis</th>
                    <th className="p-1.5 text-left w-[18%]">Recommended Action</th>
                  </tr>
                </thead>
                <tbody>
                  {itemsList.map((item, idx) => (
                    <tr key={item.id || idx} className="border-b border-black align-top">
                      <td className="border-r border-black p-1.5 text-center font-mono font-bold">{idx + 1}</td>
                      <td className="border-r border-black p-1.5">
                        <div className="font-bold text-black">{item.itemName}</div>
                        {item.itemCategory && <div className="text-[8.5px] text-gray-600">{item.itemCategory}</div>}
                        {Number(item.qty || 1) > 1 && <div className="text-[9px] font-bold">Qty: {item.qty}</div>}
                      </td>
                      <td className="border-r border-black p-1.5 font-mono text-[9px]">
                        <div>M: {item.modelNo || '-'}</div>
                        <div>S/N: {item.serialNo || '-'}</div>
                      </td>
                      <td className="border-r border-black p-1.5 whitespace-pre-line">
                        {item.customerProblem || '-'}
                      </td>
                      <td className="border-r border-black p-1.5 whitespace-pre-line font-medium">
                        {item.findings || job.findings || 'Pending inspection findings.'}
                      </td>
                      <td className="p-1.5 whitespace-pre-line">
                        {item.recommendedAction || '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Overall Findings Summary (if distinct) */}
            {job.findings && (
              <div className="px-2.5 pb-2.5 print-no-break">
                <div className="border border-black p-2 bg-gray-50">
                  <div className="font-bold text-[9.5px] uppercase mb-1">2. Overall Technical Summary / Engineer&apos;s Remarks</div>
                  <div className="whitespace-pre-line text-[10px]">{job.findings}</div>
                </div>
              </div>
            )}

            {/* Attached Inspection Photos */}
            {(() => {
              const allPhotos: Array<{ label: string; url: string; name: string }> = [];
              itemsList.forEach((it, idx) => {
                (it.attachments || []).forEach((a) => {
                  if (/\.(png|jpe?g|gif|webp|bmp|svg)(\?.*)?$/i.test(a.name || a.url) || (a.type || '').startsWith('image/') || (a.url || '').startsWith('data:image/')) {
                    allPhotos.push({ label: `Item #${idx + 1} Intake: ${it.itemName}`, url: a.url, name: a.name });
                  }
                });
                (it.findingsAttachments || []).forEach((a) => {
                  if (/\.(png|jpe?g|gif|webp|bmp|svg)(\?.*)?$/i.test(a.name || a.url) || (a.type || '').startsWith('image/') || (a.url || '').startsWith('data:image/')) {
                    allPhotos.push({ label: `Item #${idx + 1} Findings: ${it.itemName}`, url: a.url, name: a.name });
                  }
                });
              });
              (job.findingsAttachments || []).forEach((a) => {
                if (/\.(png|jpe?g|gif|webp|bmp|svg)(\?.*)?$/i.test(a.name || a.url) || (a.type || '').startsWith('image/') || (a.url || '').startsWith('data:image/')) {
                  allPhotos.push({ label: 'Overall Findings', url: a.url, name: a.name });
                }
              });
              if (allPhotos.length === 0) return null;
              return (
                <div className="px-2.5 pb-2.5 print-no-break">
                  <div className="border border-black p-2 bg-white">
                    <div className="font-bold text-[9.5px] uppercase mb-1.5">Inspection &amp; Item Photos</div>
                    <div className="grid grid-cols-4 gap-2">
                      {allPhotos.map((p, i) => (
                        <div key={i} className="border border-gray-300 p-1 text-center">
                          <img src={resolveFileUrl(p.url)} alt={p.name} className="w-full h-24 object-contain mx-auto" />
                          <div className="text-[8px] text-gray-700 mt-0.5 truncate">{p.label}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Required Spare Parts & Machining Operations */}
            {(parts.length > 0 || ops.length > 0) && (
              <div className="px-2.5 pb-2.5 space-y-2 print-no-break">
                <div className="font-bold text-[10px] uppercase tracking-wider text-black">
                  3. Required Spare Parts &amp; Workshop Operations
                </div>
                {parts.length > 0 && (
                  <table className="w-full border border-black text-[9.5px]">
                    <thead>
                      <tr className="bg-gray-100 border-b border-black font-bold uppercase text-[8.5px]">
                        <th className="border-r border-black p-1 text-left">Spare Part / Component</th>
                        <th className="border-r border-black p-1 text-left w-28">Part No</th>
                        <th className="border-r border-black p-1 text-center w-14">Qty</th>
                        <th className="p-1 text-right w-24">Est. Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {parts.map((p: any, i: number) => (
                        <tr key={i} className="border-b border-black">
                          <td className="border-r border-black p-1 font-medium">{p.name}</td>
                          <td className="border-r border-black p-1 font-mono">{p.partNo || '-'}</td>
                          <td className="border-r border-black p-1 text-center">{p.qty || 1}</td>
                          <td className="p-1 text-right font-mono">{formatCurrency(Number(p.total || 0))}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                {ops.length > 0 && (
                  <table className="w-full border border-black text-[9.5px]">
                    <thead>
                      <tr className="bg-gray-100 border-b border-black font-bold uppercase text-[8.5px]">
                        <th className="border-r border-black p-1 text-left">Machining / Labor Operation</th>
                        <th className="border-r border-black p-1 text-left w-32">Machine / Workcenter</th>
                        <th className="border-r border-black p-1 text-center w-16">Est. Hrs</th>
                        <th className="p-1 text-right w-24">Est. Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ops.map((op: any, i: number) => (
                        <tr key={i} className="border-b border-black">
                          <td className="border-r border-black p-1 font-medium">{op.operationName}</td>
                          <td className="border-r border-black p-1">{op.machineName || '-'}</td>
                          <td className="border-r border-black p-1 text-center">{op.estimatedHours || 1}</td>
                          <td className="p-1 text-right font-mono">{formatCurrency(Number(op.total || 0))}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                {Number(job.estimatedRepairCost || 0) > 0 && (
                  <div className="flex justify-end text-[10.5px] font-bold pt-1">
                    <span>Estimated Total Repair Cost: {formatCurrency(Number(job.estimatedRepairCost))}</span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Footer / Sign-off */}
          <div className="border-t border-black p-3 print-no-break">
            <div className="grid grid-cols-3 gap-6 pt-8 text-center text-[9.5px]">
              <div>
                <div className="border-t border-black pt-1 font-bold uppercase">Inspected By</div>
                <div className="text-[8.5px] text-gray-600">{job.assignedTechnician || job.diagnosisCompletedBy || 'Workshop Engineer'}</div>
              </div>
              <div>
                <div className="border-t border-black pt-1 font-bold uppercase">Checked By</div>
                <div className="text-[8.5px] text-gray-600">Workshop Manager / QA</div>
              </div>
              <div>
                <div className="border-t border-black pt-1 font-bold uppercase">Customer Acknowledgment</div>
                <div className="text-[8.5px] text-gray-600">Signature &amp; Date</div>
              </div>
            </div>
            <div className="mt-3 pt-1.5 border-t border-gray-300 flex justify-between text-[8px] text-gray-500">
              <span>REX INDUSTRIES (PVT) LTD — Technical Service &amp; Inspection Division</span>
              <span>SRN: {job.jobNo} | WO: {woNo}</span>
            </div>
          </div>
        </div>
      </div>
    </>
  );
};
