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
  notes?: string;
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
  notes,
}) => {
  const { settings } = useSettings();
  const s: any = settings || {};

  const logoSrc =
    resolveFileUrl(s.company_logo || s.logo || s.companyLogo || '') || '/rex-logo.png';
  const companyName = s.company_name || s.companyName || 'Rex Industries (Pvt) Ltd';
  const companyAddress =
    s.company_address ||
    s.address ||
    'No.451/2 , Chilaw Road , Kattuwa , Negombo Sri Lanka';

  const consigneeName = customer?.company || customer?.name || 'Consignee';
  const consigneeAddr = customerAddress || customer?.address || '';
  const shipToDest = countryOfDestination || customer?.country || '';

  const computedTotal =
    Number(total || 0) > 0
      ? Number(total)
      : items.reduce((sum, it) => sum + Number(it.qty || 0) * Number(it.unitPrice || 0), 0);

  return (
    <div
      id="invoice-print-area"
      className="bg-white text-black mx-auto"
      style={{
        width: '210mm',
        minHeight: '297mm',
        padding: '12mm 14mm',
        fontFamily: 'Arial, Helvetica, sans-serif',
        fontSize: '11px',
        lineHeight: 1.4,
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
      }}
    >
      <div>
        {/* Top Header: Logo + Company on Left, COMMERCIAL INVOICE + Meta on Right */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            borderBottom: '2px solid #0f172a',
            paddingBottom: '10px',
            marginBottom: '12px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <img
              src={logoSrc}
              alt="Company Logo"
              style={{ height: '44px', width: 'auto', objectFit: 'contain' }}
            />
            <div>
              <div style={{ fontWeight: 800, fontSize: '14px', color: '#0f172a' }}>
                {companyName}
              </div>
              <div style={{ fontSize: '9.5px', color: '#334155', maxWidth: '280px' }}>
                {companyAddress}
              </div>
            </div>
          </div>

          <div style={{ textAlign: 'right' }}>
            <div
              style={{
                fontSize: '20px',
                fontWeight: 900,
                letterSpacing: '0.8px',
                color: '#0f172a',
                marginBottom: '6px',
              }}
            >
              COMMERCIAL INVOICE
            </div>
            <table style={{ marginLeft: 'auto', borderCollapse: 'collapse', fontSize: '10.5px' }}>
              <tbody>
                <tr>
                  <td style={{ padding: '1px 10px 1px 0', color: '#475569', fontWeight: 700, textAlign: 'right' }}>
                    Date
                  </td>
                  <td style={{ padding: '1px 0', fontWeight: 700, textAlign: 'right' }}>
                    {fmtDate(date)}
                  </td>
                </tr>
                <tr>
                  <td style={{ padding: '1px 10px 1px 0', color: '#475569', fontWeight: 700, textAlign: 'right' }}>
                    No
                  </td>
                  <td style={{ padding: '1px 0', fontWeight: 800, textAlign: 'right', color: '#0f172a' }}>
                    {docNo || '-'}
                  </td>
                </tr>
                <tr>
                  <td style={{ padding: '1px 10px 1px 0', color: '#475569', fontWeight: 700, textAlign: 'right' }}>
                    PO number
                  </td>
                  <td style={{ padding: '1px 0', fontWeight: 700, textAlign: 'right' }}>
                    {poNo || '-'}
                  </td>
                </tr>
                <tr>
                  <td style={{ padding: '1px 10px 1px 0', color: '#475569', fontWeight: 700, textAlign: 'right' }}>
                    Sales Order No
                  </td>
                  <td style={{ padding: '1px 0', fontWeight: 700, textAlign: 'right' }}>
                    {orderNo || '-'}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* Ship To Block */}
        <div style={{ marginBottom: '12px' }}>
          <div style={{ fontWeight: 800, fontSize: '10.5px', color: '#334155', marginBottom: '2px' }}>
            Ship To
          </div>
          <div style={{ fontWeight: 700, fontSize: '12px', color: '#0f172a' }}>
            {consigneeName}
          </div>
          {consigneeAddr && (
            <div style={{ fontSize: '10.5px', color: '#1e293b', whiteSpace: 'pre-line', maxWidth: '340px' }}>
              {consigneeAddr}
            </div>
          )}
          {shipToDest && (
            <div style={{ fontSize: '10.5px', fontWeight: 600, color: '#1e293b' }}>
              {shipToDest}
            </div>
          )}
        </div>

        {/* 4-Column Shipping Strip */}
        <table
          style={{
            width: '100%',
            borderCollapse: 'collapse',
            marginBottom: '12px',
            border: '1px solid #334155',
            fontSize: '10px',
          }}
        >
          <thead>
            <tr style={{ backgroundColor: '#f1f5f9', borderBottom: '1px solid #334155' }}>
              <th style={{ padding: '5px 8px', textAlign: 'left', borderRight: '1px solid #334155', fontWeight: 800 }}>
                REQUISITIONER
              </th>
              <th style={{ padding: '5px 8px', textAlign: 'left', borderRight: '1px solid #334155', fontWeight: 800 }}>
                SHIP TO
              </th>
              <th style={{ padding: '5px 8px', textAlign: 'left', borderRight: '1px solid #334155', fontWeight: 800 }}>
                F.O.B / C.I.F
              </th>
              <th style={{ padding: '5px 8px', textAlign: 'left', fontWeight: 800 }}>
                SHIPPING TERMS
              </th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td style={{ padding: '5px 8px', borderRight: '1px solid #334155', fontWeight: 600 }}>
                {consigneeName}
              </td>
              <td style={{ padding: '5px 8px', borderRight: '1px solid #334155', fontWeight: 600 }}>
                {shipToDest || consigneeAddr || '-'}
              </td>
              <td style={{ padding: '5px 8px', borderRight: '1px solid #334155', fontWeight: 600 }}>
                {priceBasis || 'FOB'}
              </td>
              <td style={{ padding: '5px 8px', fontWeight: 600 }}>
                {modeOfPayment || 'TT in Advance'}
              </td>
            </tr>
          </tbody>
        </table>

        {/* Line Items Table */}
        <table
          style={{
            width: '100%',
            borderCollapse: 'collapse',
            border: '1px solid #334155',
            fontSize: '10px',
            marginBottom: '10px',
          }}
        >
          <thead>
            <tr style={{ backgroundColor: '#f1f5f9', borderBottom: '1.5px solid #0f172a' }}>
              <th style={{ padding: '6px 6px', textAlign: 'center', borderRight: '1px solid #cbd5e1', width: '40px', fontWeight: 800 }}>
                NO&apos;S
              </th>
              <th style={{ padding: '6px 8px', textAlign: 'left', borderRight: '1px solid #cbd5e1', fontWeight: 800 }}>
                DESCRIPTION
              </th>
              <th style={{ padding: '6px 6px', textAlign: 'center', borderRight: '1px solid #cbd5e1', width: '82px', fontWeight: 800 }}>
                HS Code
              </th>
              <th style={{ padding: '6px 6px', textAlign: 'center', borderRight: '1px solid #cbd5e1', width: '92px', fontWeight: 800 }}>
                Country of origin
              </th>
              <th style={{ padding: '6px 6px', textAlign: 'right', borderRight: '1px solid #cbd5e1', width: '50px', fontWeight: 800 }}>
                QTY
              </th>
              <th style={{ padding: '6px 8px', textAlign: 'right', borderRight: '1px solid #cbd5e1', width: '78px', fontWeight: 800 }}>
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
                <tr key={idx} style={{ borderBottom: '1px solid #e2e8f0' }}>
                  <td style={{ padding: '6px', textAlign: 'center', borderRight: '1px solid #cbd5e1', fontWeight: 700 }}>
                    {idx + 1}
                  </td>
                  <td style={{ padding: '6px 8px', borderRight: '1px solid #cbd5e1' }}>
                    <div style={{ fontWeight: 700, color: '#0f172a' }}>{it.description}</div>
                    {(it.details || it.specifications) && (
                      <div style={{ fontSize: '9px', color: '#475569', marginTop: '2px' }}>
                        {it.details || it.specifications}
                      </div>
                    )}
                  </td>
                  <td style={{ padding: '6px', textAlign: 'center', borderRight: '1px solid #cbd5e1', fontFamily: 'monospace' }}>
                    {it.hsCode || '8473-30-90'}
                  </td>
                  <td style={{ padding: '6px', textAlign: 'center', borderRight: '1px solid #cbd5e1' }}>
                    {it.countryOfOrigin || countryOfExport}
                  </td>
                  <td style={{ padding: '6px', textAlign: 'right', borderRight: '1px solid #cbd5e1', fontWeight: 700 }}>
                    {it.qty}
                  </td>
                  <td style={{ padding: '6px 8px', textAlign: 'right', borderRight: '1px solid #cbd5e1', fontFamily: 'monospace' }}>
                    {fmtMoney(it.unitPrice)}
                  </td>
                  <td style={{ padding: '6px 8px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 700 }}>
                    {fmtMoney(lineTotal)}
                  </td>
                </tr>
              );
            })}

            {/* Country of Origin Summary Row */}
            <tr style={{ borderBottom: '1px solid #cbd5e1' }}>
              <td style={{ padding: '5px 6px', borderRight: '1px solid #cbd5e1' }} />
              <td colSpan={6} style={{ padding: '5px 8px', fontWeight: 700, color: '#334155' }}>
                Country of Origin - {countryOfExport}
              </td>
            </tr>

            {/* Sub Total Row */}
            <tr style={{ backgroundColor: '#f8fafc', borderTop: '1.5px solid #0f172a' }}>
              <td colSpan={6} style={{ padding: '7px 10px', textAlign: 'right', fontWeight: 900, fontSize: '11px' }}>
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
          </tbody>
        </table>

        {/* Optional Note */}
        {notes && (
          <div style={{ marginBottom: '10px', fontSize: '10px', color: '#1e293b', whiteSpace: 'pre-line' }}>
            <strong>Note- </strong>
            {notes}
          </div>
        )}

        {/* Beneficiary & Bank Details */}
        <div
          style={{
            marginTop: '10px',
            padding: '8px 10px',
            border: '1px solid #cbd5e1',
            backgroundColor: '#f8fafc',
            fontSize: '10px',
            lineHeight: 1.5,
          }}
        >
          <div><strong>Beneficiary Name</strong> - Rex Industries (Pvt) Ltd</div>
          <div><strong>Beneficiary Bank</strong> - Commercial Bank of Ceylon PLC</div>
          <div><strong>Beneficiary Address</strong> - No.451/2 , Chilaw Road , Kattuwa , Negombo Sri Lanka</div>
          <div><strong>Bank Address</strong> - No.24,26,Fernando Avenue , Negombo , Sri Lanka</div>
          <div><strong>SWIFT Code</strong> - CCEYLKLX</div>
          <div><strong>Account No</strong> - 1130095432</div>
          <div><strong>Payment Terms</strong> - {modeOfPayment || 'TT in Advance'}</div>
        </div>
      </div>

      {/* Signature + Footer */}
      <div style={{ marginTop: '24px' }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'flex-end',
            alignItems: 'flex-end',
            gap: '32px',
            marginBottom: '18px',
          }}
        >
          <div style={{ textAlign: 'center', minWidth: '180px' }}>
            <div style={{ borderTop: '1px solid #0f172a', paddingTop: '4px', fontWeight: 700, fontSize: '10px' }}>
              Authorised Signature
            </div>
          </div>
          <div style={{ fontWeight: 700, fontSize: '10px' }}>
            Date &nbsp; {fmtDate(date).replace(/-/g, '/')}
          </div>
        </div>

        <div
          style={{
            textAlign: 'center',
            fontWeight: 800,
            fontSize: '10px',
            letterSpacing: '0.6px',
            borderTop: '1px solid #cbd5e1',
            paddingTop: '8px',
            color: '#334155',
          }}
        >
          FOR ALL YOUR ENGINEERING SOLUTIONS AND MACHINERY REQUIREMENT.
        </div>
      </div>
    </div>
  );
};
