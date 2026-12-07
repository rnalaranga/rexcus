import React from 'react';
import { formatLkrEquivalent, getLiveExchangeRate } from '@/lib/utils';

interface UsdLkrHintProps {
  amount: number | string | null | undefined;
  currency?: string;
  rate?: number;
  className?: string;
}

export const UsdLkrHint: React.FC<UsdLkrHintProps> = ({ amount, currency = 'USD', rate, className = '' }) => {
  const num = Number(amount || 0);
  const text = formatLkrEquivalent(num, currency, rate);
  if (!text) return null;
  const usedRate = rate && rate > 0 ? rate : getLiveExchangeRate(currency);
  return (
    <div
      className={`text-[10px] font-mono text-muted leading-tight mt-0.5 ${className}`}
      title={`Today's rate: 1 ${String(currency).toUpperCase()} = Rs. ${usedRate.toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
    >
      {text}
    </div>
  );
};
