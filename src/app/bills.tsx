import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
    Alert,
    FlatList,
    Linking,
    Modal,
    Platform,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    useWindowDimensions,
    View
} from 'react-native';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { Input } from '../components/Input';
import { CustomerNameInput } from '../components/CustomerNameInput';
import { CustomerPhoneInput } from '../components/CustomerPhoneInput';
import { ReceiptModal } from '../components/ReceiptModal';
import { ReturnExchangeReceiptModal } from '../components/ReturnExchangeReceiptModal';
import ScreenWrapper from '../components/ScreenWrapper';
import { useAuth } from '../context/AuthContext';
import { useBusinessCategory } from '../context/BusinessContext';
import { useDatabase } from '../context/DatabaseContext';
import { useRecentActivity } from '../context/RecentActivityContext';
import { useTheme } from '../hooks/use-theme';
import { useRouter } from 'expo-router';
import { shareSalesReportPDF } from '../services/pdfGenerator';
import * as commissionDb from '../services/commissionDb';
import { fromGrams, toPaisa } from '../services/commissionMath';
import * as sqlite from '../services/sqlite';
import { validateCustomerName, validateCustomerPhone, detectCountryCode } from '../utils/phoneUtils';
import { formatCustomerPhoneForWhatsApp } from '../utils/invoiceShare';

