import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  FileText, Download, PieChart, Landmark, DollarSign, Wallet,
  Calendar, Search, Filter, ArrowDownLeft, ArrowUpRight, Clock,
  Printer, FileSpreadsheet, CheckCircle, AlertTriangle, ChevronRight,
  TrendingUp, TrendingDown, Building2, User, Hash, Layers, BookOpen,
  ArrowRight, Receipt, Paperclip
} from 'lucide-react';
import { AttachmentPreviewModal } from '@/components/finance/AttachmentPreviewModal';
import { GlassCard } from '@/components/ui/GlassCard';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { formatCurrency, getLiveExchangeRate } from '@/lib/utils';
import { useSettings } from '@/contexts/SettingsContext';
import { fetchAdvancedReport, fetchCustomers, fetchAccountLedgerReport, fetchSuppliers } from '@/lib/api';
import { AccountAutocomplete } from '@/components/ui/AccountAutocomplete';
import { CustomerAutocomplete } from '@/components/ui/CustomerAutocomplete';
import { SupplierAutocomplete } from '@/components/ui/SupplierAutocomplete';
import * as XLSX from 'xlsx';
// @ts-ignore
import html2pdf from 'html2pdf.js';

type MainTab = 'invoices' | 'unpaid' | 'vendor_bills' | 'po_payments' | 'purchasing_payments' | 'supplier_summary' | 'grn_reconciliation' | 'cashbook' | 'tax' | 'account_ledger' | 'pnl' | 'bs' | 'tb' | 'exp';

