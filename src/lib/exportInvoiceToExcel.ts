import ExcelJS from 'exceljs';
import { resolveFileUrl } from './utils';
import { toWords } from '@/components/finance/InvoicePreview';

export interface ExportInvoiceExcelInput {
  docNo: string;
  date?: string;
  dueDate?: string;
  deliveryDate?: string;
  placeOfSupply?: string;
  modeOfPayment?: string;
  additionalInfo?: string;
  quotationNo?: string;
  dispatchNo?: string;
  orderNo?: string;
  poNo?: string;
  attention?: string;
  shippingTerms?: string;
  priceBasis?: string;
  customer?: any;
  customerAddress?: string;
  customerPhone?: string;
  customerVat?: string;
  items: any[];
  subtotal: number;
  taxAmount: number;
  total: number;
  grossAmount?: number;
  discount?: number;
  discountType?: 'percent' | 'amount';
  discountAmount?: number;
  advanceDeducted?: number;
  notes?: string;
  specialNote?: string;
  company?: any;
  taxProfile?: any;
  taxBreakdown?: any;
  isTaxInclusive?: boolean;
  hideVatSeparately?: boolean;
  isProforma?: boolean;
  invoiceType?: string;
  currency?: string;
  bankDetails?: any;
}

const THIN_BLACK: Partial<ExcelJS.Border> = { style: 'thin', color: { argb: 'FF000000' } };
const MED_BLACK: Partial<ExcelJS.Border> = { style: 'medium', color: { argb: 'FF000000' } };

const ALL_THIN_BORDERS: Partial<ExcelJS.Borders> = {
  top: THIN_BLACK,
  bottom: THIN_BLACK,
  left: THIN_BLACK,
  right: THIN_BLACK,
};

const ALL_MED_BORDERS: Partial<ExcelJS.Borders> = {
  top: MED_BLACK,
  bottom: MED_BLACK,
  left: MED_BLACK,
  right: MED_BLACK,
};

function styleRange(
  ws: ExcelJS.Worksheet,
  r1: number,
  c1: number,
  r2: number,
  c2: number,
  apply: (cell: ExcelJS.Cell, r: number, c: number) => void
) {
  for (let r = r1; r <= r2; r++) {
    for (let c = c1; c <= c2; c++) {
      apply(ws.getCell(r, c), r, c);
    }
  }
}

function boxBorderRange(
  ws: ExcelJS.Worksheet,
  r1: number,
  c1: number,
  r2: number,
  c2: number,
  borderStyle: Partial<ExcelJS.Border> = THIN_BLACK
) {
  styleRange(ws, r1, c1, r2, c2, (cell, r, c) => {
    cell.border = {
      top: r === r1 ? borderStyle : cell.border?.top,
      bottom: r === r2 ? borderStyle : cell.border?.bottom,
      left: c === c1 ? borderStyle : cell.border?.left,
      right: c === c2 ? borderStyle : cell.border?.right,
    };
  });
}

function fmtLongDate(raw?: string): string {
  if (!raw) return '';
  const d = new Date(raw);
  if (isNaN(d.getTime())) return String(raw).slice(0, 10);
  const dd = String(d.getDate()).padStart(2, '0');
  const mmm = d.toLocaleString('en-US', { month: 'short' });
  const yyyy = d.getFullYear();
  return `${dd} ${mmm} ${yyyy}`;
}

async function fetchImageDataUri(url: string): Promise<{ base64: string; extension: 'png' | 'jpeg' } | null> {
  try {
    const resolved = url.startsWith('data:') ? url : resolveFileUrl(url);
    let dataUri = resolved;
    if (!resolved.startsWith('data:')) {
      const res = await fetch(resolved);
      if (!res.ok) return null;
      const blob = await res.blob();
      dataUri = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result as string);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
    }
    const ext: 'png' | 'jpeg' = /image\/png/i.test(dataUri) ? 'png' : 'jpeg';
    return { base64: dataUri, extension: ext };
  } catch {
    return null;
  }
}

