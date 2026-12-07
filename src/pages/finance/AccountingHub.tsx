import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Download, Upload, FileSpreadsheet, Plus, Filter, Settings2, Trash2, BookOpen, TrendingUp, TrendingDown, X, Receipt, CheckCircle, ChevronDown, ChevronUp, ChevronRight, Edit2, Wallet, RefreshCw, Paperclip } from 'lucide-react';
import { AttachmentPreviewModal } from '@/components/finance/AttachmentPreviewModal';
import { GlassCard } from '@/components/ui/GlassCard';
import { Button } from '@/components/ui/Button';
import { SearchBar } from '@/components/ui/SearchBar';
import { DataTable, Column } from '@/components/ui/DataTable';
import { Pagination } from '@/components/ui/Pagination';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { useAccounts, useTaxes, useTaxProfiles, useJournals } from '@/hooks/useFinance';
import { formatCurrency } from '@/lib/utils';
import { UsdLkrHint } from '@/components/ui/UsdLkrHint';
import { AccountModal } from './AccountModal';
import { deleteAccount, fetchAccountLedger, updateAccount } from '@/lib/api';
import { useDialog } from '@/components/ui/DialogProvider';
import { TaxManager } from '@/components/TaxManager';
import { PageHelpButton } from '@/components/help/PageHelpButton';
import { CreditDebitNotesTab } from './CreditDebitNotesTab';
import { InventoryValuationTab } from './InventoryValuationTab';
import { AccountSettingsTab } from './AccountSettingsTab';
import * as XLSX from 'xlsx';

type Tab = 'coa' | 'journals' | 'notes' | 'taxes' | 'inventory' | 'settings';

const TYPE_COLORS: Record<string, string> = {
  Asset: 'bg-blue-500',
  Liability: 'bg-rose-500',
  Equity: 'bg-purple-500',
  Revenue: 'bg-emerald-500',
  Expense: 'bg-orange-500',
};

const TYPE_BG: Record<string, string> = {
  Asset: 'bg-blue-500/10 border-blue-500/20',
  Liability: 'bg-rose-500/10 border-rose-500/20',
  Equity: 'bg-purple-500/10 border-purple-500/20',
  Revenue: 'bg-emerald-500/10 border-emerald-500/20',
  Expense: 'bg-orange-500/10 border-orange-500/20',
};