export const FinancialReports: React.FC = () => {
  const { settings } = useSettings();
  const [activeTab, setActiveTab] = useState<MainTab>('invoices');

  // Date filters
  const todayStr = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const [startDate, setStartDate] = useState<string>('2026-11-01'); // Defaults to since Nov 1 as requested!
  const [endDate, setEndDate] = useState<string>(todayStr);

  // Other filters
  const [customerId, setCustomerId] = useState<string>('all');
  const [supplierId, setSupplierId] = useState<string>('all');
  const [billCategory, setBillCategory] = useState<string>('all');
  const [billSource, setBillSource] = useState<string>('all');
  const [agingBucket, setAgingBucket] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [cashbookView, setCashbookView] = useState<'by_account' | 'detailed'>('by_account');
  const [search, setSearch] = useState<string>('');

  // Account Ledger filters and data
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const [accountLedgerData, setAccountLedgerData] = useState<any>(null);

  // Data states
  const [reportData, setReportData] = useState<any>(null);
  const [previewAttachment, setPreviewAttachment] = useState<{ url: string; title: string } | null>(null);
  const [expandedArCustomers, setExpandedArCustomers] = useState<Record<string, boolean>>({});
  const [expandedApSuppliers, setExpandedApSuppliers] = useState<Record<string, boolean>>({});
  const [arViewMode, setArViewMode] = useState<'customer' | 'invoice'>('invoice');
  const [apViewMode, setApViewMode] = useState<'supplier' | 'bill'>('bill');
  const [billVatFilter, setBillVatFilter] = useState<'all' | 'with_vat' | 'without_vat'>('all');
  const [outstandingModalCustomer, setOutstandingModalCustomer] = useState<{
    customerName: string;
    invoices: any[];
    current: number;
    days1_30: number;
    days31_60: number;
    days61_90: number;
    days90plus: number;
    totalGross: number;
    totalPaid: number;
    totalBalanceDue: number;
  } | null>(null);
  const [financialStatementData, setFinancialStatementData] = useState<any>(null);
  const [customers, setCustomers] = useState<any[]>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  // Load customer and supplier lists for dropdowns
  useEffect(() => {
    fetchCustomers().then(res => {
      setCustomers(Array.isArray(res) ? res : []);
    }).catch(console.error);
    fetchSuppliers().then(res => {
      setSuppliers(Array.isArray(res) ? res : []);
    }).catch(console.error);
  }, []);

  // Quick Date Range Preset Buttons
  const applyDatePreset = (preset: 'since_nov1' | 'since_oct1' | 'this_month' | 'last_month' | 'today' | 'all_time') => {
    const today = new Date();
    const currentYear = today.getFullYear();
    const currentMonth = today.getMonth(); // 0-indexed

    if (preset === 'since_nov1') {
      setStartDate(`${currentYear}-11-01`);
      setEndDate(todayStr);
    } else if (preset === 'since_oct1') {
      setStartDate(`${currentYear}-10-01`);
      setEndDate(todayStr);
    } else if (preset === 'this_month') {
      const firstDay = new Date(currentYear, currentMonth, 1).toISOString().slice(0, 10);
      setStartDate(firstDay);
      setEndDate(todayStr);
    } else if (preset === 'last_month') {
      const firstDayLastMonth = new Date(currentYear, currentMonth - 1, 1).toISOString().slice(0, 10);
      const lastDayLastMonth = new Date(currentYear, currentMonth, 0).toISOString().slice(0, 10);
      setStartDate(firstDayLastMonth);
      setEndDate(lastDayLastMonth);
    } else if (preset === 'today') {
      setStartDate(todayStr);
      setEndDate(todayStr);
    } else if (preset === 'all_time') {
      setStartDate('');
      setEndDate('');
    }
  };

  // Fetch report data whenever activeTab or filters change
  useEffect(() => {
    setLoading(true);

    if (['invoices', 'unpaid', 'vendor_bills', 'po_payments', 'purchasing_payments', 'supplier_summary', 'grn_reconciliation', 'cashbook', 'tax'].includes(activeTab)) {
      const backendReportType = activeTab === 'unpaid' ? 'unpaid_invoices' : (activeTab === 'tax' ? 'invoices' : activeTab);
      fetchAdvancedReport({
        reportType: backendReportType as any,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        customerId: customerId !== 'all' ? customerId : undefined,
        supplierId: supplierId !== 'all' ? supplierId : undefined,
        billCategory: billCategory !== 'all' ? billCategory : undefined,
        billSource: billSource !== 'all' ? billSource : undefined,
        agingBucket: agingBucket !== 'all' ? agingBucket : undefined,
        status: statusFilter !== 'all' ? statusFilter : undefined
      })
        .then(res => {
          setReportData(res);
          setLoading(false);
        })
        .catch(err => {
          console.error(err);
          setLoading(false);
        });
    } else if (activeTab === 'account_ledger') {
      fetchAccountLedgerReport({
        accountId: selectedAccountId || undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined
      })
        .then(res => {
          setAccountLedgerData(res);
          setLoading(false);
        })
        .catch(err => {
          console.error(err);
          setLoading(false);
        });
    } else {
      // Traditional Financial Statements (pnl, bs, tb, exp)
      const endpoints: Record<string, string> = { pnl: 'pnl', bs: 'balance-sheet', tb: 'trial-balance', exp: 'expenses' };
      const q = new URLSearchParams();
      if (startDate) q.set('startDate', startDate);
      if (endDate) q.set('endDate', endDate);
      const qStr = q.toString() ? `?${q.toString()}` : '';
      fetch(`${import.meta.env.VITE_API_URL || '/api'}/finance/reports/${endpoints[activeTab]}${qStr}`)
        .then(res => res.json())
        .then(res => {
          setFinancialStatementData(res);
          setLoading(false);
        })
        .catch(err => {
          console.error(err);
          setLoading(false);
        });
    }
  }, [activeTab, startDate, endDate, customerId, supplierId, billCategory, billSource, agingBucket, statusFilter, selectedAccountId]);

  // Filtered rows by search term with client-side fallback breakdown assurance
  const filteredRows = useMemo(() => {
    if (!reportData?.rows) return [];
    
    // Normalize rows:
    if (['po_payments', 'purchasing_payments', 'supplier_summary', 'grn_reconciliation'].includes(activeTab)) {
      if (!search.trim()) return reportData.rows;
      const q = search.toLowerCase();
      return reportData.rows.filter((r: any) =>
        (r.poNo && String(r.poNo).toLowerCase().includes(q)) ||
        (r.grnNo && String(r.grnNo).toLowerCase().includes(q)) ||
        (r.voucherNo && String(r.voucherNo).toLowerCase().includes(q)) ||
        (r.supplierName && String(r.supplierName).toLowerCase().includes(q)) ||
        (r.billNos && String(r.billNos).toLowerCase().includes(q)) ||
        (r.relatedBillNo && String(r.relatedBillNo).toLowerCase().includes(q)) ||
        (r.relatedPoId && String(r.relatedPoId).toLowerCase().includes(q)) ||
        (r.chequeNo && String(r.chequeNo).toLowerCase().includes(q)) ||
        (r.description && String(r.description).toLowerCase().includes(q)) ||
        (r.id && String(r.id).toLowerCase().includes(q))
      );
    }

    // 1. Exclude any proforma invoices from commercial tax invoices
    let rowsToProcess = reportData.rows.filter((r: any) => {
      if (['invoices', 'unpaid', 'tax'].includes(activeTab)) {
        const invNo = String(r.invoiceNo || r.id || '').toUpperCase();
        if (invNo.startsWith('PI-') || r.isProforma || r.invoiceType === 'proforma') return false;
      }
      return true;
    });

    // 2. Sort cleanly: Aging tabs sort by overdue days DESC then date/docNo; other invoice tabs sort by Invoice Number DESC
    if (activeTab === 'unpaid') {
      rowsToProcess = [...rowsToProcess].sort((a: any, b: any) => {
        const odDiff = (Number(b.daysOverdue) || 0) - (Number(a.daysOverdue) || 0);
        if (odDiff !== 0) return odDiff;
        const dA = String(a.dueDate || a.date || '');
        const dB = String(b.dueDate || b.date || '');
        if (dA !== dB) return dA.localeCompare(dB);
        return String(b.invoiceNo || b.id || '').localeCompare(String(a.invoiceNo || a.id || ''), undefined, { numeric: true, sensitivity: 'base' });
      });
    } else if (activeTab === 'vendor_bills') {
      rowsToProcess = [...rowsToProcess].sort((a: any, b: any) => {
        const odDiff = (Number(b.overdueDays) || 0) - (Number(a.overdueDays) || 0);
        if (odDiff !== 0) return odDiff;
        const dA = String(a.dueDate || a.date || '');
        const dB = String(b.dueDate || b.date || '');
        return dA.localeCompare(dB);
      });
    } else if (['invoices', 'tax'].includes(activeTab)) {
      rowsToProcess = [...rowsToProcess].sort((a: any, b: any) => {
        const noA = String(a.invoiceNo || a.id || '');
        const noB = String(b.invoiceNo || b.id || '');
        return noB.localeCompare(noA, undefined, { numeric: true, sensitivity: 'base' });
      });
    }

    // 3. Ensure each taxable invoice has Net Cost, SSCL (2.5%), and VAT (18%) computed correctly
    // Sri Lanka Statutory Logic:
    // (Cost + SSCL 2.5%) * 18% = VAT
    // Therefore, where SSCL was not defined separately, the entered Subtotal already includes SSCL 2.5%:
    // Cost = Subtotal / 1.025
    // SSCL = Subtotal - Cost
    // VAT = Subtotal * 0.18 (or stored VAT)
    const normalized = activeTab === 'vendor_bills'
      ? rowsToProcess
      : rowsToProcess.map((r: any) => {
      let sub = Number(r.subtotal || 0);
      let gross = Number(r.total || r.totalAmount || 0);
      let sscl = Number(r.ssclAmount || 0);
      let vat = Number(r.vatAmount || 0);
      let paid = Number(r.paidAmount || 0);
      let bal = Number(r.balanceDue ?? Math.max(0, gross - paid));
      const storedTax = Number(r.taxAmount || 0);
      const origCur = String(
        r.originalCurrency ||
        (String(r.taxProfileId || '').includes('export_zero_rated') ? 'USD' : (r.currency || 'LKR'))
      ).toUpperCase().trim() || 'LKR';
      const isUSD = origCur === 'USD' || String(r.taxProfileId || '').includes('export_zero_rated');
      const isForeign = Boolean(r.isConverted) || origCur !== 'LKR';
      const liveRate = isForeign ? Number(r.liveExchangeRate || getLiveExchangeRate(origCur) || (origCur === 'USD' ? 310 : 1)) : 1;

      if (isUSD) {
        // Zero-rated Export in USD: NO TAX
        sscl = 0;
        vat = 0;
        sub = gross;
      } else if (!r.isConverted) {
        if (storedTax > 0 || vat > 0) {
          const knownVat = (vat > 0 && sscl === 0) ? (storedTax > vat ? storedTax : vat) : storedTax;

          if (sscl === 0 && sub > 0) {
            // Entered subtotal includes SSCL 2.5%:
            const rawCost = sub / 1.025;
            sscl = Math.round((sub - rawCost) * 100) / 100;
            vat = Math.round(knownVat * 100) / 100;
            sub = Math.round(rawCost * 100) / 100;
          }
        } else if (gross > sub && sub > 0) {
          // Difference represents tax
          const diffTax = gross - sub;
          const rawCost = sub / 1.025;
          sscl = Math.round((sub - rawCost) * 100) / 100;
          vat = Math.round(diffTax * 100) / 100;
          sub = Math.round(rawCost * 100) / 100;
        } else if (gross > 0 && sub === gross) {
          // Tax included in total:
          // Gross = Cost * 1.025 * 1.18 = Cost * 1.2095
          const rawCost = gross / 1.2095;
          const ssclBase = rawCost * 0.025;
          const vatBase = (rawCost + ssclBase) * 0.18;
          sscl = Math.round(ssclBase * 100) / 100;
          vat = Math.round(vatBase * 100) / 100;
          sub = Math.round(rawCost * 100) / 100;
        }
      }

      // If row was not already converted server-side, convert foreign currency amounts to LKR using today's rate
      if (isForeign && !r.isConverted) {
        sub = Math.round(sub * liveRate * 100) / 100;
        sscl = Math.round(sscl * liveRate * 100) / 100;
        vat = Math.round(vat * liveRate * 100) / 100;
        gross = Math.round(gross * liveRate * 100) / 100;
        paid = Math.round(paid * liveRate * 100) / 100;
        bal = Math.round(bal * liveRate * 100) / 100;
      }

      const totalTax = Math.round((sscl + vat) * 100) / 100;

      return {
        ...r,
        subtotal: sub,
        ssclAmount: sscl,
        vatAmount: vat,
        taxAmount: totalTax,
        total: gross,
        paidAmount: paid,
        balanceDue: bal,
        currency: 'LKR',
        originalCurrency: origCur,
        isConverted: isForeign,
        liveExchangeRate: liveRate,
      };
    });

    const afterVatFilter = activeTab === 'vendor_bills' && billVatFilter !== 'all'
      ? normalized.filter((r: any) => {
          const hasVat = Number(r.vatAmount || r.taxAmount || 0) > 0.009;
          return billVatFilter === 'with_vat' ? hasVat : !hasVat;
        })
      : normalized;

    if (!search.trim()) return afterVatFilter;
    const q = search.toLowerCase();
    return afterVatFilter.filter((r: any) => {
      return (
        (r.invoiceNo && r.invoiceNo.toLowerCase().includes(q)) ||
        (r.displayNo && String(r.displayNo).toLowerCase().includes(q)) ||
        (r.resolvedSupplierName && String(r.resolvedSupplierName).toLowerCase().includes(q)) ||
        (r.customerName && r.customerName.toLowerCase().includes(q)) ||
        (r.customerCompany && r.customerCompany.toLowerCase().includes(q)) ||
        (r.poNo && r.poNo.toLowerCase().includes(q)) ||
        (r.particulars && r.particulars.toLowerCase().includes(q)) ||
        (r.accountName && r.accountName.toLowerCase().includes(q)) ||
        (r.accountCode && r.accountCode.toLowerCase().includes(q)) ||
        (r.partyName && r.partyName.toLowerCase().includes(q))
      );
    });
  }, [reportData?.rows, search, activeTab, billVatFilter]);

  // VAT vs Non-VAT Breakdown for Vendor Bills (computed before billVatFilter so both totals are always visible)
  const vendorBillVatBreakdown = useMemo(() => {
    if (activeTab !== 'vendor_bills' || !reportData?.rows) return null;
    const baseRows = (reportData.rows || []).filter((r: any) => {
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        (r.invoiceNo && String(r.invoiceNo).toLowerCase().includes(q)) ||
        (r.displayNo && String(r.displayNo).toLowerCase().includes(q)) ||
        (r.resolvedSupplierName && String(r.resolvedSupplierName).toLowerCase().includes(q))
      );
    });
    const withVat = { count: 0, subtotal: 0, vat: 0, sscl: 0, gross: 0, paid: 0, due: 0 };
    const withoutVat = { count: 0, subtotal: 0, vat: 0, sscl: 0, gross: 0, paid: 0, due: 0 };
    baseRows.forEach((r: any) => {
      const vat = Number(r.vatAmount || 0);
      const sscl = Number(r.ssclAmount || 0);
      const sub = Number(r.subtotal || 0);
      const gross = Number(r.totalAmount || 0);
      const paid = Number(r.paidAmount || 0);
      const due = Number(r.balanceDue || 0);
      const target = (vat > 0.009 || Number(r.taxAmount || 0) > 0.009) ? withVat : withoutVat;
      target.count += 1;
      target.subtotal += sub;
      target.vat += vat;
      target.sscl += sscl;
      target.gross += gross;
      target.paid += paid;
      target.due += due;
    });
    return { totalCount: baseRows.length, withVat, withoutVat };
  }, [reportData?.rows, search, activeTab]);

  // Filtered account ledger transactions (Single Account mode)
  const filteredLedgerLines = useMemo(() => {
    if (!accountLedgerData?.lines) return [];
    if (!search.trim()) return accountLedgerData.lines;
    const q = search.toLowerCase();
    return accountLedgerData.lines.filter((l: any) =>
      (l.reference && l.reference.toLowerCase().includes(q)) ||
      (l.entryId && l.entryId.toLowerCase().includes(q)) ||
      (l.entryDescription && l.entryDescription.toLowerCase().includes(q)) ||
      (l.lineDescription && l.lineDescription.toLowerCase().includes(q)) ||
      (l.partyName && l.partyName.toLowerCase().includes(q)) ||
      (l.partyId && l.partyId.toLowerCase().includes(q)) ||
      (l.date && String(l.date).toLowerCase().includes(q))
    );
  }, [accountLedgerData?.lines, search]);

  // Filtered account summaries (Summary mode across all COA)
  const filteredSummaryAccounts = useMemo(() => {
    if (!accountLedgerData?.accounts) return [];
    if (!search.trim()) return accountLedgerData.accounts;
    const q = search.toLowerCase();
    return accountLedgerData.accounts.filter((a: any) =>
      a.code.toLowerCase().includes(q) ||
      a.name.toLowerCase().includes(q) ||
      a.type.toLowerCase().includes(q) ||
      (a.subtype && a.subtype.toLowerCase().includes(q))
    );
  }, [accountLedgerData?.accounts, search]);

  // Filtered cashbook account summaries
  const filteredAccountSummaries = useMemo(() => {
    if (!reportData?.accountSummaries) return [];
    if (!search.trim()) return reportData.accountSummaries;
    const q = search.toLowerCase();
    return reportData.accountSummaries.filter((a: any) =>
      a.accountCode.toLowerCase().includes(q) ||
      a.accountName.toLowerCase().includes(q) ||
      a.accountType.toLowerCase().includes(q)
    );
  }, [reportData?.accountSummaries, search]);

  // ==========================================
  // EXPORT TO EXCEL (.xlsx)
  // ==========================================
  const exportToExcel = () => {
    try {
      const wb = XLSX.utils.book_new();
      const dateRangeLabel = startDate ? `from_${startDate}_to_${endDate || 'today'}` : 'all_time';

      if (activeTab === 'invoices' || activeTab === 'unpaid' || activeTab === 'tax') {
        const excelRows = (filteredRows || []).map((r: any, idx: number) => ({
          '#': idx + 1,
          'Invoice No': r.invoiceNo,
          'Date': r.date,
          'Due Date': r.dueDate || 'N/A',
          'Customer': r.customerName,
          'Company': r.customerCompany || '',
          'Phone': r.customerPhone || '',
          'Customer VAT No': r.customerVat || '',
          'Sales Order No': r.orderNo || '',
          'PO No': r.poNo || '',
          'Tax Type': r.taxType,
          'Status': r.status.toUpperCase(),
          'Net Subtotal (LKR)': r.subtotal,
          'SSCL (2.56%)': r.ssclAmount,
          'VAT (18%)': r.vatAmount,
          'Total Tax (LKR)': r.taxAmount,
          'Grand Total (LKR)': r.total,
          'Paid Amount (LKR)': r.paidAmount,
          'Balance Due (LKR)': r.balanceDue,
          'Days Overdue': r.daysOverdue || 0,
          'Aging Bucket': r.agingBucket || ''
        }));

        // Add summary totals row
        excelRows.push({
          '#': '',
          'Invoice No': 'TOTALS',
          'Date': '',
          'Due Date': '',
          'Customer': '',
          'Company': '',
          'Phone': '',
          'Customer VAT No': '',
          'Sales Order No': '',
          'PO No': '',
          'Tax Type': '',
          'Status': `${reportData?.summary?.totalCount || 0} Invoices`,
          'Net Subtotal (LKR)': reportData?.summary?.totalSubtotal || 0,
          'SSCL (2.56%)': reportData?.summary?.totalSscl || 0,
          'VAT (18%)': reportData?.summary?.totalVat || 0,
          'Total Tax (LKR)': reportData?.summary?.totalTax || 0,
          'Grand Total (LKR)': reportData?.summary?.totalGross || 0,
          'Paid Amount (LKR)': reportData?.summary?.totalPaid || 0,
          'Balance Due (LKR)': reportData?.summary?.totalBalanceDue || 0,
          'Days Overdue': '',
          'Aging Bucket': ''
        } as any);

        const ws = XLSX.utils.json_to_sheet(excelRows);
        XLSX.utils.book_append_sheet(wb, ws, activeTab === 'unpaid' ? 'Unpaid_Invoices' : 'Invoices_Report');
        XLSX.writeFile(wb, `Rex_Invoices_Report_${dateRangeLabel}.xlsx`);
      } else if (activeTab === 'vendor_bills') {
        const buildBillSheetRows = (rows: any[]) => {
          const mapped = rows.map((r: any, idx: number) => ({
            '#': idx + 1,
            'Bill No': r.displayNo,
            'Bill Date': r.date ? r.date.slice(0, 10) : '',
            'Due Date': r.dueDate ? r.dueDate.slice(0, 10) : '',
            'Vendor Name': r.resolvedSupplierName,
            'Vendor Invoice Ref': r.invoiceNo || '',
            'Category': r.billCategory || 'General',
            'Source': r.billSource || 'Direct',
            'VAT Type': Number(r.vatAmount || r.taxAmount || 0) > 0.009 ? 'With VAT' : 'Without VAT',
            'Net Subtotal (LKR)': r.subtotal || 0,
            'SSCL (LKR)': r.ssclAmount || 0,
            'VAT 18% (LKR)': r.vatAmount || 0,
            'Gross Amount (LKR)': r.totalAmount,
            'Paid Amount (LKR)': r.paidAmount,
            'Balance Due (LKR)': r.balanceDue,
            'Overdue Days': r.overdueDays || 0,
            'Aging Bucket': r.agingBucket || 'Current',
            'Status': r.balanceDue <= 0 ? 'PAID' : r.paidAmount > 0 ? 'PARTIAL' : 'UNPAID'
          }));
          const sumSub = rows.reduce((s, r) => s + Number(r.subtotal || 0), 0);
          const sumSscl = rows.reduce((s, r) => s + Number(r.ssclAmount || 0), 0);
          const sumVat = rows.reduce((s, r) => s + Number(r.vatAmount || 0), 0);
          const sumGross = rows.reduce((s, r) => s + Number(r.totalAmount || 0), 0);
          const sumPaid = rows.reduce((s, r) => s + Number(r.paidAmount || 0), 0);
          const sumDue = rows.reduce((s, r) => s + Number(r.balanceDue || 0), 0);
          mapped.push({
            '#': '',
            'Bill No': 'TOTALS',
            'Bill Date': '',
            'Due Date': '',
            'Vendor Name': '',
            'Vendor Invoice Ref': '',
            'Category': '',
            'Source': `${rows.length} Bills`,
            'VAT Type': '',
            'Net Subtotal (LKR)': Math.round(sumSub * 100) / 100,
            'SSCL (LKR)': Math.round(sumSscl * 100) / 100,
            'VAT 18% (LKR)': Math.round(sumVat * 100) / 100,
            'Gross Amount (LKR)': Math.round(sumGross * 100) / 100,
            'Paid Amount (LKR)': Math.round(sumPaid * 100) / 100,
            'Balance Due (LKR)': Math.round(sumDue * 100) / 100,
            'Overdue Days': '',
            'Aging Bucket': '',
            'Status': ''
          } as any);
          return mapped;
        };

        const ws = XLSX.utils.json_to_sheet(buildBillSheetRows(filteredRows || []));
        XLSX.utils.book_append_sheet(wb, ws, 'Vendor_Aging_AP');
        if (billVatFilter === 'all') {
          const vatOnly = (filteredRows || []).filter((r: any) => Number(r.vatAmount || r.taxAmount || 0) > 0.009);
          const nonVatOnly = (filteredRows || []).filter((r: any) => Number(r.vatAmount || r.taxAmount || 0) <= 0.009);
          XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(buildBillSheetRows(vatOnly)), 'VAT_Bills');
          XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(buildBillSheetRows(nonVatOnly)), 'Non_VAT_Bills');
        }
        XLSX.writeFile(wb, `Rex_Vendor_Aging_AP_${billVatFilter}_${dateRangeLabel}.xlsx`);
      } else if (activeTab === 'po_payments') {
        const poRows = (filteredRows || []).map((r: any, idx: number) => ({
          '#': idx + 1,
          'PO No': r.poNo,
          'PO Date': r.date || '',
          'Expected Date': r.expectedDate || '',
          'Supplier': r.supplierName || '',
          'PO Status': r.status || '',
          'Currency': r.originalCurrency || 'LKR',
          'PO Subtotal (LKR)': r.subtotal || 0,
          'PO Tax (LKR)': r.tax || 0,
          'Total PO Value (LKR)': r.totalAmount || 0,
          'GRN Value (LKR)': r.grnValue || 0,
          'Billed Value (LKR)': r.billedAmount || 0,
          'Unbilled PO (LKR)': r.unbilledAmount || 0,
          'Advance Paid (LKR)': r.advancePaid || 0,
          'Advance Vouchers': r.advanceVouchers || '',
          'Bill Cash Paid (LKR)': r.billCashPaid || 0,
          'Total Paid (LKR)': r.totalPaid || 0,
          'Remaining Payable (LKR)': r.remainingPayable || 0,
          'Paid %': `${r.paidPct || 0}%`,
          'Linked Bills': r.billNos || ''
        }));
        if (reportData?.summary) {
          poRows.push({
            '#': '',
            'PO No': 'TOTALS',
            'PO Date': '',
            'Expected Date': '',
            'Supplier': `${reportData.summary.totalPOs || 0} POs`,
            'PO Status': '',
            'Currency': 'LKR',
            'PO Subtotal (LKR)': '',
            'PO Tax (LKR)': '',
            'Total PO Value (LKR)': reportData.summary.totalPoValue || 0,
            'GRN Value (LKR)': reportData.summary.totalGrnValue || 0,
            'Billed Value (LKR)': reportData.summary.totalBilled || 0,
            'Unbilled PO (LKR)': reportData.summary.totalUnbilled || 0,
            'Advance Paid (LKR)': reportData.summary.totalAdvancePaid || 0,
            'Advance Vouchers': '',
            'Bill Cash Paid (LKR)': reportData.summary.totalBillCashPaid || 0,
            'Total Paid (LKR)': reportData.summary.totalPaid || 0,
            'Remaining Payable (LKR)': reportData.summary.totalRemaining || 0,
            'Paid %': '',
            'Linked Bills': ''
          } as any);
        }
        const ws = XLSX.utils.json_to_sheet(poRows);
        XLSX.utils.book_append_sheet(wb, ws, 'PO_Value_Payments');
        XLSX.writeFile(wb, `Rex_PO_Payments_Report_${dateRangeLabel}.xlsx`);
      } else if (activeTab === 'purchasing_payments') {
        const pvRows = (filteredRows || []).map((r: any, idx: number) => ({
          '#': idx + 1,
          'Voucher No': r.voucherNo,
          'Date': r.date || '',
          'Supplier': r.supplierName || '',
          'Payment Type': r.paymentType || '',
          'PO Ref': r.relatedPoId || '',
          'Bill Ref': r.relatedBillNo || r.relatedBillId || '',
          'Method': r.paymentMethod || '',
          'Cheque No': r.chequeNo || '',
          'Cheque Status': r.chequeStatus || '',
          'Description': r.description || '',
          'Amount Paid (LKR)': r.amount || 0,
          'Status': r.status || 'Paid'
        }));
        const ws = XLSX.utils.json_to_sheet(pvRows);
        XLSX.utils.book_append_sheet(wb, ws, 'Supplier_Payments');
        XLSX.writeFile(wb, `Rex_Supplier_Payments_${dateRangeLabel}.xlsx`);
      } else if (activeTab === 'supplier_summary') {
        const supRows = (filteredRows || []).map((r: any, idx: number) => ({
          '#': idx + 1,
          'Supplier': r.supplierName,
          'PO Count': r.poCount || 0,
          'Total PO Value (LKR)': r.totalPoValue || 0,
          'Total Billed (LKR)': r.totalBilled || 0,
          'Advance Paid (LKR)': r.advancePaid || 0,
          'Bill Payments (LKR)': r.billCashPaid || 0,
          'Total Paid (LKR)': r.totalPaid || 0,
          'PO Remaining (LKR)': r.poRemaining || 0,
          'AP Balance Due (LKR)': r.apBalanceDue || 0,
          'Unpaid Bills': r.unpaidBillCount || 0
        }));
        const ws = XLSX.utils.json_to_sheet(supRows);
        XLSX.utils.book_append_sheet(wb, ws, 'Supplier_Purchasing_Summary');
        XLSX.writeFile(wb, `Rex_Supplier_Purchasing_Summary_${dateRangeLabel}.xlsx`);
      } else if (activeTab === 'grn_reconciliation') {
        const grnRows = (filteredRows || []).map((r: any, idx: number) => ({
          '#': idx + 1,
          'GRN No': r.grnNo,
          'Date': r.date || '',
          'PO No': r.poNo || '',
          'Supplier': r.supplierName || '',
          'Items': r.itemCount || 0,
          'GRN Value (LKR)': r.grnValue || 0,
          'Matched Bill(s)': r.billNos || 'Unbilled',
          'Billed Subtotal (LKR)': r.billedSubtotal || 0,
          'Billed Gross (LKR)': r.billedValue || 0,
          'Variance (LKR)': r.variance || 0,
          'Status': r.status
        }));
        const ws = XLSX.utils.json_to_sheet(grnRows);
        XLSX.utils.book_append_sheet(wb, ws, 'GRN_Bill_Reconciliation');
        XLSX.writeFile(wb, `Rex_GRN_Reconciliation_${dateRangeLabel}.xlsx`);
      } else if (activeTab === 'cashbook') {
        if (cashbookView === 'by_account') {
          const accRows = (filteredAccountSummaries || []).map((a: any, idx: number) => ({
            '#': idx + 1,
            'Account Code': a.accountCode,
            'Chart of Account Name': a.accountName,
            'Account Type': a.accountType,
            'Transactions': a.transactionCount,
            'Total Cash In (Receipts)': a.totalIn,
            'Total Cash Out (Payments)': a.totalOut,
            'Net Movement (LKR)': a.net
          }));
          const ws = XLSX.utils.json_to_sheet(accRows);
          XLSX.utils.book_append_sheet(wb, ws, 'Cash_by_COA');
          XLSX.writeFile(wb, `Rex_Cashbook_By_Account_${dateRangeLabel}.xlsx`);
        } else {
          const cbRows = (filteredRows || []).map((r: any, idx: number) => ({
            '#': idx + 1,
            'Voucher / Ref': r.id,
            'Date': r.date,
            'Time': r.time || '',
            'Type': r.entryType === 'IN' ? 'RECEIPT (IN)' : 'PAYMENT (OUT)',
            'Particulars': r.particulars,
            'Target Account Code': r.accountCode || '',
            'Target Account Name': r.accountName || '',
            'Target Account Type': r.accountType || '',
            'Party / Payee': r.partyName || '',
            'Reference No': r.referenceNo || '',
            'Cash In (LKR)': r.entryType === 'IN' ? r.amount : 0,
            'Cash Out (LKR)': r.entryType === 'OUT' ? r.amount : 0,
            'Running Balance (LKR)': r.runningBalance
          }));
          const ws = XLSX.utils.json_to_sheet(cbRows);
          XLSX.utils.book_append_sheet(wb, ws, 'Cashbook_Ledger');
          XLSX.writeFile(wb, `Rex_Cashbook_Ledger_${dateRangeLabel}.xlsx`);
        }
      } else if (activeTab === 'account_ledger') {
        if (accountLedgerData?.mode === 'single' && accountLedgerData?.account) {
          const acc = accountLedgerData.account;
          const excelRows = (accountLedgerData.lines || []).map((l: any, idx: number) => ({
            '#': idx + 1,
            'Date': l.date ? String(l.date).slice(0, 10) : '',
            'Reference': l.reference || l.entryId,
            'Particulars': l.entryDescription || l.lineDescription || '',
            'Party': l.partyName || l.partyId || '',
            'Debit (LKR)': Number(l.debit || 0),
            'Credit (LKR)': Number(l.credit || 0),
            'Running Balance (LKR)': Number(l.runningBalance || 0)
          }));

          // Add opening row at top
          excelRows.unshift({
            '#': 0,
            'Date': startDate ? `Prior to ${startDate}` : 'Beginning',
            'Reference': 'OPENING B/F',
            'Particulars': 'Balance Brought Forward',
            'Party': '—',
            'Debit (LKR)': 0,
            'Credit (LKR)': 0,
            'Running Balance (LKR)': Number(accountLedgerData.openingBalance || 0)
          } as any);

          // Add closing totals row at bottom
          excelRows.push({
            '#': '',
            'Date': '',
            'Reference': 'TOTALS & CLOSING C/F',
            'Particulars': `Net Period Movement: ${accountLedgerData.netMovement || 0}`,
            'Party': '',
            'Debit (LKR)': Number(accountLedgerData.totalDebit || 0),
            'Credit (LKR)': Number(accountLedgerData.totalCredit || 0),
            'Running Balance (LKR)': Number(accountLedgerData.closingBalance || 0)
          } as any);

          const ws = XLSX.utils.json_to_sheet(excelRows);
          XLSX.utils.book_append_sheet(wb, ws, `Ledger_${acc.code}`);
          const cleanName = String(acc.name).replace(/[^a-zA-Z0-9]/g, '_');
          XLSX.writeFile(wb, `Rex_Account_Ledger_${acc.code}_${cleanName}_${dateRangeLabel}.xlsx`);
        } else if (accountLedgerData?.mode === 'summary') {
          const summaryRows = (accountLedgerData.accounts || []).map((a: any, idx: number) => ({
            '#': idx + 1,
            'Account Code': a.code,
            'Account Name': a.name,
            'Type': a.type,
            'Subtype': a.subtype || '',
            'Opening Balance': a.openingBalance,
            'Period Debit': a.periodDebit,
            'Period Credit': a.periodCredit,
            'Net Movement': a.periodNet,
            'Closing Balance': a.closingBalance,
            'Transactions': a.txCount
          }));

          const ws = XLSX.utils.json_to_sheet(summaryRows);
          XLSX.utils.book_append_sheet(wb, ws, 'All_Accounts_Summary');
          XLSX.writeFile(wb, `Rex_COA_Summary_${dateRangeLabel}.xlsx`);
        }
      }
    } catch (err) {
      console.error('Excel Export failed:', err);
    }
  };

  // ==========================================
  // EXPORT TO PDF (html2pdf.js)
  // ==========================================
  const exportToPdf = () => {
    const element = document.getElementById('report-print-container');
    if (!element) return;
    const isLandscape = ['invoices', 'unpaid', 'vendor_bills', 'po_payments', 'purchasing_payments', 'supplier_summary', 'grn_reconciliation', 'cashbook', 'tax', 'account_ledger'].includes(activeTab);
    const opt: any = {
      margin: 8,
      filename: `Rex_Report_${activeTab}_${startDate || 'all'}.pdf`,
      image: { type: 'jpeg', quality: 0.98 },
      html2canvas: { scale: 2, useCORS: true },
      jsPDF: { unit: 'mm', format: 'a4', orientation: isLandscape ? 'landscape' : 'portrait' }
    };
    html2pdf().from(element).set(opt).save();
  };

  const renderReportAmount = (val: number, row: any, showDashIfZero = false) => {
    const num = Number(val || 0);
    if (showDashIfZero && !(num > 0)) return '—';
    const origCur = row?.originalCurrency || 'USD';
    const rate = Number(row?.liveExchangeRate || getLiveExchangeRate(origCur) || 0);
    const showDot = Boolean(row?.isConverted) && num > 0;
    const tip = showDot
      ? `Converted from ${origCur} at today's rate (1 ${origCur} = Rs. ${rate.toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 4 })})`
      : undefined;
    return (
      <span className="inline-flex items-center justify-end gap-1.5" title={tip}>
        {showDot && (
          <span className="inline-block w-2 h-2 rounded-full bg-blue-500 shrink-0 shadow-sm shadow-blue-500/40" />
        )}
        <span>{formatCurrency(num, false, 'LKR')}</span>
      </span>
    );
  };

  const renderArAgingSection = (arData: any, arRows: any[], sectionTitle?: string) => {
    const customerMap = new Map<string, {
      key: string;
      customerName: string;
      invoices: any[];
      current: number;
      days1_30: number;
      days31_60: number;
      days61_90: number;
      days90plus: number;
      totalGross: number;
      totalPaid: number;
      totalBalanceDue: number;
      maxOverdueDays: number;
    }>();

    (arRows || []).forEach((r: any) => {
      const custLabel = String(r.customerCompany || r.customerName || 'Walk-in Customer').trim();
      const key = String(r.customerId || r.leadId || custLabel).trim();
      if (!customerMap.has(key)) {
        customerMap.set(key, {
          key,
          customerName: custLabel,
          invoices: [],
          current: 0,
          days1_30: 0,
          days31_60: 0,
          days61_90: 0,
          days90plus: 0,
          totalGross: 0,
          totalPaid: 0,
          totalBalanceDue: 0,
          maxOverdueDays: 0
        });
      }
      const grp = customerMap.get(key)!;
      grp.invoices.push(r);
      const bal = Number(r.balanceDue || 0);
      grp.totalGross += Number(r.total || 0);
      grp.totalPaid += Number(r.paidAmount || 0);
      grp.totalBalanceDue += bal;
      const od = Number(r.daysOverdue || 0);
      if (od > grp.maxOverdueDays) grp.maxOverdueDays = od;

      if (r.agingBucket === '1-30 Days') grp.days1_30 += bal;
      else if (r.agingBucket === '31-60 Days') grp.days31_60 += bal;
      else if (r.agingBucket === '61-90 Days') grp.days61_90 += bal;
      else if (r.agingBucket === '90+ Days') grp.days90plus += bal;
      else grp.current += bal;
    });

    const customerGroups = Array.from(customerMap.values()).sort((a, b) => b.totalBalanceDue - a.totalBalanceDue);
    const allExpanded = customerGroups.length > 0 && customerGroups.every(g => expandedArCustomers[g.key]);

    const toggleCustomer = (key: string) => {
      setExpandedArCustomers(prev => ({ ...prev, [key]: !prev[key] }));
    };

    const toggleAll = () => {
      if (allExpanded) {
        setExpandedArCustomers({});
      } else {
        const next: Record<string, boolean> = {};
        customerGroups.forEach(g => { next[g.key] = true; });
        setExpandedArCustomers(next);
      }
    };

    return (
      <div className="overflow-x-auto">
        {sectionTitle && (
          <div className="mb-2 flex items-center justify-between border-b-2 border-rose-500/40 pb-1.5">
            <h3 className="text-xs font-black uppercase tracking-wider text-rose-700">
              {sectionTitle}
            </h3>
            {arData?.summary && (
              <span className="text-[11px] font-mono font-bold text-rose-700">
                Total Receivable: {formatCurrency(arData.summary.totalBalanceDue || 0)}
              </span>
            )}
          </div>
        )}
        {arData?.summary?.agingBuckets && (
          <div className="mb-4 p-3 bg-slate-50 border border-slate-200 rounded text-xs flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-3 flex-wrap">
              <span className="font-bold text-slate-700 uppercase tracking-wider text-[11px]">
                AR Aging Schedule ({customerGroups.length} Customers · {arRows.length} Invoices):
              </span>
              <div className="flex items-center gap-4 text-xs font-mono flex-wrap">
                <div>Current: <strong className="text-emerald-700">{formatCurrency(arData.summary.agingBuckets.current || 0)}</strong></div>
                <div>1-30d: <strong className="text-amber-600">{formatCurrency(arData.summary.agingBuckets.days1_30 || 0)}</strong></div>
                <div>31-60d: <strong className="text-amber-700">{formatCurrency(arData.summary.agingBuckets.days31_60 || 0)}</strong></div>
                <div>61-90d: <strong className="text-rose-600">{formatCurrency(arData.summary.agingBuckets.days61_90 || 0)}</strong></div>
                <div>90d+: <strong className="text-rose-700 font-black">{formatCurrency(arData.summary.agingBuckets.days90plus || 0)}</strong></div>
              </div>
            </div>
            <div className="flex items-center gap-2 print:hidden">
              <div className="inline-flex rounded border border-slate-300 bg-white overflow-hidden text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setArViewMode('customer')}
                  className={`px-2.5 py-1 cursor-pointer ${arViewMode === 'customer' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
                >
                  Customer-wise
                </button>
                <button
                  type="button"
                  onClick={() => setArViewMode('invoice')}
                  className={`px-2.5 py-1 cursor-pointer ${arViewMode === 'invoice' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
                >
                  Invoice-wise
                </button>
              </div>
              {arViewMode === 'customer' && customerGroups.length > 0 && (
                <button
                  type="button"
                  onClick={toggleAll}
                  className="px-2.5 py-1 text-[11px] font-bold bg-white border border-slate-300 rounded hover:bg-slate-100 text-slate-700 cursor-pointer"
                >
                  {allExpanded ? 'Collapse All' : 'Expand All'}
                </button>
              )}
            </div>
          </div>
        )}

        {arViewMode === 'invoice' ? (
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-100 border-y border-slate-300 text-slate-700 uppercase text-[10px] tracking-wider">
                <th className="py-2.5 px-2">Invoice #</th>
                <th className="py-2.5 px-2">Inv Date</th>
                <th className="py-2.5 px-2">Due Date</th>
                <th className="py-2.5 px-3">Customer / Company</th>
                <th className="py-2.5 px-2">PO / Ref</th>
                <th className="py-2.5 px-2 text-right">Gross Total</th>
                <th className="py-2.5 px-2 text-right text-emerald-700">Paid</th>
                <th className="py-2.5 px-3 text-right font-bold text-rose-700">Balance Due</th>
                <th className="py-2.5 px-2 text-center">Aging</th>
                <th className="py-2.5 px-2 text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-slate-800">
              {arRows.length === 0 ? (
                <tr><td colSpan={10} className="py-12 text-center text-slate-400">No unpaid customer invoices found.</td></tr>
              ) : arRows.map((r: any) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="py-2 px-2 font-mono font-bold text-slate-900">{r.invoiceNo}</td>
                  <td className="py-2 px-2 font-mono text-[11px] text-slate-600">{r.date ? r.date.slice(0, 10) : '—'}</td>
                  <td className="py-2 px-2 font-mono text-[11px]"><span className={r.isOverdue ? 'text-rose-600 font-bold' : 'text-slate-600'}>{r.dueDate ? r.dueDate.slice(0, 10) : '—'}</span></td>
                  <td className="py-2 px-3 font-bold text-slate-900">{r.customerCompany || r.customerName}</td>
                  <td className="py-2 px-2 font-mono text-[11px] text-slate-600">{r.poNo || '—'}</td>
                  <td className="py-2 px-2 text-right font-mono font-bold text-slate-900">{renderReportAmount(r.total, r)}</td>
                  <td className="py-2 px-2 text-right font-mono text-emerald-600">{renderReportAmount(r.paidAmount, r, true)}</td>
                  <td className="py-2 px-3 text-right font-mono font-black text-rose-700">{renderReportAmount(r.balanceDue, r)}</td>
                  <td className="py-2 px-2 text-center text-[10px] font-semibold">{r.agingBucket}{r.daysOverdue > 0 ? ` (${r.daysOverdue}d)` : ''}</td>
                  <td className="py-2 px-2 text-center text-[9px] font-bold uppercase">{r.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-100 border-y border-slate-300 text-slate-700 uppercase text-[10px] tracking-wider">
              <th className="py-2.5 px-2 w-7"></th>
              <th className="py-2.5 px-3">Customer / Company</th>
              <th className="py-2.5 px-2 text-center">Invoices</th>
              <th className="py-2.5 px-2 text-right text-emerald-700">Current</th>
              <th className="py-2.5 px-2 text-right text-amber-600">1-30 Days</th>
              <th className="py-2.5 px-2 text-right text-amber-700">31-60 Days</th>
              <th className="py-2.5 px-2 text-right text-rose-600">61-90 Days</th>
              <th className="py-2.5 px-2 text-right text-rose-700 font-bold">90+ Days</th>
              <th className="py-2.5 px-2 text-right">Invoiced</th>
              <th className="py-2.5 px-2 text-right text-emerald-700">Paid</th>
              <th className="py-2.5 px-3 text-right font-bold text-rose-700">Balance Due</th>
              <th className="py-2.5 px-2 text-center print:hidden">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 text-slate-800">
            {customerGroups.length === 0 ? (
              <tr>
                <td colSpan={12} className="py-12 text-center text-slate-400 font-medium">
                  No unpaid customer invoices match the selected date range and filter criteria.
                </td>
              </tr>
            ) : (
              customerGroups.map((grp) => {
                const isOpen = Boolean(expandedArCustomers[grp.key]);
                return (
                  <React.Fragment key={grp.key}>
                    <tr
                      onClick={() => toggleCustomer(grp.key)}
                      className={`cursor-pointer transition-colors ${isOpen ? 'bg-blue-50/70' : 'hover:bg-slate-50'}`}
                      title="Click to expand/collapse customer invoices"
                    >
                      <td className="py-2.5 px-2 text-center text-slate-500">
                        <ChevronRight
                          size={14}
                          className={`inline-block transition-transform duration-150 ${isOpen ? 'rotate-90 text-blue-600' : ''}`}
                        />
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-bold text-slate-900">{grp.customerName}</div>
                        {grp.maxOverdueDays > 0 && (
                          <div className="text-[10px] text-rose-600 font-semibold">Max overdue: {grp.maxOverdueDays}d</div>
                        )}
                      </td>
                      <td className="py-2.5 px-2 text-center">
                        <span className="px-2 py-0.5 rounded-full bg-slate-200/80 text-slate-700 font-mono text-[10px] font-bold">
                          {grp.invoices.length}
                        </span>
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono text-emerald-700">{grp.current > 0 ? formatCurrency(grp.current) : '—'}</td>
                      <td className="py-2.5 px-2 text-right font-mono text-amber-600">{grp.days1_30 > 0 ? formatCurrency(grp.days1_30) : '—'}</td>
                      <td className="py-2.5 px-2 text-right font-mono text-amber-700">{grp.days31_60 > 0 ? formatCurrency(grp.days31_60) : '—'}</td>
                      <td className="py-2.5 px-2 text-right font-mono text-rose-600">{grp.days61_90 > 0 ? formatCurrency(grp.days61_90) : '—'}</td>
                      <td className="py-2.5 px-2 text-right font-mono font-bold text-rose-700">{grp.days90plus > 0 ? formatCurrency(grp.days90plus) : '—'}</td>
                      <td className="py-2.5 px-2 text-right font-mono text-slate-700">{formatCurrency(grp.totalGross)}</td>
                      <td className="py-2.5 px-2 text-right font-mono text-emerald-600">{grp.totalPaid > 0 ? formatCurrency(grp.totalPaid) : '—'}</td>
                      <td className="py-2.5 px-3 text-right font-mono font-black text-rose-700">{formatCurrency(grp.totalBalanceDue)}</td>
                      <td className="py-2.5 px-2 text-center print:hidden" onClick={e => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => setOutstandingModalCustomer(grp)}
                          className="p-1.5 rounded-md bg-blue-50 hover:bg-blue-600 text-blue-600 hover:text-white border border-blue-200 transition-colors inline-flex items-center justify-center cursor-pointer"
                          title="Customer Outstanding Report"
                        >
                          <FileText size={14} />
                        </button>
                      </td>
                    </tr>

                    {isOpen && (
                      <tr className="bg-slate-50/90">
                        <td colSpan={12} className="p-0">
                          <div className="px-6 py-3 border-y border-blue-200/70 bg-slate-50/90">
                            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-2">
                              Unpaid Invoices Breakdown — {grp.customerName} ({grp.invoices.length})
                            </div>
                            <table className="w-full text-left border-collapse text-[11px] bg-white border border-slate-200 rounded">
                              <thead>
                                <tr className="bg-slate-100/80 border-b border-slate-200 text-slate-600 uppercase text-[9.5px]">
                                  <th className="py-1.5 px-2">Invoice #</th>
                                  <th className="py-1.5 px-2">Inv Date</th>
                                  <th className="py-1.5 px-2">Due Date</th>
                                  <th className="py-1.5 px-2">PO / Ref</th>
                                  <th className="py-1.5 px-2 text-right">Subtotal</th>
                                  <th className="py-1.5 px-2 text-right">Tax (SSCL+VAT)</th>
                                  <th className="py-1.5 px-2 text-right font-bold">Gross Total</th>
                                  <th className="py-1.5 px-2 text-right text-emerald-700">Paid</th>
                                  <th className="py-1.5 px-2 text-right font-bold text-rose-700">Balance Due</th>
                                  <th className="py-1.5 px-2 text-center">Aging</th>
                                  <th className="py-1.5 px-2 text-center">Status</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {grp.invoices.map((r: any) => (
                                  <tr key={r.id} className="hover:bg-blue-50/30">
                                    <td className="py-1.5 px-2 font-mono font-bold text-slate-900">{r.invoiceNo}</td>
                                    <td className="py-1.5 px-2 font-mono text-slate-600 whitespace-nowrap">{r.date ? r.date.slice(0, 10) : '—'}</td>
                                    <td className="py-1.5 px-2 font-mono whitespace-nowrap">
                                      <span className={r.isOverdue ? 'text-rose-600 font-bold' : 'text-slate-600'}>
                                        {r.dueDate ? r.dueDate.slice(0, 10) : '—'}
                                      </span>
                                    </td>
                                    <td className="py-1.5 px-2 font-mono text-slate-600">{r.poNo || '—'}</td>
                                    <td className="py-1.5 px-2 text-right font-mono">{renderReportAmount(r.subtotal, r)}</td>
                                    <td className="py-1.5 px-2 text-right font-mono text-slate-600">{renderReportAmount(r.taxAmount, r, true)}</td>
                                    <td className="py-1.5 px-2 text-right font-mono font-bold text-slate-900">{renderReportAmount(r.total, r)}</td>
                                    <td className="py-1.5 px-2 text-right font-mono text-emerald-600">{renderReportAmount(r.paidAmount, r, true)}</td>
                                    <td className="py-1.5 px-2 text-right font-mono font-bold text-rose-700">{renderReportAmount(r.balanceDue, r)}</td>
                                    <td className="py-1.5 px-2 text-center text-[10px] font-semibold whitespace-nowrap">
                                      <span className={`px-1.5 py-0.5 rounded ${
                                        r.agingBucket === 'Current' ? 'bg-emerald-100 text-emerald-800' :
                                        r.agingBucket === '1-30 Days' ? 'bg-amber-100 text-amber-800' :
                                        'bg-rose-100 text-rose-800 font-bold'
                                      }`}>
                                        {r.agingBucket}{r.daysOverdue > 0 ? ` (${r.daysOverdue}d)` : ''}
                                      </span>
                                    </td>
                                    <td className="py-1.5 px-2 text-center">
                                      <span className={`inline-block px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                                        r.status === 'paid' ? 'bg-emerald-100 text-emerald-800' :
                                        r.status === 'partial' ? 'bg-amber-100 text-amber-800' :
                                        r.status === 'overdue' ? 'bg-rose-100 text-rose-800' :
                                        'bg-slate-100 text-slate-700'
                                      }`}>
                                        {r.status}
                                      </span>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })
            )}

            {customerGroups.length > 0 && arData?.summary && (
              <tr className="bg-slate-100 font-black border-t-2 border-slate-400 text-slate-900">
                <td className="py-2.5 px-2" colSpan={2}>
                  TOTAL SUMMARY ({customerGroups.length} Customers)
                </td>
                <td className="py-2.5 px-2 text-center font-mono">{arRows.length}</td>
                <td className="py-2.5 px-2 text-right font-mono text-emerald-700">{formatCurrency(arData.summary.agingBuckets?.current || 0)}</td>
                <td className="py-2.5 px-2 text-right font-mono text-amber-600">{formatCurrency(arData.summary.agingBuckets?.days1_30 || 0)}</td>
                <td className="py-2.5 px-2 text-right font-mono text-amber-700">{formatCurrency(arData.summary.agingBuckets?.days31_60 || 0)}</td>
                <td className="py-2.5 px-2 text-right font-mono text-rose-600">{formatCurrency(arData.summary.agingBuckets?.days61_90 || 0)}</td>
                <td className="py-2.5 px-2 text-right font-mono text-rose-700">{formatCurrency(arData.summary.agingBuckets?.days90plus || 0)}</td>
                <td className="py-2.5 px-2 text-right font-mono">{formatCurrency(arData.summary.totalGross)}</td>
                <td className="py-2.5 px-2 text-right font-mono text-emerald-700">{formatCurrency(arData.summary.totalPaid)}</td>
                <td className="py-2.5 px-3 text-right font-mono font-black text-rose-700 text-sm">{formatCurrency(arData.summary.totalBalanceDue)}</td>
                <td className="py-2.5 px-2 print:hidden"></td>
              </tr>
            )}
          </tbody>
        </table>
        )}
      </div>
    );
  };

  const renderApAgingSection = (apData: any, apRows: any[]) => {
    const supplierMap = new Map<string, {
      key: string;
      supplierName: string;
      bills: any[];
      current: number;
      days1_30: number;
      days31_60: number;
      days61_90: number;
      days90plus: number;
      totalGross: number;
      totalPaid: number;
      totalDue: number;
      maxOverdueDays: number;
    }>();

    (apRows || []).forEach((r: any) => {
      const supLabel = String(r.resolvedSupplierCompany || r.resolvedSupplierName || 'Unknown Vendor').trim();
      const key = String(r.resolvedSupplierId || r.supplierId || supLabel).trim();
      if (!supplierMap.has(key)) {
        supplierMap.set(key, {
          key,
          supplierName: supLabel,
          bills: [],
          current: 0,
          days1_30: 0,
          days31_60: 0,
          days61_90: 0,
          days90plus: 0,
          totalGross: 0,
          totalPaid: 0,
          totalDue: 0,
          maxOverdueDays: 0
        });
      }
      const grp = supplierMap.get(key)!;
      grp.bills.push(r);
      const due = Number(r.balanceDue || 0);
      grp.totalGross += Number(r.totalAmount || 0);
      grp.totalPaid += Number(r.paidAmount || 0);
      grp.totalDue += due;
      const od = Number(r.overdueDays || 0);
      if (od > grp.maxOverdueDays) grp.maxOverdueDays = od;

      if (due > 0) {
        if (r.agingBucket === '1-30 Days') grp.days1_30 += due;
        else if (r.agingBucket === '31-60 Days') grp.days31_60 += due;
        else if (r.agingBucket === '61-90 Days') grp.days61_90 += due;
        else if (r.agingBucket === '90+ Days') grp.days90plus += due;
        else grp.current += due;
      }
    });

    const supplierGroups = Array.from(supplierMap.values()).sort((a, b) => b.totalDue - a.totalDue || b.totalGross - a.totalGross);
    const allExpanded = supplierGroups.length > 0 && supplierGroups.every(g => expandedApSuppliers[g.key]);

    const toggleSupplier = (key: string) => {
      setExpandedApSuppliers(prev => ({ ...prev, [key]: !prev[key] }));
    };

    const toggleAll = () => {
      if (allExpanded) {
        setExpandedApSuppliers({});
      } else {
        const next: Record<string, boolean> = {};
        supplierGroups.forEach(g => { next[g.key] = true; });
        setExpandedApSuppliers(next);
      }
    };

    return (
      <div className="overflow-x-auto">
        {apData?.summary?.agingBuckets && (
          <div className="mb-4 p-3 bg-slate-50 border border-slate-200 rounded text-xs flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-3 flex-wrap">
              <span className="font-bold text-slate-700 uppercase tracking-wider text-[11px]">
                Vendor AP Aging Schedule ({supplierGroups.length} Suppliers · {apRows.length} Bills):
              </span>
              <div className="flex items-center gap-4 text-xs font-mono flex-wrap">
                <div>Current: <strong className="text-slate-800">{formatCurrency(apData.summary.agingBuckets.current || 0)}</strong></div>
                <div>1-30d: <strong className="text-amber-600">{formatCurrency(apData.summary.agingBuckets.days1_30 || 0)}</strong></div>
                <div>31-60d: <strong className="text-amber-700">{formatCurrency(apData.summary.agingBuckets.days31_60 || 0)}</strong></div>
                <div>61-90d: <strong className="text-rose-600">{formatCurrency(apData.summary.agingBuckets.days61_90 || 0)}</strong></div>
                <div>90d+: <strong className="text-rose-700 font-black">{formatCurrency(apData.summary.agingBuckets.days90plus || 0)}</strong></div>
              </div>
            </div>
            <div className="flex items-center gap-2 print:hidden flex-wrap">
              <div className="inline-flex rounded border border-slate-300 bg-white overflow-hidden text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setBillVatFilter('all')}
                  className={`px-2.5 py-1 cursor-pointer ${billVatFilter === 'all' ? 'bg-slate-800 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
                >
                  All Bills
                </button>
                <button
                  type="button"
                  onClick={() => setBillVatFilter('with_vat')}
                  className={`px-2.5 py-1 cursor-pointer ${billVatFilter === 'with_vat' ? 'bg-emerald-600 text-white' : 'text-emerald-700 hover:bg-emerald-50'}`}
                >
                  With VAT
                </button>
                <button
                  type="button"
                  onClick={() => setBillVatFilter('without_vat')}
                  className={`px-2.5 py-1 cursor-pointer ${billVatFilter === 'without_vat' ? 'bg-blue-600 text-white' : 'text-blue-700 hover:bg-blue-50'}`}
                >
                  Without VAT
                </button>
              </div>
              <div className="inline-flex rounded border border-slate-300 bg-white overflow-hidden text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setApViewMode('supplier')}
                  className={`px-2.5 py-1 cursor-pointer ${apViewMode === 'supplier' ? 'bg-amber-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
                >
                  Supplier-wise
                </button>
                <button
                  type="button"
                  onClick={() => setApViewMode('bill')}
                  className={`px-2.5 py-1 cursor-pointer ${apViewMode === 'bill' ? 'bg-amber-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
                >
                  Bill-wise
                </button>
              </div>
              {apViewMode === 'supplier' && supplierGroups.length > 0 && (
                <button
                  type="button"
                  onClick={toggleAll}
                  className="px-2.5 py-1 text-[11px] font-bold bg-white border border-slate-300 rounded hover:bg-slate-100 text-slate-700 cursor-pointer"
                >
                  {allExpanded ? 'Collapse All' : 'Expand All'}
                </button>
              )}
            </div>
          </div>
        )}

        {apViewMode === 'bill' ? (
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-100 border-y border-slate-300 text-slate-700 uppercase text-[10px] tracking-wider">
                <th className="py-2.5 px-2">Bill #</th>
                <th className="py-2.5 px-2">Bill Date</th>
                <th className="py-2.5 px-2">Due Date</th>
                <th className="py-2.5 px-3">Vendor / Supplier</th>
                <th className="py-2.5 px-2">Category</th>
                <th className="py-2.5 px-2">Source</th>
                <th className="py-2.5 px-2 text-right">Net Subtotal</th>
                <th className="py-2.5 px-2 text-right text-amber-700">SSCL</th>
                <th className="py-2.5 px-2 text-right text-emerald-700">VAT (18%)</th>
                <th className="py-2.5 px-2 text-right font-bold">Gross Total</th>
                <th className="py-2.5 px-2 text-right text-emerald-700">Paid</th>
                <th className="py-2.5 px-3 text-right text-amber-700">Balance Due</th>
                <th className="py-2.5 px-2 text-center">Aging</th>
                <th className="py-2.5 px-2 text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {apRows.length === 0 ? (
                <tr>
                  <td colSpan={14} className="py-12 text-center text-slate-400 font-medium">
                    No vendor bills found matching the selected filters.
                  </td>
                </tr>
              ) : (
                apRows.map((r: any) => (
                  <tr key={r.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-2 px-2 font-mono font-bold text-slate-900">{r.displayNo}</td>
                    <td className="py-2 px-2 text-slate-600 whitespace-nowrap">{r.date ? r.date.slice(0, 10) : '-'}</td>
                    <td className="py-2 px-2 text-slate-600 whitespace-nowrap">
                      <span className={r.isOverdue ? 'text-rose-600 font-bold' : ''}>
                        {r.dueDate ? r.dueDate.slice(0, 10) : '-'}
                      </span>
                    </td>
                    <td className="py-2 px-3">
                      <div className="font-bold text-slate-900">{r.resolvedSupplierName}</div>
                      {r.invoiceNo && <div className="text-[10px] text-slate-500 font-mono">Inv: {r.invoiceNo}</div>}
                    </td>
                    <td className="py-2 px-2 text-slate-600 text-[11px]">{r.billCategory || 'General'}</td>
                    <td className="py-2 px-2 text-slate-600 text-[10.5px]">
                      <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${r.grnId || r.poId ? 'bg-blue-100 text-blue-700' : 'bg-amber-100 text-amber-700'}`}>
                        {r.billSource}
                      </span>
                    </td>
                    <td className="py-2 px-2 text-right font-mono text-slate-700">{formatCurrency(r.subtotal || 0)}</td>
                    <td className="py-2 px-2 text-right font-mono text-amber-700">{r.ssclAmount > 0 ? formatCurrency(r.ssclAmount) : '—'}</td>
                    <td className="py-2 px-2 text-right font-mono text-emerald-700 font-semibold">{r.vatAmount > 0 ? formatCurrency(r.vatAmount) : '—'}</td>
                    <td className="py-2 px-2 text-right font-mono font-bold text-slate-900">{formatCurrency(r.totalAmount)}</td>
                    <td className="py-2 px-2 text-right font-mono text-emerald-700">{formatCurrency(r.paidAmount)}</td>
                    <td className="py-2 px-3 text-right font-mono font-black text-amber-700">{formatCurrency(r.balanceDue)}</td>
                    <td className="py-2 px-2 text-center text-[10.5px] font-semibold whitespace-nowrap">
                      <span className={`px-1.5 py-0.5 rounded ${
                        r.agingBucket === 'Current' ? 'bg-emerald-100 text-emerald-800' :
                        r.agingBucket === '1-30 Days' ? 'bg-amber-100 text-amber-800' :
                        'bg-rose-100 text-rose-800 font-bold'
                      }`}>
                        {r.agingBucket}{r.overdueDays > 0 ? ` (${r.overdueDays}d)` : ''}
                      </span>
                    </td>
                    <td className="py-2 px-2 text-center uppercase text-[10px] font-bold">
                      <span className={`px-1.5 py-0.5 rounded ${
                        r.balanceDue <= 0 ? 'bg-emerald-100 text-emerald-800' :
                        r.paidAmount > 0 ? 'bg-amber-100 text-amber-800' : 'bg-rose-100 text-rose-800'
                      }`}>
                        {r.balanceDue <= 0 ? 'Paid' : r.paidAmount > 0 ? 'Partial' : 'Unpaid'}
                      </span>
                    </td>
                  </tr>
                ))
              )}
              {apRows.length > 0 && (() => {
                const fSub = apRows.reduce((s, r) => s + Number(r.subtotal || 0), 0);
                const fSscl = apRows.reduce((s, r) => s + Number(r.ssclAmount || 0), 0);
                const fVat = apRows.reduce((s, r) => s + Number(r.vatAmount || 0), 0);
                const fGross = apRows.reduce((s, r) => s + Number(r.totalAmount || 0), 0);
                const fPaid = apRows.reduce((s, r) => s + Number(r.paidAmount || 0), 0);
                const fDue = apRows.reduce((s, r) => s + Number(r.balanceDue || 0), 0);
                const filterLabel = billVatFilter === 'with_vat' ? 'VAT Bills' : billVatFilter === 'without_vat' ? 'Non-VAT Bills' : 'Vendor Bills';
                return (
                  <tr className="bg-slate-100 font-black border-t-2 border-slate-400 text-slate-900">
                    <td className="py-2.5 px-2" colSpan={6}>TOTAL SUMMARY ({apRows.length} {filterLabel})</td>
                    <td className="py-2.5 px-2 text-right font-mono text-slate-700">{formatCurrency(fSub)}</td>
                    <td className="py-2.5 px-2 text-right font-mono text-amber-700">{formatCurrency(fSscl)}</td>
                    <td className="py-2.5 px-2 text-right font-mono text-emerald-700">{formatCurrency(fVat)}</td>
                    <td className="py-2.5 px-2 text-right font-mono font-black">{formatCurrency(fGross)}</td>
                    <td className="py-2.5 px-2 text-right font-mono font-bold text-emerald-700">{formatCurrency(fPaid)}</td>
                    <td className="py-2.5 px-3 text-right font-mono font-black text-amber-700 text-sm">{formatCurrency(fDue)}</td>
                    <td className="py-2.5 px-2 text-center" colSpan={2}>—</td>
                  </tr>
                );
              })()}
            </tbody>
          </table>
        ) : (
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-100 border-y border-slate-300 text-slate-700 uppercase text-[10px] tracking-wider">
              <th className="py-2.5 px-2 w-7"></th>
              <th className="py-2.5 px-3">Vendor / Supplier</th>
              <th className="py-2.5 px-2 text-center">Bills</th>
              <th className="py-2.5 px-2 text-right text-emerald-700">Current</th>
              <th className="py-2.5 px-2 text-right text-amber-600">1-30 Days</th>
              <th className="py-2.5 px-2 text-right text-amber-700">31-60 Days</th>
              <th className="py-2.5 px-2 text-right text-rose-600">61-90 Days</th>
              <th className="py-2.5 px-2 text-right text-rose-700 font-bold">90+ Days</th>
              <th className="py-2.5 px-2 text-right">Billed Total</th>
              <th className="py-2.5 px-2 text-right text-emerald-700">Paid</th>
              <th className="py-2.5 px-3 text-right font-bold text-amber-700">Balance Due</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 text-slate-800">
            {supplierGroups.length === 0 ? (
              <tr>
                <td colSpan={11} className="py-12 text-center text-slate-400 font-medium">
                  No vendor bills found matching the selected filters.
                </td>
              </tr>
            ) : (
              supplierGroups.map((grp) => {
                const isOpen = Boolean(expandedApSuppliers[grp.key]);
                return (
                  <React.Fragment key={grp.key}>
                    <tr
                      onClick={() => toggleSupplier(grp.key)}
                      className={`cursor-pointer transition-colors ${isOpen ? 'bg-amber-50/70' : 'hover:bg-slate-50'}`}
                      title="Click to expand/collapse supplier vendor bills"
                    >
                      <td className="py-2.5 px-2 text-center text-slate-500">
                        <ChevronRight
                          size={14}
                          className={`inline-block transition-transform duration-150 ${isOpen ? 'rotate-90 text-amber-600' : ''}`}
                        />
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-bold text-slate-900">{grp.supplierName}</div>
                        {grp.maxOverdueDays > 0 && grp.totalDue > 0 && (
                          <div className="text-[10px] text-rose-600 font-semibold">Max overdue: {grp.maxOverdueDays}d</div>
                        )}
                      </td>
                      <td className="py-2.5 px-2 text-center">
                        <span className="px-2 py-0.5 rounded-full bg-slate-200/80 text-slate-700 font-mono text-[10px] font-bold">
                          {grp.bills.length}
                        </span>
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono text-emerald-700">{grp.current > 0 ? formatCurrency(grp.current) : '—'}</td>
                      <td className="py-2.5 px-2 text-right font-mono text-amber-600">{grp.days1_30 > 0 ? formatCurrency(grp.days1_30) : '—'}</td>
                      <td className="py-2.5 px-2 text-right font-mono text-amber-700">{grp.days31_60 > 0 ? formatCurrency(grp.days31_60) : '—'}</td>
                      <td className="py-2.5 px-2 text-right font-mono text-rose-600">{grp.days61_90 > 0 ? formatCurrency(grp.days61_90) : '—'}</td>
                      <td className="py-2.5 px-2 text-right font-mono font-bold text-rose-700">{grp.days90plus > 0 ? formatCurrency(grp.days90plus) : '—'}</td>
                      <td className="py-2.5 px-2 text-right font-mono text-slate-700">{formatCurrency(grp.totalGross)}</td>
                      <td className="py-2.5 px-2 text-right font-mono text-emerald-600">{grp.totalPaid > 0 ? formatCurrency(grp.totalPaid) : '—'}</td>
                      <td className="py-2.5 px-3 text-right font-mono font-black text-amber-700">{formatCurrency(grp.totalDue)}</td>
                    </tr>

                    {isOpen && (
                      <tr className="bg-slate-50/90">
                        <td colSpan={11} className="p-0">
                          <div className="px-6 py-3 border-y border-amber-200/70 bg-slate-50/90">
                            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-2">
                              Vendor Bills Breakdown — {grp.supplierName} ({grp.bills.length})
                            </div>
                            <table className="w-full text-left border-collapse text-[11px] bg-white border border-slate-200 rounded">
                              <thead>
                                <tr className="bg-slate-100/80 border-b border-slate-200 text-slate-600 uppercase text-[9.5px]">
                                  <th className="py-1.5 px-2">Bill #</th>
                                  <th className="py-1.5 px-2">Bill Date</th>
                                  <th className="py-1.5 px-2">Due Date</th>
                                  <th className="py-1.5 px-2">Inv Ref</th>
                                  <th className="py-1.5 px-2">Category</th>
                                  <th className="py-1.5 px-2">Source</th>
                                  <th className="py-1.5 px-2 text-right">Subtotal</th>
                                  <th className="py-1.5 px-2 text-right">Tax</th>
                                  <th className="py-1.5 px-2 text-right font-bold">Gross Total</th>
                                  <th className="py-1.5 px-2 text-right text-emerald-700">Paid</th>
                                  <th className="py-1.5 px-2 text-right font-bold text-amber-700">Balance Due</th>
                                  <th className="py-1.5 px-2 text-center">Aging</th>
                                  <th className="py-1.5 px-2 text-center">Status</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {grp.bills.map((r: any) => (
                                  <tr key={r.id} className="hover:bg-amber-50/30">
                                    <td className="py-1.5 px-2 font-mono font-bold text-slate-900">{r.displayNo}</td>
                                    <td className="py-1.5 px-2 font-mono text-slate-600 whitespace-nowrap">{r.date ? r.date.slice(0, 10) : '-'}</td>
                                    <td className="py-1.5 px-2 font-mono whitespace-nowrap">
                                      <span className={r.isOverdue ? 'text-rose-600 font-bold' : 'text-slate-600'}>
                                        {r.dueDate ? r.dueDate.slice(0, 10) : '-'}
                                      </span>
                                    </td>
                                    <td className="py-1.5 px-2 font-mono text-slate-600">{r.invoiceNo || '—'}</td>
                                    <td className="py-1.5 px-2 text-slate-600">{r.billCategory || 'General'}</td>
                                    <td className="py-1.5 px-2">
                                      <span className={`px-1.5 py-0.5 rounded text-[9.5px] font-semibold ${r.grnId || r.poId ? 'bg-blue-100 text-blue-700' : 'bg-amber-100 text-amber-700'}`}>
                                        {r.billSource}
                                      </span>
                                    </td>
                                    <td className="py-1.5 px-2 text-right font-mono">{formatCurrency(r.subtotal || 0)}</td>
                                    <td className="py-1.5 px-2 text-right font-mono text-slate-600">{r.taxAmount > 0 ? formatCurrency(r.taxAmount) : '—'}</td>
                                    <td className="py-1.5 px-2 text-right font-mono font-bold text-slate-900">{formatCurrency(r.totalAmount)}</td>
                                    <td className="py-1.5 px-2 text-right font-mono text-emerald-700">{formatCurrency(r.paidAmount)}</td>
                                    <td className="py-1.5 px-2 text-right font-mono font-bold text-amber-700">{formatCurrency(r.balanceDue)}</td>
                                    <td className="py-1.5 px-2 text-center text-[10px] font-semibold whitespace-nowrap">
                                      <span className={`px-1.5 py-0.5 rounded ${
                                        r.agingBucket === 'Current' ? 'bg-emerald-100 text-emerald-800' :
                                        r.agingBucket === '1-30 Days' ? 'bg-amber-100 text-amber-800' :
                                        'bg-rose-100 text-rose-800 font-bold'
                                      }`}>
                                        {r.agingBucket}{r.overdueDays > 0 ? ` (${r.overdueDays}d)` : ''}
                                      </span>
                                    </td>
                                    <td className="py-1.5 px-2 text-center uppercase text-[9px] font-bold">
                                      <span className={`px-1.5 py-0.5 rounded ${
                                        r.balanceDue <= 0 ? 'bg-emerald-100 text-emerald-800' :
                                        r.paidAmount > 0 ? 'bg-amber-100 text-amber-800' : 'bg-rose-100 text-rose-800'
                                      }`}>
                                        {r.balanceDue <= 0 ? 'Paid' : r.paidAmount > 0 ? 'Partial' : 'Unpaid'}
                                      </span>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })
            )}

            {supplierGroups.length > 0 && apData?.summary && (
              <tr className="bg-slate-100 font-black border-t-2 border-slate-400 text-slate-900">
                <td className="py-2.5 px-2" colSpan={2}>
                  TOTAL SUMMARY ({supplierGroups.length} Suppliers)
                </td>
                <td className="py-2.5 px-2 text-center font-mono">{apRows.length}</td>
                <td className="py-2.5 px-2 text-right font-mono text-emerald-700">{formatCurrency(apData.summary.agingBuckets?.current || 0)}</td>
                <td className="py-2.5 px-2 text-right font-mono text-amber-600">{formatCurrency(apData.summary.agingBuckets?.days1_30 || 0)}</td>
                <td className="py-2.5 px-2 text-right font-mono text-amber-700">{formatCurrency(apData.summary.agingBuckets?.days31_60 || 0)}</td>
                <td className="py-2.5 px-2 text-right font-mono text-rose-600">{formatCurrency(apData.summary.agingBuckets?.days61_90 || 0)}</td>
                <td className="py-2.5 px-2 text-right font-mono text-rose-700">{formatCurrency(apData.summary.agingBuckets?.days90plus || 0)}</td>
                <td className="py-2.5 px-2 text-right font-mono">{formatCurrency(apData.summary.totalGross)}</td>
                <td className="py-2.5 px-2 text-right font-mono text-emerald-700">{formatCurrency(apData.summary.totalPaid)}</td>
                <td className="py-2.5 px-3 text-right font-mono font-black text-amber-700 text-sm">{formatCurrency(apData.summary.totalDue)}</td>
              </tr>
            )}
          </tbody>
        </table>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4 animate-fade-in w-full pb-12">
      {/* Top Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-theme-subtle">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-black text-primary tracking-tight">Executive & Financial Reports</h1>
            <Badge variant="outline" className="text-[10px] uppercase font-bold border-rex-500/40 text-rex-600 bg-rex-500/10">
              QuickBooks Suite
            </Badge>
          </div>
          <p className="text-xs text-muted mt-1">
            Real-time multi-dimensional reporting: Invoice-wise tax breakdown, AR aging, cashbook movement, and IRD compliance.
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2 flex-wrap">
          <Button
            variant="ghost"
            size="sm"
            icon={Printer}
            onClick={() => window.print()}
            className="border border-theme-subtle text-secondary"
          >
            Print
          </Button>

          <Button
            variant="ghost"
            size="sm"
            icon={FileSpreadsheet}
            onClick={exportToExcel}
            className="border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 font-semibold"
          >
            Export Excel (.xlsx)
          </Button>

          <Button
            variant="primary"
            size="sm"
            icon={Download}
            onClick={exportToPdf}
            className="bg-rex-600 hover:bg-rex-700 font-semibold"
          >
            Export PDF
          </Button>
        </div>
      </div>

      {/* Report Type Selector (Combo Box) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-theme">
        <div className="flex items-center gap-3">
          <label className="text-xs font-bold uppercase tracking-wider text-muted shrink-0">
            Report Type:
          </label>
          <select
            value={activeTab}
            onChange={e => setActiveTab(e.target.value as MainTab)}
            className="text-xs sm:text-sm font-bold bg-surface border border-theme rounded-lg px-3.5 py-2 text-primary outline-none focus:ring-2 focus:ring-rex-500/40 focus:border-rex-500 min-w-[260px] sm:min-w-[320px] shadow-sm cursor-pointer"
          >
            <optgroup label="Sales &amp; Tax Registers">
              <option value="invoices">Invoice Sales &amp; Tax Register</option>
              <option value="unpaid">Customer Aging (AR)</option>
              <option value="tax">Tax Liability (RAMIS)</option>
            </optgroup>
            <optgroup label="Purchasing &amp; Payables Reports">
              <option value="po_payments">PO Value &amp; Payments Tracking</option>
              <option value="vendor_bills">Vendor Bills &amp; Aging (AP)</option>
              <option value="purchasing_payments">Supplier Payments &amp; Vouchers</option>
              <option value="supplier_summary">Supplier-wise Purchasing Summary</option>
              <option value="grn_reconciliation">GRN vs Vendor Bill Reconciliation</option>
            </optgroup>
            <optgroup label="Cashbook &amp; Ledger">
              <option value="cashbook">Daily Cashbook Movement</option>
              <option value="account_ledger">Account Ledger (COA)</option>
            </optgroup>
            <optgroup label="Financial Statements">
              <option value="pnl">Profit &amp; Loss Statement</option>
              <option value="bs">Balance Sheet</option>
              <option value="tb">Trial Balance</option>
            </optgroup>
          </select>
        </div>
      </div>

      {/* QuickBooks-Style Dynamic Filter Bar */}
      {['invoices', 'unpaid', 'vendor_bills', 'po_payments', 'purchasing_payments', 'supplier_summary', 'grn_reconciliation', 'cashbook', 'tax', 'account_ledger', 'pnl', 'bs', 'tb', 'exp'].includes(activeTab) && (
        <GlassCard className="p-4 space-y-3">
          {/* Top Row: Quick Preset Buttons */}
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-xs font-semibold text-muted mr-1 flex items-center gap-1">
                <Calendar size={13} /> Quick Presets:
              </span>
              <button
                onClick={() => applyDatePreset('since_nov1')}
                className={`px-2.5 py-1 text-xs rounded-md font-semibold border transition-colors ${
                  startDate === '2026-11-01'
                    ? 'bg-rex-500/20 text-rex-700 dark:text-rex-300 border-rex-500/40'
                    : 'bg-surface border-theme text-secondary hover:bg-surface-secondary'
                }`}
              >
                ⚡ Since Nov 1
              </button>
              <button
                onClick={() => applyDatePreset('since_oct1')}
                className={`px-2.5 py-1 text-xs rounded-md font-semibold border transition-colors ${
                  startDate === '2026-10-01'
                    ? 'bg-rex-500/20 text-rex-700 dark:text-rex-300 border-rex-500/40'
                    : 'bg-surface border-theme text-secondary hover:bg-surface-secondary'
                }`}
              >
                ⚡ Since Oct 1
              </button>
              <button
                onClick={() => applyDatePreset('this_month')}
                className="px-2.5 py-1 text-xs rounded-md font-medium border bg-surface border-theme text-secondary hover:bg-surface-secondary"
              >
                This Month
              </button>
              <button
                onClick={() => applyDatePreset('last_month')}
                className="px-2.5 py-1 text-xs rounded-md font-medium border bg-surface border-theme text-secondary hover:bg-surface-secondary"
              >
                Last Month
              </button>
              <button
                onClick={() => applyDatePreset('today')}
                className="px-2.5 py-1 text-xs rounded-md font-medium border bg-surface border-theme text-secondary hover:bg-surface-secondary"
              >
                Today
              </button>
              <button
                onClick={() => applyDatePreset('all_time')}
                className="px-2.5 py-1 text-xs rounded-md font-medium border bg-surface border-theme text-secondary hover:bg-surface-secondary"
              >
                All Time
              </button>
            </div>

            {/* Cashbook view switcher */}
            {activeTab === 'cashbook' && (
              <div className="flex items-center gap-1 bg-surface border border-theme rounded-lg p-0.5">
                <button
                  onClick={() => setCashbookView('by_account')}
                  className={`px-2.5 py-1 text-xs rounded font-semibold transition-colors ${
                    cashbookView === 'by_account' ? 'bg-amber-500 text-white' : 'text-muted hover:text-secondary'
                  }`}
                >
                  By Target Chart of Account
                </button>
                <button
                  onClick={() => setCashbookView('detailed')}
                  className={`px-2.5 py-1 text-xs rounded font-semibold transition-colors ${
                    cashbookView === 'detailed' ? 'bg-amber-500 text-white' : 'text-muted hover:text-secondary'
                  }`}
                >
                  Detailed Transaction Ledger
                </button>
              </div>
            )}
          </div>

          {/* Bottom Row: Detailed Pickers */}
          <div className="flex items-center gap-3 flex-wrap pt-2 border-t border-theme">
            {/* Start Date */}
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted font-medium">From:</span>
              <input
                type="date"
                value={startDate}
                onChange={e => setStartDate(e.target.value)}
                className="text-xs bg-surface border border-theme rounded-lg px-2.5 py-1.5 text-primary font-medium outline-none focus:ring-1 focus:ring-rex-500"
              />
            </div>

            {/* End Date */}
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted font-medium">To:</span>
              <input
                type="date"
                value={endDate}
                onChange={e => setEndDate(e.target.value)}
                className="text-xs bg-surface border border-theme rounded-lg px-2.5 py-1.5 text-primary font-medium outline-none focus:ring-1 focus:ring-rex-500"
              />
            </div>

            {/* Account Ledger: Chart of Accounts Autocomplete */}
            {activeTab === 'account_ledger' && (
              <div className="flex-1 min-w-[280px] max-w-sm">
                <div className="flex items-center gap-2">
                  <div className="flex-1">
                    <AccountAutocomplete
                      value={selectedAccountId}
                      onChange={(accId) => setSelectedAccountId(accId)}
                      placeholder="Autocomplete: Type code or name..."
                      showClear={true}
                    />
                  </div>
                  {selectedAccountId && (
                    <button
                      type="button"
                      onClick={() => setSelectedAccountId('')}
                      className="px-2 py-1 text-xs rounded bg-surface2 border border-theme-subtle text-secondary hover:text-primary transition-colors whitespace-nowrap"
                      title="Clear account filter and view all accounts"
                    >
                      All Accounts
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Customer filter */}
            {['invoices', 'unpaid', 'tax'].includes(activeTab) && (
              <div className="flex items-center gap-1.5 min-w-[200px] max-w-[240px]">
                <span className="text-xs text-muted font-medium shrink-0">Customer:</span>
                <div className="flex-1">
                  <CustomerAutocomplete
                    value={customerId === 'all' ? '' : customerId}
                    onChange={(cId) => setCustomerId(cId || 'all')}
                    customers={customers}
                    placeholder="All Customers..."
                    showClear={true}
                    className="text-xs"
                  />
                </div>
              </div>
            )}

            {/* Status filter (only on all invoices tab) */}
            {activeTab === 'invoices' && (
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted font-medium">Status:</span>
                <select
                  value={statusFilter}
                  onChange={e => setStatusFilter(e.target.value)}
                  className="text-xs bg-surface border border-theme rounded-lg px-3 py-1.5 text-primary font-medium outline-none focus:ring-1 focus:ring-rex-500"
                >
                  <option value="all">All Statuses</option>
                  <option value="unpaid">Unpaid / Pending</option>
                  <option value="paid">Paid</option>
                  <option value="partial">Partially Paid</option>
                </select>
              </div>
            )}

            {/* Purchasing Reports Filters */}
            {['po_payments', 'purchasing_payments', 'supplier_summary', 'grn_reconciliation'].includes(activeTab) && (
              <>
                <div className="flex items-center gap-1.5 min-w-[200px] max-w-[240px]">
                  <span className="text-xs text-muted font-medium shrink-0">Supplier:</span>
                  <div className="flex-1">
                    <SupplierAutocomplete
                      value={supplierId === 'all' ? '' : supplierId}
                      onChange={(sId) => setSupplierId(sId || 'all')}
                      suppliers={suppliers}
                      placeholder="All Suppliers..."
                      showClear={true}
                      className="text-xs"
                    />
                  </div>
                </div>
                {activeTab === 'po_payments' && (
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted font-medium">Payment Status:</span>
                    <select
                      value={statusFilter}
                      onChange={e => setStatusFilter(e.target.value)}
                      className="text-xs bg-surface border border-theme rounded-lg px-2.5 py-1.5 text-primary font-medium outline-none focus:ring-1 focus:ring-rex-500"
                    >
                      <option value="all">All POs</option>
                      <option value="unpaid">Unpaid (0%)</option>
                      <option value="partial">Partially Paid</option>
                      <option value="paid">Fully Paid (100%)</option>
                    </select>
                  </div>
                )}
                {activeTab === 'purchasing_payments' && (
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted font-medium">Method:</span>
                    <select
                      value={statusFilter}
                      onChange={e => setStatusFilter(e.target.value)}
                      className="text-xs bg-surface border border-theme rounded-lg px-2.5 py-1.5 text-primary font-medium outline-none focus:ring-1 focus:ring-rex-500"
                    >
                      <option value="all">All Methods</option>
                      <option value="Cash">Cash</option>
                      <option value="Bank Transfer">Bank Transfer</option>
                      <option value="Cheque">Cheque</option>
                    </select>
                  </div>
                )}
                {activeTab === 'grn_reconciliation' && (
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted font-medium">Billing:</span>
                    <select
                      value={statusFilter}
                      onChange={e => setStatusFilter(e.target.value)}
                      className="text-xs bg-surface border border-theme rounded-lg px-2.5 py-1.5 text-primary font-medium outline-none focus:ring-1 focus:ring-rex-500"
                    >
                      <option value="all">All GRNs</option>
                      <option value="unbilled">Unbilled GRNs Only</option>
                      <option value="billed">Billed GRNs Only</option>
                    </select>
                  </div>
                )}
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted font-medium">VAT:</span>
                  <select
                    value={billVatFilter}
                    onChange={e => setBillVatFilter(e.target.value as 'all' | 'with_vat' | 'without_vat')}
                    className="text-xs bg-surface border border-theme rounded-lg px-2.5 py-1.5 text-primary font-medium outline-none focus:ring-1 focus:ring-rex-500"
                  >
                    <option value="all">All (VAT + Non-VAT)</option>
                    <option value="with_vat">With VAT Only</option>
                    <option value="without_vat">Without VAT Only</option>
                  </select>
                </div>

              </>
            )}

            {/* Vendor Bills Filters */}
            {activeTab === 'vendor_bills' && (
              <>
                <div className="flex items-center gap-1.5 min-w-[200px] max-w-[240px]">
                  <span className="text-xs text-muted font-medium shrink-0">Vendor:</span>
                  <div className="flex-1">
                    <SupplierAutocomplete
                      value={supplierId === 'all' ? '' : supplierId}
                      onChange={(sId) => setSupplierId(sId || 'all')}
                      suppliers={suppliers}
                      placeholder="All Vendors..."
                      showClear={true}
                      className="text-xs"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted font-medium">Category:</span>
                  <select
                    value={billCategory}
                    onChange={e => setBillCategory(e.target.value)}
                    className="text-xs bg-surface border border-theme rounded-lg px-2.5 py-1.5 text-primary font-medium outline-none focus:ring-1 focus:ring-rex-500 max-w-[150px]"
                  >
                    <option value="all">All Categories</option>
                    <option value="Raw Material / Inventory">Raw Material</option>
                    <option value="Electricity / CEB">Electricity (CEB)</option>
                    <option value="Water Utility">Water (NWSDB)</option>
                    <option value="Telephone & Internet">Telecom & Internet</option>
                    <option value="Rent & Lease">Rent & Lease</option>
                    <option value="Machining & Subcontract">Subcontract</option>
                    <option value="Machine Maintenance">Maintenance</option>
                    <option value="Fuel & Transport">Fuel & Transport</option>
                    <option value="General Operating Expense">General Expense</option>
                  </select>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted font-medium">Source:</span>
                  <select
                    value={billSource}
                    onChange={e => setBillSource(e.target.value)}
                    className="text-xs bg-surface border border-theme rounded-lg px-2.5 py-1.5 text-primary font-medium outline-none focus:ring-1 focus:ring-rex-500"
                  >
                    <option value="all">All Sources</option>
                    <option value="grn">GRN / PO Linked</option>
                    <option value="manual">Direct Operating Bills</option>
                  </select>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted font-medium">Status:</span>
                  <select
                    value={statusFilter}
                    onChange={e => setStatusFilter(e.target.value)}
                    className="text-xs bg-surface border border-theme rounded-lg px-2.5 py-1.5 text-primary font-medium outline-none focus:ring-1 focus:ring-rex-500"
                  >
                    <option value="all">All Statuses</option>
                    <option value="unpaid">Unpaid Only</option>
                    <option value="partial">Partially Paid</option>
                    <option value="paid">Fully Settled</option>
                    <option value="overdue">Overdue Only</option>
                  </select>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted font-medium">VAT:</span>
                  <select
                    value={billVatFilter}
                    onChange={e => setBillVatFilter(e.target.value as 'all' | 'with_vat' | 'without_vat')}
                    className="text-xs bg-surface border border-theme rounded-lg px-2.5 py-1.5 text-primary font-medium outline-none focus:ring-1 focus:ring-rex-500"
                  >
                    <option value="all">All (VAT + Non-VAT)</option>
                    <option value="with_vat">With VAT Only</option>
                    <option value="without_vat">Without VAT Only</option>
                  </select>
                </div>

              </>
            )}

            {/* Aging Bucket Filter (both AR Aging & AP Aging) */}
            {['unpaid', 'vendor_bills'].includes(activeTab) && (
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted font-medium">Aging:</span>
                <select
                  value={agingBucket}
                  onChange={e => setAgingBucket(e.target.value)}
                  className="text-xs bg-surface border border-theme rounded-lg px-2.5 py-1.5 text-primary font-medium outline-none focus:ring-1 focus:ring-rex-500"
                >
                  <option value="all">All Aging</option>
                  <option value="current">Current (Not Due)</option>
                  <option value="1-30">1-30 Days</option>
                  <option value="31-60">31-60 Days</option>
                  <option value="61-90">61-90 Days</option>
                  <option value="90plus">90+ Days (Critical)</option>
                </select>
              </div>
            )}

            {/* Search Input */}
            <div className="relative ml-auto">
              <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" />
              <input
                type="text"
                placeholder={activeTab === 'account_ledger' ? "Search entry, ref, party..." : "Search report..."}
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="pl-8 pr-3 py-1.5 text-xs bg-surface border border-theme rounded-lg text-primary outline-none focus:ring-1 focus:ring-rex-500 w-52 sm:w-64"
              />
            </div>
          </div>
        </GlassCard>
      )}

      {/* KPI Metric Summary Cards */}
      {['invoices', 'unpaid', 'tax'].includes(activeTab) && reportData?.summary && (
        <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
          <GlassCard className="p-3 border-l-4 border-l-blue-500">
            <span className="text-[10px] uppercase font-bold text-muted block">Invoices Count</span>
            <div className="text-lg font-black text-primary mt-1">{reportData.summary.totalCount}</div>
            <span className="text-[10px] text-muted block mt-0.5">Transactions</span>
          </GlassCard>

          <GlassCard className="p-3 border-l-4 border-l-slate-500">
            <span className="text-[10px] uppercase font-bold text-muted block">Net Taxable Subtotal</span>
            <div className="text-lg font-black text-primary mt-1">{formatCurrency(reportData.summary.totalSubtotal)}</div>
            <span className="text-[10px] text-muted block mt-0.5">Before Tax</span>
          </GlassCard>

          <GlassCard className="p-3 border-l-4 border-l-amber-500">
            <span className="text-[10px] uppercase font-bold text-amber-600 dark:text-amber-400 block">Total SSCL (2.56%)</span>
            <div className="text-lg font-black text-amber-600 dark:text-amber-400 mt-1">{formatCurrency(reportData.summary.totalSscl)}</div>
            <span className="text-[10px] text-muted block mt-0.5">Social Security Levy</span>
          </GlassCard>

          <GlassCard className="p-3 border-l-4 border-l-emerald-500">
            <span className="text-[10px] uppercase font-bold text-emerald-600 dark:text-emerald-400 block">Total VAT (18%)</span>
            <div className="text-lg font-black text-emerald-600 dark:text-emerald-400 mt-1">{formatCurrency(reportData.summary.totalVat)}</div>
            <span className="text-[10px] text-muted block mt-0.5">Value Added Tax</span>
          </GlassCard>

          <GlassCard className="p-3 border-l-4 border-l-purple-500">
            <span className="text-[10px] uppercase font-bold text-purple-600 dark:text-purple-400 block">Gross Revenue</span>
            <div className="text-lg font-black text-primary mt-1">{formatCurrency(reportData.summary.totalGross)}</div>
            <span className="text-[10px] text-muted block mt-0.5">Total Invoiced</span>
          </GlassCard>

          <GlassCard className="p-3 border-l-4 border-l-rose-500 bg-rose-500/5">
            <span className="text-[10px] uppercase font-bold text-rose-600 dark:text-rose-400 block">Outstanding Balance Due</span>
            <div className="text-lg font-black text-rose-600 dark:text-rose-400 mt-1">{formatCurrency(reportData.summary.totalBalanceDue)}</div>
            <span className="text-[10px] text-muted block mt-0.5">Pending Collection</span>
          </GlassCard>
        </div>
      )}

      {/* PO Payments KPI Cards */}
      {activeTab === 'po_payments' && reportData?.summary && (
        <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
          <GlassCard className="p-3 border-l-4 border-l-blue-500">
            <span className="text-[10px] uppercase font-bold text-muted block">Total POs</span>
            <div className="text-lg font-black text-primary mt-1">{reportData.summary.totalPOs}</div>
            <span className="text-[10px] text-muted block mt-0.5">Active Orders</span>
          </GlassCard>
          <GlassCard className="p-3 border-l-4 border-l-indigo-500">
            <span className="text-[10px] uppercase font-bold text-indigo-600 block">Total PO Value</span>
            <div className="text-lg font-black text-primary mt-1">{formatCurrency(reportData.summary.totalPoValue)}</div>
            <span className="text-[10px] text-muted block mt-0.5">Committed (LKR)</span>
          </GlassCard>
          <GlassCard className="p-3 border-l-4 border-l-amber-500">
            <span className="text-[10px] uppercase font-bold text-amber-600 block">Advance Paid</span>
            <div className="text-lg font-black text-amber-600 mt-1">{formatCurrency(reportData.summary.totalAdvancePaid)}</div>
            <span className="text-[10px] text-muted block mt-0.5">PO Advances</span>
          </GlassCard>
          <GlassCard className="p-3 border-l-4 border-l-teal-500">
            <span className="text-[10px] uppercase font-bold text-teal-600 block">Bill Cash Paid</span>
            <div className="text-lg font-black text-teal-600 mt-1">{formatCurrency(reportData.summary.totalBillCashPaid)}</div>
            <span className="text-[10px] text-muted block mt-0.5">Post-Bill Settlements</span>
          </GlassCard>
          <GlassCard className="p-3 border-l-4 border-l-emerald-500">
            <span className="text-[10px] uppercase font-bold text-emerald-600 block">Total Paid on POs</span>
            <div className="text-lg font-black text-emerald-600 mt-1">{formatCurrency(reportData.summary.totalPaid)}</div>
            <span className="text-[10px] text-muted block mt-0.5">Advance + Settlements</span>
          </GlassCard>
          <GlassCard className="p-3 border-l-4 border-l-rose-500 bg-rose-500/5">
            <span className="text-[10px] uppercase font-bold text-rose-600 block">Remaining PO Balance</span>
            <div className="text-lg font-black text-rose-600 mt-1">{formatCurrency(reportData.summary.totalRemaining)}</div>
            <span className="text-[10px] text-muted block mt-0.5">Unbilled: {formatCurrency(reportData.summary.totalUnbilled)}</span>
          </GlassCard>
        </div>
      )}

      {/* Supplier Payments & Vouchers KPI Cards */}
      {activeTab === 'purchasing_payments' && reportData?.summary && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          <GlassCard className="p-3 border-l-4 border-l-blue-500">
            <span className="text-[10px] uppercase font-bold text-muted block">Total Vouchers</span>
            <div className="text-lg font-black text-primary mt-1">{reportData.summary.totalVouchers}</div>
            <span className="text-[10px] text-muted block mt-0.5">Supplier Payments</span>
          </GlassCard>
          <GlassCard className="p-3 border-l-4 border-l-emerald-500">
            <span className="text-[10px] uppercase font-bold text-emerald-600 block">Total Paid Out</span>
            <div className="text-lg font-black text-emerald-600 mt-1">{formatCurrency(reportData.summary.totalPaid)}</div>
            <span className="text-[10px] text-muted block mt-0.5">All Methods</span>
          </GlassCard>
          <GlassCard className="p-3 border-l-4 border-l-amber-500">
            <span className="text-[10px] uppercase font-bold text-amber-600 block">PO Advances</span>
            <div className="text-lg font-black text-amber-600 mt-1">{formatCurrency(reportData.summary.totalAdvances)}</div>
            <span className="text-[10px] text-muted block mt-0.5">Prepayments</span>
          </GlassCard>
          <GlassCard className="p-3 border-l-4 border-l-indigo-500">
            <span className="text-[10px] uppercase font-bold text-indigo-600 block">Bill Settlements</span>
            <div className="text-lg font-black text-indigo-600 mt-1">{formatCurrency(reportData.summary.totalBillSettlements)}</div>
            <span className="text-[10px] text-muted block mt-0.5">Against Bills</span>
          </GlassCard>
          <GlassCard className="p-3 border-l-4 border-l-rose-500 bg-rose-500/5">
            <span className="text-[10px] uppercase font-bold text-rose-600 block">Pending Cheques</span>
            <div className="text-lg font-black text-rose-600 mt-1">{formatCurrency(reportData.summary.pendingCheques)}</div>
            <span className="text-[10px] text-muted block mt-0.5">Total Cheques: {formatCurrency(reportData.summary.totalCheques)}</span>
          </GlassCard>
        </div>
      )}

      {/* Supplier-wise Purchasing Summary KPI Cards */}
      {activeTab === 'supplier_summary' && reportData?.summary && (
        <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
          <GlassCard className="p-3 border-l-4 border-l-blue-500">
            <span className="text-[10px] uppercase font-bold text-muted block">Active Suppliers</span>
            <div className="text-lg font-black text-primary mt-1">{reportData.summary.totalSuppliers}</div>
            <span className="text-[10px] text-muted block mt-0.5">With POs / Bills</span>
          </GlassCard>
          <GlassCard className="p-3 border-l-4 border-l-indigo-500">
            <span className="text-[10px] uppercase font-bold text-indigo-600 block">Total PO Value</span>
            <div className="text-lg font-black text-primary mt-1">{formatCurrency(reportData.summary.totalPoValue)}</div>
            <span className="text-[10px] text-muted block mt-0.5">Ordered</span>
          </GlassCard>
          <GlassCard className="p-3 border-l-4 border-l-purple-500">
            <span className="text-[10px] uppercase font-bold text-purple-600 block">Total Billed</span>
            <div className="text-lg font-black text-purple-600 mt-1">{formatCurrency(reportData.summary.totalBilled)}</div>
            <span className="text-[10px] text-muted block mt-0.5">Vendor Bills</span>
          </GlassCard>
          <GlassCard className="p-3 border-l-4 border-l-amber-500">
            <span className="text-[10px] uppercase font-bold text-amber-600 block">Advance Paid</span>
            <div className="text-lg font-black text-amber-600 mt-1">{formatCurrency(reportData.summary.totalAdvancePaid)}</div>
            <span className="text-[10px] text-muted block mt-0.5">PO Advances</span>
          </GlassCard>
          <GlassCard className="p-3 border-l-4 border-l-emerald-500">
            <span className="text-[10px] uppercase font-bold text-emerald-600 block">Total Paid</span>
            <div className="text-lg font-black text-emerald-600 mt-1">{formatCurrency(reportData.summary.totalPaid)}</div>
            <span className="text-[10px] text-muted block mt-0.5">Settled to Date</span>
          </GlassCard>
          <GlassCard className="p-3 border-l-4 border-l-rose-500 bg-rose-500/5">
            <span className="text-[10px] uppercase font-bold text-rose-600 block">Net AP Balance Due</span>
            <div className="text-lg font-black text-rose-600 mt-1">{formatCurrency(reportData.summary.totalApDue)}</div>
            <span className="text-[10px] text-muted block mt-0.5">Unpaid Vendor Bills</span>
          </GlassCard>
        </div>
      )}

      {/* GRN Reconciliation KPI Cards */}
      {activeTab === 'grn_reconciliation' && reportData?.summary && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          <GlassCard className="p-3 border-l-4 border-l-blue-500">
            <span className="text-[10px] uppercase font-bold text-muted block">Total GRNs</span>
            <div className="text-lg font-black text-primary mt-1">{reportData.summary.totalGrns}</div>
            <span className="text-[10px] text-muted block mt-0.5">Unbilled: {reportData.summary.unbilledCount}</span>
          </GlassCard>
          <GlassCard className="p-3 border-l-4 border-l-indigo-500">
            <span className="text-[10px] uppercase font-bold text-indigo-600 block">Total GRN Value</span>
            <div className="text-lg font-black text-primary mt-1">{formatCurrency(reportData.summary.totalGrnValue)}</div>
            <span className="text-[10px] text-muted block mt-0.5">Goods Received</span>
          </GlassCard>
          <GlassCard className="p-3 border-l-4 border-l-emerald-500">
            <span className="text-[10px] uppercase font-bold text-emerald-600 block">Matched Billed Value</span>
            <div className="text-lg font-black text-emerald-600 mt-1">{formatCurrency(reportData.summary.totalBilledValue)}</div>
            <span className="text-[10px] text-muted block mt-0.5">Invoiced by Vendors</span>
          </GlassCard>
          <GlassCard className="p-3 border-l-4 border-l-amber-500 bg-amber-500/5">
            <span className="text-[10px] uppercase font-bold text-amber-600 block">Unbilled GRN Liability</span>
            <div className="text-lg font-black text-amber-600 mt-1">{formatCurrency(reportData.summary.totalUnbilledGrnValue)}</div>
            <span className="text-[10px] text-muted block mt-0.5">Received, No Bill Yet</span>
          </GlassCard>
          <GlassCard className="p-3 border-l-4 border-l-rose-500">
            <span className="text-[10px] uppercase font-bold text-rose-600 block">Net Price Variance</span>
            <div className="text-lg font-black text-rose-600 mt-1">{formatCurrency(reportData.summary.totalVariance)}</div>
            <span className="text-[10px] text-muted block mt-0.5">Bill Sub − GRN Value</span>
          </GlassCard>
        </div>
      )}

      {/* Vendor Bills AP KPI Cards */}
      {activeTab === 'vendor_bills' && reportData?.summary && (
        <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
          <GlassCard className="p-3 border-l-4 border-l-amber-500">
            <span className="text-[10px] uppercase font-bold text-muted block">Vendor Bills</span>
            <div className="text-lg font-black text-primary mt-1">{reportData.summary.totalBills}</div>
            <span className="text-[10px] text-muted block mt-0.5">Total Invoices</span>
          </GlassCard>

          <GlassCard className="p-3 border-l-4 border-l-slate-500">
            <span className="text-[10px] uppercase font-bold text-muted block">Net Taxable Subtotal</span>
            <div className="text-lg font-black text-primary mt-1">{formatCurrency(reportData.summary.totalSubtotal || (reportData.summary.totalGross - (reportData.summary.totalTax || 0)))}</div>
            <span className="text-[10px] text-muted block mt-0.5">Before Tax</span>
          </GlassCard>

          <GlassCard className="p-3 border-l-4 border-l-emerald-500">
            <span className="text-[10px] uppercase font-bold text-emerald-600 block">Input VAT (18%)</span>
            <div className="text-lg font-black text-emerald-600 mt-1">{formatCurrency(reportData.summary.totalVat || 0)}</div>
            <span className="text-[10px] text-muted block mt-0.5">Claimable Tax</span>
          </GlassCard>

          <GlassCard className="p-3 border-l-4 border-l-blue-500">
            <span className="text-[10px] uppercase font-bold text-blue-600 block">Gross Invoiced Value</span>
            <div className="text-lg font-black text-blue-600 mt-1">{formatCurrency(reportData.summary.totalGross)}</div>
            <span className="text-[10px] text-muted block mt-0.5">Purchases & Expenses</span>
          </GlassCard>

          <GlassCard className="p-3 border-l-4 border-l-amber-600 bg-amber-500/5">
            <span className="text-[10px] uppercase font-bold text-amber-600 block">Total Accounts Payable</span>
            <div className="text-lg font-black text-amber-600 mt-1">{formatCurrency(reportData.summary.totalDue)}</div>
            <span className="text-[10px] text-muted block mt-0.5">Balance Due to Vendors</span>
          </GlassCard>

          <GlassCard className="p-3 border-l-4 border-l-rose-500 bg-rose-500/5">
            <span className="text-[10px] uppercase font-bold text-rose-600 block">Total Overdue (AP)</span>
            <div className="text-lg font-black text-rose-600 mt-1">{formatCurrency(reportData.summary.totalOverdue)}</div>
            <span className="text-[10px] text-muted block mt-0.5">Past Due Date</span>
          </GlassCard>
        </div>
      )}

      {/* Vendor Bills VAT vs Non-VAT Split Summary */}
      {activeTab === 'vendor_bills' && vendorBillVatBreakdown && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 print:hidden">
          <div
            onClick={() => setBillVatFilter(billVatFilter === 'with_vat' ? 'all' : 'with_vat')}
            className={`cursor-pointer transition-all rounded-xl border p-3.5 ${
              billVatFilter === 'with_vat'
                ? 'border-emerald-500 bg-emerald-500/10 ring-1 ring-emerald-500/40'
                : 'border-theme-subtle bg-surface hover:border-emerald-500/50'
            }`}
            title="Click to filter With VAT Bills only"
          >
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                  Supplier Bills WITH VAT ({vendorBillVatBreakdown.withVat.count})
                </span>
              </div>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold">
                {billVatFilter === 'with_vat' ? 'Filtered ✓' : 'Click to Filter'}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div>
                <span className="text-[10px] text-muted block">Net Subtotal</span>
                <span className="font-mono font-bold text-primary">{formatCurrency(vendorBillVatBreakdown.withVat.subtotal)}</span>
              </div>
              <div>
                <span className="text-[10px] text-emerald-600 font-semibold block">VAT Amount</span>
                <span className="font-mono font-black text-emerald-600">{formatCurrency(vendorBillVatBreakdown.withVat.vat)}</span>
              </div>
              <div className="text-right">
                <span className="text-[10px] text-muted block">Gross Total</span>
                <span className="font-mono font-black text-primary">{formatCurrency(vendorBillVatBreakdown.withVat.gross)}</span>
              </div>
            </div>
          </div>

          <div
            onClick={() => setBillVatFilter(billVatFilter === 'without_vat' ? 'all' : 'without_vat')}
            className={`cursor-pointer transition-all rounded-xl border p-3.5 ${
              billVatFilter === 'without_vat'
                ? 'border-blue-500 bg-blue-500/10 ring-1 ring-blue-500/40'
                : 'border-theme-subtle bg-surface hover:border-blue-500/50'
            }`}
            title="Click to filter Without VAT Bills only"
          >
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-blue-500" />
                <span className="text-xs font-bold uppercase tracking-wider text-blue-700 dark:text-blue-400">
                  Supplier Bills WITHOUT VAT ({vendorBillVatBreakdown.withoutVat.count})
                </span>
              </div>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-blue-500/15 text-blue-700 dark:text-blue-300 font-bold">
                {billVatFilter === 'without_vat' ? 'Filtered ✓' : 'Click to Filter'}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div>
                <span className="text-[10px] text-muted block">Total Amount</span>
                <span className="font-mono font-bold text-primary">{formatCurrency(vendorBillVatBreakdown.withoutVat.gross)}</span>
              </div>
              <div>
                <span className="text-[10px] text-muted block">Paid</span>
                <span className="font-mono font-semibold text-emerald-600">{formatCurrency(vendorBillVatBreakdown.withoutVat.paid)}</span>
              </div>
              <div className="text-right">
                <span className="text-[10px] text-amber-600 font-semibold block">Balance Due</span>
                <span className="font-mono font-black text-amber-600">{formatCurrency(vendorBillVatBreakdown.withoutVat.due)}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Cashbook KPI Cards */}
      {activeTab === 'cashbook' && reportData?.summary && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          <GlassCard className="p-3 border-l-4 border-l-blue-500">
            <span className="text-[10px] uppercase font-bold text-muted block">Opening Balance</span>
            <div className="text-lg font-black text-primary mt-1">{formatCurrency(reportData.summary.openingBalance)}</div>
            <span className="text-[10px] text-muted block mt-0.5">Prior to {startDate || 'all'}</span>
          </GlassCard>

          <GlassCard className="p-3 border-l-4 border-l-emerald-500">
            <span className="text-[10px] uppercase font-bold text-emerald-600 dark:text-emerald-400 block">Total Cash In</span>
            <div className="text-lg font-black text-emerald-600 dark:text-emerald-400 mt-1">+{formatCurrency(reportData.summary.totalCashIn)}</div>
            <span className="text-[10px] text-muted block mt-0.5">Receipts</span>
          </GlassCard>

          <GlassCard className="p-3 border-l-4 border-l-rose-500">
            <span className="text-[10px] uppercase font-bold text-rose-600 dark:text-rose-400 block">Total Cash Out</span>
            <div className="text-lg font-black text-rose-600 dark:text-rose-400 mt-1">-{formatCurrency(reportData.summary.totalCashOut)}</div>
            <span className="text-[10px] text-muted block mt-0.5">Payments</span>
          </GlassCard>

          <GlassCard className="p-3 border-l-4 border-l-amber-500">
            <span className="text-[10px] uppercase font-bold text-muted block">Net Cash Movement</span>
            <div className={`text-lg font-black mt-1 ${reportData.summary.netMovement >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
              {reportData.summary.netMovement >= 0 ? '+' : ''}{formatCurrency(reportData.summary.netMovement)}
            </div>
            <span className="text-[10px] text-muted block mt-0.5">Net Period Change</span>
          </GlassCard>

          <GlassCard className="p-3 border-l-4 border-l-rex-600 bg-rex-500/5">
            <span className="text-[10px] uppercase font-bold text-rex-700 dark:text-rex-300 block">Closing Balance</span>
            <div className="text-lg font-black text-primary mt-1">{formatCurrency(reportData.summary.closingBalance)}</div>
            <span className="text-[10px] text-muted block mt-0.5">As of {endDate || todayStr}</span>
          </GlassCard>
        </div>
      )}

      {/* Account Ledger KPI Cards */}
      {activeTab === 'account_ledger' && accountLedgerData && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          {accountLedgerData.mode === 'single' ? (
            <>
              <GlassCard className="p-3 border-l-4 border-l-amber-500">
                <span className="text-[10px] uppercase font-bold text-muted block">Opening Balance</span>
                <div className="text-lg font-black text-primary mt-1">{formatCurrency(accountLedgerData.openingBalance)}</div>
                <span className="text-[10px] text-muted block mt-0.5">B/F Prior to {startDate || 'all'}</span>
              </GlassCard>

              <GlassCard className="p-3 border-l-4 border-l-emerald-500">
                <span className="text-[10px] uppercase font-bold text-emerald-600 dark:text-emerald-400 block">Total Period Debit</span>
                <div className="text-lg font-black text-emerald-600 dark:text-emerald-400 mt-1">+{formatCurrency(accountLedgerData.totalDebit)}</div>
                <span className="text-[10px] text-muted block mt-0.5">Debit Inflows / Increases</span>
              </GlassCard>

              <GlassCard className="p-3 border-l-4 border-l-rose-500">
                <span className="text-[10px] uppercase font-bold text-rose-600 dark:text-rose-400 block">Total Period Credit</span>
                <div className="text-lg font-black text-rose-600 dark:text-rose-400 mt-1">-{formatCurrency(accountLedgerData.totalCredit)}</div>
                <span className="text-[10px] text-muted block mt-0.5">Credit Outflows / Reductions</span>
              </GlassCard>

              <GlassCard className="p-3 border-l-4 border-l-purple-500">
                <span className="text-[10px] uppercase font-bold text-muted block">Net Movement</span>
                <div className={`text-lg font-black mt-1 ${accountLedgerData.netMovement >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                  {accountLedgerData.netMovement >= 0 ? '+' : ''}{formatCurrency(accountLedgerData.netMovement)}
                </div>
                <span className="text-[10px] text-muted block mt-0.5">Period Net Change</span>
              </GlassCard>

              <GlassCard className="p-3 border-l-4 border-l-indigo-600 bg-indigo-500/5">
                <span className="text-[10px] uppercase font-bold text-indigo-700 dark:text-indigo-300 block">Closing Balance</span>
                <div className="text-lg font-black text-indigo-600 dark:text-indigo-400 mt-1">{formatCurrency(accountLedgerData.closingBalance)}</div>
                <span className="text-[10px] text-muted block mt-0.5">C/F As of {endDate || todayStr}</span>
              </GlassCard>
            </>
          ) : (
            <>
              <GlassCard className="p-3 border-l-4 border-l-indigo-500">
                <span className="text-[10px] uppercase font-bold text-muted block">Total Accounts</span>
                <div className="text-lg font-black text-primary mt-1">{accountLedgerData.accounts?.length || 0}</div>
                <span className="text-[10px] text-muted block mt-0.5">Chart of Accounts</span>
              </GlassCard>

              <GlassCard className="p-3 border-l-4 border-l-blue-500">
                <span className="text-[10px] uppercase font-bold text-muted block">Period Transactions</span>
                <div className="text-lg font-black text-primary mt-1">{accountLedgerData.grandTotals?.totalTx || 0}</div>
                <span className="text-[10px] text-muted block mt-0.5">Journal Postings</span>
              </GlassCard>

              <GlassCard className="p-3 border-l-4 border-l-emerald-500">
                <span className="text-[10px] uppercase font-bold text-emerald-600 dark:text-emerald-400 block">Total Period Debits</span>
                <div className="text-lg font-black text-emerald-600 dark:text-emerald-400 mt-1">{formatCurrency(accountLedgerData.grandTotals?.totalDebit || 0)}</div>
                <span className="text-[10px] text-muted block mt-0.5">Across All Accounts</span>
              </GlassCard>

              <GlassCard className="p-3 border-l-4 border-l-rose-500">
                <span className="text-[10px] uppercase font-bold text-rose-600 dark:text-rose-400 block">Total Period Credits</span>
                <div className="text-lg font-black text-rose-600 dark:text-rose-400 mt-1">{formatCurrency(accountLedgerData.grandTotals?.totalCredit || 0)}</div>
                <span className="text-[10px] text-muted block mt-0.5">Across All Accounts</span>
              </GlassCard>

              <GlassCard className="p-3 border-l-4 border-l-purple-500 bg-purple-500/5">
                <span className="text-[10px] uppercase font-bold text-purple-700 dark:text-purple-300 block">Active Date Range</span>
                <div className="text-sm font-black text-primary mt-1 font-mono">{startDate || 'Start'} to {endDate || 'Now'}</div>
                <span className="text-[10px] text-muted block mt-0.5">Period Filter</span>
              </GlassCard>
            </>
          )}
        </div>
      )}

      {/* Main Report Container (Printable and Viewable) */}
      <GlassCard className="p-0 overflow-hidden shadow-sm">
        <div id="report-print-container" className="bg-white text-slate-900 p-6 md:p-8">
          {/* Printable Executive Letterhead */}
          <div className="flex justify-between items-start border-b-2 border-slate-900 pb-4 mb-6">
            <div>
              <div className="flex items-center gap-3">
                <img src="/rex-logo.png" alt="REX" className="h-10 object-contain" onError={e => (e.currentTarget.style.display = 'none')} />
                <div>
                  <h2 className="text-xl font-black uppercase tracking-tight text-slate-900">
                    {settings?.company_name || settings?.companyName || 'REX INDUSTRIES (PVT) LTD'}
                  </h2>
                  <p className="text-[11px] text-slate-500 uppercase tracking-widest font-semibold">
                    {activeTab === 'invoices' && 'INVOICE SALES & TAX BREAKDOWN REGISTER'}
                    {activeTab === 'unpaid' && 'ACCOUNTS RECEIVABLE & UNPAID INVOICES AGING REPORT'}
                    {activeTab === 'vendor_bills' && 'ACCOUNTS PAYABLE & VENDOR BILLS AGING REGISTER'}
                    {activeTab === 'po_payments' && 'PURCHASE ORDER VALUE, ADVANCE & SETTLEMENT TRACKING REPORT'}
                    {activeTab === 'purchasing_payments' && 'SUPPLIER PAYMENT VOUCHERS & DISBURSEMENT REGISTER'}
                    {activeTab === 'supplier_summary' && 'SUPPLIER-WISE PURCHASING, PAYMENTS & PAYABLES SUMMARY'}
                    {activeTab === 'grn_reconciliation' && 'GRN VS VENDOR BILL RECONCILIATION & UNBILLED LIABILITY REPORT'}
                    {activeTab === 'cashbook' && 'DAILY CASHBOOK INFLOW & OUTFLOW ANALYSIS'}
                    {activeTab === 'tax' && 'INLAND REVENUE DEPARTMENT (RAMIS) OUTPUT TAX REPORT'}
                    {activeTab === 'account_ledger' && (accountLedgerData?.mode === 'single' ? `GENERAL LEDGER — ${accountLedgerData?.account?.code} ${accountLedgerData?.account?.name?.toUpperCase()}` : 'CHART OF ACCOUNTS — GENERAL LEDGER SUMMARY')}
                    {activeTab === 'pnl' && 'INCOME STATEMENT (PROFIT & LOSS)'}
                    {activeTab === 'bs' && 'STATEMENT OF FINANCIAL POSITION (BALANCE SHEET)'}
                    {activeTab === 'tb' && 'TRIAL BALANCE STATEMENT'}
                  </p>
                </div>
              </div>
            </div>

            <div className="text-right text-xs text-slate-600">
              <div className="font-bold text-slate-900">
                Period: {startDate ? startDate : 'Beginning'} to {endDate ? endDate : 'Current'}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">Generated: {new Date().toLocaleString()}</div>
              {customerId !== 'all' && (
                <div className="text-[11px] font-semibold text-slate-700 mt-0.5">
                  Customer: {customers.find(c => c.id === customerId)?.company || customerId}
                </div>
              )}
              {['invoices', 'unpaid', 'tax'].includes(activeTab) && filteredRows.some((r: any) => r.isConverted) && (
                <div className="inline-flex items-center gap-1.5 text-[10.5px] font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-full mt-1">
                  <span className="inline-block w-2 h-2 rounded-full bg-blue-500" />
                  Converted to LKR at today's rate
                </div>
              )}
            </div>
          </div>

          {/* Loading State */}
          {loading ? (
            <div className="py-20 text-center text-slate-400 animate-pulse text-xs font-semibold">
              Crunching financial figures & generating report...
            </div>
          ) : (
            <>
              {/* 1. INVOICE SALES & TAX REGISTER TABLE */}
              {['invoices', 'tax'].includes(activeTab) && (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-100 border-y border-slate-300 text-slate-700 uppercase text-[10px] tracking-wider">
                        <th className="py-2.5 px-2">Invoice #</th>
                        <th className="py-2.5 px-2">Date</th>
                        <th className="py-2.5 px-3">Customer / Company</th>
                        <th className="py-2.5 px-2">Customer VAT</th>
                        <th className="py-2.5 px-2">Sales Order #</th>
                        <th className="py-2.5 px-2">PO / Ref</th>
                        <th className="py-2.5 px-2 text-right">Net Subtotal</th>
                        <th className="py-2.5 px-2 text-right text-amber-700">SSCL (2.56%)</th>
                        <th className="py-2.5 px-2 text-right text-emerald-700">VAT (18%)</th>
                        <th className="py-2.5 px-2 text-right">Total Tax</th>
                        <th className="py-2.5 px-2 text-right font-bold">Total Gross</th>
                        <th className="py-2.5 px-2 text-right">Paid</th>
                        <th className="py-2.5 px-3 text-right font-bold text-rose-700">Balance Due</th>
                        <th className="py-2.5 px-2 text-center">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 text-slate-800">
                      {filteredRows.length === 0 ? (
                        <tr>
                          <td colSpan={14} className="py-12 text-center text-slate-400 font-medium">
                            No invoices match the selected date range and filter criteria.
                          </td>
                        </tr>
                      ) : (
                        filteredRows.map((r: any) => (
                          <tr key={r.id} className="hover:bg-slate-50 transition-colors">
                            <td className="py-2 px-2 font-mono font-bold text-slate-900">{r.invoiceNo}</td>
                            <td className="py-2 px-2 text-slate-600 font-mono text-[11px]">{r.date}</td>
                            <td className="py-2 px-3">
                              <div className="font-semibold text-slate-900">{r.customerName}</div>
                              {r.customerCompany && (
                                <div className="text-[10px] text-slate-500">{r.customerCompany}</div>
                              )}
                            </td>
                            <td className="py-2 px-2 font-mono text-[11px] text-slate-600">{r.customerVat || '—'}</td>
                            <td className="py-2 px-2 font-mono text-[11px] text-slate-700 font-semibold">{r.orderNo || '—'}</td>
                            <td className="py-2 px-2 font-mono text-[11px] text-slate-600">{r.poNo || '—'}</td>
                            <td className="py-2 px-2 text-right font-mono">
                              {renderReportAmount(r.subtotal, r)}
                            </td>
                            <td className="py-2 px-2 text-right font-mono text-amber-700 font-medium">
                              {renderReportAmount(r.ssclAmount, r, true)}
                            </td>
                            <td className="py-2 px-2 text-right font-mono text-emerald-700 font-medium">
                              {renderReportAmount(r.vatAmount, r, true)}
                            </td>
                            <td className="py-2 px-2 text-right font-mono text-slate-600">
                              {renderReportAmount(r.taxAmount, r, true)}
                            </td>
                            <td className="py-2 px-2 text-right font-mono font-bold text-slate-900">
                              {renderReportAmount(r.total, r)}
                            </td>
                            <td className="py-2 px-2 text-right font-mono text-emerald-600">
                              {renderReportAmount(r.paidAmount, r, true)}
                            </td>
                            <td className="py-2 px-3 text-right font-mono font-black text-rose-700">
                              {renderReportAmount(r.balanceDue, r)}
                            </td>
                            <td className="py-2 px-2 text-center">
                              <span className={`inline-block px-2 py-0.5 rounded text-[9px] font-bold uppercase ${
                                r.status === 'paid' ? 'bg-emerald-100 text-emerald-800' :
                                r.status === 'partial' ? 'bg-amber-100 text-amber-800' :
                                r.status === 'overdue' ? 'bg-rose-100 text-rose-800' :
                                'bg-slate-100 text-slate-700'
                              }`}>
                                {r.status}
                              </span>
                            </td>
                          </tr>
                        ))
                      )}

                      {/* Summary Totals Row */}
                      {filteredRows.length > 0 && reportData?.summary && (
                        <tr className="bg-slate-100 font-black border-t-2 border-slate-400 text-slate-900">
                          <td className="py-2.5 px-2" colSpan={6}>
                            TOTAL SUMMARY ({reportData.summary.totalCount} Invoices)
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono font-bold">{formatCurrency(reportData.summary.totalSubtotal)}</td>
                          <td className="py-2.5 px-2 text-right font-mono font-bold text-amber-700">{formatCurrency(reportData.summary.totalSscl)}</td>
                          <td className="py-2.5 px-2 text-right font-mono font-bold text-emerald-700">{formatCurrency(reportData.summary.totalVat)}</td>
                          <td className="py-2.5 px-2 text-right font-mono font-bold">{formatCurrency(reportData.summary.totalTax)}</td>
                          <td className="py-2.5 px-2 text-right font-mono font-black text-slate-900">{formatCurrency(reportData.summary.totalGross)}</td>
                          <td className="py-2.5 px-2 text-right font-mono font-bold text-emerald-700">{formatCurrency(reportData.summary.totalPaid)}</td>
                          <td className="py-2.5 px-3 text-right font-mono font-black text-rose-700 text-sm">{formatCurrency(reportData.summary.totalBalanceDue)}</td>
                          <td className="py-2.5 px-2 text-center">—</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}

              {/* 1.25 ACCOUNTS RECEIVABLE / CUSTOMER AGING REPORT TABLE */}
              {activeTab === 'unpaid' && renderArAgingSection(reportData, filteredRows)}

              {/* 1.5 VENDOR BILLS REGISTER / VENDOR AGING (AP) REPORT TABLE */}
              {activeTab === 'vendor_bills' && renderApAgingSection(reportData, filteredRows)}

              {/* 1.6 PO VALUE & PAYMENTS TRACKING */}
              {activeTab === 'po_payments' && (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-100 border-y border-slate-300 text-slate-700 uppercase text-[10px] tracking-wider">
                        <th className="py-2.5 px-2">PO #</th>
                        <th className="py-2.5 px-2">PO Date</th>
                        <th className="py-2.5 px-3">Supplier</th>
                        <th className="py-2.5 px-2 text-right font-bold">PO Value (LKR)</th>
                        <th className="py-2.5 px-2 text-right">GRN Value</th>
                        <th className="py-2.5 px-2 text-right">Billed Value</th>
                        <th className="py-2.5 px-2 text-right text-amber-700">Advance Paid</th>
                        <th className="py-2.5 px-2 text-right text-teal-700">Bill Cash Paid</th>
                        <th className="py-2.5 px-2 text-right font-bold text-emerald-700">Total Paid</th>
                        <th className="py-2.5 px-3 text-right font-bold text-rose-700">Remaining</th>
                        <th className="py-2.5 px-2 text-center">Paid %</th>
                        <th className="py-2.5 px-2">Linked Bills / Vouchers</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {filteredRows.length === 0 ? (
                        <tr><td colSpan={12} className="py-12 text-center text-slate-400">No purchase orders found matching filters.</td></tr>
                      ) : filteredRows.map((r: any) => (
                        <tr key={r.id} className="hover:bg-slate-50">
                          <td className="py-2 px-2 font-mono font-bold text-slate-900 whitespace-nowrap">
                            {r.poNo}
                            {r.isConverted && <span className="ml-1 text-[9px] px-1 bg-indigo-100 text-indigo-700 rounded">{r.originalCurrency}</span>}
                          </td>
                          <td className="py-2 px-2 text-slate-600 whitespace-nowrap">{r.date || '-'}</td>
                          <td className="py-2 px-3 font-semibold text-slate-800">{r.supplierName}</td>
                          <td className="py-2 px-2 text-right font-mono font-bold text-slate-900">{formatCurrency(r.totalAmount)}</td>
                          <td className="py-2 px-2 text-right font-mono text-slate-600">{formatCurrency(r.grnValue)}</td>
                          <td className="py-2 px-2 text-right font-mono text-purple-700">{formatCurrency(r.billedAmount)}</td>
                          <td className="py-2 px-2 text-right font-mono text-amber-700">{formatCurrency(r.advancePaid)}</td>
                          <td className="py-2 px-2 text-right font-mono text-teal-700">{formatCurrency(r.billCashPaid)}</td>
                          <td className="py-2 px-2 text-right font-mono font-bold text-emerald-700">{formatCurrency(r.totalPaid)}</td>
                          <td className="py-2 px-3 text-right font-mono font-black text-rose-700">{formatCurrency(r.remainingPayable)}</td>
                          <td className="py-2 px-2 text-center">
                            <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                              r.paidPct >= 99.9 ? 'bg-emerald-100 text-emerald-800' :
                              r.paidPct > 0 ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600'
                            }`}>{r.paidPct}%</span>
                          </td>
                          <td className="py-2 px-2 text-[10px] font-mono text-slate-500">
                            {r.billNos && <div>Bills: {r.billNos}</div>}
                            {r.advanceVouchers && <div>Adv: {r.advanceVouchers}</div>}
                            {!r.billNos && !r.advanceVouchers && '-'}
                          </td>
                        </tr>
                      ))}
                      {filteredRows.length > 0 && reportData?.summary && (
                        <tr className="bg-slate-100 font-black border-t-2 border-slate-400 text-slate-900">
                          <td className="py-2.5 px-2" colSpan={3}>TOTALS ({reportData.summary.totalPOs} POs)</td>
                          <td className="py-2.5 px-2 text-right font-mono">{formatCurrency(reportData.summary.totalPoValue)}</td>
                          <td className="py-2.5 px-2 text-right font-mono">{formatCurrency(reportData.summary.totalGrnValue)}</td>
                          <td className="py-2.5 px-2 text-right font-mono text-purple-700">{formatCurrency(reportData.summary.totalBilled)}</td>
                          <td className="py-2.5 px-2 text-right font-mono text-amber-700">{formatCurrency(reportData.summary.totalAdvancePaid)}</td>
                          <td className="py-2.5 px-2 text-right font-mono text-teal-700">{formatCurrency(reportData.summary.totalBillCashPaid)}</td>
                          <td className="py-2.5 px-2 text-right font-mono text-emerald-700">{formatCurrency(reportData.summary.totalPaid)}</td>
                          <td className="py-2.5 px-3 text-right font-mono text-rose-700">{formatCurrency(reportData.summary.totalRemaining)}</td>
                          <td className="py-2.5 px-2" colSpan={2}>—</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}

              {/* 1.7 SUPPLIER PAYMENTS & VOUCHERS */}
              {activeTab === 'purchasing_payments' && (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-100 border-y border-slate-300 text-slate-700 uppercase text-[10px] tracking-wider">
                        <th className="py-2.5 px-2">Voucher #</th>
                        <th className="py-2.5 px-2">Date</th>
                        <th className="py-2.5 px-3">Supplier</th>
                        <th className="py-2.5 px-2">Type</th>
                        <th className="py-2.5 px-2">PO / Bill Ref</th>
                        <th className="py-2.5 px-2">Method</th>
                        <th className="py-2.5 px-2">Cheque / Ref</th>
                        <th className="py-2.5 px-3">Description</th>
                        <th className="py-2.5 px-3 text-right font-bold">Amount Paid (LKR)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {filteredRows.length === 0 ? (
                        <tr><td colSpan={9} className="py-12 text-center text-slate-400">No supplier payment vouchers found.</td></tr>
                      ) : filteredRows.map((r: any) => (
                        <tr key={r.id} className="hover:bg-slate-50">
                          <td className="py-2 px-2 font-mono font-bold text-slate-900 whitespace-nowrap">{r.voucherNo}</td>
                          <td className="py-2 px-2 text-slate-600 whitespace-nowrap">{r.date || '-'}</td>
                          <td className="py-2 px-3 font-semibold text-slate-800">{r.supplierName}</td>
                          <td className="py-2 px-2">
                            <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${r.paymentType === 'PO Advance' ? 'bg-amber-100 text-amber-800' : 'bg-blue-100 text-blue-800'}`}>
                              {r.paymentType}
                            </span>
                          </td>
                          <td className="py-2 px-2 font-mono text-[11px] text-slate-600">
                            {[r.relatedPoId, r.relatedBillNo || r.relatedBillId].filter(Boolean).join(' / ') || '-'}
                          </td>
                          <td className="py-2 px-2 text-slate-700">{r.paymentMethod}</td>
                          <td className="py-2 px-2 font-mono text-[11px] text-slate-600">
                            {r.chequeNo ? `${r.chequeNo} (${r.chequeStatus || 'Pending'})` : (r.transactionRef || '-')}
                          </td>
                          <td className="py-2 px-3 text-slate-600 max-w-xs truncate">{r.description || '-'}</td>
                          <td className="py-2 px-3 text-right font-mono font-bold text-emerald-700">{formatCurrency(r.amount)}</td>
                        </tr>
                      ))}
                      {filteredRows.length > 0 && reportData?.summary && (
                        <tr className="bg-slate-100 font-black border-t-2 border-slate-400 text-slate-900">
                          <td className="py-2.5 px-2" colSpan={8}>TOTAL PAID ({reportData.summary.totalVouchers} Vouchers)</td>
                          <td className="py-2.5 px-3 text-right font-mono text-emerald-700">{formatCurrency(reportData.summary.totalPaid)}</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}

              {/* 1.8 SUPPLIER-WISE PURCHASING SUMMARY */}
              {activeTab === 'supplier_summary' && (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-100 border-y border-slate-300 text-slate-700 uppercase text-[10px] tracking-wider">
                        <th className="py-2.5 px-3">Supplier</th>
                        <th className="py-2.5 px-2 text-center">POs</th>
                        <th className="py-2.5 px-2 text-right font-bold">Total PO Value</th>
                        <th className="py-2.5 px-2 text-right">Total Billed</th>
                        <th className="py-2.5 px-2 text-right text-amber-700">Advance Paid</th>
                        <th className="py-2.5 px-2 text-right text-teal-700">Bill Cash Paid</th>
                        <th className="py-2.5 px-2 text-right font-bold text-emerald-700">Total Paid</th>
                        <th className="py-2.5 px-2 text-right text-slate-700">PO Remaining</th>
                        <th className="py-2.5 px-3 text-right font-bold text-rose-700">AP Balance Due</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {filteredRows.length === 0 ? (
                        <tr><td colSpan={9} className="py-12 text-center text-slate-400">No supplier purchasing activity found.</td></tr>
                      ) : filteredRows.map((r: any) => (
                        <tr key={r.id} className="hover:bg-slate-50">
                          <td className="py-2 px-3 font-bold text-slate-900">{r.supplierName}</td>
                          <td className="py-2 px-2 text-center font-mono">{r.poCount}</td>
                          <td className="py-2 px-2 text-right font-mono font-bold text-slate-900">{formatCurrency(r.totalPoValue)}</td>
                          <td className="py-2 px-2 text-right font-mono text-purple-700">{formatCurrency(r.totalBilled)}</td>
                          <td className="py-2 px-2 text-right font-mono text-amber-700">{formatCurrency(r.advancePaid)}</td>
                          <td className="py-2 px-2 text-right font-mono text-teal-700">{formatCurrency(r.billCashPaid)}</td>
                          <td className="py-2 px-2 text-right font-mono font-bold text-emerald-700">{formatCurrency(r.totalPaid)}</td>
                          <td className="py-2 px-2 text-right font-mono text-slate-700">{formatCurrency(r.poRemaining)}</td>
                          <td className="py-2 px-3 text-right font-mono font-black text-rose-700">{formatCurrency(r.apBalanceDue)}</td>
                        </tr>
                      ))}
                      {filteredRows.length > 0 && reportData?.summary && (
                        <tr className="bg-slate-100 font-black border-t-2 border-slate-400 text-slate-900">
                          <td className="py-2.5 px-3" colSpan={2}>TOTALS ({reportData.summary.totalSuppliers} Suppliers)</td>
                          <td className="py-2.5 px-2 text-right font-mono">{formatCurrency(reportData.summary.totalPoValue)}</td>
                          <td className="py-2.5 px-2 text-right font-mono text-purple-700">{formatCurrency(reportData.summary.totalBilled)}</td>
                          <td className="py-2.5 px-2 text-right font-mono text-amber-700">{formatCurrency(reportData.summary.totalAdvancePaid)}</td>
                          <td className="py-2.5 px-2 text-right font-mono">—</td>
                          <td className="py-2.5 px-2 text-right font-mono text-emerald-700">{formatCurrency(reportData.summary.totalPaid)}</td>
                          <td className="py-2.5 px-2 text-right font-mono">—</td>
                          <td className="py-2.5 px-3 text-right font-mono text-rose-700">{formatCurrency(reportData.summary.totalApDue)}</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}

              {/* 1.9 GRN VS VENDOR BILL RECONCILIATION */}
              {activeTab === 'grn_reconciliation' && (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-100 border-y border-slate-300 text-slate-700 uppercase text-[10px] tracking-wider">
                        <th className="py-2.5 px-2">GRN #</th>
                        <th className="py-2.5 px-2">Date</th>
                        <th className="py-2.5 px-2">PO #</th>
                        <th className="py-2.5 px-3">Supplier</th>
                        <th className="py-2.5 px-2 text-center">Items</th>
                        <th className="py-2.5 px-2 text-right font-bold">GRN Value</th>
                        <th className="py-2.5 px-2">Matched Bill(s)</th>
                        <th className="py-2.5 px-2 text-right">Billed Subtotal</th>
                        <th className="py-2.5 px-2 text-right font-bold">Billed Gross</th>
                        <th className="py-2.5 px-2 text-right">Price Variance</th>
                        <th className="py-2.5 px-2 text-center">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {filteredRows.length === 0 ? (
                        <tr><td colSpan={11} className="py-12 text-center text-slate-400">No GRN records found matching filters.</td></tr>
                      ) : filteredRows.map((r: any) => (
                        <tr key={r.id} className="hover:bg-slate-50">
                          <td className="py-2 px-2 font-mono font-bold text-slate-900">{r.grnNo}</td>
                          <td className="py-2 px-2 text-slate-600 whitespace-nowrap">{r.date || '-'}</td>
                          <td className="py-2 px-2 font-mono text-slate-700">{r.poNo}</td>
                          <td className="py-2 px-3 font-semibold text-slate-800">{r.supplierName}</td>
                          <td className="py-2 px-2 text-center font-mono">{r.itemCount}</td>
                          <td className="py-2 px-2 text-right font-mono font-bold text-slate-900">{formatCurrency(r.grnValue)}</td>
                          <td className="py-2 px-2 font-mono text-[11px] text-slate-600">{r.billNos || '—'}</td>
                          <td className="py-2 px-2 text-right font-mono text-slate-700">{r.isBilled ? formatCurrency(r.billedSubtotal) : '—'}</td>
                          <td className="py-2 px-2 text-right font-mono font-bold text-emerald-700">{r.isBilled ? formatCurrency(r.billedValue) : '—'}</td>
                          <td className={`py-2 px-2 text-right font-mono font-bold ${Math.abs(r.variance) > 0.01 ? 'text-rose-600' : 'text-slate-500'}`}>
                            {r.isBilled ? formatCurrency(r.variance) : '—'}
                          </td>
                          <td className="py-2 px-2 text-center">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${r.isBilled ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                              {r.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                      {filteredRows.length > 0 && reportData?.summary && (
                        <tr className="bg-slate-100 font-black border-t-2 border-slate-400 text-slate-900">
                          <td className="py-2.5 px-2" colSpan={5}>TOTALS ({reportData.summary.totalGrns} GRNs)</td>
                          <td className="py-2.5 px-2 text-right font-mono">{formatCurrency(reportData.summary.totalGrnValue)}</td>
                          <td className="py-2.5 px-2">Unbilled: {formatCurrency(reportData.summary.totalUnbilledGrnValue)}</td>
                          <td className="py-2.5 px-2 text-right font-mono">—</td>
                          <td className="py-2.5 px-2 text-right font-mono text-emerald-700">{formatCurrency(reportData.summary.totalBilledValue)}</td>
                          <td className="py-2.5 px-2 text-right font-mono text-rose-700">{formatCurrency(reportData.summary.totalVariance)}</td>
                          <td className="py-2.5 px-2 text-center">—</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}

              {/* 2. CASHBOOK ADVANCED REPORT TABLE */}
              {activeTab === 'cashbook' && (
                <div>
                  {cashbookView === 'by_account' ? (
                    <div>
                      <div className="mb-3 flex items-center justify-between">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                          Cash Flow Breakdown by Target Chart of Account
                        </h3>
                        <span className="text-xs text-slate-500">
                          Opening Balance: <strong className="text-slate-800">{formatCurrency(reportData?.summary?.openingBalance || 0)}</strong>
                        </span>
                      </div>
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-slate-100 border-y border-slate-300 text-slate-700 uppercase text-[10px]">
                            <th className="py-2.5 px-3">Account Code</th>
                            <th className="py-2.5 px-4">Chart of Account Name</th>
                            <th className="py-2.5 px-3">Account Type</th>
                            <th className="py-2.5 px-2 text-center">Tx Count</th>
                            <th className="py-2.5 px-3 text-right text-emerald-700">Cash In (Receipts)</th>
                            <th className="py-2.5 px-3 text-right text-rose-700">Cash Out (Payments)</th>
                            <th className="py-2.5 px-4 text-right font-bold">Net Movement</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {filteredAccountSummaries.length === 0 ? (
                            <tr>
                              <td colSpan={7} className="py-12 text-center text-slate-400">
                                No cashbook entries found in this period.
                              </td>
                            </tr>
                          ) : (
                            filteredAccountSummaries.map((acc: any) => (
                              <tr key={acc.accountId} className="hover:bg-slate-50">
                                <td className="py-2 px-3 font-mono font-bold text-slate-900">{acc.accountCode}</td>
                                <td className="py-2 px-4 font-semibold text-slate-800">{acc.accountName}</td>
                                <td className="py-2 px-3">
                                  <span className="inline-block px-2 py-0.5 rounded text-[10px] font-medium bg-slate-100 text-slate-700">
                                    {acc.accountType}
                                  </span>
                                </td>
                                <td className="py-2 px-2 text-center font-mono text-slate-500">{acc.transactionCount}</td>
                                <td className="py-2 px-3 text-right font-mono text-emerald-700 font-medium">
                                  {acc.totalIn > 0 ? formatCurrency(acc.totalIn) : '—'}
                                </td>
                                <td className="py-2 px-3 text-right font-mono text-rose-700 font-medium">
                                  {acc.totalOut > 0 ? formatCurrency(acc.totalOut) : '—'}
                                </td>
                                <td className={`py-2 px-4 text-right font-mono font-bold ${acc.net >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                                  {acc.net >= 0 ? '+' : ''}{formatCurrency(acc.net)}
                                </td>
                              </tr>
                            ))
                          )}
                          {filteredAccountSummaries.length > 0 && reportData?.summary && (
                            <tr className="bg-slate-100 font-black border-t-2 border-slate-400 text-slate-900">
                              <td className="py-2.5 px-3" colSpan={3}>TOTAL PERIOD MOVEMENTS</td>
                              <td className="py-2.5 px-2 text-center font-mono">{reportData.summary.totalTransactions}</td>
                              <td className="py-2.5 px-3 text-right font-mono text-emerald-700">+{formatCurrency(reportData.summary.totalCashIn)}</td>
                              <td className="py-2.5 px-3 text-right font-mono text-rose-700">-{formatCurrency(reportData.summary.totalCashOut)}</td>
                              <td className="py-2.5 px-4 text-right font-mono font-black text-sm">
                                {reportData.summary.netMovement >= 0 ? '+' : ''}{formatCurrency(reportData.summary.netMovement)}
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div>
                      {/* Detailed Line-by-Line Cashbook Ledger */}
                      <div className="mb-3 flex items-center justify-between">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                          Chronological Cashbook Ledger
                        </h3>
                        <span className="text-xs text-slate-500">
                          Opening Balance: <strong className="text-slate-800">{formatCurrency(reportData?.summary?.openingBalance || 0)}</strong>
                        </span>
                      </div>
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-slate-100 border-y border-slate-300 text-slate-700 uppercase text-[10px]">
                            <th className="py-2 px-2">Date / Time</th>
                            <th className="py-2 px-2">Voucher #</th>
                            <th className="py-2 px-3">Particulars</th>
                            <th className="py-2 px-3">Target Chart of Account</th>
                            <th className="py-2 px-2">Party / Payee</th>
                            <th className="py-2 px-2 text-right text-emerald-700">Cash In</th>
                            <th className="py-2 px-2 text-right text-rose-700">Cash Out</th>
                            <th className="py-2 px-3 text-right font-bold">Balance</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          <tr className="bg-slate-50 font-semibold text-slate-700">
                            <td className="py-2 px-2 font-mono text-slate-500">{startDate || 'Start'}</td>
                            <td className="py-2 px-2 font-mono text-slate-500">B/F</td>
                            <td className="py-2 px-3" colSpan={3}>Opening Balance Brought Forward</td>
                            <td className="py-2 px-2 text-right font-mono">—</td>
                            <td className="py-2 px-2 text-right font-mono">—</td>
                            <td className="py-2 px-3 text-right font-mono font-bold">{formatCurrency(reportData?.summary?.openingBalance || 0)}</td>
                          </tr>
                          {filteredRows.map((r: any) => (
                            <tr key={r.id} className="hover:bg-slate-50">
                              <td className="py-2 px-2 font-mono text-slate-600 text-[11px]">{r.date} {r.time}</td>
                              <td className="py-2 px-2 font-mono font-bold text-slate-900">{r.id}</td>
                              <td className="py-2 px-3 font-medium text-slate-800">{r.particulars}</td>
                              <td className="py-2 px-3 font-mono text-[11px] text-slate-700">{r.accountCode} - {r.accountName}</td>
                              <td className="py-2 px-2 text-slate-600">{r.partyName || '—'}</td>
                              <td className="py-2 px-2 text-right font-mono text-emerald-700 font-medium">
                                {r.entryType === 'IN' ? formatCurrency(r.amount) : '—'}
                              </td>
                              <td className="py-2 px-2 text-right font-mono text-rose-700 font-medium">
                                {r.entryType === 'OUT' ? formatCurrency(r.amount) : '—'}
                              </td>
                              <td className="py-2 px-3 text-right font-mono font-bold text-slate-900">
                                {formatCurrency(r.runningBalance || 0)}
                              </td>
                            </tr>
                          ))}
                          <tr className="bg-slate-100 font-black border-t-2 border-slate-400 text-slate-900">
                            <td className="py-2.5 px-2" colSpan={5}>PERIOD CLOSING BALANCE</td>
                            <td className="py-2.5 px-2 text-right font-mono text-emerald-700">+{formatCurrency(reportData?.summary?.totalCashIn || 0)}</td>
                            <td className="py-2.5 px-2 text-right font-mono text-rose-700">-{formatCurrency(reportData?.summary?.totalCashOut || 0)}</td>
                            <td className="py-2.5 px-3 text-right font-mono font-black text-sm">{formatCurrency(reportData?.summary?.closingBalance || 0)}</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* 2.5 ACCOUNT LEDGER (GENERAL LEDGER REPORT) */}
              {activeTab === 'account_ledger' && accountLedgerData && (
                <div className="space-y-4">
                  {accountLedgerData.mode === 'single' && accountLedgerData.account ? (
                    <div>
                      {/* Single Account Header info */}
                      <div className="mb-4 p-3 bg-slate-50 border border-slate-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                          <div className="w-9 h-9 rounded-lg bg-indigo-500/10 text-indigo-600 flex items-center justify-center font-bold text-xs shrink-0">
                            <BookOpen size={18} />
                          </div>
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-mono font-bold text-base text-slate-900">
                                {accountLedgerData.account.code}
                              </span>
                              <span className="font-bold text-base text-slate-900">
                                {accountLedgerData.account.name}
                              </span>
                              <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-indigo-700">
                                {accountLedgerData.account.type}
                              </span>
                              {accountLedgerData.account.subtype && (
                                <span className="text-[10px] text-slate-500">
                                  ({accountLedgerData.account.subtype})
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-3 flex-wrap">
                              <span>Normal Balance: <strong className="text-slate-700">{accountLedgerData.account.type === 'Asset' || accountLedgerData.account.type === 'Expense' ? 'Debit (Dr)' : 'Credit (Cr)'}</strong></span>
                              <span>•</span>
                              <span>Date Range: <strong className="text-slate-700">{startDate ? startDate : 'Beginning'} to {endDate ? endDate : 'Current'}</strong></span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 self-start sm:self-auto">
                          <button
                            type="button"
                            onClick={() => setSelectedAccountId('')}
                            className="text-xs px-2.5 py-1.5 rounded bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 font-semibold transition-colors flex items-center gap-1 shadow-sm"
                          >
                            <ArrowDownLeft size={13} className="rotate-45" /> View All Accounts
                          </button>
                        </div>
                      </div>

                      {/* Line-by-Line General Ledger Table */}
                      <div className="overflow-x-auto border border-slate-300 rounded-lg">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="bg-slate-100 border-b border-slate-300 text-slate-700 uppercase text-[10px]">
                              <th className="py-2.5 px-3">Date</th>
                              <th className="py-2.5 px-3">Entry / Ref #</th>
                              <th className="py-2.5 px-4">Particulars & Description</th>
                              <th className="py-2.5 px-3">Party / Counterparty</th>
                              <th className="py-2.5 px-3 text-right text-emerald-700">Debit (LKR)</th>
                              <th className="py-2.5 px-3 text-right text-rose-700">Credit (LKR)</th>
                              <th className="py-2.5 px-3 text-right font-bold">Running Balance</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {/* Opening Balance Row */}
                            <tr className="bg-amber-50/70 font-semibold text-slate-700">
                              <td className="py-2.5 px-3 font-mono text-slate-500 text-[11px]">{startDate ? `Prior to ${startDate}` : 'B/F'}</td>
                              <td className="py-2.5 px-3 font-mono font-bold text-amber-700">OPENING B/F</td>
                              <td className="py-2.5 px-4 italic text-slate-600">Balance brought forward from prior transactions</td>
                              <td className="py-2.5 px-3 text-slate-400">—</td>
                              <td className="py-2.5 px-3 text-right font-mono text-slate-400">—</td>
                              <td className="py-2.5 px-3 text-right font-mono text-slate-400">—</td>
                              <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900">
                                {formatCurrency(accountLedgerData.openingBalance || 0)}
                              </td>
                            </tr>

                            {/* Transaction Rows */}
                            {filteredLedgerLines.map((l: any, idx: number) => {
                              const d = l.date ? String(l.date).slice(0, 10) : '';
                              const ref = l.reference || l.entryId;
                              const desc = l.entryDescription || l.lineDescription || 'Journal Transaction';
                              return (
                                <tr key={l.id || idx} className="hover:bg-slate-50 transition-colors">
                                  <td className="py-2.5 px-3 font-mono text-slate-600 text-[11px]">{d}</td>
                                  <td className="py-2.5 px-3 font-mono font-bold text-slate-900">{ref}</td>
                                  <td className="py-2.5 px-4 font-medium text-slate-800">
                                    <span>{desc.replace(/\s*\(Realis?ed\)/gi, '')}</span>
                                    {/\(realis?ed\b/i.test(desc) && (
                                      <span className="ml-1.5 inline-flex items-center px-1.5 py-0.5 rounded text-[9.5px] font-bold bg-teal-100 text-teal-800 border border-teal-300">
                                        (Realised)
                                      </span>
                                    )}
                                    {l.lineDescription && l.entryDescription && l.lineDescription !== l.entryDescription && (
                                      <span className="block text-[10px] text-slate-500 font-normal mt-0.5">{l.lineDescription}</span>
                                    )}
                                    {l.chequeNo && (
                                      <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-amber-100 text-amber-800 border border-amber-300">
                                          CHQ #{l.chequeNo}
                                        </span>
                                        {l.chequeDate && (
                                          <span className="text-[9.5px] font-mono text-slate-500">
                                            Chq Date: {l.chequeDate}
                                          </span>
                                        )}
                                        {l.realizedDate && (
                                          <span className="text-[9.5px] font-mono text-emerald-700 font-semibold">
                                            Realized: {l.realizedDate}
                                          </span>
                                        )}
                                      </div>
                                    )}
                                    {l.attachmentUrl && (
                                      <button
                                        type="button"
                                        onClick={() => setPreviewAttachment({ url: l.attachmentUrl, title: l.attachmentName || ref })}
                                        className="mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9.5px] font-semibold bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 transition-colors print:hidden"
                                        title="View attached slip / document"
                                      >
                                        <Paperclip size={10} /> View Slip / Attachment
                                      </button>
                                    )}
                                  </td>
                                  <td className="py-2.5 px-3 text-slate-600">{l.partyName || (l.partyId ? `${l.partyType || 'Party'}: ${l.partyId}` : '—')}</td>
                                  <td className="py-2.5 px-3 text-right font-mono text-emerald-700 font-medium">
                                    {Number(l.debit) > 0 ? formatCurrency(l.debit) : '—'}
                                  </td>
                                  <td className="py-2.5 px-3 text-right font-mono text-rose-700 font-medium">
                                    {Number(l.credit) > 0 ? formatCurrency(l.credit) : '—'}
                                  </td>
                                  <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900">
                                    {formatCurrency(l.runningBalance || 0)}
                                  </td>
                                </tr>
                              );
                            })}

                            {filteredLedgerLines.length === 0 && (
                              <tr>
                                <td colSpan={7} className="py-8 text-center text-slate-500 italic">
                                  No journal transactions found for this account in the selected date range ({startDate || 'Start'} to {endDate || 'Now'}).
                                </td>
                              </tr>
                            )}

                            {/* Closing Totals Row */}
                            <tr className="bg-slate-100 font-black border-t-2 border-slate-400 text-slate-900">
                              <td className="py-2.5 px-3" colSpan={4}>
                                PERIOD TOTALS & CLOSING BALANCE CARRIED FORWARD (C/F)
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono text-emerald-700">
                                {formatCurrency(accountLedgerData.totalDebit || 0)}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono text-rose-700">
                                {formatCurrency(accountLedgerData.totalCredit || 0)}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono font-black text-sm text-indigo-900">
                                {formatCurrency(accountLedgerData.closingBalance || 0)}
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ) : (
                    <div>
                      {/* All Accounts Summary Mode */}
                      <div className="mb-3 flex items-center justify-between">
                        <div>
                          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                            <BookOpen size={13} className="text-indigo-600" /> Chart of Accounts Ledger Summary
                          </h3>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            Account-wise opening balance, period movements (debits & credits), and closing balances for {startDate ? startDate : 'Beginning'} to {endDate ? endDate : 'Current'}. Select any account using the autocomplete box above or click &ldquo;View Ledger&rdquo; below.
                          </p>
                        </div>
                      </div>

                      <div className="overflow-x-auto border border-slate-300 rounded-lg">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="bg-slate-100 border-b border-slate-300 text-slate-700 uppercase text-[10px]">
                              <th className="py-2.5 px-3">Code</th>
                              <th className="py-2.5 px-3">Account Name</th>
                              <th className="py-2.5 px-2.5">Type & Subtype</th>
                              <th className="py-2.5 px-3 text-right text-slate-600">Opening Balance</th>
                              <th className="py-2.5 px-3 text-right text-emerald-700">Period Debit</th>
                              <th className="py-2.5 px-3 text-right text-rose-700">Period Credit</th>
                              <th className="py-2.5 px-3 text-right text-purple-700">Net Movement</th>
                              <th className="py-2.5 px-3 text-right font-bold">Closing Balance</th>
                              <th className="py-2.5 px-3 text-center">Action</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {filteredSummaryAccounts.map((acc: any) => (
                              <tr key={acc.id} className="hover:bg-slate-50 transition-colors">
                                <td className="py-2 px-3 font-mono font-bold text-indigo-700">{acc.code}</td>
                                <td className="py-2 px-3 font-semibold text-slate-900">{acc.name}</td>
                                <td className="py-2 px-2.5">
                                  <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
                                    {acc.type}
                                  </span>
                                  {acc.subtype && <span className="text-[10px] text-slate-500 ml-1">({acc.subtype})</span>}
                                </td>
                                <td className="py-2 px-3 text-right font-mono text-slate-700 font-medium">
                                  {formatCurrency(acc.openingBalance)}
                                </td>
                                <td className="py-2 px-3 text-right font-mono text-emerald-700 font-medium">
                                  {acc.periodDebit > 0 ? formatCurrency(acc.periodDebit) : '—'}
                                </td>
                                <td className="py-2 px-3 text-right font-mono text-rose-700 font-medium">
                                  {acc.periodCredit > 0 ? formatCurrency(acc.periodCredit) : '—'}
                                </td>
                                <td className={`py-2 px-3 text-right font-mono font-semibold ${acc.periodNet >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                                  {acc.periodNet !== 0 ? (acc.periodNet > 0 ? `+${formatCurrency(acc.periodNet)}` : formatCurrency(acc.periodNet)) : '—'}
                                </td>
                                <td className="py-2 px-3 text-right font-mono font-bold text-slate-900">
                                  {formatCurrency(acc.closingBalance)}
                                </td>
                                <td className="py-2 px-3 text-center">
                                  <button
                                    type="button"
                                    onClick={() => setSelectedAccountId(acc.id)}
                                    className="px-2.5 py-1 rounded text-[11px] font-bold bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 transition-colors inline-flex items-center gap-1"
                                  >
                                    View Ledger <ArrowRight size={11} />
                                  </button>
                                </td>
                              </tr>
                            ))}
                            {filteredSummaryAccounts.length === 0 && (
                              <tr>
                                <td colSpan={9} className="py-8 text-center text-slate-500 italic">
                                  No accounts found matching search criteria.
                                </td>
                              </tr>
                            )}
                            <tr className="bg-slate-100 font-black border-t-2 border-slate-400 text-slate-900">
                              <td className="py-2.5 px-3" colSpan={3}>GRAND TOTALS</td>
                              <td className="py-2.5 px-3 text-right font-mono">
                                {formatCurrency(accountLedgerData.grandTotals?.totalOpening || 0)}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono text-emerald-700">
                                {formatCurrency(accountLedgerData.grandTotals?.totalDebit || 0)}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono text-rose-700">
                                {formatCurrency(accountLedgerData.grandTotals?.totalCredit || 0)}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono text-purple-700">—</td>
                              <td className="py-2.5 px-3 text-right font-mono font-black text-sm text-indigo-900">
                                {formatCurrency(accountLedgerData.grandTotals?.totalClosing || 0)}
                              </td>
                              <td className="py-2.5 px-3"></td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* 3. CORE FINANCIAL STATEMENTS (P&L, Balance Sheet, Trial Balance) */}
              {activeTab === 'pnl' && financialStatementData && (
                <div className="space-y-6">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 mb-2 border-b border-slate-300 pb-1">
                      1. Revenue & Income
                    </h3>
                    <div className="space-y-1.5">
                      {(financialStatementData.revenue || [])
                        .filter((acc: any) => !search || `${acc.code} ${acc.name}`.toLowerCase().includes(search.toLowerCase()))
                        .map((acc: any) => (
                        <div key={acc.id} className="flex justify-between items-center py-1 border-b border-dashed border-slate-200 text-xs">
                          <span className="font-medium text-slate-800">{acc.code} - {acc.name}</span>
                          <span className="font-mono font-bold text-slate-900">{formatCurrency(acc.balance)}</span>
                        </div>
                      ))}
                      <div className="flex justify-between items-center py-2 font-black border-t-2 border-slate-400 text-slate-900 text-sm">
                        <span>Total Revenue</span>
                        <span className="font-mono">{formatCurrency(financialStatementData.totalRevenue)}</span>
                      </div>
                    </div>
                  </div>

                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 mb-2 border-b border-slate-300 pb-1">
                      2. Operating Expenses
                    </h3>
                    <div className="space-y-1.5">
                      {(financialStatementData.expenses || [])
                        .filter((acc: any) => !search || `${acc.code} ${acc.name}`.toLowerCase().includes(search.toLowerCase()))
                        .map((acc: any) => (
                        <div key={acc.id} className="flex justify-between items-center py-1 border-b border-dashed border-slate-200 text-xs">
                          <span className="font-medium text-slate-800">{acc.code} - {acc.name}</span>
                          <span className="font-mono font-bold text-slate-900">{formatCurrency(acc.balance)}</span>
                        </div>
                      ))}
                      <div className="flex justify-between items-center py-2 font-black border-t-2 border-slate-400 text-slate-900 text-sm">
                        <span>Total Expenses</span>
                        <span className="font-mono text-rose-700">-{formatCurrency(financialStatementData.totalExpense)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex justify-between items-center p-3 bg-slate-100 rounded-lg border-2 border-slate-900 font-black text-base text-slate-900">
                    <span>NET PROFIT / (LOSS)</span>
                    <span className={`font-mono ${financialStatementData.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                      {formatCurrency(financialStatementData.netProfit)}
                    </span>
                  </div>
                </div>
              )}

              {activeTab === 'bs' && financialStatementData && (
                <div className="space-y-6">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 mb-2 border-b border-slate-300 pb-1">
                      Assets
                    </h3>
                    {(financialStatementData.assets || [])
                      .filter((acc: any) => !search || `${acc.code} ${acc.name}`.toLowerCase().includes(search.toLowerCase()))
                      .map((acc: any) => (
                      <div key={acc.id} className="flex justify-between items-center py-1 border-b border-dashed border-slate-200 text-xs">
                        <span className="font-medium text-slate-800">{acc.code} - {acc.name}</span>
                        <span className="font-mono font-bold">{formatCurrency(acc.balance)}</span>
                      </div>
                    ))}
                    <div className="flex justify-between items-center py-2 font-black border-t-2 border-slate-400 text-slate-900 text-sm">
                      <span>Total Assets</span>
                      <span className="font-mono">{formatCurrency(financialStatementData.totalAssets)}</span>
                    </div>
                  </div>

                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 mb-2 border-b border-slate-300 pb-1">
                      Liabilities & Equity
                    </h3>
                    <div className="flex justify-between items-center py-1 border-b border-dashed border-slate-200 text-xs">
                      <span className="font-medium text-slate-800">Total Liabilities</span>
                      <span className="font-mono font-bold">{formatCurrency(financialStatementData.totalLiabilities)}</span>
                    </div>
                    <div className="flex justify-between items-center py-1 border-b border-dashed border-slate-200 text-xs">
                      <span className="font-medium text-slate-800">Total Equity (Including Retained Earnings)</span>
                      <span className="font-mono font-bold">{formatCurrency(financialStatementData.totalEquity)}</span>
                    </div>
                    <div className="flex justify-between items-center py-2 font-black border-t-2 border-slate-400 text-slate-900 text-sm">
                      <span>Total Liabilities & Equity</span>
                      <span className="font-mono">{formatCurrency(financialStatementData.totalLiabilities + financialStatementData.totalEquity)}</span>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'tb' && financialStatementData && (
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-100 border-y border-slate-300 text-slate-700 uppercase text-[10px]">
                      <th className="py-2 px-3">Account Code</th>
                      <th className="py-2 px-4">Account Name</th>
                      <th className="py-2 px-3 text-right">Debit Balance</th>
                      <th className="py-2 px-3 text-right">Credit Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {(financialStatementData.accounts || [])
                      .filter((acc: any) => !search || `${acc.code} ${acc.name}`.toLowerCase().includes(search.toLowerCase()))
                      .map((acc: any) => (
                      <tr key={acc.id} className="hover:bg-slate-50">
                        <td className="py-2 px-3 font-mono font-bold text-slate-900">{acc.code}</td>
                        <td className="py-2 px-4 text-slate-800">{acc.name}</td>
                        <td className="py-2 px-3 text-right font-mono">{acc.debit > 0 ? formatCurrency(acc.debit) : '—'}</td>
                        <td className="py-2 px-3 text-right font-mono">{acc.credit > 0 ? formatCurrency(acc.credit) : '—'}</td>
                      </tr>
                    ))}
                    <tr className="bg-slate-100 font-black border-t-2 border-slate-400 text-slate-900">
                      <td className="py-2.5 px-3" colSpan={2}>TRIAL BALANCE TOTAL</td>
                      <td className="py-2.5 px-3 text-right font-mono">{formatCurrency(financialStatementData.totalDebit)}</td>
                      <td className="py-2.5 px-3 text-right font-mono">{formatCurrency(financialStatementData.totalCredit)}</td>
                    </tr>
                  </tbody>
                </table>
              )}
            </>
          )}

          {/* Verification & Sign-off Block */}
          <div className="grid grid-cols-3 gap-8 mt-12 pt-6 border-t border-slate-300 text-center text-xs text-slate-600">
            <div>
              <div className="border-b border-slate-400 h-8 mb-1" />
              <span className="font-semibold text-slate-800">Finance Executive</span>
              <p className="text-[10px] text-slate-400 mt-0.5">Prepared By</p>
            </div>
            <div>
              <div className="border-b border-slate-400 h-8 mb-1" />
              <span className="font-semibold text-slate-800">Head of Finance / Accountant</span>
              <p className="text-[10px] text-slate-400 mt-0.5">Checked & Verified</p>
            </div>
            <div>
              <div className="border-b border-slate-400 h-8 mb-1" />
              <span className="font-semibold text-slate-800">Managing Director</span>
              <p className="text-[10px] text-slate-400 mt-0.5">Authorized & Approved</p>
            </div>
          </div>
        </div>
      </GlassCard>

      <AttachmentPreviewModal
        isOpen={!!previewAttachment}
        onClose={() => setPreviewAttachment(null)}
        url={previewAttachment?.url || ''}
        title={previewAttachment?.title}
      />

      {/* Customer Outstanding Statement Modal (Portal with White Blur Backdrop & Official Report Template) */}
      {outstandingModalCustomer && createPortal(
        <div
          className="fixed inset-0 z-[99999] bg-white/75 backdrop-blur-md flex items-center justify-center p-4 sm:p-6"
          onClick={() => setOutstandingModalCustomer(null)}
        >
          <div
            className="bg-white text-slate-900 rounded-xl shadow-2xl border border-slate-200 w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 py-3.5 border-b border-slate-200 bg-slate-50/90 shrink-0">
              <div className="flex items-center gap-3">
                <img src="/rex-logo.png" alt="REX" className="h-7 object-contain" onError={e => (e.currentTarget.style.display = 'none')} />
                <div>
                  <h3 className="text-sm font-black uppercase tracking-tight text-slate-900">
                    Customer Outstanding Statement — {outstandingModalCustomer.customerName}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {outstandingModalCustomer.invoices.length} Unpaid Invoice(s) · Balance Due: {formatCurrency(outstandingModalCustomer.totalBalanceDue)}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const wb = XLSX.utils.book_new();
                    const rows = outstandingModalCustomer.invoices.map((r: any, idx: number) => ({
                      '#': idx + 1,
                      'Invoice #': r.invoiceNo,
                      'Date': r.date ? r.date.slice(0, 10) : '',
                      'Due Date': r.dueDate ? r.dueDate.slice(0, 10) : '',
                      'PO / Ref': r.poNo || '',
                      'Gross Total (LKR)': r.total,
                      'Paid (LKR)': r.paidAmount,
                      'Balance Due (LKR)': r.balanceDue,
                      'Aging': r.agingBucket,
                      'Days Overdue': r.daysOverdue || 0
                    }));
                    const ws = XLSX.utils.json_to_sheet(rows);
                    XLSX.utils.book_append_sheet(wb, ws, 'Customer_Outstanding');
                    XLSX.writeFile(wb, `Outstanding_${outstandingModalCustomer.customerName.replace(/[^a-zA-Z0-9]+/g, '_')}.xlsx`);
                  }}
                  className="px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <FileSpreadsheet size={13} /> Export Excel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const el = document.getElementById('customer-outstanding-print-area');
                    if (el) {
                      html2pdf().from(el).set({
                        margin: 8,
                        filename: `Outstanding_${outstandingModalCustomer.customerName.replace(/[^a-zA-Z0-9]+/g, '_')}.pdf`,
                        image: { type: 'jpeg', quality: 0.98 },
                        html2canvas: { scale: 2, useCORS: true, scrollX: 0, scrollY: 0, backgroundColor: '#ffffff' },
                        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
                      }).save();
                    }
                  }}
                  className="px-3 py-1.5 rounded bg-rex-600 hover:bg-rex-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Download size={13} /> Export PDF
                </button>
                <button
                  type="button"
                  onClick={() => setOutstandingModalCustomer(null)}
                  className="px-3 py-1.5 rounded border border-slate-300 text-slate-600 hover:bg-slate-100 text-xs font-bold cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>

            <div className="overflow-y-auto flex-1 bg-white">
            <div id="customer-outstanding-print-area" className="p-8 space-y-5 bg-white">
              {/* Official Report Template Header with Logo */}
              <div className="flex items-start justify-between border-b-2 border-slate-800 pb-4">
                <div className="flex items-center gap-4">
                  <img src="/rex-logo.png" alt="REX" className="h-12 object-contain" onError={e => (e.currentTarget.style.display = 'none')} />
                  <div>
                    <h2 className="text-xl font-black uppercase tracking-tight text-slate-900">
                      {(settings as any)?.company_name || (settings as any)?.companyName || 'REX INDUSTRIES (PVT) LTD'}
                    </h2>
                    <p className="text-[11px] text-slate-500 uppercase tracking-widest font-semibold mt-0.5">
                      STATEMENT OF ACCOUNT — CUSTOMER OUTSTANDING REPORT
                    </p>
                  </div>
                </div>
                <div className="text-right text-xs text-slate-600">
                  <div className="font-black text-slate-900 text-sm">{outstandingModalCustomer.customerName}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">As of: {new Date().toISOString().slice(0, 10)}</div>
                  <div className="text-[11px] text-slate-500">Generated: {new Date().toLocaleString()}</div>
                </div>
              </div>

              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5 text-xs">
                <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded">
                  <div className="text-[10px] font-bold text-emerald-700 uppercase">Current</div>
                  <div className="font-mono font-bold text-emerald-900 mt-0.5">{formatCurrency(outstandingModalCustomer.current)}</div>
                </div>
                <div className="p-2.5 bg-amber-50 border border-amber-200 rounded">
                  <div className="text-[10px] font-bold text-amber-700 uppercase">1-30 Days</div>
                  <div className="font-mono font-bold text-amber-900 mt-0.5">{formatCurrency(outstandingModalCustomer.days1_30)}</div>
                </div>
                <div className="p-2.5 bg-amber-50 border border-amber-300 rounded">
                  <div className="text-[10px] font-bold text-amber-800 uppercase">31-60 Days</div>
                  <div className="font-mono font-bold text-amber-900 mt-0.5">{formatCurrency(outstandingModalCustomer.days31_60)}</div>
                </div>
                <div className="p-2.5 bg-rose-50 border border-rose-200 rounded">
                  <div className="text-[10px] font-bold text-rose-700 uppercase">61-90 Days</div>
                  <div className="font-mono font-bold text-rose-900 mt-0.5">{formatCurrency(outstandingModalCustomer.days61_90)}</div>
                </div>
                <div className="p-2.5 bg-rose-100 border border-rose-300 rounded">
                  <div className="text-[10px] font-bold text-rose-800 uppercase">90+ Days</div>
                  <div className="font-mono font-black text-rose-900 mt-0.5">{formatCurrency(outstandingModalCustomer.days90plus)}</div>
                </div>
                <div className="p-2.5 bg-slate-900 text-white rounded">
                  <div className="text-[10px] font-bold text-slate-300 uppercase">Total Due</div>
                  <div className="font-mono font-black text-rose-300 mt-0.5">{formatCurrency(outstandingModalCustomer.totalBalanceDue)}</div>
                </div>
              </div>

              <table className="w-full text-left border-collapse text-xs border border-slate-200">
                <thead>
                  <tr className="bg-slate-100 border-b border-slate-300 text-slate-700 uppercase text-[10px]">
                    <th className="py-2.5 px-2">Invoice #</th>
                    <th className="py-2.5 px-2">Inv Date</th>
                    <th className="py-2.5 px-2">Due Date</th>
                    <th className="py-2.5 px-2">PO / Ref</th>
                    <th className="py-2.5 px-2 text-right">Gross Total</th>
                    <th className="py-2.5 px-2 text-right text-emerald-700">Paid</th>
                    <th className="py-2.5 px-2 text-right font-bold text-rose-700">Balance Due</th>
                    <th className="py-2.5 px-2 text-center">Aging</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {outstandingModalCustomer.invoices.map((r: any) => (
                    <tr key={r.id}>
                      <td className="py-2 px-2 font-mono font-bold text-slate-900">{r.invoiceNo}</td>
                      <td className="py-2 px-2 font-mono text-slate-600">{r.date ? r.date.slice(0, 10) : '—'}</td>
                      <td className="py-2 px-2 font-mono text-slate-600">{r.dueDate ? r.dueDate.slice(0, 10) : '—'}</td>
                      <td className="py-2 px-2 font-mono text-slate-600">{r.poNo || '—'}</td>
                      <td className="py-2 px-2 text-right font-mono">{renderReportAmount(r.total, r)}</td>
                      <td className="py-2 px-2 text-right font-mono text-emerald-600">{renderReportAmount(r.paidAmount, r, true)}</td>
                      <td className="py-2 px-2 text-right font-mono font-bold text-rose-700">{renderReportAmount(r.balanceDue, r)}</td>
                      <td className="py-2 px-2 text-center text-[10px] font-semibold">
                        {r.agingBucket}{r.daysOverdue > 0 ? ` (${r.daysOverdue}d)` : ''}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-slate-100 font-black border-t-2 border-slate-400">
                    <td className="py-2.5 px-2" colSpan={4}>TOTAL ({outstandingModalCustomer.invoices.length} Invoices)</td>
                    <td className="py-2.5 px-2 text-right font-mono">{formatCurrency(outstandingModalCustomer.totalGross)}</td>
                    <td className="py-2.5 px-2 text-right font-mono text-emerald-700">{formatCurrency(outstandingModalCustomer.totalPaid)}</td>
                    <td className="py-2.5 px-2 text-right font-mono text-rose-700">{formatCurrency(outstandingModalCustomer.totalBalanceDue)}</td>
                    <td></td>
                  </tr>
                </tbody>
              </table>

              <div className="grid grid-cols-3 gap-8 mt-10 pt-6 border-t border-slate-300 text-center text-xs text-slate-600">
                <div>
                  <div className="border-b border-slate-400 h-8 mb-1" />
                  <span className="font-semibold text-slate-800">Finance Executive</span>
                  <p className="text-[10px] text-slate-400 mt-0.5">Prepared By</p>
                </div>
                <div>
                  <div className="border-b border-slate-400 h-8 mb-1" />
                  <span className="font-semibold text-slate-800">Head of Finance / Accountant</span>
                  <p className="text-[10px] text-slate-400 mt-0.5">Checked &amp; Verified</p>
                </div>
                <div>
                  <div className="border-b border-slate-400 h-8 mb-1" />
                  <span className="font-semibold text-slate-800">Authorized Signatory</span>
                  <p className="text-[10px] text-slate-400 mt-0.5">Approved</p>
                </div>
              </div>
            </div>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};
