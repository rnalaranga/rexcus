import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Download,
  Wallet,
  ArrowUpRight,
  ArrowDownRight,
  Activity,
  Receipt,
  DollarSign,
  Sparkles,
  TrendingUp,
  AlertTriangle,
  CheckCircle2,
  Lightbulb,
  RefreshCw,
  FileText,
  Landmark,
  ArrowRight,
  Clock,
  ShieldCheck,
  Info,
} from 'lucide-react';
import {
  ResponsiveContainer,
  ComposedChart,
  AreaChart,
  Area,
  BarChart,
  Bar,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine,
  ReferenceArea,
} from 'recharts';
import { GlassCard } from '@/components/ui/GlassCard';
import { Button } from '@/components/ui/Button';
import { useFinanceDashboard, useAccounts } from '@/hooks/useFinance';
import { formatCurrency } from '@/lib/utils';
import { UsdLkrHint } from '@/components/ui/UsdLkrHint';
import { Finance3DVisualizer } from '@/components/finance/Finance3DVisualizer';

const BAR_COLORS = ['#10b981', '#3b82f6', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4'];

type ForecastScenario = 'base' | 'collections' | 'cost_cut';

const compactLkr = (v: number) => {
  const abs = Math.abs(v);
  if (abs >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${(v / 1_000).toFixed(0)}k`;
  return String(Math.round(v));
};

export const FinanceDashboard: React.FC = () => {
  const navigate = useNavigate();
  const { data: dashboard, loading, refetch } = useFinanceDashboard();
  const { data: accounts = [] } = useAccounts();
  const [scenario, setScenario] = useState<ForecastScenario>('base');
  const [currencies, setCurrencies] = useState<any[]>([]);

  React.useEffect(() => {
    fetch(`${import.meta.env.VITE_API_URL || '/api'}/currencies`)
      .then((res) => res.json())
      .then((data) => setCurrencies(Array.isArray(data) ? data : []))
      .catch(console.error);
  }, []);

  const topCoaData = useMemo(() => {
    const rev = (accounts || [])
      .filter((a: any) => a.type === 'Revenue' || a.type === 'Income')
      .map((a: any) => ({
        name: `${a.code ? `${a.code} ` : ''}${a.name}`.slice(0, 26),
        amount: Math.abs(Number(a.balance || 0)),
        category: 'Income',
      }))
      .filter((a: any) => a.amount > 0)
      .sort((a: any, b: any) => b.amount - a.amount)
      .slice(0, 5);

    const exp = (accounts || [])
      .filter((a: any) => a.type === 'Expense')
      .map((a: any) => ({
        name: `${a.code ? `${a.code} ` : ''}${a.name}`.slice(0, 26),
        amount: Math.abs(Number(a.balance || 0)),
        category: 'Expense',
      }))
      .filter((a: any) => a.amount > 0)
      .sort((a: any, b: any) => b.amount - a.amount)
      .slice(0, 5);

    return [...rev, ...exp];
  }, [accounts]);

  const trendData = useMemo(() => {
    const raw = Array.isArray(dashboard?.monthlyTrend) ? dashboard.monthlyTrend : [];
    return raw.map((m: any) => {
      if (!m.isForecast) return m;
      let rev = Number(m.revenue || 0);
      let exp = Number(m.expenses || 0);
      let cashIn = Number(m.cashIn || 0);
      let cashOut = Number(m.cashOut || 0);

      if (scenario === 'collections') {
        const boost = Math.round((dashboard?.arAgingSummary?.totalOverdue || dashboard?.ar || 0) * 0.15);
        cashIn += boost;
        rev = Math.round(rev * 1.05);
      } else if (scenario === 'cost_cut') {
        exp = Math.round(exp * 0.9);
        cashOut = Math.round(cashOut * 0.9);
      }

      return {
        ...m,
        revenue: rev,
        expenses: exp,
        netProfit: rev - exp,
        cashIn,
        cashOut,
      };
    });
  }, [dashboard, scenario]);

  const forecastMonths = useMemo(() => {
    return trendData.filter((m: any) => m.isForecast);
  }, [trendData]);

  const firstForecastLabel = useMemo(() => {
    return forecastMonths[0]?.label;
  }, [forecastMonths]);

  const lastForecastLabel = useMemo(() => {
    return forecastMonths[forecastMonths.length - 1]?.label;
  }, [forecastMonths]);

  const agingComparisonData = useMemo(() => {
    const ar = dashboard?.arAgingSummary || {};
    const ap = dashboard?.apAgingSummary || {};
    return [
      { bucket: 'Not Due', receivables: Math.round(ar.current || 0), payables: Math.round(ap.current || 0) },
      { bucket: '1-30 Days', receivables: Math.round(ar.days1_30 || 0), payables: Math.round(ap.days1_30 || 0) },
      { bucket: '31-60 Days', receivables: Math.round(ar.days31_60 || 0), payables: Math.round(ap.days31_60 || 0) },
      { bucket: '61-90 Days', receivables: Math.round(ar.days61_90 || 0), payables: Math.round(ap.days61_90 || 0) },
      { bucket: '90+ Days', receivables: Math.round(ar.days90plus || 0), payables: Math.round(ap.days90plus || 0) },
    ];
  }, [dashboard]);

  const expenseBreakdown = useMemo(() => {
    return Array.isArray(dashboard?.expenseBreakdown) ? dashboard.expenseBreakdown : [];
  }, [dashboard]);

  const totalExpenseBreakdown = useMemo(() => {
    return expenseBreakdown.reduce((sum: number, item: any) => sum + Number(item.value || 0), 0) || 1;
  }, [expenseBreakdown]);

  const ai = dashboard?.aiInsights || {};
  const healthScore = Number(ai.healthScore ?? 65);
  const healthBadge =
    healthScore >= 75
      ? { label: 'Very Healthy', color: 'text-emerald-600 dark:text-emerald-400', ring: 'border-emerald-500', bg: 'bg-emerald-500/10' }
      : healthScore >= 55
      ? { label: 'Good Condition', color: 'text-blue-600 dark:text-blue-400', ring: 'border-blue-500', bg: 'bg-blue-500/10' }
      : healthScore >= 40
      ? { label: 'Needs Attention', color: 'text-amber-600 dark:text-amber-400', ring: 'border-amber-500', bg: 'bg-amber-500/10' }
      : { label: 'Take Action Soon', color: 'text-rose-600 dark:text-rose-400', ring: 'border-rose-500', bg: 'bg-rose-500/10' };

  const scenarioNextMonthProfit = useMemo(() => {
    const firstEst = forecastMonths[0];
    return firstEst ? firstEst.netProfit : (ai.projectedNextMonthProfit || 0);
  }, [forecastMonths, ai]);

  if (loading) {
    return (
      <div className="p-12 text-center text-muted animate-pulse text-xs font-semibold">
        Loading your financial summary, AI forecasts, and 3D charts...
      </div>
    );
  }

  const cashNow = Number(dashboard?.cash || 0);
  const moneyIn = Number(dashboard?.ar || 0);
  const moneyOut = Number(dashboard?.ap || 0);
  const netPosition = cashNow + moneyIn - moneyOut;

  return (
    <div className="space-y-5 animate-fade-in pb-10 w-full">
      {/* 1. Simple Plain-English Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-theme-subtle">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-black text-primary tracking-tight">Business Money Overview &amp; AI Forecast</h1>
            <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 text-[11px] font-bold rounded-full ${healthBadge.bg} ${healthBadge.color}`}>
              <Sparkles size={12} /> {healthBadge.label} ({healthScore}/100)
            </span>
          </div>
          <p className="text-xs text-secondary mt-1">
            Easy-to-understand summary of your cash in bank, money customers owe you, supplier bills to pay, and 3-month future forecast.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap print:hidden">
          <Button variant="ghost" size="sm" icon={RefreshCw} className="text-xs" onClick={refetch}>
            Refresh
          </Button>
          <Button variant="ghost" size="sm" icon={Download} className="text-xs" onClick={() => window.print()}>
            Print / PDF
          </Button>
          <Button
            variant="outline"
            size="sm"
            icon={FileText}
            onClick={() => navigate('/finance/reports')}
            className="text-xs"
          >
            All Reports
          </Button>
          <Button
            variant="primary"
            size="sm"
            icon={Receipt}
            onClick={() => navigate('/finance/expense-builder')}
            className="bg-rex-600 hover:bg-rex-700 text-xs"
          >
            + Record Expense
          </Button>
        </div>
      </div>

      {/* 2. Plain-English Story Banner & What-If Simulator */}
      {dashboard && (
        <GlassCard className="p-4 border border-indigo-500/20 bg-gradient-to-r from-indigo-500/5 via-surface to-emerald-500/5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400 flex items-center gap-1.5">
                <Sparkles size={13} /> Quick Summary in Plain Words
              </div>
              <p className="text-xs sm:text-sm text-primary leading-relaxed">
                You have <strong className="text-emerald-600 dark:text-emerald-400 font-mono">{formatCurrency(cashNow)}</strong> in Cash &amp; Bank.
                Customers owe you <strong className="text-blue-600 dark:text-blue-400 font-mono">{formatCurrency(moneyIn)}</strong>, and you owe suppliers{' '}
                <strong className="text-amber-600 dark:text-amber-400 font-mono">{formatCurrency(moneyOut)}</strong>.
                {' '}After collecting all invoices and paying all bills, your net balance is{' '}
                <strong className={`font-mono ${netPosition >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                  {formatCurrency(netPosition)}
                </strong>.
              </p>
            </div>

            <div className="flex items-center gap-1.5 bg-surface2/80 p-1 rounded-xl border border-theme-subtle shrink-0 print:hidden">
              <span className="text-[10px] font-bold uppercase text-muted px-2">Forecast Scenario:</span>
              {[
                { id: 'base', label: 'Normal Trend' },
                { id: 'collections', label: '+15% Collect Overdue' },
                { id: 'cost_cut', label: '-10% Cut Expenses' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setScenario(opt.id as ForecastScenario)}
                  className={`px-2.5 py-1 text-[11px] font-bold rounded-lg transition-all ${
                    scenario === opt.id
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'text-secondary hover:text-primary'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </GlassCard>
      )}

      {/* 2b. Data Snapshot & Calculation Breakdown */}
      {dashboard && (
        <GlassCard className="p-3.5 border border-theme-subtle bg-surface/60">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-secondary flex items-center gap-1.5">
              <Info size={13} className="text-indigo-500" /> Calculation Snapshot (How These Values Are Derived)
            </div>
            <span className="text-[10px] text-muted">
              LKR COA balances only • USD invoices/bills converted at doc exchange rate (default 310) • Drafts &amp; Proformas excluded
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
            <div className="rounded-lg bg-surface2/70 border border-theme-subtle px-3 py-2">
              <div className="text-[10px] font-semibold uppercase text-muted">Cash &amp; Bank (LKR COA)</div>
              <div className="font-mono font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">{formatCurrency(cashNow)}</div>
              {Number(dashboard?.usdSummary?.cashUsd || 0) > 0 && (
                <div className="text-[10px] text-muted mt-0.5">
                  + USD Cash (isolated): <span className="font-mono font-semibold text-primary">${Number(dashboard.usdSummary.cashUsd).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                  <UsdLkrHint amount={Number(dashboard.usdSummary.cashUsd)} currency="USD" />
                </div>
              )}
            </div>
            <div className="rounded-lg bg-surface2/70 border border-theme-subtle px-3 py-2">
              <div className="text-[10px] font-semibold uppercase text-muted">Receivables (LKR AR COA)</div>
              <div className="font-mono font-bold text-blue-600 dark:text-blue-400 mt-0.5">{formatCurrency(moneyIn)}</div>
              {Number(dashboard?.usdSummary?.arUsd || 0) > 0 && (
                <div className="text-[10px] text-muted mt-0.5">
                  + USD AR (isolated): <span className="font-mono font-semibold text-primary">${Number(dashboard.usdSummary.arUsd).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                  <UsdLkrHint amount={Number(dashboard.usdSummary.arUsd)} currency="USD" />
                </div>
              )}
            </div>
            <div className="rounded-lg bg-surface2/70 border border-theme-subtle px-3 py-2">
              <div className="text-[10px] font-semibold uppercase text-muted">Payables (LKR AP COA)</div>
              <div className="font-mono font-bold text-amber-600 dark:text-amber-400 mt-0.5">{formatCurrency(moneyOut)}</div>
              {Number(dashboard?.usdSummary?.apUsd || 0) > 0 && (
                <div className="text-[10px] text-muted mt-0.5">
                  + USD AP (isolated): <span className="font-mono font-semibold text-primary">${Number(dashboard.usdSummary.apUsd).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                  <UsdLkrHint amount={Number(dashboard.usdSummary.apUsd)} currency="USD" />
                </div>
              )}
            </div>
            <div className="rounded-lg bg-surface2/70 border border-theme-subtle px-3 py-2">
              <div className="text-[10px] font-semibold uppercase text-muted">Net Position Formula</div>
              <div className={`font-mono font-bold mt-0.5 ${netPosition >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                {formatCurrency(netPosition)}
              </div>
              <div className="text-[10px] text-muted mt-0.5">
                Cash + Receivables − Payables
              </div>
            </div>
          </div>
        </GlassCard>
      )}

      {/* 3. Four Big, Plain-English KPI Cards */}
      {dashboard && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <GlassCard className="p-5 flex flex-col justify-between border-t-4 border-t-emerald-500">
            <div className="flex justify-between items-start mb-2">
              <div>
                <span className="text-xs font-extrabold text-primary block">1. Money We Have</span>
                <span className="text-[11px] text-muted">Cash &amp; Bank balances right now</span>
              </div>
              <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                <Wallet size={16} />
              </div>
            </div>
            <div className="text-2xl font-black text-primary tracking-tight my-1 font-mono">
              {formatCurrency(cashNow)}
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-theme-subtle/60 text-[11px]">
              <span className="text-secondary">{(dashboard.cashAccounts || []).length} Bank / Cash accounts</span>
              <button
                type="button"
                onClick={() => navigate('/finance/daily-cashflow')}
                className="text-emerald-600 dark:text-emerald-400 font-bold hover:underline flex items-center gap-0.5"
              >
                Open Cashbook <ArrowRight size={11} />
              </button>
            </div>
          </GlassCard>

          <GlassCard className="p-5 flex flex-col justify-between border-t-4 border-t-blue-500">
            <div className="flex justify-between items-start mb-2">
              <div>
                <span className="text-xs font-extrabold text-primary block">2. Customers Owe Us</span>
                <span className="text-[11px] text-muted">Unpaid sales invoices (Money coming in)</span>
              </div>
              <div className="p-2 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400">
                <ArrowUpRight size={16} />
              </div>
            </div>
            <div className="text-2xl font-black text-primary tracking-tight my-1 font-mono">
              {formatCurrency(moneyIn)}
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-theme-subtle/60 text-[11px]">
              <span className="text-rose-500 font-semibold">
                Late / Overdue: {formatCurrency(dashboard.arAgingSummary?.totalOverdue || 0)}
              </span>
              <button
                type="button"
                onClick={() => navigate('/finance/receivables')}
                className="text-blue-600 dark:text-blue-400 font-bold hover:underline flex items-center gap-0.5"
              >
                Collect <ArrowRight size={11} />
              </button>
            </div>
          </GlassCard>

          <GlassCard className="p-5 flex flex-col justify-between border-t-4 border-t-amber-500">
            <div className="flex justify-between items-start mb-2">
              <div>
                <span className="text-xs font-extrabold text-primary block">3. We Owe Suppliers</span>
                <span className="text-[11px] text-muted">Unpaid vendor bills (Money going out)</span>
              </div>
              <div className="p-2 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400">
                <ArrowDownRight size={16} />
              </div>
            </div>
            <div className="text-2xl font-black text-primary tracking-tight my-1 font-mono">
              {formatCurrency(moneyOut)}
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-theme-subtle/60 text-[11px]">
              <span className="text-amber-600 dark:text-amber-400 font-semibold">
                Late / Overdue: {formatCurrency(dashboard.apAgingSummary?.totalOverdue || 0)}
              </span>
              <button
                type="button"
                onClick={() => navigate('/finance/payables')}
                className="text-amber-600 dark:text-amber-400 font-bold hover:underline flex items-center gap-0.5"
              >
                Pay Bills <ArrowRight size={11} />
              </button>
            </div>
          </GlassCard>

          <GlassCard className="p-5 flex flex-col justify-between border-t-4 border-t-indigo-500">
            <div className="flex justify-between items-start mb-2">
              <div>
                <span className="text-xs font-extrabold text-primary block">4. Net Profit Earned</span>
                <span className="text-[11px] text-muted">Total sales minus total expenses</span>
              </div>
              <div className="p-2 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
                <Activity size={16} />
              </div>
            </div>
            <div
              className={`text-2xl font-black tracking-tight my-1 font-mono ${
                (dashboard.profit || 0) >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {formatCurrency(dashboard.profit || 0)}
            </div>
            <div className="pt-2 border-t border-theme-subtle/60">
              <div className="flex justify-between text-[11px] text-secondary mb-1">
                <span>Profit Margin: <strong>{ai.profitMarginPct ?? 0}%</strong></span>
                <span>Next Month Est: <strong>{formatCurrency(scenarioNextMonthProfit)}</strong></span>
              </div>
              <div className="w-full h-1.5 bg-surface2 rounded-full overflow-hidden flex">
                <div
                  className="h-full bg-emerald-500"
                  style={{ width: `${((dashboard.revenue || 0) / (((dashboard.revenue || 0) + (dashboard.expenses || 0)) || 1)) * 100}%` }}
                />
                <div
                  className="h-full bg-rose-500"
                  style={{ width: `${((dashboard.expenses || 0) / (((dashboard.revenue || 0) + (dashboard.expenses || 0)) || 1)) * 100}%` }}
                />
              </div>
            </div>
          </GlassCard>
        </div>
      )}

      {/* 4. Interactive 3D Financial Graphs Studio (All-in-One: Top Receivables -> Liquid Cash -> Top Payables) */}
      {dashboard && (
        <div className="print:hidden">
          <Finance3DVisualizer
            cashBalance={cashNow}
            totalReceivables={moneyIn}
            totalPayables={moneyOut}
            topDebtors={dashboard.topDebtors || []}
            topCreditors={dashboard.topCreditors || []}
            cashAccounts={dashboard.cashAccounts || []}
            monthlyData={trendData}
            agingData={agingComparisonData}
          />
        </div>
      )}

      {/* 5. Dedicated 3-Month AI Forecast Cards Strip */}
      {forecastMonths.length > 0 && (
        <GlassCard className="p-5 border border-indigo-500/25 bg-gradient-to-br from-indigo-500/5 via-surface to-purple-500/5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm font-black text-primary flex items-center gap-2">
                <Sparkles size={15} className="text-indigo-500" />
                Next 3 Months AI Financial Forecast ({scenario === 'base' ? 'Normal Trend' : scenario === 'collections' ? 'With +15% Overdue Collection' : 'With -10% Expense Reduction'})
              </h2>
              <p className="text-xs text-secondary">
                Month-by-month expected sales, expenses, and net profit for the upcoming 3 months.
              </p>
            </div>
            <span className="text-xs font-mono font-bold px-3 py-1 rounded-full bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20">
              Cash / Payables Coverage: {ai.cashToApRatio ?? 1}x
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {forecastMonths.map((fm: any, idx: number) => {
              const profit = Number(fm.netProfit ?? (Number(fm.revenue || 0) - Number(fm.expenses || 0)));
              return (
                <div
                  key={fm.label || idx}
                  className="p-4 rounded-xl bg-surface/90 border border-indigo-500/25 shadow-xs space-y-2.5"
                >
                  <div className="flex items-center justify-between border-b border-theme-subtle pb-2">
                    <span className="text-xs font-black text-primary">{fm.label || `Forecast Month ${idx + 1}`}</span>
                    <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
                      Month +{idx + 1} Forecast
                    </span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-secondary">Expected Money In (Sales):</span>
                    <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                      {formatCurrency(fm.revenue || 0)}
                    </span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-secondary">Expected Money Out (Costs):</span>
                    <span className="font-mono font-bold text-rose-600 dark:text-rose-400">
                      {formatCurrency(fm.expenses || 0)}
                    </span>
                  </div>
                  <div className="flex justify-between text-xs pt-2 border-t border-theme-subtle font-black">
                    <span className="text-primary">Projected Net Profit:</span>
                    <span className={`font-mono ${profit >= 0 ? 'text-indigo-600 dark:text-indigo-400' : 'text-rose-600 dark:text-rose-400'}`}>
                      {formatCurrency(profit)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </GlassCard>
      )}

      {/* 6. Rich 2D Interactive Forecast & Cashflow Graphs Grid (Row 1) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Graph 1: Sales, Expenses & 3-Month AI Profit Forecast */}
        <GlassCard className="p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-black text-primary flex items-center gap-2">
                <TrendingUp size={15} className="text-indigo-500" />
                Sales vs Expenses &amp; 3-Month AI Forecast
              </h2>
              <p className="text-xs text-secondary">
                Past 6 months actual performance + shaded 3-month future forecast
              </p>
            </div>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={trendData} margin={{ top: 12, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis tickFormatter={compactLkr} tick={{ fontSize: 11 }} width={50} />
                <Tooltip
                  formatter={(value: any, name: string) => [formatCurrency(Number(value || 0)), name]}
                  contentStyle={{ fontSize: '12px', borderRadius: '10px' }}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                {firstForecastLabel && lastForecastLabel && (
                  <ReferenceArea
                    x1={firstForecastLabel}
                    x2={lastForecastLabel}
                    fill="#6366f1"
                    fillOpacity={0.08}
                  />
                )}
                {firstForecastLabel && (
                  <ReferenceLine
                    x={firstForecastLabel}
                    stroke="#6366f1"
                    strokeDasharray="4 4"
                    label={{ value: '3-Month Forecast →', position: 'top', fontSize: 10, fill: '#6366f1' }}
                  />
                )}
                <Bar dataKey="revenue" name="Money In (Sales)" fill="#10b981" radius={[4, 4, 0, 0]} maxBarSize={26} />
                <Bar dataKey="expenses" name="Money Out (Expenses)" fill="#f43f5e" radius={[4, 4, 0, 0]} maxBarSize={26} />
                <Line type="monotone" dataKey="netProfit" name="Net Profit" stroke="#6366f1" strokeWidth={3} dot={{ r: 4 }} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </GlassCard>

        {/* Graph 2: Monthly Cash Inflow vs Cash Outflow Trend */}
        <GlassCard className="p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-black text-primary flex items-center gap-2">
                <Wallet size={15} className="text-emerald-500" />
                Cash Coming In vs Cash Going Out (Liquidity Forecast)
              </h2>
              <p className="text-xs text-secondary">
                Actual bank/cash movements and projected 3-month cash flow
              </p>
            </div>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trendData} margin={{ top: 12, right: 12, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="cashInGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="cashOutGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#ef4444" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#ef4444" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis tickFormatter={compactLkr} tick={{ fontSize: 11 }} width={50} />
                <Tooltip
                  formatter={(value: any, name: string) => [formatCurrency(Number(value || 0)), name]}
                  contentStyle={{ fontSize: '12px', borderRadius: '10px' }}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                {firstForecastLabel && lastForecastLabel && (
                  <ReferenceArea
                    x1={firstForecastLabel}
                    x2={lastForecastLabel}
                    fill="#6366f1"
                    fillOpacity={0.08}
                  />
                )}
                {firstForecastLabel && (
                  <ReferenceLine
                    x={firstForecastLabel}
                    stroke="#6366f1"
                    strokeDasharray="4 4"
                    label={{ value: 'Forecast →', position: 'top', fontSize: 10, fill: '#6366f1' }}
                  />
                )}
                <Area type="monotone" dataKey="cashIn" name="Cash Received" stroke="#10b981" fill="url(#cashInGrad)" strokeWidth={2.5} />
                <Area type="monotone" dataKey="cashOut" name="Cash Paid Out" stroke="#ef4444" fill="url(#cashOutGrad)" strokeWidth={2.5} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </GlassCard>
      </div>

      {/* 7. Rich 2D Interactive Graphs Grid (Row 2: Aging Comparison & Where Money Was Spent) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Graph 3: Customers Owe Us vs We Owe Suppliers by Overdue Days */}
        <GlassCard className="p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-black text-primary flex items-center gap-2">
                <ShieldCheck size={15} className="text-blue-500" />
                Overdue Money: Customers Owe Us vs We Owe Suppliers
              </h2>
              <p className="text-xs text-secondary">
                Comparison of unpaid customer invoices vs unpaid vendor bills by age
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/finance/reports')}
              className="text-xs font-bold text-rex-600 dark:text-rex-400 hover:underline"
            >
              Aging Report →
            </button>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={agingComparisonData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                <XAxis dataKey="bucket" tick={{ fontSize: 11 }} />
                <YAxis tickFormatter={compactLkr} tick={{ fontSize: 11 }} width={50} />
                <Tooltip
                  formatter={(value: any, name: string) => [formatCurrency(Number(value || 0)), name]}
                  contentStyle={{ fontSize: '12px', borderRadius: '10px' }}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar dataKey="receivables" name="Customers Owe Us" fill="#3b82f6" radius={[4, 4, 0, 0]} maxBarSize={28} />
                <Bar dataKey="payables" name="We Owe Suppliers" fill="#f59e0b" radius={[4, 4, 0, 0]} maxBarSize={28} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </GlassCard>

        {/* Graph 4: Where Money Was Spent (Donut Chart + Progress Bars) */}
        <GlassCard className="p-5">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-sm font-black text-primary flex items-center gap-2">
                <Receipt size={15} className="text-amber-500" />
                Where Money Was Spent (Top Expense Categories)
              </h2>
              <p className="text-xs text-secondary">
                Visual breakdown of your biggest cost drivers
              </p>
            </div>
          </div>

          {expenseBreakdown.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-xs text-muted">
              No categorized expenses recorded yet.
            </div>
          ) : (
            <div className="h-64 w-full flex flex-col sm:flex-row items-center gap-4">
              <div className="w-full sm:w-5/12 h-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={expenseBreakdown}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={45}
                      outerRadius={75}
                      paddingAngle={3}
                    >
                      {expenseBreakdown.map((_: any, idx: number) => (
                        <Cell key={idx} fill={BAR_COLORS[idx % BAR_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(value: any) => formatCurrency(Number(value || 0))} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="w-full sm:w-7/12 space-y-2.5 overflow-y-auto max-h-60 pr-1">
                {expenseBreakdown.map((item: any, idx: number) => {
                  const val = Number(item.value || 0);
                  const pct = Math.round((val / totalExpenseBreakdown) * 100);
                  const color = BAR_COLORS[idx % BAR_COLORS.length];
                  return (
                    <div key={item.name} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-primary truncate pr-2">{item.name}</span>
                        <span className="font-mono font-bold text-primary shrink-0">
                          {formatCurrency(val)} <span className="text-muted font-normal">({pct}%)</span>
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-surface2 overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${Math.max(pct, 4)}%`, backgroundColor: color }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </GlassCard>
      </div>

      {/* 8. Row 3: Top Income vs Expense Accounts Graph & Recommended Next Steps */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Graph 5: Top Accounts (6 cols) */}
        <GlassCard className="lg:col-span-6 p-5">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-sm font-black text-primary flex items-center gap-2">
                <Landmark size={15} className="text-emerald-500" />
                Top Income Sources vs Biggest Expense Accounts
              </h2>
              <p className="text-xs text-secondary">
                Highest-balance income accounts compared against top expense accounts
              </p>
            </div>
          </div>
          {topCoaData.length === 0 ? (
            <div className="h-60 flex items-center justify-center text-xs text-muted">
              No Income or Expense account balances recorded yet.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topCoaData} layout="vertical" margin={{ top: 5, right: 20, left: 10, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.15)" horizontal={false} />
                  <XAxis type="number" tickFormatter={compactLkr} tick={{ fontSize: 11 }} />
                  <YAxis type="category" dataKey="name" width={155} tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(value: any) => [formatCurrency(Number(value || 0)), 'Balance']} />
                  <Bar dataKey="amount" radius={[0, 4, 4, 0]} barSize={16}>
                    {topCoaData.map((entry: any, index: number) => (
                      <Cell key={`coa-${index}`} fill={entry.category === 'Income' ? '#10b981' : '#f43f5e'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </GlassCard>

        {/* Smart Action Guide in Plain English (6 cols) */}
        <GlassCard className="lg:col-span-6 p-5">
          <div className="flex items-center justify-between mb-1">
            <h2 className="text-sm font-black text-primary flex items-center gap-2">
              <Lightbulb size={15} className="text-indigo-500" />
              Recommended Next Steps
            </h2>
            <span className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
              AI Financial Assistant
            </span>
          </div>
          <p className="text-xs text-secondary mb-4">
            Practical actions you can take today to improve your cash balance and profit.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {(ai.suggestions || []).map((s: any) => {
              const style =
                s.severity === 'critical'
                  ? { border: 'border-l-rose-500', badge: 'bg-rose-500/10 text-rose-600 dark:text-rose-400', Icon: AlertTriangle }
                  : s.severity === 'warning'
                  ? { border: 'border-l-amber-500', badge: 'bg-amber-500/10 text-amber-600 dark:text-amber-400', Icon: Clock }
                  : s.severity === 'opportunity'
                  ? { border: 'border-l-emerald-500', badge: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400', Icon: Lightbulb }
                  : { border: 'border-l-indigo-500', badge: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400', Icon: TrendingUp };
              const Icon = style.Icon;
              return (
                <div
                  key={s.id}
                  className={`p-3.5 bg-surface2/35 rounded-xl border border-theme-subtle border-l-4 ${style.border} flex flex-col justify-between gap-2`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className={`inline-flex items-center gap-1 text-[10px] font-bold uppercase px-2 py-0.5 rounded-md ${style.badge}`}>
                        <Icon size={11} /> {s.category}
                      </span>
                      {s.impactAmount ? (
                        <span className="text-[10px] font-mono font-bold text-secondary">
                          {formatCurrency(Math.abs(s.impactAmount))}
                        </span>
                      ) : null}
                    </div>
                    <h3 className="text-xs font-bold text-primary">{s.title}</h3>
                    <p className="text-[11px] text-secondary mt-1 leading-relaxed">{s.detail}</p>
                  </div>
                  {s.actionPath && (
                    <div className="flex justify-end pt-1">
                      <button
                        type="button"
                        onClick={() => navigate(s.actionPath)}
                        className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1"
                      >
                        {s.actionLabel || 'Take Action'} <ArrowRight size={11} />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </GlassCard>
      </div>

      {/* 9. Bottom Row: Customers Who Owe Us, Suppliers to Pay, Bank Accounts & Exchange Rates */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <GlassCard className="p-5">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-xs font-black uppercase tracking-wider text-primary">Customers Who Owe Us</h2>
              <span className="text-[11px] text-muted">Top unpaid customer balances</span>
            </div>
            <button
              type="button"
              onClick={() => navigate('/finance/receivables')}
              className="text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline"
            >
              View All →
            </button>
          </div>
          <div className="space-y-2.5">
            {(dashboard?.topDebtors || []).length === 0 ? (
              <div className="text-xs text-muted py-4 flex items-center gap-1.5">
                <CheckCircle2 size={14} className="text-emerald-500" /> All customer invoices are paid!
              </div>
            ) : (
              (dashboard.topDebtors || []).map((d: any) => (
                <div key={d.name} className="flex items-center justify-between p-2.5 rounded-xl bg-surface2/40 border border-theme-subtle text-xs">
                  <div className="min-w-0 pr-2">
                    <div className="font-bold text-primary truncate">{d.name}</div>
                    <div className="text-[10.5px] text-muted">
                      {d.count} unpaid invoice(s) {d.overdue > 0 ? `• ${formatCurrency(d.overdue)} late` : ''}
                    </div>
                  </div>
                  <div className="font-mono font-bold text-blue-600 dark:text-blue-400 shrink-0">
                    {formatCurrency(d.due)}
                  </div>
                </div>
              ))
            )}
          </div>
        </GlassCard>

        <GlassCard className="p-5">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-xs font-black uppercase tracking-wider text-primary">Suppliers to Pay</h2>
              <span className="text-[11px] text-muted">Top unpaid supplier bills</span>
            </div>
            <button
              type="button"
              onClick={() => navigate('/finance/payables')}
              className="text-[11px] font-bold text-amber-600 dark:text-amber-400 hover:underline"
            >
              View All →
            </button>
          </div>
          <div className="space-y-2.5">
            {(dashboard?.topCreditors || []).length === 0 ? (
              <div className="text-xs text-muted py-4 flex items-center gap-1.5">
                <CheckCircle2 size={14} className="text-emerald-500" /> No unpaid supplier bills!
              </div>
            ) : (
              (dashboard.topCreditors || []).map((c: any) => (
                <div key={c.name} className="flex items-center justify-between p-2.5 rounded-xl bg-surface2/40 border border-theme-subtle text-xs">
                  <div className="min-w-0 pr-2">
                    <div className="font-bold text-primary truncate">{c.name}</div>
                    <div className="text-[10.5px] text-muted">
                      {c.count} unpaid bill(s) {c.overdue > 0 ? `• ${formatCurrency(c.overdue)} late` : ''}
                    </div>
                  </div>
                  <div className="font-mono font-bold text-amber-600 dark:text-amber-400 shrink-0">
                    {formatCurrency(c.due)}
                  </div>
                </div>
              ))
            )}
          </div>
        </GlassCard>

        <GlassCard className="p-5 flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center justify-between mb-3">
              <div>
                <h2 className="text-xs font-black uppercase tracking-wider text-primary flex items-center gap-1.5">
                  <Landmark size={13} className="text-emerald-500" /> Our Bank &amp; Cash Accounts
                </h2>
                <span className="text-[11px] text-muted">Where our cash is held</span>
              </div>
            </div>
            <div className="space-y-2 max-h-40 overflow-y-auto custom-scrollbar">
              {(dashboard?.cashAccounts || []).slice(0, 5).map((acc: any) => (
                <div key={acc.id} className="flex items-center justify-between text-xs py-1.5 border-b border-theme-subtle/50 last:border-0">
                  <span className="text-secondary font-medium truncate pr-2">{acc.name}</span>
                  <span className="font-mono font-bold text-primary shrink-0">{formatCurrency(acc.balance)}</span>
                </div>
              ))}
              {(dashboard?.cashAccounts || []).length === 0 && (
                <div className="text-xs text-muted">No cash/bank accounts configured.</div>
              )}
            </div>
          </div>

          <div className="pt-3 border-t border-theme-subtle">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-muted mb-2 flex items-center gap-1.5">
              <DollarSign size={12} className="text-emerald-500" /> Exchange Rates (LKR)
            </h3>
            <div className="grid grid-cols-3 gap-2">
              {currencies
                .filter((c) => c.code !== 'LKR')
                .slice(0, 6)
                .map((c) => (
                  <div key={c.code} className="p-2 bg-surface2/40 rounded-lg border border-theme-subtle text-center">
                    <div className="text-[10px] font-bold text-muted">{c.code}</div>
                    <div className="text-xs font-mono font-bold text-primary mt-0.5">{Number(c.exchangeRate).toFixed(2)}</div>
                  </div>
                ))}
              {currencies.filter((c) => c.code !== 'LKR').length === 0 && (
                <div className="col-span-3 text-[11px] text-muted">No foreign currencies configured.</div>
              )}
            </div>
          </div>
        </GlassCard>
      </div>
    </div>
  );
};
