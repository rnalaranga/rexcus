import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft, Save, Plus, Trash2, Building2, Calendar, FileText,
  Calculator, AlertCircle, Printer, Eye, Palette, ChevronDown,
  CheckCircle2, Phone, Mail, Hash, X, Landmark, Receipt, FileDown,
  RefreshCw, Truck, Info, Search
} from 'lucide-react';
import { printElement } from '@/lib/printElement';
import { exportToPdf } from '@/lib/exportToPdf';
import { exportInvoiceToExcel } from '@/lib/exportInvoiceToExcel';
import { FileSpreadsheet } from 'lucide-react';
import { GlassCard } from '@/components/ui/GlassCard';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { SearchableSelect } from '@/components/ui/SearchableSelect';
import { CustomerAutocomplete } from '@/components/ui/CustomerAutocomplete';
import { ProductAutocomplete } from '@/components/ui/ProductAutocomplete';
import { useCustomers, useLeads, useInventory, useFinishedGoodsOrders, useInvoices } from '@/hooks/useData';
import { useTaxes, useTaxProfiles } from '@/hooks/useFinance';
import { useAuth } from '@/contexts/AuthContext';
import { createInvoice, updateInvoice, fetchPaymentReceipts } from '@/lib/api';
import { formatCurrency } from '@/lib/utils';
import { CommercialInvoicePrintView } from '@/components/finance/CommercialInvoicePrintView';
import { useDialog } from '@/components/ui/DialogProvider';
import { QuotationTermsPreset, DEFAULT_TERMS_PRESETS } from '@/components/TermsConditionsManager';
import { CreatePaymentReceiptModal } from '@/components/CreatePaymentReceiptModal';

export { toWords, formatGazetteDate, TEMPLATES, InvoicePreview } from '@/components/finance/InvoicePreview';
import { InvoicePreview, toWords, formatGazetteDate, TEMPLATES } from '@/components/finance/InvoicePreview';

const docInputClass = "w-full bg-surface border border-theme-subtle px-3 py-2 rounded-lg text-xs outline-none focus:border-blue-500/50 transition-colors";
const tableInputClass = "w-full bg-transparent border-b border-transparent hover:border-black/10 dark:hover:border-white/10 focus:border-blue-500 focus:bg-surface px-2 py-1 text-xs outline-none transition-all";

