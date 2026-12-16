import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { 
  X, ShoppingBag, FileText, Calendar, Building2, User, Phone, 
  MapPin, UploadCloud, Eye, Trash2, CheckCircle2, AlertCircle, 
  Package, DollarSign, AlertTriangle, ShieldCheck, Lock, Clock,
  Plus, Edit3, Loader2, FileCheck, Crop
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { formatCurrency, formatDate, openDataUriOrUrl, resolveFileUrl } from '@/lib/utils';
import { createFinishedGoodsOrder, fetchNextDocumentNumber, uploadFileToStorage, assignCustomerPoFromPool, updateCustomer, syncCustomerVatDetails } from '@/lib/api';
import { CustomerPoPoolModal } from '@/components/crm/CustomerPoPoolModal';
import { ImageCropEditorModal } from '@/components/crm/ImageCropEditorModal';
import { VatScanAnimation } from '@/components/crm/VatScanAnimation';
import { VatCertificateViewerModal, VatCertificateData, parseVatCertificate } from '@/components/crm/VatCertificateViewerModal';
import { scanVatCertificateFile } from '@/lib/vatCertificateHelper';
import { useDialog } from '@/components/ui/DialogProvider';
import { useCustomers, useLeads, useInvoices, useFinishedGoodsOrders, invalidateDataCache } from '@/hooks/useData';
import { useAuth } from '@/contexts/AuthContext';

export interface CreateSalesOrderModalProps {
  isOpen: boolean;
  onClose: () => void;
  quotationData?: {
    group: any;
    quotation: any;
    type?: 'custom' | 'product';
  } | null;
  onSuccess?: (createdOrder: any) => void;
}

export const CreateSalesOrderModal: React.FC<CreateSalesOrderModalProps> = ({
  isOpen,
  onClose,
  quotationData,
  onSuccess
}) => {
  const { toast } = useDialog();
  const navigate = useNavigate();
  const { user, can } = useAuth();
  const { data: customers = [] } = useCustomers();
  const { data: leads = [] } = useLeads();
  const { data: allInvoices = [] } = useInvoices();
  const { data: allOrders = [] } = useFinishedGoodsOrders();

  const [submitting, setSubmitting] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [poMode, setPoMode] = useState<'received' | 'pending' | 'without_po'>('received');
  const [withoutPoReason, setWithoutPoReason] = useState('Verbal / Phone Confirmation');
  const [adminOverrideWaiver, setAdminOverrideWaiver] = useState(false);
  const [advanceWaiverReason, setAdvanceWaiverReason] = useState('');
  const [advanceMode, setAdvanceMode] = useState<'receipt' | 'responsibility'>('receipt');
  const [advanceReceiptAttachment, setAdvanceReceiptAttachment] = useState('');
  const [advanceReceiptAttachmentName, setAdvanceReceiptAttachmentName] = useState('');
  const [advanceReceiptNo, setAdvanceReceiptNo] = useState('');
  const [advanceAmount, setAdvanceAmount] = useState('');
  const [isUploadingAdvanceReceipt, setIsUploadingAdvanceReceipt] = useState(false);
  const [advanceResponsibilityAccepted, setAdvanceResponsibilityAccepted] = useState(false);
  const [showPoPoolPicker, setShowPoPoolPicker] = useState(false);
  const [cropEditorImage, setCropEditorImage] = useState<{ src: string; name: string } | null>(null);
  const [pickedPoolId, setPickedPoolId] = useState<string | null>(null);
  const [vatCertificate, setVatCertificate] = useState<VatCertificateData | null>(null);
  const [scanningVat, setScanningVat] = useState(false);
  const [scanningVatPreview, setScanningVatPreview] = useState<{ name: string; previewUrl?: string } | null>(null);
  const [vatScanResult, setVatScanResult] = useState<{ vatNumber?: string; svatNumber?: string; companyName?: string; address?: string } | null>(null);
  const [vatMismatch, setVatMismatch] = useState<{
    companyChanged: boolean;
    addressChanged: boolean;
    vatChanged: boolean;
    savedCompany: string;
    savedAddress: string;
    savedVat: string;
    certCompany: string;
    certAddress: string;
    certVat: string;
    resolved?: boolean;
  } | null>(null);
  const [updatingCustomerFromVat, setUpdatingCustomerFromVat] = useState(false);
  const [showVatCertViewer, setShowVatCertViewer] = useState(false);
  const [showInlineVatPreview, setShowInlineVatPreview] = useState(false);
  const [vatExtractFailed, setVatExtractFailed] = useState(false);
  const [proceedWithoutVatCert, setProceedWithoutVatCert] = useState(false);
  const [withoutVatCertReason, setWithoutVatCertReason] = useState('');
  const [vatEditFields, setVatEditFields] = useState({
    vatNumber: '',
    companyName: '',
    address: '',
  });

  const isAdminOnly = Boolean(
    user?.role === 'admin' ||
    user?.username === 'admin' ||
    user?.roleName?.toLowerCase() === 'admin' ||
    user?.roleName?.toLowerCase().includes('administrator') ||
    user?.permissions?.includes('*')
  );

  // Check if an Advance Proforma Invoice or payment exists for this Quotation
  const linkedProforma = useMemo(() => {
    if (!quotationData) return null;
    const { group, quotation } = quotationData;
    const qId = String(quotation?.id || '');
    const qNo = String(group?.quoNo || quotation?.quotationNo || quotation?.docNo || '').trim().toLowerCase();

    return allInvoices.find((inv: any) => {
      const isPI = Boolean(
        inv.isProforma || 
        inv.invoiceType === 'proforma' || 
        inv.status === 'proforma' || 
        String(inv.id || inv.invoiceNo || '').startsWith('PI-')
      );
      if (!isPI) return false;

      const matchId = qId && String(inv.quotationId) === qId;
      const invQNo = String(inv.quotationNo || inv.orderNo || '').trim().toLowerCase();
      const matchNo = qNo && invQNo && (invQNo === qNo || qNo.includes(invQNo) || invQNo.includes(qNo));
      return matchId || matchNo;
    });
  }, [quotationData, allInvoices]);

  const proformaTotal = Number(linkedProforma?.total || linkedProforma?.amount || 0);
  const proformaPaid = Number(linkedProforma?.paidAmount || 0);
  const hasAdvancePaid = Boolean(
    linkedProforma && (
      proformaPaid > 0 || 
      linkedProforma.status === 'paid' || 
      linkedProforma.status === 'partially_paid'
    )
  );

  const hasAdvance = hasAdvancePaid;

  // Match the customer from registration to inspect their condition
  const matchedCustomer = useMemo(() => {
    if (!quotationData) return null;
    const { group, quotation } = quotationData;
    const qLeadId = group?.leadId || quotation?.leadId;
    const lead = leads.find((l: any) => l.id === qLeadId);
    const custId = qLeadId || (lead as any)?.customerId;

    if (custId) {
      const found = customers.find((c: any) => c.id === custId || c.id === (lead as any)?.customerId);
      if (found) return found;
    }

    const cName = group?.clientName || group?.clientCompany || group?.leadCompany || group?.leadName;
    if (cName) {
      const found = customers.find((c: any) => 
        (c.name && c.name.toLowerCase() === cName.toLowerCase()) || 
        (c.company && c.company.toLowerCase() === cName.toLowerCase())
      );
      if (found) return found;
    }

    return null;
  }, [quotationData, customers, leads]);

  // Is Advance explicitly requested in this customer's registration conditions?
  const isAdvanceRequiredByCustomer = useMemo(() => {
    if (matchedCustomer) {
      return Boolean(matchedCustomer.requiresAdvance === true || matchedCustomer.requiresAdvance === 1);
    }
    if (quotationData) {
      const { group, quotation } = quotationData;
      const qLeadId = group?.leadId || quotation?.leadId;
      const lead = leads.find((l: any) => l.id === qLeadId);
      if (lead) {
        return Boolean((lead as any).requiresAdvance === true || (lead as any).requiresAdvance === 1);
      }
    }
    return false;
  }, [matchedCustomer, quotationData, leads]);

  // Advance is missing ONLY if customer registration mandates it AND no advance proforma exists
  const isAdvanceMissing = isAdvanceRequiredByCustomer && !hasAdvance;

  // Form State
  const [formData, setFormData] = useState({
    orderNo: '',
    quoteId: '',
    quotationNo: '',
    customerId: '',
    customerName: '',
    customerCompany: '',
    attention: '',
    customerPhone: '',
    customerEmail: '',
    deliveryAddress: '',
    paymentTerms: 'Standard Terms',
    customerPoNo: '',
    customerPoDate: '',
    customerPoAttachment: '',
    customerPoAttachmentName: '',
    orderDate: new Date().toISOString().slice(0, 10),
    targetDeliveryDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
    items: [] as any[],
    subtotal: 0,
    discount: 0,
    discountType: 'percent' as 'percent' | 'amount',
    discountAmount: 0,
    taxAmount: 0,
    taxRate: 0,
    taxProfileId: '',
    isTaxInclusive: false,
    vatAmount: 0,
    ssclAmount: 0,
    totalPrice: 0,
    status: 'Confirmed',
    currency: 'LKR',
    exchangeRate: 1,
    notes: ''
  });

  const initializedKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      initializedKeyRef.current = null;
      return;
    }
    if (!quotationData) return;

    const initKey = String(quotationData.quotation?.id || quotationData.group?.quoNo || 'open');
    if (initializedKeyRef.current === initKey) return;
    initializedKeyRef.current = initKey;

    const { group, quotation, type } = quotationData;

    let quoteData: any = {};
    if (quotation.parsed && typeof quotation.parsed === 'object' && Object.keys(quotation.parsed).length > 0) {
      quoteData = quotation.parsed;
    } else if (quotation.data) {
      try {
        quoteData = typeof quotation.data === 'string' ? JSON.parse(quotation.data || '{}') : quotation.data;
      } catch (e) {
        quoteData = {};
      }
    }
    if (typeof quoteData === 'string') {
      try { quoteData = JSON.parse(quoteData); } catch (e) {}
    }

    const isProduct = Boolean(
      type === 'product' ||
      group?.isProduct ||
      quoteData.isProductQuotation === true ||
      quotation.isProductQuotation === true ||
      quoteData.quotationCategory === 'product' ||
      String(group?.quoNo || quotation.quotationNo || quotation.docNo || '').startsWith('PQ')
    );

    const rawItems = quoteData.custItems || quoteData.items || quoteData.jobItems || [];
    let itemsList = (Array.isArray(rawItems) ? rawItems : []).map((ci: any) => {
      const q = Math.max(0, Number(ci.qty) || 1);
      const rawPrice = ci.unitPrice !== undefined ? ci.unitPrice : (ci.price !== undefined ? ci.price : null);
      const up = Number(rawPrice !== null ? rawPrice : (q > 0 && (ci.total || ci.amount) ? (Number(ci.total || ci.amount) / q) : 0)) || 0;
      const amt = Number(ci.amount ?? ci.total ?? (q * up)) || (q * up);
      return {
        productId: ci.productId || ci.inventoryId || (isProduct ? 'CUSTOM-PRODUCT' : 'CUSTOM-JOB'),
        productName: ci.name || ci.desc || ci.description || 'Quoted Item',
        productSku: ci.sku || '',
        description: ci.description || ci.desc || ci.name || '',
        qty: q,
        unitPrice: up,
        amount: amt,
        uom: ci.uom || ci.unit || 'Nos'
      };
    });

    const quoteBaseTotal = Number(
      quoteData.custTotals?.subtotal ||
      quoteData.custTotals?.total ||
      quoteData.totals?.subtotal ||
      quoteData.totals?.total ||
      quoteData.subtotal ||
      quoteData.total ||
      quoteData.grandTotal ||
      0
    );
    const quoteVat = Number(quoteData.custVat || quoteData.vatAmount || quoteData.custTotals?.vat || quoteData.vat || 0);
    const quoteSscl = Number(quoteData.custSscl || quoteData.ssclAmount || quoteData.custTotals?.sscl || quoteData.sscl || 0);
    const initialTax = Number(quoteData.taxAmount || quoteData.custTaxAmount || (quoteVat + quoteSscl) || 0);
    const initialGrand = Number(
      quotation.totalAmount ||
      quoteData.custTotals?.withSSCL ||
      quoteData.custTotals?.total ||
      quoteData.total ||
      quoteData.grandTotal ||
      0
    );
    const fallbackBasePrice = quoteBaseTotal > 0
      ? quoteBaseTotal
      : (initialTax > 0 && initialGrand > initialTax ? (initialGrand - initialTax) : initialGrand);

    if (itemsList.length === 1 && itemsList[0].unitPrice === 0 && fallbackBasePrice > 0) {
      itemsList[0].unitPrice = Number((fallbackBasePrice / itemsList[0].qty).toFixed(2));
      itemsList[0].amount = fallbackBasePrice;
    }

    if (itemsList.length === 0) {
      if (Array.isArray(quoteData.jobItems) && quoteData.jobItems.length > 0) {
        const jiText = quoteData.jobItems.map((j: any) => j.text || j.desc || '').filter(Boolean).join(', ');
        const qQty = Math.max(1, Number(quoteData.jobQty) || 1);
        const resolvedUnitPrice = qQty > 0 ? Number((fallbackBasePrice / qQty).toFixed(2)) : fallbackBasePrice;
        itemsList = [{
          productId: 'CUSTOM-JOB',
          productName: quoteData.subject || quotation.subject || `Quotation ${group?.quoNo || ''} Job`,
          productSku: '',
          description: (quoteData.subject ? `${quoteData.subject} - ` : '') + (jiText || 'Custom Machining Job'),
          qty: qQty,
          unitPrice: resolvedUnitPrice,
          amount: fallbackBasePrice,
          uom: 'Lot'
        }];
      } else {
        itemsList = [{
          productId: isProduct ? 'CUSTOM-PRODUCT' : 'CUSTOM-JOB',
          productName: quotation.subject || quoteData.subject || `Quotation ${group?.quoNo || ''} Job`,
          productSku: '',
          description: quotation.subject || quoteData.subject || `Quotation ${group?.quoNo || ''} Production Order`,
          qty: 1,
          unitPrice: fallbackBasePrice,
          amount: fallbackBasePrice,
          uom: 'Lot'
        }];
      }
    }

    const itemsSum = itemsList.reduce((acc: number, it: any) => acc + (Number(it.amount) || ((Number(it.qty) || 1) * Number(it.unitPrice || 0))), 0);
    let subtotal = Number(quoteData.custTotals?.subtotal || quoteData.totals?.subtotal || quoteData.subtotal) || (itemsSum > 0 ? itemsSum : fallbackBasePrice);

    const rawDiscountType: 'percent' | 'amount' = (quoteData.custDiscountType || quoteData.discountType) === 'percent' ? 'percent' : 'amount';
    let quoteDiscount = Number(quoteData.custDiscount || quoteData.discount || 0);
    let quoteDiscountAmount = Number(quoteData.custDiscountAmount || quoteData.custTotals?.discount || quoteData.totals?.discount || quoteData.discountAmount || 0);

    if (rawDiscountType === 'percent') {
      if (!quoteDiscount && quoteDiscountAmount > 0 && subtotal > 0) {
        quoteDiscount = Number(((quoteDiscountAmount / subtotal) * 100).toFixed(2));
      }
      if (!quoteDiscountAmount && quoteDiscount > 0 && subtotal > 0) {
        quoteDiscountAmount = Number(((subtotal * (quoteDiscount / 100))).toFixed(2));
      }
    } else {
      if (!quoteDiscountAmount && quoteDiscount > 0) {
        quoteDiscountAmount = quoteDiscount;
      }
      if (!quoteDiscount && quoteDiscountAmount > 0) {
        quoteDiscount = quoteDiscountAmount;
      }
    }

    let discountVal = rawDiscountType === 'percent' ? quoteDiscount : quoteDiscountAmount;
    let netBase = Number(quoteData.custTotals?.total) || Math.max(0, subtotal - quoteDiscountAmount);

    let vatAmount = quoteVat;
    let ssclAmount = 0;
    let taxAmount = vatAmount > 0 ? vatAmount : (quoteSscl > 0 ? 0 : initialTax);

    let isQuoteTaxInclusive = Boolean(
      isProduct ||
      quoteData.isProductQuotation ||
      quoteData.isTaxInclusive ||
      quotation.isProductQuotation ||
      String(group?.quoNo || quotation.quotationNo || '').startsWith('PQ')
    );

    let grandTotal = Number(quotation.totalAmount) || Number(quoteData.custTotals?.withSSCL) || Number(quoteData.custTotals?.total) || Number(quoteData.total) || 0;

    const hasTaxConfig = Boolean(quoteData.selectedProfileId || quoteData.taxProfileId || quoteData.taxEnabled || vatAmount > 0 || ssclAmount > 0);
    if (taxAmount === 0 && grandTotal > netBase && hasTaxConfig) {
      taxAmount = Math.max(0, Number((grandTotal - netBase).toFixed(2)));
    }

    if (grandTotal === 0) {
      grandTotal = isQuoteTaxInclusive ? netBase : (netBase + taxAmount);
    }

    const hasSeparateTax = vatAmount > 0 || ssclAmount > 0 || taxAmount > 0;
    if (isQuoteTaxInclusive && hasSeparateTax) {
      const netSupplyBase = Math.max(0, grandTotal - taxAmount);
      const divisor = (netSupplyBase > 0 && grandTotal > netSupplyBase) ? (grandTotal / netSupplyBase) : 1;
      if (divisor > 1.001) {
        const itemsAreTaxInclusive = itemsSum > 0 && (
          Math.abs((itemsSum / divisor) - subtotal) < Math.abs(itemsSum - subtotal) ||
          Math.abs((itemsSum / divisor) - (netSupplyBase + (quoteDiscountAmount / divisor))) < Math.max(2, itemsSum * 0.005)
        );
        if (itemsAreTaxInclusive) {
          itemsList = itemsList.map((it: any) => {
            const up = Number((Number(it.unitPrice || 0) / divisor).toFixed(2));
            const amt = Number((Number(it.amount || (it.qty * it.unitPrice)) / divisor).toFixed(2));
            return { ...it, unitPrice: up, amount: amt };
          });
          subtotal = itemsList.reduce((acc: number, it: any) => acc + (Number(it.amount) || 0), 0);
        } else if (Math.abs((subtotal / divisor) - netSupplyBase) < Math.abs(subtotal - netSupplyBase)) {
          subtotal = Number((subtotal / divisor).toFixed(2));
        }
        if (quoteDiscountAmount > 0) {
          const expectedExclDiscount = Math.max(0, subtotal - netSupplyBase);
          const dividedDiscount = Number((quoteDiscountAmount / divisor).toFixed(2));
          if (Math.abs(dividedDiscount - expectedExclDiscount) < Math.abs(quoteDiscountAmount - expectedExclDiscount)) {
            quoteDiscountAmount = dividedDiscount;
            if (rawDiscountType === 'amount') {
              discountVal = dividedDiscount;
            }
          }
        }
      }
      isQuoteTaxInclusive = false;
    }

    const rawTaxProfileId = quoteData.selectedProfileId || quoteData.taxProfileId || quotation.taxProfileId || (taxAmount > 0 ? 'tp_vat18' : '');

    // For old Custom Quotations with SSCL Absorbed (tp_opt2_sscl_absorbed_vat_sep / tp_vat_sscl),
    // absorb SSCL into item unitPrice & subtotal (e.g. 1100 -> 1127.50) and apply VAT on top (no separate SSCL)
    if (!isQuoteTaxInclusive && (rawTaxProfileId === 'tp_opt2_sscl_absorbed_vat_sep' || rawTaxProfileId === 'tp_vat_sscl')) {
      const t1Rate = Number(quoteData.selectedProfile?.tax1_rate ?? 2.5) / 100;
      const mult = 1 + t1Rate;
      if (mult > 1) {
        itemsList = itemsList.map((it: any) => {
          const up = Number((Number(it.unitPrice || 0) * mult).toFixed(2));
          const amt = Number((Number(it.amount || (it.qty * it.unitPrice)) * mult).toFixed(2));
          return { ...it, unitPrice: up, amount: amt };
        });
        subtotal = itemsList.reduce((acc: number, it: any) => acc + (Number(it.amount) || 0), 0);
        if (quoteDiscountAmount > 0) {
          quoteDiscountAmount = Number((quoteDiscountAmount * mult).toFixed(2));
          if (rawDiscountType === 'amount') {
            discountVal = quoteDiscountAmount;
          }
        }
        netBase = Math.max(0, Number((subtotal - quoteDiscountAmount).toFixed(2)));
      }
    }

    if (!isQuoteTaxInclusive && vatAmount > 0) {
      grandTotal = Number((netBase + vatAmount).toFixed(2));
    }
    const taxProfileId =
      rawTaxProfileId === 'tp_opt1_absorbed'
        ? 'tp_vat18_absorbed'
        : (rawTaxProfileId === 'tp_opt2_sscl_absorbed_vat_sep' || rawTaxProfileId === 'tp_vat_sscl' || rawTaxProfileId === 'tp_opt3_both_separate' || rawTaxProfileId === 'tp_opt4_sscl_included_vat_sep')
        ? 'tp_vat18'
        : rawTaxProfileId;
    const taxRate = Number(quoteData.selectedProfile?.tax2_rate || (netBase > 0 && taxAmount > 0 ? Number(((taxAmount / netBase) * 100).toFixed(2)) : 0));

    const cust = customers.find((c: any) => c.id === group.leadId);
    const lead = leads.find((l: any) => l.id === group.leadId);
    const custId = cust?.id || (lead as any)?.customerId || (group.leadId?.startsWith('CUST') ? group.leadId : null);

    const resolvedCompany = cust?.company || lead?.company || quoteData.customerCompany || group.clientCompany || group.leadCompany || '';
    const resolvedCustName = cust?.name || lead?.name || quoteData.customerName || group.clientName || group.leadName || resolvedCompany || 'Customer';
    const attn = quoteData.attention || quotation.attention || group.clientContact || group.leadContact || (cust as any)?.name || (lead as any)?.name || '';

    // Check if any existing sales order already exists for this quotation
    const qId = String(quotation.id || '');
    const qNo = String(group.quoNo || quotation.quotationNo || quotation.docNo || '').trim().toLowerCase();
    const existingOrdersForQuote = (allOrders || []).filter((o: any) => {
      const matchId = qId && String(o.quoteId) === qId;
      const oQNo = String(o.quotationNo || '').trim().toLowerCase();
      const matchNo = qNo && oQNo && oQNo === qNo;
      return matchId || matchNo;
    });
    const isSubsequentOrder = existingOrdersForQuote.length > 0;

    // For subsequent sales orders on the same quotation, DO NOT reload the previous order's PO details!
    const initPoNo = isSubsequentOrder ? '' : (quotation.customerPoNo || quoteData.customerPoNo || quoteData.poNo || '');
    const initPoDate = isSubsequentOrder ? '' : (quotation.customerPoDate || quoteData.customerPoDate || '');
    const initPoAttachment = isSubsequentOrder ? '' : (quotation.customerPoAttachment || quoteData.customerPoAttachment || '');
    const initPoAttachmentName = (!isSubsequentOrder && initPoAttachment)
      ? `PO_${initPoNo || 'Attachment'}.pdf`
      : '';

    const isQuoteUSD = Boolean(
      quotation.currency === 'USD' ||
      quoteData.currency === 'USD' ||
      cust?.currency === 'USD' ||
      cust?.isForeign ||
      (lead as any)?.currency === 'USD' ||
      (lead as any)?.isForeign ||
      quotation.selectedProfileId === 'tp_export_zero_rated' ||
      quoteData.selectedProfileId === 'tp_export_zero_rated'
    );
    const resolvedOrderCur = isQuoteUSD ? 'USD' : (quoteData.currency || quotation.currency || cust?.currency || (lead as any)?.currency || 'LKR');
    const resolvedOrderRate = Number(quoteData.exchangeRate || quotation.exchangeRate || (resolvedOrderCur === 'USD' ? 310 : 1));

    setFormData({
      orderNo: '',
      quoteId: quotation.id,
      quotationNo: group.quoNo,
      customerId: custId || '',
      customerName: resolvedCustName,
      customerCompany: resolvedCompany,
      attention: attn,
      customerPhone: group.clientPhone || group.leadPhone || '',
      customerEmail: group.clientEmail || group.leadEmail || '',
      deliveryAddress: group.clientAddress || group.leadAddress || quoteData.customerAddress || quoteData.deliveryAddress || '',
      paymentTerms: quoteData.custTerms || quoteData.terms || quoteData.paymentTerms || 'Standard Terms',
      customerPoNo: initPoNo,
      customerPoDate: initPoDate,
      customerPoAttachment: initPoAttachment,
      customerPoAttachmentName: initPoAttachmentName,
      orderDate: new Date().toISOString().slice(0, 10),
      targetDeliveryDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
      items: itemsList,
      subtotal,
      discount: discountVal,
      discountType: rawDiscountType,
      discountAmount: quoteDiscountAmount,
      taxAmount,
      taxRate,
      taxProfileId: isQuoteUSD ? 'tp_export_zero_rated' : taxProfileId,
      isTaxInclusive: isQuoteTaxInclusive,
      vatAmount,
      ssclAmount,
      totalPrice: grandTotal,
      status: 'Confirmed',
      currency: resolvedOrderCur,
      exchangeRate: resolvedOrderRate,
      notes: `Commercial Sales Order generated from Approved Quotation ${group.quoNo}`
    });

    fetchNextDocumentNumber('sales_order', { reserve: false }).then(res => {
      if (res?.formattedNumber) {
        setFormData(prev => prev.orderNo ? prev : { ...prev, orderNo: res.formattedNumber });
      }
    }).catch(err => {
      console.warn('Failed to fetch next sales order sequence number:', err);
    });

    if (isSubsequentOrder) {
      setPoMode('received');
      setWithoutPoReason('');
    } else {
      const existingPo = quotation.customerPoNo || quoteData.customerPoNo || quoteData.poNo || '';
      const existingStatus = quotation.poStatus || quoteData.poStatus || quotation.status;

      if (existingPo === 'PO PENDING' || existingStatus === 'PO Pending') {
        setPoMode('pending');
      } else if (existingPo === 'WITHOUT PO' || existingStatus === 'Without PO') {
        setPoMode('without_po');
      } else if (existingPo) {
        setPoMode('received');
      } else {
        setPoMode('received');
      }
    }

    // Initialize existing Customer VAT Certificate if available
    const existingCustVatCert = parseVatCertificate((cust as any)?.vatCertificate);
    setVatCertificate(existingCustVatCert);
    setVatScanResult(cust?.vat ? { vatNumber: cust.vat, companyName: cust.company, address: cust.address } : null);
    setVatEditFields({
      vatNumber: String(cust?.vat || (lead as any)?.vat || quoteData.vatNo || '').trim(),
      companyName: String(cust?.company || resolvedCompany || '').trim(),
      address: String(cust?.address || (cust as any)?.deliveryAddress || quoteData.customerAddress || '').trim(),
    });
    setVatMismatch(null);
    setVatExtractFailed(false);
    setShowInlineVatPreview(false);
    setScanningVat(false);
    setScanningVatPreview(null);
    setAdvanceMode('receipt');
    setAdvanceReceiptAttachment('');
    setAdvanceReceiptAttachmentName('');
    setAdvanceReceiptNo('');
    setAdvanceAmount('');
    setAdvanceResponsibilityAccepted(false);
    setAdminOverrideWaiver(false);
    setAdvanceWaiverReason('');
    setProceedWithoutVatCert(false);
    setWithoutVatCertReason('');
  }, [isOpen, quotationData, customers, leads, allOrders]);

  // Check if Quotation uses separate VAT (not absorbed/hidden/export)
  const isVatSeparateQuotation = useMemo(() => {
    if (!quotationData) return false;
    let qd: any = {};
    try {
      qd = quotationData.quotation?.parsed || (typeof quotationData.quotation?.data === 'string' ? JSON.parse(quotationData.quotation.data || '{}') : quotationData.quotation?.data) || {};
    } catch {}
    const hideVat = Boolean(qd.hideVatSeparately || quotationData.quotation?.hideVatSeparately);
    if (hideVat) return false;
    const tp = String(formData.taxProfileId || qd.selectedProfileId || qd.taxProfileId || '').toLowerCase();
    if (tp.includes('absorbed') || tp === 'tp_export_zero_rated' || tp === 'tp_none') return false;
    return Boolean(
      Number(formData.vatAmount || 0) > 0 ||
      Number(formData.taxAmount || 0) > 0 ||
      tp.includes('vat') ||
      tp === 'tp_opt2_sscl_absorbed_vat_sep' ||
      tp === 'tp_opt3_both_separate' ||
      tp === 'tp_opt4_sscl_included_vat_sep'
    );
  }, [quotationData, formData.taxProfileId, formData.vatAmount, formData.taxAmount]);

  // Existing customer check: if this customer already has at least one prior non-cancelled Sales Order, skip requesting VAT Certificate
  const hasExistingCustomerSalesOrder = useMemo(() => {
    if (!allOrders || allOrders.length === 0) return false;
    const { group, quotation } = quotationData || {};
    const qLeadId = group?.leadId || quotation?.leadId;
    const lead = leads.find((l: any) => l.id === qLeadId);

    const idCandidates = new Set(
      [
        matchedCustomer?.id,
        formData.customerId,
        qLeadId,
        (lead as any)?.customerId,
      ]
        .map((v: any) => String(v || '').trim())
        .filter(Boolean)
    );

    const normName = (v: any) => String(v || '').trim().replace(/\s+/g, ' ').toLowerCase();
    const nameCandidates = new Set(
      [
        matchedCustomer?.company,
        matchedCustomer?.name,
        formData.customerCompany,
        formData.customerName,
        group?.clientCompany,
        group?.clientName,
        group?.leadCompany,
        group?.leadName,
      ]
        .map(normName)
        .filter(Boolean)
    );

    return allOrders.some((ord: any) => {
      const st = String(ord.status || '').trim().toLowerCase();
      if (st === 'cancelled') return false;
      const ordCustId = String(ord.customerId || '').trim();
      const ordLeadId = String(ord.leadId || '').trim();
      if ((ordCustId && idCandidates.has(ordCustId)) || (ordLeadId && idCandidates.has(ordLeadId))) {
        return true;
      }
      const ordComp = normName(ord.customerCompany);
      const ordName = normName(ord.customerName);
      return Boolean((ordComp && nameCandidates.has(ordComp)) || (ordName && nameCandidates.has(ordName)));
    });
  }, [allOrders, quotationData, leads, matchedCustomer, formData.customerId, formData.customerCompany, formData.customerName]);

  const requiresVatCertificate = Boolean(isVatSeparateQuotation && !hasExistingCustomerSalesOrder);
  const isMissingVatCert = Boolean(requiresVatCertificate && !vatCertificate);
  const requiresFinanceApproval = Boolean(
    (isAdvanceMissing && !(isAdminOnly && adminOverrideWaiver && advanceMode === 'responsibility')) ||
    isMissingVatCert
  );

  const handleVatCertUpload = async (file: File | null) => {
    if (!file) return;
    setScanningVat(true);
    setVatMismatch(null);
    setVatExtractFailed(false);
    setVatScanResult(null);

    // Quick local preview URL for the scanner animation
    let previewUrl: string | undefined;
    if (file.type.startsWith('image/')) {
      previewUrl = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => resolve('');
        reader.readAsDataURL(file);
      });
    }
    setScanningVatPreview({ name: file.name, previewUrl });

    try {
      const { attachment, extracted: res } = await scanVatCertificateFile(file);
      const cleanField = (val: any, upper = false) => {
        const s = String(val || '')
          .replace(/[|¦│┃║┆┇┌┐└┘├┤┬┴┼■□●•~`\u2018\u2019\u201C\u201D\u201A\u201E\u2032\u2033´^°¬§¨¸¯·]+/g, ' ')
          .replace(/\s+/g, ' ')
          .replace(/^[\s\-:;.,/\\*'"[\]{}()<>]+|[\s\-:;,/\\*'"[\]{}<>]+$/g, '')
          .trim();
        return upper ? s.toUpperCase() : s;
      };
      const certCompany = cleanField(res?.companyName, true);
      const certVat = String(res?.vatNumber || '').replace(/[|¦│┃\s]+/g, '').trim();
      const certSvat = cleanField(res?.svatNumber);
      const certAddress = cleanField(res?.address);

      setVatCertificate(attachment);
      setProceedWithoutVatCert(false);
      setWithoutVatCertReason('');
      setVatScanResult({
        companyName: certCompany,
        vatNumber: certVat,
        svatNumber: certSvat,
        address: certAddress,
      });

      const normCmp = (v: any) => String(v || '').trim().replace(/\s+/g, ' ').toLowerCase();
      const savedCompany = String(matchedCustomer?.company || formData.customerCompany || '').trim();
      const savedAddress = String(matchedCustomer?.address || formData.deliveryAddress || '').trim();
      const savedVat = String(matchedCustomer?.vat || '').trim();

      setVatEditFields({
        vatNumber: certVat || savedVat,
        companyName: certCompany || savedCompany,
        address: certAddress || savedAddress,
      });

      const companyChanged = Boolean(certCompany && (!savedCompany || normCmp(certCompany) !== normCmp(savedCompany)));
      const addressChanged = Boolean(certAddress && (!savedAddress || normCmp(certAddress) !== normCmp(savedAddress)));
      const vatChanged = Boolean(certVat && (!savedVat || normCmp(certVat) !== normCmp(savedVat)));

      if (companyChanged || addressChanged || vatChanged) {
        setVatExtractFailed(false);
        setVatMismatch({
          companyChanged,
          addressChanged,
          vatChanged,
          savedCompany,
          savedAddress,
          savedVat,
          certCompany,
          certAddress,
          certVat,
          resolved: false,
        });
        toast('VAT Certificate scanned! Review & confirm Company Name, Address & VAT Number.', 'warning');
      } else if ((res as any)?.extractFailed || (!certVat && !certCompany && !certAddress)) {
        setVatExtractFailed(true);
        setVatEditFields({
          vatNumber: savedVat,
          companyName: savedCompany,
          address: savedAddress,
        });
        toast("Can't retrieve details from VAT Certificate. Existing details loaded below.", 'warning');
      } else {
        setVatExtractFailed(false);
        toast(
          certVat
            ? `VAT Certificate scanned! VAT No: ${certVat}`
            : 'VAT Certificate uploaded and attached!',
          'success'
        );
      }
    } catch (err: any) {
      toast(err?.message || 'Failed to scan VAT certificate', 'error');
    } finally {
      setScanningVat(false);
      setScanningVatPreview(null);
    }
  };

  const handleApplyVatMismatchToCustomer = async () => {
    setUpdatingCustomerFromVat(true);
    try {
      const nextCompany = (vatEditFields.companyName || vatMismatch?.certCompany || formData.customerCompany || '').trim().toUpperCase();
      const nextAddress = (vatEditFields.address || vatMismatch?.certAddress || formData.deliveryAddress || '').trim();
      const nextVat = (vatEditFields.vatNumber || vatMismatch?.certVat || matchedCustomer?.vat || '').trim();

      const targetCustomerId = matchedCustomer?.id || formData.customerId;
      if (targetCustomerId) {
        await syncCustomerVatDetails(targetCustomerId, {
          company: nextCompany,
          address: nextAddress,
          vat: nextVat,
          svat: vatScanResult?.svatNumber || matchedCustomer?.svat || '',
          vatCertificate: vatCertificate || matchedCustomer?.vatCertificate,
          quotationId: quotationData?.quotation?.id,
        });
        invalidateDataCache('customers');
        invalidateDataCache('leads');
        invalidateDataCache('quotations');
        invalidateDataCache('fgo');
        invalidateDataCache('invoices');
      }

      setVatScanResult(prev => ({
        ...(prev || {}),
        companyName: nextCompany,
        address: nextAddress,
        vatNumber: nextVat,
      }));
      setFormData(prev => ({
        ...prev,
        customerCompany: nextCompany,
        deliveryAddress: nextAddress,
      }));
      setVatExtractFailed(false);
      setVatMismatch(prev => (prev ? { ...prev, resolved: true } : {
        companyChanged: false,
        addressChanged: false,
        vatChanged: false,
        savedCompany: nextCompany,
        savedAddress: nextAddress,
        savedVat: nextVat,
        certCompany: nextCompany,
        certAddress: nextAddress,
        certVat: nextVat,
        resolved: true,
      }));
      toast('Saved! Customer, Quotation, Sales Order & Invoices updated.', 'success');
    } catch (err: any) {
      toast(err?.message || 'Failed to update customer details', 'error');
    } finally {
      setUpdatingCustomerFromVat(false);
    }
  };

  const handleAdvanceReceiptUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) {
      toast('File size exceeds 25MB limit', 'error');
      return;
    }
    setIsUploadingAdvanceReceipt(true);
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const rawDataUri = String(reader.result || '');
        const uploaded = await uploadFileToStorage(rawDataUri, file.name, 'advance_receipts');
        setAdvanceReceiptAttachment(uploaded?.url || rawDataUri);
        setAdvanceReceiptAttachmentName(file.name);
        toast('Advance payment receipt attached! Finance confirmation will be required after saving.', 'success');
      } catch (err: any) {
        toast(err?.message || 'Failed to upload advance payment receipt', 'error');
      } finally {
        setIsUploadingAdvanceReceipt(false);
      }
    };
    reader.onerror = () => {
      setIsUploadingAdvanceReceipt(false);
      toast('Failed to read receipt file', 'error');
    };
    reader.readAsDataURL(file);
  };

  // All existing sales orders linked to this quotation
  const existingQuoteOrders = useMemo(() => {
    if (!quotationData) return [];
    const qId = String(quotationData.quotation?.id || '');
    const qNo = String(quotationData.group?.quoNo || quotationData.quotation?.quotationNo || quotationData.quotation?.docNo || '').trim().toLowerCase();
    return (allOrders || []).filter((o: any) => {
      const matchId = qId && String(o.quoteId) === qId;
      const oQNo = String(o.quotationNo || '').trim().toLowerCase();
      const matchNo = qNo && oQNo && oQNo === qNo;
      return matchId || matchNo;
    });
  }, [quotationData, allOrders]);

  const hasMultipleOrdersForQuote = existingQuoteOrders.length >= 1;

  // Duplicate PO verification: Check if entered PO is already assigned to any other Sales Order
  const duplicatePoOrder = useMemo(() => {
    if (poMode !== 'received') return null;
    const po = formData.customerPoNo.trim();
    if (!po) return null;
    const poUpper = po.toUpperCase();
    if (poUpper === 'PO PENDING' || poUpper === 'WITHOUT PO' || poUpper === 'N/A' || poUpper === '-') return null;

    return (allOrders || []).find((ord: any) => {
      if (!ord.customerPoNo) return false;
      const ordPo = String(ord.customerPoNo).trim();
      const ordPoUpper = ordPo.toUpperCase();
      if (ordPoUpper === 'PO PENDING' || ordPoUpper === 'WITHOUT PO' || ordPoUpper === 'N/A' || ordPoUpper === '-') return false;
      return ordPo.toLowerCase() === po.toLowerCase();
    });
  }, [formData.customerPoNo, poMode, allOrders]);

  if (!isOpen || !quotationData) return null;

  const isImageFile = (nameOrUrl: string) => {
    return /\.(jpe?g|png|webp|bmp|gif)($|\?)/i.test(nameOrUrl) || nameOrUrl.startsWith('data:image/');
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 25 * 1024 * 1024) {
      toast('File size exceeds 25MB limit', 'error');
      return;
    }

    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const rawDataUri = reader.result as string;

        // If it's an image, launch the interactive crop studio
        if (file.type.startsWith('image/')) {
          setCropEditorImage({
            src: rawDataUri,
            name: file.name
          });
          return;
        }

        setIsUploading(true);
        setFormData(prev => ({
          ...prev,
          customerPoAttachment: rawDataUri,
          customerPoAttachmentName: file.name
        }));

        const uploaded = await uploadFileToStorage(rawDataUri, file.name, 'customer_po');
        if (uploaded && uploaded.url) {
          setFormData(prev => ({
            ...prev,
            customerPoAttachment: uploaded.url
          }));
          toast('Customer PO attached successfully', 'success');
        } else {
          setFormData(prev => ({
            ...prev,
            customerPoAttachment: '',
            customerPoAttachmentName: ''
          }));
          toast('Failed to upload Customer PO to server. Please try again.', 'error');
        }
      } catch (err) {
        console.warn('PO file upload error:', err);
        setFormData(prev => ({
          ...prev,
          customerPoAttachment: '',
          customerPoAttachmentName: ''
        }));
        toast('Failed to upload Customer PO to server. Please try again.', 'error');
      } finally {
        setIsUploading(false);
      }
    };
    reader.onerror = () => {
      setIsUploading(false);
      toast('Failed to read file from disk', 'error');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSaveCroppedImage = async (croppedDataUrl: string, newFileName: string) => {
    setIsUploading(true);
    setFormData(prev => ({
      ...prev,
      customerPoAttachment: croppedDataUrl,
      customerPoAttachmentName: newFileName
    }));

    try {
      const uploaded = await uploadFileToStorage(croppedDataUrl, newFileName, 'customer_po');
      if (uploaded && uploaded.url) {
        setFormData(prev => ({
          ...prev,
          customerPoAttachment: uploaded.url
        }));
        toast('Optimized Customer PO image uploaded & attached!', 'success');
      } else {
        toast('Customer PO image cropped and attached', 'info');
      }
    } catch (err) {
      console.warn('Cropped PO upload warning:', err);
    } finally {
      setIsUploading(false);
    }
  };

  const recalculateFinancials = (
    currentItems: any[],
    discountVal: number,
    discountType: 'percent' | 'amount',
    taxRate: number,
    isTaxInclusive: boolean,
    prevVat: number,
    prevSscl: number
  ) => {
    const newSubtotal = currentItems.reduce((acc, it) => acc + (Number(it.amount) || ((Number(it.qty) || 0) * (Number(it.unitPrice) || 0))), 0);
    const discNum = Math.max(0, Number(discountVal) || 0);
    const discountAmt = discountType === 'percent'
      ? Number(((newSubtotal * discNum) / 100).toFixed(2))
      : Math.min(newSubtotal, discNum);
    const netBase = Math.max(0, newSubtotal - discountAmt);

    let taxAmount = 0;
    if (taxRate > 0) {
      if (isTaxInclusive) {
        const base = netBase / (1 + (taxRate / 100));
        taxAmount = Number((netBase - base).toFixed(2));
      } else {
        taxAmount = Number(((netBase * taxRate) / 100).toFixed(2));
      }
    } else if (newSubtotal > 0 && (prevVat > 0 || prevSscl > 0)) {
      const oldTax = prevVat + prevSscl;
      taxAmount = oldTax;
    }

    let vatAmount = prevVat;
    let ssclAmount = prevSscl;
    if (prevVat > 0 || prevSscl > 0) {
      const oldTotal = prevVat + prevSscl;
      if (oldTotal > 0 && taxAmount > 0) {
        const vatRatio = prevVat / oldTotal;
        vatAmount = Number((taxAmount * vatRatio).toFixed(2));
        ssclAmount = Number((taxAmount - vatAmount).toFixed(2));
      }
    }

    const totalPrice = isTaxInclusive ? netBase : Number((netBase + taxAmount).toFixed(2));

    return {
      subtotal: newSubtotal,
      discount: discNum,
      discountType,
      discountAmount: discountAmt,
      taxAmount,
      vatAmount,
      ssclAmount,
      totalPrice
    };
  };

  const handleItemChange = (index: number, field: string, value: any) => {
    setFormData(prev => {
      const newItems = [...prev.items];
      const item = { ...newItems[index], [field]: value };
      
      const q = Math.max(0, Number(field === 'qty' ? value : item.qty) || 0);
      const up = Math.max(0, Number(field === 'unitPrice' ? value : item.unitPrice) || 0);
      item.amount = q * up;
      newItems[index] = item;

      const fin = recalculateFinancials(
        newItems,
        prev.discount,
        prev.discountType,
        prev.taxRate,
        prev.isTaxInclusive,
        prev.vatAmount,
        prev.ssclAmount
      );

      return {
        ...prev,
        items: newItems,
        ...fin
      };
    });
  };

  const handleBulletKeyDown = (
    e: React.KeyboardEvent<HTMLTextAreaElement>,
    currentValue: string,
    setValue: (val: string) => void
  ) => {
    if (e.key === 'Enter') {
      const textarea = e.currentTarget;
      const cursor = textarea.selectionStart;
      const textBeforeCursor = currentValue.substring(0, cursor);
      const currentLine = textBeforeCursor.split('\n').pop() || '';
      if (currentLine.trim() === '•' || currentLine.trim() === '-') {
        e.preventDefault();
        const lineStart = cursor - currentLine.length;
        const textAfterCursor = currentValue.substring(cursor);
        const nextVal = currentValue.substring(0, lineStart) + textAfterCursor;
        setValue(nextVal);
        setTimeout(() => {
          textarea.selectionStart = textarea.selectionEnd = lineStart;
        }, 0);
        return;
      }
      if (currentLine.trim().startsWith('•') || currentLine.trim().startsWith('-')) {
        e.preventDefault();
        const prefix = currentLine.trim().startsWith('•') ? '\n• ' : '\n- ';
        const textAfterCursor = currentValue.substring(cursor);
        const nextVal = textBeforeCursor + prefix + textAfterCursor;
        setValue(nextVal);
        setTimeout(() => {
          textarea.selectionStart = textarea.selectionEnd = cursor + prefix.length;
        }, 0);
      }
    }
  };

  const addBulletToText = (currentValue: string): string => {
    if (!currentValue || currentValue.trim() === '') return '• ';
    return currentValue.endsWith('\n') ? `${currentValue}• ` : `${currentValue}\n• `;
  };

  const handleAddItem = () => {
    setFormData(prev => {
      const newItem = {
        productId: 'CUSTOM-ITEM',
        productName: 'Additional Order Item',
        description: '',
        qty: 1,
        unitPrice: 0,
        amount: 0,
        uom: 'Nos'
      };
      const newItems = [...prev.items, newItem];
      return { ...prev, items: newItems };
    });
  };

  const handleRemoveItem = (index: number) => {
    setFormData(prev => {
      if (prev.items.length <= 1) return prev;
      const newItems = prev.items.filter((_, idx) => idx !== index);
      const fin = recalculateFinancials(
        newItems,
        prev.discount,
        prev.discountType,
        prev.taxRate,
        prev.isTaxInclusive,
        prev.vatAmount,
        prev.ssclAmount
      );

      return {
        ...prev,
        items: newItems,
        ...fin
      };
    });
  };

  const handleDiscountValueChange = (val: number) => {
    setFormData(prev => {
      const fin = recalculateFinancials(
        prev.items,
        val,
        prev.discountType,
        prev.taxRate,
        prev.isTaxInclusive,
        prev.vatAmount,
        prev.ssclAmount
      );
      return {
        ...prev,
        ...fin
      };
    });
  };

  const handleDiscountTypeChange = (type: 'percent' | 'amount') => {
    setFormData(prev => {
      let newDiscVal = prev.discount;
      if (type === 'percent' && prev.discountType === 'amount' && prev.subtotal > 0) {
        newDiscVal = Number(((prev.discountAmount / prev.subtotal) * 100).toFixed(2));
      } else if (type === 'amount' && prev.discountType === 'percent') {
        newDiscVal = prev.discountAmount;
      }
      const fin = recalculateFinancials(
        prev.items,
        newDiscVal,
        type,
        prev.taxRate,
        prev.isTaxInclusive,
        prev.vatAmount,
        prev.ssclAmount
      );
      return {
        ...prev,
        ...fin
      };
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isUploading) {
      toast('Please wait for PO document attachment to finish uploading...', 'warning');
      return;
    }
    if (scanningVat) {
      toast('Please wait for VAT Certificate scan to finish...', 'warning');
      return;
    }
    let resolvedOrderNo = formData.orderNo.trim();
    if (!resolvedOrderNo) {
      try {
        const seqRes = await fetchNextDocumentNumber('sales_order', { reserve: false });
        if (seqRes?.formattedNumber) {
          resolvedOrderNo = seqRes.formattedNumber;
          setFormData(prev => ({ ...prev, orderNo: resolvedOrderNo }));
        }
      } catch (e) {
        // Backend will generate from document_sequences if still empty
      }
    }

    // PO Validation Check: Customer PO or explicit PO Pending / Without PO status is required
    const hasPoAttachment = Boolean(formData.customerPoAttachment);
    const isPoSatisfied = Boolean(
      (poMode === 'received' && (formData.customerPoNo.trim() || hasPoAttachment)) ||
      poMode === 'pending' ||
      poMode === 'without_po' ||
      formData.customerPoNo.trim() ||
      hasPoAttachment
    );

    if (!isPoSatisfied) {
      toast('Please enter a Customer PO Number or attach PO document, or choose "PO Pending" / "Without PO".', 'error');
      return;
    }

    if (requiresVatCertificate && !vatCertificate && !proceedWithoutVatCert) {
      toast('This quotation has separate VAT. Please upload the Customer VAT Certificate OR select "Proceed Without VAT Certificate" (requires Finance Approval).', 'error');
      return;
    }

    if (isUploadingAdvanceReceipt) {
      toast('Please wait for Advance Payment Receipt upload to finish...', 'warning');
      return;
    }

    if (isAdvanceMissing) {
      if (advanceMode === 'receipt' && !advanceReceiptAttachment) {
        toast('Advance Required Customer: Please upload the Advance Payment Receipt or choose "Proceed Without Advance Receipt".', 'error');
        return;
      }
      if (advanceMode === 'responsibility' && !advanceResponsibilityAccepted) {
        toast('Please tick the payment responsibility checkbox ("I take full responsibility for this customer\'s payments") to proceed without an advance receipt.', 'error');
        return;
      }
    }

    setSubmitting(true);
    try {
      const orderStatus = requiresFinanceApproval
        ? 'Pending Approval'
        : 'Confirmed';

      let finalCustomerPoNo = formData.customerPoNo.trim();
      if (!finalCustomerPoNo && hasPoAttachment) {
        finalCustomerPoNo = formData.customerPoAttachmentName ? formData.customerPoAttachmentName.replace(/\.[^/.]+$/, "") : 'PO-ATTACHED';
      }
      if (poMode === 'pending' && (!finalCustomerPoNo || finalCustomerPoNo === 'PO PENDING')) {
        finalCustomerPoNo = 'PO PENDING';
      } else if (poMode === 'without_po' && (!finalCustomerPoNo || finalCustomerPoNo === 'WITHOUT PO')) {
        finalCustomerPoNo = 'WITHOUT PO';
      }

      const effectiveWaiverReason = advanceWaiverReason.trim() || 'Payment responsibility confirmed by Sales Order creator';
      const creatorDisplay = user?.name || user?.username || 'Sales Executive';

      let waiverNote = '';
      if (isAdvanceMissing) {
        if (advanceMode === 'receipt') {
          waiverNote = `\n[Advance Receipt Uploaded by ${creatorDisplay}${advanceReceiptNo ? ` (Ref: ${advanceReceiptNo})` : ''}${advanceAmount ? ` | Amt: ${advanceAmount}` : ''} — Awaiting Finance Confirmation]`;
        } else if (isAdminOnly && adminOverrideWaiver) {
          waiverNote = `\n[Direct Admin Override by ${creatorDisplay}: ${effectiveWaiverReason}]`;
        } else {
          waiverNote = `\n[Payment Responsibility Accepted by ${creatorDisplay}: I take full responsibility for this customer's payments | Reason: ${effectiveWaiverReason} — Awaiting Finance Approval]`;
        }
      } else if (!isAdvanceRequiredByCustomer) {
        waiverNote = `\n[Terms: Direct Order - No Advance Required as per Customer Registration Conditions]`;
      } else if (linkedProforma) {
        waiverNote = `\n[Advance Proforma: ${linkedProforma.invoiceNo || linkedProforma.id}]`;
      }

      const vatCertNote = isMissingVatCert
        ? `\n[VAT Certificate Missing (${creatorDisplay}): Proceeded without VAT Certificate${withoutVatCertReason.trim() ? ` | Note: ${withoutVatCertReason.trim()}` : ''} — Awaiting Finance Approval]`
        : '';

      const cleanOrderNo = (resolvedOrderNo || formData.orderNo || '')
        .trim()
        .replace(/([-_\/])20(\d{2})([-_\/])/g, '$1$2$3')
        .replace(/^SO-20(\d{2})-/i, 'SO-$1-');

      const totalItemsQty = formData.items.reduce((acc, it) => acc + (Number(it.qty) || 1), 0);
      const itemsSummaryTitle = formData.items.map(it => it.description || it.productName).filter(Boolean).join(', ') || 'Custom Machining / Quoted Job';

      const matchedCust = customers.find((c: any) => c.id === formData.customerId) ||
                          customers.find((c: any) => leads.some((l: any) => l.id === formData.customerId && l.customerId === c.id));
      const matchedLead = leads.find((l: any) => l.id === formData.customerId || l.customerId === formData.customerId);
      const resolvedCustVat = vatEditFields.vatNumber || vatScanResult?.vatNumber || matchedCust?.vat || matchedLead?.vat || '';

      // Save newly uploaded VAT certificate / VAT number onto Customer profile automatically
      if (vatCertificate && matchedCust?.id) {
        try {
          await updateCustomer(matchedCust.id, {
            vatCertificate,
            vat: resolvedCustVat || matchedCust.vat || '',
            svat: vatScanResult?.svatNumber || matchedCust.svat || '',
          });
          invalidateDataCache('customers');
        } catch (e) {
          console.warn('Could not sync VAT certificate to customer:', e);
        }
      }

      const payload = {
        ...formData,
        customerVat: resolvedCustVat || undefined,
        orderNo: cleanOrderNo,
        currency: formData.currency || 'LKR',
        exchangeRate: Number(formData.exchangeRate) || (formData.currency === 'USD' ? 310 : 1),
        productName: itemsSummaryTitle,
        qty: totalItemsQty,
        unitPrice: formData.items.length === 1 ? Number(formData.items[0].unitPrice || 0) : (totalItemsQty > 0 ? (formData.subtotal / totalItemsQty) : formData.subtotal),
        status: orderStatus,
        subtotal: Number(formData.subtotal) || 0,
        discount: Number(formData.discount) || 0,
        discountType: formData.discountType || 'percent',
        discountAmount: Number(formData.discountAmount) || 0,
        taxAmount: Number(formData.taxAmount) || 0,
        vatAmount: Number(formData.vatAmount) || 0,
        ssclAmount: Number(formData.ssclAmount) || 0,
        taxRate: Number(formData.taxRate) || 0,
        taxProfileId: formData.taxProfileId || null,
        isTaxInclusive: formData.isTaxInclusive ? 1 : 0,
        totalPrice: Number(formData.totalPrice) || 0,
        customerPoNo: finalCustomerPoNo || null,
        customerPoDate: formData.customerPoDate || null,
        customerPoAttachment: formData.customerPoAttachment || null,
        advanceReceiptAttachment: (isAdvanceMissing && advanceMode === 'receipt' && advanceReceiptAttachment) ? advanceReceiptAttachment : null,
        advanceReceiptAttachmentName: (isAdvanceMissing && advanceMode === 'receipt' && advanceReceiptAttachmentName) ? advanceReceiptAttachmentName : null,
        advanceReceiptNo: (isAdvanceMissing && advanceMode === 'receipt' && advanceReceiptNo.trim()) ? advanceReceiptNo.trim() : null,
        advanceAmount: (isAdvanceMissing && advanceMode === 'receipt' && advanceAmount) ? Number(advanceAmount) : 0,
        advanceResponsibilityAccepted: (isAdvanceMissing && advanceMode === 'responsibility' && advanceResponsibilityAccepted) ? 1 : 0,
        advanceResponsibilityBy: (isAdvanceMissing && advanceMode === 'responsibility' && advanceResponsibilityAccepted) ? creatorDisplay : null,
        vatCertMissing: isMissingVatCert ? 1 : 0,
        withoutVatCertReason: isMissingVatCert ? (withoutVatCertReason.trim() || 'Proceeded without VAT Certificate') : null,
        items: formData.items,
        notes: `${formData.notes || ''}${waiverNote}${vatCertNote}${poMode === 'pending' ? ' [PO Pending]' : poMode === 'without_po' ? ` [Without PO: ${withoutPoReason}]` : ''}`.trim()
      };

      const res = await createFinishedGoodsOrder(payload);
      if (res && res.error) throw new Error(res.error);

      // Assign PO from Pool if picked
      if (pickedPoolId) {
        assignCustomerPoFromPool(pickedPoolId, {
          orderId: res.id,
          orderNo: res.orderNo || formData.orderNo,
          quoteId: quotationData?.quotation?.id,
          quoteNo: quotationData?.group?.quoNo,
          assignedBy: user?.name || user?.username || 'Sales Team'
        }).catch(console.warn);
      }

      // Invalidate frontend cache so sales order and quotations lists refresh instantly
      invalidateDataCache('fgo');
      invalidateDataCache('quotations');

      // Sync PO status back to quotation with exact order context so other sales orders under this quote are not overwritten
      if (quotationData?.quotation?.id) {
        try {
          await fetch(`${import.meta.env.VITE_API_URL || '/api'}/quotations/${quotationData.quotation.id}/po-received`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              orderId: res.id,
              orderNo: res.orderNo || cleanOrderNo,
              customerPoNo: finalCustomerPoNo,
              poStatus: poMode === 'pending' ? 'PO Pending' : poMode === 'without_po' ? 'Without PO' : 'PO Received',
              customerPoDate: formData.customerPoDate || null,
              customerPoAttachment: formData.customerPoAttachment || null,
              notes: poMode === 'without_po' ? `Without PO: ${withoutPoReason}` : (poMode === 'pending' ? 'PO Pending' : null),
              receivedBy: user?.name || (user as any)?.email || 'Sales Team'
            })
          });
        } catch (e) {}
      }

      if (orderStatus === 'Pending Approval') {
        toast(`Sales Order ${formData.orderNo} saved as Pending Approval! Finance Department confirmation is required before production.`, 'info');
      } else {
        toast(`Sales Order ${formData.orderNo} created successfully!`, 'success');
      }

      onSuccess?.(res);
      onClose();
      navigate('/crm/sales-orders');
    } catch (err: any) {
      console.error(err);
      toast(err?.message || 'Failed to create sales order', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-3 sm:p-4 bg-ice-blur bg-white/50 dark:bg-white/12 backdrop-blur-md animate-fade-in">
      <div className="relative w-full max-w-6xl xl:max-w-7xl bg-surface border border-theme shadow-2xl rounded-none flex flex-col max-h-[94vh] overflow-hidden">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-theme-subtle bg-surface2">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">
              <ShoppingBag size={18} />
            </div>
            <div>
              <h2 className="text-sm font-bold text-primary flex items-center gap-2">
                Convert Quotation to Sales Order
                <span className="font-mono text-xs px-2 py-0.5 bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-500/30">
                  {formData.quotationNo}
                </span>
              </h2>
              <p className="text-[11px] text-muted">
                Edit order line items, input Customer Purchase Order (PO) details, and confirm commercial schedule
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-muted hover:text-primary hover:bg-surface3 transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        {/* Modal Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4 custom-scrollbar">
          {/* Top Summary Card with Editable Line Items */}
          <div className="p-4 bg-surface2/60 border border-theme-subtle text-xs space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-theme-subtle/60 pb-2.5">
              <div>
                <span className="text-[10px] text-muted uppercase font-bold tracking-wider block">Customer & Company</span>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-sm font-bold text-primary">{formData.customerCompany || formData.customerName}</span>
                  {formData.customerCompany && formData.customerName && formData.customerCompany !== formData.customerName && (
                    <span className="text-xs text-secondary font-medium">({formData.customerName})</span>
                  )}
                </div>
                {formData.attention && (
                  <span className="text-[11px] text-muted block">Attn: {formData.attention}</span>
                )}
                <div className="flex items-center gap-2 mt-2">
                  <span className="text-[10px] font-bold text-muted uppercase">Currency:</span>
                  <div className="inline-flex rounded-lg border border-theme-subtle p-0.5 bg-surface">
                    <button
                      type="button"
                      onClick={() => setFormData(prev => ({
                        ...prev,
                        currency: 'LKR',
                        exchangeRate: 1,
                        taxProfileId: prev.taxProfileId === 'tp_export_zero_rated' ? 'tp_vat18' : prev.taxProfileId
                      }))}
                      className={`px-2 py-0.5 text-[10px] font-bold rounded ${formData.currency === 'LKR' ? 'bg-primary text-surface' : 'text-muted hover:text-primary'}`}
                    >
                      LKR (Rs.)
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormData(prev => ({
                        ...prev,
                        currency: 'USD',
                        exchangeRate: prev.exchangeRate > 1 ? prev.exchangeRate : 310,
                        taxProfileId: 'tp_export_zero_rated'
                      }))}
                      className={`px-2 py-0.5 text-[10px] font-bold rounded ${formData.currency === 'USD' ? 'bg-emerald-600 text-white' : 'text-muted hover:text-primary'}`}
                    >
                      USD ($)
                    </button>
                  </div>
                </div>
              </div>
              <div className="text-left sm:text-right space-y-0.5">
                <span className="text-[10px] text-muted uppercase font-bold tracking-wider block">Commercial Value Summary ({formData.currency || 'LKR'})</span>
                <div className="flex flex-col items-start sm:items-end font-mono text-xs">
                  <div className="text-secondary text-[11px]">
                    Subtotal: <span className="font-semibold text-primary">{formatCurrency(formData.subtotal, false, formData.currency || 'LKR')}</span>
                  </div>
                  {Number(formData.discountAmount || 0) > 0 && (
                    <div className="text-rose-500 text-[11px]">
                      Discount ({formData.discountType === 'percent' ? `${formData.discount}%` : 'Fixed'}): -{formatCurrency(formData.discountAmount, false, formData.currency || 'LKR')}
                    </div>
                  )}
                  {Number(formData.ssclAmount || 0) > 0 && (
                    <div className="text-amber-600 dark:text-amber-400 font-semibold text-[11px]">
                      SSCL (2.5%): +{formatCurrency(formData.ssclAmount, false, formData.currency || 'LKR')}
                    </div>
                  )}
                  {Number(formData.vatAmount || 0) > 0 && (
                    <div className="text-indigo-600 dark:text-indigo-400 font-semibold text-[11px]">
                      VAT (18%): +{formatCurrency(formData.vatAmount, false, formData.currency || 'LKR')}
                    </div>
                  )}
                  {Number(formData.taxAmount || 0) > 0 && !(Number(formData.ssclAmount || 0) > 0) && !(Number(formData.vatAmount || 0) > 0) && (
                    <div className="text-indigo-600 dark:text-indigo-400 font-semibold text-[11px]">
                      Taxes ({formData.taxRate > 0 ? `${formData.taxRate}%` : 'VAT/SSCL'}): +{formatCurrency(formData.taxAmount, false, formData.currency || 'LKR')}
                    </div>
                  )}
                  <div className="text-sm sm:text-base font-black text-emerald-600 dark:text-emerald-400 mt-0.5">
                    Total Order Value: {formatCurrency(formData.totalPrice, false, formData.currency || 'LKR')}
                  </div>
                </div>
              </div>
            </div>

            {/* Editable Line Items Section */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-bold text-primary uppercase tracking-wider flex items-center gap-1.5">
                  <Package size={13} className="text-blue-500" />
                  Order Line Items ({formData.items.length})
                </span>
                <button
                  type="button"
                  onClick={handleAddItem}
                  className="px-2.5 py-1 text-[11px] font-bold text-blue-600 dark:text-blue-400 bg-blue-500/10 hover:bg-blue-500/20 border border-blue-500/30 flex items-center gap-1 transition-colors"
                >
                  <Plus size={12} /> Add Item
                </button>
              </div>

              <div className="overflow-x-auto border border-theme-subtle bg-surface">
                <table className="w-full text-left text-xs">
                  <thead className="bg-surface2/60 border-b border-theme-subtle text-[10px] uppercase font-bold text-muted tracking-wider">
                    <tr>
                      <th className="px-3 py-2">Item Description / Scope</th>
                      <th className="px-2 py-2 text-right w-24">Qty</th>
                      <th className="px-2 py-2 w-20">Unit</th>
                      <th className="px-2 py-2 text-right w-32">Unit Price (Rs)</th>
                      <th className="px-3 py-2 text-right w-32">Total</th>
                      <th className="px-2 py-2 text-center w-10"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-theme-subtle/40">
                    {formData.items.map((it, idx) => {
                      const lineTotal = (Number(it.qty) || 0) * (Number(it.unitPrice) || 0);
                      return (
                        <tr key={idx} className="hover:bg-surface2/20">
                          <td className="p-2">
                            <div className="relative">
                              <textarea
                                rows={2}
                                value={it.description || it.productName || ''}
                                onChange={e => handleItemChange(idx, 'description', e.target.value)}
                                onKeyDown={e => handleBulletKeyDown(e, it.description || it.productName || '', val => handleItemChange(idx, 'description', val))}
                                placeholder="Item description / manufacturing scope (Press Enter for • bullet)..."
                                className="w-full p-1.5 text-xs font-mono bg-surface border border-theme-subtle focus:border-blue-500 focus:outline-none leading-relaxed resize-y"
                              />
                              <button
                                type="button"
                                onClick={() => handleItemChange(idx, 'description', addBulletToText(it.description || it.productName || ''))}
                                className="text-[10px] text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-0.5 mt-0.5 cursor-pointer font-medium"
                                title="Add bullet point"
                              >
                                <Plus size={10} /> Add Bullet (•)
                              </button>
                            </div>
                          </td>
                          <td className="p-2 text-right">
                            <input
                              type="number"
                              min="1"
                              step="any"
                              value={it.qty}
                              onChange={e => handleItemChange(idx, 'qty', e.target.value)}
                              className="w-full h-8 px-2 text-right font-mono text-xs font-bold bg-surface border border-theme-subtle focus:border-blue-500 focus:outline-none"
                            />
                          </td>
                          <td className="p-2">
                            <input
                              type="text"
                              value={it.uom || 'Nos'}
                              onChange={e => handleItemChange(idx, 'uom', e.target.value)}
                              className="w-full h-8 px-1.5 text-center font-mono text-xs bg-surface border border-theme-subtle focus:border-blue-500 focus:outline-none"
                            />
                          </td>
                          <td className="p-2 text-right">
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={it.unitPrice}
                              onChange={e => handleItemChange(idx, 'unitPrice', e.target.value)}
                              className="w-full h-8 px-2 text-right font-mono text-xs font-bold bg-surface border border-theme-subtle focus:border-blue-500 focus:outline-none"
                            />
                          </td>
                          <td className="p-2 text-right font-mono font-bold text-primary">
                            {formatCurrency(lineTotal, false, formData.currency || 'LKR')}
                          </td>
                          <td className="p-2 text-center">
                            {formData.items.length > 1 && (
                              <button
                                type="button"
                                onClick={() => handleRemoveItem(idx)}
                                className="p-1.5 text-muted hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
                                title="Remove line item"
                              >
                                <Trash2 size={13} />
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Financial Adjustments Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-semibold text-muted uppercase">Commercial Discount:</span>
                  <div className="flex border border-theme-subtle rounded-none overflow-hidden h-7">
                    <button
                      type="button"
                      onClick={() => handleDiscountTypeChange('percent')}
                      className={`px-2 py-0.5 text-[10px] font-bold transition-all ${
                        formData.discountType === 'percent'
                          ? 'bg-rose-500 text-white'
                          : 'bg-surface text-secondary hover:text-primary'
                      }`}
                    >
                      %
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDiscountTypeChange('amount')}
                      className={`px-2 py-0.5 text-[10px] font-bold transition-all ${
                        formData.discountType === 'amount'
                          ? 'bg-rose-500 text-white'
                          : 'bg-surface text-secondary hover:text-primary'
                      }`}
                    >
                      {formData.currency === 'USD' ? '$' : 'Rs'}
                    </button>
                  </div>
                  <input
                    type="number"
                    min="0"
                    step={formData.discountType === 'percent' ? '0.1' : '0.01'}
                    value={formData.discount || ''}
                    onChange={e => handleDiscountValueChange(Number(e.target.value) || 0)}
                    placeholder="0.00"
                    className="w-24 h-7 px-2 font-mono text-xs text-right bg-surface border border-theme-subtle font-bold"
                  />
                  {formData.discountType === 'percent' && Number(formData.discountAmount || 0) > 0 && (
                    <span className="text-[11px] font-mono text-rose-500 font-semibold">
                      (-{formatCurrency(formData.discountAmount, false, formData.currency || 'LKR')})
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-4 text-xs font-mono">
                  <span className="text-secondary">Subtotal: <strong>{formatCurrency(formData.subtotal, false, formData.currency || 'LKR')}</strong></span>
                  {formData.taxAmount > 0 && (
                    <span className="text-indigo-600 dark:text-indigo-400">
                      Tax{formData.isTaxInclusive ? ' (Incl.)' : ''}: <strong>+{formatCurrency(formData.taxAmount, false, formData.currency || 'LKR')}</strong>
                    </span>
                  )}
                  <span className="text-emerald-600 dark:text-emerald-400 font-bold">Total: {formatCurrency(formData.totalPrice, false, formData.currency || 'LKR')}</span>
                </div>
              </div>
            </div>
          </div>

          {/* ── ADVANCE PAYMENT & CUSTOMER REGISTRATION VERIFICATION SECTION ── */}
          {!isAdvanceRequiredByCustomer ? (
            <div className="p-3 bg-blue-500/10 border border-blue-500/30 text-xs flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="p-1.5 bg-blue-500/20 text-blue-600 dark:text-blue-400">
                  <ShieldCheck size={16} />
                </div>
                <div>
                  <span className="font-bold text-primary block">
                    Customer Registration Terms: No Advance Required
                  </span>
                  <span className="text-muted text-[11px]">
                    As per registration conditions for <strong>{matchedCustomer?.company || matchedCustomer?.name || 'this client'}</strong>, advance payment is not mandatory. Sales Order can be confirmed directly without approval.
                  </span>
                </div>
              </div>
              <span className="text-[10px] font-bold px-2 py-0.5 bg-blue-600 text-white uppercase font-mono">
                Direct Order OK
              </span>
            </div>
          ) : hasAdvancePaid ? (
            <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 text-xs flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="p-1.5 bg-emerald-500/20 text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 size={16} />
                </div>
                <div>
                  <span className="font-bold text-emerald-800 dark:text-emerald-300 block">
                    Advance Payment Verified in Finance (Receivables)
                  </span>
                  <span className="text-muted text-[11px]">
                    Linked Proforma: <strong className="font-mono text-primary">{linkedProforma.invoiceNo || linkedProforma.id}</strong> · Recorded Payment: <strong className="font-mono text-emerald-600">{formatCurrency(proformaPaid)}</strong> ({linkedProforma.status === 'paid' ? 'Fully Settled' : 'Advance Paid'})
                  </span>
                </div>
              </div>
              <span className="text-[10px] font-bold px-2 py-0.5 bg-emerald-600 text-white uppercase font-mono">
                Advance Paid OK
              </span>
            </div>
          ) : (
            <div className="p-3.5 bg-amber-500/10 border border-amber-500/35 text-xs space-y-3">
              <div className="flex items-start gap-2.5">
                <div className="p-1.5 bg-amber-500/20 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5">
                  <AlertTriangle size={16} />
                </div>
                <div className="flex-1">
                  <div className="flex items-center justify-between flex-wrap gap-1.5">
                    <span className="font-bold text-amber-800 dark:text-amber-300 block">
                      Advance Payment Required — Finance Confirmation Mandatory
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/30 uppercase font-mono">
                      Pending Finance Approval
                    </span>
                  </div>
                  <p className="text-[11px] text-amber-700 dark:text-amber-400 mt-0.5">
                    Customer <strong>{matchedCustomer?.company || matchedCustomer?.name || formData.customerName}</strong> requires an advance payment.
                    {linkedProforma
                      ? ` Linked Proforma ${linkedProforma.invoiceNo || linkedProforma.id} has Paid: ${formatCurrency(proformaPaid)}.`
                      : ' Upload the Advance Payment Receipt below, OR accept personal payment responsibility.'}
                    {' '}<strong>Finance Department must confirm/approve this Sales Order before production can begin.</strong>
                  </p>
                </div>
              </div>

              {/* Mode Selector */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setAdvanceMode('receipt')}
                  className={`p-2.5 text-left border transition-all cursor-pointer ${
                    advanceMode === 'receipt'
                      ? 'bg-emerald-500/15 border-emerald-500 text-primary font-bold'
                      : 'bg-surface/60 border-theme-subtle text-secondary hover:text-primary'
                  }`}
                >
                  <div className="text-xs flex items-center gap-1.5">
                    <UploadCloud size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>1. Upload Advance Payment Receipt</span>
                  </div>
                  <div className="text-[10px] text-muted font-normal mt-0.5">
                    Attach bank slip / advance receipt &amp; submit for Finance confirmation
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setAdvanceMode('responsibility')}
                  className={`p-2.5 text-left border transition-all cursor-pointer ${
                    advanceMode === 'responsibility'
                      ? 'bg-amber-500/20 border-amber-500 text-primary font-bold'
                      : 'bg-surface/60 border-theme-subtle text-secondary hover:text-primary'
                  }`}
                >
                  <div className="text-xs flex items-center gap-1.5">
                    <ShieldCheck size={14} className="text-amber-600 dark:text-amber-400 shrink-0" />
                    <span>2. Without Receipt (Take Responsibility)</span>
                  </div>
                  <div className="text-[10px] text-muted font-normal mt-0.5">
                    Accept payment responsibility &amp; route for Finance Approval
                  </div>
                </button>
              </div>

              {advanceMode === 'receipt' ? (
                <div className="p-3 bg-surface/80 border border-emerald-500/35 space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[10.5px] font-bold uppercase text-muted mb-1">
                        Receipt / Transfer Ref #
                      </label>
                      <input
                        type="text"
                        value={advanceReceiptNo}
                        onChange={(e) => setAdvanceReceiptNo(e.target.value)}
                        placeholder="e.g. SLIPS-4892 / REC-102"
                        className="w-full input-base text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[10.5px] font-bold uppercase text-muted mb-1">
                        Advance Amount ({formData.currency})
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={advanceAmount}
                        onChange={(e) => setAdvanceAmount(e.target.value)}
                        placeholder="0.00"
                        className="w-full input-base text-xs font-mono"
                      />
                    </div>
                  </div>

                  {isUploadingAdvanceReceipt ? (
                    <div className="flex items-center justify-center gap-2 p-3 border border-theme-subtle bg-surface2/50 text-xs text-muted">
                      <Loader2 size={15} className="animate-spin text-emerald-500" />
                      <span>Uploading Advance Payment Receipt...</span>
                    </div>
                  ) : advanceReceiptAttachment ? (
                    <div className="flex items-center justify-between gap-2 p-2.5 bg-surface border border-emerald-500/40 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <FileCheck size={15} className="text-emerald-600 shrink-0" />
                        <div className="min-w-0">
                          <div className="font-bold text-primary truncate">{advanceReceiptAttachmentName || 'Advance_Payment_Receipt'}</div>
                          <div className="text-[10px] text-emerald-600 dark:text-emerald-400">
                            Receipt uploaded • Pending Finance Department confirmation
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => openDataUriOrUrl(resolveFileUrl(advanceReceiptAttachment) || advanceReceiptAttachment, 'Advance Payment Receipt')}
                          className="h-7 px-2 text-[11px] text-blue-600"
                        >
                          <Eye size={13} className="mr-1" /> View
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setAdvanceReceiptAttachment('');
                            setAdvanceReceiptAttachmentName('');
                          }}
                          className="h-7 px-2 text-[11px] text-rose-600"
                        >
                          <Trash2 size={13} className="mr-1" /> Remove
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <label className="flex flex-col items-center justify-center p-3 border border-dashed border-emerald-500/50 hover:border-emerald-500 bg-emerald-500/5 cursor-pointer transition-colors text-center">
                      <UploadCloud size={18} className="text-emerald-600 dark:text-emerald-400 mb-1" />
                      <span className="text-xs font-bold text-primary">Upload Advance Payment Receipt (PDF / Image) *</span>
                      <span className="text-[10px] text-muted mt-0.5">Required to save Sales Order with Advance Receipt</span>
                      <input
                        type="file"
                        accept="image/*,application/pdf"
                        className="hidden"
                        onChange={handleAdvanceReceiptUpload}
                      />
                    </label>
                  )}
                </div>
              ) : (
                <div className="p-3 bg-surface/80 border border-amber-500/40 space-y-2.5">
                  <label className="flex items-start gap-2.5 p-2.5 bg-amber-500/15 border border-amber-500/40 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={advanceResponsibilityAccepted}
                      onChange={(e) => setAdvanceResponsibilityAccepted(e.target.checked)}
                      className="mt-0.5 w-4 h-4 accent-amber-600 cursor-pointer shrink-0"
                    />
                    <span className="text-xs font-bold text-amber-900 dark:text-amber-200 leading-snug">
                      මෙම customer ගේ advance හා payments වල සම්පූර්ණ වගකීම මම බාරගන්නවා — I take full personal responsibility for collecting this customer&apos;s advance &amp; payments. *
                    </span>
                  </label>

                  <div>
                    <label className="block text-[10.5px] font-bold uppercase text-muted mb-1">
                      Remarks / Justification for Finance Approval
                    </label>
                    <input
                      type="text"
                      value={advanceWaiverReason}
                      onChange={(e) => setAdvanceWaiverReason(e.target.value)}
                      placeholder="e.g. Regular client, cheque / transfer expected on delivery"
                      className="w-full h-8 px-2.5 text-xs bg-surface border border-amber-500/40 text-primary focus:outline-none focus:border-amber-600 font-medium"
                    />
                  </div>

                  {isAdminOnly && (
                    <label className="flex items-center gap-2 pt-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={adminOverrideWaiver}
                        onChange={(e) => setAdminOverrideWaiver(e.target.checked)}
                        className="rounded-none text-rex-600 focus:ring-0"
                      />
                      <span className="text-[11px] font-semibold text-primary">
                        Direct Admin Override: Confirm order immediately without waiting for Finance Approval Hub
                      </span>
                    </label>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ── MULTIPLE SALES ORDERS REMINDER BANNER FOR THIS QUOTATION ── */}
          {hasMultipleOrdersForQuote && (
            <div className="p-3.5 bg-amber-500/15 border-2 border-amber-500/50 text-xs space-y-2 animate-fade-in shadow-sm">
              <div className="flex items-start gap-2.5">
                <div className="p-1.5 bg-amber-500/25 text-amber-700 dark:text-amber-300 shrink-0 mt-0.5">
                  <AlertTriangle size={18} />
                </div>
                <div className="flex-1">
                  <div className="flex items-center justify-between flex-wrap gap-1">
                    <span className="font-black text-amber-900 dark:text-amber-100 text-xs uppercase tracking-wide">
                      ⚠️ Multiple Sales Orders Detected (Creating Order #{existingQuoteOrders.length + 1} for Quotation {formData.quotationNo})
                    </span>
                    <span className="font-mono text-[10px] px-2 py-0.5 bg-amber-500/30 text-amber-800 dark:text-amber-200 border border-amber-500/40 font-bold">
                      Customer PO Mandatory for Every Order
                    </span>
                  </div>
                  <p className="text-[11px] text-amber-900 dark:text-amber-200 mt-1 leading-relaxed">
                    This Quotation already has <strong>{existingQuoteOrders.length}</strong> existing Sales Order(s). When multiple Sales Orders are generated from the same Quotation, <strong>Customer PO verification is strictly mandatory for every Sales Order!</strong>
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5 items-center">
                    <span className="text-[10px] font-bold text-amber-800 dark:text-amber-300 uppercase">Existing Orders for this Quote:</span>
                    {existingQuoteOrders.map((ord: any) => (
                      <span key={ord.id || ord.orderNo} className="text-[11px] font-mono px-2 py-0.5 bg-surface/80 border border-amber-500/40 text-primary font-semibold flex items-center gap-1.5">
                        <strong>{ord.orderNo}</strong>
                        <span className="text-muted">PO:</span>
                        <span className={ord.customerPoNo && ord.customerPoNo !== 'WITHOUT PO' && ord.customerPoNo !== 'PO PENDING' ? 'text-emerald-600 dark:text-emerald-400 font-bold' : 'text-amber-600 dark:text-amber-400 font-bold'}>
                          {ord.customerPoNo || 'None'}
                        </span>
                      </span>
                    ))}
                  </div>
                  <p className="text-[10px] text-amber-800 dark:text-amber-300 mt-1.5 font-medium">
                    📌 <strong>Rule:</strong> The same Customer PO Number cannot be assigned to multiple Sales Orders. You must enter a unique PO number, or select <strong>"PO Pending"</strong> or <strong>"Without PO"</strong>.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* ── CUSTOMER PURCHASE ORDER (PO) SECTION ── */}
          <div className="p-4 bg-surface2/60 border border-theme-subtle space-y-3">
            <div className="flex items-center justify-between border-b border-theme-subtle pb-2">
              <div className="flex items-center gap-2">
                <FileText size={16} className="text-blue-600 dark:text-blue-400" />
                <span className="text-xs font-bold text-primary uppercase tracking-wider">
                  Customer Purchase Order (PO) <span className="text-rose-500">*</span>
                </span>
                {hasMultipleOrdersForQuote && (
                  <span className="text-[10px] font-bold px-1.5 py-0.2 bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/40">
                    Order #{existingQuoteOrders.length + 1}
                  </span>
                )}
              </div>
              <span className="text-[10px] text-muted font-mono font-bold">
                {hasMultipleOrdersForQuote ? 'Mandatory for Every Order (Must be Unique)' : 'Mandatory for Sales Order'}
              </span>
            </div>

            {/* PO Mode Selector */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setPoMode('received')}
                className={`p-2.5 text-xs font-bold border flex flex-col items-center justify-center gap-1 transition-all text-center ${
                  poMode === 'received'
                    ? 'bg-emerald-500/15 border-emerald-500 text-emerald-700 dark:text-emerald-300 shadow-sm ring-1 ring-emerald-500/50'
                    : 'bg-surface hover:bg-surface3 border-theme-subtle text-muted hover:text-primary'
                }`}
              >
                <div className="flex items-center gap-1.5">
                  <CheckCircle2 size={14} className={poMode === 'received' ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted'} />
                  <span>PO Received</span>
                </div>
                <span className="text-[10px] font-normal opacity-80">Official PO Number Supplied</span>
              </button>

              <button
                type="button"
                onClick={() => setPoMode('pending')}
                className={`p-2.5 text-xs font-bold border flex flex-col items-center justify-center gap-1 transition-all text-center ${
                  poMode === 'pending'
                    ? 'bg-amber-500/15 border-amber-500 text-amber-700 dark:text-amber-300 shadow-sm ring-1 ring-amber-500/50'
                    : 'bg-surface hover:bg-surface3 border-theme-subtle text-muted hover:text-primary'
                }`}
              >
                <div className="flex items-center gap-1.5">
                  <Clock size={14} className={poMode === 'pending' ? 'text-amber-600 dark:text-amber-400' : 'text-muted'} />
                  <span>PO Pending</span>
                </div>
                <span className="text-[10px] font-normal opacity-80">Customer PO Awaited</span>
              </button>

              <button
                type="button"
                onClick={() => setPoMode('without_po')}
                className={`p-2.5 text-xs font-bold border flex flex-col items-center justify-center gap-1 transition-all text-center ${
                  poMode === 'without_po'
                    ? 'bg-blue-500/15 border-blue-500 text-blue-700 dark:text-blue-300 shadow-sm ring-1 ring-blue-500/50'
                    : 'bg-surface hover:bg-surface3 border-theme-subtle text-muted hover:text-primary'
                }`}
              >
                <div className="flex items-center gap-1.5">
                  <ShieldCheck size={14} className={poMode === 'without_po' ? 'text-blue-600 dark:text-blue-400' : 'text-muted'} />
                  <span>Without PO</span>
                </div>
                <span className="text-[10px] font-normal opacity-80">Verbal / Cash / Direct</span>
              </button>
            </div>

            {poMode === 'without_po' && (
              <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-xs flex items-start gap-2">
                <AlertCircle size={15} className="shrink-0 mt-0.5 text-amber-500" />
                <div>
                  <span className="font-bold">Reminder:</span> If you need to attach or add a Customer PO to this order/quotation later, it will require management approval.
                </div>
              </div>
            )}

            {poMode === 'received' && (
              <div className="space-y-3 pt-1 animate-fade-in">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-medium text-secondary">
                        Customer PO Number <span className="text-rose-500">*</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => setShowPoPoolPicker(true)}
                        className="text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 cursor-pointer"
                        title="Pick from Customer PO Pool"
                      >
                        <FileCheck size={12} className="text-blue-500" />
                        <span>📂 Pick from PO Pool</span>
                      </button>
                    </div>
                    <input
                      type="text"
                      required={poMode === 'received'}
                      value={formData.customerPoNo === 'PO PENDING' || formData.customerPoNo === 'WITHOUT PO' ? '' : formData.customerPoNo}
                      onChange={e => {
                        setFormData({ ...formData, customerPoNo: e.target.value });
                        setPickedPoolId(null);
                      }}
                      placeholder="e.g. PO/2026/0891 or CUST-PO-774"
                      className={`w-full input-base font-mono text-xs font-semibold ${
                        duplicatePoOrder ? 'border-rose-500 focus:border-rose-500 bg-rose-500/5' : 'focus:border-emerald-500'
                      }`}
                    />
                    {duplicatePoOrder && (
                      <div className="mt-1.5 p-2 bg-rose-500/15 border border-rose-500/50 text-rose-700 dark:text-rose-300 text-xs flex items-start gap-1.5 animate-fade-in">
                        <AlertCircle size={15} className="text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                        <div>
                          <strong className="block font-bold">Duplicate Customer PO Number!</strong>
                          <span className="text-[11px] leading-tight block">
                            Customer PO Number <strong>{formData.customerPoNo.trim()}</strong> is already assigned to Sales Order{' '}
                            <strong className="font-mono text-primary">#{duplicatePoOrder.orderNo}</strong> ({duplicatePoOrder.customerName || 'Customer'}). Same PO number cannot be used on multiple sales orders.
                          </span>
                        </div>
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-secondary mb-1">
                      Customer PO Date
                    </label>
                    <input
                      type="date"
                      value={formData.customerPoDate}
                      onChange={e => setFormData({ ...formData, customerPoDate: e.target.value })}
                      className="w-full input-base text-xs focus:border-emerald-500"
                    />
                  </div>
                </div>

                {/* PO Document Attachment (Upload) */}
                <div>
                  <label className="block text-xs font-medium text-secondary mb-1.5">
                    Customer PO Document (Upload PDF or Image)
                  </label>

                  {isUploading ? (
                    <div className="flex items-center justify-center gap-2 p-4 border border-theme-subtle bg-surface/50 text-xs text-muted">
                      <Loader2 size={16} className="animate-spin text-emerald-500" />
                      <span>Uploading and attaching document...</span>
                    </div>
                  ) : formData.customerPoAttachment ? (
                    <div className="flex items-center justify-between p-2.5 bg-surface border border-emerald-500/30">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 bg-emerald-500/10 text-emerald-600 flex items-center justify-center shrink-0 border border-emerald-500/20">
                          {formData.customerPoAttachment.startsWith('data:image/') ? (
                            <img src={formData.customerPoAttachment} alt="PO Preview" className="w-full h-full object-cover" />
                          ) : (
                            <FileText size={16} />
                          )}
                        </div>
                        <div className="min-w-0">
                          <span className="text-xs font-bold text-primary block truncate">
                            {formData.customerPoAttachmentName || (formData.customerPoNo ? `Customer_PO_${formData.customerPoNo}` : 'Customer_PO_Document')}
                          </span>
                          <span className="text-[10px] text-emerald-600 font-mono font-medium flex items-center gap-1">
                            <CheckCircle2 size={10} /> Document attached
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {isImageFile(formData.customerPoAttachmentName || formData.customerPoAttachment) && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setCropEditorImage({
                                src: formData.customerPoAttachment,
                                name: formData.customerPoAttachmentName || 'Customer_PO.jpg'
                              });
                            }}
                            className="text-xs text-emerald-600 hover:text-emerald-700 p-1.5 h-auto flex items-center gap-1 font-semibold"
                            title="Crop, rotate, and enhance PO document"
                          >
                            <Crop size={13} /> Crop / Edit
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => openDataUriOrUrl(formData.customerPoAttachment, 'Customer PO Document')}
                          className="text-xs text-blue-600 hover:text-blue-700 p-1.5 h-auto flex items-center gap-1"
                        >
                          <Eye size={13} /> View
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setFormData(prev => ({ ...prev, customerPoAttachment: '', customerPoAttachmentName: '' }))}
                          className="text-xs text-rose-600 hover:text-rose-700 p-1.5 h-auto flex items-center gap-1"
                        >
                          <Trash2 size={13} /> Remove
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="relative">
                      <label className="flex flex-col items-center justify-center p-3.5 border border-dashed border-theme-subtle hover:border-emerald-500 bg-surface/60 hover:bg-emerald-500/5 cursor-pointer transition-colors text-center">
                        <UploadCloud size={18} className="text-emerald-500 mb-1" />
                        <span className="text-xs font-semibold text-primary">Click to upload customer's PO file (PDF, PNG, JPG)</span>
                        <span className="text-[10px] text-muted mt-0.5">Recommended max file size: 25MB</span>
                        <input
                          type="file"
                          accept="image/*,application/pdf"
                          className="hidden"
                          onChange={handleFileUpload}
                        />
                      </label>
                    </div>
                  )}
                </div>
              </div>
            )}

            {poMode === 'pending' && (
              <div className="p-3 bg-amber-500/10 border border-amber-500/30 text-xs text-amber-800 dark:text-amber-300 animate-fade-in">
                <strong className="block font-bold mb-0.5">Customer PO is Pending:</strong>
                Order will be registered with <strong>PO Pending</strong> status. You can update the PO Number and document later once received.
              </div>
            )}

            {poMode === 'without_po' && (
                <div className="space-y-2 p-3 bg-blue-500/10 border border-blue-500/30 text-xs text-blue-800 dark:text-blue-300 animate-fade-in">
                <strong className="block font-bold">Proceeding Without Customer PO:</strong>
                <div>
                  <label className="block text-[11px] font-semibold text-secondary mb-1">
                    Confirmation / Authorization Method:
                  </label>
                  <select
                    value={withoutPoReason}
                    onChange={e => setWithoutPoReason(e.target.value)}
                    className="w-full input-base text-xs"
                  >
                    <option value="Verbal / Phone Confirmation">Verbal / Phone Confirmation</option>
                    <option value="Email Approval">Email Approval</option>
                    <option value="Walk-in Cash Customer">Walk-in Cash / Retail Customer</option>
                    <option value="Company Director Authorized">Company Director Authorized</option>
                    <option value="Contractual / Tender Agreement">Contractual / Tender Agreement</option>
                  </select>
                </div>
              </div>
            )}

            {/* VAT Certificate Upload & Scan (Required only for first-time / no-prior-SO customers on VAT-Separate Quotations) */}
            {requiresVatCertificate && (
              <div className="mt-3 p-3 border border-dashed border-emerald-500/45 bg-emerald-500/5 space-y-2.5 animate-fade-in">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-primary flex items-center gap-1.5">
                      <ShieldCheck size={14} className="text-emerald-600 dark:text-emerald-400" />
                      <span>Customer VAT Certificate</span>
                      <span className="text-[10px] font-bold px-1.5 py-0.5 bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 uppercase">
                        VAT Separate Quotation {poMode === 'received' ? '• Required' : ''}
                      </span>
                    </div>
                    <p className="text-[11px] text-muted mt-0.5">
                      Upload VAT certificate (PDF / Image) — automatically scans VAT No, Company Name &amp; Address and checks for mismatches.
                    </p>
                  </div>

                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer transition-colors shrink-0">
                    <UploadCloud size={13} />
                    <span>{scanningVat ? 'Scanning...' : vatCertificate ? 'Replace VAT Cert' : 'Upload VAT Certificate'}</span>
                    <input
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/*"
                      disabled={scanningVat}
                      className="hidden"
                      onChange={e => {
                        const f = e.target.files?.[0] || null;
                        e.target.value = '';
                        handleVatCertUpload(f);
                      }}
                    />
                  </label>
                </div>

                {scanningVat && (
                  <VatScanAnimation
                    fileName={scanningVatPreview?.name}
                    previewUrl={scanningVatPreview?.previewUrl}
                  />
                )}

                {!scanningVat && !vatCertificate && (
                  <div className="p-2.5 bg-surface/80 border border-amber-500/40 space-y-2">
                    <label className="flex items-start gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={proceedWithoutVatCert}
                        onChange={(e) => setProceedWithoutVatCert(e.target.checked)}
                        className="mt-0.5 w-4 h-4 accent-amber-600 cursor-pointer shrink-0"
                      />
                      <div className="text-xs leading-snug">
                        <span className="font-bold text-amber-800 dark:text-amber-300 block">
                          Proceed Without VAT Certificate (Requires Finance Approval)
                        </span>
                        <span className="text-[10.5px] text-amber-700 dark:text-amber-400">
                          VAT certificate nathuwa order eka save karoth <strong>Finance Approval Hub</strong> ekata yawanawa &amp; approve karanakam SO/WO grayed out / NOT APPROVED lesa penwanawa.
                        </span>
                      </div>
                    </label>

                    {proceedWithoutVatCert && (
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-muted mb-1">
                          Remarks / Reason for Finance Approval (Optional)
                        </label>
                        <input
                          type="text"
                          value={withoutVatCertReason}
                          onChange={(e) => setWithoutVatCertReason(e.target.value)}
                          placeholder="e.g. VAT certificate requested from customer / will submit before invoicing"
                          className="w-full h-8 px-2.5 text-xs bg-surface border border-amber-500/40 text-primary focus:outline-none focus:border-amber-600"
                        />
                      </div>
                    )}
                  </div>
                )}

                {!scanningVat && vatCertificate && (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 bg-surface border border-emerald-500/35 text-xs">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <button
                          type="button"
                          onClick={() => setShowInlineVatPreview(v => !v)}
                          className="w-9 h-9 bg-emerald-500/10 text-emerald-600 flex items-center justify-center shrink-0 border border-emerald-500/25 overflow-hidden hover:border-emerald-500 cursor-pointer"
                          title="Click to preview VAT Certificate"
                        >
                          {(() => {
                            const previewSrc = resolveFileUrl(vatCertificate.dataUrl || '') || vatCertificate.dataUrl || '';
                            const isImg = previewSrc.startsWith('data:image/') || /\.(png|jpe?g|webp|gif|bmp)($|\?)/i.test(previewSrc);
                            return isImg ? (
                              <img src={previewSrc} alt="VAT Cert" className="w-full h-full object-cover" />
                            ) : (
                              <FileCheck size={16} />
                            );
                          })()}
                        </button>
                        <div className="min-w-0">
                          <div className="font-bold text-primary truncate">{vatCertificate.name || 'VAT Certificate'}</div>
                          <div className="text-[10.5px] text-muted flex flex-wrap items-center gap-2">
                            {(vatEditFields.vatNumber || vatScanResult?.vatNumber) && (
                              <span className="font-mono text-emerald-600 dark:text-emerald-400 font-bold">
                                VAT No: {vatEditFields.vatNumber || vatScanResult?.vatNumber}
                              </span>
                            )}
                            {(vatEditFields.companyName || vatScanResult?.companyName) && (
                              <span className="truncate max-w-[260px]">{vatEditFields.companyName || vatScanResult?.companyName}</span>
                            )}
                            {vatCertificate.dataUrl && !vatCertificate.dataUrl.startsWith('data:') && (
                              <span className="text-[9.5px] px-1.5 py-0.2 bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/25 font-mono">
                                R2 Stored
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setShowInlineVatPreview(v => !v)}
                          className="h-7 px-2 text-[11px] text-emerald-600 border-emerald-500/30 hover:bg-emerald-500/10"
                        >
                          <Eye size={13} className="mr-1" /> {showInlineVatPreview ? 'Hide Preview' : 'Preview'}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setShowVatCertViewer(true)}
                          className="h-7 px-2 text-[11px] text-blue-600 hover:text-blue-700"
                        >
                          Full View
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setVatCertificate(null);
                            setVatMismatch(null);
                            setVatExtractFailed(false);
                            setShowInlineVatPreview(false);
                          }}
                          className="h-7 px-2 text-[11px] text-rose-600 hover:text-rose-700"
                        >
                          <Trash2 size={13} className="mr-1" /> Remove
                        </Button>
                      </div>
                    </div>

                    {showInlineVatPreview && vatCertificate.dataUrl && (() => {
                      const previewSrc = resolveFileUrl(vatCertificate.dataUrl) || vatCertificate.dataUrl;
                      const isPdfCert =
                        String(vatCertificate.type || '').toLowerCase().includes('pdf') ||
                        previewSrc.startsWith('data:application/pdf') ||
                        String(vatCertificate.name || '').toLowerCase().endsWith('.pdf') ||
                        previewSrc.toLowerCase().split('?')[0].endsWith('.pdf');
                      return (
                        <div className="border border-emerald-500/35 bg-surface2/40 p-2">
                          {isPdfCert ? (
                            <iframe
                              src={previewSrc}
                              title={vatCertificate.name || 'VAT Certificate Preview'}
                              className="w-full h-72 border-0 bg-white"
                            />
                          ) : (
                            <img
                              src={previewSrc}
                              alt={vatCertificate.name || 'VAT Certificate Preview'}
                              className="max-h-72 mx-auto object-contain"
                            />
                          )}
                        </div>
                      );
                    })()}

                    {/* Editable VAT Details (Edit & Save across Customer, Quotation, SO & Invoices) */}
                    <div className="p-2.5 bg-surface/90 border border-theme-subtle space-y-2 text-xs">
                      {vatExtractFailed && (
                        <div className="p-2 bg-rose-500/10 border border-rose-500/40 text-rose-700 dark:text-rose-300 text-[11px] flex items-start gap-2">
                          <AlertCircle size={15} className="shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                          <div>
                            <strong className="font-bold block">Can&apos;t retrieve details from VAT Certificate</strong>
                            <span>
                              Already saved customer details (Company Name, Address &amp; VAT Number) are loaded below. You can edit if needed and save.
                            </span>
                          </div>
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10.5px] font-bold uppercase tracking-wider text-secondary">
                          VAT Details (Editable — Save to Update Everywhere)
                        </span>
                        {vatMismatch && !vatMismatch.resolved && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                            Mismatch Detected
                          </span>
                        )}
                      </div>

                      {vatMismatch && !vatMismatch.resolved && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[10.5px] bg-amber-500/10 p-2 border border-amber-500/35">
                          {vatMismatch.vatChanged && (
                            <>
                              <div>
                                <span className="text-muted font-semibold">Saved VAT No: </span>
                                <span className="font-mono text-rose-600 dark:text-rose-400 font-bold">{vatMismatch.savedVat || 'Not Set'}</span>
                              </div>
                              <div>
                                <span className="text-muted font-semibold">VAT Cert VAT No: </span>
                                <span className="font-mono text-emerald-600 dark:text-emerald-400 font-bold">{vatMismatch.certVat}</span>
                              </div>
                            </>
                          )}
                          {vatMismatch.companyChanged && (
                            <>
                              <div>
                                <span className="text-muted font-semibold">Saved Company: </span>
                                <span className="text-rose-600 dark:text-rose-400 font-semibold">{vatMismatch.savedCompany || 'Not Set'}</span>
                              </div>
                              <div>
                                <span className="text-muted font-semibold">VAT Cert Company: </span>
                                <span className="text-emerald-600 dark:text-emerald-400 font-bold">{vatMismatch.certCompany}</span>
                              </div>
                            </>
                          )}
                          {vatMismatch.addressChanged && (
                            <>
                              <div>
                                <span className="text-muted font-semibold">Saved Address: </span>
                                <span className="text-rose-600 dark:text-rose-400 font-semibold">{vatMismatch.savedAddress || 'Not Set'}</span>
                              </div>
                              <div>
                                <span className="text-muted font-semibold">VAT Cert Address: </span>
                                <span className="text-emerald-600 dark:text-emerald-400 font-bold">{vatMismatch.certAddress}</span>
                              </div>
                            </>
                          )}
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div>
                          <label className="block text-[10px] font-semibold uppercase text-muted mb-0.5">VAT Number</label>
                          <input
                            type="text"
                            value={vatEditFields.vatNumber}
                            onChange={e => setVatEditFields(prev => ({ ...prev, vatNumber: e.target.value }))}
                            placeholder="e.g. 114106470-7000"
                            className="w-full input-base text-xs font-mono"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-[10px] font-semibold uppercase text-muted mb-0.5">Registered Company Name</label>
                          <input
                            type="text"
                            value={vatEditFields.companyName}
                            onChange={e => setVatEditFields(prev => ({ ...prev, companyName: e.target.value }))}
                            placeholder="Company name on VAT certificate"
                            className="w-full input-base text-xs"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold uppercase text-muted mb-0.5">Registered Address</label>
                        <input
                          type="text"
                          value={vatEditFields.address}
                          onChange={e => setVatEditFields(prev => ({ ...prev, address: e.target.value }))}
                          placeholder="Address on VAT certificate"
                          className="w-full input-base text-xs"
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                        {vatMismatch && !vatMismatch.resolved && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => setVatMismatch(null)}
                            disabled={updatingCustomerFromVat}
                            className="h-7 text-[11px]"
                          >
                            Keep Existing
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant="primary"
                          size="sm"
                          onClick={handleApplyVatMismatchToCustomer}
                          disabled={updatingCustomerFromVat}
                          className="h-7 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                        >
                          {updatingCustomerFromVat ? 'Saving Everywhere...' : 'Save & Update Everywhere'}
                        </Button>
                      </div>
                    </div>
                  </div>
                )}

                {!scanningVat && vatMismatch?.resolved && (
                  <div className="px-3 py-2 bg-emerald-500/15 border border-emerald-500/40 text-[11px] text-emerald-700 dark:text-emerald-300 font-semibold flex items-center gap-2">
                    <CheckCircle2 size={14} />
                    <span>Saved across Customer Profile, Quotation, Sales Order &amp; Invoices!</span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Order Details Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-secondary mb-1">
                Sales Order # <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                value={formData.orderNo}
                onChange={e => setFormData({ ...formData, orderNo: e.target.value })}
                className="w-full input-base font-mono text-xs font-bold"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-secondary mb-1">
                Order Confirmation Date <span className="text-red-500">*</span>
              </label>
              <input
                type="date"
                required
                value={formData.orderDate}
                onChange={e => setFormData({ ...formData, orderDate: e.target.value })}
                className="w-full input-base text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-secondary mb-1">
                Target Delivery Date
              </label>
              <input
                type="date"
                value={formData.targetDeliveryDate}
                onChange={e => setFormData({ ...formData, targetDeliveryDate: e.target.value })}
                className="w-full input-base text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-secondary mb-1">
                Payment Terms
              </label>
              <input
                type="text"
                value={formData.paymentTerms}
                onChange={e => setFormData({ ...formData, paymentTerms: e.target.value })}
                className="w-full input-base text-xs"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-secondary mb-1">
                Delivery Destination / Site Address
              </label>
              <input
                type="text"
                value={formData.deliveryAddress}
                onChange={e => setFormData({ ...formData, deliveryAddress: e.target.value })}
                placeholder="Client site address or factory delivery point"
                className="w-full input-base text-xs"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-secondary mb-1">
                Order Notes / Commercial Instructions
              </label>
              <textarea
                rows={2}
                value={formData.notes}
                onChange={e => setFormData({ ...formData, notes: e.target.value })}
                placeholder="Special packaging, customer PO reference remarks, or production priorities..."
                className="w-full input-base text-xs resize-none"
              />
            </div>
          </div>

          {/* Modal Footer */}
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-theme-subtle">
            <Button
              type="button"
              variant="ghost"
              onClick={onClose}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={submitting || isUploading || isUploadingAdvanceReceipt}
              className={`font-bold px-5 ${
                requiresFinanceApproval
                  ? 'bg-amber-600 hover:bg-amber-500 text-white'
                  : 'bg-blue-600 hover:bg-blue-700 text-white'
              }`}
            >
              {submitting
                ? 'Processing...'
                : requiresFinanceApproval
                  ? 'Submit for Finance Confirmation'
                  : 'Confirm & Create Sales Order'}
            </Button>
          </div>
        </form>
      </div>

      {/* CUSTOMER PO POOL PICKER MODAL */}
      {showPoPoolPicker && (
        <CustomerPoPoolModal
          isOpen={showPoPoolPicker}
          onClose={() => setShowPoPoolPicker(false)}
          pickerMode
          targetCustomerName={formData.customerName || (quotationData?.group?.clientCompany || quotationData?.group?.clientName)}
          targetCustomerId={formData.customerId}
          onSelectPo={(pickedPo) => {
            setFormData(prev => ({
              ...prev,
              customerPoNo: pickedPo.poNumber,
              customerPoDate: pickedPo.poDate || prev.customerPoDate,
              customerPoAttachment: pickedPo.attachmentUrl || prev.customerPoAttachment,
              customerPoAttachmentName: pickedPo.attachmentName || `PO_${pickedPo.poNumber}.pdf`,
              notes: prev.notes ? `${prev.notes} | PO Ref: ${pickedPo.poNumber}` : `PO Ref: ${pickedPo.poNumber}`
            }));
            setPickedPoolId(pickedPo.id);
            setPoMode('received');
            setShowPoPoolPicker(false);
            toast(`Customer PO #${pickedPo.poNumber} selected from pool!`, 'info');
          }}
        />
      )}

      {/* IMAGE CROP & ENHANCE EDITOR MODAL */}
      {cropEditorImage && (
        <ImageCropEditorModal
          isOpen={true}
          onClose={() => setCropEditorImage(null)}
          imageSrc={cropEditorImage.src}
          fileName={cropEditorImage.name}
          onSave={handleSaveCroppedImage}
        />
      )}

      {/* VAT CERTIFICATE VIEWER MODAL */}
      <VatCertificateViewerModal
        isOpen={showVatCertViewer}
        onClose={() => setShowVatCertViewer(false)}
        certificate={vatCertificate}
        customerName={formData.customerCompany || formData.customerName}
        vatNumber={vatScanResult?.vatNumber || matchedCustomer?.vat}
      />
    </div>,
    document.body
  );
};