export default function BillsScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isMobile = width < 768;
  const { 
    products, 
    invoices, 
    customers,
    createInvoice, 
    deleteInvoice,
    refreshData,
    installmentAccounts,
    addInstallmentAccount,
    payInstallment,
    deleteInstallmentAccount,
    returnsExchanges,
    createReturnExchange,
    addCustomer
  } = useDatabase();
  const theme = useTheme();
  const { user } = useAuth();
  const { categoryId } = useBusinessCategory();

  // Role helpers
  const isCashier = user?.role === 'cashier';
  const isOwner = user?.role === 'owner' || !user?.role;
  const hasReportsAccess = isOwner || user?.role === 'manager';
  const canViewProfit = isOwner || user?.role === 'manager';

  // Robust purchase price extractor helper that parses numeric/string/snake_case/camelCase
  const getProductPurchasePrice = (prod: any): number => {
    if (!prod) return 0;
    const raw = prod.purchasePrice ?? 
                prod.purchase_price ?? 
                prod.costPrice ?? 
                prod.cost_price ?? 
                prod.buyingPrice ?? 
                prod.buying_price;
    if (raw === undefined || raw === null || raw === '') return 0;
    if (typeof raw === 'number') return isNaN(raw) ? 0 : raw;
    const cleaned = String(raw).replace(/,/g, '').trim();
    const parsed = parseFloat(cleaned);
    return isNaN(parsed) ? 0 : parsed;
  };

  // Tab State — cashiers default to create, managers/owners to history
  const [activeTab, setActiveTab] = useState<'history' | 'create' | 'customers' | 'installments'>(isCashier ? 'create' : 'history');
  const [billingPaymentType, setBillingPaymentType] = useState<'cash' | 'credit'>('cash');
  const [creditPaidNow, setCreditPaidNow] = useState('0');
  const [commissionLots, setCommissionLots] = useState<commissionDb.CommissionLot[]>([]);
  const [commissionMaundKg, setCommissionMaundKg] = useState(40);
  const [selectedWeightUnit, setSelectedWeightUnit] = useState<'kg' | 'maund' | 'ton'>('maund');
  const [mandiSerialNo, setMandiSerialNo] = useState('');
  const [mandiBags, setMandiBags] = useState('');
  const [mandiBagType, setMandiBagType] = useState<'jute' | 'plastic'>('jute');
  const [mandiKaantaKg, setMandiKaantaKg] = useState('');
  const [mandiBardanaKg, setMandiBardanaKg] = useState('0');
  const [mandiMazdooriKg, setMandiMazdooriKg] = useState('0');
  const [mandiKaatKg, setMandiKaatKg] = useState('0');
  const [mandiBardanaPerBagKg, setMandiBardanaPerBagKg] = useState(2.25);
  const [mandiPlasticPerBagKg, setMandiPlasticPerBagKg] = useState(1.25);
  const [mandiMazdooriPerBagKg, setMandiMazdooriPerBagKg] = useState(0.5);

  // Search History State
  const [historySearch, setHistorySearch] = useState('');

  // Receipt Modal State
  const [receiptVisible, setReceiptVisible] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState<sqlite.Invoice | null>(null);
  const [selectedInvoiceItems, setSelectedInvoiceItems] = useState<sqlite.InvoiceItem[]>([]);

  // Service Charges State
  const [serviceChargeInput, setServiceChargeInput] = useState('');
  const [serviceChargeType, setServiceChargeType] = useState<'amount' | 'percentage'>('amount');

  // Manual Additional Product State (for ad-hoc items not in catalog)
  const [customItemName, setCustomItemName] = useState('');
  const [customItemPrice, setCustomItemPrice] = useState('');
  const [customItemQty, setCustomItemQty] = useState('1');

  // Return & Exchange states
  const [returnsSegment, setReturnsSegment] = useState<'process' | 'history'>('process');
  const [returnInvoice, setReturnInvoice] = useState<sqlite.Invoice | null>(null);
  const [returnItemsList, setReturnItemsList] = useState<sqlite.InvoiceItem[]>([]);
  const [returnSelectedItemId, setReturnSelectedItemId] = useState('');
  const [returnQty, setReturnQty] = useState('1');
  const [returnType, setReturnType] = useState<'return' | 'exchange'>('return');
  const [returnCondition, setReturnCondition] = useState<'resellable' | 'damaged'>('resellable');
  const [returnReason, setReturnReason] = useState('Customer Request');
  const [returnReplacementProductId, setReturnReplacementProductId] = useState('');
  const [returnReplacementQty, setReturnReplacementQty] = useState('1');
  const [returnNotes, setReturnNotes] = useState('');
  const [processingReturn, setProcessingReturn] = useState(false);
  const [searchReturnInvoice, setSearchReturnInvoice] = useState('');
  const [searchReturnsHistory, setSearchReturnsHistory] = useState('');
  const [selectedReturnRecord, setSelectedReturnRecord] = useState<sqlite.ReturnExchange | null>(null);
  const [returnReceiptModalVisible, setReturnReceiptModalVisible] = useState(false);

  // Customer Directory Add Customer State
  const [showAddCustomerModal, setShowAddCustomerModal] = useState(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');
  const [newCustAddress, setNewCustAddress] = useState('');
  const [addingCustomer, setAddingCustomer] = useState(false);

  // Installment Calculator & Plan Form
  const [instCustomer, setInstCustomer] = useState('');
  const [instPhone, setInstPhone] = useState('');
  const [instCountryCode, setInstCountryCode] = useState(() => detectCountryCode(user?.phone));
  const [instProduct, setInstProduct] = useState('');
  const [instPrincipal, setInstPrincipal] = useState('');
  const [instDownPayment, setInstDownPayment] = useState('');
  const [instTenure, setInstTenure] = useState('12');
  const [instInterest, setInstInterest] = useState('0');
  const [isSavingPlan, setIsSavingPlan] = useState(false);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [selectedAccount, setSelectedAccount] = useState<sqlite.InstallmentAccount | null>(null);
  const [paymentHistory, setPaymentHistory] = useState<sqlite.InstallmentPayment[]>([]);
  const [payAmount, setPayAmount] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [loggingPayment, setLoggingPayment] = useState(false);
  const [searchInstallment, setSearchInstallment] = useState('');

  // Reactive EMI calculations for form preview
  const emiCalc = useMemo(() => {
    const total = parseFloat(instPrincipal) || 0;
    const down = parseFloat(instDownPayment) || 0;
    const tenure = parseInt(instTenure) || 12;
    const rate = parseFloat(instInterest) || 0;
    
    const principal = Math.max(0, total - down);
    let emi = principal / tenure;
    
    if (rate > 0 && principal > 0) {
      const monthlyRate = (rate / 100) / 12;
      const emiFactor = Math.pow(1 + monthlyRate, tenure);
      emi = (principal * monthlyRate * emiFactor) / (emiFactor - 1);
    }
    
    if (isNaN(emi) || !isFinite(emi)) {
      emi = principal / tenure;
    }
    
    const totalCost = emi * tenure;
    const totalInterest = Math.max(0, totalCost - principal);
    const finalCost = totalCost + down;
    
    return {
      principal,
      monthlyEMI: parseFloat(emi.toFixed(2)),
      totalInterest: parseFloat(totalInterest.toFixed(2)),
      totalPayable: parseFloat(totalCost.toFixed(2)),
      finalCost: parseFloat(finalCost.toFixed(2))
    };
  }, [instPrincipal, instDownPayment, instTenure, instInterest]);

  const filteredInstallments = useMemo(() => {
    return installmentAccounts.filter(item => 
      item.customerName.toLowerCase().includes(searchInstallment.toLowerCase()) ||
      item.customerPhone.includes(searchInstallment) ||
      item.productName.toLowerCase().includes(searchInstallment.toLowerCase())
    );
  }, [installmentAccounts, searchInstallment]);

  // ==========================================
  // CUSTOMER DIRECTORY & AUTOCOMPLETE
  // ==========================================
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [invoiceCountryCode, setInvoiceCountryCode] = useState(() => detectCountryCode(user?.phone));
  const [customerDirectorySearch, setCustomerDirectorySearch] = useState('');
  const [phoneDropdownOpen, setPhoneDropdownOpen] = useState(false);
  const [nameDropdownOpen, setNameDropdownOpen] = useState(false);
  const [selectedCustomerMeta, setSelectedCustomerMeta] = useState<{
    name: string;
    phone: string;
    totalVisits: number;
    totalSpend: number;
    lastVisit?: string;
  } | null>(null);

  // Aggregate unified customers by unique phone number from customers, invoices & installments
  const customerDirectory = useMemo(() => {
    const map = new Map<string, {
      name: string;
      phone: string;
      totalVisits: number;
      totalSpend: number;
      lastVisit?: string;
    }>();

    // 1. Database customers
    (customers || []).forEach(c => {
      const cleanPhone = (c.phone || '').trim();
      const cleanName = (c.name || '').trim();
      if (!cleanPhone && !cleanName) return;
      const key = cleanPhone || cleanName.toLowerCase();
      map.set(key, {
        name: cleanName || 'Valued Customer',
        phone: cleanPhone,
        totalVisits: 0,
        totalSpend: 0,
        lastVisit: c.lastUpdated,
      });
    });

    // 2. Invoices (counts repeat visits & total spend)
    (invoices || []).forEach(inv => {
      const cleanPhone = (inv.customerPhone || '').trim();
      const cleanName = (inv.customerName || '').trim();
      if (!cleanPhone && !cleanName) return;
      const key = cleanPhone || cleanName.toLowerCase();
      const existing = map.get(key);
      if (existing) {
        existing.totalVisits += 1;
        existing.totalSpend += inv.total;
        if (cleanName && cleanName.toLowerCase() !== 'walk-in' && (!existing.name || existing.name === 'Valued Customer' || existing.name === 'Walk-in Customer')) {
          existing.name = cleanName;
        }
        if (!existing.lastVisit || inv.createdAt > existing.lastVisit) {
          existing.lastVisit = inv.createdAt;
        }
      } else {
        map.set(key, {
          name: cleanName || 'Customer',
          phone: cleanPhone,
          totalVisits: 1,
          totalSpend: inv.total,
          lastVisit: inv.createdAt,
        });
      }
    });

    // 3. Installment Accounts
    (installmentAccounts || []).forEach(acc => {
      const cleanPhone = (acc.customerPhone || '').trim();
      const cleanName = (acc.customerName || '').trim();
      if (!cleanPhone && !cleanName) return;
      const key = cleanPhone || cleanName.toLowerCase();
      const existing = map.get(key);
      if (existing) {
        if (cleanName && cleanName.toLowerCase() !== 'walk-in') {
          existing.name = cleanName;
        }
      } else {
        map.set(key, {
          name: cleanName || 'Customer',
          phone: cleanPhone,
          totalVisits: 1,
          totalSpend: acc.totalAmount || 0,
        });
      }
    });

    // 4. Returns & Refunds (Deducts refunded amount from customer total spending)
    (returnsExchanges || []).forEach(ret => {
      if (ret.deleted) return;
      let cleanPhone = (ret.customerPhone || '').trim();
      let cleanName = (ret.customerName || '').trim();

      // Look up linked invoice if customer phone/name is not set on return record
      if ((!cleanPhone || !cleanName) && ret.invoiceId) {
        const matchedInv = (invoices || []).find(i => i.id === ret.invoiceId);
        if (matchedInv) {
          if (!cleanPhone) cleanPhone = (matchedInv.customerPhone || '').trim();
          if (!cleanName) cleanName = (matchedInv.customerName || '').trim();
        }
      }

      if (!cleanPhone && !cleanName) return;
      const key = cleanPhone || cleanName.toLowerCase();
      const existing = map.get(key);

      let deductAmount = 0;
      if (ret.type === 'return') {
        deductAmount = ret.refundAmount || 0;
      } else if (ret.type === 'exchange') {
        if ((ret.differenceAmount || 0) < 0) {
          // Store refunded difference money to customer
          deductAmount = Math.abs(ret.differenceAmount || 0);
        } else if ((ret.differenceAmount || 0) > 0) {
          // Customer paid extra difference
          if (existing) {
            existing.totalSpend += (ret.differenceAmount || 0);
          }
        }
      }

      if (existing && deductAmount > 0) {
        existing.totalSpend = Math.max(0, existing.totalSpend - deductAmount);
      }
    });

    return Array.from(map.values()).filter(c => c.phone || (c.name && c.name.toLowerCase() !== 'walk-in'));
  }, [customers, invoices, installmentAccounts, returnsExchanges]);

  // Frequent customers (top customers sorted by visits)
  const frequentCustomers = useMemo(() => {
    return [...customerDirectory]
      .filter(c => c.totalVisits > 0 || c.phone)
      .sort((a, b) => b.totalVisits - a.totalVisits || b.totalSpend - a.totalSpend)
      .slice(0, 8);
  }, [customerDirectory]);

  // Phone autocomplete suggestions
  const phoneSuggestions = useMemo(() => {
    const query = customerPhone.trim();
    if (!query || query.length < 2) return [];
    return customerDirectory.filter(c => 
      (c.phone && c.phone.includes(query)) || (c.name && c.name.toLowerCase().includes(query.toLowerCase()))
    ).slice(0, 5);
  }, [customerDirectory, customerPhone]);

  // Name autocomplete suggestions
  const nameSuggestions = useMemo(() => {
    const query = customerName.trim();
    if (!query || query.length < 2) return [];
    return customerDirectory.filter(c => 
      c.name.toLowerCase().includes(query.toLowerCase()) || (c.phone && c.phone.includes(query))
    ).slice(0, 5);
  }, [customerDirectory, customerName]);

  // Filtered customer directory for search modal
  const filteredCustomerDirectory = useMemo(() => {
    const q = customerDirectorySearch.trim().toLowerCase();
    if (!q) return customerDirectory;
    return customerDirectory.filter(c => 
      c.name.toLowerCase().includes(q) || (c.phone && c.phone.includes(q))
    );
  }, [customerDirectory, customerDirectorySearch]);

  const handleSelectCustomer = (item: { name: string; phone: string; totalVisits: number; totalSpend: number; lastVisit?: string }) => {
    setCustomerPhone(item.phone);
    setCustomerName(item.name);
    setSelectedCustomerMeta(item);
    setPhoneDropdownOpen(false);
    setNameDropdownOpen(false);
  };

  const handlePhoneChange = (phone: string) => {
    setCustomerPhone(phone);
    setPhoneDropdownOpen(true);
    const clean = phone.trim();
    if (clean) {
      const match = customerDirectory.find(c => c.phone === clean);
      if (match) {
        if (!customerName || customerName.trim() === '' || customerName.toLowerCase() === 'walk-in') {
          setCustomerName(match.name);
        }
        setSelectedCustomerMeta(match);
      } else {
        setSelectedCustomerMeta(null);
      }
    } else {
      setSelectedCustomerMeta(null);
    }
  };

  const handleNameChange = (name: string) => {
    setCustomerName(name);
    setNameDropdownOpen(true);
  };

  const handleClearCustomer = () => {
    setCustomerPhone('');
    setCustomerName('');
    setSelectedCustomerMeta(null);
    setPhoneDropdownOpen(false);
    setNameDropdownOpen(false);
  };

  // Active Recognized Customer Meta (always synchronizes with net totalSpend after returns)
  const activeCustomerMeta = useMemo(() => {
    const cleanPhone = customerPhone.trim();
    const cleanName = customerName.trim().toLowerCase();
    if (!cleanPhone && !cleanName) return null;
    const match = customerDirectory.find(c => 
      (cleanPhone && c.phone === cleanPhone) || 
      (cleanName && cleanName !== 'walk-in' && cleanName !== 'walk-in customer' && c.name.toLowerCase() === cleanName)
    );
    return match || selectedCustomerMeta;
  }, [customerPhone, customerName, customerDirectory, selectedCustomerMeta]);

  // Credit Accounts state & live limit warning for Credit Sales
  const [creditAccounts, setCreditAccounts] = useState<sqlite.CreditAccount[]>([]);

  const loadCreditAccounts = useCallback(async () => {
    if (user?.businessId) {
      try {
        const accs = await sqlite.getCreditAccounts(user.businessId);
        setCreditAccounts(accs);
      } catch (e) {
        console.warn('Failed to load credit accounts in bills:', e);
      }
    }
  }, [user?.businessId]);

  useEffect(() => {
    loadCreditAccounts();
  }, [loadCreditAccounts]);

  const selectedCreditAccount = useMemo(() => {
    if (!customerName && !customerPhone) return null;
    const cleanName = customerName.trim().toLowerCase();
    const cleanPhone = customerPhone.trim();
    return creditAccounts.find(a => 
      (cleanPhone && a.customerPhone && a.customerPhone === cleanPhone) ||
      (cleanName && a.customerName && a.customerName.trim().toLowerCase() === cleanName)
    ) || null;
  }, [creditAccounts, customerName, customerPhone]);
  
  // Current item being selected/edited
  const [productPickerVisible, setProductPickerVisible] = useState(false);
  const [searchProduct, setSearchProduct] = useState('');
  const [selectedProduct, setSelectedProduct] = useState<sqlite.Product | null>(null);
  const [selectedQty, setSelectedQty] = useState('1');
  const [selectedPrice, setSelectedPrice] = useState('0');

  // Items added to the active invoice so far
  const [invoiceItems, setInvoiceItems] = useState<{
    productId: string;
    productName: string;
    price: number;
    purchasePrice?: number;
    quantity: number;
    total: number;
  }[]>([]);

  const [discountInput, setDiscountInput] = useState('0');
  const [isSavingBill, setIsSavingBill] = useState(false);

  // Filtered invoices history
  const filteredInvoices = useMemo(() => {
    return invoices.filter(inv => {
      const nameMatch = inv.customerName?.toLowerCase().includes(historySearch.toLowerCase());
      const phoneMatch = inv.customerPhone?.includes(historySearch);
      const idMatch = inv.id.toLowerCase().includes(historySearch.toLowerCase());
      return nameMatch || phoneMatch || idMatch;
    });
  }, [invoices, historySearch]);

  const loadCommissionStock = useCallback(async () => {
    if (categoryId === 'commission_shop' && user?.businessId) {
      try {
        const [lots, sett] = await Promise.all([
          commissionDb.getLots(user.businessId),
          commissionDb.getCommissionSettings(user.businessId),
        ]);
        setCommissionLots(lots);
        setCommissionMaundKg(sett.maundKg || 40);
        setMandiBardanaPerBagKg((sett.bardanaGramsPerBag ?? 2250) / 1000);
        setMandiPlasticPerBagKg((sett.plasticBardanaGramsPerBag ?? 1250) / 1000);
        setMandiMazdooriPerBagKg((sett.mazdooriGramsPerBag ?? 500) / 1000);
      } catch (e) {
        console.warn('Failed to load commission stock in POS:', e);
      }
    }
  }, [categoryId, user?.businessId]);

  useEffect(() => {
    loadCommissionStock();
  }, [loadCommissionStock]);

  // Filtered products list for product picker modal (merges Mandi Stock lots when in Commission Shop)
  const filteredProducts = useMemo(() => {
    const q = searchProduct.toLowerCase();
    let merged: any[] = products;
    if (categoryId === 'commission_shop') {
      const lotMap = new Map<string, { name: string; remainingGrams: number; ratePaisa: number }>();
      for (const lot of commissionLots) {
        if (lot.remainingGrams <= 0) continue;
        const key = lot.productName.trim().toLowerCase();
        const prev = lotMap.get(key) || {
          name: lot.productName,
          remainingGrams: 0,
          ratePaisa: lot.purchaseRatePaisa || 0,
        };
        prev.remainingGrams += lot.remainingGrams;
        if (lot.purchaseRatePaisa > 0) prev.ratePaisa = lot.purchaseRatePaisa;
        lotMap.set(key, prev);
      }
      const commissionProducts = Array.from(lotMap.entries()).map(([key, info]) => {
        const ratePerMan = Math.round(info.ratePaisa / 100);
        return {
          id: `clot_${key}`,
          name: info.name,
          price: ratePerMan,
          purchasePrice: ratePerMan,
          quantity: Number((info.remainingGrams / 1000).toFixed(2)),
          lowStockThreshold: 0,
          category: 'Mandi Stock',
          _isCommissionStock: true,
          _remainingGrams: info.remainingGrams,
        };
      });
      const commNames = new Set(commissionProducts.map((cp) => cp.name.trim().toLowerCase()));
      const regularNonDup = products.filter((p) => !commNames.has(p.name.trim().toLowerCase()));
      merged = [...commissionProducts, ...regularNonDup];
    }
    return merged.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.category && p.category.toLowerCase().includes(q))
    );
  }, [products, commissionLots, categoryId, searchProduct]);

  // Invoice calculations (includes profit for owner — hidden from cashiers)
  const invoiceTotals = useMemo(() => {
    const subtotal = invoiceItems.reduce((sum, item) => sum + item.total, 0);
    const discount = parseFloat(discountInput.replace(/,/g, '')) || 0;
    const baseAfterDiscount = Math.max(0, subtotal - discount);

    const scRaw = parseFloat(serviceChargeInput.replace(/,/g, '')) || 0;
    const serviceCharges = serviceChargeType === 'percentage'
      ? (baseAfterDiscount * scRaw) / 100
      : scRaw;

    const total = Math.max(0, baseAfterDiscount + serviceCharges);

    // Profit = sale price − purchase price, per item × qty (owner/manager view)
    let totalPurchaseCost = 0;
    for (const item of invoiceItems) {
      let pp = (typeof item.purchasePrice === 'number' && item.purchasePrice > 0)
        ? item.purchasePrice
        : 0;

      if (pp <= 0) {
        const dbProduct = products.find(p => 
          (p.id && item.productId && String(p.id).trim() === String(item.productId).trim()) ||
          (p.name && item.productName && p.name.trim().toLowerCase() === item.productName.trim().toLowerCase())
        );
        pp = getProductPurchasePrice(dbProduct);
      }
      totalPurchaseCost += pp * item.quantity;
    }
    const grossProfit = total - totalPurchaseCost;
    const profitMargin = totalPurchaseCost > 0 ? ((grossProfit / totalPurchaseCost) * 100) : null;

    return { subtotal, discount, serviceCharges, total, totalPurchaseCost, grossProfit, profitMargin };
  }, [invoiceItems, discountInput, serviceChargeInput, serviceChargeType, products]);

  // Credit Limit Warning Calculation
  const creditLimitWarning = useMemo(() => {
    if (billingPaymentType !== 'credit') return null;
    if (!selectedCreditAccount) return null;
    const limit = selectedCreditAccount.creditLimit || 0;
    if (limit <= 0) return null;
    const currentBal = selectedCreditAccount.balance || 0;
    const projectedBal = currentBal + invoiceTotals.total;
    if (projectedBal > limit) {
      return {
        limit,
        currentBal,
        projectedBal,
        exceededBy: projectedBal - limit,
      };
    }
    return null;
  }, [billingPaymentType, selectedCreditAccount, invoiceTotals.total]);

  // Return & Exchange calculations
  const selectedReturnItem = useMemo(() => {
    return returnItemsList.find(i => i.id === returnSelectedItemId) || null;
  }, [returnItemsList, returnSelectedItemId]);

  const selectedReplacementProduct = useMemo(() => {
    return products.find(p => p.id === returnReplacementProductId) || null;
  }, [products, returnReplacementProductId]);

  const returnCalculations = useMemo(() => {
    const q = parseInt(returnQty, 10) || 0;
    const itemPrice = selectedReturnItem ? selectedReturnItem.price : 0;
    const refundVal = q * itemPrice;

    if (returnType === 'return') {
      return {
        refundAmount: refundVal,
        differenceAmount: 0,
        customerPaysExtra: 0,
        storeRefunds: refundVal
      };
    }

    const repQ = parseInt(returnReplacementQty, 10) || 0;
    const repPrice = selectedReplacementProduct ? selectedReplacementProduct.price : 0;
    const replacementVal = repQ * repPrice;
    const diff = replacementVal - refundVal;

    return {
      refundAmount: diff < 0 ? Math.abs(diff) : 0,
      differenceAmount: diff,
      customerPaysExtra: diff > 0 ? diff : 0,
      storeRefunds: diff < 0 ? Math.abs(diff) : 0
    };
  }, [selectedReturnItem, returnQty, returnType, selectedReplacementProduct, returnReplacementQty]);

  // Process Return or Exchange
  const handleProcessReturnExchange = async () => {
    if (!selectedReturnItem) {
      Alert.alert('Selection Required', 'Please select an item to return or exchange.');
      return;
    }
    const q = parseInt(returnQty, 10);
    if (isNaN(q) || q <= 0) {
      Alert.alert('Invalid Quantity', 'Please enter a valid return quantity.');
      return;
    }
    if (q > selectedReturnItem.quantity) {
      Alert.alert('Quantity Exceeded', `Cannot return more than ${selectedReturnItem.quantity} units.`);
      return;
    }
    if (returnType === 'exchange') {
      if (!selectedReplacementProduct) {
        Alert.alert('Replacement Required', 'Please select a replacement product from inventory.');
        return;
      }
      const repQ = parseInt(returnReplacementQty, 10);
      if (isNaN(repQ) || repQ <= 0) {
        Alert.alert('Invalid Quantity', 'Please enter replacement product quantity.');
        return;
      }
      if (repQ > selectedReplacementProduct.quantity) {
        Alert.alert('Insufficient Stock', `Only ${selectedReplacementProduct.quantity} units of "${selectedReplacementProduct.name}" in stock.`);
        return;
      }
    }
    setProcessingReturn(true);
    try {
      const createdRecord = await createReturnExchange({
        invoiceId: returnInvoice?.id || undefined,
        customerName: returnInvoice?.customerName || customerName.trim() || 'Customer',
        customerPhone: returnInvoice?.customerPhone || customerPhone.trim() || '',
        type: returnType,
        originalProductId: selectedReturnItem.productId,
        originalProductName: selectedReturnItem.productName,
        quantity: q,
        refundAmount: returnCalculations.storeRefunds,
        replacementProductId: returnType === 'exchange' ? selectedReplacementProduct?.id : undefined,
        replacementProductName: returnType === 'exchange' ? selectedReplacementProduct?.name : undefined,
        replacementQuantity: returnType === 'exchange' ? parseInt(returnReplacementQty, 10) : undefined,
        differenceAmount: returnCalculations.differenceAmount,
        condition: returnCondition,
        reason: returnReason,
        notes: returnNotes.trim() || undefined,
      });

      setReturnSelectedItemId('');
      setReturnQty('1');
      setReturnReplacementProductId('');
      setReturnReplacementQty('1');
      setReturnNotes('');
      setReturnsSegment('history');

      // Open Voucher & Thermal Print Modal directly
      setSelectedReturnRecord(createdRecord);
      setReturnReceiptModalVisible(true);
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Failed to process return/exchange.');
    } finally {
      setProcessingReturn(false);
    }
  };

  // Open Receipt Details from History
  const { logVisit } = useRecentActivity();
  const handleOpenReceipt = async (invoice: sqlite.Invoice) => {
    try {
      const items = await sqlite.getInvoiceItems(invoice.id);
      setSelectedInvoice(invoice);
      setSelectedInvoiceItems(items);
      setReceiptVisible(true);
      logVisit({
        recordId: invoice.id,
        type: 'invoice',
        title: `Invoice #${invoice.id.substring(0, 8).toUpperCase()}`,
        subtitle: `${invoice.customerName || 'Walk-in'} · PKR ${invoice.total.toLocaleString('en-IN')}`,
        icon: 'receipt',
        color: '#10B981',
        route: '/bills',
      });
    } catch (err) {
      console.error(err);
      Alert.alert('Error', 'Failed to retrieve invoice items.');
    }
  };

  // Delete Invoice from History
  const handleDeleteInvoice = (id: string) => {
    const title = 'Delete Invoice';
    const message = 'Are you sure you want to cancel this invoice? Product stock quantities will be restored back to inventory.';

    if (Platform.OS === 'web') {
      const confirmed = window.confirm(`${title}\n\n${message}`);
      if (confirmed) {
        deleteInvoice(id)
          .then(() => alert('Invoice deleted and stock restored.'))
          .catch(err => {
            console.error(err);
            alert('Failed to delete invoice.');
          });
      }
      return;
    }

    Alert.alert(
      title,
      message,
      [
        { text: 'Cancel', style: 'cancel' },
        { 
          text: 'Restore Stock & Delete', 
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteInvoice(id);
              Alert.alert('Success', 'Invoice deleted and inventory stock restored.');
            } catch (err) {
              console.error(err);
              Alert.alert('Error', 'Failed to delete invoice.');
            }
          }
        }
      ]
    );
  };

  const handleShareSalesReport = async () => {
    if (filteredInvoices.length === 0) {
      Alert.alert('Empty Report', 'There are no sales records matching the current view to generate a report.');
      return;
    }
    try {
      await shareSalesReportPDF(user!, filteredInvoices);
    } catch (err: any) {
      Alert.alert('Report Error', err.message || 'Failed to compile or share sales report PDF.');
    }
  };

  // Add Item to active Invoice Form
  const handleAddProductToInvoice = () => {
    if (!selectedProduct) return;
    
    const qty = categoryId === 'commission_shop' ? parseFloat(selectedQty) : parseInt(selectedQty, 10);
    const price = parseFloat(selectedPrice);

    if (isNaN(qty) || qty <= 0) {
      Alert.alert(categoryId === 'commission_shop' ? 'Invalid Weight' : 'Invalid Quantity', 'Please enter a valid amount.');
      return;
    }

    const unitKg =
      categoryId === 'commission_shop'
        ? selectedWeightUnit === 'maund'
          ? commissionMaundKg
          : selectedWeightUnit === 'ton'
            ? 1000
            : 1
        : 1;
    const requestedGrams = Math.round(qty * unitKg * 1000);
    const prodAny = selectedProduct as any;

    if (categoryId === 'commission_shop' && prodAny._isCommissionStock) {
      if (requestedGrams > (prodAny._remainingGrams || 0)) {
        const availKg = ((prodAny._remainingGrams || 0) / 1000).toLocaleString('en-PK');
        Alert.alert(
          'Insufficient Stock',
          `Available stock for ${selectedProduct.name} is ${availKg} kg. Cannot sell ${(requestedGrams / 1000).toLocaleString('en-PK')} kg.`
        );
        return;
      }
    } else if (qty > selectedProduct.quantity) {
      Alert.alert(
        'Insufficient Stock',
        `You only have ${selectedProduct.quantity} units of this product in stock. You cannot sell ${qty} units.`
      );
      return;
    }

    if (isNaN(price) || price < 0) {
      Alert.alert('Invalid Price', 'Please enter a valid price.');
      return;
    }

    const unitLabel =
      categoryId === 'commission_shop'
        ? selectedWeightUnit === 'maund'
          ? 'Man'
          : selectedWeightUnit === 'ton'
            ? 'Ton'
            : 'Kg'
        : '';
    const displayName =
      categoryId === 'commission_shop'
        ? `${selectedProduct.name} (${qty} ${unitLabel})`
        : selectedProduct.name;

    // Check if product already exists in invoice items
    const existingIndex = invoiceItems.findIndex(item => String(item.productId) === String(selectedProduct.id));
    const itemTotal = price * qty;
    const purchaseCost = getProductPurchasePrice(selectedProduct);

    const newItemObj: any = {
      productId: String(selectedProduct.id),
      productName: displayName,
      price,
      purchasePrice: purchaseCost,
      quantity: qty,
      total: itemTotal,
      ...(prodAny._isCommissionStock
        ? { _commissionProductName: selectedProduct.name, _weightGrams: requestedGrams }
        : {}),
    };

    if (existingIndex > -1) {
      const updated = [...invoiceItems];
      updated[existingIndex] = newItemObj;
      setInvoiceItems(updated);
    } else {
      setInvoiceItems([...invoiceItems, newItemObj]);
    }

    // Reset picker states
    if (categoryId === 'commission_shop' && prodAny._isCommissionStock && !mandiKaantaKg.trim()) {
      setMandiKaantaKg(String(Number((requestedGrams / 1000).toFixed(2))));
    }
    setSelectedProduct(null);
    setSelectedQty('1');
    setSelectedPrice('0');
    setProductPickerVisible(false);
  };

  // Remove Item row from bill
  const handleRemoveItem = (index: number) => {
    const updated = [...invoiceItems];
    updated.splice(index, 1);
    setInvoiceItems(updated);
  };

  // Select Product from Modal
  const handleSelectProduct = (product: sqlite.Product) => {
    setSelectedProduct(product);
    const prodAny = product as any;
    if (categoryId === 'commission_shop') {
      setSelectedWeightUnit(prodAny._isCommissionStock ? 'maund' : 'kg');
    }
    setSelectedPrice(product.price.toString());
    setSelectedQty('1');
  };

  // Add Manual Additional Product directly to bill
  const handleAddCustomItem = () => {
    const trimmedName = customItemName.trim();
    const priceNum = parseFloat(customItemPrice.replace(/,/g, ''));
    const qtyNum = parseInt(customItemQty, 10) || 1;

    if (!trimmedName) {
      Alert.alert('Item Name Required', 'Please enter a name for the custom additional item.');
      return;
    }
    if (isNaN(priceNum) || priceNum < 0) {
      Alert.alert('Invalid Price', 'Please enter a valid price for this item.');
      return;
    }

    const newItem = {
      productId: 'custom_' + Date.now().toString(36) + Math.random().toString(36).substring(2, 6),
      productName: trimmedName,
      price: priceNum,
      purchasePrice: 0,
      quantity: qtyNum > 0 ? qtyNum : 1,
      total: (qtyNum > 0 ? qtyNum : 1) * priceNum,
    };

    setInvoiceItems([...invoiceItems, newItem]);
    setCustomItemName('');
    setCustomItemPrice('');
    setCustomItemQty('1');
  };

  // Save the invoice to SQLite database
  const handleSaveInvoice = async () => {
    if (invoiceItems.length === 0) {
      Alert.alert('Empty Bill', 'Please add at least one product to the invoice.');
      return;
    }

    if (customerName.trim()) {
      const nameVal = validateCustomerName(customerName);
      if (!nameVal.isValid) {
        Alert.alert('Invalid Customer Name', nameVal.error || 'Name cannot contain numbers.');
        return;
      }
    }

    if (billingPaymentType === 'credit') {
      if (!customerName.trim()) {
        Alert.alert('Customer Name Required', 'Credit / Udhar bill issue karne ke liye customer ka naam zaroori hai.');
        return;
      }
      if (customerName.trim().toLowerCase() === 'walk-in' || customerName.trim().toLowerCase() === 'walk-in customer') {
        Alert.alert('Invalid Customer', 'Walk-in customer ko credit / udhar par sale nahi di ja sakti. Asal customer ka naam enter karein.');
        return;
      }
    }

    let finalCustomerPhone = customerPhone.trim();
    if (customerPhone.trim()) {
      const phoneVal = validateCustomerPhone(customerPhone, invoiceCountryCode);
      if (!phoneVal.isValid) {
        Alert.alert('Invalid Customer Phone', phoneVal.error || 'Please enter a valid phone number.');
        return;
      }
      finalCustomerPhone = phoneVal.fullPhone;
    }

    // Final stock validation check
    for (const item of invoiceItems as any[]) {
      if (item.productId && item.productId.startsWith('custom_')) {
        continue; // Manual custom items do not require stock deduction from database
      }
      if (item.productId && item.productId.startsWith('clot_')) {
        const commName = String(item._commissionProductName || '').trim().toLowerCase();
        const availGrams = commissionLots
          .filter((l) => l.remainingGrams > 0 && l.productName.trim().toLowerCase() === commName)
          .reduce((sum, l) => sum + l.remainingGrams, 0);
        if ((item._weightGrams || 0) > availGrams) {
          Alert.alert(
            'Insufficient Stock',
            `Available stock for "${item.productName}" is ${(availGrams / 1000).toLocaleString('en-PK')} kg.`
          );
          return;
        }
        continue;
      }
      const dbProduct = products.find(p => p.id === item.productId);
      if (!dbProduct) {
        Alert.alert('Product Error', `Product "${item.productName}" was not found in database.`);
        return;
      }
      if (item.quantity > dbProduct.quantity) {
        Alert.alert(
          'Insufficient Stock',
          `Cannot create invoice. You only have ${dbProduct.quantity} units of "${item.productName}" in stock but entered ${item.quantity}.`
        );
        return;
      }
    }

    const executeInvoiceCreation = async () => {
      setIsSavingBill(true);
      try {
        const targetCustomerName = customerName.trim();
        const targetCustomerPhone = finalCustomerPhone;
        const targetPaymentType = billingPaymentType;

        const itemsPayload = invoiceItems.map(item => ({
          productId: item.productId,
          productName: item.productName,
          price: item.price,
          quantity: item.quantity,
          total: item.total
        }));

        const newInvoiceId = await createInvoice(
          targetCustomerName,
          targetCustomerPhone,
          invoiceTotals.subtotal,
          invoiceTotals.discount,
          invoiceTotals.total,
          itemsPayload,
          invoiceTotals.serviceCharges,
          targetPaymentType
        );

        const now = new Date().toISOString();
        let updatedKhataBalance: number | undefined = undefined;

        // Deduct Mandi Stock (commission_lots) FIFO when Commission Shop items are sold from POS
        if (categoryId === 'commission_shop' && user?.businessId) {
          try {
            const currentLots = await commissionDb.getLots(user.businessId);
            for (const invItem of invoiceItems as any[]) {
              if (invItem._commissionProductName && invItem._weightGrams > 0) {
                let toDeduct = invItem._weightGrams;
                const matchingLots = currentLots.filter(
                  (l) =>
                    l.remainingGrams > 0 &&
                    l.productName.trim().toLowerCase() === String(invItem._commissionProductName).trim().toLowerCase()
                );
                for (const lot of matchingLots) {
                  if (toDeduct <= 0) break;
                  const take = Math.min(lot.remainingGrams, toDeduct);
                  await commissionDb.recordLotAdjustment(user.businessId, {
                    lotId: lot.id,
                    adjustmentType: 'adjustment',
                    gramsDelta: -take,
                    reason: `POS Sale #${newInvoiceId.toUpperCase()}`,
                    createdBy: user.id || 'pos',
                  });
                  toDeduct -= take;
                }
              }
            }
            loadCommissionStock();
          } catch (stockErr) {
            console.warn('Failed to deduct commission lot stock from POS:', stockErr);
          }
        }

        // If Credit Sale: automatically record in Customer Credit Ledger
        if (targetPaymentType === 'credit' && user?.businessId) {
          try {
            const businessId = user.businessId;
            const paidNowNum =
              categoryId === 'commission_shop'
                ? Math.min(invoiceTotals.total, Math.max(0, parseFloat(creditPaidNow || '0') || 0))
                : 0;
            const creditRemainingNum = Math.max(0, invoiceTotals.total - paidNowNum);

            const existingAccounts = await sqlite.getCreditAccounts(businessId);
            let targetAccount = existingAccounts.find(
              a => a.customerName.trim().toLowerCase() === targetCustomerName.toLowerCase() ||
                   (targetCustomerPhone && a.customerPhone === targetCustomerPhone)
            );

            if (!targetAccount) {
              const custId = 'cust_' + Math.random().toString(36).substring(2, 9) + Date.now().toString(36);
              await sqlite.upsertCustomer({
                id: custId,
                businessId,
                name: targetCustomerName,
                phone: targetCustomerPhone,
                synced: 0,
                lastUpdated: now,
              });
              const accountId = 'crd_' + Math.random().toString(36).substring(2, 9) + Date.now().toString(36);
              targetAccount = {
                id: accountId,
                businessId,
                customerId: custId,
                customerName: targetCustomerName,
                customerPhone: targetCustomerPhone,
                totalDebit: 0,
                totalCredit: 0,
                balance: 0,
                lastTransactionAt: now,
                synced: 0,
                lastUpdated: now,
              };
              await sqlite.upsertCreditAccount(targetAccount);
            }

            if (creditRemainingNum > 0) {
              const tx: sqlite.CreditTransaction = {
                id: 'crd_' + Math.random().toString(36).substring(2, 11) + Date.now().toString(36),
                accountId: targetAccount.id,
                businessId,
                type: 'debit',
                amount: creditRemainingNum,
                description: `Credit Sale · Invoice #${newInvoiceId.toUpperCase()} (${invoiceItems.length} items${paidNowNum > 0 ? `, Paid PKR ${paidNowNum}` : ''})`,
                createdAt: now,
                createdBy: user.id,
              };
              await sqlite.addCreditTransaction(tx, targetAccount);
            }
            updatedKhataBalance = (targetAccount.balance || 0) + creditRemainingNum;
            loadCreditAccounts();

            if (categoryId === 'commission_shop') {
              const summary = invoiceItems
                .map((it) => `${it.productName}`)
                .join(', ');
              await commissionDb.recordPosCreditSaleToKhata(businessId, {
                customerName: targetCustomerName,
                customerPhone: targetCustomerPhone,
                invoiceId: newInvoiceId,
                amountPaisa: toPaisa(invoiceTotals.total),
                itemsSummary: summary || `${invoiceItems.length} items`,
                createdBy: user.id,
              });
              if (paidNowNum > 0) {
                const matched = await commissionDb.searchParties(businessId, targetCustomerPhone || targetCustomerName);
                if (matched[0]) {
                  await commissionDb.recordPayment(businessId, {
                    paymentDate: new Date().toISOString().split('T')[0],
                    partyId: matched[0].id,
                    direction: 'received',
                    amountPaisa: toPaisa(paidNowNum),
                    paymentMethod: 'cash',
                    notes: `Cash received on Credit Bill #${newInvoiceId.toUpperCase()}`,
                    createdBy: user.id,
                  });
                }
              }
            }
            setCreditPaidNow('0');
          } catch (credErr) {
            console.warn('Failed to auto-log credit sale:', credErr);
          }
        } else if (categoryId === 'commission_shop' && (targetCustomerName.trim() || targetCustomerPhone.trim())) {
          // Even on Cash sale, ensure customer is saved in Khata parties so future credit bills link automatically
          try {
            const bizId = user?.businessId || 'local_business';
            const existing = await commissionDb.searchParties(bizId, targetCustomerPhone.trim() || targetCustomerName.trim());
            if (existing.length === 0 && targetCustomerName.trim()) {
              await commissionDb.upsertParty(bizId, {
                name: targetCustomerName.trim(),
                phone: targetCustomerPhone.trim(),
                role: 'buyer',
                openingBalancePaisa: 0,
              });
            }
          } catch {}
        }

        const mandiKaantaVal = parseFloat(mandiKaantaKg || '0') || 0;
        const mandiBardanaVal = parseFloat(mandiBardanaKg || '0') || 0;
        const mandiMazdooriVal = parseFloat(mandiMazdooriKg || '0') || 0;
        const mandiKaatVal = parseFloat(mandiKaatKg || '0') || 0;
        const mandiBaqayaVal = Math.max(0, Number((mandiKaantaVal - mandiBardanaVal - mandiMazdooriVal - mandiKaatVal).toFixed(2)));
        const saafiManVal = Math.floor(mandiBaqayaVal / (commissionMaundKg || 40));
        const saafiRemKgVal = Number((mandiBaqayaVal % (commissionMaundKg || 40)).toFixed(2));
        const paidNowForSlip =
          categoryId === 'commission_shop' && targetPaymentType === 'credit'
            ? Math.min(invoiceTotals.total, Math.max(0, parseFloat(creditPaidNow || '0') || 0))
            : targetPaymentType === 'credit'
              ? 0
              : invoiceTotals.total;
        const remainingForSlip = Math.max(0, invoiceTotals.total - paidNowForSlip);

        const mockInvoice: sqlite.Invoice = {
          id: newInvoiceId,
          userId: user?.id || 'temp',
          businessId: user?.businessId || 'temp',
          createdBy: user?.id || 'temp',
          customerName: targetCustomerName,
          customerPhone: targetCustomerPhone,
          subtotal: invoiceTotals.subtotal,
          discount: invoiceTotals.discount,
          serviceCharges: invoiceTotals.serviceCharges,
          total: invoiceTotals.total,
          paymentMethod: targetPaymentType,
          customerBalance: updatedKhataBalance,
          createdAt: now,
          lastUpdated: now,
          ...(categoryId === 'commission_shop'
            ? {
                mandiDetails: {
                  serialNumber: mandiSerialNo.trim() || undefined,
                  bags: parseInt(mandiBags || '0', 10) || 0,
                  bagType: mandiBagType,
                  kaantaKg: mandiKaantaVal,
                  bardanaKg: mandiBardanaVal,
                  mazdooriKg: mandiMazdooriVal,
                  kaatKg: mandiKaatVal,
                  baqayaKg: mandiBaqayaVal,
                  saafiStr: `${saafiManVal} Man ${saafiRemKgVal} Kg`,
                  paidNow: paidNowForSlip,
                  remainingToKhata: remainingForSlip,
                },
              }
            : {}),
        } as any;

        const mockItems: sqlite.InvoiceItem[] = invoiceItems.map((item, idx) => ({
          id: `item_${idx}`,
          invoiceId: newInvoiceId,
          productId: item.productId,
          productName: item.productName,
          price: item.price,
          quantity: item.quantity,
          total: item.total
        }));

        // Reset bill inputs
        setInvoiceItems([]);
        setCustomerName('');
        setCustomerPhone('');
        setDiscountInput('0');
        setServiceChargeInput('');
        setCustomItemName('');
        setCustomItemPrice('');
        setCustomItemQty('1');
        setBillingPaymentType('cash');
        setMandiSerialNo('');
        setMandiBags('');
        setMandiKaantaKg('');
        setMandiBardanaKg('0');
        setMandiMazdooriKg('0');
        setMandiKaatKg('0');
        
        // Navigate to History Tab
        setActiveTab('history');

        // Trigger preview popup
        setSelectedInvoice(mockInvoice);
        setSelectedInvoiceItems(mockItems);
        setReceiptVisible(true);

      } catch (e: any) {
        Alert.alert('Failed to Save Invoice', e.message || 'SQLite transaction failed.');
      } finally {
        setIsSavingBill(false);
      }
    };

    // Credit Limit check before finalizing credit sale
    if (creditLimitWarning) {
      const msg = `Customer credit limit is PKR ${creditLimitWarning.limit.toLocaleString('en-IN')}.\nCurrent balance: PKR ${creditLimitWarning.currentBal.toLocaleString('en-IN')}.\nThis bill: PKR ${invoiceTotals.total.toLocaleString('en-IN')}.\nTotal after bill: PKR ${creditLimitWarning.projectedBal.toLocaleString('en-IN')}.\n\nLimit will be exceeded by PKR ${creditLimitWarning.exceededBy.toLocaleString('en-IN')}. Do you want to authorize this credit sale?`;
      
      if (Platform.OS === 'web') {
        const confirmed = window.confirm(`CREDIT LIMIT EXCEEDED!\n\n${msg}`);
        if (confirmed) {
          executeInvoiceCreation();
        }
        return;
      }

      Alert.alert(
        'Credit Limit Exceeded',
        msg,
        [
          { text: 'Cancel / Review', style: 'cancel' },
          { text: 'Authorize Credit Sale', style: 'destructive', onPress: executeInvoiceCreation }
        ]
      );
      return;
    }

    executeInvoiceCreation();
  };

  const handleSaveInstallmentPlan = async () => {
    if (!instCustomer.trim() || !instPhone.trim() || !instProduct.trim()) {
      Alert.alert('Validation Error', 'Customer name, phone, and product name are required.');
      return;
    }
    const nameVal = validateCustomerName(instCustomer);
    if (!nameVal.isValid) {
      Alert.alert('Invalid Customer Name', nameVal.error || 'Name cannot contain numbers.');
      return;
    }
    const phoneVal = validateCustomerPhone(instPhone, instCountryCode);
    if (!phoneVal.isValid) {
      Alert.alert('Invalid Customer Phone', phoneVal.error || 'Please enter a valid phone number.');
      return;
    }
    const total = parseFloat(instPrincipal);
    if (isNaN(total) || total <= 0) {
      Alert.alert('Validation Error', 'Please enter a valid total amount.');
      return;
    }
    const down = parseFloat(instDownPayment) || 0;
    if (down >= total) {
      Alert.alert('Validation Error', 'Down payment cannot be greater than or equal to total amount.');
      return;
    }
    const tenure = parseInt(instTenure);
    if (isNaN(tenure) || tenure <= 0) {
      Alert.alert('Validation Error', 'Please enter a valid tenure in months.');
      return;
    }
    const rate = parseFloat(instInterest) || 0;

    setIsSavingPlan(true);
    try {
      await addInstallmentAccount(
        instCustomer.trim(),
        phoneVal.fullPhone,
        instProduct.trim(),
        total,
        down,
        tenure,
        rate
      );
      Alert.alert('Success', 'Installment plan registered successfully.');
      setInstCustomer('');
      setInstPhone('');
      setInstProduct('');
      setInstPrincipal('');
      setInstDownPayment('');
      setInstTenure('12');
      setInstInterest('0');
    } catch (err: any) {
      console.error(err);
      Alert.alert('Error', err.message || 'Failed to register installment account.');
    } finally {
      setIsSavingPlan(false);
    }
  };

  const handleOpenPayments = async (account: sqlite.InstallmentAccount) => {
    setSelectedAccount(account);
    try {
      const logs = await sqlite.getInstallmentPayments(account.id);
      setPaymentHistory(logs);
      setPayAmount(account.monthlyEMI.toString());
      setPayNotes(`Installment Payment - ${new Date().toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })}`);
      setShowPaymentModal(true);
    } catch (err) {
      console.error(err);
      Alert.alert('Error', 'Failed to retrieve payment logs.');
    }
  };

  const handleLogPayment = async () => {
    if (!selectedAccount) return;
    const amount = parseFloat(payAmount);
    if (isNaN(amount) || amount <= 0) {
      Alert.alert('Validation Error', 'Please enter a valid payment amount.');
      return;
    }
    setLoggingPayment(true);
    try {
      await payInstallment(selectedAccount.id, amount, payNotes.trim() || 'Log Payment');
      Alert.alert('Success', 'Installment payment recorded.');
      const newRem = Math.max(0, selectedAccount.remainingAmount - amount);
      setSelectedAccount({
        ...selectedAccount,
        remainingAmount: newRem,
        status: newRem <= 0 ? 'completed' : 'active'
      });
      const logs = await sqlite.getInstallmentPayments(selectedAccount.id);
      setPaymentHistory(logs);
      setPayAmount('');
      setPayNotes('');
      setShowPaymentModal(false);
    } catch (err: any) {
      console.error(err);
      Alert.alert('Error', err.message || 'Failed to log payment.');
    } finally {
      setLoggingPayment(false);
    }
  };

  const handleDeletePlan = (id: string) => {
    const title = 'Delete Plan';
    const message = 'Are you sure you want to cancel this installment plan?';

    if (Platform.OS === 'web') {
      const confirmed = window.confirm(`${title}\n\n${message}`);
      if (confirmed) {
        deleteInstallmentAccount(id)
          .then(() => {
            setShowPaymentModal(false);
            alert('Installment plan cancelled.');
          })
          .catch(err => {
            console.error(err);
            alert('Failed to delete plan.');
          });
      }
      return;
    }

    Alert.alert(
      title,
      message,
      [
        { text: 'Cancel', style: 'cancel' },
        { 
          text: 'Delete', 
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteInstallmentAccount(id);
              setShowPaymentModal(false);
              Alert.alert('Success', 'Installment plan cancelled.');
            } catch (err) {
              console.error(err);
              Alert.alert('Error', 'Failed to delete plan.');
            }
          }
        }
      ]
    );
  };

  return (
    <ScreenWrapper title="POS / Billing">
      {/* Top Tab Selector — tabs are role-gated */}
      <View style={[styles.tabBar, { backgroundColor: theme.backgroundElement }]}>
        {/* History: hidden for cashiers */}
        {hasReportsAccess && (
          <TouchableOpacity 
            style={[styles.tab, activeTab === 'history' && { borderBottomColor: theme.primary }]}
            onPress={() => setActiveTab('history')}
          >
            <Text style={[styles.tabText, { color: activeTab === 'history' ? theme.primary : theme.textSecondary }]}>
              Invoice History
            </Text>
          </TouchableOpacity>
        )}
        
        <TouchableOpacity 
          style={[styles.tab, activeTab === 'create' && { borderBottomColor: theme.primary }]}
          onPress={() => setActiveTab('create')}
        >
          <Text style={[styles.tabText, { color: activeTab === 'create' ? theme.primary : theme.textSecondary }]}>
            {isCashier ? 'POS Billing' : 'Create Bill'}
          </Text>
        </TouchableOpacity>

        {categoryId === 'commission_shop' && (
          <TouchableOpacity
            style={styles.tab}
            onPress={() => router.push('/commission' as any)}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
              <Ionicons name="document-text-outline" size={14} color={theme.primary} />
              <Text style={[styles.tabText, { color: theme.primary }]}>
                Parchi / Sale
              </Text>
            </View>
          </TouchableOpacity>
        )}

        {/* Customer Directory: Full Screen Tab */}
        <TouchableOpacity 
          style={[styles.tab, activeTab === 'customers' && { borderBottomColor: theme.primary }]}
          onPress={() => setActiveTab('customers')}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text style={[styles.tabText, { color: activeTab === 'customers' ? theme.primary : theme.textSecondary }]}>
              Customer Directory
            </Text>
            {customerDirectory.length > 0 && (
              <View style={{
                backgroundColor: activeTab === 'customers' ? theme.primary + '20' : theme.border,
                paddingHorizontal: 6,
                paddingVertical: 1,
                borderRadius: 10,
              }}>
                <Text style={{ fontSize: 11, fontWeight: '700', color: activeTab === 'customers' ? theme.primary : theme.textSecondary }}>
                  {customerDirectory.length}
                </Text>
              </View>
            )}
          </View>
        </TouchableOpacity>

        {/* Installments: only owners and managers */}
        {hasReportsAccess && (
          <TouchableOpacity 
            style={[styles.tab, activeTab === 'installments' && { borderBottomColor: theme.primary }]}
            onPress={() => setActiveTab('installments')}
          >
            <Text style={[styles.tabText, { color: activeTab === 'installments' ? theme.primary : theme.textSecondary }]}>
              Installment Finance
            </Text>
          </TouchableOpacity>
        )}
      </View>

      {/* ==========================================
          TAB 1: INVOICE HISTORY LAYOUT
          ========================================== */}
      {activeTab === 'history' && (
        <View style={styles.tabContent}>
          {/* Search invoices */}
          <View style={[styles.searchWrapper, { backgroundColor: theme.backgroundElement, flexDirection: 'row', gap: 12, alignItems: 'center' }]}>
            <View style={[styles.searchInputRow, { backgroundColor: theme.background, borderColor: theme.border, flex: 1 }]}>
              <Ionicons name="search" size={20} color={theme.textSecondary} />
              <Input
                placeholder="Search history by name, phone or ID..."
                value={historySearch}
                onChangeText={setHistorySearch}
                style={styles.searchInput}
                containerStyle={styles.searchInputContainer}
              />
              {historySearch ? (
                <TouchableOpacity onPress={() => setHistorySearch('')}>
                  <Ionicons name="close-circle" size={18} color={theme.textSecondary} />
                </TouchableOpacity>
              ) : null}
            </View>
            <TouchableOpacity 
              onPress={handleShareSalesReport}
              style={{ padding: 12, borderRadius: 12, backgroundColor: theme.primaryLight, borderWidth: 1, borderColor: theme.border }}
              activeOpacity={0.7}
            >
              <Ionicons name="download-outline" size={20} color={theme.primary} />
            </TouchableOpacity>
          </View>

          {/* History List */}
          <FlatList
            data={filteredInvoices}
            keyExtractor={item => item.id}
            contentContainerStyle={styles.listContent}
            ListEmptyComponent={
              <View style={styles.emptyState}>
                <Ionicons name="receipt-outline" size={60} color={theme.textSecondary + '60'} />
                <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
                  {historySearch ? 'No matching invoices found.' : 'No invoices generated yet. Toggle "Create Bill" to issue your first invoice.'}
                </Text>
              </View>
            }
            renderItem={({ item }) => {
              const formattedDate = new Date(item.createdAt).toLocaleDateString('en-IN', {
                day: 'numeric',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit'
              });
              return (
                <Card style={styles.invoiceCard}>
                  <TouchableOpacity 
                    style={styles.invoiceInfo} 
                    onPress={() => handleOpenReceipt(item)}
                    activeOpacity={0.7}
                  >
                    <View style={styles.invoiceTitleRow}>
                      <Text style={[styles.invoiceId, { color: theme.text }]}>
                        #{item.id.toUpperCase()}
                      </Text>
                      <Text style={[styles.invoiceDate, { color: theme.textSecondary }]}>
                        {formattedDate}
                      </Text>
                    </View>
                    
                    <Text style={[styles.customerText, { color: theme.textSecondary }]}>
                      Cust: {item.customerName || 'Walk-in Customer'} 
                      {item.customerPhone ? ` (${item.customerPhone})` : ''}
                    </Text>
                    
                    <Text style={[styles.invoiceAmount, { color: theme.primary }]}>
                      Total: PKR {item.total.toFixed(2)}
                    </Text>
                  </TouchableOpacity>

                  <View style={styles.invoiceActions}>
                    <TouchableOpacity 
                      style={[styles.invoiceActionBtn, { backgroundColor: theme.primaryLight }]}
                      onPress={() => handleOpenReceipt(item)}
                    >
                      <Ionicons name="print-outline" size={18} color={theme.primary} />
                    </TouchableOpacity>
                    {user?.role !== 'cashier' && (
                      <TouchableOpacity 
                        style={[styles.invoiceActionBtn, { backgroundColor: theme.danger + '15' }]}
                        onPress={() => handleDeleteInvoice(item.id)}
                      >
                        <Ionicons name="trash-outline" size={18} color={theme.danger} />
                      </TouchableOpacity>
                    )}
                  </View>
                </Card>
              );
            }}
          />
        </View>
      )}

      {/* ==========================================
          TAB 2: CREATE INVOICE FORM LAYOUT
          ========================================== */}
      {activeTab === 'create' && (
        <ScrollView style={styles.tabContent} contentContainerStyle={styles.formScrollContainer} keyboardShouldPersistTaps="handled">
          <Card style={styles.formCard}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <View>
                <Text style={[styles.sectionTitle, { color: theme.text, marginTop: 0, marginBottom: 2 }]}>
                  Customer Details
                </Text>
                <Text style={{ fontSize: 11, color: theme.textSecondary, fontWeight: '500' }}>
                  Mobile Number is used as unique customer key · Auto-fills regular customers
                </Text>
              </View>

              {(customerName || customerPhone) ? (
                <TouchableOpacity
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 4,
                    backgroundColor: theme.backgroundElement,
                    paddingHorizontal: 10,
                    paddingVertical: 5,
                    borderRadius: 12,
                    borderWidth: 1,
                    borderColor: theme.border,
                  }}
                  onPress={handleClearCustomer}
                >
                  <Ionicons name="close-circle-outline" size={14} color={theme.danger} />
                  <Text style={{ fontSize: 11, fontWeight: '700', color: theme.danger }}>
                    Walk-in / Clear
                  </Text>
                </TouchableOpacity>
              ) : null}
            </View>

            {/* Frequent / Repeat Customers Quick Chips Bar */}
            {frequentCustomers.length > 0 && (
              <View style={{ marginBottom: 12 }}>
                <Text style={{ fontSize: 10.5, fontWeight: '800', color: theme.textSecondary, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6 }}>
                  Quick Regular Customers (1-Tap Select)
                </Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingBottom: 2 }}>
                  {frequentCustomers.map((cust, cIdx) => {
                    const isSelected = cust.phone && customerPhone === cust.phone;
                    return (
                      <TouchableOpacity
                        key={cust.phone || cIdx}
                        onPress={() => handleSelectCustomer(cust)}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 6,
                          backgroundColor: isSelected ? theme.primary : theme.backgroundElement,
                          borderWidth: 1,
                          borderColor: isSelected ? theme.primary : theme.border,
                          paddingHorizontal: 10,
                          paddingVertical: 6,
                          borderRadius: 20,
                        }}
                      >
                        <Ionicons
                          name="person"
                          size={12}
                          color={isSelected ? '#FFFFFF' : theme.primary}
                        />
                        <Text style={{
                          fontSize: 11.5,
                          fontWeight: '700',
                          color: isSelected ? '#FFFFFF' : theme.text,
                        }}>
                          {cust.name}
                        </Text>
                        {cust.phone ? (
                          <Text style={{
                            fontSize: 10,
                            fontWeight: '600',
                            color: isSelected ? '#E0E7FF' : theme.textSecondary,
                          }}>
                            ({cust.phone.slice(-4)})
                          </Text>
                        ) : null}
                        {cust.totalVisits > 0 && (
                          <View style={{
                            backgroundColor: isSelected ? 'rgba(255,255,255,0.25)' : '#DCFCE7',
                            paddingHorizontal: 5,
                            paddingVertical: 1,
                            borderRadius: 8,
                          }}>
                            <Text style={{
                              fontSize: 9.5,
                              fontWeight: '800',
                              color: isSelected ? '#FFFFFF' : '#16A34A',
                            }}>
                              {cust.totalVisits} {cust.totalVisits === 1 ? 'bill' : 'bills'}
                            </Text>
                          </View>
                        )}
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </View>
            )}

            {/* Identified Repeat Customer Info Badge */}
            {activeCustomerMeta && (
              <View style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                backgroundColor: '#ECFDF5',
                borderWidth: 1,
                borderColor: '#A7F3D0',
                borderRadius: 12,
                paddingHorizontal: 12,
                paddingVertical: 8,
                marginBottom: 12,
              }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                  <Ionicons name="checkmark-circle" size={18} color="#059669" />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 12, fontWeight: '800', color: '#065F46' }}>
                      Recognized Customer: {activeCustomerMeta.name}
                    </Text>
                    <Text style={{ fontSize: 10.5, color: '#047857' }}>
                      Mobile: {activeCustomerMeta.phone || 'N/A'} · {activeCustomerMeta.totalVisits} Total Bills · PKR {activeCustomerMeta.totalSpend.toLocaleString('en-IN')} Spent
                    </Text>
                  </View>
                </View>
                <TouchableOpacity onPress={handleClearCustomer}>
                  <Ionicons name="close-circle" size={16} color="#059669" />
                </TouchableOpacity>
              </View>
            )}

            {/* Inputs: Customer Name & Customer Phone with live suggestions */}
            <View style={styles.rowInputs}>
              <View style={styles.halfInput}>
                <CustomerPhoneInput
                  label="Customer Phone (Primary Key)"
                  value={customerPhone}
                  onChangeText={handlePhoneChange}
                  selectedCountryCode={invoiceCountryCode}
                  onCountryCodeChange={setInvoiceCountryCode}
                />
                {/* Phone Dropdown Suggestions */}
                {phoneDropdownOpen && phoneSuggestions.length > 0 && (
                  <View style={{
                    backgroundColor: theme.backgroundElement,
                    borderRadius: 10,
                    borderWidth: 1,
                    borderColor: theme.border,
                    marginTop: 4,
                    padding: 4,
                    shadowColor: '#000',
                    shadowOffset: { width: 0, height: 2 },
                    shadowOpacity: 0.1,
                    shadowRadius: 4,
                    elevation: 3,
                  }}>
                    <Text style={{ fontSize: 9.5, fontWeight: '700', color: theme.textSecondary, paddingHorizontal: 6, paddingVertical: 2 }}>
                      MATCHING REGISTERED CUSTOMERS
                    </Text>
                    {phoneSuggestions.map((item, sIdx) => (
                      <TouchableOpacity
                        key={item.phone || sIdx}
                        onPress={() => handleSelectCustomer(item)}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          paddingHorizontal: 8,
                          paddingVertical: 7,
                          borderBottomWidth: sIdx < phoneSuggestions.length - 1 ? 1 : 0,
                          borderBottomColor: theme.border + '50',
                        }}
                      >
                        <View>
                          <Text style={{ fontSize: 12, fontWeight: '700', color: theme.text }}>
                            {item.name}
                          </Text>
                          <Text style={{ fontSize: 10.5, color: theme.primary, fontWeight: '600' }}>
                            {item.phone}
                          </Text>
                        </View>
                        <View style={{ alignItems: 'flex-end' }}>
                          <View style={{ backgroundColor: '#DCFCE7', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 }}>
                            <Text style={{ fontSize: 9.5, fontWeight: '800', color: '#16A34A' }}>
                              {item.totalVisits} Bills
                            </Text>
                          </View>
                        </View>
                      </TouchableOpacity>
                    ))}
                  </View>
                )}
              </View>

              <View style={styles.halfInput}>
                <CustomerNameInput
                  label="Customer Name"
                  placeholder="e.g. John Doe"
                  value={customerName}
                  onChangeText={handleNameChange}
                />
                {/* Name Dropdown Suggestions */}
                {nameDropdownOpen && nameSuggestions.length > 0 && (
                  <View style={{
                    backgroundColor: theme.backgroundElement,
                    borderRadius: 10,
                    borderWidth: 1,
                    borderColor: theme.border,
                    marginTop: 4,
                    padding: 4,
                    shadowColor: '#000',
                    shadowOffset: { width: 0, height: 2 },
                    shadowOpacity: 0.1,
                    shadowRadius: 4,
                    elevation: 3,
                  }}>
                    <Text style={{ fontSize: 9.5, fontWeight: '700', color: theme.textSecondary, paddingHorizontal: 6, paddingVertical: 2 }}>
                      EXISTING CUSTOMERS WITH SIMILAR NAME
                    </Text>
                    {nameSuggestions.map((item, sIdx) => (
                      <TouchableOpacity
                        key={item.phone || sIdx}
                        onPress={() => handleSelectCustomer(item)}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          paddingHorizontal: 8,
                          paddingVertical: 7,
                          borderBottomWidth: sIdx < nameSuggestions.length - 1 ? 1 : 0,
                          borderBottomColor: theme.border + '50',
                        }}
                      >
                        <View>
                          <Text style={{ fontSize: 12, fontWeight: '700', color: theme.text }}>
                            {item.name}
                          </Text>
                          <Text style={{ fontSize: 10.5, color: theme.textSecondary }}>
                            {item.phone || 'No phone'}
                          </Text>
                        </View>
                        <View style={{ alignItems: 'flex-end' }}>
                          <Text style={{ fontSize: 10, fontWeight: '700', color: theme.primary }}>
                            PKR {item.totalSpend.toLocaleString('en-IN')}
                          </Text>
                        </View>
                      </TouchableOpacity>
                    ))}
                  </View>
                )}
              </View>

              {categoryId === 'commission_shop' && (
                <View style={{ marginTop: 14, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.backgroundElement }}>
                  <Text style={{ fontSize: 13, fontWeight: '800', color: theme.text, marginBottom: 8 }}>
                    Mandi Parchi / Weight & Deductions
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                    <View style={{ flex: 1, minWidth: 120 }}>
                      <Input
                        label="Serial / Hawala #"
                        value={mandiSerialNo}
                        onChangeText={setMandiSerialNo}
                        placeholder="Auto / e.g. 362"
                      />
                    </View>
                    <View style={{ flex: 1, minWidth: 120 }}>
                      <Input
                        label="Tadaad Bori (Bags)"
                        value={mandiBags}
                        onChangeText={(txt) => {
                          setMandiBags(txt);
                          const bagsNum = parseFloat(txt || '0') || 0;
                          const perBag = mandiBagType === 'jute' ? mandiBardanaPerBagKg : mandiPlasticPerBagKg;
                          setMandiBardanaKg(Number((bagsNum * perBag).toFixed(2)).toString());
                          setMandiMazdooriKg(Number((bagsNum * mandiMazdooriPerBagKg).toFixed(2)).toString());
                        }}
                        keyboardType="number-pad"
                        placeholder="0"
                      />
                    </View>
                    <View style={{ flex: 1, minWidth: 130 }}>
                      <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textSecondary, marginBottom: 6 }}>Bag Type</Text>
                      <View style={{ flexDirection: 'row', gap: 6 }}>
                        {(['jute', 'plastic'] as const).map((bt) => (
                          <TouchableOpacity
                            key={bt}
                            onPress={() => {
                              setMandiBagType(bt);
                              const bagsNum = parseFloat(mandiBags || '0') || 0;
                              const perBag = bt === 'jute' ? mandiBardanaPerBagKg : mandiPlasticPerBagKg;
                              setMandiBardanaKg(Number((bagsNum * perBag).toFixed(2)).toString());
                            }}
                            style={{
                              flex: 1,
                              paddingVertical: 9,
                              borderRadius: 8,
                              borderWidth: 1,
                              alignItems: 'center',
                              backgroundColor: mandiBagType === bt ? theme.primary : theme.background,
                              borderColor: mandiBagType === bt ? theme.primary : theme.border,
                            }}
                          >
                            <Text style={{ fontSize: 11.5, fontWeight: '700', color: mandiBagType === bt ? '#FFF' : theme.text }}>
                              {bt === 'jute' ? 'Jute' : 'Plastic'}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    </View>
                  </View>

                  <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
                    <View style={{ flex: 1, minWidth: 100 }}>
                      <Input label="Kaanta Weight (kg)" value={mandiKaantaKg} onChangeText={setMandiKaantaKg} keyboardType="numeric" placeholder="0" />
                    </View>
                    <View style={{ flex: 1, minWidth: 100 }}>
                      <Input label="Bardana Kaat (kg)" value={mandiBardanaKg} onChangeText={setMandiBardanaKg} keyboardType="numeric" placeholder="0" />
                    </View>
                    <View style={{ flex: 1, minWidth: 100 }}>
                      <Input label="Mazdoori (kg)" value={mandiMazdooriKg} onChangeText={setMandiMazdooriKg} keyboardType="numeric" placeholder="0" />
                    </View>
                    <View style={{ flex: 1, minWidth: 100 }}>
                      <Input label="Kaat (kg)" value={mandiKaatKg} onChangeText={setMandiKaatKg} keyboardType="numeric" placeholder="0" />
                    </View>
                  </View>

                  {(() => {
                    const k = parseFloat(mandiKaantaKg || '0') || 0;
                    const b = parseFloat(mandiBardanaKg || '0') || 0;
                    const m = parseFloat(mandiMazdooriKg || '0') || 0;
                    const c = parseFloat(mandiKaatKg || '0') || 0;
                    const baq = Math.max(0, Number((k - b - m - c).toFixed(2)));
                    const man = Math.floor(baq / (commissionMaundKg || 40));
                    const rem = Number((baq % (commissionMaundKg || 40)).toFixed(2));
                    return (
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 6, padding: 10, borderRadius: 8, backgroundColor: theme.primary + '12', borderWidth: 1, borderColor: theme.primary + '30' }}>
                        <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textSecondary }}>
                          Baqaya Weight: <Text style={{ color: theme.text, fontWeight: '800' }}>{baq.toLocaleString('en-PK')} kg</Text>
                        </Text>
                        <Text style={{ fontSize: 13.5, fontWeight: '800', color: theme.primary }}>
                          Saafi: {man} Man {rem} Kg
                        </Text>
                      </View>
                    );
                  })()}
                </View>
              )}

              {categoryId === 'commission_shop' && billingPaymentType === 'credit' && (
                <View style={{ marginTop: 12, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.backgroundElement }}>
                  <Input
                    label="Paid Now / Half Cash Received (PKR)"
                    value={creditPaidNow}
                    onChangeText={setCreditPaidNow}
                    keyboardType="numeric"
                    placeholder="0"
                  />
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 }}>
                    <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                      Bill Total: PKR {invoiceTotals.total.toLocaleString('en-PK')}
                    </Text>
                    <Text style={{ fontSize: 12.5, fontWeight: '800', color: '#DC2626' }}>
                      Remaining to Khata: PKR {Math.max(0, invoiceTotals.total - Math.max(0, parseFloat(creditPaidNow || '0') || 0)).toLocaleString('en-PK')}
                    </Text>
                  </View>
                </View>
              )}
            </View>

            {/* Credit Customer Status & Limit Alert Card */}
            {billingPaymentType === 'credit' && (
              <View style={{
                marginTop: 10,
                padding: 10,
                borderRadius: 10,
                borderWidth: 1.5,
                borderColor: creditLimitWarning ? '#EF4444' : '#3B82F650',
                backgroundColor: creditLimitWarning ? '#EF444412' : '#3B82F610',
              }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Ionicons name={creditLimitWarning ? 'alert-circle' : 'card'} size={17} color={creditLimitWarning ? '#DC2626' : '#2563EB'} />
                    <Text style={{ fontSize: 12.5, fontWeight: '800', color: creditLimitWarning ? '#DC2626' : '#2563EB' }}>
                      {selectedCreditAccount ? 'Store Khata Account Active' : 'New Credit Customer (Khata will be created)'}
                    </Text>
                  </View>
                  {selectedCreditAccount && (
                    <View style={{ backgroundColor: selectedCreditAccount.creditLimit ? '#16A34A18' : theme.border + '60', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6 }}>
                      <Text style={{ fontSize: 10, fontWeight: '800', color: selectedCreditAccount.creditLimit ? '#16A34A' : theme.textSecondary }}>
                        Limit: {selectedCreditAccount.creditLimit ? `PKR ${selectedCreditAccount.creditLimit.toLocaleString('en-IN')}` : 'No Limit'}
                      </Text>
                    </View>
                  )}
                </View>

                {selectedCreditAccount && (
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 }}>
                    <Text style={{ fontSize: 11.5, color: theme.text }}>
                      Current Udhar: <Text style={{ fontWeight: '800', color: '#DC2626' }}>PKR {(selectedCreditAccount.balance || 0).toLocaleString('en-IN')}</Text>
                    </Text>
                    <Text style={{ fontSize: 11.5, color: theme.text }}>
                      After this Bill: <Text style={{ fontWeight: '800', color: creditLimitWarning ? '#DC2626' : '#16A34A' }}>PKR {((selectedCreditAccount.balance || 0) + invoiceTotals.total).toLocaleString('en-IN')}</Text>
                    </Text>
                  </View>
                )}

                {creditLimitWarning && (
                  <View style={{ marginTop: 8, paddingTop: 6, borderTopWidth: 1, borderTopColor: '#EF444430' }}>
                    <Text style={{ fontSize: 11, fontWeight: '800', color: '#DC2626' }}>
                      Credit limit exceeded by PKR {creditLimitWarning.exceededBy.toLocaleString('en-IN')}! Requires confirmation before issuing.
                    </Text>
                  </View>
                )}
              </View>
            )}
          </Card>

          {/* Product Items Block */}
          <Card style={styles.formCard}>
            <View style={styles.itemsHeaderRow}>
              <Text style={[styles.sectionTitle, { color: theme.text, marginVertical: 0 }]}>Invoice Items</Text>
              <TouchableOpacity 
                style={[styles.addItemBadge, { backgroundColor: theme.primary }]}
                onPress={() => {
                  setSearchProduct('');
                  setSelectedProduct(null);
                  setProductPickerVisible(true);
                }}
              >
                <Ionicons name="add" size={16} color="#FFFFFF" />
                <Text style={styles.addItemBadgeText}>Add Product</Text>
              </TouchableOpacity>
            </View>

            {/* Table layout of added items */}
            {invoiceItems.length === 0 ? (
              <View style={styles.emptyTableState}>
                <Text style={[styles.emptyTableText, { color: theme.textSecondary }]}>
                  No products added to this invoice yet. Tap &quot;Add Product&quot;.
                </Text>
              </View>
            ) : (
              <View style={styles.table}>
                <View style={[styles.tableHeader, { borderBottomColor: theme.border }]}>
                  <Text style={[styles.thName, { color: theme.textSecondary }]}>Product</Text>
                  <Text style={[styles.thQty, { color: theme.textSecondary }]}>Qty</Text>
                  <Text style={[styles.thPrice, { color: theme.textSecondary }]}>Rate</Text>
                  <Text style={[styles.thTotal, { color: theme.textSecondary }]}>Total</Text>
                  <View style={styles.thAction} />
                </View>

                {invoiceItems.map((item, idx) => {
                  const itemPp = (typeof item.purchasePrice === 'number' && item.purchasePrice > 0)
                    ? item.purchasePrice
                    : (() => {
                        const dbP = products.find(p => 
                          (p.id && item.productId && String(p.id).trim() === String(item.productId).trim()) ||
                          (p.name && item.productName && p.name.trim().toLowerCase() === item.productName.trim().toLowerCase())
                        );
                        return getProductPurchasePrice(dbP);
                      })();

                  return (
                    <View key={`${item.productId}_${idx}`} style={[styles.tableRow, { borderBottomColor: theme.border }]}>
                      <View style={{ flex: 1.5, paddingRight: 6 }}>
                        <Text style={[styles.tdName, { color: theme.text, flex: 0 }]} numberOfLines={1}>
                          {item.productName}
                        </Text>
                        {canViewProfit && itemPp > 0 && (
                          <Text style={{ fontSize: 10, color: theme.textSecondary, marginTop: 2, fontWeight: '600' }}>
                            Cost: PKR {itemPp.toLocaleString('en-PK')} {item.price > itemPp ? `(+PKR ${(item.price - itemPp).toLocaleString('en-PK')})` : ''}
                          </Text>
                        )}
                      </View>
                      <Text style={[styles.tdQty, { color: theme.text }]}>
                        {item.quantity}
                      </Text>
                      <Text style={[styles.tdPrice, { color: theme.text }]}>
                        PKR {item.price.toLocaleString('en-PK')}
                      </Text>
                      <Text style={[styles.tdTotal, { color: theme.text, fontWeight: '700' }]}>
                        PKR {item.total.toLocaleString('en-PK')}
                      </Text>
                      <TouchableOpacity 
                        style={styles.tdAction}
                        onPress={() => handleRemoveItem(idx)}
                      >
                        <Ionicons name="trash-outline" size={16} color={theme.danger} />
                      </TouchableOpacity>
                    </View>
                  );
                })}
              </View>
            )}
          </Card>

          {/* Invoice Summary and CTA */}
          <Card style={styles.formCard}>
            <Text style={[styles.sectionTitle, { color: theme.text, marginTop: 0 }]}>Invoice Summary</Text>
            
            <View style={styles.summaryRow}>
              <Text style={[styles.summaryLabel, { color: theme.textSecondary }]}>Subtotal:</Text>
              <Text style={[styles.summaryVal, { color: theme.text }]}>PKR {invoiceTotals.subtotal.toFixed(2)}</Text>
            </View>

            <View style={styles.summaryRow}>
              <Text style={[styles.summaryLabel, { color: theme.textSecondary, flex: 1, flexShrink: 1 }]}>Custom Discount (PKR):</Text>
              <TextInput
                placeholder="0"
                placeholderTextColor={theme.textSecondary + '80'}
                value={discountInput}
                onChangeText={setDiscountInput}
                keyboardType="numeric"
                style={[styles.discountInput, {
                  color: theme.text,
                  borderColor: theme.primary,
                  backgroundColor: theme.backgroundElement,
                }]}
              />
            </View>

            {/* ── Additional / Manual Custom Product (Above Service Charges) ── */}
            <View style={[styles.customItemBox, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Ionicons name="add-circle-outline" size={15} color={theme.primary} />
                  <Text style={{ fontSize: 12.5, fontWeight: '800', color: theme.text }}>
                    Additional Item (Manual Entry)
                  </Text>
                </View>
                <Text style={{ fontSize: 10, color: theme.textSecondary }}>
                  For items not in catalog
                </Text>
              </View>

              <View style={{ flexDirection: isMobile ? 'column' : 'row', gap: 8, alignItems: isMobile ? 'stretch' : 'center' }}>
                <TextInput
                  placeholder="Item Name (e.g. Gift Packing, Custom Service)"
                  placeholderTextColor={theme.textSecondary + '80'}
                  value={customItemName}
                  onChangeText={setCustomItemName}
                  style={[styles.customItemNameInput, { color: theme.text, backgroundColor: theme.background, borderColor: theme.border }]}
                />
                <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                  <TextInput
                    placeholder="Price (PKR)"
                    placeholderTextColor={theme.textSecondary + '80'}
                    value={customItemPrice}
                    onChangeText={setCustomItemPrice}
                    keyboardType="numeric"
                    style={[styles.customItemPriceInput, { color: theme.text, backgroundColor: theme.background, borderColor: theme.border }]}
                  />
                  <TextInput
                    placeholder="Qty"
                    placeholderTextColor={theme.textSecondary + '80'}
                    value={customItemQty}
                    onChangeText={setCustomItemQty}
                    keyboardType="numeric"
                    style={[styles.customItemQtyInput, { color: theme.text, backgroundColor: theme.background, borderColor: theme.border }]}
                  />
                  <TouchableOpacity
                    onPress={handleAddCustomItem}
                    style={[styles.customItemAddBtn, { backgroundColor: theme.primary }]}
                    activeOpacity={0.8}
                  >
                    <Ionicons name="add" size={16} color="#FFFFFF" />
                    <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 11.5 }}>Add</Text>
                  </TouchableOpacity>
                </View>
              </View>

              {categoryId === 'commission_shop' && (
                <View style={{ marginTop: 14, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.backgroundElement }}>
                  <Text style={{ fontSize: 13, fontWeight: '800', color: theme.text, marginBottom: 8 }}>
                    Mandi Parchi / Weight & Deductions
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                    <View style={{ flex: 1, minWidth: 120 }}>
                      <Input
                        label="Serial / Hawala #"
                        value={mandiSerialNo}
                        onChangeText={setMandiSerialNo}
                        placeholder="Auto / e.g. 362"
                      />
                    </View>
                    <View style={{ flex: 1, minWidth: 120 }}>
                      <Input
                        label="Tadaad Bori (Bags)"
                        value={mandiBags}
                        onChangeText={(txt) => {
                          setMandiBags(txt);
                          const bagsNum = parseFloat(txt || '0') || 0;
                          const perBag = mandiBagType === 'jute' ? mandiBardanaPerBagKg : mandiPlasticPerBagKg;
                          setMandiBardanaKg(Number((bagsNum * perBag).toFixed(2)).toString());
                          setMandiMazdooriKg(Number((bagsNum * mandiMazdooriPerBagKg).toFixed(2)).toString());
                        }}
                        keyboardType="number-pad"
                        placeholder="0"
                      />
                    </View>
                    <View style={{ flex: 1, minWidth: 130 }}>
                      <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textSecondary, marginBottom: 6 }}>Bag Type</Text>
                      <View style={{ flexDirection: 'row', gap: 6 }}>
                        {(['jute', 'plastic'] as const).map((bt) => (
                          <TouchableOpacity
                            key={bt}
                            onPress={() => {
                              setMandiBagType(bt);
                              const bagsNum = parseFloat(mandiBags || '0') || 0;
                              const perBag = bt === 'jute' ? mandiBardanaPerBagKg : mandiPlasticPerBagKg;
                              setMandiBardanaKg(Number((bagsNum * perBag).toFixed(2)).toString());
                            }}
                            style={{
                              flex: 1,
                              paddingVertical: 9,
                              borderRadius: 8,
                              borderWidth: 1,
                              alignItems: 'center',
                              backgroundColor: mandiBagType === bt ? theme.primary : theme.background,
                              borderColor: mandiBagType === bt ? theme.primary : theme.border,
                            }}
                          >
                            <Text style={{ fontSize: 11.5, fontWeight: '700', color: mandiBagType === bt ? '#FFF' : theme.text }}>
                              {bt === 'jute' ? 'Jute' : 'Plastic'}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    </View>
                  </View>

                  <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
                    <View style={{ flex: 1, minWidth: 100 }}>
                      <Input label="Kaanta Weight (kg)" value={mandiKaantaKg} onChangeText={setMandiKaantaKg} keyboardType="numeric" placeholder="0" />
                    </View>
                    <View style={{ flex: 1, minWidth: 100 }}>
                      <Input label="Bardana Kaat (kg)" value={mandiBardanaKg} onChangeText={setMandiBardanaKg} keyboardType="numeric" placeholder="0" />
                    </View>
                    <View style={{ flex: 1, minWidth: 100 }}>
                      <Input label="Mazdoori (kg)" value={mandiMazdooriKg} onChangeText={setMandiMazdooriKg} keyboardType="numeric" placeholder="0" />
                    </View>
                    <View style={{ flex: 1, minWidth: 100 }}>
                      <Input label="Kaat (kg)" value={mandiKaatKg} onChangeText={setMandiKaatKg} keyboardType="numeric" placeholder="0" />
                    </View>
                  </View>

                  {(() => {
                    const k = parseFloat(mandiKaantaKg || '0') || 0;
                    const b = parseFloat(mandiBardanaKg || '0') || 0;
                    const m = parseFloat(mandiMazdooriKg || '0') || 0;
                    const c = parseFloat(mandiKaatKg || '0') || 0;
                    const baq = Math.max(0, Number((k - b - m - c).toFixed(2)));
                    const man = Math.floor(baq / (commissionMaundKg || 40));
                    const rem = Number((baq % (commissionMaundKg || 40)).toFixed(2));
                    return (
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 6, padding: 10, borderRadius: 8, backgroundColor: theme.primary + '12', borderWidth: 1, borderColor: theme.primary + '30' }}>
                        <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textSecondary }}>
                          Baqaya Weight: <Text style={{ color: theme.text, fontWeight: '800' }}>{baq.toLocaleString('en-PK')} kg</Text>
                        </Text>
                        <Text style={{ fontSize: 13.5, fontWeight: '800', color: theme.primary }}>
                          Saafi: {man} Man {rem} Kg
                        </Text>
                      </View>
                    );
                  })()}
                </View>
              )}

              {categoryId === 'commission_shop' && billingPaymentType === 'credit' && (
                <View style={{ marginTop: 12, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.backgroundElement }}>
                  <Input
                    label="Paid Now / Half Cash Received (PKR)"
                    value={creditPaidNow}
                    onChangeText={setCreditPaidNow}
                    keyboardType="numeric"
                    placeholder="0"
                  />
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 }}>
                    <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                      Bill Total: PKR {invoiceTotals.total.toLocaleString('en-PK')}
                    </Text>
                    <Text style={{ fontSize: 12.5, fontWeight: '800', color: '#DC2626' }}>
                      Remaining to Khata: PKR {Math.max(0, invoiceTotals.total - Math.max(0, parseFloat(creditPaidNow || '0') || 0)).toLocaleString('en-PK')}
                    </Text>
                  </View>
                </View>
              )}
            </View>

            {/* Service Charges Input */}
            <View style={[styles.summaryRow, { alignItems: 'center' }]}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.summaryLabel, { color: theme.textSecondary }]}>Service Charges:</Text>
                <View style={{ flexDirection: 'row', gap: 6, marginTop: 4 }}>
                  <TouchableOpacity
                    onPress={() => setServiceChargeType('amount')}
                    style={[
                      styles.scBadge,
                      { backgroundColor: serviceChargeType === 'amount' ? theme.primary : theme.backgroundElement, borderColor: theme.border }
                    ]}
                  >
                    <Text style={{ fontSize: 10, fontWeight: '700', color: serviceChargeType === 'amount' ? '#fff' : theme.textSecondary }}>Flat PKR</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => setServiceChargeType('percentage')}
                    style={[
                      styles.scBadge,
                      { backgroundColor: serviceChargeType === 'percentage' ? theme.primary : theme.backgroundElement, borderColor: theme.border }
                    ]}
                  >
                    <Text style={{ fontSize: 10, fontWeight: '700', color: serviceChargeType === 'percentage' ? '#fff' : theme.textSecondary }}>Rate %</Text>
                  </TouchableOpacity>
                </View>
              </View>
              <TextInput
                placeholder="0"
                placeholderTextColor={theme.textSecondary + '80'}
                value={serviceChargeInput}
                onChangeText={setServiceChargeInput}
                keyboardType="numeric"
                style={[styles.discountInput, {
                  color: theme.text,
                  borderColor: theme.primary,
                  backgroundColor: theme.backgroundElement,
                }]}
              />
            </View>
            {invoiceTotals.serviceCharges > 0 && (
              <View style={[styles.summaryRow, { marginTop: -2, marginBottom: 4 }]}>
                <Text style={{ fontSize: 11, color: theme.primary, fontWeight: '600' }}>
                  Applied {serviceChargeType === 'percentage' ? `${serviceChargeInput}% Fee` : 'Service Fee'}
                </Text>
                <Text style={{ fontSize: 12, color: theme.primary, fontWeight: '700' }}>
                  +PKR {invoiceTotals.serviceCharges.toFixed(2)}
                </Text>
              </View>
            )}

            <View style={[styles.divider, { backgroundColor: theme.border }]} />

            <View style={styles.summaryRow}>
              <Text style={[styles.grandLabel, { color: theme.text }]}>Net Total Amount:</Text>
              <Text style={[styles.grandVal, { color: theme.primary }]}>PKR {invoiceTotals.total.toFixed(2)}</Text>
            </View>

            {/* ── Owner-only profit breakdown ── */}
            {canViewProfit && invoiceItems.length > 0 && (
              <View style={[styles.profitBox, { backgroundColor: invoiceTotals.grossProfit >= 0 ? theme.success + '10' : theme.danger + '10', borderColor: invoiceTotals.grossProfit >= 0 ? theme.success + '40' : theme.danger + '40' }]}>
                <View style={styles.profitHeaderRow}>
                  <Ionicons name="lock-closed-outline" size={13} color={theme.textSecondary} />
                  <Text style={[styles.profitHeaderText, { color: theme.textSecondary }]}>Owner Profit Summary (Private)</Text>
                </View>
                <View style={styles.profitRow}>
                  <Text style={[styles.profitLabel, { color: theme.textSecondary }]}>Total Purchase Cost</Text>
                  <Text style={[styles.profitVal, { color: theme.text }]}>PKR {invoiceTotals.totalPurchaseCost.toLocaleString('en-PK')}</Text>
                </View>
                <View style={styles.profitRow}>
                  <Text style={[styles.profitLabel, { color: theme.textSecondary }]}>Gross Profit</Text>
                  <Text style={[styles.profitVal, { color: invoiceTotals.grossProfit >= 0 ? theme.success : theme.danger, fontWeight: '800' }]}>
                    PKR {invoiceTotals.grossProfit.toLocaleString('en-PK')}
                    {invoiceTotals.profitMargin !== null ? ` (${invoiceTotals.profitMargin.toFixed(1)}%)` : ''}
                  </Text>
                </View>

                {/* Per-item profit breakdown */}
                {invoiceItems.map((item, idx) => {
                  let pp = (typeof item.purchasePrice === 'number' && item.purchasePrice > 0)
                    ? item.purchasePrice
                    : 0;

                  if (pp <= 0) {
                    const dbProduct = products.find(p => 
                      (p.id && item.productId && String(p.id).trim() === String(item.productId).trim()) ||
                      (p.name && item.productName && p.name.trim().toLowerCase() === item.productName.trim().toLowerCase())
                    );
                    pp = getProductPurchasePrice(dbProduct);
                  }

                  if (pp <= 0) return null;
                  const itemProfit = (item.price - pp) * item.quantity;
                  return (
                    <View key={`${item.productId}_${idx}`} style={styles.profitItemRow}>
                      <View style={{ flex: 1, paddingRight: 8 }}>
                        <Text style={[styles.profitItemName, { color: theme.textSecondary }]} numberOfLines={1}>
                          {item.productName} ×{item.quantity}
                        </Text>
                        <Text style={{ fontSize: 10, color: theme.textSecondary }}>
                          Purchase: PKR {pp.toLocaleString('en-PK')} / unit
                        </Text>
                      </View>
                      <Text style={[styles.profitItemVal, { color: itemProfit >= 0 ? theme.success : theme.danger }]}>
                        {itemProfit >= 0 ? '+' : ''}PKR {itemProfit.toLocaleString('en-PK')}
                      </Text>
                    </View>
                  );
                })}
              </View>
            )}

            {/* Payment Method Selector */}
            <View style={{ marginVertical: 12 }}>
              <Text style={{ fontSize: 11, fontWeight: '700', color: theme.textSecondary, textTransform: 'uppercase', marginBottom: 6 }}>
                Settlement / Payment Method
              </Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TouchableOpacity
                  onPress={() => setBillingPaymentType('cash')}
                  style={{
                    flex: 1,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                    paddingVertical: 10,
                    borderRadius: 10,
                    borderWidth: 1.5,
                    backgroundColor: billingPaymentType === 'cash' ? theme.primaryLight : theme.backgroundElement,
                    borderColor: billingPaymentType === 'cash' ? theme.primary : theme.border,
                  }}
                  activeOpacity={0.75}
                >
                  <Ionicons name="cash-outline" size={16} color={billingPaymentType === 'cash' ? theme.primary : theme.textSecondary} />
                  <Text style={{ fontSize: 12.5, fontWeight: '700', color: billingPaymentType === 'cash' ? theme.primary : theme.textSecondary }}>
                    Cash / Paid Sale
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => setBillingPaymentType('credit')}
                  style={{
                    flex: 1,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                    paddingVertical: 10,
                    borderRadius: 10,
                    borderWidth: 1.5,
                    backgroundColor: billingPaymentType === 'credit' ? '#EF444415' : theme.backgroundElement,
                    borderColor: billingPaymentType === 'credit' ? '#DC2626' : theme.border,
                  }}
                  activeOpacity={0.75}
                >
                  <Ionicons name="card-outline" size={16} color={billingPaymentType === 'credit' ? '#DC2626' : theme.textSecondary} />
                  <Text style={{ fontSize: 12.5, fontWeight: '700', color: billingPaymentType === 'credit' ? '#DC2626' : theme.textSecondary }}>
                    Credit Sale (On Account)
                  </Text>
                </TouchableOpacity>
              </View>

              {categoryId === 'commission_shop' && (
                <View style={{ marginTop: 14, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.backgroundElement }}>
                  <Text style={{ fontSize: 13, fontWeight: '800', color: theme.text, marginBottom: 8 }}>
                    Mandi Parchi / Weight & Deductions
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                    <View style={{ flex: 1, minWidth: 120 }}>
                      <Input
                        label="Serial / Hawala #"
                        value={mandiSerialNo}
                        onChangeText={setMandiSerialNo}
                        placeholder="Auto / e.g. 362"
                      />
                    </View>
                    <View style={{ flex: 1, minWidth: 120 }}>
                      <Input
                        label="Tadaad Bori (Bags)"
                        value={mandiBags}
                        onChangeText={(txt) => {
                          setMandiBags(txt);
                          const bagsNum = parseFloat(txt || '0') || 0;
                          const perBag = mandiBagType === 'jute' ? mandiBardanaPerBagKg : mandiPlasticPerBagKg;
                          setMandiBardanaKg(Number((bagsNum * perBag).toFixed(2)).toString());
                          setMandiMazdooriKg(Number((bagsNum * mandiMazdooriPerBagKg).toFixed(2)).toString());
                        }}
                        keyboardType="number-pad"
                        placeholder="0"
                      />
                    </View>
                    <View style={{ flex: 1, minWidth: 130 }}>
                      <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textSecondary, marginBottom: 6 }}>Bag Type</Text>
                      <View style={{ flexDirection: 'row', gap: 6 }}>
                        {(['jute', 'plastic'] as const).map((bt) => (
                          <TouchableOpacity
                            key={bt}
                            onPress={() => {
                              setMandiBagType(bt);
                              const bagsNum = parseFloat(mandiBags || '0') || 0;
                              const perBag = bt === 'jute' ? mandiBardanaPerBagKg : mandiPlasticPerBagKg;
                              setMandiBardanaKg(Number((bagsNum * perBag).toFixed(2)).toString());
                            }}
                            style={{
                              flex: 1,
                              paddingVertical: 9,
                              borderRadius: 8,
                              borderWidth: 1,
                              alignItems: 'center',
                              backgroundColor: mandiBagType === bt ? theme.primary : theme.background,
                              borderColor: mandiBagType === bt ? theme.primary : theme.border,
                            }}
                          >
                            <Text style={{ fontSize: 11.5, fontWeight: '700', color: mandiBagType === bt ? '#FFF' : theme.text }}>
                              {bt === 'jute' ? 'Jute' : 'Plastic'}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    </View>
                  </View>

                  <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
                    <View style={{ flex: 1, minWidth: 100 }}>
                      <Input label="Kaanta Weight (kg)" value={mandiKaantaKg} onChangeText={setMandiKaantaKg} keyboardType="numeric" placeholder="0" />
                    </View>
                    <View style={{ flex: 1, minWidth: 100 }}>
                      <Input label="Bardana Kaat (kg)" value={mandiBardanaKg} onChangeText={setMandiBardanaKg} keyboardType="numeric" placeholder="0" />
                    </View>
                    <View style={{ flex: 1, minWidth: 100 }}>
                      <Input label="Mazdoori (kg)" value={mandiMazdooriKg} onChangeText={setMandiMazdooriKg} keyboardType="numeric" placeholder="0" />
                    </View>
                    <View style={{ flex: 1, minWidth: 100 }}>
                      <Input label="Kaat (kg)" value={mandiKaatKg} onChangeText={setMandiKaatKg} keyboardType="numeric" placeholder="0" />
                    </View>
                  </View>

                  {(() => {
                    const k = parseFloat(mandiKaantaKg || '0') || 0;
                    const b = parseFloat(mandiBardanaKg || '0') || 0;
                    const m = parseFloat(mandiMazdooriKg || '0') || 0;
                    const c = parseFloat(mandiKaatKg || '0') || 0;
                    const baq = Math.max(0, Number((k - b - m - c).toFixed(2)));
                    const man = Math.floor(baq / (commissionMaundKg || 40));
                    const rem = Number((baq % (commissionMaundKg || 40)).toFixed(2));
                    return (
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 6, padding: 10, borderRadius: 8, backgroundColor: theme.primary + '12', borderWidth: 1, borderColor: theme.primary + '30' }}>
                        <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textSecondary }}>
                          Baqaya Weight: <Text style={{ color: theme.text, fontWeight: '800' }}>{baq.toLocaleString('en-PK')} kg</Text>
                        </Text>
                        <Text style={{ fontSize: 13.5, fontWeight: '800', color: theme.primary }}>
                          Saafi: {man} Man {rem} Kg
                        </Text>
                      </View>
                    );
                  })()}
                </View>
              )}

              {categoryId === 'commission_shop' && billingPaymentType === 'credit' && (
                <View style={{ marginTop: 12, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.backgroundElement }}>
                  <Input
                    label="Paid Now / Half Cash Received (PKR)"
                    value={creditPaidNow}
                    onChangeText={setCreditPaidNow}
                    keyboardType="numeric"
                    placeholder="0"
                  />
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 }}>
                    <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                      Bill Total: PKR {invoiceTotals.total.toLocaleString('en-PK')}
                    </Text>
                    <Text style={{ fontSize: 12.5, fontWeight: '800', color: '#DC2626' }}>
                      Remaining to Khata: PKR {Math.max(0, invoiceTotals.total - Math.max(0, parseFloat(creditPaidNow || '0') || 0)).toLocaleString('en-PK')}
                    </Text>
                  </View>
                </View>
              )}
            </View>

            <Button
              title={billingPaymentType === 'credit' ? 'Issue Slip (Credit Sale)' : 'Issue Slip'}
              variant={billingPaymentType === 'credit' ? 'danger' : 'primary'}
              size="large"
              onPress={handleSaveInvoice}
              loading={isSavingBill}
              style={styles.saveInvoiceBtn}
            />
          </Card>
        </ScrollView>
      )}

      {/* ==========================================
          TAB: CUSTOMER DIRECTORY FULL SCREEN
          ========================================== */}
      {activeTab === 'customers' && (
        <ScrollView style={styles.tabContent} contentContainerStyle={{ padding: 16, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
          {/* Top Overview Cards */}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
            <Card style={{ flex: 1, minWidth: 140, padding: 14, backgroundColor: theme.backgroundElement }}>
              <Text style={{ fontSize: 11, fontWeight: '700', color: theme.textSecondary, textTransform: 'uppercase' }}>
                Total Customers
              </Text>
              <Text style={{ fontSize: 24, fontWeight: '900', color: theme.text, marginTop: 4 }}>
                {customerDirectory.length}
              </Text>
              <Text style={{ fontSize: 11, color: theme.textSecondary, marginTop: 2 }}>Registered profiles</Text>
            </Card>

            <Card style={{ flex: 1, minWidth: 140, padding: 14, backgroundColor: theme.backgroundElement }}>
              <Text style={{ fontSize: 11, fontWeight: '700', color: theme.textSecondary, textTransform: 'uppercase' }}>
                Repeat Buyers
              </Text>
              <Text style={{ fontSize: 24, fontWeight: '900', color: theme.primary, marginTop: 4 }}>
                {customerDirectory.filter(c => c.totalVisits > 1).length}
              </Text>
              <Text style={{ fontSize: 11, color: theme.textSecondary, marginTop: 2 }}>
                {customerDirectory.length > 0 ? `${Math.round((customerDirectory.filter(c => c.totalVisits > 1).length / customerDirectory.length) * 100)}% retention` : '0%'}
              </Text>
            </Card>

            <Card style={{ flex: 1, minWidth: 140, padding: 14, backgroundColor: theme.backgroundElement }}>
              <Text style={{ fontSize: 11, fontWeight: '700', color: theme.textSecondary, textTransform: 'uppercase' }}>
                Lifetime Sales
              </Text>
              <Text style={{ fontSize: 22, fontWeight: '900', color: theme.success, marginTop: 4 }}>
                PKR {customerDirectory.reduce((sum, c) => sum + (c.totalSpend || 0), 0).toLocaleString('en-PK')}
              </Text>
              <Text style={{ fontSize: 11, color: theme.textSecondary, marginTop: 2 }}>Client base revenue</Text>
            </Card>

            <Card style={{ flex: 1, minWidth: 140, padding: 14, backgroundColor: theme.backgroundElement }}>
              <Text style={{ fontSize: 11, fontWeight: '700', color: theme.textSecondary, textTransform: 'uppercase' }}>
                Avg Order Value
              </Text>
              <Text style={{ fontSize: 22, fontWeight: '900', color: theme.text, marginTop: 4 }}>
                PKR {customerDirectory.length > 0 ? Math.round(customerDirectory.reduce((sum, c) => sum + (c.totalSpend || 0), 0) / Math.max(1, customerDirectory.reduce((sum, c) => sum + (c.totalVisits || 1), 0))).toLocaleString('en-PK') : '0'}
              </Text>
              <Text style={{ fontSize: 11, color: theme.textSecondary, marginTop: 2 }}>Per billed invoice</Text>
            </Card>
          </View>

          {/* Search bar & Add Customer Control */}
          <Card style={{ padding: 14, marginBottom: 16 }}>
            <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
              <View style={[styles.searchInputRow, { backgroundColor: theme.background, borderColor: theme.border, flex: 1 }]}>
                <Ionicons name="search" size={20} color={theme.textSecondary} />
                <Input
                  placeholder="Search customers by name, phone or address..."
                  value={customerDirectorySearch}
                  onChangeText={setCustomerDirectorySearch}
                  style={styles.searchInput}
                  containerStyle={styles.searchInputContainer}
                />
                {customerDirectorySearch ? (
                  <TouchableOpacity onPress={() => setCustomerDirectorySearch('')}>
                    <Ionicons name="close-circle" size={18} color={theme.textSecondary} />
                  </TouchableOpacity>
                ) : null}
              </View>

              <TouchableOpacity
                onPress={() => setShowAddCustomerModal(prev => !prev)}
                style={{
                  backgroundColor: theme.primary,
                  paddingHorizontal: 16,
                  paddingVertical: 12,
                  borderRadius: 10,
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexDirection: 'row',
                  gap: 6
                }}
              >
                <Ionicons name={showAddCustomerModal ? "close-outline" : "person-add-outline"} size={18} color="#fff" />
                <Text style={{ color: '#fff', fontWeight: '700', fontSize: 13 }}>
                  {showAddCustomerModal ? "Close Form" : "+ Add Customer"}
                </Text>
              </TouchableOpacity>
            </View>

            {/* Inline Add Customer Form */}
            {showAddCustomerModal && (
              <View style={{ marginTop: 16, paddingTop: 16, borderTopWidth: 1, borderTopColor: theme.border }}>
                <View style={{ marginBottom: 12 }}>
                  <Text style={{ fontSize: 16, fontWeight: '800', color: theme.text }}>Create Customer Profile</Text>
                  <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                    Profile will be saved permanently and available across billing, installment finance, and reports
                  </Text>
                </View>

                <View style={{ flexDirection: Platform.OS === 'web' ? 'row' : 'column', gap: 12 }}>
                  <View style={{ flex: 1 }}>
                    <Input
                      label="Customer Name *"
                      placeholder="e.g. Ahmed Raza / Shop 4"
                      value={newCustName}
                      onChangeText={setNewCustName}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Input
                      label="Customer Mobile *"
                      placeholder="e.g. 03001234567"
                      value={newCustPhone}
                      onChangeText={setNewCustPhone}
                      keyboardType="phone-pad"
                    />
                  </View>
                  <View style={{ flex: 1.2 }}>
                    <Input
                      label="Address / Area (Optional)"
                      placeholder="e.g. Saddar, Karachi"
                      value={newCustAddress}
                      onChangeText={setNewCustAddress}
                    />
                  </View>
                </View>

                <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 14 }}>
                  <Button
                    title="Cancel"
                    variant="outline"
                    size="medium"
                    onPress={() => setShowAddCustomerModal(false)}
                    style={{ minWidth: 100 }}
                  />
                  <Button
                    title="Save Customer Profile"
                    variant="primary"
                    size="medium"
                    loading={addingCustomer}
                    onPress={async () => {
                      if (!newCustName.trim()) {
                        Alert.alert('Required', 'Please enter customer name');
                        return;
                      }
                      setAddingCustomer(true);
                      try {
                        const added = await addCustomer(newCustName, newCustPhone, newCustAddress);
                        setCustomerName(added.name);
                        setCustomerPhone(added.phone);
                        setShowAddCustomerModal(false);
                        setNewCustName('');
                        setNewCustPhone('');
                        setNewCustAddress('');
                        if (Platform.OS === 'web') window.alert('Customer profile created successfully!');
                        else Alert.alert('Success', 'Customer profile created successfully!');
                      } catch (e: any) {
                        Alert.alert('Error', e.message || 'Failed to create customer');
                      } finally {
                        setAddingCustomer(false);
                      }
                    }}
                    style={{ minWidth: 160 }}
                  />
                </View>
              </View>
            )}
          </Card>

          {/* Customer Directory List */}
          <View style={{ gap: 10 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 4 }}>
              <Text style={{ fontSize: 13, fontWeight: '700', color: theme.textSecondary }}>
                {filteredCustomerDirectory.length} Profiles Found
              </Text>
              {customerDirectorySearch ? (
                <TouchableOpacity onPress={() => setCustomerDirectorySearch('')}>
                  <Text style={{ fontSize: 12, fontWeight: '700', color: theme.primary }}>Clear Filter</Text>
                </TouchableOpacity>
              ) : null}
            </View>

            {filteredCustomerDirectory.length === 0 ? (
              <Card style={{ padding: 36, alignItems: 'center' }}>
                <Ionicons name="people-outline" size={54} color={theme.textSecondary + '60'} />
                <Text style={{ fontSize: 16, fontWeight: '800', color: theme.text, marginTop: 12 }}>
                  {customerDirectorySearch ? 'No customers found matching search' : 'No customers registered yet'}
                </Text>
                <Text style={{ fontSize: 13, color: theme.textSecondary, marginTop: 4, textAlign: 'center' }}>
                  {customerDirectorySearch ? 'Try searching by a different name, phone, or area.' : 'Add your first customer profile or create a bill to remember customers automatically.'}
                </Text>
                {!showAddCustomerModal && (
                  <Button
                    title="+ Add New Customer"
                    variant="primary"
                    size="medium"
                    onPress={() => setShowAddCustomerModal(true)}
                    style={{ marginTop: 16 }}
                  />
                )}
              </Card>
            ) : (
              filteredCustomerDirectory.map((cust, idx) => {
                const initials = (cust.name || 'C')
                  .split(' ')
                  .map(p => p[0])
                  .filter(Boolean)
                  .slice(0, 2)
                  .join('')
                  .toUpperCase();

                return (
                  <Card key={cust.phone || `${cust.name}_${idx}`} style={{ padding: 14 }}>
                    <View style={{ flexDirection: Platform.OS === 'web' ? 'row' : 'column', justifyContent: 'space-between', alignItems: Platform.OS === 'web' ? 'center' : 'flex-start', gap: 12 }}>
                      {/* Left: Avatar + Details */}
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 }}>
                        <View style={{
                          width: 44,
                          height: 44,
                          borderRadius: 22,
                          backgroundColor: theme.primary + '18',
                          alignItems: 'center',
                          justifyContent: 'center',
                          borderWidth: 1.5,
                          borderColor: theme.primary + '30',
                        }}>
                          <Text style={{ fontSize: 16, fontWeight: '900', color: theme.primary }}>
                            {initials}
                          </Text>
                        </View>

                        <View style={{ flex: 1 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <Text style={{ fontSize: 15, fontWeight: '800', color: theme.text }}>
                              {cust.name}
                            </Text>
                            {cust.totalVisits > 1 && (
                              <View style={{ backgroundColor: theme.success + '20', paddingHorizontal: 6, paddingVertical: 1, borderRadius: 8 }}>
                                <Text style={{ fontSize: 10, fontWeight: '800', color: theme.success }}>REPEAT CLIENT</Text>
                              </View>
                            )}
                          </View>

                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 4, flexWrap: 'wrap' }}>
                            {cust.phone ? (
                              <Text style={{ fontSize: 13, color: theme.textSecondary }}>
                                {cust.phone}
                              </Text>
                            ) : null}

                            {cust.lastVisit ? (
                              <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                                Last Visit: {new Date(cust.lastVisit).toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' })}
                              </Text>
                            ) : null}
                          </View>
                        </View>
                      </View>

                      {/* Right: Metrics + Action Buttons */}
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, width: Platform.OS === 'web' ? 'auto' : '100%', justifyContent: Platform.OS === 'web' ? 'flex-end' : 'space-between', borderTopWidth: Platform.OS === 'web' ? 0 : 1, borderTopColor: theme.border, paddingTop: Platform.OS === 'web' ? 0 : 10 }}>
                        <View style={{ alignItems: 'flex-end', marginRight: Platform.OS === 'web' ? 6 : 0 }}>
                          <Text style={{ fontSize: 14, fontWeight: '900', color: theme.primary }}>
                            PKR {(cust.totalSpend || 0).toLocaleString('en-PK')}
                          </Text>
                          <Text style={{ fontSize: 11, color: theme.textSecondary }}>
                            {cust.totalVisits} {cust.totalVisits === 1 ? 'Invoice' : 'Invoices'}
                          </Text>
                        </View>

                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          {cust.phone ? (
                            <TouchableOpacity
                              style={{
                                paddingHorizontal: 10,
                                paddingVertical: 7,
                                borderRadius: 8,
                                backgroundColor: '#25D366' + '20',
                                borderWidth: 1,
                                borderColor: '#25D366' + '40',
                                flexDirection: 'row',
                                alignItems: 'center',
                                gap: 4,
                              }}
                              onPress={() => {
                                const cleanPhone = formatCustomerPhoneForWhatsApp(cust.phone);
                                const url = `https://wa.me/${cleanPhone}`;
                                if (Platform.OS === 'web') window.open(url, '_blank');
                                else Linking.openURL(url);
                              }}
                            >
                              <Ionicons name="logo-whatsapp" size={15} color="#16A34A" />
                              <Text style={{ fontSize: 11, fontWeight: '700', color: '#16A34A' }}>Chat</Text>
                            </TouchableOpacity>
                          ) : null}

                          {categoryId === 'commission_shop' && (
                            <TouchableOpacity
                              style={{
                                paddingHorizontal: 10,
                                paddingVertical: 7,
                                borderRadius: 8,
                                backgroundColor: theme.background,
                                borderWidth: 1,
                                borderColor: theme.primary,
                                flexDirection: 'row',
                                alignItems: 'center',
                                gap: 4,
                              }}
                              onPress={() => {
                                router.push(`/commission/khata?party=${encodeURIComponent(cust.phone || cust.name)}` as any);
                              }}
                            >
                              <Ionicons name="book-outline" size={14} color={theme.primary} />
                              <Text style={{ fontSize: 11, fontWeight: '700', color: theme.primary }}>Khata</Text>
                            </TouchableOpacity>
                          )}

                          <TouchableOpacity
                            style={{
                              paddingHorizontal: 10,
                              paddingVertical: 7,
                              borderRadius: 8,
                              backgroundColor: theme.background,
                              borderWidth: 1,
                              borderColor: theme.border,
                              flexDirection: 'row',
                              alignItems: 'center',
                              gap: 4,
                            }}
                            onPress={() => {
                              setHistorySearch(cust.phone || cust.name);
                              setActiveTab('history');
                            }}
                          >
                            <Ionicons name="receipt-outline" size={14} color={theme.textSecondary} />
                            <Text style={{ fontSize: 11, fontWeight: '700', color: theme.textSecondary }}>History</Text>
                          </TouchableOpacity>

                          <TouchableOpacity
                            style={{
                              paddingHorizontal: 12,
                              paddingVertical: 7,
                              borderRadius: 8,
                              backgroundColor: theme.primary,
                              flexDirection: 'row',
                              alignItems: 'center',
                              gap: 4,
                            }}
                            onPress={() => {
                              setCustomerName(cust.name);
                              setCustomerPhone(cust.phone || '');
                              setActiveTab('create');
                            }}
                          >
                            <Ionicons name="cart-outline" size={14} color="#FFFFFF" />
                            <Text style={{ fontSize: 11, fontWeight: '800', color: '#FFFFFF' }}>New Bill</Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    </View>
                  </Card>
                );
              })
            )}
          </View>
        </ScrollView>
      )}

      {activeTab === 'installments' && (
        <ScrollView style={styles.tabContent} contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
          {/* Section 1: EMI Calculator Form */}
          <Card style={styles.instCard}>
            <View style={styles.sectionHeaderRow}>
              <Ionicons name="calculator-outline" size={20} color={theme.primary} />
              <Text style={[styles.instSectionTitle, { color: theme.text }]}>EMI Calculator & Setup</Text>
            </View>

            <CustomerNameInput
              label="Customer Name"
              placeholder="e.g. John Doe"
              value={instCustomer}
              onChangeText={setInstCustomer}
              required
            />
            <CustomerPhoneInput
              label="Customer Phone"
              value={instPhone}
              onChangeText={setInstPhone}
              selectedCountryCode={instCountryCode}
              onCountryCodeChange={setInstCountryCode}
              required
            />
            <Input
              label="Product / Ref Name"
              placeholder="e.g. iPhone 15 Pro"
              value={instProduct}
              onChangeText={setInstProduct}
              autoCapitalize="words"
            />
            
            <View style={styles.formGridRow}>
              <View style={{ flex: 1 }}>
                <Input
                  label="Total Value (PKR )"
                  placeholder="e.g. 50000"
                  value={instPrincipal}
                  onChangeText={setInstPrincipal}
                  keyboardType="numeric"
                />
              </View>
              <View style={{ flex: 1 }}>
                <Input
                  label="Down Payment (PKR )"
                  placeholder="e.g. 10000"
                  value={instDownPayment}
                  onChangeText={setInstDownPayment}
                  keyboardType="numeric"
                />
              </View>

              {categoryId === 'commission_shop' && (
                <View style={{ marginTop: 14, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.backgroundElement }}>
                  <Text style={{ fontSize: 13, fontWeight: '800', color: theme.text, marginBottom: 8 }}>
                    Mandi Parchi / Weight & Deductions
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                    <View style={{ flex: 1, minWidth: 120 }}>
                      <Input
                        label="Serial / Hawala #"
                        value={mandiSerialNo}
                        onChangeText={setMandiSerialNo}
                        placeholder="Auto / e.g. 362"
                      />
                    </View>
                    <View style={{ flex: 1, minWidth: 120 }}>
                      <Input
                        label="Tadaad Bori (Bags)"
                        value={mandiBags}
                        onChangeText={(txt) => {
                          setMandiBags(txt);
                          const bagsNum = parseFloat(txt || '0') || 0;
                          const perBag = mandiBagType === 'jute' ? mandiBardanaPerBagKg : mandiPlasticPerBagKg;
                          setMandiBardanaKg(Number((bagsNum * perBag).toFixed(2)).toString());
                          setMandiMazdooriKg(Number((bagsNum * mandiMazdooriPerBagKg).toFixed(2)).toString());
                        }}
                        keyboardType="number-pad"
                        placeholder="0"
                      />
                    </View>
                    <View style={{ flex: 1, minWidth: 130 }}>
                      <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textSecondary, marginBottom: 6 }}>Bag Type</Text>
                      <View style={{ flexDirection: 'row', gap: 6 }}>
                        {(['jute', 'plastic'] as const).map((bt) => (
                          <TouchableOpacity
                            key={bt}
                            onPress={() => {
                              setMandiBagType(bt);
                              const bagsNum = parseFloat(mandiBags || '0') || 0;
                              const perBag = bt === 'jute' ? mandiBardanaPerBagKg : mandiPlasticPerBagKg;
                              setMandiBardanaKg(Number((bagsNum * perBag).toFixed(2)).toString());
                            }}
                            style={{
                              flex: 1,
                              paddingVertical: 9,
                              borderRadius: 8,
                              borderWidth: 1,
                              alignItems: 'center',
                              backgroundColor: mandiBagType === bt ? theme.primary : theme.background,
                              borderColor: mandiBagType === bt ? theme.primary : theme.border,
                            }}
                          >
                            <Text style={{ fontSize: 11.5, fontWeight: '700', color: mandiBagType === bt ? '#FFF' : theme.text }}>
                              {bt === 'jute' ? 'Jute' : 'Plastic'}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    </View>
                  </View>

                  <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
                    <View style={{ flex: 1, minWidth: 100 }}>
                      <Input label="Kaanta Weight (kg)" value={mandiKaantaKg} onChangeText={setMandiKaantaKg} keyboardType="numeric" placeholder="0" />
                    </View>
                    <View style={{ flex: 1, minWidth: 100 }}>
                      <Input label="Bardana Kaat (kg)" value={mandiBardanaKg} onChangeText={setMandiBardanaKg} keyboardType="numeric" placeholder="0" />
                    </View>
                    <View style={{ flex: 1, minWidth: 100 }}>
                      <Input label="Mazdoori (kg)" value={mandiMazdooriKg} onChangeText={setMandiMazdooriKg} keyboardType="numeric" placeholder="0" />
                    </View>
                    <View style={{ flex: 1, minWidth: 100 }}>
                      <Input label="Kaat (kg)" value={mandiKaatKg} onChangeText={setMandiKaatKg} keyboardType="numeric" placeholder="0" />
                    </View>
                  </View>

                  {(() => {
                    const k = parseFloat(mandiKaantaKg || '0') || 0;
                    const b = parseFloat(mandiBardanaKg || '0') || 0;
                    const m = parseFloat(mandiMazdooriKg || '0') || 0;
                    const c = parseFloat(mandiKaatKg || '0') || 0;
                    const baq = Math.max(0, Number((k - b - m - c).toFixed(2)));
                    const man = Math.floor(baq / (commissionMaundKg || 40));
                    const rem = Number((baq % (commissionMaundKg || 40)).toFixed(2));
                    return (
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 6, padding: 10, borderRadius: 8, backgroundColor: theme.primary + '12', borderWidth: 1, borderColor: theme.primary + '30' }}>
                        <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textSecondary }}>
                          Baqaya Weight: <Text style={{ color: theme.text, fontWeight: '800' }}>{baq.toLocaleString('en-PK')} kg</Text>
                        </Text>
                        <Text style={{ fontSize: 13.5, fontWeight: '800', color: theme.primary }}>
                          Saafi: {man} Man {rem} Kg
                        </Text>
                      </View>
                    );
                  })()}
                </View>
              )}

              {categoryId === 'commission_shop' && billingPaymentType === 'credit' && (
                <View style={{ marginTop: 12, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.backgroundElement }}>
                  <Input
                    label="Paid Now / Half Cash Received (PKR)"
                    value={creditPaidNow}
                    onChangeText={setCreditPaidNow}
                    keyboardType="numeric"
                    placeholder="0"
                  />
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 }}>
                    <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                      Bill Total: PKR {invoiceTotals.total.toLocaleString('en-PK')}
                    </Text>
                    <Text style={{ fontSize: 12.5, fontWeight: '800', color: '#DC2626' }}>
                      Remaining to Khata: PKR {Math.max(0, invoiceTotals.total - Math.max(0, parseFloat(creditPaidNow || '0') || 0)).toLocaleString('en-PK')}
                    </Text>
                  </View>
                </View>
              )}
            </View>

            <View style={styles.formGridRow}>
              <View style={{ flex: 1 }}>
                <Input
                  label="Tenure (Months)"
                  placeholder="e.g. 12"
                  value={instTenure}
                  onChangeText={setInstTenure}
                  keyboardType="numeric"
                />
              </View>
              <View style={{ flex: 1 }}>
                <Input
                  label="Interest Rate (% p.a.)"
                  placeholder="e.g. 10"
                  value={instInterest}
                  onChangeText={setInstInterest}
                  keyboardType="numeric"
                />
              </View>

              {categoryId === 'commission_shop' && (
                <View style={{ marginTop: 14, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.backgroundElement }}>
                  <Text style={{ fontSize: 13, fontWeight: '800', color: theme.text, marginBottom: 8 }}>
                    Mandi Parchi / Weight & Deductions
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                    <View style={{ flex: 1, minWidth: 120 }}>
                      <Input
                        label="Serial / Hawala #"
                        value={mandiSerialNo}
                        onChangeText={setMandiSerialNo}
                        placeholder="Auto / e.g. 362"
                      />
                    </View>
                    <View style={{ flex: 1, minWidth: 120 }}>
                      <Input
                        label="Tadaad Bori (Bags)"
                        value={mandiBags}
                        onChangeText={(txt) => {
                          setMandiBags(txt);
                          const bagsNum = parseFloat(txt || '0') || 0;
                          const perBag = mandiBagType === 'jute' ? mandiBardanaPerBagKg : mandiPlasticPerBagKg;
                          setMandiBardanaKg(Number((bagsNum * perBag).toFixed(2)).toString());
                          setMandiMazdooriKg(Number((bagsNum * mandiMazdooriPerBagKg).toFixed(2)).toString());
                        }}
                        keyboardType="number-pad"
                        placeholder="0"
                      />
                    </View>
                    <View style={{ flex: 1, minWidth: 130 }}>
                      <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textSecondary, marginBottom: 6 }}>Bag Type</Text>
                      <View style={{ flexDirection: 'row', gap: 6 }}>
                        {(['jute', 'plastic'] as const).map((bt) => (
                          <TouchableOpacity
                            key={bt}
                            onPress={() => {
                              setMandiBagType(bt);
                              const bagsNum = parseFloat(mandiBags || '0') || 0;
                              const perBag = bt === 'jute' ? mandiBardanaPerBagKg : mandiPlasticPerBagKg;
                              setMandiBardanaKg(Number((bagsNum * perBag).toFixed(2)).toString());
                            }}
                            style={{
                              flex: 1,
                              paddingVertical: 9,
                              borderRadius: 8,
                              borderWidth: 1,
                              alignItems: 'center',
                              backgroundColor: mandiBagType === bt ? theme.primary : theme.background,
                              borderColor: mandiBagType === bt ? theme.primary : theme.border,
                            }}
                          >
                            <Text style={{ fontSize: 11.5, fontWeight: '700', color: mandiBagType === bt ? '#FFF' : theme.text }}>
                              {bt === 'jute' ? 'Jute' : 'Plastic'}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    </View>
                  </View>

                  <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
                    <View style={{ flex: 1, minWidth: 100 }}>
                      <Input label="Kaanta Weight (kg)" value={mandiKaantaKg} onChangeText={setMandiKaantaKg} keyboardType="numeric" placeholder="0" />
                    </View>
                    <View style={{ flex: 1, minWidth: 100 }}>
                      <Input label="Bardana Kaat (kg)" value={mandiBardanaKg} onChangeText={setMandiBardanaKg} keyboardType="numeric" placeholder="0" />
                    </View>
                    <View style={{ flex: 1, minWidth: 100 }}>
                      <Input label="Mazdoori (kg)" value={mandiMazdooriKg} onChangeText={setMandiMazdooriKg} keyboardType="numeric" placeholder="0" />
                    </View>
                    <View style={{ flex: 1, minWidth: 100 }}>
                      <Input label="Kaat (kg)" value={mandiKaatKg} onChangeText={setMandiKaatKg} keyboardType="numeric" placeholder="0" />
                    </View>
                  </View>

                  {(() => {
                    const k = parseFloat(mandiKaantaKg || '0') || 0;
                    const b = parseFloat(mandiBardanaKg || '0') || 0;
                    const m = parseFloat(mandiMazdooriKg || '0') || 0;
                    const c = parseFloat(mandiKaatKg || '0') || 0;
                    const baq = Math.max(0, Number((k - b - m - c).toFixed(2)));
                    const man = Math.floor(baq / (commissionMaundKg || 40));
                    const rem = Number((baq % (commissionMaundKg || 40)).toFixed(2));
                    return (
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 6, padding: 10, borderRadius: 8, backgroundColor: theme.primary + '12', borderWidth: 1, borderColor: theme.primary + '30' }}>
                        <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textSecondary }}>
                          Baqaya Weight: <Text style={{ color: theme.text, fontWeight: '800' }}>{baq.toLocaleString('en-PK')} kg</Text>
                        </Text>
                        <Text style={{ fontSize: 13.5, fontWeight: '800', color: theme.primary }}>
                          Saafi: {man} Man {rem} Kg
                        </Text>
                      </View>
                    );
                  })()}
                </View>
              )}

              {categoryId === 'commission_shop' && billingPaymentType === 'credit' && (
                <View style={{ marginTop: 12, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.backgroundElement }}>
                  <Input
                    label="Paid Now / Half Cash Received (PKR)"
                    value={creditPaidNow}
                    onChangeText={setCreditPaidNow}
                    keyboardType="numeric"
                    placeholder="0"
                  />
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 }}>
                    <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                      Bill Total: PKR {invoiceTotals.total.toLocaleString('en-PK')}
                    </Text>
                    <Text style={{ fontSize: 12.5, fontWeight: '800', color: '#DC2626' }}>
                      Remaining to Khata: PKR {Math.max(0, invoiceTotals.total - Math.max(0, parseFloat(creditPaidNow || '0') || 0)).toLocaleString('en-PK')}
                    </Text>
                  </View>
                </View>
              )}
            </View>

            {/* Calculations Output Box */}
            <View style={[styles.calcOutputBox, { backgroundColor: theme.background, borderColor: theme.border }]}>
              <Text style={[styles.calcTitle, { color: theme.textSecondary }]}>Plan Breakdown</Text>
              
              <View style={styles.calcRow}>
                <Text style={{ color: theme.textSecondary }}>Principal Debt:</Text>
                <Text style={{ fontWeight: '700', color: theme.text }}>PKR {emiCalc.principal.toFixed(2)}</Text>
              </View>
              <View style={styles.calcRow}>
                <Text style={{ color: theme.textSecondary }}>Monthly EMI:</Text>
                <Text style={{ fontWeight: '800', color: theme.primary, fontSize: 16 }}>PKR {emiCalc.monthlyEMI.toFixed(2)} / mo</Text>
              </View>
              <View style={styles.calcRow}>
                <Text style={{ color: theme.textSecondary }}>Total Interest (p.a.):</Text>
                <Text style={{ fontWeight: '600', color: theme.danger }}>PKR {emiCalc.totalInterest.toFixed(2)}</Text>
              </View>
              <View style={styles.calcRow}>
                <Text style={{ color: theme.textSecondary }}>Total Payable:</Text>
                <Text style={{ fontWeight: '700', color: theme.text }}>PKR {emiCalc.totalPayable.toFixed(2)}</Text>
              </View>
              <View style={[styles.divider, { backgroundColor: theme.border, marginVertical: 8 }]} />
              <View style={styles.calcRow}>
                <Text style={{ fontWeight: '700', color: theme.text }}>Total Deal Cost:</Text>
                <Text style={{ fontWeight: '700', color: theme.primary }}>PKR {emiCalc.finalCost.toFixed(2)}</Text>
              </View>

              {categoryId === 'commission_shop' && (
                <View style={{ marginTop: 14, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.backgroundElement }}>
                  <Text style={{ fontSize: 13, fontWeight: '800', color: theme.text, marginBottom: 8 }}>
                    Mandi Parchi / Weight & Deductions
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                    <View style={{ flex: 1, minWidth: 120 }}>
                      <Input
                        label="Serial / Hawala #"
                        value={mandiSerialNo}
                        onChangeText={setMandiSerialNo}
                        placeholder="Auto / e.g. 362"
                      />
                    </View>
                    <View style={{ flex: 1, minWidth: 120 }}>
                      <Input
                        label="Tadaad Bori (Bags)"
                        value={mandiBags}
                        onChangeText={(txt) => {
                          setMandiBags(txt);
                          const bagsNum = parseFloat(txt || '0') || 0;
                          const perBag = mandiBagType === 'jute' ? mandiBardanaPerBagKg : mandiPlasticPerBagKg;
                          setMandiBardanaKg(Number((bagsNum * perBag).toFixed(2)).toString());
                          setMandiMazdooriKg(Number((bagsNum * mandiMazdooriPerBagKg).toFixed(2)).toString());
                        }}
                        keyboardType="number-pad"
                        placeholder="0"
                      />
                    </View>
                    <View style={{ flex: 1, minWidth: 130 }}>
                      <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textSecondary, marginBottom: 6 }}>Bag Type</Text>
                      <View style={{ flexDirection: 'row', gap: 6 }}>
                        {(['jute', 'plastic'] as const).map((bt) => (
                          <TouchableOpacity
                            key={bt}
                            onPress={() => {
                              setMandiBagType(bt);
                              const bagsNum = parseFloat(mandiBags || '0') || 0;
                              const perBag = bt === 'jute' ? mandiBardanaPerBagKg : mandiPlasticPerBagKg;
                              setMandiBardanaKg(Number((bagsNum * perBag).toFixed(2)).toString());
                            }}
                            style={{
                              flex: 1,
                              paddingVertical: 9,
                              borderRadius: 8,
                              borderWidth: 1,
                              alignItems: 'center',
                              backgroundColor: mandiBagType === bt ? theme.primary : theme.background,
                              borderColor: mandiBagType === bt ? theme.primary : theme.border,
                            }}
                          >
                            <Text style={{ fontSize: 11.5, fontWeight: '700', color: mandiBagType === bt ? '#FFF' : theme.text }}>
                              {bt === 'jute' ? 'Jute' : 'Plastic'}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    </View>
                  </View>

                  <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
                    <View style={{ flex: 1, minWidth: 100 }}>
                      <Input label="Kaanta Weight (kg)" value={mandiKaantaKg} onChangeText={setMandiKaantaKg} keyboardType="numeric" placeholder="0" />
                    </View>
                    <View style={{ flex: 1, minWidth: 100 }}>
                      <Input label="Bardana Kaat (kg)" value={mandiBardanaKg} onChangeText={setMandiBardanaKg} keyboardType="numeric" placeholder="0" />
                    </View>
                    <View style={{ flex: 1, minWidth: 100 }}>
                      <Input label="Mazdoori (kg)" value={mandiMazdooriKg} onChangeText={setMandiMazdooriKg} keyboardType="numeric" placeholder="0" />
                    </View>
                    <View style={{ flex: 1, minWidth: 100 }}>
                      <Input label="Kaat (kg)" value={mandiKaatKg} onChangeText={setMandiKaatKg} keyboardType="numeric" placeholder="0" />
                    </View>
                  </View>

                  {(() => {
                    const k = parseFloat(mandiKaantaKg || '0') || 0;
                    const b = parseFloat(mandiBardanaKg || '0') || 0;
                    const m = parseFloat(mandiMazdooriKg || '0') || 0;
                    const c = parseFloat(mandiKaatKg || '0') || 0;
                    const baq = Math.max(0, Number((k - b - m - c).toFixed(2)));
                    const man = Math.floor(baq / (commissionMaundKg || 40));
                    const rem = Number((baq % (commissionMaundKg || 40)).toFixed(2));
                    return (
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 6, padding: 10, borderRadius: 8, backgroundColor: theme.primary + '12', borderWidth: 1, borderColor: theme.primary + '30' }}>
                        <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textSecondary }}>
                          Baqaya Weight: <Text style={{ color: theme.text, fontWeight: '800' }}>{baq.toLocaleString('en-PK')} kg</Text>
                        </Text>
                        <Text style={{ fontSize: 13.5, fontWeight: '800', color: theme.primary }}>
                          Saafi: {man} Man {rem} Kg
                        </Text>
                      </View>
                    );
                  })()}
                </View>
              )}

              {categoryId === 'commission_shop' && billingPaymentType === 'credit' && (
                <View style={{ marginTop: 12, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.backgroundElement }}>
                  <Input
                    label="Paid Now / Half Cash Received (PKR)"
                    value={creditPaidNow}
                    onChangeText={setCreditPaidNow}
                    keyboardType="numeric"
                    placeholder="0"
                  />
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 }}>
                    <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                      Bill Total: PKR {invoiceTotals.total.toLocaleString('en-PK')}
                    </Text>
                    <Text style={{ fontSize: 12.5, fontWeight: '800', color: '#DC2626' }}>
                      Remaining to Khata: PKR {Math.max(0, invoiceTotals.total - Math.max(0, parseFloat(creditPaidNow || '0') || 0)).toLocaleString('en-PK')}
                    </Text>
                  </View>
                </View>
              )}
            </View>

            <Button
              title="Issue Installment Plan"
              variant="primary"
              size="large"
              onPress={handleSaveInstallmentPlan}
              loading={isSavingPlan}
              style={{ marginTop: 12 }}
            />
          </Card>

          {/* Section 2: Installment Finance Tracker List */}
          <Card style={[styles.instCard, { marginTop: 16 }]}>
            <View style={styles.sectionHeaderRow}>
              <Ionicons name="card-outline" size={20} color={theme.primary} />
              <Text style={[styles.instSectionTitle, { color: theme.text }]}>Active Finance Plans</Text>
            </View>

            <View style={[styles.searchWrapper, { backgroundColor: 'transparent', paddingHorizontal: 0 }]}>
              <View style={[styles.searchInputRow, { backgroundColor: theme.background, borderColor: theme.border }]}>
                <Ionicons name="search" size={20} color={theme.textSecondary} />
                <Input
                  placeholder="Search plan by name or phone..."
                  value={searchInstallment}
                  onChangeText={setSearchInstallment}
                  style={styles.searchInput}
                  containerStyle={styles.searchInputContainer}
                />
              </View>

              {categoryId === 'commission_shop' && (
                <View style={{ marginTop: 14, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.backgroundElement }}>
                  <Text style={{ fontSize: 13, fontWeight: '800', color: theme.text, marginBottom: 8 }}>
                    Mandi Parchi / Weight & Deductions
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                    <View style={{ flex: 1, minWidth: 120 }}>
                      <Input
                        label="Serial / Hawala #"
                        value={mandiSerialNo}
                        onChangeText={setMandiSerialNo}
                        placeholder="Auto / e.g. 362"
                      />
                    </View>
                    <View style={{ flex: 1, minWidth: 120 }}>
                      <Input
                        label="Tadaad Bori (Bags)"
                        value={mandiBags}
                        onChangeText={(txt) => {
                          setMandiBags(txt);
                          const bagsNum = parseFloat(txt || '0') || 0;
                          const perBag = mandiBagType === 'jute' ? mandiBardanaPerBagKg : mandiPlasticPerBagKg;
                          setMandiBardanaKg(Number((bagsNum * perBag).toFixed(2)).toString());
                          setMandiMazdooriKg(Number((bagsNum * mandiMazdooriPerBagKg).toFixed(2)).toString());
                        }}
                        keyboardType="number-pad"
                        placeholder="0"
                      />
                    </View>
                    <View style={{ flex: 1, minWidth: 130 }}>
                      <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textSecondary, marginBottom: 6 }}>Bag Type</Text>
                      <View style={{ flexDirection: 'row', gap: 6 }}>
                        {(['jute', 'plastic'] as const).map((bt) => (
                          <TouchableOpacity
                            key={bt}
                            onPress={() => {
                              setMandiBagType(bt);
                              const bagsNum = parseFloat(mandiBags || '0') || 0;
                              const perBag = bt === 'jute' ? mandiBardanaPerBagKg : mandiPlasticPerBagKg;
                              setMandiBardanaKg(Number((bagsNum * perBag).toFixed(2)).toString());
                            }}
                            style={{
                              flex: 1,
                              paddingVertical: 9,
                              borderRadius: 8,
                              borderWidth: 1,
                              alignItems: 'center',
                              backgroundColor: mandiBagType === bt ? theme.primary : theme.background,
                              borderColor: mandiBagType === bt ? theme.primary : theme.border,
                            }}
                          >
                            <Text style={{ fontSize: 11.5, fontWeight: '700', color: mandiBagType === bt ? '#FFF' : theme.text }}>
                              {bt === 'jute' ? 'Jute' : 'Plastic'}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    </View>
                  </View>

                  <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
                    <View style={{ flex: 1, minWidth: 100 }}>
                      <Input label="Kaanta Weight (kg)" value={mandiKaantaKg} onChangeText={setMandiKaantaKg} keyboardType="numeric" placeholder="0" />
                    </View>
                    <View style={{ flex: 1, minWidth: 100 }}>
                      <Input label="Bardana Kaat (kg)" value={mandiBardanaKg} onChangeText={setMandiBardanaKg} keyboardType="numeric" placeholder="0" />
                    </View>
                    <View style={{ flex: 1, minWidth: 100 }}>
                      <Input label="Mazdoori (kg)" value={mandiMazdooriKg} onChangeText={setMandiMazdooriKg} keyboardType="numeric" placeholder="0" />
                    </View>
                    <View style={{ flex: 1, minWidth: 100 }}>
                      <Input label="Kaat (kg)" value={mandiKaatKg} onChangeText={setMandiKaatKg} keyboardType="numeric" placeholder="0" />
                    </View>
                  </View>

                  {(() => {
                    const k = parseFloat(mandiKaantaKg || '0') || 0;
                    const b = parseFloat(mandiBardanaKg || '0') || 0;
                    const m = parseFloat(mandiMazdooriKg || '0') || 0;
                    const c = parseFloat(mandiKaatKg || '0') || 0;
                    const baq = Math.max(0, Number((k - b - m - c).toFixed(2)));
                    const man = Math.floor(baq / (commissionMaundKg || 40));
                    const rem = Number((baq % (commissionMaundKg || 40)).toFixed(2));
                    return (
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 6, padding: 10, borderRadius: 8, backgroundColor: theme.primary + '12', borderWidth: 1, borderColor: theme.primary + '30' }}>
                        <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textSecondary }}>
                          Baqaya Weight: <Text style={{ color: theme.text, fontWeight: '800' }}>{baq.toLocaleString('en-PK')} kg</Text>
                        </Text>
                        <Text style={{ fontSize: 13.5, fontWeight: '800', color: theme.primary }}>
                          Saafi: {man} Man {rem} Kg
                        </Text>
                      </View>
                    );
                  })()}
                </View>
              )}

              {categoryId === 'commission_shop' && billingPaymentType === 'credit' && (
                <View style={{ marginTop: 12, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.backgroundElement }}>
                  <Input
                    label="Paid Now / Half Cash Received (PKR)"
                    value={creditPaidNow}
                    onChangeText={setCreditPaidNow}
                    keyboardType="numeric"
                    placeholder="0"
                  />
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 }}>
                    <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                      Bill Total: PKR {invoiceTotals.total.toLocaleString('en-PK')}
                    </Text>
                    <Text style={{ fontSize: 12.5, fontWeight: '800', color: '#DC2626' }}>
                      Remaining to Khata: PKR {Math.max(0, invoiceTotals.total - Math.max(0, parseFloat(creditPaidNow || '0') || 0)).toLocaleString('en-PK')}
                    </Text>
                  </View>
                </View>
              )}
            </View>

            {filteredInstallments.length === 0 ? (
              <View style={[styles.emptyState, { minHeight: 120 }]}>
                <Text style={{ color: theme.textSecondary, textAlign: 'center' }}>No active installment accounts found.</Text>
              </View>
            ) : (
              filteredInstallments.map(item => {
                const isPaid = item.status === 'completed';
                return (
                  <TouchableOpacity
                    key={item.id}
                    style={[styles.financeRow, { borderBottomColor: theme.border }]}
                    onPress={() => handleOpenPayments(item)}
                    activeOpacity={0.7}
                  >
                    <View style={styles.financeHeader}>
                      <Text style={[styles.financeName, { color: theme.text }]}>{item.customerName}</Text>
                      <View style={[
                        styles.statusBadge, 
                        { backgroundColor: isPaid ? theme.success + '20' : theme.warning + '20' }
                      ]}>
                        <Text style={[
                          styles.statusText, 
                          { color: isPaid ? theme.success : theme.textSecondary }
                        ]}>
                          {item.status.toUpperCase()}
                        </Text>
                      </View>
                    </View>
                    
                    <Text style={{ color: theme.textSecondary, fontSize: 13, marginBottom: 2 }}>
                      Product: {item.productName} ({item.monthsTenure} mo @ {item.interestRate}%)
                    </Text>
                    <Text style={{ color: theme.textSecondary, fontSize: 13, marginBottom: 4 }}>
                      Phone: {item.customerPhone}
                    </Text>
                    
                    <View style={styles.financeMetrics}>
                      <Text style={{ color: theme.primary, fontWeight: '700', fontSize: 14 }}>
                        EMI: PKR {item.monthlyEMI.toFixed(2)}/mo
                      </Text>
                      <Text style={{ color: theme.textSecondary, fontSize: 13 }}>
                        Remaining: <Text style={{ color: theme.danger, fontWeight: '600' }}>PKR {item.remainingAmount.toFixed(2)}</Text>
                      </Text>
                    </View>

                    <Text style={{ fontSize: 12, color: theme.textSecondary, marginTop: 4, fontStyle: 'italic' }}>
                      Next Due Date: {item.nextDueDate}
                    </Text>
                  </TouchableOpacity>
                );
              })
            )}
          </Card>
        </ScrollView>
      )}

      {/* Returns now has dedicated page at /returns accessible via sidebar */}
      {false && (
        <ScrollView style={styles.tabContent} contentContainerStyle={{ padding: 16, paddingBottom: 100 }}>
          {/* Sub-segment selector */}
          <View style={{ flexDirection: 'row', backgroundColor: theme.backgroundElement, padding: 4, borderRadius: 12, marginBottom: 16 }}>
            <TouchableOpacity
              onPress={() => setReturnsSegment('process')}
              style={{
                flex: 1,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                paddingVertical: 10,
                borderRadius: 8,
                backgroundColor: returnsSegment === 'process' ? theme.primary : 'transparent',
              }}
            >
              <Ionicons name="repeat-outline" size={16} color={returnsSegment === 'process' ? '#fff' : theme.textSecondary} />
              <Text style={{ fontSize: 13, fontWeight: '700', color: returnsSegment === 'process' ? '#fff' : theme.textSecondary }}>
                Process Return / Exchange
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => setReturnsSegment('history')}
              style={{
                flex: 1,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                paddingVertical: 10,
                borderRadius: 8,
                backgroundColor: returnsSegment === 'history' ? theme.primary : 'transparent',
              }}
            >
              <Ionicons name="time-outline" size={16} color={returnsSegment === 'history' ? '#fff' : theme.textSecondary} />
              <Text style={{ fontSize: 13, fontWeight: '700', color: returnsSegment === 'history' ? '#fff' : theme.textSecondary }}>
                Logs ({returnsExchanges.length})
              </Text>
            </TouchableOpacity>
          </View>

          {returnsSegment === 'process' ? (
            <View>
              {/* Step 1: Invoice selection */}
              <Card style={[styles.instCard, { marginBottom: 16 }]}>
                <View style={styles.sectionHeaderRow}>
                  <Ionicons name="receipt-outline" size={20} color={theme.primary} />
                  <Text style={[styles.instSectionTitle, { color: theme.text }]}>1. Select Customer Bill / Invoice</Text>
                </View>

                {returnInvoice ? (() => {
                  const inv = returnInvoice as sqlite.Invoice;
                  return (
                    <View style={{ padding: 12, backgroundColor: theme.primary + '10', borderRadius: 12, borderWidth: 1, borderColor: theme.primary + '30', marginBottom: 10 }}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                        <Text style={{ fontSize: 15, fontWeight: '800', color: theme.primary }}>
                          Invoice #{inv.id.substring(0, 8).toUpperCase()}
                        </Text>
                        <TouchableOpacity onPress={() => { setReturnInvoice(null); setReturnItemsList([]); setReturnSelectedItemId(''); }}>
                          <Text style={{ fontSize: 12, fontWeight: '700', color: theme.danger }}>Change Bill</Text>
                        </TouchableOpacity>
                      </View>
                      <Text style={{ color: theme.text, marginTop: 4, fontWeight: '600' }}>
                        Customer: {inv.customerName || 'Walk-in'} {inv.customerPhone ? `(${inv.customerPhone})` : ''}
                      </Text>
                      <Text style={{ color: theme.textSecondary, fontSize: 12, marginTop: 2 }}>
                        Date: {new Date(inv.createdAt).toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' })} · Total: PKR {inv.total.toLocaleString()}
                      </Text>
                    </View>
                  );
                })() : (
                  <View>
                    <Input
                      placeholder="Search recent bills by customer name or phone..."
                      value={searchReturnInvoice}
                      onChangeText={setSearchReturnInvoice}
                    />
                    <Text style={{ fontSize: 11, fontWeight: '700', color: theme.textSecondary, textTransform: 'uppercase', marginBottom: 8, marginTop: 4 }}>
                      Recent Invoices
                    </Text>
                    <ScrollView style={{ maxHeight: 200 }} nestedScrollEnabled>
                      {invoices
                        .filter(inv => !searchReturnInvoice || (inv.customerName || '').toLowerCase().includes(searchReturnInvoice.toLowerCase()) || (inv.customerPhone || '').includes(searchReturnInvoice) || inv.id.toLowerCase().includes(searchReturnInvoice.toLowerCase()))
                        .slice(0, 6)
                        .map(inv => (
                          <TouchableOpacity
                            key={inv.id}
                            onPress={async () => {
                              const itms = await sqlite.getInvoiceItems(inv.id);
                              setReturnInvoice(inv);
                              setReturnItemsList(itms);
                              if (itms.length > 0) setReturnSelectedItemId(itms[0].id);
                            }}
                            style={{
                              padding: 10,
                              borderRadius: 8,
                              backgroundColor: theme.background,
                              borderWidth: 1,
                              borderColor: theme.border,
                              marginBottom: 6,
                              flexDirection: 'row',
                              justifyContent: 'space-between',
                              alignItems: 'center'
                            }}
                          >
                            <View>
                              <Text style={{ fontWeight: '700', color: theme.text, fontSize: 13 }}>
                                #{inv.id.substring(0, 8).toUpperCase()} · {inv.customerName || 'Walk-in'}
                              </Text>
                              <Text style={{ fontSize: 11, color: theme.textSecondary }}>
                                {new Date(inv.createdAt).toLocaleDateString('en-PK', { day: 'numeric', month: 'short' })} {inv.customerPhone ? `· ${inv.customerPhone}` : ''}
                              </Text>
                            </View>
                            <Text style={{ fontWeight: '700', color: theme.primary, fontSize: 13 }}>
                              PKR {inv.total.toLocaleString()}
                            </Text>
                          </TouchableOpacity>
                        ))}
                    </ScrollView>
                  </View>
                )}
              </Card>

              {/* Step 2: Item to return */}
              <Card style={[styles.instCard, { marginBottom: 16 }]}>
                <View style={styles.sectionHeaderRow}>
                  <Ionicons name="cube-outline" size={20} color={theme.primary} />
                  <Text style={[styles.instSectionTitle, { color: theme.text }]}>2. Select Purchased Item to Return</Text>
                </View>

                {returnItemsList.length > 0 ? (
                  <View style={{ gap: 8 }}>
                    {returnItemsList.map(item => {
                      const isSel = returnSelectedItemId === item.id;
                      return (
                        <TouchableOpacity
                          key={item.id}
                          onPress={() => { setReturnSelectedItemId(item.id); setReturnQty('1'); }}
                          style={{
                            padding: 12,
                            borderRadius: 10,
                            borderWidth: 1.5,
                            borderColor: isSel ? theme.primary : theme.border,
                            backgroundColor: isSel ? theme.primary + '10' : theme.background,
                            flexDirection: 'row',
                            justifyContent: 'space-between',
                            alignItems: 'center'
                          }}
                        >
                          <View style={{ flex: 1 }}>
                            <Text style={{ fontWeight: '700', color: theme.text, fontSize: 14 }}>{item.productName}</Text>
                            <Text style={{ fontSize: 12, color: theme.textSecondary, marginTop: 2 }}>
                              Purchased: {item.quantity} units @ PKR {item.price.toLocaleString()} each
                            </Text>
                          </View>
                          <Ionicons name={isSel ? "radio-button-on" : "radio-button-off"} size={20} color={isSel ? theme.primary : theme.textSecondary} />
                        </TouchableOpacity>
                      );
                    })}

                    <View style={{ marginTop: 8 }}>
                      <Input
                        label={`Return Quantity (Max: ${selectedReturnItem?.quantity || 1})`}
                        value={returnQty}
                        onChangeText={setReturnQty}
                        keyboardType="numeric"
                      />
                    </View>
                  </View>
                ) : (
                  <Text style={{ color: theme.textSecondary, textAlign: 'center', paddingVertical: 12 }}>
                    Please select an invoice above to view its items.
                  </Text>
                )}
              </Card>

              {/* Step 3: Action Type — Exchange vs Refund */}
              <Card style={[styles.instCard, { marginBottom: 16 }]}>
                <View style={styles.sectionHeaderRow}>
                  <Ionicons name="swap-horizontal-outline" size={20} color={theme.primary} />
                  <Text style={[styles.instSectionTitle, { color: theme.text }]}>3. Action Type & Policy Check</Text>
                </View>

                <View style={{ flexDirection: 'row', gap: 10, marginBottom: 14 }}>
                  <TouchableOpacity
                    onPress={() => setReturnType('return')}
                    style={{
                      flex: 1,
                      padding: 12,
                      borderRadius: 10,
                      borderWidth: 1.5,
                      borderColor: returnType === 'return' ? theme.danger : theme.border,
                      backgroundColor: returnType === 'return' ? theme.danger + '12' : theme.background,
                      alignItems: 'center',
                      gap: 4
                    }}
                  >
                    <Ionicons name="cash-outline" size={22} color={returnType === 'return' ? theme.danger : theme.textSecondary} />
                    <Text style={{ fontWeight: '700', fontSize: 13, color: returnType === 'return' ? theme.danger : theme.text }}>
                      Return & Refund
                    </Text>
                    <Text style={{ fontSize: 10, color: theme.textSecondary }}>Refund cash / credit</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => setReturnType('exchange')}
                    style={{
                      flex: 1,
                      padding: 12,
                      borderRadius: 10,
                      borderWidth: 1.5,
                      borderColor: returnType === 'exchange' ? theme.primary : theme.border,
                      backgroundColor: returnType === 'exchange' ? theme.primary + '12' : theme.background,
                      alignItems: 'center',
                      gap: 4
                    }}
                  >
                    <Ionicons name="repeat-outline" size={22} color={returnType === 'exchange' ? theme.primary : theme.textSecondary} />
                    <Text style={{ fontWeight: '700', fontSize: 13, color: returnType === 'exchange' ? theme.primary : theme.text }}>
                      Product Exchange
                    </Text>
                    <Text style={{ fontSize: 10, color: theme.textSecondary }}>Swap with other item</Text>
                  </TouchableOpacity>
                </View>

                {/* If Exchange: Select replacement product */}
                {returnType === 'exchange' && (
                  <View style={{ marginBottom: 14 }}>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: theme.text, marginBottom: 6 }}>
                      Select Replacement Product from Store:
                    </Text>
                    <ScrollView style={{ maxHeight: 180 }} nestedScrollEnabled>
                      {products
                        .filter(p => p.id !== selectedReturnItem?.productId && p.quantity > 0)
                        .slice(0, 10)
                        .map(p => {
                          const isSel = returnReplacementProductId === p.id;
                          return (
                            <TouchableOpacity
                              key={p.id}
                              onPress={() => setReturnReplacementProductId(p.id)}
                              style={{
                                padding: 10,
                                borderRadius: 8,
                                borderWidth: 1,
                                borderColor: isSel ? theme.primary : theme.border,
                                backgroundColor: isSel ? theme.primary + '10' : theme.background,
                                marginBottom: 6,
                                flexDirection: 'row',
                                justifyContent: 'space-between',
                                alignItems: 'center'
                              }}
                            >
                              <View>
                                <Text style={{ fontWeight: '700', color: theme.text, fontSize: 13 }}>{p.name}</Text>
                                <Text style={{ fontSize: 11, color: theme.textSecondary }}>In Stock: {p.quantity} units</Text>
                              </View>
                              <Text style={{ fontWeight: '700', color: theme.primary, fontSize: 13 }}>PKR {p.price.toLocaleString()}</Text>
                            </TouchableOpacity>
                          );
                        })}
                    </ScrollView>

                    <View style={{ marginTop: 8 }}>
                      <Input
                        label="Replacement Quantity"
                        value={returnReplacementQty}
                        onChangeText={setReturnReplacementQty}
                        keyboardType="numeric"
                      />
                    </View>
                  </View>
                )}

                {/* Product Condition — as highlighted in user image */}
                <Text style={{ fontSize: 12, fontWeight: '700', color: theme.text, marginBottom: 6, marginTop: 4 }}>
                  Product Condition (Eligibility Check):
                </Text>
                <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
                  <TouchableOpacity
                    onPress={() => setReturnCondition('resellable')}
                    style={{
                      flex: 1,
                      padding: 10,
                      borderRadius: 8,
                      borderWidth: 1,
                      borderColor: returnCondition === 'resellable' ? theme.success : theme.border,
                      backgroundColor: returnCondition === 'resellable' ? theme.success + '15' : theme.background,
                      alignItems: 'center'
                    }}
                  >
                    <Text style={{ fontWeight: '700', fontSize: 12, color: returnCondition === 'resellable' ? theme.success : theme.text }}>
                      Good / Resellable
                    </Text>
                    <Text style={{ fontSize: 10, color: theme.textSecondary, marginTop: 2 }}>Restores back to stock</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => setReturnCondition('damaged')}
                    style={{
                      flex: 1,
                      padding: 10,
                      borderRadius: 8,
                      borderWidth: 1,
                      borderColor: returnCondition === 'damaged' ? theme.danger : theme.border,
                      backgroundColor: returnCondition === 'damaged' ? theme.danger + '15' : theme.background,
                      alignItems: 'center'
                    }}
                  >
                    <Text style={{ fontWeight: '700', fontSize: 12, color: returnCondition === 'damaged' ? theme.danger : theme.text }}>
                      Defective / Damaged
                    </Text>
                    <Text style={{ fontSize: 10, color: theme.textSecondary, marginTop: 2 }}>Does not add to stock</Text>
                  </TouchableOpacity>
                </View>

                {/* Reason tags */}
                <Text style={{ fontSize: 12, fontWeight: '700', color: theme.text, marginBottom: 6 }}>Return Reason:</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
                  {['Size / Fitting Issue', 'Defective / Damaged', 'Customer Mind Change', 'Wrong Item Delivered', 'Service Dissatisfaction'].map(r => (
                    <TouchableOpacity
                      key={r}
                      onPress={() => setReturnReason(r)}
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 5,
                        borderRadius: 16,
                        borderWidth: 1,
                        borderColor: returnReason === r ? theme.primary : theme.border,
                        backgroundColor: returnReason === r ? theme.primaryLight : theme.background,
                      }}
                    >
                      <Text style={{ fontSize: 11, fontWeight: '700', color: returnReason === r ? theme.primary : theme.textSecondary }}>
                        {r}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <Input
                  label="Additional Notes / Remarks"
                  placeholder="Optional details..."
                  value={returnNotes}
                  onChangeText={setReturnNotes}
                />

                {/* Summary calculation breakdown */}
                <View style={[styles.calcOutputBox, { backgroundColor: theme.background, borderColor: theme.border, marginTop: 14 }]}>
                  <Text style={[styles.calcTitle, { color: theme.textSecondary }]}>Settlement Summary</Text>
                  <View style={styles.calcRow}>
                    <Text style={{ color: theme.textSecondary }}>Returned Items Value:</Text>
                    <Text style={{ fontWeight: '700', color: theme.text }}>
                      PKR {((parseInt(returnQty, 10) || 0) * (selectedReturnItem?.price || 0)).toFixed(2)}
                    </Text>
                  </View>
                  {returnType === 'exchange' && (
                    <>
                      <View style={styles.calcRow}>
                        <Text style={{ color: theme.textSecondary }}>Replacement Product Value:</Text>
                        <Text style={{ fontWeight: '700', color: theme.text }}>
                          PKR {((parseInt(returnReplacementQty, 10) || 0) * (selectedReplacementProduct?.price || 0)).toFixed(2)}
                        </Text>
                      </View>
                      <View style={[styles.divider, { backgroundColor: theme.border, marginVertical: 6 }]} />
                      <View style={styles.calcRow}>
                        <Text style={{ fontWeight: '800', color: theme.text }}>
                          {returnCalculations.customerPaysExtra > 0 ? 'Customer Pays Extra:' : returnCalculations.storeRefunds > 0 ? 'Store Refunds to Customer:' : 'Balance Difference:'}
                        </Text>
                        <Text style={{ fontWeight: '800', fontSize: 16, color: returnCalculations.customerPaysExtra > 0 ? theme.primary : theme.success }}>
                          PKR {Math.abs(returnCalculations.differenceAmount).toFixed(2)}
                        </Text>
                      </View>
                    </>
                  )}
                  {returnType === 'return' && (
                    <>
                      <View style={[styles.divider, { backgroundColor: theme.border, marginVertical: 6 }]} />
                      <View style={styles.calcRow}>
                        <Text style={{ fontWeight: '800', color: theme.danger }}>Total Refund Amount:</Text>
                        <Text style={{ fontWeight: '800', fontSize: 16, color: theme.danger }}>
                          PKR {returnCalculations.refundAmount.toFixed(2)}
                        </Text>
                      </View>
                    </>
                  )}
                </View>

                <Button
                  title={returnType === 'exchange' ? 'Confirm Product Exchange' : 'Confirm Return & Refund'}
                  variant="primary"
                  size="large"
                  onPress={handleProcessReturnExchange}
                  loading={processingReturn}
                  style={{ marginTop: 8 }}
                />
              </Card>
            </View>
          ) : (
            /* History view */
            <View>
              <View style={[styles.searchInputRow, { backgroundColor: theme.background, borderColor: theme.border, marginBottom: 14 }]}>
                <Ionicons name="search" size={18} color={theme.textSecondary} />
                <Input
                  placeholder="Search logs by customer, item, or ID..."
                  value={searchReturnsHistory}
                  onChangeText={setSearchReturnsHistory}
                  style={styles.searchInput}
                  containerStyle={styles.searchInputContainer}
                />
              </View>

              {returnsExchanges.length === 0 ? (
                <View style={styles.emptyState}>
                  <Ionicons name="repeat-outline" size={54} color={theme.textSecondary + '60'} />
                  <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
                    No returns or exchanges processed yet.
                  </Text>
                </View>
              ) : (
                returnsExchanges
                  .filter(r => {
                    const q = searchReturnsHistory.toLowerCase();
                    return !q ||
                      (r.customerName || '').toLowerCase().includes(q) ||
                      (r.customerPhone || '').includes(q) ||
                      r.originalProductName.toLowerCase().includes(q) ||
                      (r.replacementProductName || '').toLowerCase().includes(q);
                  })
                  .map(rec => {
                    const isEx = rec.type === 'exchange';
                    return (
                      <Card key={rec.id} style={{ marginBottom: 12, padding: 14 }}>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                          <View style={{
                            paddingHorizontal: 8,
                            paddingVertical: 3,
                            borderRadius: 6,
                            backgroundColor: isEx ? theme.primary + '18' : theme.danger + '18',
                          }}>
                            <Text style={{ fontSize: 11, fontWeight: '800', color: isEx ? theme.primary : theme.danger, textTransform: 'uppercase' }}>
                              {isEx ? 'Exchange' : 'Return & Refund'}
                            </Text>
                          </View>
                          <Text style={{ fontSize: 11, color: theme.textSecondary }}>
                            {new Date(rec.createdAt).toLocaleDateString('en-PK', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                          </Text>
                        </View>

                        <Text style={{ fontSize: 14, fontWeight: '700', color: theme.text }}>
                          Customer: {rec.customerName || 'Walk-in'} {rec.customerPhone ? `(${rec.customerPhone})` : ''}
                        </Text>
                        {rec.invoiceId && (
                          <Text style={{ fontSize: 11, color: theme.textSecondary, marginTop: 1 }}>
                            Invoice Ref: #{rec.invoiceId.replace(/^inv_/i, '').toUpperCase()}
                          </Text>
                        )}

                        <View style={{ marginVertical: 8, padding: 8, backgroundColor: theme.background, borderRadius: 8 }}>
                          <Text style={{ fontSize: 12, color: theme.text, fontWeight: '600' }}>
                            Returned: {rec.quantity}x {rec.originalProductName}
                          </Text>
                          <Text style={{ fontSize: 11, color: rec.condition === 'resellable' ? theme.success : theme.danger, marginTop: 2 }}>
                            Condition: {rec.condition === 'resellable' ? 'Restocked to Inventory' : 'Damaged (Not Restocked)'}
                          </Text>

                          {isEx && rec.replacementProductName && (
                            <Text style={{ fontSize: 12, color: theme.primary, fontWeight: '700', marginTop: 4 }}>
                              Replacement: {rec.replacementQuantity}x {rec.replacementProductName}
                            </Text>
                          )}
                        </View>

                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                          <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                            Reason: {rec.reason || 'Customer request'}
                          </Text>
                          <Text style={{ fontSize: 13, fontWeight: '800', color: isEx ? theme.primary : theme.danger }}>
                            {isEx ? (rec.differenceAmount ? (rec.differenceAmount > 0 ? `+PKR ${rec.differenceAmount.toFixed(0)}` : `-PKR ${Math.abs(rec.differenceAmount).toFixed(0)}`) : 'Even Exchange') : `Refund: PKR ${(rec.refundAmount || 0).toFixed(0)}`}
                          </Text>
                        </View>

                        <View style={{ marginTop: 8, flexDirection: 'row', justifyContent: 'flex-end' }}>
                          <TouchableOpacity
                            style={{
                              flexDirection: 'row',
                              alignItems: 'center',
                              gap: 6,
                              paddingVertical: 5,
                              paddingHorizontal: 10,
                              backgroundColor: theme.primary + '15',
                              borderRadius: 6,
                              borderWidth: 1,
                              borderColor: theme.primary + '30',
                            }}
                            onPress={() => {
                              setSelectedReturnRecord(rec);
                              setReturnReceiptModalVisible(true);
                            }}
                          >
                            <Ionicons name="receipt-outline" size={14} color={theme.primary} />
                            <Text style={{ fontSize: 11, fontWeight: '700', color: theme.primary }}>
                              View & Print Slip
                            </Text>
                          </TouchableOpacity>
                        </View>
                      </Card>
                    );
                  })
              )}
            </View>
          )}
        </ScrollView>
      )}

      {/* ==========================================
          INSTALLMENT PAYMENT HISTORY & LOGGER MODAL
          ========================================== */}
      <Modal
        visible={showPaymentModal}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowPaymentModal(false)}
      >
        <View style={styles.pickerOverlay}>
          <View style={[styles.pickerContainer, { backgroundColor: theme.backgroundElement }]}>
            <View style={styles.pickerHeader}>
              <Text style={[styles.pickerTitle, { color: theme.text }]}>Installment Ledger</Text>
              <TouchableOpacity onPress={() => setShowPaymentModal(false)}>
                <Ionicons name="close" size={24} color={theme.text} />
              </TouchableOpacity>
            </View>

            {selectedAccount && (
              <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled">
                <Card style={{ marginBottom: 16 }}>
                  <Text style={[styles.invoiceId, { color: theme.text, fontSize: 18, marginBottom: 6 }]}>
                    {selectedAccount.customerName}
                  </Text>
                  <Text style={{ color: theme.textSecondary, marginBottom: 4 }}>
                    Plan Ref: {selectedAccount.productName}
                  </Text>
                  <Text style={{ color: theme.textSecondary, marginBottom: 4 }}>
                    Total Plan Cost: PKR {selectedAccount.totalAmount} (Down: PKR {selectedAccount.downPayment})
                  </Text>
                  <Text style={{ color: theme.textSecondary, marginBottom: 4 }}>
                    Monthly EMI Due: PKR {selectedAccount.monthlyEMI}
                  </Text>
                  <Text style={{ fontSize: 16, fontWeight: '700', color: theme.primary, marginTop: 6 }}>
                    Remaining Balance: PKR {selectedAccount.remainingAmount.toFixed(2)}
                  </Text>
                </Card>

                {/* Log Payment Form */}
                {selectedAccount.remainingAmount > 0 && (
                  <Card style={{ marginBottom: 16, borderColor: theme.border, borderWidth: 1 }}>
                    <Text style={{ fontWeight: '700', color: theme.text, marginBottom: 12 }}>Log Customer Payment</Text>
                    <Input
                      label="Amount Paid (PKR )"
                      placeholder="e.g. 5000"
                      value={payAmount}
                      onChangeText={setPayAmount}
                      keyboardType="numeric"
                    />
                    <Input
                      label="Payment Notes"
                      placeholder="e.g. Month 2 EMI Payment"
                      value={payNotes}
                      onChangeText={setPayNotes}
                    />
                    <Button
                      title="Confirm Payment"
                      variant="primary"
                      size="large"
                      onPress={handleLogPayment}
                      loading={loggingPayment}
                      style={{ marginTop: 8 }}
                    />
                  </Card>
                )}

                {/* Payments Log list */}
                <Text style={{ fontWeight: '700', color: theme.text, marginBottom: 8, paddingLeft: 4 }}>Payment Logs</Text>
                {paymentHistory.length === 0 ? (
                  <Text style={{ color: theme.textSecondary, textAlign: 'center', marginVertical: 12 }}>No payments recorded yet.</Text>
                ) : (
                  paymentHistory.map(pmt => (
                    <Card key={pmt.id} style={{ marginBottom: 8, padding: 12 }}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
                        <Text style={{ fontWeight: '700', color: theme.success }}>+ PKR {pmt.amountPaid.toFixed(2)}</Text>
                        <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                          {new Date(pmt.paymentDate).toLocaleDateString('en-IN', {
                            day: 'numeric',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit'
                          })}
                        </Text>
                      </View>
                      {pmt.notes ? (
                        <Text style={{ fontSize: 13, color: theme.textSecondary }}>{pmt.notes}</Text>
                      ) : null}
                    </Card>
                  ))
                )}

                {user?.role !== 'cashier' && (
                  <Button
                    title="Cancel Installment Plan"
                    variant="outline"
                    size="large"
                    onPress={() => handleDeletePlan(selectedAccount.id)}
                    style={{ marginTop: 24, borderColor: theme.danger }}
                  />
                )}
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>


      {/* ==========================================
          PRODUCT PICKER MODAL
          ========================================== */}
      <Modal
        visible={productPickerVisible}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setProductPickerVisible(false)}
      >
        <View style={styles.pickerOverlay}>
          <Card style={[styles.pickerContainer, { backgroundColor: theme.backgroundElement }]}>
            <View style={styles.pickerHeader}>
              <Text style={[styles.pickerTitle, { color: theme.text }]}>Select Product</Text>
              <TouchableOpacity onPress={() => setProductPickerVisible(false)}>
                <Ionicons name="close" size={24} color={theme.text} />
              </TouchableOpacity>
            </View>

            {/* Inline Search Product */}
            <View style={[styles.pickerSearch, { backgroundColor: theme.background, borderColor: theme.border }]}>
              <Ionicons name="search" size={18} color={theme.textSecondary} />
              <Input
                placeholder="Search products..."
                value={searchProduct}
                onChangeText={setSearchProduct}
                style={styles.pickerSearchInput}
                containerStyle={styles.pickerSearchInputContainer}
              />
            </View>

            {selectedProduct ? (
              // Quantity & Price configuration screen
              <View style={styles.pickerConfig}>
                <View style={[styles.selectedProductCard, { backgroundColor: theme.background, borderColor: theme.border }]}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.selectedProdName, { color: theme.text }]}>
                        {selectedProduct.name}
                      </Text>
                      <Text style={[styles.selectedProdStock, { color: selectedProduct.quantity <= selectedProduct.lowStockThreshold ? theme.danger : theme.textSecondary }]}>
                        {categoryId === 'commission_shop' && (selectedProduct as any)._isCommissionStock
                          ? (() => {
                              const remG = (selectedProduct as any)._remainingGrams || 0;
                              const { maunds, kg } = fromGrams(remG, commissionMaundKg);
                              return `Stock: ${(remG / 1000).toLocaleString('en-PK')} kg (${maunds} Man ${kg} Kg) available`;
                            })()
                          : `Stock: ${selectedProduct.quantity} units available`}
                      </Text>
                    </View>
                    {canViewProfit && (() => {
                      const selPp = getProductPurchasePrice(selectedProduct);
                      return selPp > 0 ? (
                        <View style={{ alignItems: 'flex-end', backgroundColor: theme.primary + '15', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8 }}>
                          <Text style={{ fontSize: 10, fontWeight: '800', color: theme.primary }}>PURCHASE PRICE</Text>
                          <Text style={{ fontSize: 13, fontWeight: '900', color: theme.primary, marginTop: 1 }}>
                            PKR {selPp.toLocaleString('en-PK')}{categoryId === 'commission_shop' ? ' / Man' : ''}
                          </Text>
                        </View>
                      ) : null;
                    })()}
                  </View>
                </View>

                {categoryId === 'commission_shop' && (
                  <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
                    {([
                      ['kg', 'Kg'],
                      ['maund', `Man (${commissionMaundKg}kg)`],
                      ['ton', 'Ton (1000kg)'],
                    ] as const).map(([u, lbl]) => {
                      const active = selectedWeightUnit === u;
                      return (
                        <TouchableOpacity
                          key={u}
                          onPress={() => {
                            if (selectedWeightUnit === u) return;
                            const oldKg = selectedWeightUnit === 'maund' ? commissionMaundKg : selectedWeightUnit === 'ton' ? 1000 : 1;
                            const newKg = u === 'maund' ? commissionMaundKg : u === 'ton' ? 1000 : 1;
                            const curP = parseFloat(selectedPrice || '0') || 0;
                            if (curP > 0) {
                              const converted = (curP / oldKg) * newKg;
                              setSelectedPrice(Number.isInteger(converted) ? String(converted) : converted.toFixed(2));
                            }
                            setSelectedWeightUnit(u);
                          }}
                          style={{
                            flex: 1,
                            paddingVertical: 8,
                            borderRadius: 8,
                            borderWidth: 1,
                            alignItems: 'center',
                            backgroundColor: active ? theme.primary : theme.background,
                            borderColor: active ? theme.primary : theme.border,
                          }}
                        >
                          <Text style={{ color: active ? '#FFF' : theme.text, fontWeight: '700', fontSize: 12 }}>{lbl}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                )}

                <View style={styles.rowInputs}>
                  <View style={styles.halfInput}>
                    <Input
                      label={
                        categoryId === 'commission_shop'
                          ? `Sale Price (PKR / ${selectedWeightUnit === 'maund' ? 'Man' : selectedWeightUnit === 'ton' ? 'Ton' : 'Kg'})`
                          : 'Sale Price (PKR )'
                      }
                      value={selectedPrice}
                      onChangeText={setSelectedPrice}
                      keyboardType="numeric"
                    />
                  </View>
                  <View style={styles.halfInput}>
                    <Input
                      label={
                        categoryId === 'commission_shop'
                          ? `Weight (${selectedWeightUnit === 'maund' ? 'Man' : selectedWeightUnit === 'ton' ? 'Ton' : 'Kg'})`
                          : 'Quantity'
                      }
                      value={selectedQty}
                      onChangeText={setSelectedQty}
                      keyboardType="numeric"
                    />
                  </View>
                </View>

                <View style={styles.pickerActionsRow}>
                  <Button
                    title="Back"
                    variant="outline"
                    onPress={() => setSelectedProduct(null)}
                    style={styles.pickerConfigBackBtn}
                  />
                  <Button
                    title="Add to Invoice"
                    variant="primary"
                    onPress={handleAddProductToInvoice}
                    style={styles.pickerConfigAddBtn}
                  />
                </View>
              </View>
            ) : (
              // Products listing
              <FlatList
                data={filteredProducts}
                keyExtractor={item => item.id}
                contentContainerStyle={styles.pickerList}
                ListEmptyComponent={
                  <View style={styles.emptyState}>
                    <Ionicons name="cube-outline" size={40} color={theme.textSecondary + '60'} />
                    <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
                      No products found. Add them first in the Products tab.
                    </Text>
                  </View>
                }
                renderItem={({ item }) => {
                  const itemPp = getProductPurchasePrice(item);
                  const itemProfit = item.price - itemPp;
                  return (
                    <TouchableOpacity
                      style={[styles.pickerProductItem, { borderBottomColor: theme.border }]}
                      onPress={() => handleSelectProduct(item)}
                      activeOpacity={0.7}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.pickerProdName, { color: theme.text }]}>{item.name}</Text>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2, flexWrap: 'wrap' }}>
                          <Text style={[styles.pickerProdStock, { color: item.quantity <= item.lowStockThreshold ? theme.danger : theme.textSecondary }]}>
                            Stock: {item.quantity} left
                          </Text>
                          {canViewProfit && itemPp > 0 && (
                            <Text style={{ fontSize: 11, color: theme.textSecondary, fontWeight: '600' }}>
                              Purchase: PKR {itemPp.toLocaleString('en-PK')}
                            </Text>
                          )}
                        </View>
                      </View>
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text style={[styles.pickerProdPrice, { color: theme.primary }]}>
                          PKR {item.price.toLocaleString('en-PK')}
                        </Text>
                        {canViewProfit && itemPp > 0 && (
                          <Text style={{ fontSize: 10.5, fontWeight: '700', color: itemProfit >= 0 ? theme.success : theme.danger }}>
                            {itemProfit >= 0 ? `+PKR ${itemProfit.toLocaleString('en-PK')} profit` : `Loss PKR ${Math.abs(itemProfit).toLocaleString('en-PK')}`}
                          </Text>
                        )}
                      </View>
                    </TouchableOpacity>
                  );
                }}
              />
            )}
          </Card>
        </View>
      </Modal>

      {/* Invoice Actions & PDF/Thermal print preview popup */}
      <ReceiptModal
        visible={receiptVisible}
        invoice={selectedInvoice}
        items={selectedInvoiceItems}
        onExchangeReturn={async () => {
          setReceiptVisible(false);
          router.push('/returns' as any);
        }}
        onClose={() => {
          setReceiptVisible(false);
          setSelectedInvoice(null);
          setSelectedInvoiceItems([]);
          refreshData(); // Refresh metrics
        }}
      />

      {/* Return & Exchange Thermal Receipt / Share Modal */}
      <ReturnExchangeReceiptModal
        visible={returnReceiptModalVisible}
        record={selectedReturnRecord}
        onClose={() => {
          setReturnReceiptModalVisible(false);
          setSelectedReturnRecord(null);
        }}
      />
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  tabBar: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0,0,0,0.05)',
  },
  tab: {
    flex: 1,
    paddingVertical: 14,
    alignItems: 'center',
    borderBottomWidth: 3,
    borderBottomColor: 'transparent',
  },
  tabText: {
    fontSize: 14,
    fontWeight: '700',
  },
  tabContent: {
    flex: 1,
  },
  searchWrapper: {
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0,0,0,0.05)',
  },
  searchInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    height: 48,
  },
  searchInputContainer: {
    flex: 1,
    marginVertical: 0,
  },
  searchInput: {
    fontSize: 14,
    height: '100%',
  },
  listContent: {
    padding: 16,
    paddingBottom: 100,
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
  },
  emptyText: {
    fontSize: 14,
    textAlign: 'center',
    marginTop: 12,
    lineHeight: 20,
    paddingHorizontal: 32,
    fontWeight: '500',
  },
  invoiceCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    marginVertical: 6,
  },
  invoiceInfo: {
    flex: 1.2,
  },
  invoiceTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  invoiceId: {
    fontSize: 15,
    fontWeight: '800',
  },
  invoiceDate: {
    fontSize: 11,
    fontWeight: '600',
  },
  customerText: {
    fontSize: 13,
    fontWeight: '500',
    marginBottom: 6,
  },
  invoiceAmount: {
    fontSize: 15,
    fontWeight: '700',
  },
  invoiceActions: {
    flexDirection: 'row',
    gap: 8,
  },
  invoiceActionBtn: {
    width: 36,
    height: 36,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  formScrollContainer: {
    padding: 16,
    paddingBottom: 100,
  },
  formCard: {
    padding: 16,
    marginVertical: 6,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '800',
    marginBottom: 12,
  },
  rowInputs: {
    flexDirection: 'row',
    gap: 12,
  },
  halfInput: {
    flex: 1,
  },
  itemsHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  addItemBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 8,
    gap: 4,
  },
  addItemBadgeText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  emptyTableState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 24,
  },
  emptyTableText: {
    fontSize: 13,
    textAlign: 'center',
    fontWeight: '500',
  },
  table: {
    width: '100%',
  },
  tableHeader: {
    flexDirection: 'row',
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  thName: {
    flex: 1.5,
    fontSize: 12,
    fontWeight: '700',
  },
  thQty: {
    flex: 0.5,
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
  },
  thPrice: {
    flex: 0.8,
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'right',
  },
  thTotal: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'right',
  },
  thAction: {
    width: 30,
  },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  tdName: {
    flex: 1.5,
    fontSize: 13,
    fontWeight: '600',
  },
  tdQty: {
    flex: 0.5,
    fontSize: 13,
    textAlign: 'center',
    fontWeight: '600',
  },
  tdPrice: {
    flex: 0.8,
    fontSize: 13,
    textAlign: 'right',
    fontWeight: '600',
  },
  tdTotal: {
    flex: 1,
    fontSize: 13,
    textAlign: 'right',
  },
  tdAction: {
    width: 30,
    alignItems: 'flex-end',
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginVertical: 6,
  },
  summaryLabel: {
    fontSize: 14,
    fontWeight: '600',
  },
  summaryVal: {
    fontSize: 14,
    fontWeight: '700',
  },
  discountInputContainer: {
    width: 110,
    marginVertical: 0,
    marginLeft: 8,
    flexShrink: 0,
  },
  discountInput: {
    width: 110,
    height: 40,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    textAlign: 'right',
    fontSize: 14,
    fontWeight: '700',
    flexShrink: 0,
    ...Platform.select({
      web: { outlineStyle: 'none' } as any,
      default: {},
    }),
  },
  divider: {
    height: 1,
    width: '100%',
    marginVertical: 12,
  },
  grandLabel: {
    fontSize: 16,
    fontWeight: '800',
  },
  grandVal: {
    fontSize: 18,
    fontWeight: '800',
  },
  saveInvoiceBtn: {
    marginTop: 20,
    width: '100%',
  },
  // Profit breakdown (owner only)
  profitBox: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginTop: 12,
    gap: 6,
  },
  profitHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 4,
    paddingBottom: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(100,100,100,0.2)',
  },
  profitHeaderText: {
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  profitRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  profitLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  profitVal: {
    fontSize: 13,
    fontWeight: '700',
  },
  profitItemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingLeft: 8,
    marginTop: 2,
  },
  profitItemName: {
    fontSize: 11,
    flex: 1,
    marginRight: 8,
  },
  profitItemVal: {
    fontSize: 11,
    fontWeight: '700',
  },
  pickerOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: Platform.OS === 'web' ? 'center' : 'flex-end',
    alignItems: Platform.OS === 'web' ? 'center' : 'stretch',
    padding: Platform.OS === 'web' ? 20 : 0,
  },
  pickerContainer: {
    borderBottomLeftRadius: Platform.OS === 'web' ? 24 : 0,
    borderBottomRightRadius: Platform.OS === 'web' ? 24 : 0,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 24,
    height: Platform.OS === 'web' ? 'auto' : '80%',
    maxHeight: Platform.OS === 'web' ? '90%' : '85%',
    width: Platform.OS === 'web' ? '100%' : '100%',
    maxWidth: Platform.OS === 'web' ? 640 : undefined,
    alignSelf: Platform.OS === 'web' ? 'center' : 'auto',
  },
  pickerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  pickerTitle: {
    fontSize: 18,
    fontWeight: '800',
  },
  pickerSearch: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    height: 46,
    marginBottom: 16,
  },
  pickerSearchInputContainer: {
    flex: 1,
    marginVertical: 0,
  },
  pickerSearchInput: {
    fontSize: 14,
    height: '100%',
  },
  pickerList: {
    paddingBottom: 20,
  },
  pickerProductItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  pickerProdName: {
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 2,
  },
  pickerProdStock: {
    fontSize: 12,
    fontWeight: '600',
  },
  pickerProdPrice: {
    fontSize: 15,
    fontWeight: '700',
  },
  pickerConfig: {
    paddingVertical: 8,
  },
  selectedProductCard: {
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.05)',
    backgroundColor: 'rgba(0,0,0,0.02)',
    marginBottom: 16,
  },
  selectedProdName: {
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 4,
  },
  selectedProdStock: {
    fontSize: 13,
    fontWeight: '600',
  },
  pickerActionsRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 16,
  },
  pickerConfigBackBtn: {
    flex: 1,
  },
  pickerConfigAddBtn: {
    flex: 1.5,
  },
  // Installments stylesheet extensions
  instCard: {
    padding: 16,
    borderRadius: 16,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 16,
  },
  instSectionTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  formGridRow: {
    flexDirection: 'row',
    gap: 12,
  },
  calcOutputBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
    marginTop: 8,
    marginBottom: 12,
  },
  calcTitle: {
    fontSize: 12,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 10,
  },
  calcRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 4,
  },
  financeRow: {
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  financeHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  financeName: {
    fontSize: 15,
    fontWeight: '700',
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '700',
  },
  financeMetrics: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  scBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
  },
  customItemBox: {
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginVertical: 10,
  },
  customItemNameInput: {
    flex: 1,
    minHeight: 38,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    fontSize: 12.5,
  },
  customItemPriceInput: {
    width: 95,
    minHeight: 38,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    fontSize: 12.5,
  },
  customItemQtyInput: {
    width: 55,
    minHeight: 38,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 8,
    textAlign: 'center',
    fontSize: 12.5,
  },
  customItemAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 14,
    minHeight: 38,
    borderRadius: 8,
    justifyContent: 'center',
  },
});