export const AccountingHub: React.FC = () => {
  const [activeTab, setActiveTab] = useState<Tab>('coa');
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState('All');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [showAddAccount, setShowAddAccount] = useState(false);
  const [editAccount, setEditAccount] = useState<any>(null);
  const [ledgerAccount, setLedgerAccount] = useState<any>(null);
  const [ledgerData, setLedgerData] = useState<any>(null);
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const [previewAttachment, setPreviewAttachment] = useState<{ url: string; title: string } | null>(null);
  const [expandedJournal, setExpandedJournal] = useState<string | null>(null);
  const [journalPage, setJournalPage] = useState(1);
  const [journalPageSize, setJournalPageSize] = useState(25);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [editTax, setEditTax] = useState<any>(null);

  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const { showConfirm, showError, toast } = useDialog();

  const { data: accounts, loading: loadingCOA, refetch: refetchCOA } = useAccounts();
  const { data: taxProfiles, loading: loadingTaxes, refetch: refetchTaxes } = useTaxProfiles();
  const { data: journals, loading: loadingJournals, refetch: refetchJournals } = useJournals();

  const loading = loadingCOA || loadingTaxes || loadingJournals;
  if (loading) return <div className="p-8 text-center text-muted animate-pulse">Loading finance data...</div>;

  let filteredCOA = accounts.filter(a => [a.code, a.name].some(v => v?.toLowerCase().includes(search.toLowerCase())));
  if (filterType !== 'All') filteredCOA = filteredCOA.filter(a => a.type === filterType);


  const hasDateFilter = Boolean(startDate || endDate);

  const filteredJournals = journals.filter((j: any) => {
    const matchesSearch = [j.id, j.reference, j.description].some(v => v?.toLowerCase().includes(search.toLowerCase()));
    if (!matchesSearch) return false;
    const jDate = String(j.date || '').slice(0, 10);
    if (startDate && jDate && jDate < startDate) return false;
    if (endDate && jDate && jDate > endDate) return false;
    return true;
  });

  const periodMovements = new Map<string, number>();
  if (hasDateFilter) {
    journals.forEach((j: any) => {
      if (j.status === 'draft') return;
      const jDate = String(j.date || '').slice(0, 10);
      if (startDate && jDate < startDate) return;
      if (endDate && jDate > endDate) return;
      const accById = new Map(accounts.map((a: any) => [String(a.id), a]));
      (j.lines || []).forEach((l: any) => {
        const a: any = accById.get(String(l.accountId));
        const isDebitNormal = !a || a.type === 'Asset' || a.type === 'Expense';
        const delta = isDebitNormal ? (Number(l.debit || 0) - Number(l.credit || 0)) : (Number(l.credit || 0) - Number(l.debit || 0));
        periodMovements.set(String(l.accountId), (periodMovements.get(String(l.accountId)) || 0) + delta);
      });
    });
  }

  const getDisplayBalance = (acc: any) => {
    if (!hasDateFilter) return Number(acc.balance || 0);
    return Math.round((periodMovements.get(String(acc.id)) || 0) * 100) / 100;
  };

  const openLedger = async (account: any, overrideStart?: string, overrideEnd?: string) => {
    const sDate = overrideStart !== undefined ? overrideStart : startDate;
    const eDate = overrideEnd !== undefined ? overrideEnd : endDate;
    setLedgerAccount(account);
    setLedgerLoading(true);
    setLedgerData(null);
    const data = await fetchAccountLedger(account.id, {
      startDate: sDate || undefined,
      endDate: eDate || undefined
    });
    setLedgerData(data);
    setLedgerLoading(false);
  };

  const getAccCurrency = (acc: any): string => {
    if (!acc) return 'LKR';
    if (String(acc.currency || '').toUpperCase() === 'USD') return 'USD';
    if (/\(USD\)|\bUSD\b/i.test(String(acc.name || '')) || acc.id === 'acc_1210' || acc.id === 'acc_2010' || acc.id === 'acc_1010') return 'USD';
    return acc.currency || 'LKR';
  };

  const getJournalCurrency = (j: any): string => {
    if (String(j?.currency || '').toUpperCase() === 'USD') return 'USD';
    const hasUsdAcc = (j?.lines || []).some((l: any) => {
      const a = accounts.find((x: any) => String(x.id) === String(l.accountId));
      return getAccCurrency(a) === 'USD';
    });
    return hasUsdAcc ? 'USD' : 'LKR';
  };

  const handleExportLedgerExcel = () => {
    if (!ledgerData || !ledgerData.account) return;
    const acct = ledgerData.account;
    const acctCur = getAccCurrency(acct);
    const lines = ledgerData.lines || [];

    const rows: any[] = [];
    rows.push({
      Date: 'Account Code:',
      Reference: acct.code,
      Description: acct.name,
      Party: '',
      Debit: 'Type:',
      Credit: acct.type,
      Balance: `Current Balance: ${formatCurrency(Number(acct.balance || 0), false, acctCur)}`
    });
    rows.push({});
    rows.push({
      Date: 'Date',
      Reference: 'Reference',
      Description: 'Description',
      Party: 'Party',
      Debit: `Debit (${acctCur})`,
      Credit: `Credit (${acctCur})`,
      Balance: `Balance (${acctCur})`
    });

    lines.forEach((l: any) => {
      rows.push({
        Date: String(l.date || '').split('T')[0],
        Reference: l.reference || l.entryId || '',
        Description: l.description || l.entryDescription || '',
        Party: l.partyName || '',
        Debit: Number(l.debit) || 0,
        Credit: Number(l.credit) || 0,
        Balance: Number(l.runningBalance) || 0
      });
    });

    rows.push({
      Date: 'Closing Balance',
      Reference: '',
      Description: '',
      Party: '',
      Debit: '',
      Credit: '',
      Balance: Number(acct.balance || 0)
    });

    const worksheet = XLSX.utils.json_to_sheet(rows, { skipHeader: true });
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Account Ledger');
    const safeName = (acct.name || 'Account').replace(/[^a-zA-Z0-9_-]/g, '_');
    XLSX.writeFile(workbook, `Ledger_${acct.code}_${safeName}.xlsx`);
  };

  const handleDownloadTemplate = () => {
    const csvContent = "Code,Name,Type,Subtype,Balance\n" +
      "1000,Commercial Bank,Asset,Bank,0\n" +
      "1500,Accounts Receivable,Asset,Current Asset,0\n" +
      "2000,Accounts Payable,Liability,Current Liability,0\n" +
      "3000,Sales Revenue,Revenue,Sales,0\n" +
      "4000,Raw Materials,Expense,Production Material,0\n" +
      "4001,Electric item,Expense,Production Material,0\n" +
      "4002,Sub Contract,Expense,Production Material,0\n" +
      "5000,Diesel for Generator,Expense,Production Overhead,0\n" +
      "5001,Electricity,Expense,Production Overhead,0\n" +
      "5002,Factory Maintenance,Expense,Production Overhead,0\n" +
      "6000,Audit & Accounting Fees,Expense,Administration,0\n" +
      "6001,Bonus,Expense,Administration,0\n" +
      "6002,Salaries & Wages,Expense,Administration,0\n" +
      "7000,Advertising,Expense,Selling & Distribution,0\n" +
      "7001,Sales Commissions,Expense,Selling & Distribution,0\n" +
      "8000,Bank Charges,Expense,Finance,0\n" +
      "9000,Exchange Gain or Loss,Expense,Non Operating,0";
    
    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Chart_of_Accounts_Template.csv';
    a.click();
    window.URL.revokeObjectURL(url);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (e) => {
      const text = e.target?.result as string;
      const lines = text.split('\n').filter(l => l.trim().length > 0);
      const headers = lines[0].split(',').map(h => h.trim().toLowerCase());
      
      const codeIdx = headers.indexOf('code');
      const nameIdx = headers.indexOf('name');
      const typeIdx = headers.indexOf('type');
      const subIdx = headers.indexOf('subtype');
      const balIdx = headers.indexOf('balance');

      if (codeIdx === -1 || nameIdx === -1 || typeIdx === -1) {
        showError('CSV must contain Code, Name, and Type columns', 'Error');
        return;
      }

      const parsedAccounts = lines.slice(1).map(line => {
        // Handle basic quotes (simplistic csv parse)
        const cols = line.split(','); 
        return {
          id: crypto.randomUUID(),
          code: cols[codeIdx]?.trim() || '',
          name: cols[nameIdx]?.trim() || '',
          type: cols[typeIdx]?.trim() || 'Expense',
          subtype: subIdx !== -1 ? cols[subIdx]?.trim() : '',
          balance: balIdx !== -1 ? parseFloat(cols[balIdx]) || 0 : 0
        };
      }).filter(a => a.code && a.name);

      if (parsedAccounts.length === 0) {
        showError('No valid accounts found in CSV', 'Error');
        return;
      }

      try {
        const res = await fetch(`${import.meta.env.VITE_API_URL || '/api'}/finance/accounts/import`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ accounts: parsedAccounts })
        });
        const data = await res.json();
        if (data.success) {
          toast(`Imported ${data.count} accounts successfully`, 'success');
          refetchCOA();
        } else {
          showError(data.error, 'Error');
        }
      } catch (err) {
        showError('Import failed', 'Error');
      }
    };
    reader.readAsText(file);
    // reset input
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const getAccountName = (id: string) => {
    const a = accounts.find((x: any) => x.id === id);
    return a ? `${a.code} - ${a.name}` : id;
  };

  const handleDelete = async (account: any) => {
    const ok = await showConfirm(
      `Are you sure you want to delete "${account.name}"? This action cannot be undone.`,
      'Delete Account?',
      { confirmLabel: 'Delete', cancelLabel: 'Cancel' }
    );
    if (!ok) return;
    const res = await deleteAccount(account.id);
    if (res.success) {
      toast(`"${account.name}" account deleted successfully.`, 'success');
      refetchCOA();
    } else {
      showError(res.error || 'Failed to delete account. Please try again.', 'Delete Failed');
    }
  };

  // GROUP COA by type for card view
  const accountTypes = ['Asset', 'Liability', 'Equity', 'Revenue', 'Expense'];
  const groupedCOA = accountTypes.reduce((acc, type) => {
    acc[type] = filteredCOA.filter(a => a.type === type);
    return acc;
  }, {} as Record<string, any[]>);



  const countLabel = activeTab === 'coa' ? `${accounts.length} accounts` : activeTab === 'journals' ? `${journals.length} journal entries` : activeTab === 'notes' ? 'Credit & Debit Notes' : activeTab === 'taxes' ? `${taxProfiles.length} tax profiles` : activeTab === 'settings' ? 'Default Account Links & Settings' : 'Inventory Valuation & Reconciliation';

  return (
    <div className="space-y-4 animate-fade-in">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-primary tracking-tight">Accounting Records</h1>
          <p className="text-sm text-muted mt-0.5">{countLabel}</p>
        </div>
        <div className="flex items-center gap-2">
          <PageHelpButton moduleId="finance-accounting" />
          <Button
            variant="ghost"
            size="sm"
            icon={RefreshCw}
            onClick={async () => {
              try {
                const { recalculateAccountBalances } = await import('@/lib/api');
                const res = await recalculateAccountBalances();
                if (res.success) {
                  toast('Account balances recalculated and synced with General Ledger!', 'success');
                  refetchCOA();
                  refetchJournals();
                } else {
                  showError(res.error || 'Failed to sync balances', 'Error');
                }
              } catch (err: any) {
                showError(err.message || 'Failed to sync balances', 'Error');
              }
            }}
            className="border border-theme-subtle text-cyan-600 dark:text-cyan-400 font-medium"
            title="Audit and recalculate all Chart of Accounts balances directly from General Ledger transactions"
          >
            Audit Balances
          </Button>
          <Button variant="ghost" size="sm" icon={Wallet} onClick={() => navigate('/finance/cashbook')} className="border border-theme-subtle text-amber-500 font-medium">Daily Cashbook</Button>
          <Button variant="ghost" size="sm" icon={Download} onClick={() => window.print()}>Export</Button>
          <Button variant="ghost" size="sm" icon={Receipt} onClick={() => navigate('/finance/income-builder')} className="border border-theme-subtle text-emerald-500">Record Income</Button>
          <Button variant="ghost" size="sm" icon={Receipt} onClick={() => navigate('/finance/expense-builder')} className="border border-theme-subtle text-red-500">Record Expense</Button>
          {activeTab === 'coa' && (
            <>
              <Button variant="ghost" size="sm" icon={FileSpreadsheet} onClick={handleDownloadTemplate} className="border border-theme-subtle text-blue-500">Template</Button>
              <input type="file" ref={fileInputRef} onChange={handleFileUpload} accept=".csv" className="hidden" />
              <Button variant="ghost" size="sm" icon={Upload} onClick={() => fileInputRef.current?.click()} className="border border-theme-subtle text-amber-500">Import CSV</Button>
              <Button variant="primary" size="sm" icon={Plus} onClick={() => { setEditAccount(null); setShowAddAccount(true); }} className="bg-rex-600 hover:bg-rex-700">Add Account</Button>
            </>
          )}
          {activeTab === 'journals' && (
            <Button variant="primary" size="sm" icon={Plus} onClick={() => navigate('/finance/journal-builder')} className="bg-rex-600 hover:bg-rex-700">New Journal Entry</Button>
          )}
        </div>
      </div>

      {/* Filters */}
      <GlassCard className="p-2 flex items-center gap-2 flex-wrap">
        <SearchBar placeholder="Search accounts, journals..." value={search} onChange={setSearch} className="w-64" />
        <div className="w-px h-6 bg-theme-subtle mx-2" />
        <span className="text-xs text-muted flex items-center gap-1.5"><Filter size={12} /> View:</span>
        {(['coa', 'journals', 'notes', 'taxes', 'inventory', 'settings'] as Tab[]).map(t => (
          <button key={t} onClick={() => setActiveTab(t)} className={`px-3 py-1.5 text-xs border transition-colors ${activeTab === t ? 'bg-rex-500/10 border-rex-500/35 text-rex-700 dark:text-rex-300 font-bold' : 'bg-surface border-theme text-secondary hover:border-rex-500/30'}`}>
            {t === 'coa' ? 'Chart of Accounts' : t === 'journals' ? 'Journals' : t === 'notes' ? 'Credit / Debit Notes' : t === 'taxes' ? 'Tax Profiles' : t === 'inventory' ? 'Inventory Valuation' : 'Account Settings'}
          </button>
        ))}
        {activeTab === 'coa' && (
          <>
            <div className="w-px h-6 bg-theme-subtle mx-2" />
            <span className="text-xs text-muted flex items-center gap-1.5"><Settings2 size={12} /> Type:</span>
            {['All', 'Asset', 'Liability', 'Equity', 'Revenue', 'Expense'].map(type => (
              <button key={type} onClick={() => setFilterType(type)} className={`px-3 py-1.5 text-xs border transition-colors ${filterType === type ? 'bg-blue-500/10 border-blue-500/35 text-blue-700 dark:text-blue-300' : 'bg-surface border-theme text-secondary hover:border-blue-500/30'}`}>
                {type}
              </button>
            ))}
          </>
        )}
        {(activeTab === 'coa' || activeTab === 'journals') && (
          <>
            <div className="w-px h-6 bg-theme-subtle mx-2" />
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[11px] font-semibold text-muted">Date:</span>
              <input
                type="date"
                value={startDate}
                onChange={e => { setStartDate(e.target.value); setJournalPage(1); }}
                className="bg-surface border border-theme-subtle rounded px-2 py-1 text-xs text-primary outline-none"
                title="From Date"
              />
              <span className="text-xs text-muted">–</span>
              <input
                type="date"
                value={endDate}
                onChange={e => { setEndDate(e.target.value); setJournalPage(1); }}
                className="bg-surface border border-theme-subtle rounded px-2 py-1 text-xs text-primary outline-none"
                title="To Date"
              />
              <button
                type="button"
                onClick={() => {
                  const now = new Date();
                  const y = now.getFullYear();
                  const m = String(now.getMonth() + 1).padStart(2, '0');
                  const lastDay = new Date(y, now.getMonth() + 1, 0).getDate();
                  setStartDate(`${y}-${m}-01`);
                  setEndDate(`${y}-${m}-${String(lastDay).padStart(2, '0')}`);
                  setJournalPage(1);
                }}
                className="px-2 py-1 text-[11px] font-semibold rounded border border-theme-subtle bg-surface hover:bg-surface2 text-secondary"
              >
                This Month
              </button>
              <button
                type="button"
                onClick={() => {
                  const now = new Date();
                  const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
                  const y = prev.getFullYear();
                  const m = String(prev.getMonth() + 1).padStart(2, '0');
                  const lastDay = new Date(y, prev.getMonth() + 1, 0).getDate();
                  setStartDate(`${y}-${m}-01`);
                  setEndDate(`${y}-${m}-${String(lastDay).padStart(2, '0')}`);
                  setJournalPage(1);
                }}
                className="px-2 py-1 text-[11px] font-semibold rounded border border-theme-subtle bg-surface hover:bg-surface2 text-secondary"
              >
                Last Month
              </button>
              {hasDateFilter && (
                <button
                  type="button"
                  onClick={() => { setStartDate(''); setEndDate(''); setJournalPage(1); }}
                  className="px-2 py-1 text-[11px] font-semibold rounded border border-rose-500/30 bg-rose-500/10 text-rose-500 hover:bg-rose-500/20"
                >
                  Clear (All)
                </button>
              )}
            </div>
          </>
        )}
      </GlassCard>

      {/* COA Card View */}
      {activeTab === 'coa' && (
        <div className="space-y-6">
          {accountTypes.map(type => {
            const accs = groupedCOA[type];
            if (accs.length === 0 && filterType !== 'All' && filterType !== type) return null;
            if (accs.length === 0) return null;
            const totalBalance = accs.reduce((s, a) => s + getDisplayBalance(a), 0);
            return (
              <div key={type}>
                {/* Type Header */}
                <div className={`flex items-center justify-between px-4 py-2 rounded-t-lg border ${TYPE_BG[type]}`}>
                  <div className="flex items-center gap-2">
                    <div className={`w-2 h-2 rounded-full ${TYPE_COLORS[type]}`} />
                    <span className="text-xs font-bold uppercase tracking-widest text-primary">{type}</span>
                    <span className="text-[10px] text-muted ml-1">({accs.length} accounts)</span>
                  </div>
                  <span className="text-xs font-bold font-mono text-primary">{formatCurrency(totalBalance)}</span>
                </div>

                {/* Account Rows by Subtype */}
                  <div className="border border-t-0 border-theme-subtle rounded-b-lg overflow-hidden bg-surface/30">
                    {(() => {
                      // Group by subtype
                      const subGroups = accs.reduce((acc, curr) => {
                        const sub = curr.subtype || curr.type;
                        if (!acc[sub]) acc[sub] = [];
                        acc[sub].push(curr);
                        return acc;
                      }, {} as Record<string, any[]>);

                      return Object.entries(subGroups).sort(([a], [b]) => a.localeCompare(b)).map(([sub, subAccs]: [string, any]) => {
                        const groupKey = `${type}-${sub}`;
                        const isCollapsed = collapsedGroups[groupKey];
                        const subTotal = (subAccs as any[]).reduce((s: number, a: any) => s + getDisplayBalance(a), 0);
                        
                        return (
                          <div key={sub} className="border-b border-theme-subtle/50 last:border-0">
                            {/* Subtype Header */}
                            <button
                              onClick={() => setCollapsedGroups(p => ({ ...p, [groupKey]: !p[groupKey] }))}
                              className="w-full flex items-center justify-between px-4 py-2.5 bg-surface hover:bg-surface2 transition-colors border-l-2 border-transparent hover:border-blue-500"
                            >
                              <div className="flex items-center gap-2">
                                {isCollapsed ? <ChevronRight size={14} className="text-muted"/> : <ChevronDown size={14} className="text-blue-500"/>}
                                <span className="text-[11px] font-bold text-secondary uppercase tracking-widest">{sub}</span>
                                <span className="text-[10px] text-muted ml-2 bg-theme-subtle/50 px-1.5 py-0.5 rounded-full">{(subAccs as any[]).length}</span>
                              </div>
                              <span className="text-xs font-mono font-bold text-secondary">{formatCurrency(subTotal)}</span>
                            </button>

                            {/* Subtype Accounts */}
                            {!isCollapsed && (
                              <div className="divide-y divide-theme-subtle/30 bg-surface/50">
                                {(subAccs as any[]).map((acc: any) => {
                                  const accCur = getAccCurrency(acc);
                                  return (
                                  <div key={acc.id} className="flex items-center gap-4 px-6 py-2.5 hover:bg-surface2 transition-colors group pl-8">
                                    {/* Code Badge */}
                                    <div className={`w-8 h-8 flex-shrink-0 rounded-md flex items-center justify-center text-white font-black text-[9px] ${TYPE_COLORS[type]}`}>
                                      {acc.code.substring(0, 4)}
                                    </div>

                                    {/* Name */}
                                    <div className="flex-1 min-w-0">
                                      <div className="flex items-center gap-2">
                                        <p className="text-sm font-medium text-primary">{acc.name}</p>
                                        {accCur === 'USD' && (
                                          <span className="text-[10px] font-mono font-bold px-1.5 py-0.2 rounded bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-500/30">
                                            USD
                                          </span>
                                        )}
                                        {acc.includeInBalanceSheet === 0 || acc.includeInBalanceSheet === false ? (
                                          <span className="text-[10px] font-medium px-1.5 py-0.2 rounded bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20">
                                            Excluded from BS
                                          </span>
                                        ) : null}
                                      </div>
                                    </div>

                                    {/* Balance */}
                                    <div className="text-right flex-shrink-0">
                                      <p className={`text-sm font-bold font-mono ${accCur === 'USD' ? 'text-blue-600 dark:text-blue-400' : 'text-primary'}`}>
                                        {formatCurrency(getDisplayBalance(acc), false, accCur)}
                                      </p>
                                      <UsdLkrHint amount={getDisplayBalance(acc)} currency={accCur} />
                                    </div>

                                    {/* Actions */}
                                    <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                      <button onClick={() => { setEditAccount(acc); setShowAddAccount(true); }} className="p-1 rounded hover:bg-amber-500/10 text-amber-500" title="Edit"><Edit2 size={14} /></button>
                                      <button onClick={() => openLedger(acc)} className="p-1 rounded hover:bg-blue-500/10 text-blue-500" title="Ledger"><BookOpen size={14} /></button>
                                      <button onClick={() => handleDelete(acc)} className="p-1 rounded hover:bg-rose-500/10 text-rose-500" title="Delete"><Trash2 size={14} /></button>
                                    </div>
                                  </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      });
                    })()}
                  </div>
                </div>
            );
          })}
        </div>
      )}

      {/* Journals Table */}
      {activeTab === 'journals' && (
        <div className="space-y-2">
          {filteredJournals.length === 0 ? (
            <GlassCard className="py-16 text-center">
              <BookOpen size={40} className="mx-auto text-muted mb-3 opacity-40" />
              <p className="text-muted text-sm">No journal entries found.</p>
            </GlassCard>
          ) : (
            filteredJournals.slice((journalPage - 1) * journalPageSize, journalPage * journalPageSize).map((j: any) => {
              const expanded = expandedJournal === j.id;
              return (
                <GlassCard key={j.id} className="p-0 overflow-hidden border border-theme-subtle">
                  {/* Entry Header */}
                  <button
                    className="w-full flex items-center gap-4 px-5 py-4 hover:bg-surface2 transition-colors text-left"
                    onClick={() => setExpandedJournal(expanded ? null : j.id)}
                  >
                    {/* Status badge */}
                    <div className="w-10 h-10 flex-shrink-0 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center">
                      <CheckCircle size={18} className="text-emerald-500" />
                    </div>

                    {/* Info */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-bold text-primary font-mono">{j.id}</p>
                        <span className="text-[10px] bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 px-2 py-0.5 rounded-full font-bold uppercase tracking-wider">
                          {j.status || 'POSTED'}
                        </span>
                        {/\(realis?ed\b/i.test(j.description || '') && (
                          <span className="text-[10px] bg-teal-500/15 text-teal-600 dark:text-teal-300 border border-teal-500/30 px-2 py-0.5 rounded-full font-bold tracking-wider">
                            (Realised)
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-muted mt-0.5 truncate">{j.description || 'No description'}</p>
                    </div>

                    {/* Reference */}
                    {j.reference && (
                      <span className="text-[10px] text-muted font-mono hidden md:block flex-shrink-0">{j.reference}</span>
                    )}

                    {/* Date */}
                    <span className="text-xs text-muted flex-shrink-0 hidden md:block">
                      {String(j.date).split('T')[0]}
                    </span>

                    {/* Amount */}
                    <div className="text-right flex-shrink-0">
                      <p className="text-sm font-bold font-mono text-primary">{formatCurrency(Number(j.totalAmount), false, getJournalCurrency(j))}</p>
                      <UsdLkrHint amount={Number(j.totalAmount)} currency={getJournalCurrency(j)} />
                      <p className="text-[10px] text-muted">{j.lines?.length || 0} lines</p>
                    </div>

                    {/* Quick Edit Journal */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        navigate(`/finance/journal-builder?id=${j.id}`);
                      }}
                      className="p-1.5 rounded hover:bg-amber-500/15 text-muted hover:text-amber-500 transition-colors flex-shrink-0"
                      title="Edit Journal Entry"
                    >
                      <Edit2 size={16} className="text-amber-500" />
                    </button>

                    {/* Quick Delete Journal */}
                    <button
                      type="button"
                      onClick={async (e) => {
                        e.stopPropagation();
                        if (await showConfirm(`Are you sure you want to delete journal entry ${j.id}? This will reverse all debits/credits across accounts.`, 'Delete Journal')) {
                          try {
                            const { deleteJournal } = await import('@/lib/api');
                            await deleteJournal(j.id);
                            toast(`Journal entry ${j.id} deleted successfully`, 'success');
                            if (expandedJournal === j.id) setExpandedJournal(null);
                            refetchJournals();
                            refetchCOA();
                          } catch (err: any) { showError(err.message, 'Error'); }
                        }
                      }}
                      className="p-1.5 rounded hover:bg-rose-500/15 text-muted hover:text-rose-500 transition-colors flex-shrink-0"
                      title="Delete Journal Entry"
                    >
                      <Trash2 size={16} className="text-rose-500" />
                    </button>

                    {/* Expand icon */}
                    <div className="text-muted flex-shrink-0">
                      {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                    </div>
                  </button>

                  {/* Expanded Lines */}
                  {expanded && j.lines && j.lines.length > 0 && (
                    <div className="border-t border-theme-subtle">
                      {/* Columns Header */}
                      <div className="grid grid-cols-12 gap-2 px-5 py-2 bg-surface/50 text-[10px] uppercase tracking-widest text-muted font-bold">
                        <div className="col-span-5">Account</div>
                        <div className="col-span-3">Description</div>
                        <div className="col-span-2 text-right">Debit</div>
                        <div className="col-span-2 text-right">Credit</div>
                      </div>
                      {j.lines.map((line: any, idx: number) => {
                        const lineAcc = accounts.find((a: any) => String(a.id) === String(line.accountId));
                        const lineCur = getAccCurrency(lineAcc) === 'USD' ? 'USD' : getJournalCurrency(j);
                        return (
                        <div key={line.id || idx} className={`grid grid-cols-12 gap-2 px-5 py-2.5 text-xs border-t border-theme-subtle/50 ${idx % 2 === 0 ? '' : 'bg-surface/30'}`}>
                          <div className="col-span-5 font-medium text-primary flex items-center gap-2">
                            <div className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${Number(line.debit) > 0 ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                            {getAccountName(line.accountId)}
                          </div>
                          <div className="col-span-3 text-muted truncate">{line.description || '-'}</div>
                          <div className="col-span-2 text-right font-mono">
                            {Number(line.debit) > 0 ? (
                              <>
                                <span className="text-emerald-600 dark:text-emerald-400 font-semibold">{formatCurrency(Number(line.debit), false, lineCur)}</span>
                                <UsdLkrHint amount={Number(line.debit)} currency={lineCur} />
                              </>
                            ) : <span className="text-muted">-</span>}
                          </div>
                          <div className="col-span-2 text-right font-mono">
                            {Number(line.credit) > 0 ? (
                              <>
                                <span className="text-amber-600 dark:text-amber-400 font-semibold">{formatCurrency(Number(line.credit), false, lineCur)}</span>
                                <UsdLkrHint amount={Number(line.credit)} currency={lineCur} />
                              </>
                            ) : <span className="text-muted">-</span>}
                          </div>
                        </div>
                        );
                      })}
                      {/* Totals Row */}
                      <div className="grid grid-cols-12 gap-2 px-5 py-3 bg-surface/50 border-t-2 border-theme text-xs font-bold items-center">
                        <div className="col-span-8 flex items-center justify-between">
                          <span className="uppercase tracking-wider text-muted">Total</span>
                          <button
                            onClick={async (e) => {
                              e.stopPropagation();
                              if (await showConfirm('Are you sure you want to delete this journal entry? This will revert account balances.', 'Delete Journal')) {
                                try {
                                  const { deleteJournal } = await import('@/lib/api');
                                  await deleteJournal(j.id);
                                  toast('Journal deleted', 'success');
                                  setExpandedJournal(null);
                                  refetchJournals();
                                  refetchCOA();
                                } catch (err: any) { showError(err.message, 'Error'); }
                              }
                            }}
                            className="text-[10px] bg-red-500/10 text-red-500 hover:bg-red-500/20 px-2 py-1 rounded transition-colors"
                          >
                            Delete Entry
                          </button>
                        </div>
                        <div className="col-span-2 text-right font-mono text-emerald-600 dark:text-emerald-400">
                          <div>{formatCurrency(Number(j.totalAmount), false, getJournalCurrency(j))}</div>
                          <UsdLkrHint amount={Number(j.totalAmount)} currency={getJournalCurrency(j)} />
                        </div>
                        <div className="col-span-2 text-right font-mono text-amber-600 dark:text-amber-400">
                          <div>{formatCurrency(Number(j.totalAmount), false, getJournalCurrency(j))}</div>
                          <UsdLkrHint amount={Number(j.totalAmount)} currency={getJournalCurrency(j)} />
                        </div>
                      </div>
                    </div>
                  )}
                </GlassCard>
              );
            })
          )}
          <Pagination
            currentPage={journalPage}
            totalItems={filteredJournals.length}
            pageSize={journalPageSize}
            onPageChange={setJournalPage}
            onPageSizeChange={setJournalPageSize}
            itemLabel="journal entries"
          />
        </div>
      )}


      {/* Taxes Table */}
      {activeTab === 'taxes' && (
        <TaxManager />
      )}

      {/* Credit & Debit Notes */}
      {activeTab === 'notes' && (
        <CreditDebitNotesTab />
      )}

      {/* Inventory Valuation & Reconciliation Tab */}
      {activeTab === 'inventory' && (
        <InventoryValuationTab onSyncComplete={() => { refetchCOA(); refetchJournals(); }} />
      )}

      {/* Account Settings & Mapping Tab */}
      {activeTab === 'settings' && (
        <AccountSettingsTab />
      )}

      {/* Add/Edit Account Modal */}
      <AccountModal
        isOpen={showAddAccount}
        onClose={() => {
          setShowAddAccount(false);
          setEditAccount(null);
        }}
        onSuccess={refetchCOA}
        initialData={editAccount}
      />

      {/* Ledger Modal */}
      <Modal isOpen={!!ledgerAccount} onClose={() => setLedgerAccount(null)} title={`Ledger: ${ledgerAccount?.name || ''}`} size="xl">
        {ledgerLoading ? (
          <div className="p-8 text-center text-muted animate-pulse text-sm">Loading ledger...</div>
        ) : ledgerData ? (
          <div className="space-y-4">
            {/* Account Info */}
            <div className={`flex gap-6 p-4 rounded-lg border ${TYPE_BG[ledgerData.account?.type] || 'bg-surface border-theme-subtle'}`}>
              <div>
                <p className="text-[10px] text-muted uppercase tracking-wider">Account Code</p>
                <p className="text-sm font-bold font-mono">{ledgerData.account?.code}</p>
              </div>
              <div>
                <p className="text-[10px] text-muted uppercase tracking-wider">Type</p>
                <p className="text-sm font-bold">{ledgerData.account?.type}</p>
              </div>
              <div>
                <p className="text-[10px] text-muted uppercase tracking-wider">Sub-Type</p>
                <p className="text-sm font-bold">{ledgerData.account?.subtype || '-'}</p>
              </div>
              <div className="ml-auto text-right flex flex-col items-end justify-between gap-1.5">
                <div>
                  <p className="text-[10px] text-muted uppercase tracking-wider">Current Balance ({getAccCurrency(ledgerData.account)})</p>
                  <p className="text-lg font-black text-primary">{formatCurrency(Number(ledgerData.account?.balance || 0), false, getAccCurrency(ledgerData.account))}</p>
                  <UsdLkrHint amount={Number(ledgerData.account?.balance || 0)} currency={getAccCurrency(ledgerData.account)} />
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  icon={FileSpreadsheet}
                  onClick={handleExportLedgerExcel}
                  className="text-xs h-7 text-emerald-600 border-emerald-500/30 hover:bg-emerald-500/10 font-bold"
                >
                  Export Excel (.xlsx)
                </Button>
              </div>
            </div>

            {/* Ledger Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b-2 border-theme">
                    <th className="text-left py-2 px-3 text-muted font-bold uppercase tracking-wider">Date</th>
                    <th className="text-left py-2 px-3 text-muted font-bold uppercase tracking-wider">Reference</th>
                    <th className="text-left py-2 px-3 text-muted font-bold uppercase tracking-wider">Description</th>
                    <th className="text-right py-2 px-3 text-muted font-bold uppercase tracking-wider">Debit</th>
                    <th className="text-right py-2 px-3 text-muted font-bold uppercase tracking-wider">Credit</th>
                    <th className="text-right py-2 px-3 text-muted font-bold uppercase tracking-wider">Balance</th>
                    <th className="text-center py-2 px-3 text-muted font-bold uppercase tracking-wider">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {ledgerData.lines?.length === 0 && (
                    <tr>
                      <td colSpan={7} className="text-center py-8 text-muted">No transactions found for this account.</td>
                    </tr>
                  )}
                  {ledgerData.lines?.map((line: any, idx: number) => (
                    <tr key={line.id || idx} className={`border-b border-theme-subtle ${idx % 2 === 0 ? '' : 'bg-surface/50'} hover:bg-surface2 transition-colors`}>
                      <td className="py-2 px-3 text-muted font-mono">{String(line.date).split('T')[0]}</td>
                      <td className="py-2 px-3 text-muted font-mono text-[10px]">{line.reference || line.entryId}</td>
                      <td className="py-2 px-3 text-secondary max-w-[200px] truncate" title={line.description || line.entryDescription}>
                        {line.description || line.entryDescription || '-'}
                        {line.partyName && (
                          <span className="block text-[10px] text-muted truncate">Party: {line.partyName}</span>
                        )}
                        {line.chequeNo && (
                          <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30">
                              CHQ #{line.chequeNo}
                            </span>
                            {line.chequeDate && (
                              <span className="text-[9.5px] font-mono text-muted">
                                Chq: {line.chequeDate}
                              </span>
                            )}
                            {line.realizedDate && (
                              <span className="text-[9.5px] font-mono text-emerald-600 dark:text-emerald-400 font-semibold">
                                Realized: {line.realizedDate}
                              </span>
                            )}
                          </div>
                        )}
                        {line.attachmentUrl && (
                          <button
                            type="button"
                            onClick={() => setPreviewAttachment({ url: line.attachmentUrl, title: line.attachmentName || line.reference || line.entryId })}
                            className="mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9.5px] font-semibold bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/30 hover:bg-blue-500/20 transition-colors"
                            title="View attached slip / document"
                          >
                            <Paperclip size={10} /> View Slip
                          </button>
                        )}
                      </td>
                      <td className="py-2 px-3 text-right font-mono">
                        {Number(line.debit) > 0 ? (
                          <>
                            <span className="text-blue-600 dark:text-blue-400 font-semibold">{formatCurrency(Number(line.debit), false, getAccCurrency(ledgerData.account))}</span>
                            <UsdLkrHint amount={Number(line.debit)} currency={getAccCurrency(ledgerData.account)} />
                          </>
                        ) : <span className="text-muted">-</span>}
                      </td>
                      <td className="py-2 px-3 text-right font-mono">
                        {Number(line.credit) > 0 ? (
                          <>
                            <span className="text-rose-600 dark:text-rose-400 font-semibold">{formatCurrency(Number(line.credit), false, getAccCurrency(ledgerData.account))}</span>
                            <UsdLkrHint amount={Number(line.credit)} currency={getAccCurrency(ledgerData.account)} />
                          </>
                        ) : <span className="text-muted">-</span>}
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-bold text-primary">
                        <div>{formatCurrency(Number(line.runningBalance), false, getAccCurrency(ledgerData.account))}</div>
                        <UsdLkrHint amount={Number(line.runningBalance)} currency={getAccCurrency(ledgerData.account)} />
                      </td>
                      <td className="py-2 px-3 text-center whitespace-nowrap">
                        {line.entryId && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setLedgerAccount(null);
                              navigate(`/finance/journal-builder?id=${line.entryId}`);
                            }}
                            className="p-1.5 rounded hover:bg-amber-500/15 text-muted hover:text-amber-500 transition-colors inline-flex items-center gap-1 text-[11px] mr-1"
                            title="Edit this journal entry"
                          >
                            <Edit2 size={13} className="text-amber-500" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={async (e) => {
                            e.stopPropagation();
                            const entryId = line.entryId;
                            if (!entryId) return;
                            const ok = await showConfirm(
                              `Are you sure you want to delete this ledger transaction (${entryId})? This will reverse debits/credits across all affected accounts.`,
                              'Delete Ledger Entry',
                              { confirmLabel: 'Delete Entry', cancelLabel: 'Cancel' }
                            );
                            if (!ok) return;
                            try {
                              const { deleteJournal } = await import('@/lib/api');
                              await deleteJournal(entryId);
                              toast(`Ledger entry ${entryId} deleted and balances reverted successfully`, 'success');
                              await openLedger(ledgerAccount);
                              refetchCOA();
                              refetchJournals();
                            } catch (err: any) {
                              showError(err.message || 'Failed to delete ledger entry', 'Error');
                            }
                          }}
                          className="p-1.5 rounded hover:bg-rose-500/15 text-muted hover:text-rose-500 transition-colors inline-flex items-center gap-1 text-[11px]"
                          title="Delete this transaction entry"
                        >
                          <Trash2 size={13} className="text-rose-500" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
                {ledgerData.lines?.length > 0 && (
                  <tfoot>
                    <tr className="border-t-2 border-theme font-bold">
                      <td colSpan={5} className="py-3 px-3 text-xs uppercase tracking-wider text-muted">Closing Balance</td>
                      <td className="py-3 px-3 text-right font-mono text-primary text-sm">
                        <div>
                          {formatCurrency(
                            Number(ledgerData.lines[ledgerData.lines.length - 1]?.runningBalance ?? ledgerData.account?.balance ?? 0),
                            false,
                            getAccCurrency(ledgerData.account)
                          )}
                        </div>
                        <UsdLkrHint
                          amount={Number(ledgerData.lines[ledgerData.lines.length - 1]?.runningBalance ?? ledgerData.account?.balance ?? 0)}
                          currency={getAccCurrency(ledgerData.account)}
                        />
                      </td>
                      <td />
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        ) : null}
      </Modal>

      {/* Edit Tax Modal */}
      {editTax && (
        <Modal isOpen={true} onClose={() => setEditTax(null)} title={`Edit: ${editTax.name}`}>
          <form onSubmit={async (e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            const updated = {
              name: fd.get('name') as string,
              tax1_name: fd.get('tax1_name') as string,
              tax1_rate: Number(fd.get('tax1_rate')),
              tax2_name: fd.get('tax2_name') as string || null,
              tax2_rate: Number(fd.get('tax2_rate')) || 0,
              tax2_compound: fd.get('tax2_compound') === 'on' ? 1 : 0
            };
            try {
              const { updateTaxProfile } = await import('@/lib/api');
              await updateTaxProfile(editTax.id, updated);
              toast('Tax profile updated', 'success');
              setEditTax(null);
              refetchTaxes();
            } catch(err: any) { showError(err.message, 'Error'); }
          }}>
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-muted uppercase mb-1">Profile Name</label>
                <input name="name" required defaultValue={editTax.name} className="w-full bg-surface border border-theme-subtle px-3 py-2 rounded-lg text-sm" />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-muted uppercase mb-1">Primary Tax Name (e.g. SSCL)</label>
                  <input name="tax1_name" required defaultValue={editTax.tax1_name} className="w-full bg-surface border border-theme-subtle px-3 py-2 rounded-lg text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-muted uppercase mb-1">Rate (%)</label>
                  <input name="tax1_rate" type="number" step="0.01" required defaultValue={editTax.tax1_rate} className="w-full bg-surface border border-theme-subtle px-3 py-2 rounded-lg text-sm" />
                </div>
              </div>
              <div className="border-t border-theme-subtle pt-4">
                <label className="block text-xs font-bold text-primary mb-2">Secondary Tax (Optional)</label>
                <div className="grid grid-cols-2 gap-4 mb-2">
                  <div>
                    <label className="block text-xs font-bold text-muted uppercase mb-1">Name (e.g. VAT)</label>
                    <input name="tax2_name" defaultValue={editTax.tax2_name || ''} className="w-full bg-surface border border-theme-subtle px-3 py-2 rounded-lg text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-muted uppercase mb-1">Rate (%)</label>
                    <input name="tax2_rate" type="number" step="0.01" defaultValue={editTax.tax2_rate || 0} className="w-full bg-surface border border-theme-subtle px-3 py-2 rounded-lg text-sm" />
                  </div>
                </div>
                <label className="flex items-center gap-2 text-sm text-primary">
                  <input type="checkbox" name="tax2_compound" defaultChecked={!!editTax.tax2_compound} />
                  Calculate Secondary on (Subtotal + Primary Tax)
                </label>
              </div>
            </div>
            <div className="flex justify-end gap-2 mt-6">
              <Button variant="ghost" onClick={() => setEditTax(null)} type="button">Cancel</Button>
              <Button variant="primary" type="submit">Update</Button>
            </div>
          </form>
        </Modal>
      )}

      {/* Tax Modal */}

      <AttachmentPreviewModal
        isOpen={!!previewAttachment}
        onClose={() => setPreviewAttachment(null)}
        url={previewAttachment?.url || ''}
        title={previewAttachment?.title}
      />
    </div>
  );
};
