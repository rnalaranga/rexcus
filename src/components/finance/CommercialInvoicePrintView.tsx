import React from 'react';
import { useSettings } from '@/contexts/SettingsContext';
import { resolveFileUrl } from '@/lib/utils';

export interface CommercialInvoiceItem {
  countryOfOrigin?: string;
  marksAndNos?: string;
  noOfPkgs?: number | string;
  typeOfPackaging?: string;
  description: string;
  details?: string;
  specifications?: string;
  hsCode?: string;
  qty: number;
  unit?: string;
  weight?: number | string;
  unitPrice: number;
}

export interface CommercialInvoicePrintViewProps {
  docNo: string;
  date: string;
  orderNo?: string;
  poNo?: string;
  quotationNo?: string;
  dispatchNo?: string;
  airWaybillNo?: string;
  countryOfExport?: string;
  reasonForExport?: string;
  countryOfDestination?: string;
  modeOfPayment?: string;
  priceBasis?: 'FOB' | 'CNF' | 'CIF' | string;
  currency?: string;
  customer?: {
    name?: string;
    company?: string;
    address?: string;
    phone?: string;
    email?: string;
    vat?: string;
    country?: string;
  };
  customerAddress?: string;
  customerPhone?: string;
  customerVat?: string;
  importerDetails?: string;
  items: CommercialInvoiceItem[];
  total: number;
  discountAmount?: number;
  notes?: string;
  specialNote?: string;
  status?: string;
  isCancelled?: boolean;
}

