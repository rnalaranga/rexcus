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

const fmtUsd = (val: number) =>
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
  quotationNo,
  dispatchNo,
  airWaybillNo,
  countryOfExport = 'Sri Lanka',
  reasonForExport = 'Commercial Sale / Export',
  countryOfDestination,
  modeOfPayment = 'T/T',
  priceBasis = 'FOB',
  currency = 'USD',
  customer,
  customerAddress,
  customerPhone,
  customerVat,
  importerDetails,
  items = [],
  total,
  notes,
}) => {
  const { settings } = useSettings();
  const s: any = settings || {};

  const logoSrc =
    resolveFileUrl(s.company_logo || s.logo || s.companyLogo || '') || '/rex-logo.png';
  const companyName = s.company_name || s.companyName || 'Rex Industries (Pvt) Ltd.';
  const companyAddress =
    s.company_address ||
    s.address ||
    'No. 123, Industrial Zone, Ekala, Ja-Ela, Sri Lanka';
  const companyPhone = s.company_phone || s.phone || '+94 11 223 4567';
  const companyVat = s.vat_number || s.vatNo || s.tax_id || '';

  const consigneeName = customer?.company || customer?.name || 'Consignee';
  const consigneeAddr = customerAddress || customer?.address || '';
  const consigneeTel = customerPhone || customer?.phone || '';
  const consigneeTax = customerVat || customer?.vat || '';

  const exportRefs = [
    docNo ? `Inv: ${docNo}` : '',
    orderNo ? `SO: ${orderNo}` : '',
    poNo ? `PO: ${poNo}` : '',
    quotationNo ? `Quote: ${quotationNo}` : '',
    dispatchNo ? `GP: ${dispatchNo}` : '',
  ]
    .filter(Boolean)
    .join('  |  ');

  const totalPkgs = items.reduce((sum, it) => sum + (Number(it.noOfPkgs) || 0), 0);
  const totalWeight = items.reduce((sum, it) => sum + (Number(it.weight) || 0), 0);
  const computedTotal =
    Number(total || 0) > 0
      ? Number(total)
      : items.reduce((sum, it) => sum + Number(it.qty || 0) * Number(it.unitPrice || 0), 0);

  const payLower = String(modeOfPayment || '').toLowerCase();
  const isLC = payLower.includes('l/c') || payLower.includes('lc');
  const isTT = payLower.includes('t/t') || payLower.includes('tt') || payLower.includes('wire') || payLower.includes('bank');
  const isOthersPay = !isLC && !isTT;

  const basisUpper = String(priceBasis || 'FOB').toUpperCase();
  const isFOB = basisUpper.includes('FOB');
  const isCNF = basisUpper.includes('C&F') || basisUpper.includes('CNF') || basisUpper.includes('C & F');
  const isCIF = basisUpper.includes('CIF');

  const minRows = Math.max(items.length, 6);

  return (
    <div
      id="invoice-print-area"
      className="bg-white text-black mx-auto"
      style={{
        width: '210mm',
        minHeight: '297mm',
        padding: '10mm 10mm',
        fontFamily: 'Arial, Helvetica, sans-serif',
        fontSize: '10px',
        lineHeight: 1.3,
        boxSizing: 'border-box',
      }}
    >
      {/* Top Header with Company Logo + COMMERCIAL INVOICE Title */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: '6px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <img
            src={logoSrc}
            alt="Company Logo"
            style={{ height: '38px', width: 'auto', objectFit: 'contain' }}
          />
          <div>
            <div style={{ fontWeight: 800, fontSize: '12px', letterSpacing: '0.3px' }}>
              {companyName}
            </div>
            <div style={{ fontSize: '8.5px', color: '#334155' }}>
              {companyAddress}
            </div>
          </div>
        </div>

        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: '19px', fontWeight: 900, letterSpacing: '0.8px' }}>
            COMMERCIAL INVOICE
          </div>
        </div>

        <div style={{ textAlign: 'right', fontSize: '8.5px', color: '#334155' }}>
          <div>(Please complete in English print)</div>
          <div style={{ fontWeight: 700, marginTop: '2px' }}>CURRENCY: {currency}</div>
        </div>
      </div>

      {/* Air Waybill Row */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderTop: '1.5px solid #000',
          paddingTop: '6px',
          paddingBottom: '6px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span style={{ fontWeight: 800, fontSize: '9.5px' }}>INTERNATIONAL AIR WAYBILL NO.</span>
          <div
            style={{
              border: '1.2px solid #000',
              minWidth: '175px',
              height: '22px',
              padding: '3px 6px',
              fontFamily: 'monospace',
              fontWeight: 700,
              fontSize: '10px',
            }}
          >
            {airWaybillNo || ''}
          </div>
        </div>
        <div style={{ textAlign: 'right', fontSize: '8.5px' }}>
          (NOTE: All shipments must be accompanied by an
          <br />
          International Air Waybill &amp; two duplicate copies of CI.)
        </div>
      </div>

      {/* Main Boxed Grid */}
      <table
        style={{
          width: '100%',
          borderCollapse: 'collapse',
          border: '1.5px solid #000',
        }}
      >
        <tbody>
          {/* Row 1: Date of Exportation | Shipper's Export References */}
          <tr>
            <td
              style={{
                width: '50%',
                borderRight: '1.2px solid #000',
                borderBottom: '1.2px solid #000',
                padding: '4px 6px',
                verticalAlign: 'top',
              }}
            >
              <div style={{ fontWeight: 800, fontSize: '8.5px' }}>DATE OF EXPORTATION</div>
              <div style={{ fontWeight: 700, fontSize: '10.5px', marginTop: '3px', fontFamily: 'monospace' }}>
                {fmtDate(date)}
              </div>
            </td>
            <td
              style={{
                width: '50%',
                borderBottom: '1.2px solid #000',
                padding: '4px 6px',
                verticalAlign: 'top',
              }}
            >
              <div style={{ fontWeight: 800, fontSize: '8.5px' }}>
                SHIPPER&apos;S EXPORT REFERENCES <span style={{ fontWeight: 400 }}>(i.e., order no., invoice no.)</span>
              </div>
              <div style={{ fontWeight: 700, fontSize: '10px', marginTop: '3px', fontFamily: 'monospace' }}>
                {exportRefs || docNo}
              </div>
            </td>
          </tr>

          {/* Row 2: Shipper / Exporter | Consignee */}
          <tr>
            <td
              style={{
                borderRight: '1.2px solid #000',
                borderBottom: '1.2px solid #000',
                padding: '5px 6px',
                verticalAlign: 'top',
                height: '86px',
              }}
            >
              <div style={{ fontWeight: 800, fontSize: '8.5px' }}>
                SHIPPER / EXPORTER{' '}
                <span style={{ fontWeight: 400, fontSize: '7.5px' }}>
                  (complete name, address, telephone, Business Registration No./ Customs / Tax ID No.)
                </span>
              </div>
              <div style={{ marginTop: '4px', fontSize: '9.5px' }}>
                <div style={{ fontWeight: 800 }}>{companyName}</div>
                <div>{companyAddress}</div>
                <div>Tel: {companyPhone}</div>
                {companyVat && <div>Tax / VAT / BR No: {companyVat}</div>}
              </div>
            </td>
            <td
              style={{
                borderBottom: '1.2px solid #000',
                padding: '5px 6px',
                verticalAlign: 'top',
                height: '86px',
              }}
            >
              <div style={{ fontWeight: 800, fontSize: '8.5px' }}>
                CONSIGNEE{' '}
                <span style={{ fontWeight: 400, fontSize: '7.5px' }}>
                  (complete name, address, telephone, Business Registration No./ Customs / Tax ID No.)
                </span>
              </div>
              <div style={{ marginTop: '4px', fontSize: '9.5px' }}>
                <div style={{ fontWeight: 800 }}>{consigneeName}</div>
                {consigneeAddr && <div style={{ whiteSpace: 'pre-line' }}>{consigneeAddr}</div>}
                {consigneeTel && <div>Tel: {consigneeTel}</div>}
                {consigneeTax && <div>Tax / VAT ID: {consigneeTax}</div>}
              </div>
            </td>
          </tr>

          {/* Row 3: Country of Export + Reason + Ultimate Destination | Importer */}
          <tr>
            <td
              style={{
                borderRight: '1.2px solid #000',
                borderBottom: '1.2px solid #000',
                padding: 0,
                verticalAlign: 'top',
              }}
            >
              <div style={{ borderBottom: '1px solid #000', padding: '4px 6px', minHeight: '28px' }}>
                <div style={{ fontWeight: 800, fontSize: '8.5px' }}>COUNTRY OF EXPORT</div>
                <div style={{ fontWeight: 700, fontSize: '9.5px', marginTop: '2px' }}>{countryOfExport}</div>
              </div>
              <div style={{ borderBottom: '1px solid #000', padding: '4px 6px', minHeight: '32px' }}>
                <div style={{ fontWeight: 800, fontSize: '8.5px' }}>
                  REASON FOR EXPORT <span style={{ fontWeight: 400 }}>(e.g. commercial sale, return for repair)</span>
                </div>
                <div style={{ fontWeight: 600, fontSize: '9.5px', marginTop: '2px' }}>{reasonForExport}</div>
              </div>
              <div style={{ padding: '4px 6px', minHeight: '28px' }}>
                <div style={{ fontWeight: 800, fontSize: '8.5px' }}>COUNTRY OF ULTIMATE DESTINATION</div>
                <div style={{ fontWeight: 700, fontSize: '9.5px', marginTop: '2px' }}>
                  {countryOfDestination || customer?.country || '-'}
                </div>
              </div>
            </td>

            <td
              style={{
                borderBottom: '1.2px solid #000',
                padding: '5px 6px',
                verticalAlign: 'top',
              }}
            >
              <div style={{ fontWeight: 800, fontSize: '8.5px' }}>
                IMPORTER - IF OTHER THAN CONSIGNEE{' '}
                <span style={{ fontWeight: 400, fontSize: '7.5px' }}>(complete name, address and telephone)</span>
              </div>
              <div style={{ marginTop: '6px', fontSize: '9.5px', whiteSpace: 'pre-line' }}>
                {importerDetails || 'Same as Consignee'}
              </div>
            </td>
          </tr>
        </tbody>
      </table>

      {/* Line Items Table (11 Columns matching CI PDF) */}
      <table
        style={{
          width: '100%',
          borderCollapse: 'collapse',
          borderLeft: '1.5px solid #000',
          borderRight: '1.5px solid #000',
          borderBottom: '1.5px solid #000',
        }}
      >
        <thead>
          <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1.2px solid #000', fontSize: '7.8px', fontWeight: 800 }}>
            <th style={{ borderRight: '1px solid #000', padding: '4px 3px', width: '7%', textAlign: 'center' }}>
              COUNTRY<br />OF ORIGIN
            </th>
            <th style={{ borderRight: '1px solid #000', padding: '4px 3px', width: '7%', textAlign: 'center' }}>
              MARKS/<br />NO&apos;S.
            </th>
            <th style={{ borderRight: '1px solid #000', padding: '4px 3px', width: '6%', textAlign: 'center' }}>
              NO. OF<br />PKGS
            </th>
            <th style={{ borderRight: '1px solid #000', padding: '4px 3px', width: '8%', textAlign: 'center' }}>
              TYPE OF<br />PACKAGING
            </th>
            <th style={{ borderRight: '1px solid #000', padding: '4px 5px', width: '32%', textAlign: 'left' }}>
              <div style={{ textAlign: 'center' }}>FULL DESCRIPTION OF GOODS</div>
              <div style={{ fontWeight: 400, fontSize: '7px', marginTop: '2px', lineHeight: 1.15 }}>
                What is it? What is it made of? What is it used for?
              </div>
            </th>
            <th style={{ borderRight: '1px solid #000', padding: '4px 3px', width: '8%', textAlign: 'center' }}>
              HS CODE
            </th>
            <th style={{ borderRight: '1px solid #000', padding: '4px 3px', width: '5%', textAlign: 'center' }}>
              QTY.
            </th>
            <th style={{ borderRight: '1px solid #000', padding: '4px 3px', width: '7%', textAlign: 'center' }}>
              UNIT OF<br />MEASURE
              <div style={{ fontWeight: 400, fontSize: '6.8px' }}>pcs / set</div>
            </th>
            <th style={{ borderRight: '1px solid #000', padding: '4px 3px', width: '6%', textAlign: 'center' }}>
              WEIGHT
              <div style={{ fontWeight: 400, fontSize: '6.8px' }}>kg</div>
            </th>
            <th style={{ borderRight: '1px solid #000', padding: '4px 3px', width: '7%', textAlign: 'center' }}>
              UNIT<br />VALUE
              <div style={{ fontWeight: 400, fontSize: '6.8px' }}>{currency}</div>
            </th>
            <th style={{ padding: '4px 3px', width: '7%', textAlign: 'center' }}>
              TOTAL<br />VALUE
              <div style={{ fontWeight: 400, fontSize: '6.8px' }}>{currency}</div>
            </th>
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: minRows }).map((_, idx) => {
            const item = items[idx];
            const lineTotal = item ? Number(item.qty || 0) * Number(item.unitPrice || 0) : 0;
            return (
              <tr key={idx} style={{ borderBottom: '1px solid #e2e8f0', height: '30px', verticalAlign: 'top' }}>
                <td style={{ borderRight: '1px solid #000', padding: '4px 3px', textAlign: 'center', fontSize: '8.5px' }}>
                  {item ? item.countryOfOrigin || countryOfExport : ''}
                </td>
                <td style={{ borderRight: '1px solid #000', padding: '4px 3px', textAlign: 'center', fontSize: '8.5px' }}>
                  {item ? item.marksAndNos || '-' : ''}
                </td>
                <td style={{ borderRight: '1px solid #000', padding: '4px 3px', textAlign: 'center', fontSize: '8.5px', fontFamily: 'monospace' }}>
                  {item && item.noOfPkgs ? item.noOfPkgs : ''}
                </td>
                <td style={{ borderRight: '1px solid #000', padding: '4px 3px', textAlign: 'center', fontSize: '8.5px' }}>
                  {item ? item.typeOfPackaging || '-' : ''}
                </td>
                <td style={{ borderRight: '1px solid #000', padding: '4px 5px', fontSize: '9px' }}>
                  {item ? (
                    <div>
                      <div style={{ fontWeight: 700, whiteSpace: 'pre-line' }}>{item.description}</div>
                      {item.specifications && (
                        <div style={{ fontSize: '8px', color: '#334155' }}>{item.specifications}</div>
                      )}
                      {item.details && (
                        <div style={{ fontSize: '8px', color: '#475569' }}>{item.details}</div>
                      )}
                    </div>
                  ) : null}
                </td>
                <td style={{ borderRight: '1px solid #000', padding: '4px 3px', textAlign: 'center', fontSize: '8.5px', fontFamily: 'monospace' }}>
                  {item ? item.hsCode || '' : ''}
                </td>
                <td style={{ borderRight: '1px solid #000', padding: '4px 3px', textAlign: 'right', fontSize: '9px', fontFamily: 'monospace', fontWeight: 700 }}>
                  {item ? item.qty : ''}
                </td>
                <td style={{ borderRight: '1px solid #000', padding: '4px 3px', textAlign: 'center', fontSize: '8.5px' }}>
                  {item ? item.unit || 'pcs' : ''}
                </td>
                <td style={{ borderRight: '1px solid #000', padding: '4px 3px', textAlign: 'right', fontSize: '8.5px', fontFamily: 'monospace' }}>
                  {item && item.weight ? item.weight : ''}
                </td>
                <td style={{ borderRight: '1px solid #000', padding: '4px 4px', textAlign: 'right', fontSize: '9px', fontFamily: 'monospace' }}>
                  {item ? fmtUsd(item.unitPrice) : ''}
                </td>
                <td style={{ padding: '4px 4px', textAlign: 'right', fontSize: '9px', fontFamily: 'monospace', fontWeight: 700 }}>
                  {item ? fmtUsd(lineTotal) : ''}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {/* Totals Bar */}
      <table
        style={{
          width: '100%',
          borderCollapse: 'collapse',
          borderLeft: '1.5px solid #000',
          borderRight: '1.5px solid #000',
          borderBottom: '1.5px solid #000',
        }}
      >
        <tbody>
          <tr>
            <td style={{ width: '14%', borderRight: '1px solid #000', padding: '4px 5px', fontSize: '8px', color: '#475569' }}>
              {notes ? `Notes: ${notes}` : ''}
            </td>
            <td style={{ width: '12%', borderRight: '1px solid #000', padding: '4px 5px', textAlign: 'center' }}>
              <div style={{ fontWeight: 800, fontSize: '8px' }}>TOTAL PKGS</div>
              <div style={{ fontWeight: 700, fontSize: '10px', fontFamily: 'monospace', marginTop: '2px' }}>
                {totalPkgs > 0 ? totalPkgs : '-'}
              </div>
            </td>
            <td style={{ width: '44%', borderRight: '1px solid #000', padding: '4px 6px' }} />
            <td style={{ width: '10%', borderRight: '1px solid #000', padding: '4px 5px', textAlign: 'center' }}>
              <div style={{ fontWeight: 800, fontSize: '8px' }}>TOTAL WEIGHT</div>
              <div style={{ fontWeight: 700, fontSize: '10px', fontFamily: 'monospace', marginTop: '2px' }}>
                {totalWeight > 0 ? `${totalWeight} kg` : '-'}
              </div>
            </td>
            <td style={{ width: '8%', borderRight: '1px solid #000', padding: '4px 5px', textAlign: 'center' }}>
              <div style={{ fontWeight: 800, fontSize: '8px' }}>CURRENCY</div>
              <div style={{ fontWeight: 800, fontSize: '10.5px', fontFamily: 'monospace', marginTop: '2px' }}>
                {currency}
              </div>
            </td>
            <td style={{ width: '12%', padding: '4px 6px', textAlign: 'right', backgroundColor: '#f8fafc' }}>
              <div style={{ fontWeight: 800, fontSize: '8px' }}>TOTAL INVOICE VALUE</div>
              <div style={{ fontWeight: 900, fontSize: '11.5px', fontFamily: 'monospace', marginTop: '2px' }}>
                ${fmtUsd(computedTotal)}
              </div>
            </td>
          </tr>
        </tbody>
      </table>

      {/* Declaration & Checkboxes */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginTop: '10px', gap: '12px' }}>
        <div style={{ flex: 1 }}>
          <div style={{ fontWeight: 800, fontSize: '9px', marginBottom: '26px' }}>
            I DECLARE ALL THE INFORMATION CONTAINED IN THE INVOICE TO BE TRUE AND CORRECT.
          </div>

          <div style={{ borderTop: '1.2px solid #000', width: '75%', paddingTop: '3px', fontWeight: 800, fontSize: '8.5px' }}>
            SIGNATURE OF SHIPPER/EXPORTER
          </div>

          <div style={{ display: 'flex', gap: '16px', marginTop: '26px' }}>
            <div style={{ borderTop: '1.2px solid #000', flex: 1, paddingTop: '3px', fontWeight: 800, fontSize: '8.5px' }}>
              NAME (PLEASE PRINT)
            </div>
            <div style={{ borderTop: '1.2px solid #000', flex: 1, paddingTop: '3px', fontWeight: 800, fontSize: '8.5px' }}>
              TITLE (PLEASE PRINT)
            </div>
            <div style={{ borderTop: '1.2px solid #000', width: '110px', paddingTop: '3px', fontWeight: 800, fontSize: '8.5px' }}>
              DATE: {fmtDate(date)}
            </div>
          </div>
        </div>

        {/* Right Checkboxes: Payment Method & Price Basis */}
        <div
          style={{
            display: 'flex',
            border: '1.2px solid #000',
            fontSize: '8.5px',
          }}
        >
          <div style={{ borderRight: '1.2px solid #000', padding: '5px 8px', minWidth: '88px' }}>
            <div style={{ fontWeight: 800, marginBottom: '4px' }}>Payment Method</div>
            <div>[{isLC ? 'X' : ' '}] L/C</div>
            <div>[{isTT ? 'X' : ' '}] T/T</div>
            <div>[{isOthersPay ? 'X' : ' '}] Others</div>
            <div style={{ fontSize: '7px', marginTop: '4px', fontStyle: 'italic' }}>Check if applicable</div>
          </div>
          <div style={{ padding: '5px 8px', minWidth: '72px' }}>
            <div style={{ fontWeight: 800, marginBottom: '4px' }}>Check one</div>
            <div>[{isFOB ? 'X' : ' '}] F.O.B.</div>
            <div>[{isCNF ? 'X' : ' '}] C &amp; F</div>
            <div>[{isCIF ? 'X' : ' '}] C.I.F.</div>
          </div>
        </div>
      </div>
    </div>
  );
};