function downloadBuffer(buffer: ArrayBuffer, fileName: string) {
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function exportInvoiceToExcel(input: ExportInvoiceExcelInput): Promise<void> {
  const {
    docNo,
    date,
    deliveryDate,
    placeOfSupply = 'Negombo',
    modeOfPayment = 'Credit',
    additionalInfo = '',
    quotationNo = '',
    dispatchNo = '',
    orderNo = '',
    poNo = '',
    attention = '',
    shippingTerms = '',
    priceBasis = 'FOB',
    customer = {},
    customerAddress = '',
    customerPhone = '',
    customerVat = '',
    items = [],
    subtotal = 0,
    taxAmount = 0,
    total = 0,
    grossAmount: propGrossAmount = 0,
    discount = 0,
    discountType = 'percent',
    discountAmount = 0,
    advanceDeducted = 0,
    notes = '',
    specialNote = '',
    company = {},
    taxProfile,
    taxBreakdown,
    isTaxInclusive = false,
    hideVatSeparately = false,
    isProforma: isProformaProp = false,
    invoiceType = '',
    currency: propCurrency = 'LKR',
    bankDetails,
  } = input;

  const isProforma = Boolean(
    isProformaProp ||
    invoiceType === 'proforma' ||
    (docNo && (docNo.startsWith('PI-') || docNo.startsWith('PRO-')))
  );
  const isCommercial = !isProforma && invoiceType === 'commercial_invoice';
  const invoiceCurrency = String(propCurrency || customer?.currency || (isCommercial ? 'USD' : 'LKR')).trim().toUpperCase();
  const currMap: Record<string, string> = { USD: '$', '$': '$', EUR: '€', GBP: '£', AUD: 'A$', SGD: 'S$', LKR: 'Rs.' };
  const currSymbol = currMap[invoiceCurrency] || invoiceCurrency;

  const workbook = new ExcelJS.Workbook();
  workbook.creator = company?.company_name || company?.name || 'Rex Industries (Pvt) Ltd';
  workbook.created = new Date();

  const sheetTitle = (docNo || 'Invoice').replace(/[\\/*?:[\]]/g, '_').slice(0, 31);
  const ws = workbook.addWorksheet(sheetTitle, {
    views: [{ showGridLines: false }],
    pageSetup: {
      paperSize: 9,
      orientation: 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: { left: 0.35, right: 0.35, top: 0.35, bottom: 0.35, header: 0.2, footer: 0.2 },
    },
  });

  const fontName = 'Arial';
  const colWidths = isCommercial
    ? [12, 16, 16, 36, 10, 15, 17] // A: Marks, B: Pkgs, C-D: Desc, E: Qty, F: Unit, G: Amount
    : [14, 30, 20, 11, 16, 18]; // A: Ref, B-C: Desc, D: Qty, E: Unit, F: Amount

  colWidths.forEach((w, idx) => {
    ws.getColumn(idx + 1).width = w;
  });

  const totalCols = colWidths.length;

  // Logo + Header Row (Rows 1-3)
  ws.getRow(1).height = 18;
  ws.getRow(2).height = 22;
  ws.getRow(3).height = 14;
  ws.getRow(4).height = 8;

  const logoUrl = company?.company_logo || company?.logo || company?.companyLogo || '/rex-logo.png';
  const logoImg = (await fetchImageDataUri(logoUrl)) || (await fetchImageDataUri('/rex-logo.png'));
  if (logoImg) {
    const imgId = workbook.addImage({ base64: logoImg.base64, extension: logoImg.extension });
    ws.addImage(imgId, {
      tl: { col: 0, row: 0 },
      ext: { width: 175, height: 48 },
    });
  }

  // Title determination matching InvoicePreview & CommercialInvoicePrintView
  const hasTax1 = Boolean(taxProfile && Number(taxProfile.tax1_rate) > 0 && !/vat/i.test(taxProfile.tax1_name || ''));
  const hasTax2 = Boolean(taxProfile && Number(taxProfile.tax2_rate) > 0);
  const isVatAbsorbed = Boolean(
    taxProfile?.id === 'tp_vat18_absorbed' ||
    taxProfile?.id === 'tp_opt1_absorbed' ||
    (hasTax2 && taxProfile?.tax2_show_separately === 0)
  );
  const isHideVat = Boolean(hideVatSeparately || taxBreakdown?.hideVatSeparately || isVatAbsorbed);
  const isVatHidden = Boolean(hasTax2 ? (taxProfile?.tax2_show_separately === 0 || isHideVat) : isHideVat);
  const isSsclSeparate = Boolean(hasTax1 && taxProfile?.tax1_show_separately === 1 && !isHideVat);
  const isVatSeparate = Boolean(!isHideVat && (hasTax2 ? taxProfile?.tax2_show_separately === 1 : taxAmount > 0));
  const isTaxShownSeparately = Boolean(
    (isVatSeparate && (Number(taxBreakdown?.tax2Amount) > 0 || taxAmount > 0)) ||
    (isSsclSeparate && Number(taxBreakdown?.tax1Amount) > 0)
  );

  const invoiceTitle = isCommercial
    ? 'COMMERCIAL INVOICE'
    : isProforma
    ? 'PROFORMA INVOICE'
    : invoiceType === 'invoice'
    ? 'INVOICE'
    : (invoiceType === 'tax_invoice' && (isTaxShownSeparately || invoiceCurrency !== 'LKR')) || isTaxShownSeparately
    ? 'TAX INVOICE'
    : 'INVOICE';

  const docLabel = isCommercial
    ? 'Invoice No. :'
    : isProforma
    ? 'Proforma Invoice No. :'
    : invoiceType === 'invoice'
    ? 'Invoice No. :'
    : invoiceTitle === 'TAX INVOICE'
    ? 'Tax Invoice No. :'
    : 'Invoice No. :';

  // Boxed title on top right
  const titleStartCol = totalCols - 2;
  ws.mergeCells(1, titleStartCol, 2, totalCols);
  const titleCell = ws.getCell(1, titleStartCol);
  titleCell.value = invoiceTitle;
  titleCell.font = { name: fontName, size: 13, bold: true, color: { argb: 'FF000000' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'center' };
  boxBorderRange(ws, 1, titleStartCol, 2, totalCols, MED_BLACK);

  let r = 5;

  const supplierName = company?.company_name || company?.companyName || company?.name || 'Rex Industries (Pvt) Ltd';
  const supplierAddr = company?.company_address || company?.companyAddress || company?.address || 'No. 451/2, Chilaw Road, Kattuwa, Negombo, 11500, Sri Lanka';
  const supplierTel = company?.company_phone || company?.companyPhone || company?.phone || '+94 31 2233117 / 2233315';
  const supplierTin = company?.company_tin || company?.tin || company?.company_vat || company?.vat || '114106470-7000';

  const rawCompany = customer?.company || customer?.name || '-';
  const purchaserName =
    customer?.company && customer?.name && rawCompany.toLowerCase().includes(`(${customer.name.toLowerCase()})`)
      ? rawCompany.replace(new RegExp(`\\s*\\(${customer.name}\\)`, 'i'), '').trim()
      : rawCompany;
  const purchaserAddr = customer?.address || customerAddress || customer?.deliveryAddress || customer?.billingAddress || '-';
  const purchaserTel = customer?.phone || customerPhone || customer?.mobile || '-';
  const purchaserTin = customerVat || customer?.vat || customer?.tin || '-';

  if (isCommercial) {
    // ── COMMERCIAL INVOICE TOP GRID ──
    ws.mergeCells(r, 1, r, 3);
    ws.getCell(r, 1).value = `Date of Invoice: ${fmtLongDate(date)}`;
    ws.getCell(r, 1).font = { name: fontName, size: 10, bold: true };
    ws.mergeCells(r, 4, r, totalCols);
    ws.getCell(r, 4).value = `${docLabel} ${docNo}`;
    ws.getCell(r, 4).font = { name: fontName, size: 10, bold: true };
    ws.getRow(r).height = 20;
    boxBorderRange(ws, r, 1, r, 3, THIN_BLACK);
    boxBorderRange(ws, r, 4, r, totalCols, THIN_BLACK);
    r++;

    ws.mergeCells(r, 1, r, 3);
    ws.getCell(r, 1).value = `Shipper / Exporter:\n${supplierName}\n${supplierAddr}\nTel: ${supplierTel} | TIN: ${supplierTin}`;
    ws.getCell(r, 1).font = { name: fontName, size: 9.5 };
    ws.getCell(r, 1).alignment = { vertical: 'top', wrapText: true };

    ws.mergeCells(r, 4, r, totalCols);
    ws.getCell(r, 4).value = `Consignee / Importer:\n${purchaserName}\n${purchaserAddr}\nTel: ${purchaserTel}${purchaserTin !== '-' ? ` | VAT/TIN: ${purchaserTin}` : ''}`;
    ws.getCell(r, 4).font = { name: fontName, size: 9.5 };
    ws.getCell(r, 4).alignment = { vertical: 'top', wrapText: true };
    ws.getRow(r).height = 76;
    boxBorderRange(ws, r, 1, r, 3, THIN_BLACK);
    boxBorderRange(ws, r, 4, r, totalCols, THIN_BLACK);
    r++;

    ws.mergeCells(r, 1, r, 2);
    ws.getCell(r, 1).value = `Order No: ${orderNo || '-'}`;
    ws.getCell(r, 1).font = { name: fontName, size: 9.5, bold: true };
    ws.mergeCells(r, 3, r, 4);
    ws.getCell(r, 3).value = `PO No: ${poNo || '-'}`;
    ws.getCell(r, 3).font = { name: fontName, size: 9.5, bold: true };
    ws.mergeCells(r, 5, r, totalCols);
    ws.getCell(r, 5).value = `Terms: ${shippingTerms || priceBasis || 'FOB'} | Payment: ${modeOfPayment}`;
    ws.getCell(r, 5).font = { name: fontName, size: 9.5, bold: true };
    ws.getRow(r).height = 20;
    boxBorderRange(ws, r, 1, r, 2, THIN_BLACK);
    boxBorderRange(ws, r, 3, r, 4, THIN_BLACK);
    boxBorderRange(ws, r, 5, r, totalCols, THIN_BLACK);
    r++;
  } else {
    // ── STANDARD / TAX / PROFORMA INVOICE TOP GRID ──
    ws.mergeCells(r, 1, r, 3);
    ws.getCell(r, 1).value = `Date of Invoice: ${fmtLongDate(date)}`;
    ws.getCell(r, 1).font = { name: fontName, size: 10, bold: true };
    ws.getCell(r, 1).alignment = { vertical: 'middle' };

    ws.mergeCells(r, 4, r, totalCols);
    ws.getCell(r, 4).value = `${docLabel} ${docNo}`;
    ws.getCell(r, 4).font = { name: fontName, size: 10, bold: true };
    ws.getCell(r, 4).alignment = { vertical: 'middle' };
    ws.getRow(r).height = 20;
    boxBorderRange(ws, r, 1, r, 3, THIN_BLACK);
    boxBorderRange(ws, r, 4, r, totalCols, THIN_BLACK);
    r++;

    // Supplier vs Purchaser Box
    ws.mergeCells(r, 1, r, 3);
    ws.getCell(r, 1).value =
      `Supplier's TIN : ${supplierTin}\n` +
      `Supplier's Name : ${supplierName}\n` +
      `Address : ${supplierAddr}\n` +
      `Telephone No.:* ${supplierTel}`;
    ws.getCell(r, 1).font = { name: fontName, size: 9.5 };
    ws.getCell(r, 1).alignment = { vertical: 'top', wrapText: true };

    ws.mergeCells(r, 4, r, totalCols);
    ws.getCell(r, 4).value =
      `Purchaser's TIN : ${purchaserTin}\n` +
      `Purchaser's Name : ${purchaserName}\n` +
      `Address : ${purchaserAddr}\n` +
      `Telephone No.:* ${purchaserTel}`;
    ws.getCell(r, 4).font = { name: fontName, size: 9.5 };
    ws.getCell(r, 4).alignment = { vertical: 'top', wrapText: true };
    ws.getRow(r).height = 78;
    boxBorderRange(ws, r, 1, r, 3, THIN_BLACK);
    boxBorderRange(ws, r, 4, r, totalCols, THIN_BLACK);
    r++;

    // Supply Row
    ws.mergeCells(r, 1, r, 2);
    ws.getCell(r, 1).value = `Date of Supply : ${fmtLongDate(deliveryDate || date)}`;
    ws.getCell(r, 1).font = { name: fontName, size: 9.5, bold: true };
    ws.mergeCells(r, 3, r, 4);
    ws.getCell(r, 3).value = `Place of Supply :* ${placeOfSupply || 'Negombo'}`;
    ws.getCell(r, 3).font = { name: fontName, size: 9.5, bold: true };
    ws.mergeCells(r, 5, r, totalCols);
    ws.getCell(r, 5).value = `Dispatch No. :* ${dispatchNo || 'Direct Delivery'}`;
    ws.getCell(r, 5).font = { name: fontName, size: 9.5, bold: true };
    ws.getRow(r).height = 20;
    boxBorderRange(ws, r, 1, r, 2, THIN_BLACK);
    boxBorderRange(ws, r, 3, r, 4, THIN_BLACK);
    boxBorderRange(ws, r, 5, r, totalCols, THIN_BLACK);
    r++;

    // Additional Info Row
    const infoParts = [
      attention ? `Attn: ${attention}` : '',
      orderNo ? `Sales Order: ${orderNo}` : '',
      quotationNo ? `Quotation: ${quotationNo}` : '',
      poNo ? `PO No: ${poNo}` : '',
      shippingTerms ? `Shipping Terms: ${shippingTerms}` : '',
      additionalInfo ? additionalInfo : '',
    ].filter(Boolean);
    ws.mergeCells(r, 1, r, totalCols);
    ws.getCell(r, 1).value = `Additional Information if any:* ${infoParts.length > 0 ? infoParts.join('  |  ') : '-'}`;
    ws.getCell(r, 1).font = { name: fontName, size: 9 };
    ws.getCell(r, 1).alignment = { vertical: 'middle', wrapText: true };
    ws.getRow(r).height = 22;
    boxBorderRange(ws, r, 1, r, totalCols, THIN_BLACK);
    r++;
  }

  // ── ITEMS TABLE HEADER ──
  if (isCommercial) {
    ws.getCell(r, 1).value = 'Marks & Nos.';
    ws.getCell(r, 2).value = 'No. & Kind of Pkgs';
    ws.mergeCells(r, 3, r, 4);
    ws.getCell(r, 3).value = 'Description of Goods';
    ws.getCell(r, 5).value = 'Qty';
    ws.getCell(r, 6).value = `Unit Price (${invoiceCurrency})`;
    ws.getCell(r, 7).value = `Amount (${invoiceCurrency})`;
  } else {
    ws.getCell(r, 1).value = 'Reference*';
    ws.mergeCells(r, 2, r, 3);
    ws.getCell(r, 2).value = 'Description';
    ws.getCell(r, 4).value = 'Quantity';
    ws.getCell(r, 5).value = 'Unit Price';
    ws.getCell(r, 6).value = isProforma || isHideVat
      ? `Amount (${currSymbol})`
      : `Amount Excl. VAT (${currSymbol})`;
  }

  ws.getRow(r).height = 24;
  for (let c = 1; c <= totalCols; c++) {
    const cell = ws.getCell(r, c);
    cell.font = { name: fontName, size: 10, bold: true, color: { argb: 'FF000000' } };
    cell.alignment = {
      vertical: 'middle',
      horizontal: c >= totalCols - 2 ? 'right' : (c === 1 ? 'center' : 'left'),
      wrapText: true,
    };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
    cell.border = ALL_THIN_BORDERS;
  }
  r++;

  // Compute unit price multiplier/divisor matching InvoicePreview
  const t1Rate = Number(taxProfile?.tax1_rate || taxBreakdown?.tax1Rate || 2.5);
  const t2Rate = Number(taxProfile?.tax2_rate || taxBreakdown?.tax2Rate || 18);
  let itemMultiplier = 1;
  let unitPriceDivisor = 1;

  if (!isCommercial) {
    if (isTaxInclusive) {
      if (isSsclSeparate && hasTax2 && isVatSeparate) {
        unitPriceDivisor = taxProfile?.tax2_compound ? ((1 + t1Rate / 100) * (1 + t2Rate / 100)) : (1 + (t1Rate + t2Rate) / 100);
      } else if (!isVatHidden && (isVatSeparate || taxAmount > 0)) {
        unitPriceDivisor = 1 + t2Rate / 100;
      }
    } else if (isVatHidden && (hasTax1 || hasTax2)) {
      itemMultiplier = hasTax1
        ? (taxProfile?.tax2_compound ? ((1 + t1Rate / 100) * (1 + t2Rate / 100)) : (1 + (t1Rate + t2Rate) / 100))
        : (1 + t2Rate / 100);
    } else if (isSsclHiddenCheck(hasTax1, taxProfile, isHideVat) && !isVatHidden) {
      const isOpt4 = taxProfile?.id === 'tp_opt4_sscl_included_vat_sep' || taxProfile?.name?.toLowerCase().includes('sscl included');
      itemMultiplier = isOpt4 ? 1 : (1 + t1Rate / 100);
    }
  }

  // ── ITEM ROWS ──
  const normalizedItems = items.length > 0 ? items : [{ description: '', qty: 0, unitPrice: 0 }];
  normalizedItems.forEach((it, idx) => {
    const qty = Number(it.qty || 0);
    const rawUnit = Number(it.unitPrice ?? it.price ?? 0);
    const displayUnit = isCommercial ? rawUnit : (isTaxInclusive ? rawUnit / unitPriceDivisor : rawUnit * itemMultiplier);
    const displayAmt = qty * displayUnit;

    const descLines: string[] = [];
    if (it.description || it.desc) descLines.push(String(it.description || it.desc));
    if (it.details) descLines.push(String(it.details));
    if (it.specifications) descLines.push(String(it.specifications));
    if (it.hsCode) descLines.push(`HS Code: ${it.hsCode}`);
    if (it.countryOfOrigin) descLines.push(`Origin: ${it.countryOfOrigin}`);
    const descText = descLines.join('\n');

    if (isCommercial) {
      ws.getCell(r, 1).value = it.marksAndNos || `${idx + 1}`;
      ws.getCell(r, 2).value = it.noOfPkgs ? `${it.noOfPkgs} ${it.typeOfPackaging || ''}`.trim() : '-';
      ws.mergeCells(r, 3, r, 4);
      ws.getCell(r, 3).value = descText;
      ws.getCell(r, 5).value = qty;
      ws.getCell(r, 6).value = displayUnit;
      ws.getCell(r, 7).value = displayAmt;
    } else {
      ws.getCell(r, 1).value = it.reference || `${idx + 1}`;
      ws.mergeCells(r, 2, r, 3);
      ws.getCell(r, 2).value = descText;
      ws.getCell(r, 4).value = qty;
      ws.getCell(r, 5).value = displayUnit;
      ws.getCell(r, 6).value = displayAmt;
    }

    const lineCount = Math.max(1, descText.split('\n').length + Math.floor(descText.length / 55));
    ws.getRow(r).height = Math.max(22, lineCount * 14);

    for (let c = 1; c <= totalCols; c++) {
      const cell = ws.getCell(r, c);
      cell.font = { name: fontName, size: 9.5, color: { argb: 'FF000000' } };
      cell.border = ALL_THIN_BORDERS;
      if (c >= totalCols - 1) {
        cell.numFmt = '#,##0.00';
        cell.alignment = { vertical: 'top', horizontal: 'right' };
      } else if (c === totalCols - 2) {
        cell.alignment = { vertical: 'top', horizontal: 'center' };
      } else if (c === 1) {
        cell.alignment = { vertical: 'top', horizontal: 'center', wrapText: true };
      } else {
        cell.alignment = { vertical: 'top', horizontal: 'left', wrapText: true };
      }
    }
    r++;
  });

  // ── TOTALS SECTION ──
  const labelEndCol = totalCols - 1;
  const valCol = totalCols;
  const addTotalRow = (label: string, val: number, bold = true, colorHex = 'FF000000') => {
    ws.mergeCells(r, 1, r, labelEndCol);
    const lCell = ws.getCell(r, 1);
    lCell.value = label;
    lCell.font = { name: fontName, size: 10, bold, color: { argb: colorHex } };
    lCell.alignment = { vertical: 'middle', horizontal: 'left' };

    const vCell = ws.getCell(r, valCol);
    vCell.value = Number(val || 0);
    vCell.numFmt = '#,##0.00';
    vCell.font = { name: fontName, size: 10, bold, color: { argb: colorHex } };
    vCell.alignment = { vertical: 'middle', horizontal: 'right' };

    ws.getRow(r).height = 20;
    boxBorderRange(ws, r, 1, r, labelEndCol, THIN_BLACK);
    vCell.border = ALL_THIN_BORDERS;
    r++;
  };

  const itemsRawSum = items.reduce((s, it) => s + Number(it.qty || 0) * Number(it.unitPrice ?? it.price ?? 0), 0);
  const effectiveGross = Number(propGrossAmount) > 0 ? Number(propGrossAmount) : itemsRawSum;
  const effectiveDiscount = Number(discountAmount || 0) > 0
    ? Number(discountAmount)
    : (discountType === 'amount' ? Number(discount || 0) : (Number(discount || 0) > 0 ? Number(((effectiveGross * Number(discount)) / 100).toFixed(2)) : 0));

  if (isCommercial) {
    if (effectiveDiscount > 0) {
      addTotalRow(`Sub Total (${invoiceCurrency})`, itemsRawSum, false);
      addTotalRow(`Discount (${invoiceCurrency})`, -effectiveDiscount, false, 'FFB91C1C');
    }
    addTotalRow(`Total (${invoiceCurrency})`, total, true);
  } else {
    if (effectiveDiscount > 0) {
      addTotalRow('Total Gross Value:', effectiveGross * itemMultiplier, false);
      addTotalRow(
        discountType === 'percent' && Number(discount) > 0 ? `Discount (${discount}%):` : 'Discount:',
        -(effectiveDiscount * itemMultiplier),
        false,
        'FFB91C1C'
      );
    }

    if (!isVatHidden) {
      addTotalRow(
        effectiveDiscount > 0 ? 'Total Net Value of Supply:' : 'Total Value of Supply:',
        isTaxInclusive ? subtotal : subtotal * itemMultiplier,
        true
      );
    }

    if (isSsclSeparate && Number(taxBreakdown?.tax1Amount) > 0) {
      addTotalRow(`${taxProfile?.tax1_name || 'SSCL'} Amount (${t1Rate}%):`, Number(taxBreakdown.tax1Amount), true);
    }
    if (isVatSeparate && (Number(taxBreakdown?.tax2Amount) > 0 || taxAmount > 0)) {
      addTotalRow(`VAT Amount (${t2Rate}%):`, Number(taxBreakdown?.tax2Amount || taxAmount), true);
    }

    addTotalRow(
      isVatHidden ? 'Total Amount:' : 'Total Amount/consideration including VAT:',
      total,
      true
    );

    if (advanceDeducted > 0) {
      addTotalRow('Less: Advance Payment Credited:', -advanceDeducted, true, 'FF047857');
      addTotalRow('Net Balance Payable / Due:', Math.max(0, total - advanceDeducted), true);
    }
  }

  // ── AMOUNT IN WORDS ──
  ws.mergeCells(r, 1, r, totalCols);
  ws.getCell(r, 1).value = `Total Amount in words:* ${toWords(total, invoiceCurrency)}`;
  ws.getCell(r, 1).font = { name: fontName, size: 9.5, bold: true };
  ws.getCell(r, 1).alignment = { vertical: 'middle', wrapText: true };
  ws.getRow(r).height = 24;
  boxBorderRange(ws, r, 1, r, totalCols, THIN_BLACK);
  r++;

  // ── MODE OF PAYMENT & NOTES ──
  ws.mergeCells(r, 1, r, totalCols);
  ws.getCell(r, 1).value = `Mode of Payment:* ${modeOfPayment || 'Credit'}`;
  ws.getCell(r, 1).font = { name: fontName, size: 9.5 };
  ws.getRow(r).height = 20;
  boxBorderRange(ws, r, 1, r, totalCols, THIN_BLACK);
  r++;

  if (notes && String(notes).trim() && !String(notes).trim().startsWith('{')) {
    ws.mergeCells(r, 1, r, totalCols);
    ws.getCell(r, 1).value = `Notes / Remarks: ${String(notes).trim()}`;
    ws.getCell(r, 1).font = { name: fontName, size: 9 };
    ws.getCell(r, 1).alignment = { vertical: 'top', wrapText: true };
    ws.getRow(r).height = 28;
    boxBorderRange(ws, r, 1, r, totalCols, THIN_BLACK);
    r++;
  }

  if (specialNote && isCommercial) {
    ws.mergeCells(r, 1, r, totalCols);
    ws.getCell(r, 1).value = `Special Remarks: ${specialNote}`;
    ws.getCell(r, 1).font = { name: fontName, size: 9 };
    ws.getCell(r, 1).alignment = { vertical: 'top', wrapText: true };
    ws.getRow(r).height = 28;
    boxBorderRange(ws, r, 1, r, totalCols, THIN_BLACK);
    r++;
  }

  // ── BANK DETAILS ──
  if (isCommercial) {
    ws.mergeCells(r, 1, r, totalCols);
    ws.getCell(r, 1).value =
      'Beneficiary Name - Rex Industries (Pvt) Ltd\n' +
      'Beneficiary Bank - Commercial Bank of Ceylon PLC\n' +
      'Beneficiary Address - No.451/2 , Chilaw Road , Kattuwa , Negombo Sri Lanka\n' +
      'Bank Address - No.24,26,Fernando Avenue , Negombo , Sri Lanka\n' +
      'SWIFT Code - CCEYLKLX  |  Account No - 1130095432';
    ws.getCell(r, 1).font = { name: fontName, size: 9 };
    ws.getCell(r, 1).alignment = { vertical: 'top', wrapText: true };
    ws.getRow(r).height = 68;
    boxBorderRange(ws, r, 1, r, totalCols, THIN_BLACK);
    r++;
  } else if (bankDetails && bankDetails !== 'none' && typeof bankDetails === 'object') {
    const bLines = [
      `Remittance Bank Details:`,
      `Bank: ${bankDetails.bankName || '-'} ${bankDetails.branch ? `(${bankDetails.branch})` : ''}`,
      `Account Name: ${bankDetails.accountName || supplierName}`,
      `Account No: ${bankDetails.accountNumber || '-'} ${bankDetails.swiftCode ? `| SWIFT: ${bankDetails.swiftCode}` : ''}`,
    ].join('\n');
    ws.mergeCells(r, 1, r, totalCols);
    ws.getCell(r, 1).value = bLines;
    ws.getCell(r, 1).font = { name: fontName, size: 9 };
    ws.getCell(r, 1).alignment = { vertical: 'top', wrapText: true };
    ws.getRow(r).height = 54;
    boxBorderRange(ws, r, 1, r, totalCols, THIN_BLACK);
    r++;
  }

  // Signature block
  r += 2;
  ws.mergeCells(r, totalCols - 1, r, totalCols);
  const sigCell = ws.getCell(r, totalCols - 1);
  sigCell.value = 'Authorized Signatory';
  sigCell.font = { name: fontName, size: 9.5, bold: true };
  sigCell.alignment = { horizontal: 'center' };
  sigCell.border = { top: THIN_BLACK };

  const buf = await workbook.xlsx.writeBuffer();
  downloadBuffer(buf as ArrayBuffer, `Invoice_${docNo || 'Export'}.xlsx`);
}

function isSsclHiddenCheck(hasTax1: boolean, taxProfile: any, isHideVat: boolean) {
  return Boolean(hasTax1 && (taxProfile?.tax1_show_separately === 0 || isHideVat));
}