const fmtMoney = (val: number) =>
  Number(val || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const fmtDate = (d?: string) => {
  if (!d) return new Date().toISOString().slice(0, 10);
  return String(d).slice(0, 10);
};

export const CommercialInvoicePrintView: React.FC<CommercialInvoicePrintViewProps> = ({
  docNo,
  date,
  orderNo,
  poNo,
  countryOfExport = 'Sri Lanka',
  countryOfDestination,
  modeOfPayment = 'TT in Advance',
  priceBasis = 'FOB',
  currency = 'USD',
  customer,
  customerAddress,
  items = [],
  total,
  discountAmount = 0,
  notes,
  status = '',
  isCancelled = false,
  specialNote,
}) => {
  const { settings } = useSettings();
  const s: any = settings || {};

  const logoSrc =
    resolveFileUrl(s.company_logo || s.logo || s.companyLogo || '') || '/rex-logo.png';
  const companyName = s.company_name || s.companyName || 'Rex Industries (Pvt) Ltd';
  const companyAddress =
    s.company_address ||
    s.address ||
    'No. 451/2, Chilaw Road, Kattuwa, Negombo, Sri Lanka';

  const consigneeName = customer?.company || customer?.name || 'Consignee';
  const consigneeAddr = customerAddress || customer?.address || '';
  const shipToDest = countryOfDestination || customer?.country || '';

  const computedTotal =
    Number(total || 0) > 0
      ? Number(total)
      : items.reduce((sum, it) => sum + Number(it.qty || 0) * Number(it.unitPrice || 0), 0);

  const tableBorder = '1px solid #000000';

  return (
    <div style={{ background: '#ffffff', width: '100%' }}>
      <style>{`
        @media print {
          @page { size: A4 portrait; margin: 8mm; }
          body * { visibility: hidden !important; }
          #invoice-preview, #invoice-preview * { visibility: visible !important; }
          #invoice-preview {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            max-width: 100% !important;
            margin: 0 !important;
            padding: 0 !important;
            background: #ffffff !important;
            color: #000000 !important;
            box-shadow: none !important;
            border: none !important;
            box-sizing: border-box !important;
          }
          .print-no-break {
            page-break-inside: avoid !important;
            break-inside: avoid !important;
          }
        }
      `}</style>
      <div
        id="invoice-preview"
        style={{
          position: 'relative',
          fontFamily: "'Inter', Arial, Helvetica, sans-serif",
          background: '#ffffff',
          color: '#000000',
          fontSize: '11px',
          lineHeight: 1.35,
          padding: '8mm 10mm',
          maxWidth: '760px',
          width: '100%',
          margin: '0 auto',
          boxSizing: 'border-box',
        }}
      >
        {(isCancelled || ['cancelled', 'canceled'].includes(String(status || '').toLowerCase())) && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              pointerEvents: 'none',
              zIndex: 50,
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                transform: 'rotate(-32deg)',
                border: '6px solid rgba(220, 38, 38, 0.35)',
                color: 'rgba(220, 38, 38, 0.35)',
                fontSize: '72px',
                fontWeight: 900,
                letterSpacing: '0.18em',
                padding: '10px 36px',
                borderRadius: '12px',
                textTransform: 'uppercase',
                userSelect: 'none',
                whiteSpace: 'nowrap',
              }}
            >
              CANCELLED
            </div>
          </div>
        )}
        {/* 1. HEADER: Logo on Left, Boxed COMMERCIAL INVOICE Title on Right (matching Tax Invoice) */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: '12px',
            minHeight: '48px',
            width: '100%',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <img
              src={logoSrc}
              alt="Company Logo"
              style={{ maxHeight: '50px', maxWidth: '180px', objectFit: 'contain' }}
              crossOrigin="anonymous"
            />
            <div>
              <div style={{ fontWeight: 800, fontSize: '12px', color: '#000000' }}>
                {companyName}
              </div>
              <div style={{ fontSize: '9.5px', color: '#222222', maxWidth: '280px' }}>
                {companyAddress}
              </div>
            </div>
          </div>

          <div
            style={{
              border: tableBorder,
              padding: '5px 22px',
              fontSize: '15px',
              fontWeight: 800,
              letterSpacing: '0.8px',
              textTransform: 'uppercase',
              textAlign: 'center',
            }}
          >
            COMMERCIAL INVOICE
          </div>
        </div>

        {/* 2. TOP SECTION GRID: Ship To on Left + Date / No / PO / Sales Order No on Right */}
        <div style={{ border: tableBorder, marginBottom: '14px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1.15fr 0.85fr' }}>
            {/* Left: Ship To */}
            <div style={{ padding: '10px 12px', borderRight: tableBorder }}>
              <div style={{ fontWeight: 800, fontSize: '10px', textTransform: 'uppercase', marginBottom: '4px' }}>
                Ship To:
              </div>
              <div style={{ fontWeight: 800, fontSize: '12px', color: '#000000' }}>
                {consigneeName}
              </div>
              {consigneeAddr && (
                <div style={{ fontSize: '10.5px', whiteSpace: 'pre-line', marginTop: '3px', lineHeight: 1.4 }}>
                  {consigneeAddr}
                </div>
              )}
              {shipToDest && (
                <div style={{ fontSize: '10.5px', fontWeight: 700, marginTop: '3px' }}>
                  {shipToDest}
                </div>
              )}
            </div>

            {/* Right: Document Meta */}
            <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '115px 1fr', borderBottom: '1px solid #cbd5e1', padding: '6px 10px' }}>
                <span style={{ fontWeight: 700 }}>Date :</span>
                <span style={{ fontWeight: 700, textAlign: 'right', fontFamily: 'monospace' }}>{fmtDate(date)}</span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '115px 1fr', borderBottom: '1px solid #cbd5e1', padding: '6px 10px' }}>
                <span style={{ fontWeight: 700 }}>No :</span>
                <span style={{ fontWeight: 800, textAlign: 'right', fontFamily: 'monospace' }}>{docNo || '-'}</span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '115px 1fr', borderBottom: '1px solid #cbd5e1', padding: '6px 10px' }}>
                <span style={{ fontWeight: 700 }}>PO Number :</span>
                <span style={{ fontWeight: 700, textAlign: 'right', fontFamily: 'monospace' }}>{poNo || '-'}</span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '115px 1fr', padding: '6px 10px' }}>
                <span style={{ fontWeight: 700 }}>Sales Order No :</span>
                <span style={{ fontWeight: 700, textAlign: 'right', fontFamily: 'monospace' }}>{orderNo || '-'}</span>
              </div>
            </div>
          </div>
        </div>

        {/* 3. 4-Column Shipping Strip (with clear spacing above & below) */}
        <div style={{ border: tableBorder, marginBottom: '14px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 0.8fr 1fr', borderBottom: tableBorder, background: '#f8fafc' }}>
            <div style={{ padding: '6px 8px', borderRight: tableBorder, fontWeight: 800, fontSize: '9.5px', textTransform: 'uppercase' }}>
              REQUISITIONER
            </div>
            <div style={{ padding: '6px 8px', borderRight: tableBorder, fontWeight: 800, fontSize: '9.5px', textTransform: 'uppercase' }}>
              SHIP TO
            </div>
            <div style={{ padding: '6px 8px', borderRight: tableBorder, fontWeight: 800, fontSize: '9.5px', textTransform: 'uppercase' }}>
              F.O.B / C.I.F
            </div>
            <div style={{ padding: '6px 8px', fontWeight: 800, fontSize: '9.5px', textTransform: 'uppercase' }}>
              SHIPPING TERMS
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 0.8fr 1fr' }}>
            <div style={{ padding: '7px 8px', borderRight: tableBorder, fontWeight: 600 }}>
              {consigneeName}
            </div>
            <div style={{ padding: '7px 8px', borderRight: tableBorder, fontWeight: 600 }}>
              {shipToDest || consigneeAddr || '-'}
            </div>
            <div style={{ padding: '7px 8px', borderRight: tableBorder, fontWeight: 700 }}>
              {priceBasis || 'FOB'}
            </div>
            <div style={{ padding: '7px 8px', fontWeight: 600 }}>
              {modeOfPayment || 'TT in Advance'}
            </div>
          </div>
        </div>

        {/* 4. Line Items Table */}
        <table
          style={{
            width: '100%',
            borderCollapse: 'collapse',
            border: tableBorder,
            fontSize: '10.5px',
          }}
        >
          <thead>
            <tr style={{ background: '#f3f4f6', borderBottom: tableBorder }}>
              <th style={{ padding: '6px 5px', textAlign: 'center', borderRight: tableBorder, width: '38px', fontWeight: 800 }}>
                NO&apos;S
              </th>
              <th style={{ padding: '6px 8px', textAlign: 'left', borderRight: tableBorder, fontWeight: 800 }}>
                DESCRIPTION
              </th>
              <th style={{ padding: '6px 6px', textAlign: 'center', borderRight: tableBorder, width: '78px', fontWeight: 800 }}>
                HS Code
              </th>
              <th style={{ padding: '6px 6px', textAlign: 'center', borderRight: tableBorder, width: '88px', fontWeight: 800 }}>
                Country of origin
              </th>
              <th style={{ padding: '6px 6px', textAlign: 'right', borderRight: tableBorder, width: '48px', fontWeight: 800 }}>
                QTY
              </th>
              <th style={{ padding: '6px 8px', textAlign: 'right', borderRight: tableBorder, width: '78px', fontWeight: 800 }}>
                UNIT PRICE
              </th>
              <th style={{ padding: '6px 8px', textAlign: 'right', width: '92px', fontWeight: 800 }}>
                TOTAL IN {currency}
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((it, idx) => {
              const lineTotal = Number(it.qty || 0) * Number(it.unitPrice || 0);
              return (
                <tr key={idx} style={{ borderBottom: '1px solid #d1d5db' }}>
                  <td style={{ padding: '6px 5px', textAlign: 'center', borderRight: tableBorder, fontWeight: 700, verticalAlign: 'top' }}>
                    {idx + 1}
                  </td>
                  <td style={{ padding: '6px 8px', borderRight: tableBorder, verticalAlign: 'top' }}>
                    <div style={{ fontWeight: 700, color: '#000000', whiteSpace: 'pre-wrap', lineHeight: 1.4 }}>{it.description}</div>
                    {(it.details || it.specifications) && (
                      <div style={{ fontSize: '9.5px', color: '#374151', marginTop: '2px', whiteSpace: 'pre-line' }}>
                        {it.details || it.specifications}
                      </div>
                    )}
                  </td>
                  <td style={{ padding: '6px 6px', textAlign: 'center', borderRight: tableBorder, fontFamily: 'monospace', verticalAlign: 'top' }}>
                    {it.hsCode || '8473-30-90'}
                  </td>
                  <td style={{ padding: '6px 6px', textAlign: 'center', borderRight: tableBorder, verticalAlign: 'top' }}>
                    {it.countryOfOrigin || countryOfExport}
                  </td>
                  <td style={{ padding: '6px 6px', textAlign: 'right', borderRight: tableBorder, fontWeight: 700, fontFamily: 'monospace', verticalAlign: 'top' }}>
                    {it.qty}
                  </td>
                  <td style={{ padding: '6px 8px', textAlign: 'right', borderRight: tableBorder, fontFamily: 'monospace', verticalAlign: 'top' }}>
                    {fmtMoney(it.unitPrice)}
                  </td>
                  <td style={{ padding: '6px 8px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 700, verticalAlign: 'top' }}>
                    {fmtMoney(lineTotal)}
                  </td>
                </tr>
              );
            })}

            {/* Country of Origin Summary Row */}
            <tr style={{ borderBottom: tableBorder }}>
              <td style={{ padding: '5px', borderRight: tableBorder }} />
              <td colSpan={6} style={{ padding: '5px 8px', fontWeight: 700 }}>
                Country of Origin - {countryOfExport}
              </td>
            </tr>

            {/* Sub Total / Discount / Total Rows */}
            {Number(discountAmount || 0) > 0 ? (
              <>
                <tr style={{ background: '#f8fafc', borderTop: tableBorder }}>
                  <td colSpan={6} style={{ padding: '6px 10px', textAlign: 'right', borderRight: tableBorder, fontWeight: 700, fontSize: '10.5px' }}>
                    Sub Total ({currency})
                  </td>
                  <td style={{ padding: '6px 8px', textAlign: 'right', fontWeight: 700, fontSize: '11px', fontFamily: 'monospace' }}>
                    {fmtMoney(items.reduce((s, it: any) => s + Number(it.total || (Number(it.qty || 0) * Number(it.unitPrice || 0))), 0))}
                  </td>
                </tr>
                <tr style={{ background: '#f8fafc', borderTop: tableBorder }}>
                  <td colSpan={6} style={{ padding: '6px 10px', textAlign: 'right', borderRight: tableBorder, fontWeight: 700, fontSize: '10.5px', color: '#b91c1c' }}>
                    Discount ({currency})
                  </td>
                  <td style={{ padding: '6px 8px', textAlign: 'right', fontWeight: 700, fontSize: '11px', fontFamily: 'monospace', color: '#b91c1c' }}>
                    -{fmtMoney(Number(discountAmount))}
                  </td>
                </tr>
                <tr style={{ background: '#f8fafc', borderTop: tableBorder }}>
                  <td colSpan={6} style={{ padding: '7px 10px', textAlign: 'right', borderRight: tableBorder, fontWeight: 800, fontSize: '11px' }}>
                    Total ({currency})
                  </td>
                  <td style={{ padding: '7px 8px', textAlign: 'right', fontWeight: 900, fontSize: '11.5px', fontFamily: 'monospace' }}>
                    {fmtMoney(computedTotal)}
                  </td>
                </tr>
              </>
            ) : (
              <tr style={{ background: '#f8fafc', borderTop: tableBorder }}>
                <td colSpan={6} style={{ padding: '7px 10px', textAlign: 'right', borderRight: tableBorder, fontWeight: 800, fontSize: '11px' }}>
                  Sub Total ({currency})
                </td>
                <td
                  style={{
                    padding: '7px 8px',
                    textAlign: 'right',
                    fontWeight: 900,
                    fontSize: '11.5px',
                    fontFamily: 'monospace',
                  }}
                >
                  {fmtMoney(computedTotal)}
                </td>
              </tr>
            )}
          </tbody>
        </table>

        {/* Optional Notes */}
        {notes && (
          <div style={{ marginTop: '8px', padding: '6px 10px', border: tableBorder, fontSize: '10px', whiteSpace: 'pre-line' }}>
            <strong>Note: </strong>
            {notes}
          </div>
        )}

        {/* 5. Beneficiary & Bank Details */}
        <div
          className="print-no-break"
          style={{
            marginTop: '14px',
            padding: '10px 12px',
            border: tableBorder,
            fontSize: '10px',
            lineHeight: 1.55,
          }}
        >
          <div><strong>Beneficiary Name</strong> - Rex Industries (Pvt) Ltd</div>
          <div><strong>Beneficiary Bank</strong> - Commercial Bank of Ceylon PLC</div>
          <div><strong>Beneficiary Address</strong> - No.451/2 , Chilaw Road , Kattuwa , Negombo Sri Lanka</div>
          <div><strong>Bank Address</strong> - No.24,26,Fernando Avenue , Negombo , Sri Lanka</div>
          <div><strong>SWIFT Code</strong> - CCEYLKLX</div>
          <div><strong>Account No</strong> - 1130095432</div>
        </div>

        {/* Special Remarks (Commercial Invoice Only) */}
        {specialNote && (
          <div style={{ marginTop: '10px', padding: '8px 10px', border: tableBorder, fontSize: '10px', whiteSpace: 'pre-line' }}>
            <strong>Special Remarks: </strong>
            {specialNote}
          </div>
        )}

        {/* 6. Signature + Footer */}
        <div className="print-no-break" style={{ marginTop: '52px' }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'flex-end',
              alignItems: 'flex-end',
              gap: '36px',
              marginBottom: '18px',
            }}
          >
            <div style={{ textAlign: 'center', minWidth: '190px' }}>
              <div style={{ borderTop: '1px solid #000000', paddingTop: '5px', fontWeight: 700, fontSize: '10px' }}>
                Authorised Signature
              </div>
            </div>
            <div style={{ fontWeight: 700, fontSize: '10px', fontFamily: 'monospace' }}>
              Date: {fmtDate(date).replace(/-/g, '/')}
            </div>
          </div>

          <div
            style={{
              textAlign: 'center',
              fontWeight: 800,
              fontSize: '10px',
              letterSpacing: '0.6px',
              borderTop: tableBorder,
              paddingTop: '8px',
            }}
          >
            FOR ALL YOUR ENGINEERING SOLUTIONS AND MACHINERY REQUIREMENT.
          </div>
        </div>
      </div>
    </div>
  );
};
