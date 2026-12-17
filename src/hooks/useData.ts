import { useState, useEffect, useCallback } from 'react';
import * as api from '@/lib/api';

// Global in-memory cache store for high-performance SWR (Stale-While-Revalidate)
const dataCache: Record<string, { data: any[]; timestamp: number }> = {};
const inFlight: Record<string, Promise<any[]> | undefined> = {};
const listeners: Record<string, Set<() => void>> = {};
const DEFAULT_STALE_MS = 4000;
const REALTIME_POLL_MS = 30000;

export function invalidateDataCache(key?: string) {
  if (key) {
    Object.keys(dataCache).forEach(k => {
      if (k === key || k.startsWith(key)) {
        delete dataCache[k];
      }
    });
    Object.keys(inFlight).forEach(k => {
      if (k === key || k.startsWith(key)) {
        delete inFlight[k];
      }
    });
    Object.keys(listeners).forEach(k => {
      if (k === key || k.startsWith(key)) {
        listeners[k]?.forEach(fn => {
          try { fn(); } catch (e) { console.warn(e); }
        });
      }
    });
  } else {
    Object.keys(dataCache).forEach(k => delete dataCache[k]);
    Object.keys(inFlight).forEach(k => delete inFlight[k]);
    Object.keys(listeners).forEach(k => {
      listeners[k]?.forEach(fn => {
        try { fn(); } catch (e) { console.warn(e); }
      });
    });
  }
}

function registerListener(key: string, fn: () => void) {
  if (!listeners[key]) listeners[key] = new Set();
  listeners[key].add(fn);
  return () => {
    listeners[key]?.delete(fn);
  };
}

function fetchWithCache(key: string, fetcher: () => Promise<any>, force = false): Promise<any[]> {
  const cached = dataCache[key];
  if (!force && cached && Date.now() - cached.timestamp < DEFAULT_STALE_MS) {
    return Promise.resolve(cached.data);
  }
  if (!force && inFlight[key]) {
    return inFlight[key]!;
  }
  const p = fetcher()
    .then(d => {
      const arr = Array.isArray(d) ? d : [];
      dataCache[key] = { data: arr, timestamp: Date.now() };
      return arr;
    })
    .catch(err => {
      console.error(`Failed to fetch ${key}:`, err);
      return dataCache[key]?.data || [];
    })
    .finally(() => {
      if (inFlight[key] === p) delete inFlight[key];
    });
  inFlight[key] = p;
  return p;
}

function isUserActivelyEditing(): boolean {
  if (typeof document === 'undefined') return false;
  const active = document.activeElement;
  if (active && ['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName)) {
    return true;
  }
  if (document.querySelector('[role="dialog"], .fixed.inset-0')) {
    return true;
  }
  return false;
}

function useCachedResource(key: string, fetcher: () => Promise<any>, enabled = true, listenInvalidations = true) {
  const [data, setData] = useState<any[]>(() => dataCache[key]?.data || []);
  const [loading, setLoading] = useState(() => enabled && !dataCache[key]);

  const load = useCallback((force = false) => {
    if (!enabled) return Promise.resolve([]);
    return fetchWithCache(key, fetcher, force).then(arr => {
      setData(prev => {
        try {
          if (prev.length === arr.length && JSON.stringify(prev) === JSON.stringify(arr)) {
            return prev;
          }
        } catch {}
        return arr;
      });
      setLoading(false);
      return arr;
    });
  }, [key, enabled]);

  const refetch = useCallback(() => load(true), [load]);

  useEffect(() => {
    load(false);
    if (!enabled) return;

    const unsub = listenInvalidations
      ? registerListener(key, () => { load(true); })
      : undefined;

    const handleVisibleOrFocus = () => {
      if (!document.hidden && !isUserActivelyEditing()) {
        load(true);
      }
    };

    const interval = window.setInterval(() => {
      if (!document.hidden && !isUserActivelyEditing()) {
        load(true);
      }
    }, REALTIME_POLL_MS);

    window.addEventListener('focus', handleVisibleOrFocus);
    document.addEventListener('visibilitychange', handleVisibleOrFocus);

    return () => {
      if (unsub) unsub();
      window.clearInterval(interval);
      window.removeEventListener('focus', handleVisibleOrFocus);
      document.removeEventListener('visibilitychange', handleVisibleOrFocus);
    };
  }, [load, key, enabled, listenInvalidations]);

  return { data, setData, loading, refetch };
}

export function useCustomers() {
  return useCachedResource('customers', api.fetchCustomers);
}

export function useLeads() {
  return useCachedResource('leads', api.fetchLeads);
}

export function useDeals() {
  const { data, loading, refetch } = useCachedResource('deals', api.fetchDeals);
  return { data, loading, refetch };
}

export function useInventory() {
  const { data, loading, refetch } = useCachedResource('inventory', api.fetchInventory);
  return { data, loading, refetch };
}

export function useStockLedger(inventoryId: string) {
  const { data, loading, refetch } = useCachedResource(
    `stock_ledger_${inventoryId}`,
    () => api.fetchStockLedger(inventoryId),
    Boolean(inventoryId)
  );
  return { data, loading, refetch };
}

export function useSuppliers() {
  const { data, loading, refetch } = useCachedResource('suppliers', api.fetchSuppliers);
  return { data, loading, refetch };
}

export function useSupplierLedger(supplierId: string) {
  return useCachedResource(
    `supplier_ledger_${supplierId}`,
    () => api.fetchSupplierLedger(supplierId),
    Boolean(supplierId)
  );
}

export function useFollowups() {
  const { data, loading, refetch } = useCachedResource('followups', api.fetchFollowups);
  return { data, loading, refetch };
}

export function useInvoices() {
  const { data, loading, refetch } = useCachedResource('invoices', api.fetchInvoices);
  return { data, loading, refetch };
}

export function useQuotations() {
  const { data, loading, refetch } = useCachedResource('quotations', api.fetchQuotations, true, true);
  return { data, loading, refetch };
}

export const useMachiningOperations = () => {
  const [data, setData] = useState<any[]>(() => dataCache['machining_operations']?.data || []);
  const [loading, setLoading] = useState(() => !dataCache['machining_operations']);
  const [error, setError] = useState<Error | null>(null);

  const load = useCallback(async (force = false) => {
    try {
      if (!dataCache['machining_operations']) setLoading(true);
      const arr = await fetchWithCache('machining_operations', api.fetchMachiningOperations, force);
      setData(arr);
      return arr;
    } catch (e: any) {
      setError(e);
      return dataCache['machining_operations']?.data || [];
    } finally {
      setLoading(false);
    }
  }, []);

  const refetch = useCallback(() => load(true), [load]);

  useEffect(() => { load(false); }, [load]);

  return { data, loading, error, refetch };
};

export function useFinishedGoodsOrders(params?: { productId?: string; status?: string }) {
  const cacheKey = `fgo_${params?.productId || ''}_${params?.status || ''}`;
  return useCachedResource(cacheKey, () => api.fetchFinishedGoodsOrders(params));
}

export function useStockRemnants(params?: { materialName?: string; status?: string }) {
  const cacheKey = `remnants_${params?.materialName || ''}_${params?.status || ''}`;
  return useCachedResource(cacheKey, () => api.fetchStockRemnants(params));
}

export function useWorkOrders() {
  return useCachedResource('work_orders', api.fetchWorkOrders);
}