// ─── Main Component ───────────────────────────────────────────────────────────
export const InvoiceBuilder: React.FC = () => {
  const navigate = useNavigate();
  const { user, can } = useAuth();
  const isAdmin = Boolean(
    user?.role === 'admin' ||
    user?.roleName?.toLowerCase() === 'admin' ||
    user?.role === 'system_admin'
  );
  const canEditInvoice = Boolean(isAdmin || can('finance.invoices.edit'));
  const { data: customers = [] } = useCustomers();
  const { data: leads = [] } = useLeads();
  const { data: taxRates } = useTaxes();
  const { data: taxProfiles } = useTaxProfiles();
  const { data: inventory } = useInventory();
  const { data: allSalesOrders = [] } = useFinishedGoodsOrders();
  const { data: allInvoices = [] } = useInvoices();
  const { toast, showError } = useDialog();

  const [docNo, setDocNo] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [customCustomer, setCustomCustomer] = useState<any>(null);
  const [attention, setAttention] = useState('');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [dueDate, setDueDate] = useState(new Date(Date.now() + 14 * 86400000).toISOString().split('T')[0]);
  const [notes, setNotes] = useState('');
  const [taxEnabled, setTaxEnabled] = useState(true);
  const [taxProfileId, setTaxProfileId] = useState('tp_vat18');
  const [isTaxInclusive, setIsTaxInclusive] = useState(false);
  const [hideVatSeparately, setHideVatSeparately] = useState(false);
  const [discount, setDiscount] = useState<number | string>(0);
  const [discountType, setDiscountType] = useState<'percent' | 'amount'>('percent');
  const [discountAmount, setDiscountAmount] = useState<number | string>(0);
  const [currency, setCurrency] = useState<string>('LKR');
  const [exchangeRate, setExchangeRate] = useState<number>(1);
  const [invoiceTemplate, setInvoiceTemplate] = useState<'invoice' | 'tax_invoice' | 'commercial_invoice'>('tax_invoice');
  const [shippingTerms, setShippingTerms] = useState<string>('');
  const [specialNote, setSpecialNote] = useState<string>('');
  const [isEditing, setIsEditing] = useState(false);
  const [originalInvoiceId, setOriginalInvoiceId] = useState<string | null>(null);
  const [isCustomInvoiceNo, setIsCustomInvoiceNo] = useState(false);

  useEffect(() => {
    if (taxProfiles && taxProfiles.length > 0) {
      const currentValid = taxProfiles.some((p: any) => p.id === taxProfileId);
      if (!currentValid) {
        const defaultProfile = taxProfiles.find((p: any) => p.id === 'tp_vat18' || p.name?.toLowerCase().includes('vat only')) ||
          taxProfiles.find((p: any) => p.id === 'tp_opt2_sscl_absorbed_vat_sep' || p.id === 'tp_vat_sscl' || p.name?.toLowerCase().includes('option 2'));
        if (defaultProfile) setTaxProfileId(defaultProfile.id);
        else setTaxProfileId(taxProfiles[0].id);
      }
    }
  }, [taxProfiles]);
  
  // Keep for DB compat if needed, but we'll store taxProfileId explicitly
  const taxType = 'profile';
  
  const [template, setTemplate] = useState('government');
  const [showPreview, setShowPreview] = useState(false);
  const [company, setCompany] = useState<any>({});
  const [deliveryDate, setDeliveryDate] = useState(date);
  const [placeOfSupply, setPlaceOfSupply] = useState('Negombo');
  const [modeOfPayment, setModeOfPayment] = useState('Credit');
  const [additionalInfo, setAdditionalInfo] = useState('');
  const [quotationNo, setQuotationNo] = useState('');
  const [dispatchNo, setDispatchNo] = useState('');
  const [orderNo, setOrderNo] = useState('');
  const [poNo, setPoNo] = useState('');
  const [sourceOrder, setSourceOrder] = useState<any>(null);
  const [customerVat, setCustomerVat] = useState('');
  const [bankAccounts, setBankAccounts] = useState<any[]>([]);
  const [bankDetailId, setBankDetailId] = useState<string>('');
  const [termsPresets, setTermsPresets] = useState<QuotationTermsPreset[]>(DEFAULT_TERMS_PRESETS);
  const [selectedTermsPresetId, setSelectedTermsPresetId] = useState<string>('');
  const [items, setItems] = useState<any[]>([{ id: crypto.randomUUID(), inventoryId: '', description: '', hsCode: '8473-30-90', countryOfOrigin: 'Sri Lanka', qty: 1, unitPrice: 0, taxRateId: '' }]);
  const [advanceReceipts, setAdvanceReceipts] = useState<any[]>([]);
  const [linkedProformaInvoice, setLinkedProformaInvoice] = useState<any | null>(null);
  const [loadedOrderPaidAmount, setLoadedOrderPaidAmount] = useState<number>(0);
  const [receiptModalOpen, setReceiptModalOpen] = useState(false);
  const [loadedSourceOrder, setLoadedSourceOrder] = useState<any | null>(null);
  const [loadedSourceQuote, setLoadedSourceQuote] = useState<any | null>(null);
  const [orderDispatchesList, setOrderDispatchesList] = useState<any[]>([]);
  const [selectedDispatchIds, setSelectedDispatchIds] = useState<string[]>([]);
  const [gatePassPickerOpen, setGatePassPickerOpen] = useState(false);
  const [allGatePasses, setAllGatePasses] = useState<any[]>([]);
  const [loadingGatePasses, setLoadingGatePasses] = useState(false);
  const [gatePassSearch, setGatePassSearch] = useState('');
  const [pickedGatePassIds, setPickedGatePassIds] = useState<string[]>([]);
  const [showAllGatePassCustomers, setShowAllGatePassCustomers] = useState(false);

  const [searchParams] = useSearchParams();
  const paramOrderId = searchParams.get('orderId');
  const paramQuoteId = searchParams.get('quoteId');
  const paramEditInvoiceId = searchParams.get('editInvoiceId') || searchParams.get('invoiceId') || searchParams.get('edit');
  const paramDispatchNo = searchParams.get('dispatchNo') || searchParams.get('gatePassId') || searchParams.get('dn');
  const paramDispatchNos = searchParams.get('dispatchNos') || '';
  const paramServiceJobId = searchParams.get('serviceJobId');

  useEffect(() => {
    if (!paramOrderId && !paramQuoteId && !paramEditInvoiceId && !paramDispatchNos && !paramDispatchNo && !paramServiceJobId) return;

    let isMounted = true;

    const loadSourceData = async () => {
      try {
        if (paramEditInvoiceId) {
          if (!canEditInvoice) {
            showError('You do not have permission to edit invoices.');
            navigate('/finance/invoices');
            return;
          }
          setIsEditing(true);
          try {
            const res = await fetch(`${import.meta.env.VITE_API_URL || '/api'}/invoices/${encodeURIComponent(paramEditInvoiceId)}`);
            if (res.ok) {
              const inv = await res.json();
              if (inv && !inv.error) {
                setOriginalInvoiceId(inv.id || paramEditInvoiceId);
                setDocNo(inv.invoiceNo || inv.id);
                setIsCustomInvoiceNo(true);
                if (inv.customerId) setCustomerId(inv.customerId);
                if (inv.attention) setAttention(inv.attention);
                if (inv.date) setDate(inv.date.slice(0, 10));
                if (inv.dueDate) setDueDate(inv.dueDate.slice(0, 10));
                if (inv.deliveryDate) setDeliveryDate(inv.deliveryDate.slice(0, 10));
                if (inv.placeOfSupply) setPlaceOfSupply(inv.placeOfSupply);
                if (inv.modeOfPayment) setModeOfPayment(inv.modeOfPayment);
                if (inv.additionalInfo) setAdditionalInfo(inv.additionalInfo);
                if (inv.quotationNo) setQuotationNo(inv.quotationNo);
                if (inv.dispatchNo) setDispatchNo(inv.dispatchNo);
                if (inv.orderNo) setOrderNo(inv.orderNo);
                if (inv.poNo) setPoNo(inv.poNo);
                if (inv.customerVat) setCustomerVat(inv.customerVat);
                if (inv.notes) setNotes(inv.notes);
                if (inv.taxProfileId) setTaxProfileId(inv.taxProfileId);
                if (inv.isTaxInclusive !== undefined) setIsTaxInclusive(Boolean(inv.isTaxInclusive));
                if (inv.hideVatSeparately !== undefined) {
                  setHideVatSeparately(Boolean(Number(inv.hideVatSeparately) === 1));
                } else if (inv.taxProfileId === 'tp_vat18_absorbed' || inv.taxProfileId === 'tp_opt1_absorbed') {
                  setHideVatSeparately(true);
                } else if (inv.taxBreakdown) {
                  try {
                    const tb = typeof inv.taxBreakdown === 'string' ? JSON.parse(inv.taxBreakdown) : inv.taxBreakdown;
                    if (tb?.hideVatSeparately) setHideVatSeparately(true);
                  } catch (e) {}
                }
                if (inv.bankDetailId) setBankDetailId(inv.bankDetailId);
                if (inv.discount !== undefined) setDiscount(inv.discount);
                if (inv.discountType) setDiscountType(inv.discountType);
                if (inv.discountAmount !== undefined) setDiscountAmount(inv.discountAmount);
                if (inv.currency) setCurrency(inv.currency);
                if (inv.exchangeRate) setExchangeRate(Number(inv.exchangeRate) || 1);
                if (inv.invoiceType === 'commercial_invoice') {
                  setInvoiceTemplate('commercial_invoice');
                } else if (inv.invoiceType === 'tax_invoice') {
                  setInvoiceTemplate('tax_invoice');
                } else if (inv.invoiceType) {
                  setInvoiceTemplate('invoice');
                }
                if (inv.shippingTerms) setShippingTerms(inv.shippingTerms);
                if (inv.specialNote) setSpecialNote(inv.specialNote);
                if (inv.items) {
                  try {
                    const parsed = typeof inv.items === 'string' ? JSON.parse(inv.items) : inv.items;
                    if (Array.isArray(parsed) && parsed.length > 0) {
                      setItems(parsed.map((it: any) => ({
                        id: it.id || crypto.randomUUID(),
                        inventoryId: it.inventoryId || it.productId || '',
                        description: it.description || it.desc || '',
                        qty: Number(it.qty) || 1,
                        unitPrice: Number(it.unitPrice ?? it.price ?? 0),
                        taxRateId: ''
                      })));
                    }
                  } catch(e) {}
                }
                toast('Invoice details loaded for editing', 'success');
                return;
              }
            }
          } catch(e) {
            console.error('Failed to load invoice for editing:', e);
          }
        }
        if (paramOrderId) {
          let ord: any = null;
          // 1. Try single order endpoint
          try {
            const res = await fetch(`${import.meta.env.VITE_API_URL || '/api'}/finished-goods-orders/${paramOrderId}`);
            if (res.ok) {
              ord = await res.json();
            }
          } catch (e) {}

          // 2. Fallback to list search
          if (!ord) {
            try {
              const res = await fetch(`${import.meta.env.VITE_API_URL || '/api'}/finished-goods-orders`);
              if (res.ok) {
                const orders = await res.json();
                ord = (orders || []).find((o: any) => String(o.id) === String(paramOrderId) || String(o.orderNo) === String(paramOrderId));
              }
            } catch (e) {}
          }

          if (ord && isMounted) {
            setLoadedSourceOrder(ord);
            // Customer Matching
            const ordCustId = ord.customerId || '';
            const ordCustName = ord.customerName || '';
            const ordCustPhone = ord.customerPhone || '';
            const ordCustEmail = ord.customerEmail || '';
            const ordCustAddress = ord.deliveryAddress || '';

            const matchedCust = (ordCustId ? customers.find(c => c.id === ordCustId) : null) ||
              (ordCustName ? customers.find(c => (c.name && c.name.toLowerCase() === ordCustName.toLowerCase()) || (c.company && c.company.toLowerCase() === ordCustName.toLowerCase())) : null) ||
              (ordCustId ? leads.find(l => l.id === ordCustId) : null) ||
              (ordCustName ? leads.find(l => (l.name && l.name.toLowerCase() === ordCustName.toLowerCase()) || (l.company && l.company.toLowerCase() === ordCustName.toLowerCase())) : null);

            if (matchedCust) {
              setCustomerId(matchedCust.id);
              if (matchedCust.vat) setCustomerVat(matchedCust.vat);
            } else {
              const custId = ordCustId || `CUST-${ord.orderNo ? ord.orderNo.replace(/[^A-Za-z0-9_-]/g, '') : Date.now().toString().slice(-4)}`;
              const custObj = {
                id: custId,
                name: ordCustName || 'Customer',
                company: ordCustName || 'Customer',
                phone: ordCustPhone,
                email: ordCustEmail,
                address: ordCustAddress
              };
              setCustomCustomer(custObj);
              setCustomerId(custId);
            }

            if (ord.paidAmount) setLoadedOrderPaidAmount(Number(ord.paidAmount) || 0);
            setSourceOrder(ord);
            if (ord.orderNo) setOrderNo(ord.orderNo);
            if (ord.quotationNo) setQuotationNo(ord.quotationNo);
            if (ord.attention) setAttention(ord.attention);
            const rawPo = ord.customerPoNo || ord.poNo || ord.customerPo || ord.clientPo || '';
            if (rawPo) setPoNo(rawPo);
            // Parse all dispatches linked to this order
            let parsedDispatches: any[] = [];
            try {
              parsedDispatches = typeof ord.dispatches === 'string' ? JSON.parse(ord.dispatches || '[]') : (ord.dispatches || []);
            } catch (e) {
              parsedDispatches = [];
            }
            if (isMounted) setOrderDispatchesList(parsedDispatches);

            // Match specific dispatch(es) if requested via URL param
            const requestedDpList = (paramDispatchNos || paramDispatchNo || '')
              .split(',')
              .map(s => s.trim())
              .filter(Boolean);

            const matchedDpsFromUrl = (requestedDpList.length > 0 && parsedDispatches.length > 0)
              ? parsedDispatches.filter((d: any) =>
                  requestedDpList.includes(d.gatePassId) ||
                  requestedDpList.includes(d.dispatchNo) ||
                  requestedDpList.includes(d.id)
                )
              : [];

            const activeDp = matchedDpsFromUrl.length === 1 ? matchedDpsFromUrl[0] : null;

            const dpNo = matchedDpsFromUrl.length > 0
              ? matchedDpsFromUrl.map((d: any) => d.gatePassId || d.dispatchNo || d.id).filter(Boolean).join(', ')
              : (paramDispatchNos || paramDispatchNo || ord.gatePassNo || ord.gatePassId || ord.dispatchNo || '');

            if (dpNo) {
              setDispatchNo(dpNo);
              if (matchedDpsFromUrl.length > 0) {
                setSelectedDispatchIds(matchedDpsFromUrl.map((d: any) => d.gatePassId || d.dispatchNo || d.id).filter(Boolean));
              }
            } else {
              try {
                const gpRes = await fetch(`${import.meta.env.VITE_API_URL || '/api'}/gate-passes`);
                if (gpRes.ok) {
                  const allGps = await gpRes.json();
                  const matchedGp = (allGps || []).find((g: any) =>
                    (g.orderId && String(g.orderId) === String(ord.id)) ||
                    (ord.orderNo && g.orderNo && String(g.orderNo).trim().toLowerCase() === String(ord.orderNo).trim().toLowerCase())
                  );
                  if (matchedGp && isMounted) {
                    setDispatchNo(matchedGp.id);
                  }
                }
              } catch (e) {}
            }
            // Always default delivery/supply date to invoice date when creating new invoice
            setDeliveryDate(date);
            setPlaceOfSupply('Negombo');
            if (ord.paymentTerms) setNotes(ord.paymentTerms);

            // Tax & Financial Configuration: Strictly respect Sales Order tax profile & prevent double taxation
            const ordHasTax = Boolean(
              Number(ord.taxAmount) > 0 ||
              (ord.taxProfileId && ord.taxProfileId !== 'none' && ord.taxProfileId !== 'no_tax')
            );
            setTaxEnabled(ordHasTax);
            if (ord.taxProfileId && ord.taxProfileId !== 'none' && ord.taxProfileId !== 'no_tax') {
              setTaxProfileId(ord.taxProfileId);
            } else if (!ordHasTax) {
              setTaxProfileId('none');
            }

            const isOrderUsd = Boolean(
              ord.currency === 'USD' ||
              ord.isForeign ||
              ord.taxProfileId === 'tp_export_zero_rated' ||
              matchedCust?.isForeign ||
              matchedCust?.currency === 'USD'
            );
            if (isOrderUsd) {
              setCurrency('USD');
              setInvoiceTemplate('commercial_invoice');
              setTaxProfileId('tp_export_zero_rated');
            } else if (ord.currency) {
              setCurrency(ord.currency);
            }
            if (ord.exchangeRate) setExchangeRate(Number(ord.exchangeRate) || 1);

            // Discount resolution: Strictly preserve Sales Order discount value, type & prevent percent/amount confusion
            const ordSubtotal = Number(ord.subtotal || 0);
            const ordTotalPrice = Number(ord.totalPrice || 0);
            const ordTaxAmount = Number(ord.taxAmount || 0);
            const ordNetBase = ordTotalPrice > 0 ? Math.max(0, ordTotalPrice - ordTaxAmount) : ordSubtotal;
            const expectedDiscountAmount = ordSubtotal > ordNetBase ? Number((ordSubtotal - ordNetBase).toFixed(2)) : 0;

            let rawOrdDiscount = Number(ord.discount || 0);
            let rawOrdDiscountAmount = Number(ord.discountAmount || 0);
            let rawOrdDiscountType = String(ord.discountType || '').toLowerCase();

            // If order has no discount recorded, check its linked quotation
            if (rawOrdDiscount === 0 && rawOrdDiscountAmount === 0 && (ord.quoteId || ord.quotationNo)) {
              try {
                const qRes = await fetch(`${import.meta.env.VITE_API_URL || '/api'}/quotations`);
                if (qRes.ok) {
                  const allQ = await qRes.json();
                  const matchedQ = (allQ || []).find((qItem: any) => 
                    (ord.quoteId && String(qItem.id) === String(ord.quoteId)) ||
                    (ord.quotationNo && (qItem.quotationNo === ord.quotationNo || qItem.docNo === ord.quotationNo))
                  );
                  if (matchedQ) {
                    let parsedQ: any = {};
                    try { parsedQ = typeof matchedQ.data === 'string' ? JSON.parse(matchedQ.data) : (matchedQ.data || {}); } catch(e){}
                    rawOrdDiscountType = (parsedQ.custDiscountType || parsedQ.discountType) === 'amount' ? 'amount' : 'percent';
                    rawOrdDiscount = Number(parsedQ.custDiscount || parsedQ.discount || 0);
                    rawOrdDiscountAmount = Number(parsedQ.custDiscountAmount || parsedQ.custTotals?.discount || parsedQ.discountAmount || 0);
                  }
                }
              } catch(e) {}
            }

            let resolvedDiscountType: 'percent' | 'amount' = 'amount';
            let resolvedDiscount: number | string = 0;
            let resolvedDiscountAmount: number | string = 0;

            if (rawOrdDiscountType === 'percent' && rawOrdDiscount <= 100 && rawOrdDiscount > 0) {
              resolvedDiscountType = 'percent';
              resolvedDiscount = rawOrdDiscount;
              resolvedDiscountAmount = rawOrdDiscountAmount > 0 
                ? rawOrdDiscountAmount 
                : (expectedDiscountAmount > 0 ? expectedDiscountAmount : (ordSubtotal > 0 ? Number(((ordSubtotal * rawOrdDiscount) / 100).toFixed(2)) : 0));
            } else if (rawOrdDiscountAmount > 0) {
              resolvedDiscountType = 'amount';
              resolvedDiscountAmount = rawOrdDiscountAmount;
              resolvedDiscount = ordSubtotal > 0 ? Number(((rawOrdDiscountAmount / ordSubtotal) * 100).toFixed(2)) : 0;
            } else if (rawOrdDiscount > 0) {
              // If rawOrdDiscount > 100 or matches expectedDiscountAmount, it is strictly an LKR Amount!
              if (rawOrdDiscount > 100 || Math.abs(rawOrdDiscount - expectedDiscountAmount) <= 1.0) {
                resolvedDiscountType = 'amount';
                resolvedDiscountAmount = rawOrdDiscount;
                resolvedDiscount = ordSubtotal > 0 ? Number(((rawOrdDiscount / ordSubtotal) * 100).toFixed(2)) : 0;
              } else {
                resolvedDiscountType = 'percent';
                resolvedDiscount = rawOrdDiscount;
                resolvedDiscountAmount = ordSubtotal > 0 ? Number(((ordSubtotal * rawOrdDiscount) / 100).toFixed(2)) : 0;
              }
            } else if (expectedDiscountAmount > 0) {
              resolvedDiscountType = 'amount';
              resolvedDiscountAmount = expectedDiscountAmount;
              resolvedDiscount = ordSubtotal > 0 ? Number(((expectedDiscountAmount / ordSubtotal) * 100).toFixed(2)) : 0;
            }

            // In case of partial dispatch note(s), proportion the discount amount accordingly
            if (matchedDpsFromUrl.length > 0 && Number(ord.qty || 1) > 0 && resolvedDiscountType === 'amount' && Number(resolvedDiscountAmount) > 0) {
              const ordQ = Math.max(1, Number(ord.qty || 1));
              const dpQ = matchedDpsFromUrl.reduce((s: number, d: any) => s + Number(d.dispatchedQty || 1), 0);
              const ratio = Math.min(1, dpQ / ordQ);
              resolvedDiscountAmount = Number((Number(resolvedDiscountAmount) * ratio).toFixed(2));
            }

            setDiscountType(resolvedDiscountType);
            setDiscount(resolvedDiscount);
            setDiscountAmount(resolvedDiscountAmount);

            // Parse items — If specific partial dispatch(es) are chosen, load their exact items/quantities!
            const lineItems: any[] = [];
            let fullOrdItems: any[] = [];
            if (ord.items) {
              try {
                fullOrdItems = typeof ord.items === 'string' ? JSON.parse(ord.items) : ord.items;
              } catch (e) {}
            }

            if (matchedDpsFromUrl.length > 0) {
              for (const targetDp of matchedDpsFromUrl) {
                const dpLabel = targetDp.gatePassId || targetDp.dispatchNo || targetDp.id;
                let dpItems = targetDp.items;
                if (typeof dpItems === 'string') {
                  try { dpItems = JSON.parse(dpItems); } catch (e) { dpItems = []; }
                }
                if (Array.isArray(dpItems) && dpItems.length > 0) {
                  for (const it of dpItems) {
                    const desc = it.description || it.productName || it.desc || it.name || '';
                    let resolvedPrice = Number(it.unitPrice ?? it.price ?? 0);
                    if (!resolvedPrice && Array.isArray(fullOrdItems) && fullOrdItems.length > 0) {
                      const matchedOrdItem = fullOrdItems.find((oi: any) =>
                        (oi.productId && it.productId && oi.productId === it.productId) ||
                        (oi.description && it.description && oi.description === it.description)
                      );
                      if (matchedOrdItem) resolvedPrice = Number(matchedOrdItem.unitPrice ?? matchedOrdItem.price ?? 0);
                    }
                    if (!resolvedPrice && ord.unitPrice) resolvedPrice = Number(ord.unitPrice);

                    lineItems.push({
                      id: crypto.randomUUID(),
                      inventoryId: it.productId || it.inventoryId || '',
                      description: `${desc || ord.productName || 'Order Item'}${matchedDpsFromUrl.length > 1 ? ` [${dpLabel}]` : ''}`,
                      qty: Number(it.qty) || 1,
                      unitPrice: resolvedPrice,
                      taxRateId: ''
                    });
                  }
                } else if (ord.productName) {
                  lineItems.push({
                    id: crypto.randomUUID(),
                    inventoryId: ord.productId || '',
                    description: `${ord.productName}${ord.productSku ? ` (${ord.productSku})` : ''}${matchedDpsFromUrl.length > 1 ? ` [${dpLabel}]` : ''}`,
                    qty: Number(targetDp.dispatchedQty) || 1,
                    unitPrice: Number(ord.unitPrice) || 0,
                    taxRateId: ''
                  });
                }
              }
            } else if (Array.isArray(fullOrdItems) && fullOrdItems.length > 0) {
              for (const it of fullOrdItems) {
                const desc = it.description || it.productName || it.desc || it.name || '';
                const resolvedPrice = Number(it.unitPrice ?? it.price ?? ord.unitPrice ?? 0);
                lineItems.push({
                  id: crypto.randomUUID(),
                  inventoryId: it.productId || it.inventoryId || '',
                  description: desc || ord.productName || 'Order Item',
                  qty: Number(it.qty) || 1,
                  unitPrice: resolvedPrice,
                  taxRateId: ''
                });
              }
            } else if (ord.productName) {
              lineItems.push({
                id: crypto.randomUUID(),
                inventoryId: ord.productId || '',
                description: ord.productName + (ord.productSku ? ` (${ord.productSku})` : ''),
                qty: Number(ord.qty) || 1,
                unitPrice: Number(ord.unitPrice) || 0,
                taxRateId: ''
              });
            }

            // Double Taxation Prevention & Inclusivity Resolution:
            const ordTotal = Number(ord.totalPrice || 0);
            const ordSub = Number(ord.subtotal || 0);
            const ordQty = Number(ord.qty) || 1;
            const lineItemsSum = lineItems.reduce((acc: number, it: any) => acc + (Number(it.qty || 1) * Number(it.unitPrice || 0)), 0);
            const primaryUnitPrice = lineItems.length > 0 ? Number(lineItems[0].unitPrice || 0) : Number(ord.unitPrice || 0);

            let resolvedIsTaxInclusive = false;
            if (ord.isTaxInclusive !== undefined && ord.isTaxInclusive !== null) {
              resolvedIsTaxInclusive = Boolean(Number(ord.isTaxInclusive));
            } else if (String(ord.quotationNo || '').startsWith('PQ') || ord.orderSource === 'ready_made') {
              resolvedIsTaxInclusive = true;
            }

            const expectedInclusiveUnitPrice = ordQty > 0 ? (ordTotal / ordQty) : 0;
            const expectedExclusiveUnitPrice = ordQty > 0 ? (ordSub / ordQty) : 0;

            if (ordHasTax) {
              if (ordTotal > 0 && Math.abs(lineItemsSum - ordTotal) <= 1.0) {
                // Loaded line items sum up to the total order amount that already has tax included
                resolvedIsTaxInclusive = true;
              } else if (ordSub > 0 && Math.abs(lineItemsSum - ordSub) <= 1.0) {
                // Loaded line items sum up to pre-tax subtotal
                resolvedIsTaxInclusive = false;
              } else if (expectedInclusiveUnitPrice > 0 && Math.abs(primaryUnitPrice - expectedInclusiveUnitPrice) <= 0.05) {
                // Unit price matches the tax-inclusive price per unit
                resolvedIsTaxInclusive = true;
              } else if (expectedExclusiveUnitPrice > 0 && Math.abs(primaryUnitPrice - expectedExclusiveUnitPrice) <= 0.05) {
                // Unit price matches the tax-exclusive base price per unit
                resolvedIsTaxInclusive = false;
              }
            } else {
              resolvedIsTaxInclusive = false;
            }

            setIsTaxInclusive(resolvedIsTaxInclusive);

            if (lineItems.length > 0) {
              setItems(lineItems);
            }
            if (matchedDpsFromUrl.length > 0) {
              toast(`Loaded ${matchedDpsFromUrl.length} dispatch note(s) (${dpNo}) from Sales Order ${ord.orderNo || ord.id}!`, 'success');
            } else {
              toast(`Loaded details and ${lineItems.length} item(s) from Sales Order ${ord.orderNo || ord.id}!`, 'success');
            }
          }
        } else if (paramQuoteId) {
          let q: any = null;

          // 1. Dedicated single quotation endpoint
          try {
            const res = await fetch(`${import.meta.env.VITE_API_URL || '/api'}/quotations/single/${paramQuoteId}`);
            if (res.ok) {
              q = await res.json();
            }
          } catch (e) {}

          // 2. Standard quotation route with fallback
          if (!q) {
            try {
              const res = await fetch(`${import.meta.env.VITE_API_URL || '/api'}/quotations/${paramQuoteId}`);
              if (res.ok) {
                const data = await res.json();
                q = Array.isArray(data) ? (data.find((d: any) => d.id === paramQuoteId || d.quotationNo === paramQuoteId) || data[0]) : data;
              }
            } catch (e) {}
          }

          // 3. Fallback to all quotations
          if (!q) {
            try {
              const res = await fetch(`${import.meta.env.VITE_API_URL || '/api'}/quotations`);
              if (res.ok) {
                const allQuotes = await res.json();
                q = (allQuotes || []).find((it: any) => String(it.id) === String(paramQuoteId) || String(it.quotationNo) === String(paramQuoteId) || String(it.docNo) === String(paramQuoteId));
              }
            } catch (e) {}
          }

          if (q && isMounted) {
            setLoadedSourceQuote(q);
            const parsed = typeof q.data === 'string' ? JSON.parse(q.data) : (q.data || {});

            let matchedSoForQuote: any = null;
            try {
              const soRes = await fetch(`${import.meta.env.VITE_API_URL || '/api'}/finished-goods-orders`);
              if (soRes.ok) {
                const allSos = await soRes.json();
                matchedSoForQuote = (allSos || []).find((s: any) =>
                  (s.quoteId && String(s.quoteId) === String(q.id)) ||
                  (qNo && s.quotationNo && String(s.quotationNo).trim().toLowerCase() === String(qNo).trim().toLowerCase())
                );
              }
            } catch (soFindErr) {
              console.warn('Could not query sales orders for quote:', soFindErr);
            }

            // Customer Resolution
            const qCustId = (matchedSoForQuote && matchedSoForQuote.customerId) || q.matchedCustomerId || q.leadId || parsed.leadId || '';
            const qCustName = (matchedSoForQuote && (matchedSoForQuote.customerName || matchedSoForQuote.customerCompany)) || q.leadCompany || q.leadName || parsed.customerCompany || parsed.customerName || '';
            const qCustAddress = (matchedSoForQuote && matchedSoForQuote.deliveryAddress) || q.leadAddress || parsed.customerAddress || '';
            const qCustPhone = q.leadPhone || '';
            const qCustEmail = q.leadEmail || '';
            const qVat = (matchedSoForQuote && matchedSoForQuote.vatNo) || parsed.vatNo || parsed.tinNo || q.leadVat || '';

            const matchedCust = (qCustId ? customers.find(c => c.id === qCustId) : null) ||
              (qCustName ? customers.find(c => (c.name && c.name.toLowerCase() === qCustName.toLowerCase()) || (c.company && c.company.toLowerCase() === qCustName.toLowerCase())) : null) ||
              (qCustId ? leads.find(l => l.id === qCustId) : null) ||
              (qCustName ? leads.find(l => (l.name && l.name.toLowerCase() === qCustName.toLowerCase()) || (l.company && l.company.toLowerCase() === qCustName.toLowerCase())) : null);

            if (matchedCust) {
              setCustomerId(matchedCust.id);
              if (matchedCust.vat || qVat) setCustomerVat(matchedCust.vat || qVat);
            } else {
              const fallbackCustId = qCustId || `CUST-QUO-${Date.now().toString().slice(-4)}`;
              const custObj = {
                id: fallbackCustId,
                name: qCustName || 'Customer',
                company: qCustName || 'Customer',
                address: qCustAddress,
                phone: qCustPhone,
                email: qCustEmail,
                vat: qVat
              };
              setCustomCustomer(custObj);
              setCustomerId(fallbackCustId);
              if (qVat) setCustomerVat(qVat);
            }

            const qNo = q.quotationNo || q.docNo || parsed.quotationNo || q.quoNo || '';
            if (qNo) setQuotationNo(qNo);
            const rawQuotePo = (matchedSoForQuote && matchedSoForQuote.customerPoNo) || q.customerPoNo || parsed.customerPoNo || q.poNo || parsed.poNo || '';
            if (rawQuotePo) setPoNo(rawQuotePo);
            if (parsed.attention || q.attention) setAttention(parsed.attention || q.attention);
            if (parsed.custTerms || parsed.paymentTerms || parsed.terms) setNotes(parsed.custTerms || parsed.paymentTerms || parsed.terms);

            // If Sales Order exists for this quotation, STRICTLY use Sales Order's rates, discounts, taxes & items!
            if (matchedSoForQuote) {
              const soHasTax = Boolean(
                Number(matchedSoForQuote.taxAmount) > 0 ||
                (matchedSoForQuote.taxProfileId && matchedSoForQuote.taxProfileId !== 'none' && matchedSoForQuote.taxProfileId !== 'no_tax')
              );
              setTaxEnabled(soHasTax);
              if (matchedSoForQuote.taxProfileId && matchedSoForQuote.taxProfileId !== 'none' && matchedSoForQuote.taxProfileId !== 'no_tax') {
                setTaxProfileId(matchedSoForQuote.taxProfileId);
              } else if (!soHasTax) {
                setTaxProfileId('none');
              }
              if (matchedSoForQuote.currency) setCurrency(matchedSoForQuote.currency);
              if (matchedSoForQuote.exchangeRate) setExchangeRate(Number(matchedSoForQuote.exchangeRate) || 1);

              if (matchedSoForQuote.isTaxInclusive !== undefined && matchedSoForQuote.isTaxInclusive !== null) {
                setIsTaxInclusive(Boolean(Number(matchedSoForQuote.isTaxInclusive)));
              }

              // Discount from Sales Order
              const soDiscType = String(matchedSoForQuote.discountType || 'amount').toLowerCase() === 'percent' ? 'percent' : 'amount';
              const soDisc = Number(matchedSoForQuote.discount || 0);
              const soDiscAmount = Number(matchedSoForQuote.discountAmount || 0);
              setDiscountType(soDiscType);
              setDiscount(soDisc);
              setDiscountAmount(soDiscAmount);
            } else {
              if (parsed.selectedProfileId || parsed.taxProfileId) setTaxProfileId(parsed.selectedProfileId || parsed.taxProfileId);
              if (parsed.taxEnabled !== undefined) setTaxEnabled(Boolean(parsed.taxEnabled));
              if (parsed.bankDetailId) setBankDetailId(parsed.bankDetailId);

              // Auto-detect Product Quotation (prices are tax inclusive)
              const isProdQuote = Boolean(
                q.isProductQuotation ||
                parsed.isProductQuotation ||
                q.quotationCategory === 'product' ||
                parsed.quotationCategory === 'product' ||
                String(qNo).startsWith('PQ') ||
                Array.isArray(parsed.custItems)
              );
              if (isProdQuote) {
                setIsTaxInclusive(true);
              }

              // Calculate loaded line items sum
              const rawCustItems = parsed.custItems || parsed.items || [];
              const tempLines: any[] = [];
              if (Array.isArray(rawCustItems) && rawCustItems.length > 0) {
                for (const it of rawCustItems) {
                  const desc = it.desc || it.description || it.name || it.text || '';
                  if (!desc && !it.unitPrice && !it.amount) continue;
                  tempLines.push({
                    qty: Number(it.qty) || 1,
                    unitPrice: Number(it.unitPrice ?? it.price ?? it.unitCost ?? 0)
                  });
                }
              }
              const quoteItemsSum = tempLines.reduce((s, it) => s + (Number(it.qty || 1) * Number(it.unitPrice || 0)), 0);
              const quoteSubtotal = Number(parsed.custTotals?.subtotal || parsed.subtotal || quoteItemsSum);

              // Discount Resolution from quotation
              const rawQuoteDiscType = (parsed.custDiscountType || parsed.discountType) === 'amount' ? 'amount' : 'percent';
              let rawQuoteDiscount = Number(parsed.custDiscount || parsed.discount || 0);
              let rawQuoteDiscountAmount = Number(parsed.custDiscountAmount || parsed.custTotals?.discount || parsed.discountAmount || 0);

              let resolvedQuoteDiscountType: 'percent' | 'amount' = rawQuoteDiscType;
              let resolvedQuoteDiscount: number | string = 0;
              let resolvedQuoteDiscountAmount: number | string = 0;

              if (rawQuoteDiscType === 'percent' && rawQuoteDiscount > 0 && rawQuoteDiscount <= 100) {
                resolvedQuoteDiscountType = 'percent';
                resolvedQuoteDiscount = rawQuoteDiscount;
                resolvedQuoteDiscountAmount = rawQuoteDiscountAmount > 0 
                  ? rawQuoteDiscountAmount 
                  : (quoteSubtotal > 0 ? Number(((quoteSubtotal * rawQuoteDiscount) / 100).toFixed(2)) : 0);
              } else if (rawQuoteDiscountAmount > 0) {
                resolvedQuoteDiscountType = 'amount';
                resolvedQuoteDiscountAmount = rawQuoteDiscountAmount;
                resolvedQuoteDiscount = quoteSubtotal > 0 ? Number(((rawQuoteDiscountAmount / quoteSubtotal) * 100).toFixed(2)) : 0;
              } else if (rawQuoteDiscount > 0) {
                if (rawQuoteDiscount > 100) {
                  resolvedQuoteDiscountType = 'amount';
                  resolvedQuoteDiscountAmount = rawQuoteDiscount;
                  resolvedQuoteDiscount = quoteSubtotal > 0 ? Number(((rawQuoteDiscount / quoteSubtotal) * 100).toFixed(2)) : 0;
                } else {
                  resolvedQuoteDiscountType = 'percent';
                  resolvedQuoteDiscount = rawQuoteDiscount;
                  resolvedQuoteDiscountAmount = quoteSubtotal > 0 ? Number(((quoteSubtotal * rawQuoteDiscount) / 100).toFixed(2)) : 0;
                }
              }

              setDiscountType(resolvedQuoteDiscountType);
              setDiscount(resolvedQuoteDiscount);
              setDiscountAmount(resolvedQuoteDiscountAmount);
            }

            // Extract Line items: Check if Sales Order items exist first so modified rates take precedence!
            let lineItems: any[] = [];
            if (matchedSoForQuote && matchedSoForQuote.items) {
              try {
                const soItems = typeof matchedSoForQuote.items === 'string' ? JSON.parse(matchedSoForQuote.items) : matchedSoForQuote.items;
                if (Array.isArray(soItems) && soItems.length > 0) {
                  lineItems = soItems.map((it: any) => ({
                    id: crypto.randomUUID(),
                    inventoryId: it.productId || it.inventoryId || '',
                    description: it.description || it.productName || it.desc || it.name || 'Order Item',
                    qty: Number(it.qty) || 1,
                    unitPrice: Number(it.unitPrice ?? it.price ?? 0),
                    taxRateId: ''
                  }));
                }
              } catch (e) {}
            }

            if (lineItems.length === 0) {
              const rawCustItems = parsed.custItems || parsed.items || [];
              if (Array.isArray(rawCustItems) && rawCustItems.length > 0) {
                for (const it of rawCustItems) {
                  const desc = it.desc || it.description || it.name || it.text || '';
                  if (!desc && !it.unitPrice && !it.amount) continue;
                  lineItems.push({
                    id: crypto.randomUUID(),
                    inventoryId: it.productId || it.inventoryId || '',
                    description: desc || 'Quotation Item',
                    qty: Number(it.qty) || 1,
                    unitPrice: Number(it.unitPrice ?? it.price ?? it.unitCost ?? 0),
                    taxRateId: ''
                  });
                }
              }
            }

            // Fallback: If no line items yet, check jobItems or subject
            if (lineItems.length === 0) {
              if (Array.isArray(parsed.jobItems) && parsed.jobItems.length > 0) {
                const jiText = parsed.jobItems.map((j: any) => j.text || j.desc || '').filter(Boolean).join('\n• ');
                const desc = (parsed.subject ? `${parsed.subject}\n• ` : '') + (jiText || 'Custom Machining Job');
                lineItems.push({
                  id: crypto.randomUUID(),
                  inventoryId: '',
                  description: desc,
                  qty: Number(parsed.jobQty) || 1,
                  unitPrice: Number(q.totalAmount || q.customAmount || parsed.custTotals?.total || 0),
                  taxRateId: ''
                });
              } else if (parsed.subject || q.totalAmount) {
                lineItems.push({
                  id: crypto.randomUUID(),
                  inventoryId: '',
                  description: parsed.subject || `Quotation ${qNo || q.id}`,
                  qty: Number(parsed.jobQty) || 1,
                  unitPrice: Number(q.totalAmount || q.customAmount || 0),
                  taxRateId: ''
                });
              }
            }

            if (lineItems.length > 0) {
              setItems(lineItems);
            }

            // Auto-detect linked Sales Order & Gate Pass / Dispatch No for this quotation
            try {
              let matchedSo: any = matchedSoForQuote;
              if (!matchedSo) {
                // 1. Look for linked Finished Goods / Sales Order
                const soRes = await fetch(`${import.meta.env.VITE_API_URL || '/api'}/finished-goods-orders`);
                if (soRes.ok) {
                  const allSos = await soRes.json();
                  matchedSo = (allSos || []).find((s: any) =>
                    (s.quoteId && String(s.quoteId) === String(q.id)) ||
                    (qNo && s.quotationNo && String(s.quotationNo).trim().toLowerCase() === String(qNo).trim().toLowerCase())
                  );
                }
              }
              if (matchedSo && isMounted) {
                if (matchedSo.orderNo) setOrderNo(matchedSo.orderNo);
                if (matchedSo.deliveryAddress) setPlaceOfSupply(matchedSo.deliveryAddress);
                // Always default delivery/supply date to invoice date when creating new invoice
                setDeliveryDate(date);
                const soDispatch = matchedSo.gatePassNo || matchedSo.gatePassId || matchedSo.dispatchNo;
                if (soDispatch) {
                  setDispatchNo(soDispatch);
                }
              }

              // 2. Look for linked Gate Pass (Goods Delivery / Dispatch Note)
              const gpRes = await fetch(`${import.meta.env.VITE_API_URL || '/api'}/gate-passes`);
              if (gpRes.ok) {
                const allGps = await gpRes.json();
                const matchedGp = (allGps || []).find((g: any) =>
                  (g.quoteId && String(g.quoteId) === String(q.id)) ||
                  (qNo && g.quoNo && String(g.quoNo).trim().toLowerCase() === String(qNo).trim().toLowerCase()) ||
                  (matchedSo && g.orderId && String(g.orderId) === String(matchedSo.id)) ||
                  (matchedSo && matchedSo.orderNo && g.orderNo && String(g.orderNo).trim().toLowerCase() === String(matchedSo.orderNo).trim().toLowerCase())
                );
                if (matchedGp && isMounted) {
                  setDispatchNo(matchedGp.id);
                  if (matchedGp.address) setPlaceOfSupply(matchedGp.address);
                }
              }
            } catch (soGpErr) {
              console.warn('Could not auto-link sales order or gate pass for quote:', soGpErr);
            }

            toast(`Loaded details and ${lineItems.length} item(s) from Quotation ${qNo || q.id}!`, 'success');
          }
        } else if (paramDispatchNos || (paramDispatchNo && !paramOrderId && !paramQuoteId)) {
          const requestedIds = (paramDispatchNos || paramDispatchNo || '')
            .split(',')
            .map(s => s.trim())
            .filter(Boolean);
          if (requestedIds.length > 0) {
            const gpRes = await fetch(`${import.meta.env.VITE_API_URL || '/api'}/gate-passes`);
            if (gpRes.ok) {
              const allGps = await gpRes.json();
              const reqSet = new Set(requestedIds.map(s => s.toLowerCase()));
              const chosen = (allGps || []).filter((g: any) =>
                reqSet.has(String(g.id || '').toLowerCase()) ||
                (g.passNo && reqSet.has(String(g.passNo).toLowerCase()))
              );
              if (chosen.length > 0 && isMounted) {
                applyGatePassesToInvoice(chosen, allSalesOrders);
              }
            }
          }
        } else if (paramServiceJobId) {
          const sjRes = await fetch(`${import.meta.env.VITE_API_URL || '/api'}/production/service-jobs/${encodeURIComponent(paramServiceJobId)}`);
          if (sjRes.ok && isMounted) {
            const job = await sjRes.json();
            const matchedCust = customers.find((c: any) =>
              (job.customerId && String(c.id) === String(job.customerId)) ||
              (job.customerCompany && c.company && c.company.toLowerCase() === String(job.customerCompany).toLowerCase()) ||
              (job.customerName && c.name && c.name.toLowerCase() === String(job.customerName).toLowerCase())
            );
            if (matchedCust) {
              setCustomerId(matchedCust.id);
              if (matchedCust.vat) setCustomerVat(matchedCust.vat);
            } else {
              const custId = job.customerId || `CUST-${job.jobNo}`;
              setCustomCustomer({
                id: custId,
                name: job.customerName || 'Customer',
                company: job.customerCompany || job.customerName || '',
                phone: job.contactPhone || ''
              });
              setCustomerId(custId);
            }
            if (job.contactPerson) setAttention(job.contactPerson);
            if (job.outwardGatePassNo || job.inwardGatePassNo) {
              setDispatchNo(job.outwardGatePassNo || job.inwardGatePassNo);
            }
            const jobItems = Array.isArray(job.items) && job.items.length > 0
              ? job.items
              : [{ itemName: job.itemName, modelNo: job.modelNo, serialNo: job.serialNo, qty: 1, findings: job.findings }];
            const resolvedJobCost = Number(job.quotationAmount || 0) > 0
              ? Number(job.quotationAmount)
              : (Number(job.estimatedRepairCost || 0) > 0
                  ? Number(job.estimatedRepairCost)
                  : Number(job.inspectionFee || 0));
            const mappedItems = jobItems.map((it: any, idx: number) => {
              const descParts = [
                `Service & Inspection: ${it.itemName || 'Equipment'}`,
                it.modelNo ? `Model: ${it.modelNo}` : '',
                it.serialNo ? `S/N: ${it.serialNo}` : '',
                it.findings ? `Findings: ${it.findings}` : ''
              ].filter(Boolean);
              return {
                id: String(Date.now() + idx),
                description: descParts.join(' | '),
                qty: Number(it.qty || 1),
                unitPrice: idx === 0 ? resolvedJobCost : 0
              };
            });
            if (mappedItems.length > 0) setItems(mappedItems);
            setNotes(`Service & Inspection Request: ${job.jobNo}${job.dismantleWorkOrderNo ? ` | WO: ${job.dismantleWorkOrderNo}` : ''}`);
            toast(`Loaded ${mappedItems.length} item(s) from Service Request ${job.jobNo}!`, 'success');
          }
        }
      } catch (e) {
        console.error('Failed to pre-fill invoice:', e);
      }
    };

    loadSourceData();
    return () => { isMounted = false; };
  }, [paramOrderId, paramQuoteId, paramEditInvoiceId, paramDispatchNo, paramDispatchNos, paramServiceJobId, customers.length, leads.length]);

  // Handle toggling one or multiple dispatches into one Invoice (or reverting to Full Order)
  const handleToggleDispatchForInvoice = (dpId: string) => {
    if (!loadedSourceOrder) return;

    if (dpId === 'all') {
      setSelectedDispatchIds([]);
      setDispatchNo(loadedSourceOrder.gatePassNo || loadedSourceOrder.gatePassId || loadedSourceOrder.dispatchNo || '');
      let fullItems: any[] = [];
      try {
        fullItems = typeof loadedSourceOrder.items === 'string' ? JSON.parse(loadedSourceOrder.items || '[]') : (loadedSourceOrder.items || []);
      } catch (e) {
        fullItems = [];
      }
      if (Array.isArray(fullItems) && fullItems.length > 0) {
        setItems(fullItems.map((it: any) => ({
          id: crypto.randomUUID(),
          inventoryId: it.productId || it.inventoryId || '',
          description: it.description || it.productName || it.name || loadedSourceOrder.productName || 'Order Item',
          qty: Number(it.qty) || 1,
          unitPrice: Number(it.unitPrice ?? it.price ?? 0),
          taxRateId: ''
        })));
      } else if (loadedSourceOrder.productName) {
        setItems([{
          id: crypto.randomUUID(),
          inventoryId: loadedSourceOrder.productId || '',
          description: loadedSourceOrder.productName + (loadedSourceOrder.productSku ? ` (${loadedSourceOrder.productSku})` : ''),
          qty: Number(loadedSourceOrder.qty) || 1,
          unitPrice: Number(loadedSourceOrder.unitPrice) || 0,
          taxRateId: ''
        }]);
      }
      toast('Switched to Full Sales Order items', 'info');
      return;
    }

    const nextIds = selectedDispatchIds.includes(dpId)
      ? selectedDispatchIds.filter(id => id !== dpId)
      : [...selectedDispatchIds, dpId];

    if (nextIds.length === 0) {
      handleToggleDispatchForInvoice('all');
      return;
    }

    setSelectedDispatchIds(nextIds);

    const selectedDps = orderDispatchesList.filter((d: any) => {
      const key = d.gatePassId || d.dispatchNo || d.id;
      return nextIds.includes(key);
    });
    if (selectedDps.length === 0) return;

    const combinedDpNos = selectedDps.map((d: any) => d.gatePassId || d.dispatchNo || d.id).filter(Boolean);
    setDispatchNo(combinedDpNos.join(', '));

    const latestDate = selectedDps.map((d: any) => d.date).filter(Boolean).sort().pop();
    if (latestDate) setDeliveryDate(String(latestDate).slice(0, 10));

    let fullOrdItems: any[] = [];
    try {
      fullOrdItems = typeof loadedSourceOrder.items === 'string' ? JSON.parse(loadedSourceOrder.items || '[]') : (loadedSourceOrder.items || []);
    } catch (e) {}

    const newLines: any[] = [];
    let totalSelectedQty = 0;

    for (const targetDp of selectedDps) {
      const dpLabel = targetDp.gatePassId || targetDp.dispatchNo || targetDp.id;
      let dpItems = targetDp.items;
      if (typeof dpItems === 'string') {
        try { dpItems = JSON.parse(dpItems); } catch (e) { dpItems = []; }
      }

      if (Array.isArray(dpItems) && dpItems.length > 0) {
        for (const it of dpItems) {
          const desc = it.description || it.productName || it.name || '';
          let resolvedPrice = Number(it.unitPrice ?? it.price ?? 0);
          if (!resolvedPrice) {
            const matchedOrdItem = (fullOrdItems || []).find((oi: any) =>
              (oi.productId && it.productId && oi.productId === it.productId) ||
              (oi.description && it.description && oi.description === it.description)
            );
            if (matchedOrdItem) resolvedPrice = Number(matchedOrdItem.unitPrice ?? matchedOrdItem.price ?? 0);
          }
          if (!resolvedPrice && loadedSourceOrder.unitPrice) resolvedPrice = Number(loadedSourceOrder.unitPrice);

          const lineQty = Number(it.qty) || 1;
          totalSelectedQty += lineQty;
          newLines.push({
            id: crypto.randomUUID(),
            inventoryId: it.productId || it.inventoryId || '',
            description: `${desc || loadedSourceOrder.productName || 'Order Item'}${selectedDps.length > 1 ? ` [${dpLabel}]` : ''}`,
            qty: lineQty,
            unitPrice: resolvedPrice,
            taxRateId: ''
          });
        }
      } else {
        const lineQty = Number(targetDp.dispatchedQty) || 1;
        totalSelectedQty += lineQty;
        newLines.push({
          id: crypto.randomUUID(),
          inventoryId: loadedSourceOrder.productId || '',
          description: `${loadedSourceOrder.productName}${loadedSourceOrder.productSku ? ` (${loadedSourceOrder.productSku})` : ''}${selectedDps.length > 1 ? ` [${dpLabel}]` : ''}`,
          qty: lineQty,
          unitPrice: Number(loadedSourceOrder.unitPrice) || 0,
          taxRateId: ''
        });
      }
    }

    if (newLines.length > 0) {
      setItems(newLines);
      if (loadedSourceOrder.discount) {
        if (loadedSourceOrder.discountType === 'percent') {
          setDiscount(loadedSourceOrder.discount);
        } else {
          const totalOrdQty = Math.max(1, Number(loadedSourceOrder.qty || 1));
          const ratio = Math.min(1, totalSelectedQty / totalOrdQty);
          setDiscountAmount(Number(((Number(loadedSourceOrder.discountAmount || loadedSourceOrder.discount) * ratio)).toFixed(2)));
        }
      }
      toast(`Loaded ${selectedDps.length} dispatch note${selectedDps.length > 1 ? 's' : ''}: ${combinedDpNos.join(', ')}`, 'success');
    }
  };

  const openGatePassPicker = async () => {
    setGatePassPickerOpen(true);
    setLoadingGatePasses(true);
    setGatePassSearch('');
    const existingIds = dispatchNo
      ? dispatchNo.split(',').map(s => s.trim()).filter(Boolean)
      : [];
    setPickedGatePassIds(existingIds);
    try {
      const res = await fetch(`${import.meta.env.VITE_API_URL || '/api'}/gate-passes`);
      if (res.ok) {
        const rows = await res.json();
        setAllGatePasses(Array.isArray(rows) ? rows : []);
      }
    } catch (e) {
      toast('Failed to load gate passes', 'error');
    } finally {
      setLoadingGatePasses(false);
    }
  };

  const applyGatePassesToInvoice = (chosen: any[], ordersSource: any[]) => {
    if (!chosen || chosen.length === 0) return;

    const custIds = new Set(chosen.map((g: any) => String(g.customerId || '').trim()).filter(Boolean));
    if (custIds.size > 1) {
      toast('Selected dispatch notes belong to different customers!', 'error');
      return;
    }

    const newLines: any[] = [];
    const dpNos: string[] = [];
    const soNos = new Set<string>(orderNo ? orderNo.split(',').map(s => s.trim()).filter(Boolean) : []);
    const quoNos = new Set<string>(quotationNo ? quotationNo.split(',').map(s => s.trim()).filter(Boolean) : []);
    const poNos = new Set<string>(poNo ? poNo.split(',').map(s => s.trim()).filter(Boolean) : []);

    for (const gp of chosen) {
      const gpRef = gp.passNo || gp.id;
      dpNos.push(gpRef);
      if (gp.orderNo) soNos.add(String(gp.orderNo).trim());
      if (gp.displayQuoNo || gp.quoNo) quoNos.add(String(gp.displayQuoNo || gp.quoNo).trim());

      const matchedOrder = (ordersSource || []).find((o: any) =>
        (gp.orderId && String(o.id) === String(gp.orderId)) ||
        (gp.orderNo && o.orderNo && String(o.orderNo).trim().toLowerCase() === String(gp.orderNo).trim().toLowerCase())
      );

      if (matchedOrder?.quotationNo) quoNos.add(String(matchedOrder.quotationNo).trim());
      const ordPo = matchedOrder?.customerPoNo || matchedOrder?.poNo || matchedOrder?.customerPo || matchedOrder?.clientPo;
      if (ordPo) poNos.add(String(ordPo).trim());

      let ordItems: any[] = [];
      if (matchedOrder?.items) {
        try {
          ordItems = typeof matchedOrder.items === 'string' ? JSON.parse(matchedOrder.items) : matchedOrder.items;
        } catch {}
      }

      let gpItems: any[] = [];
      if (gp.items) {
        try {
          gpItems = typeof gp.items === 'string' ? JSON.parse(gp.items) : gp.items;
        } catch {}
      }

      if (Array.isArray(gpItems) && gpItems.length > 0) {
        for (const it of gpItems) {
          const desc = it.description || it.items || it.desc || it.productName || 'Dispatched Item';
          let resolvedPrice = Number(it.unitPrice ?? it.price ?? 0);
          if (!resolvedPrice && ordItems.length > 0) {
            const m = ordItems.find((oi: any) =>
              (oi.productId && it.productId && oi.productId === it.productId) ||
              (oi.description && desc && oi.description.toLowerCase() === desc.toLowerCase())
            );
            if (m) resolvedPrice = Number(m.unitPrice ?? m.price ?? 0);
          }
          if (!resolvedPrice && matchedOrder?.unitPrice) resolvedPrice = Number(matchedOrder.unitPrice);

          newLines.push({
            id: crypto.randomUUID(),
            inventoryId: it.productId || it.inventoryId || '',
            description: chosen.length > 1 ? `${desc} [${gpRef}]` : desc,
            hsCode: '8473-30-90',
            countryOfOrigin: 'Sri Lanka',
            qty: Number(it.qty) || 1,
            unitPrice: resolvedPrice,
            taxRateId: ''
          });
        }
      } else if (matchedOrder?.productName) {
        newLines.push({
          id: crypto.randomUUID(),
          inventoryId: matchedOrder.productId || '',
          description: chosen.length > 1 ? `${matchedOrder.productName} [${gpRef}]` : matchedOrder.productName,
          hsCode: '8473-30-90',
          countryOfOrigin: 'Sri Lanka',
          qty: Number(matchedOrder.qty) || 1,
          unitPrice: Number(matchedOrder.unitPrice) || 0,
          taxRateId: ''
        });
      }
    }

    setDispatchNo(dpNos.join(', '));
    if (soNos.size > 0) setOrderNo(Array.from(soNos).join(', '));
    if (quoNos.size > 0) setQuotationNo(Array.from(quoNos).join(', '));
    if (poNos.size > 0) setPoNo(Array.from(poNos).join(', '));
    if (!customerId && chosen[0]?.customerId) setCustomerId(chosen[0].customerId);

    const latestDate = chosen.map((g: any) => g.issuedDate || g.createdAt || g.date).filter(Boolean).sort().pop();
    if (latestDate) setDeliveryDate(String(latestDate).slice(0, 10));

    if (newLines.length > 0) setItems(newLines);
    toast(`Combined ${chosen.length} dispatch note${chosen.length > 1 ? 's' : ''} (${dpNos.join(', ')}) into invoice!`, 'success');
  };

  const handleLoadPickedGatePasses = () => {
    if (pickedGatePassIds.length === 0) {
      toast('Select at least one Dispatch Note / Gate Pass', 'error');
      return;
    }
    const chosen = allGatePasses.filter((gp: any) => pickedGatePassIds.includes(gp.id));
    if (chosen.length === 0) return;

    applyGatePassesToInvoice(chosen, allSalesOrders);
    setGatePassPickerOpen(false);
  };

  // Auto-fill dispatch / gate pass number if quotationNo or orderNo is entered and dispatchNo is empty
  useEffect(() => {
    let isMounted = true;
    const qTrim = quotationNo?.trim().toLowerCase();
    const oTrim = orderNo?.trim().toLowerCase();
    if (!qTrim && !oTrim) return;

    const timer = setTimeout(async () => {
      try {
        const gpRes = await fetch(`${import.meta.env.VITE_API_URL || '/api'}/gate-passes`);
        if (!gpRes.ok) return;
        const allGps = await gpRes.json();
        const matched = (allGps || []).find((g: any) => {
          const gQuo = String(g.quoNo || '').trim().toLowerCase();
          const gOrd = String(g.orderNo || '').trim().toLowerCase();
          return (qTrim && gQuo === qTrim) || (oTrim && gOrd === oTrim);
        });
        if (matched && isMounted) {
          setDispatchNo(prev => prev || matched.id);
          if (matched.address) setPlaceOfSupply(prev => prev || matched.address);
        }
      } catch (e) {}
    }, 400);

    return () => {
      isMounted = false;
      clearTimeout(timer);
    };
  }, [quotationNo, orderNo]);

  // Fetch advance payment receipts linked to quotation or order
  const refreshAdvanceReceipts = useCallback(() => {
    const qNo = quotationNo?.trim();
    const oNo = orderNo?.trim();
    if (!qNo && !oNo && !paramQuoteId && !paramOrderId) {
      setAdvanceReceipts([]);
      return;
    }

    fetchPaymentReceipts({
      quotationNo: qNo || undefined,
      quoteId: paramQuoteId || undefined,
      orderNo: oNo || undefined,
      orderId: paramOrderId || undefined
    }).then(res => {
      setAdvanceReceipts(Array.isArray(res) ? res : []);
    }).catch(err => {
      console.warn('Failed to fetch linked advance payment receipts:', err);
    });

    // Check for linked Advance Proforma Invoice
    fetch(`${import.meta.env.VITE_API_URL || '/api'}/invoices`)
      .then(res => res.json())
      .then((invs: any[]) => {
        if (!Array.isArray(invs)) return;
        const matchedPi = invs.find((inv: any) => {
          const isProf = Boolean(
            inv.isProforma || 
            inv.invoiceType === 'proforma' || 
            inv.status === 'proforma' || 
            String(inv.id || inv.invoiceNo || '').startsWith('PI-')
          );
          if (!isProf) return false;
          const matchOrder = (oNo && (inv.orderNo === oNo || inv.orderId === oNo)) ||
                             (paramOrderId && (inv.orderId === paramOrderId || inv.orderNo === paramOrderId));
          const matchQuote = (qNo && inv.quotationNo === qNo) ||
                             (paramQuoteId && inv.quotationNo === paramQuoteId);
          return matchOrder || matchQuote;
        });
        if (matchedPi) {
          setLinkedProformaInvoice(matchedPi);
        }
        const usedSum = invs
          .filter((inv: any) => {
            const isProf = Boolean(
              inv.isProforma ||
              inv.invoiceType === 'proforma' ||
              inv.status === 'proforma' ||
              String(inv.id || inv.invoiceNo || '').startsWith('PI-')
            );
            if (isProf) return false;
            const st = String(inv.status || '').toLowerCase();
            if (st === 'void' || st === 'cancelled' || st === 'canceled' || st === 'draft') return false;
            if (originalInvoiceId && (inv.id === originalInvoiceId || inv.invoiceNo === originalInvoiceId)) return false;
            const matchOrder = (oNo && (inv.orderNo === oNo || inv.orderId === oNo)) ||
                               (paramOrderId && (inv.orderId === paramOrderId || inv.orderNo === paramOrderId));
            const matchQuote = (qNo && inv.quotationNo === qNo) ||
                               (paramQuoteId && inv.quotationNo === paramQuoteId);
            return matchOrder || matchQuote;
          })
          .reduce((sum: number, inv: any) => {
            const invTotal = Number(inv.total || inv.amount || 0);
            const advDed = Number(inv.advanceDeducted || 0);
            const paid = Number(inv.paidAmount || 0);
            const usedOnInv = advDed > 0
              ? (invTotal > 0 ? Math.min(invTotal, advDed) : advDed)
              : (paid > 0 ? (invTotal > 0 ? Math.min(invTotal, paid) : paid) : 0);
            return sum + usedOnInv;
          }, 0);
        setAlreadyUsedAdvance(usedSum);
      })
      .catch(() => {});
  }, [quotationNo, orderNo, paramQuoteId, paramOrderId, originalInvoiceId]);

  useEffect(() => {
    refreshAdvanceReceipts();
  }, [refreshAdvanceReceipts]);

  const [alreadyUsedAdvance, setAlreadyUsedAdvance] = useState(0);

  const receiptNos = useMemo(() => {
    const nos = advanceReceipts.map(r => r.receiptNo).filter(Boolean);
    if (linkedProformaInvoice?.paidAmount > 0 && (linkedProformaInvoice.invoiceNo || linkedProformaInvoice.id)) {
      const pDoc = linkedProformaInvoice.invoiceNo || linkedProformaInvoice.id;
      if (!nos.includes(pDoc)) {
        nos.push(pDoc);
      }
    }
    return nos.join(', ');
  }, [advanceReceipts, linkedProformaInvoice]);

  const selectedCustomer = 
    customers.find(c => c.id === customerId) ||
    leads.find(l => l.id === customerId) ||
    (customerId ? customers.find(c => {
      const matchLead = leads.find(l => l.id === customerId && l.customerId === c.id);
      return Boolean(matchLead);
    }) : null) ||
    (customerId ? leads.find(l => l.customerId === customerId) : null) ||
    (customCustomer && (customCustomer.id === customerId || !customerId) ? customCustomer : null) ||
    (customCustomer?.company ? (
      customers.find(c => (c.company && c.company.toLowerCase() === customCustomer.company.toLowerCase()) || (c.name && c.name.toLowerCase() === customCustomer.company.toLowerCase())) ||
      leads.find(l => (l.company && l.company.toLowerCase() === customCustomer.company.toLowerCase()) || (l.name && l.name.toLowerCase() === customCustomer.company.toLowerCase()))
    ) : null);

  const selectedBank = bankDetailId === 'none' ? null : (bankAccounts.find(b => b.id === bankDetailId) || null);

  const handleSelectTermsPreset = (presetId: string) => {
    setSelectedTermsPresetId(presetId);
    if (!presetId) return;
    const preset = termsPresets.find(p => p.id === presetId);
    if (preset) {
      if (preset.paymentTerms) setNotes(preset.paymentTerms);
      if (/advance/i.test(preset.paymentTerms)) setModeOfPayment('Advance');
      else if (/credit/i.test(preset.paymentTerms)) setModeOfPayment('Credit');
      else if (/cod|delivery against invoice|cash/i.test(preset.paymentTerms)) setModeOfPayment('Cash');
      else if (/cheque/i.test(preset.paymentTerms)) setModeOfPayment('Cheque');
      else if (/bank\s*transfer/i.test(preset.paymentTerms)) setModeOfPayment('Bank Transfer');
    }
  };

  useEffect(() => {
    if (!notes && termsPresets.length > 0) {
      const def = termsPresets.find(p => p.isDefault) || termsPresets[0];
      if (def) {
        setSelectedTermsPresetId(def.id);
        if (def.paymentTerms) setNotes(def.paymentTerms);
      }
    }
  }, [termsPresets]);

  useEffect(() => {
    if (notes && termsPresets.length > 0) {
      const matched = termsPresets.find(p => p.paymentTerms?.trim().toLowerCase() === notes.trim().toLowerCase());
      if (matched && matched.id !== selectedTermsPresetId) {
        setSelectedTermsPresetId(matched.id);
      }
    }
  }, [notes, termsPresets]);

  const customerOptions = [
    ...customers.map(c => ({
      value: c.id,
      label: c.company ? (c.name && c.name !== c.company ? `${c.company} (${c.name})` : c.company) : (c.name || 'Unnamed Customer'),
      group: c.segment || 'Customers',
      extra: c.email || c.phone || ''
    })),
    ...leads
      .filter(l => !customers.some(c => c.id === l.id || (l.customerId && c.id === l.customerId)))
      .map(l => ({
        value: l.id,
        label: `${l.company || l.name || 'Lead'} (Lead)`,
        group: 'Leads',
        extra: l.email || l.phone || ''
      })),
    ...(customCustomer &&
       !customers.some(c => c.id === customCustomer.id || (customCustomer.company && (c.company?.toLowerCase() === customCustomer.company.toLowerCase() || c.name?.toLowerCase() === customCustomer.company.toLowerCase()))) &&
       !leads.some(l => l.id === customCustomer.id || (customCustomer.company && (l.company?.toLowerCase() === customCustomer.company.toLowerCase() || l.name?.toLowerCase() === customCustomer.company.toLowerCase())))
      ? [{
          value: customCustomer.id,
          label: `${customCustomer.company || customCustomer.name} (Quotation/Order Party)`,
          group: 'Quotation/Order Party',
          extra: customCustomer.phone || customCustomer.email || ''
        }]
      : [])
  ];

  const itemOptions = inventory.map(i => ({ value: i.id, label: `${i.sku} - ${i.name}`, group: i.category || 'Products', extra: `Stock: ${i.qtyOnHand}` }));

  useEffect(() => {
    // Fetch company settings
    fetch(`${import.meta.env.VITE_API_URL || '/api'}/settings`)
      .then(r => r.json())
      .then(s => {
        let banks: any[] = [];
        if (s.company_bank_details) {
          try {
            const parsed = JSON.parse(s.company_bank_details);
            if (Array.isArray(parsed) && parsed.length > 0) banks = parsed;
          } catch(e) {}
        }
        if (banks.length === 0) {
          banks = [
            { id: 'bank_hnb', bankName: 'Hatton National Bank', branchName: 'Negombo', accountName: 'Rex Industries (Pvt) Ltd', accountNumber: '011010078028', swiftCode: 'HNBLLKLX', isDefault: true }
          ];
        }
        setBankAccounts(banks);
        const def = banks.find((b: any) => b.isDefault) || banks[0];
        if (def) setBankDetailId(def.id);

        if (s.quotation_terms_presets) {
          try {
            const parsed = JSON.parse(s.quotation_terms_presets);
            if (Array.isArray(parsed) && parsed.length > 0) setTermsPresets(parsed);
          } catch(e) {}
        }

        setCompany({ 
          name: s.company_name || s.companyName || s.name || 'Rex Industries (Pvt) Ltd', 
          address: s.company_address || s.companyAddress || s.address || '', 
          phone: s.company_phone || s.companyPhone || s.phone || '', 
          email: s.company_email || s.companyEmail || s.email || '', 
          vat: s.company_tin || s.tin || s.company_vat || s.companyVat || s.vat || '', 
          tin: s.company_tin || s.tin || s.company_vat || s.companyVat || s.vat || '', 
          company_tin: s.company_tin || s.tin || s.company_vat || s.companyVat || s.vat || '',
          company_address: s.company_address || s.companyAddress || s.address || '',
          company_phone: s.company_phone || s.companyPhone || s.phone || '',
          company_name: s.company_name || s.companyName || s.name || 'Rex Industries (Pvt) Ltd',
          brNumber: s.companyBr || s.brNumber || '', 
          bankName: s.companyBankName || s.bankName || '', 
          accountNo: s.companyAccountNo || s.accountNo || '', 
          company_bank_details: s.company_bank_details || '',
          tagline: s.invoiceTagline || 'Thank you for your business!', 
          logo: s.company_logo || s.companyLogo || '' 
        });
      })
      .catch(() => {});
  }, []);

  const convertItemPrices = (factor: number) => {
    if (!factor || factor === 1 || !isFinite(factor)) return;
    setItems(prev => prev.map(it => ({
      ...it,
      unitPrice: Math.round(Number(it.unitPrice || 0) * factor * 100) / 100
    })));
    if (discountType === 'amount' && Number(discountAmount || 0) > 0) {
      setDiscountAmount(Math.round(Number(discountAmount || 0) * factor * 100) / 100);
    }
  };

  const handleCurrencyChange = (nextCurrency: string, explicitRate?: number) => {
    const next = String(nextCurrency || 'LKR').toUpperCase();
    const prev = String(currency || 'LKR').toUpperCase();
    const prevRate = prev === 'LKR' ? 1 : (Number(exchangeRate) > 0 ? Number(exchangeRate) : (prev === 'USD' ? 310 : 1));
    const nextRate = next === 'LKR'
      ? 1
      : (explicitRate && explicitRate > 0 ? explicitRate : (Number(exchangeRate) > 1 ? Number(exchangeRate) : (next === 'USD' ? 310 : 1)));

    if (prev !== next && prevRate !== nextRate && prevRate > 0 && nextRate > 0) {
      convertItemPrices(prevRate / nextRate);
    }

    setCurrency(next);
    setExchangeRate(nextRate);
    if (!isEditing) {
      if (next === 'USD') {
        setTaxProfileId('tp_export_zero_rated');
        setInvoiceTemplate('commercial_invoice');
      } else if (next === 'LKR' && taxProfileId === 'tp_export_zero_rated') {
        setTaxProfileId('tp_vat18');
        setInvoiceTemplate('tax_invoice');
      }
    }
  };

  // Fetch next invoice number (YYMMM_CUSPREFIX_REXF_xxxx for Commercial USD, YYMMM_REX_xxxx for normal)
  const buildNextInvNoUrl = (overrideCustId?: string, overrideCustPrefix?: string, forceCommercial?: boolean) => {
    const isPi = Boolean(String(docNo || '').startsWith('PI-'));
    const isComm =
      forceCommercial !== undefined
        ? forceCommercial
        : !isPi && invoiceTemplate === 'commercial_invoice';
    const base = `${import.meta.env.VITE_API_URL || '/api'}/invoices/next-number`;
    if (!isComm) return base;
    const params = new URLSearchParams({ type: 'commercial_invoice' });
    const cId = overrideCustId !== undefined ? overrideCustId : customerId;
    const cPfx = overrideCustPrefix !== undefined ? overrideCustPrefix : (selectedCustomer?.prefix || '');
    if (cId) params.set('customerId', String(cId));
    if (cPfx) params.set('customerPrefix', String(cPfx));
    if (date) params.set('date', String(date));
    return `${base}?${params.toString()}`;
  };

  useEffect(() => {
    if (isEditing || isCustomInvoiceNo) return;
    if (String(docNo || '').startsWith('PI-')) return;
    fetch(buildNextInvNoUrl())
      .then(r => r.json())
      .then(d => { if (d.invoiceNo && !isCustomInvoiceNo && !isEditing) setDocNo(d.invoiceNo); })
      .catch(() => {
        const d = new Date();
        const yy = String(d.getFullYear()).slice(-2);
        const mmm = d.toLocaleString('en-US', { month: 'short' }).toUpperCase();
        setDocNo(`${yy}${mmm}_REX_0001`);
      });
  }, [isEditing, isCustomInvoiceNo, currency, invoiceTemplate, taxProfileId, customerId, selectedCustomer?.prefix, selectedCustomer?.isForeign, selectedCustomer?.currency, date]);

  const handleGenerateNextNumber = async () => {
    try {
      const res = await fetch(buildNextInvNoUrl());
      if (res.ok) {
        const d = await res.json();
        if (d.invoiceNo) {
          setDocNo(d.invoiceNo);
          setIsCustomInvoiceNo(false);
          toast(`Next sequence invoice number generated: ${d.invoiceNo}`, 'info');
        }
      }
    } catch (e) {
      toast('Failed to fetch next sequence number', 'error');
    }
  };

  useEffect(() => {
    if (selectedCustomer) {
      const isCredit = Boolean(
        selectedCustomer.isCreditCustomer === 1 ||
        selectedCustomer.isCreditCustomer === true ||
        (selectedCustomer.creditDays && Number(selectedCustomer.creditDays) > 0) ||
        (selectedCustomer.creditLimit && Number(selectedCustomer.creditLimit) > 0)
      );
      const days = isCredit ? (Number(selectedCustomer.creditDays) || 30) : 0;
      setDueDate(new Date(new Date(date).getTime() + days * 86400000).toISOString().split('T')[0]);
      const resolvedCustVat = selectedCustomer.vat || selectedCustomer.vatNumber || selectedCustomer.taxNumber || '';
      if (resolvedCustVat) setCustomerVat(resolvedCustVat);
      if (!isEditing && (selectedCustomer.isForeign || selectedCustomer.currency === 'USD')) {
        setCurrency('USD');
        if (exchangeRate <= 1) setExchangeRate(310);
        setInvoiceTemplate('commercial_invoice');
        setTaxProfileId('tp_export_zero_rated');
      }

      // Auto-select Mode of Payment based on Customer Registration
      if (selectedCustomer.defaultPaymentMode) {
        setModeOfPayment(selectedCustomer.defaultPaymentMode);
      } else if (!isCredit) {
        setModeOfPayment('Cash');
      } else {
        setModeOfPayment('Credit');
      }

      // Auto-select Payment Terms based on Customer Registration
      if (selectedCustomer.paymentTerms) {
        setNotes(selectedCustomer.paymentTerms);
      } else if (!isCredit) {
        setNotes('Cash');
      } else {
        setNotes(`${days} Days Credit`);
      }
    }
  }, [selectedCustomer?.id, date]);

  const handleAddItem = () => setItems([...items, { id: crypto.randomUUID(), inventoryId: '', description: '', hsCode: '8473-30-90', countryOfOrigin: 'Sri Lanka', qty: 1, unitPrice: 0, taxRateId: '' }]);
  const handleRemoveItem = (id: string) => { if (items.length > 1) setItems(items.filter(i => i.id !== id)); };
  const handleChangeItem = (id: string, field: string, value: any) => {
    setItems(items.map(i => {
      if (i.id !== id) return i;
      const u = { ...i, [field]: value };
      if (field === 'inventoryId') {
        const inv = inventory.find(x => x.id === value);
        if (inv) { u.description = inv.name; u.unitPrice = Number(inv.unitPrice) || 0; }
      }
      return u;
    }));
  };

  const getTaxRate = (id: string) => { return 0; /* Line item taxes no longer used in compound mode, absorbed to global */ };
  const grossAmount = items.reduce((s, i) => s + (Number(i.qty) || 0) * (Number(i.unitPrice) || 0), 0);
  
  const discountAmt = discountType === 'amount'
    ? Math.min(grossAmount, Math.max(0, Number(discountAmount || discount) || 0))
    : (grossAmount > 0 ? Number(((grossAmount * Math.max(0, Number(discount) || 0)) / 100).toFixed(2)) : 0);

  const netGross = Math.max(0, grossAmount - discountAmt);

  const handlePercentDiscountChange = (val: string) => {
    setDiscountType('percent');
    setDiscount(val);
    if (val === '' || isNaN(Number(val))) {
      setDiscountAmount('');
    } else {
      const p = Math.max(0, Number(val));
      setDiscountAmount(grossAmount > 0 ? Number((grossAmount * (p / 100)).toFixed(2)) : 0);
    }
  };

  const handleAmountDiscountChange = (val: string) => {
    setDiscountType('amount');
    setDiscountAmount(val);
    if (val === '' || isNaN(Number(val))) {
      setDiscount('');
    } else {
      const a = Math.max(0, Number(val));
      setDiscount(grossAmount > 0 ? Number(((a / grossAmount) * 100).toFixed(2)) : 0);
    }
  };

  const handleDiscountTypeToggle = (type: 'percent' | 'amount') => {
    if (type === discountType) return;
    if (type === 'percent') {
      const amt = Number(discountAmount) || 0;
      const pct = grossAmount > 0 ? ((amt / grossAmount) * 100).toFixed(2) : '0';
      setDiscountType('percent');
      setDiscount(pct);
    } else {
      const pct = Number(discount) || 0;
      const amt = grossAmount > 0 ? ((grossAmount * (pct / 100))).toFixed(2) : '0';
      setDiscountType('amount');
      setDiscountAmount(amt);
    }
  };

  let subtotal = netGross;
  let taxAmount = 0;
  let taxBreakdown = { tax1Amount: 0, tax2Amount: 0 };
  const selectedTaxProfile = taxProfiles?.find((p: any) => p.id === taxProfileId);

  const isSsclHidden = Boolean(selectedTaxProfile && Number(selectedTaxProfile.tax1_rate) > 0 && (selectedTaxProfile.tax1_show_separately === 0 || hideVatSeparately));
  const isVatSeparate = Boolean(!hideVatSeparately && (selectedTaxProfile ? (Number(selectedTaxProfile.tax2_rate) > 0 ? selectedTaxProfile.tax2_show_separately === 1 : true) : false));
  const isSsclSeparate = Boolean(!hideVatSeparately && selectedTaxProfile && Number(selectedTaxProfile.tax1_rate) > 0 && selectedTaxProfile.tax1_show_separately === 1);
  const isVatHidden = Boolean(selectedTaxProfile ? (selectedTaxProfile.tax2_show_separately === 0 || hideVatSeparately) : hideVatSeparately);
  
  if (taxEnabled && selectedTaxProfile) {
    const t1 = Number(selectedTaxProfile.tax1_rate || 0) / 100;
    const t2 = Number(selectedTaxProfile.tax2_rate || 0) / 100;

    const isOpt4Included = selectedTaxProfile.id === 'tp_opt4_sscl_included_vat_sep' || selectedTaxProfile.name?.toLowerCase().includes('sscl included');

    if (isTaxInclusive) {
      // Prices already include taxes: back out base and taxes from netGross
      let baseSubtotal = netGross;
      let t1Amount = 0;
      let t2Amount = 0;

      if (isOpt4Included && t1 > 0) {
        // Option 4: SSCL included in entered price, VAT separate
        baseSubtotal = netGross / (1 + t2);
        t2Amount = netGross - baseSubtotal;
        const netBeforeSscl = baseSubtotal / (1 + t1);
        t1Amount = baseSubtotal - netBeforeSscl; // extracted hidden SSCL
      } else if (isSsclHidden && isVatSeparate) {
        // Option 2: VAT separate, SSCL absorbed into supply value
        baseSubtotal = netGross / (1 + t2);
        t2Amount = netGross - baseSubtotal;
        t1Amount = 0;
      } else if (isSsclSeparate && isVatSeparate) {
        // Option 3: Both separate
        const divisor = selectedTaxProfile.tax2_compound ? ((1 + t1) * (1 + t2)) : (1 + t1 + t2);
        baseSubtotal = netGross / divisor;
        t1Amount = baseSubtotal * t1;
        const baseForT2 = selectedTaxProfile.tax2_compound ? (baseSubtotal + t1Amount) : baseSubtotal;
        t2Amount = baseForT2 * t2;
      } else {
        // Option 1 or VAT Absorbed (Not separate): extract taxes mathematically from inclusive total
        const divisor = selectedTaxProfile.tax2_compound ? ((1 + t1) * (1 + t2)) : (1 + t1 + t2);
        if (divisor > 1) {
          baseSubtotal = netGross / divisor;
          t1Amount = baseSubtotal * t1;
          const baseForT2 = selectedTaxProfile.tax2_compound ? (baseSubtotal + t1Amount) : baseSubtotal;
          t2Amount = baseForT2 * t2;
        } else {
          baseSubtotal = netGross;
          t1Amount = 0;
          t2Amount = 0;
        }
      }

      subtotal = Math.round(baseSubtotal * 100) / 100;
      t1Amount = Math.round(t1Amount * 100) / 100;
      t2Amount = Math.round((netGross - subtotal - t1Amount) * 100) / 100;
      taxBreakdown = { tax1Amount: t1Amount, tax2Amount: t2Amount };
      taxAmount = t1Amount + t2Amount;
    } else {
      // Standard: values entered are the supply value
      if (isOpt4Included && t1 > 0) {
        // Option 4: Entered subtotal includes SSCL; separate SSCL out internally (hidden) without adding it on top!
        const netBeforeSscl = subtotal / (1 + t1);
        const t1Amount = subtotal - netBeforeSscl;
        const t2Amount = subtotal * t2; // VAT separate on supply value
        taxBreakdown = { tax1Amount: Math.round(t1Amount * 100) / 100, tax2Amount: Math.round(t2Amount * 100) / 100 };
        taxAmount = taxBreakdown.tax2Amount; // Only VAT added to invoice total!
      } else {
        const t1Amount = subtotal * t1;
        const baseForT2 = selectedTaxProfile.tax2_compound ? (subtotal + t1Amount) : subtotal;
        const t2Amount = baseForT2 * t2;
        
        taxBreakdown = { tax1Amount: Math.round(t1Amount * 100) / 100, tax2Amount: Math.round(t2Amount * 100) / 100 };
        taxAmount = taxBreakdown.tax1Amount + taxBreakdown.tax2Amount;
      }
    }
  }
  
  const total = isTaxInclusive ? netGross : (subtotal + taxAmount);

  const advanceDeducted = useMemo(() => {
    const receiptsSum = advanceReceipts.reduce((sum, r) => sum + Number(r.amount || 0), 0);
    const proformaPaid = Number(linkedProformaInvoice?.paidAmount || 0);
    const orderPaid = Number(loadedOrderPaidAmount || 0);
    const totalAdvance = Math.max(receiptsSum, proformaPaid, orderPaid);
    const remainingAdvance = Math.max(0, totalAdvance - alreadyUsedAdvance);
    return total > 0 ? Math.min(total, remainingAdvance) : remainingAdvance;
  }, [advanceReceipts, linkedProformaInvoice, loadedOrderPaidAmount, alreadyUsedAdvance, total]);
  const isTaxShownSeparately = Boolean(
    taxEnabled && !isVatHidden && (
      (isVatSeparate && (taxBreakdown.tax2Amount > 0 || taxAmount > 0)) ||
      (isSsclSeparate && taxBreakdown.tax1Amount > 0)
    )
  );
  const customerOutstanding = Number(selectedCustomer?.outstandingBalance ?? 0);
  const creditWarning = selectedCustomer && Number(selectedCustomer.creditLimit) > 0 && ((customerOutstanding + total) > Number(selectedCustomer.creditLimit));

  const isProforma = Boolean(String(docNo || '').startsWith('PI-'));
  const isSourceOrderPoPending = Boolean(
    String(poNo || '').trim().toUpperCase() === 'PO PENDING' ||
    String(poNo || '').trim().toUpperCase() === 'PENDING' ||
    (sourceOrder && (/\[PO Pending\]/i.test(sourceOrder.notes || '') || String(sourceOrder.customerPoNo || '').trim().toUpperCase() === 'PO PENDING'))
  );

  const handleSave = async () => {
    if (isEditing && !canEditInvoice) {
      return showError('You do not have permission to edit this invoice.');
    }
    if (!customerId) return showError('Please select a customer.');
    if (items.some(i => !i.description)) return showError('Please enter a description for all items.');
    const cleanDocNo = (docNo || '').trim().replace(/\s+/g, '');
    if (!cleanDocNo) return showError('Please provide a valid invoice number.');

    // Commercial Rule: Creating a tax invoice without prior dispatch/gate pass is strictly restricted to Admin!
    // (Proforma invoices starting with PI- are exempt, as they are advance payment requests)
    if (!isProforma && !dispatchNo && !isAdmin) {
      return showError('Tax Invoice cannot be created without a Goods Dispatch / Gate Pass number! Only Admin is authorized to issue advance commercial invoices without dispatch.');
    }
    try {
      if (customCustomer && customCustomer.id === customerId && !customers.some(c => c.id === customerId) && !leads.some(l => l.id === customerId)) {
        try {
          await fetch(`${import.meta.env.VITE_API_URL || '/api'}/customers`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              id: customCustomer.id,
              name: customCustomer.name || customCustomer.company,
              company: customCustomer.company || customCustomer.name,
              email: customCustomer.email || '',
              phone: customCustomer.phone || '',
              address: customCustomer.address || placeOfSupply || '',
              vat: customerVat || customCustomer.vat || ''
            })
          });
        } catch (custErr) {
          console.warn('Could not auto-create customer:', custErr);
        }
      }

      const invoicePayload = { 
        id: cleanDocNo, 
        invoiceNo: cleanDocNo, 
        customerId, 
        leadId: customerId, 
        customerName: selectedCustomer?.name || customCustomer?.name || '',
        customerCompany: selectedCustomer?.company || customCustomer?.company || selectedCustomer?.name || '',
        customerAddress: selectedCustomer?.address || customCustomer?.address || '',
        customerPhone: selectedCustomer?.phone || customCustomer?.phone || '',
        customerEmail: selectedCustomer?.email || customCustomer?.email || '',
        attention, 
        date, 
        dueDate: dueDate || null, 
        items: JSON.stringify(items), 
        subtotal, 
        discount: Number(discount) || 0,
        discountType,
        discountAmount: discountAmt,
        taxAmount, 
        total, 
        amount: total, 
        notes, 
        status: advanceDeducted >= total ? 'paid' : (advanceDeducted > 0 ? 'partially_paid' : 'Unpaid'), 
        paidAmount: advanceDeducted,
        advanceDeducted,
        receiptIds: advanceReceipts.length > 0 ? JSON.stringify(advanceReceipts.map(r => r.id)) : null,
        payments: advanceReceipts.length > 0 ? JSON.stringify(advanceReceipts.map(r => ({
          id: `REC-${r.receiptNo || r.id}`,
          date: r.date,
          amount: Number(r.amount),
          method: r.paymentMethod || 'Advance',
          reference: `Advance Receipt ${r.receiptNo || ''}`
        }))) : null,
        deliveryDate: deliveryDate || date || null, 
        placeOfSupply: placeOfSupply || 'Negombo',
    modeOfPayment,
        additionalInfo,
        quotationNo, 
        dispatchNo, 
        orderNo, 
        orderId: paramOrderId || (loadedSourceOrder ? loadedSourceOrder.id : null),
        poNo, 
        customerVat, 
        taxType, 
        taxProfileId, 
        isProforma: isProforma ? 1 : 0,
        invoiceType: isProforma ? 'proforma' : invoiceTemplate,
        currency: currency || 'LKR',
        exchangeRate: currency === 'LKR' ? 1 : (Number(exchangeRate) || (currency === 'USD' ? 310 : 1)),
        shippingTerms: shippingTerms || null,
        specialNote: specialNote || null,
        taxBreakdown: JSON.stringify({ ...taxBreakdown, hideVatSeparately }),
        isTaxInclusive: isTaxInclusive ? 1 : 0,
        hideVatSeparately: hideVatSeparately ? 1 : 0,
        bankDetailId: bankDetailId || null,
        bankDetails: selectedBank ? JSON.stringify(selectedBank) : (bankDetailId === 'none' ? 'none' : null)
      };

      let res: any;
      if (isEditing) {
        const targetId = originalInvoiceId || paramEditInvoiceId || cleanDocNo;
        res = await updateInvoice(targetId, invoicePayload);
      } else {
        res = await createInvoice(invoicePayload);
      }
      if ((res as any)?.error) throw new Error((res as any).error);

      // If created from a sales order, link invoice details back to the order
      if (paramOrderId) {
        try {
          const currentInvNos = loadedSourceOrder?.invoiceNo || '';
          const newInvNos = currentInvNos
            ? (currentInvNos.split(', ').includes(cleanDocNo) ? currentInvNos : `${currentInvNos}, ${cleanDocNo}`)
            : cleanDocNo;
          await fetch(`${import.meta.env.VITE_API_URL || '/api'}/finished-goods-orders/${paramOrderId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ invoiceId: cleanDocNo, invoiceNo: newInvNos })
          });
        } catch (linkErr) {
          console.error('Failed to update sales order with invoice link:', linkErr);
        }
      }

      toast(isEditing ? 'Invoice updated successfully!' : 'Invoice posted successfully!', 'success');
      navigate('/finance/invoices');
    } catch (e: any) { showError(e.message || 'Failed to post invoice.'); }
  };

  const handlePrint = () => {
    printElement('invoice-preview', docNo || 'Invoice');
  };

  const handleExportPDF = () => {
    exportToPdf('invoice-preview', `${docNo || 'Invoice'}.pdf`);
  };

  const handleExportExcel = () => {
    exportInvoiceToExcel({
      ...previewProps,
      shippingTerms,
    });
  };

  const previewProps = { 
    template, 
    docNo, 
    date, 
    dueDate, 
    deliveryDate, 
    placeOfSupply, 
    modeOfPayment,
    additionalInfo,
    quotationNo, 
    dispatchNo, 
    orderNo, 
    poNo, 
    customer: selectedCustomer,
    customerAddress: selectedCustomer?.address || customCustomer?.address || '',
    customerPhone: selectedCustomer?.phone || customCustomer?.phone || '',
    customerVat, 
    items, 
    subtotal, 
    taxAmount, 
    total, 
    notes, 
    company, 
    getTaxRate, 
    taxRates, 
    taxType, 
    taxProfile: selectedTaxProfile, 
    taxBreakdown, 
    isTaxInclusive,
    hideVatSeparately,
    attention,
    bankDetails: selectedBank ? selectedBank : (bankDetailId === 'none' ? 'none' : null),
    advanceDeducted,
    receiptNos,
    discount: Number(discount) || 0,
    discountType,
    discountAmount: discountAmt,
    grossAmount,
    isProforma: isProforma,
    invoiceType: isProforma ? 'proforma' : invoiceTemplate,
    docTitle: isProforma ? 'PROFORMA INVOICE' : undefined,
    currency: currency || 'LKR',
    exchangeRate: currency === 'LKR' ? 1 : (Number(exchangeRate) || (currency === 'USD' ? 310 : 1)),
    shippingTerms,
    specialNote
  };

  return (
    <div className="h-full flex flex-col bg-background overflow-hidden relative animate-fade-in">

      {/* ── TOP BAR (matches QuotationBuilder style) ── */}
      <div className="flex items-center justify-between px-5 py-3 border-b border-theme-subtle bg-surface/60 backdrop-blur shrink-0">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate('/finance/invoices')} className="p-2 hover:bg-surface2 rounded-lg transition-colors text-muted hover:text-primary">
            <ArrowLeft size={17} />
          </button>
          <div>
            <h1 className="text-lg font-black text-primary tracking-tight">Invoice Builder</h1>
            <p className="text-[11px] text-muted mt-0.5">{selectedCustomer ? (selectedCustomer.company || selectedCustomer.name) : 'New Invoice'}</p>
          </div>
        </div>

        {/* Center — Invoice No badge */}
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-mono text-blue-600 bg-blue-500/10 px-2.5 py-1 rounded-md font-bold border border-blue-500/20">{docNo}</span>
        </div>

        {/* Right — Actions */}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 whitespace-nowrap shrink-0">
            <CheckCircle2 size={13} /> Gazette No. 2481/22
          </div>
          <button onClick={() => setShowPreview(p => !p)} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 border transition-colors ${showPreview ? 'bg-surface2 border-blue-500/50 text-blue-500' : 'border-theme-subtle text-muted hover:text-primary hover:bg-surface2'}`}>
            <Eye size={14} /> Preview
          </button>
          <button onClick={handleExportPDF} className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 border border-theme-subtle text-muted hover:text-primary hover:bg-surface2 transition-colors">
            <FileDown size={14} /> Export PDF
          </button>
          <button onClick={handleExportExcel} className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 transition-colors">
            <FileSpreadsheet size={14} /> Export Excel
          </button>
          <button onClick={handlePrint} className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 border border-theme-subtle text-muted hover:text-primary hover:bg-surface2 transition-colors">
            <Printer size={14} /> Print
          </button>
          <Button variant="primary" icon={Save} onClick={handleSave} className="text-xs">
            Post Invoice
          </Button>
        </div>
      </div>

      {/* Offscreen preview container so Print / Export PDF work even while in Builder mode */}
      {!showPreview && (
        <div style={{ position: 'fixed', left: '-99999px', top: 0, width: '210mm', opacity: 0, pointerEvents: 'none' }}>
          {!isProforma && invoiceTemplate === 'commercial_invoice' ? (
            <CommercialInvoicePrintView
              docNo={previewProps.docNo}
              date={previewProps.date}
              orderNo={previewProps.orderNo}
              poNo={previewProps.poNo}
              quotationNo={previewProps.quotationNo}
              dispatchNo={previewProps.dispatchNo}
              modeOfPayment={previewProps.modeOfPayment}
              priceBasis={shippingTerms || (previewProps as any).priceBasis || 'FOB'}
              currency={previewProps.currency}
              customer={previewProps.customer}
              customerAddress={previewProps.customerAddress}
              customerPhone={previewProps.customerPhone}
              customerVat={previewProps.customerVat}
              items={previewProps.items}
              total={previewProps.total}
              discountAmount={previewProps.discountAmount}
              notes={previewProps.notes}
              specialNote={previewProps.specialNote}
            />
          ) : (
            <InvoicePreview {...previewProps} />
          )}
        </div>
      )}

      {!isProforma && isSourceOrderPoPending && (
        <div className="mx-6 mt-3 p-3 bg-amber-500/10 border border-amber-500/30 rounded-lg text-amber-500 flex items-center gap-2 text-xs font-medium">
          <AlertCircle size={16} className="shrink-0" />
          <span><strong>Customer PO Pending:</strong> An official Customer PO must be attached before issuing a final Tax Invoice. (Proforma Invoices are permitted).</span>
        </div>
      )}

      {/* ── MAIN CONTENT ── */}
      {showPreview ? (
        /* Preview Mode — Full screen white paper */
        <div className="flex-1 overflow-y-auto bg-slate-200/60 dark:bg-zinc-800/60 p-8">
          <div className="flex items-center justify-between max-w-3xl mx-auto mb-4">
            <p className="text-xs text-muted uppercase tracking-widest font-semibold">
              Preview — {isProforma ? 'Proforma Invoice' : (invoiceTemplate === 'commercial_invoice' ? 'Commercial Invoice' : (invoiceTemplate === 'tax_invoice' ? 'Tax Invoice' : 'Invoice'))}
            </p>
            <button onClick={() => setShowPreview(false)} className="flex items-center gap-1.5 text-xs text-muted hover:text-primary px-3 py-1.5 rounded-md whitespace-nowrap shrink-0 border border-theme-subtle hover:bg-surface transition-colors">
              <X size={12} /> Close Preview
            </button>
          </div>
          <div className="bg-white rounded-xl shadow-2xl overflow-hidden max-w-3xl mx-auto text-black">
            {!isProforma && invoiceTemplate === 'commercial_invoice' ? (
              <CommercialInvoicePrintView
                docNo={previewProps.docNo}
                date={previewProps.date}
                orderNo={previewProps.orderNo}
                poNo={previewProps.poNo}
                quotationNo={previewProps.quotationNo}
                dispatchNo={previewProps.dispatchNo}
                modeOfPayment={previewProps.modeOfPayment}
                priceBasis={shippingTerms || (previewProps as any).priceBasis || 'FOB'}
                currency={previewProps.currency}
                customer={previewProps.customer}
                customerAddress={previewProps.customerAddress}
                customerPhone={previewProps.customerPhone}
                customerVat={previewProps.customerVat}
                items={previewProps.items}
                total={previewProps.total}
                discountAmount={previewProps.discountAmount}
                notes={previewProps.notes}
                specialNote={previewProps.specialNote}
              />
            ) : (
              <InvoicePreview {...previewProps} />
            )}
          </div>
        </div>
      ) : (
        /* Builder Mode — Full-width like QuotationBuilder */
        <div className="flex-1 overflow-y-auto p-5 space-y-5">

          {/* Advance Receipt Banner */}
          {advanceDeducted > 0 ? (
            <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-xl p-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/20 text-emerald-600 flex items-center justify-center font-bold shrink-0">
                  <Receipt size={20} />
                </div>
                <div>
                  <div className="text-sm font-black text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
                    Advance Payment Credited: {formatCurrency(advanceDeducted, false, currency)}
                    <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/30">
                      {receiptNos}
                    </span>
                  </div>
                  <div className="text-[11px] text-muted mt-0.5">
                    Found {advanceReceipts.length > 0 ? `${advanceReceipts.length} advance payment receipt(s)` : (linkedProformaInvoice ? `Advance Proforma #${linkedProformaInvoice.invoiceNo || linkedProformaInvoice.id}` : 'advance settlement')}. This advance will be credited against the total consideration on the official final invoice. Net balance due: <strong className="text-primary">{formatCurrency(Math.max(0, total - advanceDeducted), false, currency)}</strong>.
                  </div>
                </div>
              </div>
              <span className="text-xs font-mono font-bold px-3 py-1 rounded-lg bg-emerald-600 text-white shadow-sm shrink-0">
                -{formatCurrency(advanceDeducted, false, currency)}
              </span>
            </div>
          ) : (orderNo || quotationNo) ? (
            <div className="bg-surface2/60 border border-theme-subtle rounded-xl p-3 flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2.5">
                <Info size={15} className="text-muted shrink-0" />
                <span className="text-muted text-[11px]">
                  No advance payment linked (Direct Delivery / Standard Billing for {orderNo ? `Sales Order ${orderNo}` : `Quotation ${quotationNo}`}).
                </span>
              </div>
              <button
                type="button"
                onClick={() => setReceiptModalOpen(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold border border-theme-subtle text-secondary hover:text-primary hover:bg-surface3 transition-colors shrink-0"
              >
                <Receipt size={13} /> + Record Advance Receipt
              </button>
            </div>
          ) : null}

          {/* Row 1 — Bill To + Invoice Details (side by side, full width) */}
          <div className="grid grid-cols-3 gap-5">
            {/* Bill To */}
            <GlassCard className="col-span-2 p-4">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-[12px] font-black uppercase tracking-widest text-primary flex items-center gap-2">
                  <Building2 size={16} className="text-blue-500" /> Bill To — Customer
                </h2>
                <button type="button" onClick={() => navigate('/crm/customers')} className="text-[10px] text-blue-500 hover:underline flex items-center gap-1 border border-blue-500/30 px-2 py-0.5 rounded-md whitespace-nowrap shrink-0 hover:bg-blue-500/10 transition-colors">
                  <Plus size={10} /> Add New Customer
                </button>
              </div>

              {/* Search row */}
              <div className="mb-3">
                <label className="block text-[10px] font-bold text-muted uppercase mb-1.5">Search Customer (Autocomplete)</label>
                <CustomerAutocomplete
                  value={customerId}
                  onChange={(val, cust) => {
                    setCustomerId(val);
                    if (cust && cust.vat) setCustomerVat(cust.vat);
                    if (cust) {
                      const isForeignCust = Boolean(cust.isForeign || cust.currency === 'USD');
                      if (isForeignCust) {
                        handleCurrencyChange('USD');
                        setInvoiceTemplate('commercial_invoice');
                        setTaxProfileId('tp_export_zero_rated');
                      } else {
                        handleCurrencyChange(cust.currency || 'LKR');
                        if (taxProfileId === 'tp_export_zero_rated') {
                          setTaxProfileId('tp_vat18');
                        }
                      }
                    }
                  }}
                  customers={customers}
                  leads={leads}
                  placeholder="Type customer name, company, phone to autocomplete..."
                />
              </div>

              {/* Customer detail card — only shown when selected */}
              {selectedCustomer && (
                <div className="flex gap-3 p-3 bg-blue-500/5 border border-blue-500/20 rounded-xl">
                  {/* Avatar */}
                  <div className="w-9 h-9 rounded-full bg-blue-500/20 flex items-center justify-center flex-shrink-0">
                    <span className="text-blue-600 font-black text-sm">{(selectedCustomer.company || selectedCustomer.name || '?')[0].toUpperCase()}</span>
                  </div>
                  {/* Info */}
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold text-primary truncate">{selectedCustomer.company || selectedCustomer.name}</p>
                    <div className="flex flex-wrap gap-x-4 gap-y-0.5 mt-0.5">
                      {selectedCustomer.name && selectedCustomer.company && (
                        <span className="text-[10px] text-muted">{selectedCustomer.name}</span>
                      )}
                      {selectedCustomer.email && (
                        <span className="text-[10px] text-muted flex items-center gap-1">
                          <Mail size={9} className="text-blue-400" />{selectedCustomer.email}
                        </span>
                      )}
                      {selectedCustomer.phone && (
                        <span className="text-[10px] text-muted flex items-center gap-1">
                          <Phone size={9} className="text-blue-400" />{selectedCustomer.phone}
                        </span>
                      )}
                      {Number(selectedCustomer.creditDays) > 0 && (
                        <span className="text-[10px] text-emerald-500 font-semibold">Net {selectedCustomer.creditDays} Days</span>
                      )}
                    </div>
                  </div>
                  {/* VAT field */}
                  <div className="flex-shrink-0 w-44">
                    <label className="text-[9px] font-bold text-muted uppercase block mb-1">Purchaser VAT / TIN</label>
                    <input
                      type="text"
                      value={customerVat}
                      onChange={e => setCustomerVat(e.target.value)}
                      placeholder="VAT number…"
                      className="w-full bg-surface border border-theme-subtle px-2 py-1.5 rounded-md text-xs outline-none focus:border-blue-500 transition-colors"
                    />
                  </div>
                </div>
              )}

              {/* Warnings */}
              {(selectedCustomer?.requiresAdvance || creditWarning) && (
                <div className="mt-2 space-y-1.5">
                  {selectedCustomer?.requiresAdvance && (
                    <div className="flex items-start gap-2 p-2 bg-amber-500/10 border border-amber-500/20 rounded-lg text-amber-600 text-xs">
                      <AlertCircle size={12} className="mt-0.5 shrink-0" />
                      <span><strong>Advance Payment Required</strong> — Collect upfront before processing.</span>
                    </div>
                  )}
                  {creditWarning && (
                    <div className="flex items-start gap-2 p-2 bg-red-500/10 border border-red-500/20 rounded-lg text-red-500 text-xs">
                      <AlertCircle size={12} className="shrink-0 mt-0.5" />
                      <span>⚠ Exceeds credit limit of {formatCurrency(selectedCustomer!.creditLimit, false, currency)} (Current Debt: {formatCurrency(customerOutstanding, false, currency)} + New: {formatCurrency(total, false, currency)}).</span>
                    </div>
                  )}
                </div>
              )}
            </GlassCard>

            {/* Invoice Details */}
            <GlassCard className="p-4 flex flex-col">
              <h2 className="text-[12px] font-black uppercase tracking-widest text-primary flex items-center gap-2 mb-3">
                <Calendar size={16} className="text-blue-500" /> Details & References
              </h2>
              <div className="flex-1 overflow-y-auto pr-2 space-y-3">
                <div className="bg-surface2/50 border border-theme-subtle rounded-lg p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="block text-[10px] font-bold text-muted uppercase">
                      {isProforma ? 'Proforma Invoice No.' : 'Invoice No.'}
                    </label>
                    <div className="flex items-center gap-1.5">
                      {isCustomInvoiceNo && (
                        <span className="text-[9px] font-mono font-bold text-amber-500 bg-amber-500/10 px-1.5 py-0.5 rounded border border-amber-500/20">
                          Custom
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={handleGenerateNextNumber}
                        className="text-[9px] font-bold text-blue-500 hover:text-blue-400 bg-blue-500/10 hover:bg-blue-500/20 px-2 py-0.5 rounded border border-blue-500/20 transition-colors flex items-center gap-1"
                        title="Generate next sequential number for current date"
                      >
                        <RefreshCw size={10} /> Auto Seq #
                      </button>
                    </div>
                  </div>
                  <input
                    type="text"
                    value={docNo}
                    onChange={e => {
                      setDocNo(e.target.value.replace(/\s+/g, ''));
                      setIsCustomInvoiceNo(true);
                    }}
                    placeholder="26OCT_REX_00001 or INV-1001"
                    className={`${docInputClass} font-mono font-bold text-blue-500 tracking-wide`}
                  />
                  <p className="text-[9px] text-muted leading-tight">
                    Custom or auto number. Complies with IRD Sri Lanka standards (No spaces, max 40 chars).
                  </p>
                </div>

                {!isProforma && (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[10px] font-bold text-muted uppercase mb-1">Invoice Template</label>
                      <select
                        value={invoiceTemplate}
                        onChange={e => setInvoiceTemplate(e.target.value as 'invoice' | 'tax_invoice' | 'commercial_invoice')}
                        className={docInputClass}
                      >
                        <option value="invoice">Invoice</option>
                        <option value="tax_invoice">Tax Invoice</option>
                        <option value="commercial_invoice">Commercial Invoice</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-muted uppercase mb-1">Currency</label>
                      <select
                        value={currency}
                        onChange={e => handleCurrencyChange(e.target.value)}
                        className={docInputClass}
                      >
                        <option value="LKR">LKR (Rs.)</option>
                        <option value="USD">USD ($)</option>
                        <option value="EUR">EUR (€)</option>
                        <option value="GBP">GBP (£)</option>
                        <option value="AUD">AUD (A$)</option>
                        <option value="SGD">SGD (S$)</option>
                      </select>
                    </div>
                  </div>
                )}

                {currency !== 'LKR' && (
                  <div className="bg-emerald-500/5 border border-emerald-500/30 rounded-lg p-2.5 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 uppercase">
                        Exchange Rate (1 {currency} = LKR)
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          if (exchangeRate > 1) convertItemPrices(1 / exchangeRate);
                        }}
                        className="text-[10px] font-bold text-indigo-500 hover:underline"
                        title="Divide current LKR item prices by this exchange rate"
                      >
                        Convert LKR ÷ {exchangeRate}
                      </button>
                    </div>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={exchangeRate}
                      onChange={e => setExchangeRate(Number(e.target.value) || 1)}
                      className={`${docInputClass} font-mono font-bold`}
                    />
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold text-muted uppercase mb-1">Date of Invoice</label>
                    <input type="date" value={date} onChange={e => {
                      const newD = e.target.value;
                      setDate(newD);
                      setDeliveryDate(newD);
                    }} className={docInputClass} />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-muted uppercase mb-1">Due Date</label>
                    <input type="date" value={dueDate} onChange={e => setDueDate(e.target.value)} className={docInputClass} />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold text-muted uppercase mb-1">Date of Supply</label>
                    <input type="date" value={deliveryDate} onChange={e => setDeliveryDate(e.target.value)} className={docInputClass} />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-muted uppercase mb-1">Place of Supply *</label>
                    <input type="text" value={placeOfSupply} onChange={e => setPlaceOfSupply(e.target.value)} placeholder="e.g. Negombo" className={docInputClass} />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold text-muted uppercase mb-1">Mode of Payment *</label>
                    <select value={modeOfPayment} onChange={e => setModeOfPayment(e.target.value)} className={docInputClass}>
                      <option value="Credit">Credit</option>
                      <option value="Bank Transfer">Bank Transfer</option>
                      <option value="Cheque">Cheque</option>
                      <option value="Cash">Cash</option>
                      <option value="Credit / Debit Card">Credit / Debit Card</option>
                      <option value="Mobile Payment">Mobile Payment</option>
                      <option value="Online Payment">Online Payment</option>
                      <option value="LC">LC</option>
                      <option value="TT">TT</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-muted uppercase mb-1">Attention To</label>
                    <div className="relative">
                      <input type="text" value={attention} onChange={e => setAttention(e.target.value)}
                        placeholder="Mr. / Ms." className={`${docInputClass} pr-7`} />
                      {selectedCustomer && (selectedCustomer.contacts?.length > 0 || selectedCustomer.name) && (
                        <>
                          <select 
                            className="absolute right-0 top-0 bottom-0 w-8 opacity-0 cursor-pointer z-10"
                            onChange={e => e.target.value && setAttention(e.target.value)}
                            title="Select from contacts"
                            value=""
                          >
                            <option value="">(Select Contact)</option>
                            {selectedCustomer.name && <option value={selectedCustomer.name}>{selectedCustomer.name} (Primary)</option>}
                            {(selectedCustomer.contacts || []).map((c: any, i: number) => (
                               <option key={i} value={`${c.name}${c.designation ? ` - ${c.designation}` : ''}`}>{c.name}</option>
                            ))}
                          </select>
                          <div className="absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none text-muted border-l border-theme-subtle pl-1.5 flex items-center justify-center">
                             <ChevronDown size={14} />
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-muted uppercase mb-1">Shipping Terms</label>
                  <input
                    type="text"
                    list="shipping-terms-list"
                    value={shippingTerms}
                    onChange={e => setShippingTerms(e.target.value)}
                    placeholder="Select or type (e.g. FOB, CIF, Ex-Works)..."
                    className={docInputClass}
                  />
                  <datalist id="shipping-terms-list">
                    <option value="FOB" />
                    <option value="CIF" />
                    <option value="Ex-Works" />
                    <option value="CNF" />
                    <option value="CFR" />
                  </datalist>
                </div>

                {(currency === 'USD' || taxProfileId === 'tp_export_zero_rated' || selectedCustomer?.isForeign || selectedCustomer?.currency === 'USD') && (
                  <div>
                    <label className="block text-[10px] font-bold text-muted uppercase mb-1">Special Remarks (Commercial Invoice)</label>
                    <textarea
                      rows={2}
                      value={specialNote}
                      onChange={e => setSpecialNote(e.target.value)}
                      placeholder="Optional special remarks shown at bottom of Commercial Invoice..."
                      className={docInputClass}
                    />
                  </div>
                )}

                {/* Bank Account for Remittance */}
                <div className="bg-surface2/30 p-2.5 rounded-lg border border-theme-subtle space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="block text-[10px] font-bold text-muted uppercase flex items-center gap-1.5">
                      <Landmark size={12} className="text-rex-500" /> Remittance Bank Account
                    </label>
                    <button
                      type="button"
                      onClick={() => navigate('/admin/settings')}
                      className="text-[9px] text-blue-500 hover:underline font-semibold"
                    >
                      + Manage Banks in Settings
                    </button>
                  </div>
                  <select
                    value={bankDetailId}
                    onChange={e => setBankDetailId(e.target.value)}
                    className={`${docInputClass} font-medium`}
                  >
                    {bankAccounts.map((b: any) => (
                      <option key={b.id} value={b.id}>
                        {b.bankName} — A/C {b.accountNumber} ({b.branchName || 'Main'}{b.isDefault ? ' · Default' : ''})
                      </option>
                    ))}
                    <option value="none">— Do Not Show Bank Details on Invoice —</option>
                  </select>
                  {selectedBank && (
                    <div className="text-[10px] text-muted flex items-center justify-between px-1">
                      <span><strong>A/C Name:</strong> {selectedBank.accountName}</span>
                      {selectedBank.swiftCode && <span><strong>SWIFT:</strong> {selectedBank.swiftCode}</span>}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-muted uppercase mb-1">Additional Information if any *</label>
                  <textarea 
                    value={additionalInfo} 
                    onChange={e => setAdditionalInfo(e.target.value)} 
                    rows={2} 
                    className={`${docInputClass} resize-none`} 
                    placeholder="Custom statutory notes (optional — auto-generates from PO/Order/Quotation/Notes if left empty)" 
                  />
                </div>

                <div className="grid grid-cols-2 gap-3 border-t border-theme-subtle pt-2 mt-1">
                  <div>
                    <label className="block text-[10px] font-bold text-muted uppercase mb-1">Quotation No</label>
                    <input type="text" value={quotationNo} onChange={e => setQuotationNo(e.target.value)} placeholder="AHSQ-..." className={docInputClass} />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-[10px] font-bold text-muted uppercase">Dispatch No</label>
                      <button
                        type="button"
                        onClick={openGatePassPicker}
                        className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-0.5 cursor-pointer"
                        title="Pick 1 or more Dispatch Notes / Gate Passes to combine into this invoice"
                      >
                        <Truck size={10} /> Pick Multi
                      </button>
                    </div>
                    <input type="text" value={dispatchNo} onChange={e => setDispatchNo(e.target.value)} placeholder="DN-1001, DN-1002..." className={docInputClass} />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-muted uppercase mb-1">Order No (SO)</label>
                    <input type="text" value={orderNo} onChange={e => setOrderNo(e.target.value)} placeholder="SO-..." className={docInputClass} />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-muted uppercase mb-1">PO No</label>
                    <input type="text" value={poNo} onChange={e => setPoNo(e.target.value)} placeholder="PO-..." className={docInputClass} />
                  </div>
                </div>

                <div className="border-t border-theme-subtle pt-2 mt-1 space-y-2">
                  <div className="bg-surface2/40 border border-theme-subtle/60 rounded-lg p-2">
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[10px] font-bold text-primary flex items-center gap-1 uppercase tracking-wider">
                        <FileText size={12} className="text-blue-500" />
                        Terms & Conditions Preset
                      </label>
                      <button
                        type="button"
                        onClick={() => navigate('/admin/settings')}
                        className="text-[9px] text-blue-500 hover:underline font-semibold"
                      >
                        + Manage Presets
                      </button>
                    </div>
                    <select
                      value={selectedTermsPresetId}
                      onChange={e => handleSelectTermsPreset(e.target.value)}
                      className={`${docInputClass} font-medium text-xs`}
                    >
                      <option value="">-- Choose Preset (Payment & Delivery Terms) --</option>
                      {termsPresets.map((tp: any) => (
                        <option key={tp.id} value={tp.id}>
                          {tp.name} ({tp.validity || tp.paymentTerms}) {tp.isDefault ? '★ (Default)' : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="block text-[10px] font-bold text-muted uppercase">Payment Terms *</label>
                      {notes && <span className="text-[9px] text-emerald-500 font-semibold truncate max-w-[150px]">Active: {notes}</span>}
                    </div>

                    <div className="flex items-center gap-2">
                      <select
                        value={
                          notes.toLowerCase() === 'cash' ? 'Cash' :
                          /advance/i.test(notes) ? 'Advance' :
                          /7\s*days/i.test(notes) ? '7 Days Credit' :
                          /15\s*days/i.test(notes) ? '15 Days Credit' :
                          /30\s*days/i.test(notes) ? '30 Days Credit' :
                          /45\s*days/i.test(notes) ? '45 Days Credit' :
                          /60\s*days/i.test(notes) ? '60 Days Credit' :
                          /90\s*days/i.test(notes) ? '90 Days Credit' :
                          'custom'
                        }
                        onChange={e => {
                          const val = e.target.value;
                          if (val === 'Cash') {
                            setNotes('Cash');
                            setModeOfPayment('Cash');
                            setDueDate(date);
                          } else if (val === 'Advance') {
                            setNotes('100% Advance Payment');
                            setModeOfPayment('Bank Transfer');
                            setDueDate(date);
                          } else if (val.includes('Credit')) {
                            setNotes(val);
                            setModeOfPayment('Credit');
                            const days = parseInt(val, 10) || 30;
                            setDueDate(new Date(new Date(date).getTime() + days * 86400000).toISOString().split('T')[0]);
                          }
                        }}
                        className={`${docInputClass} font-semibold text-xs`}
                      >
                        <option value="Cash">Cash (Immediate / Cash on Delivery)</option>
                        <option value="Advance">Advance Payment (100% Upfront)</option>
                        <option value="7 Days Credit">7 Days Credit</option>
                        <option value="15 Days Credit">15 Days Credit</option>
                        <option value="30 Days Credit">30 Days Credit</option>
                        <option value="45 Days Credit">45 Days Credit</option>
                        <option value="60 Days Credit">60 Days Credit</option>
                        <option value="90 Days Credit">90 Days Credit</option>
                        <option value="custom">Custom / Other Terms...</option>
                      </select>

                      <div className="flex items-center gap-1 shrink-0">
                        {['Cash', '30 Days Credit'].map(term => (
                          <button
                            key={term}
                            type="button"
                            onClick={() => {
                              if (term === 'Cash') {
                                setNotes('Cash');
                                setModeOfPayment('Cash');
                                setDueDate(date);
                              } else {
                                setNotes('30 Days Credit');
                                setModeOfPayment('Credit');
                                setDueDate(new Date(new Date(date).getTime() + 30 * 86400000).toISOString().split('T')[0]);
                              }
                            }}
                            className={`px-2 py-1 text-[10px] font-bold rounded border transition-colors ${
                              notes.toLowerCase() === term.toLowerCase()
                                ? 'bg-rex-500/15 border-rex-500 text-rex-600 dark:text-rex-400'
                                : 'bg-surface border-theme text-muted hover:text-primary'
                            }`}
                          >
                            {term}
                          </button>
                        ))}
                      </div>
                    </div>

                    <textarea 
                      value={notes} 
                      onChange={e => setNotes(e.target.value)} 
                      rows={2} 
                      className={`${docInputClass} resize-none font-medium`} 
                      placeholder="e.g. Cash / 30 days from date of delivery / 50% Advance with confirmed PO" 
                    />
                  </div>
                </div>
              </div>
            </GlassCard>
          </div>

          {/* Row 2 — Line Items (full width) */}
          <GlassCard className="p-0 overflow-hidden">
            <div className="px-5 py-3 border-b border-theme-subtle flex flex-wrap items-center justify-between gap-3 bg-surface/40">
              <div className="flex items-center gap-3">
                <h2 className="text-[12px] font-black uppercase tracking-widest text-primary flex items-center gap-2">
                  <FileText size={16} className="text-blue-500" /> Line Items
                </h2>
                <span className="text-[10px] font-mono text-muted">{items.length} line{items.length !== 1 ? 's' : ''}</span>
              </div>

              {/* Partial / Multi-Dispatch Billing Quick-Selector + Gate Pass Picker */}
              <div className="flex flex-wrap items-center gap-2">
                {orderDispatchesList.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 bg-surface2/60 border border-theme-subtle/80 px-2.5 py-1 text-xs">
                    <span className="text-[10.5px] font-bold text-muted uppercase tracking-wider flex items-center gap-1 mr-1">
                      <Truck size={12} className="text-emerald-500" /> Dispatches:
                    </span>
                    <button
                      type="button"
                      onClick={() => handleToggleDispatchForInvoice('all')}
                      className={`px-2 py-0.5 text-[11px] font-semibold border transition-colors cursor-pointer ${
                        selectedDispatchIds.length === 0
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-surface text-muted border-theme-subtle hover:text-primary'
                      }`}
                    >
                      Full SO
                    </button>
                    {orderDispatchesList.map((dp: any, idx: number) => {
                      const dpKey = dp.gatePassId || dp.dispatchNo || dp.id;
                      const isSel = selectedDispatchIds.includes(dpKey);
                      return (
                        <button
                          key={dp.id || idx}
                          type="button"
                          onClick={() => handleToggleDispatchForInvoice(dpKey)}
                          className={`px-2 py-0.5 text-[11px] font-mono font-semibold border transition-colors cursor-pointer flex items-center gap-1 ${
                            isSel
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-surface text-secondary border-theme-subtle hover:border-emerald-500/50 hover:text-primary'
                          }`}
                          title="Click to toggle dispatch note (select 2+ to combine into one invoice)"
                        >
                          <span>{isSel ? '✓' : '+'}</span>
                          <span>{dpKey}</span>
                          <span className="opacity-80">({dp.dispatchedQty} pcs)</span>
                        </button>
                      );
                    })}
                  </div>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  icon={Truck}
                  onClick={openGatePassPicker}
                  className="h-7 text-[11px] px-2.5 border-emerald-500/30 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10"
                >
                  Pick Gate Passes (Multi)
                </Button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-theme-subtle bg-surface2/30">
                    <th className="px-5 py-3 text-[9px] font-bold text-muted uppercase tracking-wider w-8">#</th>
                    <th className="px-2 py-3 text-[9px] font-bold text-muted uppercase tracking-wider w-52">Product / Service</th>
                    <th className="px-2 py-3 text-[9px] font-bold text-muted uppercase tracking-wider">Description</th>
                    {(currency === 'USD' || selectedCustomer?.isForeign || selectedCustomer?.currency === 'USD') && (
                      <>
                        <th className="px-2 py-3 text-[9px] font-bold text-muted uppercase tracking-wider w-28">HS Code</th>
                        <th className="px-2 py-3 text-[9px] font-bold text-muted uppercase tracking-wider w-28">Country of Origin</th>
                      </>
                    )}
                    <th className="px-2 py-3 text-[9px] font-bold text-muted uppercase tracking-wider w-20 text-center">Qty</th>
                    <th className="px-2 py-3 text-[9px] font-bold text-muted uppercase tracking-wider w-32">Unit Price ({currency})</th>
                    <th className="px-2 py-3 text-[9px] font-bold text-muted uppercase tracking-wider w-32">Tax</th>
                    <th className="px-2 py-3 text-[9px] font-bold text-muted uppercase tracking-wider text-right w-32">Amount ({currency})</th>
                    <th className="w-10" />
                  </tr>
                </thead>
                <tbody>
                  {items.map((item, idx) => {
                    const lineAmt = item.qty * item.unitPrice;
                    const lineTax = lineAmt * (getTaxRate(item.taxRateId) / 100);
                    const isUsdLine = Boolean(currency === 'USD' || selectedCustomer?.isForeign || selectedCustomer?.currency === 'USD');
                    return (
                      <tr key={item.id} className={`border-b border-theme-subtle last:border-0 group hover:bg-surface2/20 transition-colors ${idx % 2 === 0 ? '' : 'bg-surface2/10'}`}>
                        <td className="px-5 py-2 text-[10px] text-muted font-mono">{idx + 1}</td>
                        <td className="px-2 py-2 min-w-[200px]">
                          <ProductAutocomplete
                            value={item.inventoryId}
                            onChange={(val, prod) => {
                              handleChangeItem(item.id, 'inventoryId', val);
                              if (prod) {
                                if (!item.description || item.description === 'Item Description') {
                                  handleChangeItem(item.id, 'description', prod.name + (prod.sku ? ` (${prod.sku})` : ''));
                                }
                                if (prod.unitPrice && !item.unitPrice) {
                                  handleChangeItem(item.id, 'unitPrice', Number(prod.unitPrice));
                                }
                              }
                            }}
                            placeholder="Search product / SKU..."
                            className="text-xs"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <div className="space-y-1">
                            <textarea
                              value={item.description}
                              onChange={e => handleChangeItem(item.id, 'description', e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  const el = e.currentTarget;
                                  const pos = el.selectionStart || 0;
                                  const before = el.value.slice(0, pos);
                                  const currentLine = before.split('\n').pop() || '';
                                  if (/^\s*[•\-]\s+/.test(currentLine)) {
                                    e.preventDefault();
                                    const nextVal = el.value.slice(0, pos) + '\n• ' + el.value.slice(el.selectionEnd || pos);
                                    handleChangeItem(item.id, 'description', nextVal);
                                    setTimeout(() => {
                                      el.selectionStart = el.selectionEnd = pos + 3;
                                    }, 0);
                                  }
                                }
                              }}
                              onInput={(e: any) => { e.target.style.height = 'auto'; e.target.style.height = e.target.scrollHeight + 'px'; }}
                              placeholder="Description…&#10;• Bullet point 1"
                              className={`${tableInputClass} resize-none overflow-hidden min-h-[40px] leading-relaxed`}
                              rows={2}
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const cur = String(item.description || '');
                                const next = cur.trim() ? `${cur.replace(/\s+$/, '')}\n• ` : '• ';
                                handleChangeItem(item.id, 'description', next);
                              }}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-bold text-blue-600 dark:text-blue-400 bg-blue-500/10 hover:bg-blue-500/20 rounded border border-blue-500/20 transition-colors"
                              title="Add bullet point"
                            >
                              • + Bullet
                            </button>
                          </div>
                        </td>
                        {isUsdLine && (
                          <>
                            <td className="px-2 py-2">
                              <input
                                type="text"
                                value={item.hsCode ?? '8473-30-90'}
                                onChange={e => handleChangeItem(item.id, 'hsCode', e.target.value)}
                                placeholder="8473-30-90"
                                className={`${tableInputClass} font-mono text-xs`}
                              />
                            </td>
                            <td className="px-2 py-2">
                              <input
                                type="text"
                                value={item.countryOfOrigin ?? 'Sri Lanka'}
                                onChange={e => handleChangeItem(item.id, 'countryOfOrigin', e.target.value)}
                                placeholder="Sri Lanka"
                                className={`${tableInputClass} text-xs`}
                              />
                            </td>
                          </>
                        )}
                        <td className="px-2 py-2">
                          <input type="number" min="1" value={item.qty} onChange={e => handleChangeItem(item.id, 'qty', Number(e.target.value))} className={`${tableInputClass} text-center`} />
                        </td>
                        <td className="px-2 py-2">
                          <input type="number" min="0" step="0.01" value={item.unitPrice} onChange={e => handleChangeItem(item.id, 'unitPrice', Number(e.target.value))} className={`${tableInputClass} font-mono`} />
                        </td>
                        <td className="px-2 py-2">
                          <select value={item.taxRateId} onChange={e => handleChangeItem(item.id, 'taxRateId', e.target.value)} className="w-full bg-transparent border-b border-transparent hover:border-black/10 dark:hover:border-white/10 focus:border-blue-500 px-2 py-1 text-xs outline-none transition-all">
                            <option value="">No Tax</option>
                            {taxRates.map((t: any) => <option key={t.id} value={t.id}>{t.name} ({t.rate}%)</option>)}
                          </select>
                        </td>
                        <td className="px-2 py-2 text-right text-xs font-mono font-semibold text-primary">{formatCurrency(lineAmt + lineTax, false, currency)}</td>
                        <td className="px-3 py-2 text-right">
                          <button onClick={() => handleRemoveItem(item.id)} disabled={items.length === 1} className="p-1.5 text-muted hover:text-red-500 hover:bg-red-500/10 rounded-lg disabled:opacity-20 transition-colors opacity-0 group-hover:opacity-100">
                            <Trash2 size={13} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="px-5 py-3 border-t border-theme-subtle flex items-center justify-between">
              <Button variant="ghost" size="sm" icon={Plus} onClick={handleAddItem} className="text-blue-500 border-blue-500/30 hover:bg-blue-500/10 text-xs">
                Add Line Item
              </Button>
              <div className="text-[10px] text-muted">
                Tab through cells to navigate quickly
              </div>
            </div>
          </GlassCard>

          {/* Row 3 — Totals Summary (right-aligned wide card) */}
          <div className="flex justify-end">
            <GlassCard className="p-6 bg-gradient-to-br from-blue-500/5 to-blue-600/10 border-blue-500/20 w-96">
              <h2 className="text-[12px] font-black uppercase tracking-widest text-blue-500 flex items-center gap-2 mb-5">
                <Calculator size={16} /> Invoice Summary
              </h2>
              <div className="space-y-3">
                <div className="flex justify-between items-center">
                  <span className="text-sm text-muted">{isTaxInclusive ? 'Gross Item Total' : 'Gross Subtotal'}</span>
                  <span className="font-mono text-sm font-semibold">{formatCurrency(grossAmount, false, currency)}</span>
                </div>

                {/* Discount Control Block */}
                <div className="py-2.5 border-t border-theme-subtle space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-muted">Discount</span>
                      <div className="flex items-center bg-surface border border-theme-subtle rounded p-0.5 text-[10px]">
                        <button
                          type="button"
                          onClick={() => handleDiscountTypeToggle('percent')}
                          className={`px-1.5 py-0.5 rounded font-bold transition-all ${discountType === 'percent' ? 'bg-blue-600 text-white shadow-xs' : 'text-muted hover:text-primary'}`}
                        >
                          %
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDiscountTypeToggle('amount')}
                          className={`px-1.5 py-0.5 rounded font-bold transition-all ${discountType === 'amount' ? 'bg-blue-600 text-white shadow-xs' : 'text-muted hover:text-primary'}`}
                        >
                          {currency}
                        </button>
                      </div>
                    </div>
                    <span className="text-xs font-mono font-semibold text-rose-500">
                      {discountAmt > 0 ? `-${formatCurrency(discountAmt, false, currency)}` : '0.00'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className={`flex items-center bg-surface border rounded-lg px-2.5 py-1.5 transition-all ${discountType === 'percent' ? 'border-blue-500/60 ring-1 ring-blue-500/20 bg-blue-500/5' : 'border-theme-subtle'}`}>
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="0.1"
                        placeholder="0"
                        value={discount}
                        onChange={e => handlePercentDiscountChange(e.target.value)}
                        onFocus={() => setDiscountType('percent')}
                        className="w-full bg-transparent text-xs font-mono outline-none text-primary"
                      />
                      <span className="text-[11px] text-muted ml-1 font-bold">%</span>
                    </div>
                    <div className={`flex items-center bg-surface border rounded-lg px-2.5 py-1.5 transition-all ${discountType === 'amount' ? 'border-blue-500/60 ring-1 ring-blue-500/20 bg-blue-500/5' : 'border-theme-subtle'}`}>
                      <span className="text-[10px] text-muted mr-1 font-semibold">{currency}</span>
                      <input
                        type="number"
                        min="0"
                        step="100"
                        placeholder="0.00"
                        value={discountAmount}
                        onChange={e => handleAmountDiscountChange(e.target.value)}
                        onFocus={() => setDiscountType('amount')}
                        className="w-full bg-transparent text-xs font-mono outline-none text-primary text-right"
                      />
                    </div>
                  </div>

                  {discountAmt > 0 && (
                    <div className="flex justify-between items-center text-xs text-muted pt-1">
                      <span>{isTaxInclusive ? 'Base Supply Value (Excl. VAT)' : 'Net Supply Value'}</span>
                      <span className="font-mono font-semibold text-primary">{formatCurrency(subtotal, false, currency)}</span>
                    </div>
                  )}
                </div>

                {currency !== 'LKR' && (
                  <div className="py-2 px-3 bg-surface2/40 border border-theme-subtle rounded-xl mt-3 flex items-center justify-between text-[11px]">
                    <span className="text-muted">LKR Equivalent ({currency} × {exchangeRate}):</span>
                    <strong className="font-mono text-primary">{formatCurrency((total || subtotal) * (exchangeRate || 1), false, 'LKR')}</strong>
                  </div>
                )}

                <div className="py-2 border-t border-theme-subtle space-y-3 mt-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-muted">Applicable Taxes</span>
                    <button
                      type="button"
                      onClick={() => setTaxEnabled(t => !t)}
                      className={`w-7 h-4 rounded-full transition-colors flex-shrink-0 ${taxEnabled ? 'bg-blue-500' : 'bg-surface2 border border-theme-subtle'}`}
                      title={taxEnabled ? 'Tax enabled' : 'Tax disabled'}
                    >
                      <span className={`block w-2.5 h-2.5 rounded-full bg-white shadow transition-transform mx-0.5 ${taxEnabled ? 'translate-x-3' : 'translate-x-0'}`} />
                    </button>
                  </div>
                  {taxEnabled && (
                    <div className="space-y-2">
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => { setTaxProfileId('tp_vat18'); setHideVatSeparately(false); }}
                          className={`p-1.5 text-[10px] font-bold rounded-lg border transition-all text-center leading-tight ${
                            !hideVatSeparately && taxProfileId !== 'tp_vat18_absorbed' && taxProfileId !== 'tp_opt1_absorbed'
                              ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                              : 'bg-surface2 text-muted hover:text-primary border-theme-subtle/70'
                          }`}
                        >
                          VAT Separated
                        </button>
                        <button
                          type="button"
                          onClick={() => { setTaxProfileId('tp_vat18_absorbed'); setHideVatSeparately(true); }}
                          className={`p-1.5 text-[10px] font-bold rounded-lg border transition-all text-center leading-tight ${
                            hideVatSeparately || taxProfileId === 'tp_vat18_absorbed' || taxProfileId === 'tp_opt1_absorbed'
                              ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                              : 'bg-surface2 text-muted hover:text-primary border-theme-subtle/70'
                          }`}
                        >
                          VAT Included
                        </button>
                      </div>

                      <div className="pt-2 border-t border-theme-subtle/50">
                        {/* Toggle: Tax Inclusive Pricing */}
                        <div className="flex items-center justify-between">
                          <div>
                            <div className="text-[11px] font-semibold text-primary">Tax Inclusive Pricing</div>
                            <div className="text-[9.5px] text-muted">Prices include VAT (extract without adding on top)</div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setIsTaxInclusive(!isTaxInclusive)}
                            className={`w-8 h-4 rounded-full transition-colors relative flex items-center ${isTaxInclusive ? 'bg-blue-600' : 'bg-gray-300 dark:bg-gray-700'}`}
                            title="Toggle tax inclusive pricing"
                          >
                            <span className={`block w-3 h-3 rounded-full bg-white shadow transition-transform mx-0.5 ${isTaxInclusive ? 'translate-x-4' : 'translate-x-0'}`} />
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {taxAmount > 0 && selectedTaxProfile && (
                  <div className="space-y-1 py-1 text-xs">
                    {isVatHidden ? (
                      <div className="flex justify-between items-center text-muted">
                        <span>VAT ({selectedTaxProfile.tax2_rate}% Absorbed - Not shown separately)</span>
                        <span className="font-mono text-emerald-500 font-semibold">{formatCurrency(taxBreakdown.tax2Amount || taxAmount, false, currency)} (Included in Total)</span>
                      </div>
                    ) : (
                      <>
                        {selectedTaxProfile.tax1_show_separately === 1 && (
                          <div className="flex justify-between items-center text-muted">
                            <span>{selectedTaxProfile.tax1_name} ({selectedTaxProfile.tax1_rate}%)</span>
                            <span className="font-mono text-amber-500">{isTaxInclusive ? '' : '+'}{formatCurrency(taxBreakdown.tax1Amount, false, currency)}</span>
                          </div>
                        )}
                        {selectedTaxProfile.tax1_show_separately === 0 && Number(selectedTaxProfile.tax1_rate) > 0 && (
                          <div className="flex justify-between items-center text-muted">
                            <span>{selectedTaxProfile.tax1_name} ({selectedTaxProfile.tax1_rate}%)</span>
                            <span className="font-mono text-emerald-500">{formatCurrency(taxBreakdown.tax1Amount, false, currency)} (Absorbed)</span>
                          </div>
                        )}
                        {selectedTaxProfile.tax2_show_separately === 1 && !hideVatSeparately && (
                          <div className="flex justify-between items-center text-muted">
                            <span>{selectedTaxProfile.tax2_name} ({selectedTaxProfile.tax2_rate}%{isTaxInclusive ? ' Extracted' : ''})</span>
                            <span className="font-mono text-blue-500 font-semibold">{isTaxInclusive ? '' : '+'}{formatCurrency(taxBreakdown.tax2Amount, false, currency)}</span>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}
                
                <div className="pt-4 border-t border-blue-500/30 flex justify-between items-center">
                  <span className="text-base font-black text-primary uppercase tracking-wide">Grand Total</span>
                  <span className="text-3xl font-black text-blue-600 font-mono">{formatCurrency(total, false, currency)}</span>
                </div>

                {advanceDeducted > 0 && (
                  <div className="pt-3 border-t border-theme-subtle space-y-2">
                    <div className="flex justify-between items-center text-xs">
                      <span className="font-bold text-emerald-700 dark:text-emerald-400">Less Advance Paid ({receiptNos})</span>
                      <span className="font-mono font-bold text-emerald-600">-{formatCurrency(advanceDeducted, false, currency)}</span>
                    </div>
                    <div className="pt-2 border-t border-emerald-500/20 flex justify-between items-center">
                      <span className="text-sm font-black text-primary uppercase tracking-wide">Net Balance Due</span>
                      <span className="text-2xl font-black text-emerald-600 font-mono">
                        {formatCurrency(Math.max(0, total - advanceDeducted), false, currency)}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </GlassCard>
          </div>

        </div>
      )}

      {/* Advance Payment Receipt Modal */}
      <CreatePaymentReceiptModal
        isOpen={receiptModalOpen}
        onClose={() => setReceiptModalOpen(false)}
        order={loadedSourceOrder || (orderNo ? { id: paramOrderId, orderNo, customerId, customerName: customCustomer?.name || attention, totalPrice: total } : undefined)}
        quotation={loadedSourceQuote || (quotationNo ? { id: paramQuoteId, quotationNo, customerId, customerName: customCustomer?.name || attention, totalAmount: total } : undefined)}
        settings={company}
        onSuccess={(receipt) => {
          refreshAdvanceReceipts();
          const unboxed = receipt?.receipt || receipt;
          toast(`Official Advance Payment Receipt ${unboxed?.receiptNo || ''} created & credited!`, 'success');
        }}
      />

      {/* Multi Gate Pass / Dispatch Note Picker Modal */}
      <Modal
        isOpen={gatePassPickerOpen}
        onClose={() => setGatePassPickerOpen(false)}
        title="Combine Multiple Dispatch Notes / Gate Passes into Invoice"
        size="lg"
      >
        <div className="space-y-3 text-xs">
          <p className="text-muted">
            Select 1, 2, or more Dispatch Notes / Gate Passes below to combine all their dispatched items into this single invoice.
          </p>

          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input
                type="text"
                value={gatePassSearch}
                onChange={(e) => setGatePassSearch(e.target.value)}
                placeholder="Search Gate Pass #, Sales Order #, Customer..."
                className="w-full bg-surface border border-theme-subtle rounded-lg pl-8 pr-3 py-2 text-xs text-primary outline-none focus:border-blue-500"
              />
            </div>
            {customerId && (
              <label className="flex items-center gap-1.5 text-[11px] text-muted cursor-pointer shrink-0 select-none">
                <input
                  type="checkbox"
                  checked={showAllGatePassCustomers}
                  onChange={(e) => setShowAllGatePassCustomers(e.target.checked)}
                  className="rounded accent-blue-600"
                />
                All customers
              </label>
            )}
          </div>

          <div className="max-h-[340px] overflow-y-auto border border-theme-subtle rounded-lg divide-y divide-theme-subtle/50">
            {loadingGatePasses ? (
              <div className="p-8 text-center text-muted">Loading dispatch notes...</div>
            ) : (() => {
              const q = gatePassSearch.trim().toLowerCase();
              const filtered = (allGatePasses || []).filter((gp: any) => {
                const isGoods = gp.type === 'goods_delivery' || gp.type === 'sales_delivery' || gp.orderNo || gp.orderId;
                if (!isGoods) return false;
                if (!showAllGatePassCustomers && customerId && gp.customerId && String(gp.customerId) !== String(customerId)) return false;
                if (!q) return true;
                const hay = `${gp.id || ''} ${gp.passNo || ''} ${gp.orderNo || ''} ${gp.customerCompany || ''} ${gp.customerName || ''}`.toLowerCase();
                return hay.includes(q);
              });
              if (filtered.length === 0) {
                return <div className="p-8 text-center text-muted">No matching dispatch notes found.</div>;
              }
              return filtered.map((gp: any) => {
                const isChecked = pickedGatePassIds.includes(gp.id);
                let gpItems: any[] = [];
                try { gpItems = typeof gp.items === 'string' ? JSON.parse(gp.items) : (gp.items || []); } catch {}
                const totalQty = Array.isArray(gpItems) ? gpItems.reduce((s: number, it: any) => s + (Number(it.qty) || 0), 0) : 0;
                const gpRef = String(gp.passNo || gp.id || '').trim().toLowerCase();
                const gpIdLower = String(gp.id || '').trim().toLowerCase();
                const linkedInv = (allInvoices || []).find((inv: any) => {
                  const st = String(inv?.status || '').toLowerCase();
                  if (st === 'cancelled' || st === 'canceled') return false;
                  if (inv.isProforma || inv.invoiceType === 'proforma' || inv.invoiceNo?.startsWith('PI-') || inv.id?.startsWith('PI-')) return false;
                  const tokens = String(inv.dispatchNo || '').split(',').map((s: string) => s.trim().toLowerCase()).filter(Boolean);
                  return tokens.includes(gpRef) || tokens.includes(gpIdLower) || inv.gatePassId === gp.id;
                });
                return (
                  <label
                    key={gp.id}
                    className={`flex items-center justify-between gap-3 px-3.5 py-2.5 cursor-pointer transition-colors ${
                      isChecked ? 'bg-emerald-500/10' : 'hover:bg-surface2/60'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() =>
                          setPickedGatePassIds(prev =>
                            prev.includes(gp.id) ? prev.filter(id => id !== gp.id) : [...prev, gp.id]
                          )
                        }
                        className="rounded accent-emerald-600"
                      />
                      <div className="min-w-0">
                        <div className="font-mono font-bold text-primary flex items-center gap-2 flex-wrap">
                          <span>{gp.id}</span>
                          {gp.orderNo && (
                            <span className="text-[10px] px-1.5 py-0.5 bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">
                              SO: {gp.orderNo}
                            </span>
                          )}
                          {linkedInv && (
                            <span className="text-[10px] px-1.5 py-0.5 bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                              Invoiced: {linkedInv.invoiceNo || linkedInv.id}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-muted truncate">
                          {gp.customerCompany || gp.customerName || 'Customer'}
                          {gpItems.length > 0 && ` • ${gpItems.length} item(s) (${totalQty} qty)`}
                        </div>
                      </div>
                    </div>
                    <span className="text-[11px] font-mono text-muted shrink-0">
                      {gp.issuedDate || gp.createdAt ? String(gp.issuedDate || gp.createdAt).slice(0, 10) : ''}
                    </span>
                  </label>
                );
              });
            })()}
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-theme-subtle">
            <span className="text-muted font-semibold">
              Selected: <strong className="text-emerald-600 dark:text-emerald-400">{pickedGatePassIds.length}</strong> dispatch note(s)
            </span>
            <div className="flex gap-2">
              <Button variant="ghost" type="button" onClick={() => setGatePassPickerOpen(false)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                type="button"
                onClick={handleLoadPickedGatePasses}
                disabled={pickedGatePassIds.length === 0}
              >
                Combine into Invoice ({pickedGatePassIds.length})
              </Button>
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
};
