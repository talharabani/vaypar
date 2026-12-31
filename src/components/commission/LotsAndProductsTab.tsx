import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { useAuth } from '../../context/AuthContext';
import { useDatabase } from '../../context/DatabaseContext';
import { useTheme } from '../../hooks/use-theme';
import * as commissionDb from '../../services/commissionDb';
import type {
  CommissionGrade,
  CommissionLot,
  CommissionParty,
  CommissionPaymentMethod,
  CommissionProduct,
  CommissionSettings,
  StockAdjustmentType,
} from '../../services/commissionDb';
import {
  generateStockInPurchaseSlipHTML,
  printA4Html,
  printStockInThermalSlip,
  type StockInPurchaseSlipData,
} from '../../services/commissionPrinting';
import {
  BagType,
  calculateDefaultBardanaGrams,
  calculateDefaultMazdooriGrams,
  calculateParchiBreakdown,
  formatPaisa,
  formatWeight,
  fromGrams,
  toGrams,
  toPaisa,
} from '../../services/commissionMath';
import { Button } from '../Button';
import { Card } from '../Card';
import { Input } from '../Input';
import { validateCustomerPhone } from '../../utils/phoneUtils';

export function LotsAndProductsTab({
  businessId,
  settings,
  grades,
  createdBy,
  initialAction,
}: {
  businessId: string;
  settings: CommissionSettings;
  grades: CommissionGrade[];
  createdBy: string;
  initialAction?: string;
}) {
  const { user } = useAuth();
  const { products: dbProducts, addProduct, editProduct, refreshData } = useDatabase();
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const isDesktop = width >= 900;
  const maundKg = settings.maundKg || 40;
  const jutePerBagGrams = settings.bardanaGramsPerBag ?? 2250;
  const plasticPerBagGrams = settings.plasticBardanaGramsPerBag ?? 1250;
  const mazdooriPerBagGrams = settings.mazdooriGramsPerBag ?? 500;
  const activeGrades = useMemo(() => grades.filter((g) => g.active === 1), [grades]);
  const handledActionRef = useRef<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [lots, setLots] = useState<CommissionLot[]>([]);
  const [products, setProducts] = useState<CommissionProduct[]>([]);
  const [farmers, setFarmers] = useState<CommissionParty[]>([]);
  const [stockSearch, setStockSearch] = useState('');
  const [selectedCommodityFilter, setSelectedCommodityFilter] = useState<string | null>(null);

  // Buy / Add Stock Modal (Purchase from Zamindar / Aarhtiya / Others)
  const [stockModalOpen, setStockModalOpen] = useState(false);
  const [lotDate, setLotDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [supplierType, setSupplierType] = useState<'farmer' | 'aarhti' | 'other'>('farmer');
  const [farmerName, setFarmerName] = useState('');
  const [farmerPhone, setFarmerPhone] = useState('');
  const [selectedFarmerId, setSelectedFarmerId] = useState('');
  const [jinsName, setJinsName] = useState('');
  const [lotGradeName, setLotGradeName] = useState(activeGrades[0]?.name || 'A');
  const [bagType, setBagType] = useState<BagType>('jute');
  const [lotBags, setLotBags] = useState('');
  const [kaantaMaunds, setKaantaMaunds] = useState('');
  const [kaantaKg, setKaantaKg] = useState('');
  const [bardanaKg, setBardanaKg] = useState('0');
  const [bardanaManual, setBardanaManual] = useState(false);
  const [mazdooriKg, setMazdooriKg] = useState('0');
  const [mazdooriManual, setMazdooriManual] = useState(false);
  const [kaatKg, setKaatKg] = useState('0');
  const [purchaseRate, setPurchaseRate] = useState('');
  const [paidNow, setPaidNow] = useState('0');
  const [paymentDueDate, setPaymentDueDate] = useState('');
  const [payMethod, setPayMethod] = useState<CommissionPaymentMethod>('cash');
  const [vehicleNo, setVehicleNo] = useState('');
  const [notes, setNotes] = useState('');
  const [stockFormError, setStockFormError] = useState<string | null>(null);
  const [stockSlipPreview, setStockSlipPreview] = useState<StockInPurchaseSlipData | null>(null);
  const [selectedLotDetail, setSelectedLotDetail] = useState<CommissionLot | null>(null);

  // Adjustment Modal
  const [adjModalLot, setAdjModalLot] = useState<CommissionLot | null>(null);
  const [adjType, setAdjType] = useState<StockAdjustmentType>('shortage');
  const [adjMaunds, setAdjMaunds] = useState('0');
  const [adjKg, setAdjKg] = useState('0');
  const [adjDirection, setAdjDirection] = useState<'deduct' | 'add'>('deduct');
  const [adjReason, setAdjReason] = useState('');
  const [adjError, setAdjError] = useState<string | null>(null);
  const [adjMinMan, setAdjMinMan] = useState('');

  // Edit Stock Modal
  const [editLot, setEditLot] = useState<CommissionLot | null>(null);
  const [editProductName, setEditProductName] = useState('');
  const [editGradeName, setEditGradeName] = useState('');
  const [editBags, setEditBags] = useState('0');
  const [editRate, setEditRate] = useState('0');
  const [editVehicle, setEditVehicle] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editMinMan, setEditMinMan] = useState('');
  const [editError, setEditError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [l, p, f] = await Promise.all([
        commissionDb.getLots(businessId),
        commissionDb.getCommissionProducts(businessId, false),
        commissionDb.getParties(businessId),
      ]);
      setLots(l);
      setProducts(p);
      setFarmers(f);
    } catch (err) {
      console.error('[Stock] Failed to load:', err);
      Alert.alert('Error', 'Failed to load stock.');
    } finally {
      setLoading(false);
    }
  }, [businessId]);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData])
  );

  const openBuyStockModal = useCallback(() => {
    setLotDate(new Date().toISOString().split('T')[0]);
    setSupplierType('farmer');
    setSelectedFarmerId('');
    setFarmerName('');
    setFarmerPhone('');
    setJinsName('');
    setLotGradeName(activeGrades[0]?.name || 'A');
    setBagType('jute');
    setLotBags('');
    setKaantaMaunds('');
    setKaantaKg('');
    setBardanaKg('0');
    setBardanaManual(false);
    setMazdooriKg('0');
    setMazdooriManual(false);
    setKaatKg('0');
    setPurchaseRate('');
    setPaidNow('0');
    setPaymentDueDate('');
    setPayMethod('cash');
    setVehicleNo('');
    setNotes('');
    setStockFormError(null);
    setStockModalOpen(true);
  }, [activeGrades]);

  useEffect(() => {
    if (!initialAction) {
      handledActionRef.current = null;
      return;
    }
    if ((initialAction === 'addStock' || initialAction === 'addProduct') && !loading && handledActionRef.current !== initialAction) {
      handledActionRef.current = initialAction;
      openBuyStockModal();
      try {
        router.setParams({ action: undefined } as any);
      } catch {}
    }
  }, [initialAction, loading, openBuyStockModal]);

  const applyBagAuto = (bagsVal: string, nextType: BagType, forceBardana = false) => {
    const bags = parseFloat(bagsVal || '0') || 0;
    const perBag = nextType === 'jute' ? jutePerBagGrams : plasticPerBagGrams;
    if (!bardanaManual || forceBardana) {
      setBardanaKg((calculateDefaultBardanaGrams(bags, perBag) / 1000).toString());
    }
    if (!mazdooriManual) {
      setMazdooriKg((calculateDefaultMazdooriGrams(bags, mazdooriPerBagGrams) / 1000).toString());
    }
  };

  const kaantaGrams = Math.max(
    0,
    Math.round(
      (parseFloat(kaantaMaunds || '0') || 0) * maundKg * 1000 +
        (parseFloat(kaantaKg || '0') || 0) * 1000
    )
  );
  const bardanaGrams = Math.max(0, Math.round((parseFloat(bardanaKg || '0') || 0) * 1000));
  const mazdooriGrams = Math.max(0, Math.round((parseFloat(mazdooriKg || '0') || 0) * 1000));
  const kaatGrams = Math.max(0, Math.round((parseFloat(kaatKg || '0') || 0) * 1000));
  const ratePaisa = toPaisa(parseFloat(purchaseRate || '0'));

  const calc = calculateParchiBreakdown({
    kaantaGrams,
    bardanaGrams,
    mazdooriGrams,
    kaatGrams,
    ratePerManPaisa: ratePaisa,
    maundKg,
  });

  const handleSaveStock = async () => {
    setStockFormError(null);
    const cleanJins = jinsName.trim();
    if (!cleanJins) {
      const msg = 'Please enter the Jins / Commodity Name (e.g. Basmati Paddy, Cotton).';
      setStockFormError(msg);
      if (Platform.OS !== 'web') Alert.alert('Jins Name Required', msg);
      return;
    }
    if (farmerPhone.trim()) {
      const phoneCheck = validateCustomerPhone(farmerPhone, '+92');
      if (!phoneCheck.isValid) {
        const msg = phoneCheck.error || 'Enter a valid Pakistani phone number (e.g. 0300-1234567).';
        setStockFormError(msg);
        if (Platform.OS !== 'web') Alert.alert('Invalid Phone', msg);
        return;
      }
    }
    if (calc.baqayaGrams <= 0) {
      const msg = 'Baqaya Wazan must be greater than 0 kg.';
      setStockFormError(msg);
      if (Platform.OS !== 'web') Alert.alert('Invalid Weight', msg);
      return;
    }

    try {
      const product = await commissionDb.upsertCommissionProduct(businessId, {
        name: cleanJins,
        category: 'Grain',
        defaultGradeName: lotGradeName || 'A',
        ratePaisa: ratePaisa,
        rateUnit: 'maund',
      });
      // Find or create Farmer / Zamindar by Name + Phone
      let supplierId = selectedFarmerId;
      let supplierName = farmerName.trim();
      const cleanPhone = farmerPhone.trim();

      if (!supplierId && supplierName) {
        const existing = farmers.find(
          (f) =>
            (cleanPhone && f.phone === cleanPhone) ||
            f.name.toLowerCase() === supplierName.toLowerCase()
        );
        if (existing) {
          supplierId = existing.id;
          supplierName = existing.name;
        } else {
          const partyRole = supplierType === 'aarhti' ? 'aarhti' : supplierType === 'other' ? 'both' : 'farmer';
          const created = await commissionDb.upsertParty(businessId, {
            name: supplierName,
            phone: cleanPhone,
            role: partyRole,
            openingBalancePaisa: 0,
          });
          supplierId = created.id;
          supplierName = created.name;
        }
      } else if (supplierId) {
        const f = farmers.find((x) => x.id === supplierId);
        if (f) supplierName = f.name;
      }

      const lot = await commissionDb.createLot(businessId, {
        lotDate,
        supplierId,
        supplierName,
        productId: product.id,
        productName: product.name,
        gradeName: lotGradeName,
        ownership: 'own',
        trackingMode: 'weight',
        grossGrams: kaantaGrams,
        bagCount: parseInt(lotBags || '0', 10) || 0,
        bardanaDeductionGrams: bardanaGrams,
        kattDeductionGrams: mazdooriGrams + kaatGrams,
        purchaseRatePaisa: ratePaisa,
        purchaseRateUnit: 'maund',
        vehicleNumber: vehicleNo.trim(),
        notes: notes.trim(),
      });

      // Sync purchased stock into Products / Inventory catalog (sqlite.products)
      try {
        const addedKg = Math.round(calc.baqayaGrams / 1000);
        const rateRs = Math.round(ratePaisa / 100);
        const existingDbProd = dbProducts.find(
          (p) => p.name.trim().toLowerCase() === product.name.trim().toLowerCase()
        );
        if (existingDbProd) {
          await editProduct(
            existingDbProd.id,
            existingDbProd.name,
            existingDbProd.price > 0 ? existingDbProd.price : rateRs,
            Math.round((existingDbProd.quantity || 0) + addedKg),
            existingDbProd.category || 'Grain',
            existingDbProd.lowStockThreshold ?? 5,
            rateRs > 0 ? rateRs : (existingDbProd.purchasePrice ?? undefined),
            existingDbProd.boxLocation ?? undefined,
            existingDbProd.listOnStore ?? undefined,
            existingDbProd.unit || 'kg'
          );
        } else {
          await addProduct(product.name, rateRs, addedKg, 'Grain', 5, rateRs, undefined, 0, 'kg');
        }
        await refreshData();
      } catch (syncErr) {
        console.warn('[Stock] Could not mirror to sqlite products:', syncErr);
      }

      const paidPaisa = Math.max(0, toPaisa(parseFloat(paidNow || '0')));
      // If Farmer/Zamindar & purchase total > 0, credit Farmer Khata (and record Paid Now if > 0)
      if (supplierId && calc.raqamPaisa > 0) {
        const remainingDena = Math.max(0, calc.raqamPaisa - paidPaisa);
        const dueNote = remainingDena > 0 && paymentDueDate.trim() ? ` · Due: ${paymentDueDate.trim()}` : '';
        await commissionDb.addManualLedgerEntry(businessId, {
          partyId: supplierId,
          entryDate: lotDate,
          type: 'credit',
          amountPaisa: calc.raqamPaisa,
          description: `Stock Purchase ${lot.slipNumber} — ${product.name} (${calc.saafiMaunds} Man ${calc.saafiKg} Kg · Paid ${formatPaisa(paidPaisa)} · Remaining ${formatPaisa(remainingDena)}${dueNote})`,
          productName: product.name,
          gradeName: lotGradeName,
          weightGrams: calc.baqayaGrams,
          ratePaisa,
          rateUnit: 'maund',
          maundKgSnapshot: maundKg,
          slipNumber: lot.slipNumber,
          createdBy,
        });
        if (paidPaisa > 0) {
          await commissionDb.recordPayment(businessId, {
            paymentDate: lotDate,
            partyId: supplierId,
            direction: 'paid',
            amountPaisa: paidPaisa,
            paymentMethod: payMethod,
            notes: `Paid on purchase ${lot.slipNumber}`,
            createdBy,
          });
        }
        if (remainingDena > 0 && paymentDueDate.trim()) {
          await commissionDb.setPartyDueDate(businessId, supplierId, paymentDueDate.trim());
        }
      }

      const previewPayload: StockInPurchaseSlipData = {
        slipNumber: lot.slipNumber,
        lotDate,
        supplierName: supplierName || 'Own Stock',
        supplierPhone: cleanPhone,
        productName: product.name,
        gradeName: lotGradeName,
        bagCount: parseInt(lotBags || '0', 10) || 0,
        bagType,
        kaantaGrams,
        bardanaGrams,
        mazdooriGrams,
        kaatGrams,
        netGrams: calc.baqayaGrams,
        ratePaisa,
        totalAmountPaisa: calc.raqamPaisa,
        paidNowPaisa: paidPaisa,
        remainingDenaPaisa: Math.max(0, calc.raqamPaisa - paidPaisa),
        vehicleNumber: vehicleNo.trim(),
        notes: notes.trim(),
      };
      setStockModalOpen(false);
      await loadData();
      setTimeout(() => {
        setStockSlipPreview(previewPayload);
      }, 60);
    } catch (err: any) {
      const msg = err?.message || 'Failed to save stock.';
      setStockFormError(msg);
      if (Platform.OS !== 'web') Alert.alert('Error', msg);
    }
  };

  const handleSaveAdjustment = async () => {
    if (!adjModalLot) return;
    setAdjError(null);
    const grams = toGrams(parseFloat(adjMaunds || '0'), parseFloat(adjKg || '0'), maundKg);
    const minManVal = parseFloat(adjMinMan || '');

    if (grams <= 0 && (isNaN(minManVal) || minManVal < 0)) {
      setAdjError('Enter weight to adjust or set a Low Stock Reminder (Man).');
      return;
    }

    try {
      if (grams > 0) {
        const delta = adjType === 'adjustment' && adjDirection === 'add' ? grams : -grams;
        await commissionDb.recordLotAdjustment(businessId, {
          lotId: adjModalLot.id,
          adjustmentType: adjType,
          gramsDelta: delta,
          reason: adjReason.trim() || adjType.toUpperCase(),
          createdBy,
        });
      }
      if (!isNaN(minManVal) && minManVal >= 0) {
        await commissionDb.updateLot(businessId, adjModalLot.id, {
          minStockGrams: Math.round(minManVal * maundKg * 1000),
        });
      }
      setAdjModalLot(null);
      setAdjReason('');
      setAdjMinMan('');
      await loadData();
    } catch (err: any) {
      setAdjError(err?.message || 'Could not record adjustment.');
    }
  };

  const openEditLotModal = (lot: CommissionLot) => {
    const prod = products.find((p) => p.id === lot.productId || p.name.trim().toLowerCase() === lot.productName.trim().toLowerCase());
    setEditLot(lot);
    setEditProductName(lot.productName);
    setEditGradeName(lot.gradeName);
    setEditBags(String(lot.bagCount || 0));
    setEditRate(String(Math.round((lot.purchaseRatePaisa || 0) / 100)));
    setEditVehicle(lot.vehicleNumber || '');
    setEditNotes(lot.notes || '');
    setEditMinMan(prod && prod.minStockGrams > 0 ? String(Number((prod.minStockGrams / (maundKg * 1000)).toFixed(2))) : '');
    setEditError(null);
  };

  const handleSaveEditLot = async () => {
    if (!editLot) return;
    if (!editProductName.trim()) {
      setEditError('Commodity / Product name is required.');
      return;
    }
    try {
      const minManVal = parseFloat(editMinMan || '');
      await commissionDb.updateLot(businessId, editLot.id, {
        productName: editProductName.trim(),
        gradeName: editGradeName.trim() || 'A',
        bagCount: parseInt(editBags || '0', 10) || 0,
        purchaseRatePaisa: toPaisa(parseFloat(editRate || '0') || 0),
        vehicleNumber: editVehicle.trim(),
        notes: editNotes.trim(),
        minStockGrams: !isNaN(minManVal) && minManVal >= 0 ? Math.round(minManVal * maundKg * 1000) : undefined,
      });
      setEditLot(null);
      await loadData();
    } catch (err: any) {
      setEditError(err?.message || 'Could not update stock.');
    }
  };

  const commoditySummaries = useMemo(() => {
    const map = new Map<string, { name: string; totalGrams: number; remainingGrams: number; totalBags: number; lotCount: number }>();
    for (const lot of lots) {
      const key = lot.productName.trim().toLowerCase();
      const prev = map.get(key) || {
        name: lot.productName,
        totalGrams: 0,
        remainingGrams: 0,
        totalBags: 0,
        lotCount: 0,
      };
      prev.totalGrams += lot.netGrams;
      prev.remainingGrams += lot.remainingGrams;
      prev.totalBags += lot.bagCount || 0;
      prev.lotCount += 1;
      map.set(key, prev);
    }
    return Array.from(map.values());
  }, [lots]);

  const filteredLots = useMemo(() => {
    const q = stockSearch.trim().toLowerCase();
    return lots.filter((lot) => {
      if (selectedCommodityFilter && lot.productName.trim().toLowerCase() !== selectedCommodityFilter) {
        return false;
      }
      if (!q) return true;
      return (
        (lot.supplierName || '').toLowerCase().includes(q) ||
        lot.productName.toLowerCase().includes(q) ||
        lot.slipNumber.toLowerCase().includes(q)
      );
    });
  }, [lots, selectedCommodityFilter, stockSearch]);

  return (
    <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
      <View style={styles.topBar}>
        <Text style={{ fontSize: 16, fontWeight: '800', color: theme.text }}>
          Commodity Stock (Jins Maal)
        </Text>
        <Button title="+ Buy / Add Stock" size="small" onPress={openBuyStockModal} />
      </View>

      {loading ? (
        <ActivityIndicator size="large" color={theme.primary} style={{ marginTop: 40 }} />
      ) : (
        <View style={{ gap: 14 }}>
          {/* Low Stock Reminder Banner */}
          {(() => {
            const lowItems = commoditySummaries.filter((c) => {
              const prod = products.find((p) => p.name.trim().toLowerCase() === c.name.trim().toLowerCase());
              if (prod && prod.minStockGrams > 0) {
                return c.remainingGrams <= prod.minStockGrams;
              }
              const pct = c.totalGrams > 0 ? Math.round((c.remainingGrams / c.totalGrams) * 100) : 0;
              return pct < 20;
            });
            if (lowItems.length === 0) return null;
            return (
              <Card style={[styles.card, { borderColor: '#DC2626', borderWidth: 1.5, backgroundColor: '#FEF2F2' }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Ionicons name="warning" size={18} color="#DC2626" />
                      <Text style={{ fontSize: 13.5, fontWeight: '800', color: '#991B1B' }}>
                        Low Stock Reminder ({lowItems.length} {lowItems.length === 1 ? 'item' : 'items'})
                      </Text>
                    </View>
                    <Text style={{ fontSize: 12, color: '#7F1D1D', marginTop: 3 }}>
                      {lowItems
                        .map((i) => {
                          const pct = i.totalGrams > 0 ? Math.round((i.remainingGrams / i.totalGrams) * 100) : 0;
                          return `${i.name} (${pct}% left)`;
                        })
                        .join(' · ')}
                    </Text>
                  </View>
                  <Button title="Restock Now" size="small" onPress={openBuyStockModal} />
                </View>
              </Card>
            );
          })()}

          {/* Search + Compact Commodity Totals Filter Bar */}
          {lots.length > 0 && (
            <Card style={styles.card}>
              <TextInput
                value={stockSearch}
                onChangeText={setStockSearch}
                placeholder="Search by Zamindar name, commodity, or slip #..."
                placeholderTextColor={theme.textMuted}
                style={[styles.searchInput, { color: theme.text, borderColor: theme.border, backgroundColor: theme.background, marginBottom: commoditySummaries.length > 0 ? 10 : 0 }]}
              />
              {commoditySummaries.length > 0 && (
                <View style={[styles.pillRow, { marginBottom: 0 }]}>
                  <TouchableOpacity
                    onPress={() => setSelectedCommodityFilter(null)}
                    style={[
                      styles.smallChip,
                      {
                        backgroundColor: !selectedCommodityFilter ? theme.primary : theme.background,
                        borderColor: !selectedCommodityFilter ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <Text style={{ color: !selectedCommodityFilter ? '#FFF' : theme.text, fontWeight: '700', fontSize: 12 }}>
                      All ({lots.length})
                    </Text>
                  </TouchableOpacity>
                  {commoditySummaries.map((item) => {
                    const key = item.name.trim().toLowerCase();
                    const isSelected = selectedCommodityFilter === key;
                    const { maunds, kg } = fromGrams(item.remainingGrams, maundKg);
                    return (
                      <TouchableOpacity
                        key={key}
                        onPress={() => setSelectedCommodityFilter(isSelected ? null : key)}
                        style={[
                          styles.smallChip,
                          {
                            backgroundColor: isSelected ? theme.primary : theme.background,
                            borderColor: isSelected ? theme.primary : theme.border,
                          },
                        ]}
                      >
                        <Text style={{ color: isSelected ? '#FFF' : theme.text, fontWeight: '700', fontSize: 12 }}>
                          {item.name}: {maunds}m {kg}kg
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}
            </Card>
          )}

          {/* Stock Entries History */}
          {filteredLots.length === 0 ? (
            <Card style={styles.emptyCard}>
              <Ionicons name="cube-outline" size={38} color={theme.textMuted} />
              <Text style={[styles.emptyTitle, { color: theme.text }]}>
                {lots.length === 0 ? 'No Stock Purchases Yet' : 'No Matching Stock Entries'}
              </Text>
              <Text style={{ color: theme.textSecondary, fontSize: 13, textAlign: 'center', marginTop: 4 }}>
                {lots.length === 0
                  ? 'Tap "+ Buy / Add Stock" to record a purchase from a Farmer / Zamindar.'
                  : 'Try clearing the search or commodity filter.'}
              </Text>
            </Card>
          ) : (
            <View style={[styles.lotList, isDesktop && styles.lotListDesktop]}>
              {filteredLots.map((lot) => {
                const pct = lot.netGrams > 0 ? Math.min(100, Math.max(0, Math.round((lot.remainingGrams / lot.netGrams) * 100))) : 0;
                const barColor = pct >= 50 ? '#16A34A' : pct >= 20 ? '#D97706' : '#DC2626';
                return (
                  <Card
                    key={lot.id}
                    onPress={() => setSelectedLotDetail(lot)}
                    style={[styles.lotCard, isDesktop && styles.lotCardDesktop]}
                  >
                    <View style={styles.lotHeader}>
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontSize: 11, fontWeight: '800', color: theme.accent }}>
                          {lot.slipNumber} · {lot.lotDate}
                        </Text>
                        <Text style={{ fontSize: 16, fontWeight: '800', color: theme.text, marginTop: 2 }}>
                          {lot.productName} ({lot.gradeName})
                        </Text>
                      </View>
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text style={{ fontSize: 14, fontWeight: '800', color: lot.remainingGrams > 0 ? theme.success : theme.danger }}>
                          {formatWeight(lot.remainingGrams, maundKg)}
                        </Text>
                        <Text style={{ fontSize: 11, color: theme.textSecondary, marginTop: 2 }}>
                          {lot.bagCount} bags
                        </Text>
                      </View>
                    </View>
                    <View style={{ marginTop: 10 }}>
                      <View style={{ height: 7, borderRadius: 999, backgroundColor: theme.border, overflow: 'hidden' }}>
                        <View style={{ height: '100%', width: `${pct}%` as any, backgroundColor: barColor, borderRadius: 999 }} />
                      </View>
                    </View>
                  </Card>
                );
              })}
            </View>
          )}
        </View>
      )}

      {/* Full-Screen Buy / Add Stock Modal */}
      <Modal visible={stockModalOpen} transparent={false} animationType="slide" onRequestClose={() => setStockModalOpen(false)}>
        <View style={[styles.fullModal, { backgroundColor: theme.background }]}>
          <View style={[styles.fullModalInner, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
            <View style={[styles.fullModalHeader, { borderBottomColor: theme.border }]}>
              <Text style={[styles.modalTitle, { color: theme.text }]}>Buy / Add Stock (From Zamindar / Farmer)</Text>
              <TouchableOpacity onPress={() => setStockModalOpen(false)} style={{ padding: 6 }}>
                <Ionicons name="close" size={24} color={theme.text} />
              </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={{ paddingVertical: 16 }} showsVerticalScrollIndicator={false}>
              <View style={isDesktop ? styles.twoCol : undefined}>
                <View style={isDesktop ? { flex: 1 } : undefined}>
                  <Input label="Date (Tareekh)" value={lotDate} onChangeText={setLotDate} />

                  <Text style={[styles.label, { color: theme.textSecondary }]}>Purchasing From</Text>
                  <View style={styles.pillRow}>
                    {([
                      ['farmer', 'Zamindar / Farmer'],
                      ['aarhti', 'Aarhtiya'],
                      ['other', 'Others'],
                    ] as const).map(([st, lbl]) => (
                      <TouchableOpacity
                        key={st}
                        onPress={() => {
                          setSupplierType(st);
                          setSelectedFarmerId('');
                        }}
                        style={[
                          styles.smallChip,
                          {
                            flex: 1,
                            alignItems: 'center',
                            backgroundColor: supplierType === st ? theme.primary : theme.background,
                            borderColor: supplierType === st ? theme.primary : theme.border,
                          },
                        ]}
                      >
                        <Text style={{ color: supplierType === st ? '#FFF' : theme.text, fontWeight: '700', fontSize: 12 }}>{lbl}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>

                  <View style={styles.twoCol}>
                    <View style={{ flex: 1 }}>
                      <Input
                        label={
                          supplierType === 'aarhti'
                            ? 'Aarhtiya Name *'
                            : supplierType === 'other'
                              ? 'Other Person / Source Name *'
                              : 'Zamindar / Farmer Name'
                        }
                        value={farmerName}
                        onChangeText={(v) => { setFarmerName(v); setSelectedFarmerId(''); }}
                        placeholder={
                          supplierType === 'aarhti'
                            ? 'e.g. Bismillah Aarhat'
                            : supplierType === 'other'
                              ? 'Enter person or source name'
                              : 'e.g. Haji Ali'
                        }
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Input label="Phone Number" value={farmerPhone} onChangeText={setFarmerPhone} keyboardType="phone-pad" placeholder="0300-1234567" />
                    </View>
                  </View>

                  {(() => {
                    const matchingSuppliers = farmers.filter((f) =>
                      supplierType === 'aarhti'
                        ? f.role === 'aarhti' || f.role === 'both'
                        : supplierType === 'farmer'
                          ? f.role === 'farmer' || f.role === 'both'
                          : true
                    );
                    if (matchingSuppliers.length === 0) return null;
                    return (
                      <View style={styles.pillRow}>
                        {matchingSuppliers.slice(0, 6).map((f) => (
                          <TouchableOpacity
                            key={f.id}
                            onPress={() => {
                              setSelectedFarmerId(f.id);
                              setFarmerName(f.name);
                              setFarmerPhone(f.phone);
                            }}
                            style={[
                              styles.smallChip,
                              {
                                backgroundColor: selectedFarmerId === f.id ? theme.primary : theme.background,
                                borderColor: selectedFarmerId === f.id ? theme.primary : theme.border,
                              },
                            ]}
                          >
                            <Text style={{ color: selectedFarmerId === f.id ? '#FFF' : theme.text, fontWeight: '700', fontSize: 11 }}>{f.name}</Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    );
                  })()}

                  {(() => {
                    const matchedSupplier =
                      farmers.find((f) => f.id === selectedFarmerId) ||
                      farmers.find(
                        (f) =>
                          (farmerPhone.trim().length >= 7 && f.phone === farmerPhone.trim()) ||
                          (farmerName.trim().length > 0 && f.name.trim().toLowerCase() === farmerName.trim().toLowerCase())
                      );
                    if (!matchedSupplier || matchedSupplier.balancePaisa === 0) return null;
                    const isAdvance = matchedSupplier.balancePaisa > 0;
                    return (
                      <View
                        style={{
                          backgroundColor: isAdvance ? '#ECFDF5' : '#FEF2F2',
                          borderColor: isAdvance ? '#10B981' : '#EF4444',
                          borderWidth: 1,
                          borderRadius: 10,
                          padding: 10,
                          marginBottom: 8,
                        }}
                      >
                        <Text style={{ fontSize: 12, fontWeight: '800', color: isAdvance ? '#065F46' : '#991B1B' }}>
                          {isAdvance
                            ? `Peshgi / Advance: ${formatPaisa(matchedSupplier.balancePaisa)} Lena — Auto-deducted from this grain purchase!`
                            : `Previous Payable: ${formatPaisa(Math.abs(matchedSupplier.balancePaisa))} Dena in Khata`}
                        </Text>
                      </View>
                    );
                  })()}

                  <Input
                    label="Jins (Commodity Name) *"
                    value={jinsName}
                    onChangeText={setJinsName}
                    placeholder="e.g. Basmati Paddy, Cotton, Gandum"
                  />

                  {commoditySummaries.length > 0 && (
                    <View style={styles.pillRow}>
                      {commoditySummaries.map((cs) => (
                        <TouchableOpacity
                          key={cs.name}
                          onPress={() => setJinsName(cs.name)}
                          style={[
                            styles.smallChip,
                            {
                              backgroundColor: jinsName.trim().toLowerCase() === cs.name.trim().toLowerCase() ? theme.primary : theme.background,
                              borderColor: jinsName.trim().toLowerCase() === cs.name.trim().toLowerCase() ? theme.primary : theme.border,
                            },
                          ]}
                        >
                          <Text style={{ color: jinsName.trim().toLowerCase() === cs.name.trim().toLowerCase() ? '#FFF' : theme.text, fontWeight: '700', fontSize: 12 }}>
                            {cs.name}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  )}

                  <Text style={[styles.label, { color: theme.textSecondary }]}>Bag Type</Text>
                  <View style={styles.pillRow}>
                    {([
                      ['jute', `Jute Bori (${(jutePerBagGrams / 1000).toFixed(2)} kg)`],
                      ['plastic', `Plastic / Tora (${(plasticPerBagGrams / 1000).toFixed(2)} kg)`],
                    ] as const).map(([bt, lbl]) => (
                      <TouchableOpacity
                        key={bt}
                        onPress={() => {
                          setBagType(bt);
                          setBardanaManual(false);
                          applyBagAuto(lotBags, bt, true);
                        }}
                        style={[
                          styles.smallChip,
                          {
                            flex: 1,
                            alignItems: 'center',
                            backgroundColor: bagType === bt ? theme.primary : theme.background,
                            borderColor: bagType === bt ? theme.primary : theme.border,
                          },
                        ]}
                      >
                        <Text style={{ color: bagType === bt ? '#FFF' : theme.text, fontWeight: '700', fontSize: 12 }}>{lbl}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>

                <View style={isDesktop ? { flex: 1 } : undefined}>
                  <View style={styles.twoCol}>
                    <View style={{ flex: 1 }}>
                      <Input
                        label="Tadaad Bori (Bags)"
                        value={lotBags}
                        onChangeText={(txt) => {
                          setLotBags(txt);
                          applyBagAuto(txt, bagType);
                        }}
                        keyboardType="number-pad"
                        placeholder="0"
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Input label={`Wazan (Man / ${maundKg}kg)`} value={kaantaMaunds} onChangeText={setKaantaMaunds} keyboardType="numeric" placeholder="0" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Input label="Extra Kg (Kaanta)" value={kaantaKg} onChangeText={setKaantaKg} keyboardType="numeric" placeholder="0" />
                    </View>
                  </View>

                  <View style={styles.twoCol}>
                    <View style={{ flex: 1 }}>
                      <Input
                        label="Bardana Kaat (kg)"
                        value={bardanaKg}
                        onChangeText={(t) => { setBardanaManual(true); setBardanaKg(t); }}
                        keyboardType="numeric"
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Input
                        label="Mazdoori / Chungi (kg)"
                        value={mazdooriKg}
                        onChangeText={(t) => { setMazdooriManual(true); setMazdooriKg(t); }}
                        keyboardType="numeric"
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Input label="Kaat (kg)" value={kaatKg} onChangeText={setKaatKg} keyboardType="numeric" />
                    </View>
                  </View>

                  <View style={[styles.netPreview, { backgroundColor: theme.primary + '12', borderColor: theme.primary + '30' }]}>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textSecondary }}>
                      Baqaya: {(calc.baqayaGrams / 1000).toLocaleString()} kg
                    </Text>
                    <Text style={{ fontSize: 15, fontWeight: '800', color: theme.primary }}>
                      Saafi: {calc.saafiMaunds} Man {calc.saafiKg} Kg
                    </Text>
                  </View>

                  <View style={styles.twoCol}>
                    <View style={{ flex: 1 }}>
                      <Input label={`Purchase Rate (per ${maundKg}kg Man)`} value={purchaseRate} onChangeText={setPurchaseRate} keyboardType="numeric" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Input label="Paid Now (PKR)" value={paidNow} onChangeText={setPaidNow} keyboardType="numeric" />
                    </View>
                  </View>

                  <Input
                    label="Payment Due Date"
                    value={paymentDueDate}
                    onChangeText={setPaymentDueDate}
                    placeholder="YYYY-MM-DD (e.g. 2027-01-10)"
                  />

                  {calc.raqamPaisa > 0 && (() => {
                    const matchedSupplier =
                      farmers.find((f) => f.id === selectedFarmerId) ||
                      farmers.find(
                        (f) =>
                          (farmerPhone.trim().length >= 7 && f.phone === farmerPhone.trim()) ||
                          (farmerName.trim().length > 0 && f.name.trim().toLowerCase() === farmerName.trim().toLowerCase())
                      );
                    const paidNowPaisa = Math.max(0, toPaisa(parseFloat(paidNow || '0')));
                    const peshgiPaisa = matchedSupplier && matchedSupplier.balancePaisa > 0 ? matchedSupplier.balancePaisa : 0;
                    const prevDenaPaisa = matchedSupplier && matchedSupplier.balancePaisa < 0 ? Math.abs(matchedSupplier.balancePaisa) : 0;
                    const netAfterPeshgiPaisa = calc.raqamPaisa - peshgiPaisa - paidNowPaisa;
                    return (
                      <View style={[styles.netPreview, { backgroundColor: theme.background, borderColor: theme.border, marginBottom: 10 }]}>
                        <View style={{ gap: 2 }}>
                          <Text style={{ fontSize: 11, color: theme.textSecondary }}>Total: {formatPaisa(calc.raqamPaisa)}</Text>
                          {peshgiPaisa > 0 && (
                            <Text style={{ fontSize: 11, fontWeight: '700', color: '#059669' }}>
                              Less Peshgi: -{formatPaisa(peshgiPaisa)}
                            </Text>
                          )}
                          <Text style={{ fontSize: 11, color: theme.success }}>Paid Now: {formatPaisa(paidNowPaisa)}</Text>
                          {prevDenaPaisa > 0 && (
                            <Text style={{ fontSize: 11, color: theme.danger }}>
                              + Prev Dena: {formatPaisa(prevDenaPaisa)} (Total Dena: {formatPaisa(prevDenaPaisa + Math.max(0, netAfterPeshgiPaisa))})
                            </Text>
                          )}
                        </View>
                        <Text
                          style={{
                            fontSize: 14,
                            fontWeight: '800',
                            color: netAfterPeshgiPaisa > 0 ? theme.danger : theme.success,
                          }}
                        >
                          {netAfterPeshgiPaisa > 0
                            ? `Remaining Dena: ${formatPaisa(netAfterPeshgiPaisa)}`
                            : netAfterPeshgiPaisa < 0
                              ? `Remaining Peshgi (Lena): ${formatPaisa(Math.abs(netAfterPeshgiPaisa))}`
                              : 'Settled (Rs 0)'}
                        </Text>
                      </View>
                    );
                  })()}

                  {toPaisa(parseFloat(paidNow || '0')) > 0 && (
                    <View style={styles.pillRow}>
                      {(['cash', 'bank', 'mobile_wallet', 'cheque'] as CommissionPaymentMethod[]).map((pm) => (
                        <TouchableOpacity
                          key={pm}
                          onPress={() => setPayMethod(pm)}
                          style={[
                            styles.smallChip,
                            {
                              backgroundColor: payMethod === pm ? theme.primary : theme.background,
                              borderColor: payMethod === pm ? theme.primary : theme.border,
                            },
                          ]}
                        >
                          <Text style={{ color: payMethod === pm ? '#FFF' : theme.text, fontWeight: '700', fontSize: 11 }}>
                            {pm === 'mobile_wallet' ? 'JazzCash / EasyPaisa' : pm.toUpperCase()}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  )}

                  <View style={styles.twoCol}>
                    <View style={{ flex: 1 }}><Input label="Vehicle #" value={vehicleNo} onChangeText={setVehicleNo} placeholder="Optional" /></View>
                    <View style={{ flex: 1 }}><Input label="Notes" value={notes} onChangeText={setNotes} placeholder="Optional" /></View>
                  </View>
                </View>
              </View>
            </ScrollView>

            {stockFormError && (
              <View style={{ backgroundColor: theme.danger + '15', borderColor: theme.danger, borderWidth: 1, borderRadius: 8, padding: 10, marginTop: 8 }}>
                <Text style={{ color: theme.danger, fontSize: 12.5, fontWeight: '700' }}>{stockFormError}</Text>
              </View>
            )}

            <View style={styles.modalFooter}>
              <Button title="Cancel" variant="outline" onPress={() => setStockModalOpen(false)} style={{ flex: 1 }} />
              <Button title="Save Stock Purchase" onPress={handleSaveStock} style={{ flex: 1 }} />
            </View>
          </View>
        </View>
      </Modal>

      {/* Full-Screen Adjustment Modal */}
      <Modal visible={!!adjModalLot} transparent={false} animationType="slide" onRequestClose={() => setAdjModalLot(null)}>
        <View style={[styles.fullModal, { backgroundColor: theme.background }]}>
          <View style={[styles.fullModalInner, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
            <View style={[styles.fullModalHeader, { borderBottomColor: theme.border }]}>
              <Text style={[styles.modalTitle, { color: theme.text }]}>Adjust Stock {adjModalLot?.slipNumber}</Text>
              <TouchableOpacity onPress={() => setAdjModalLot(null)} style={{ padding: 6 }}>
                <Ionicons name="close" size={24} color={theme.text} />
              </TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={{ paddingVertical: 16 }}>
              <Text style={{ fontSize: 13, color: theme.textSecondary, marginBottom: 12 }}>
                Current available: {adjModalLot ? formatWeight(adjModalLot.remainingGrams, maundKg) : ''}
              </Text>
              <View style={styles.pillRow}>
                {(['shortage', 'wastage', 'adjustment'] as StockAdjustmentType[]).map((t) => (
                  <TouchableOpacity
                    key={t}
                    onPress={() => setAdjType(t)}
                    style={[
                      styles.smallChip,
                      {
                        flex: 1,
                        alignItems: 'center',
                        backgroundColor: adjType === t ? theme.primary : theme.background,
                        borderColor: adjType === t ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <Text style={{ color: adjType === t ? '#FFF' : theme.text, fontWeight: '700', fontSize: 12 }}>{t.toUpperCase()}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              {adjType === 'adjustment' && (
                <View style={styles.pillRow}>
                  {(['deduct', 'add'] as const).map((d) => (
                    <TouchableOpacity
                      key={d}
                      onPress={() => setAdjDirection(d)}
                      style={[
                        styles.smallChip,
                        {
                          flex: 1,
                          alignItems: 'center',
                          backgroundColor: adjDirection === d ? theme.accent : theme.background,
                          borderColor: adjDirection === d ? theme.accent : theme.border,
                        },
                      ]}
                    >
                      <Text style={{ color: adjDirection === d ? '#1A1A1A' : theme.text, fontWeight: '700', fontSize: 12 }}>
                        {d === 'deduct' ? 'Deduct (-)' : 'Add (+)'}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              )}
              <View style={styles.twoCol}>
                <View style={{ flex: 1 }}><Input label="Maunds" value={adjMaunds} onChangeText={setAdjMaunds} keyboardType="numeric" /></View>
                <View style={{ flex: 1 }}><Input label="Kg" value={adjKg} onChangeText={setAdjKg} keyboardType="numeric" /></View>
              </View>
              <Input label="Reason (Optional)" value={adjReason} onChangeText={setAdjReason} placeholder="e.g. Moisture loss" />
              <Input
                label="Low Stock Reminder (Min Man — e.g. 5)"
                value={adjMinMan}
                onChangeText={setAdjMinMan}
                keyboardType="numeric"
                placeholder="e.g. 5 (alerts when <= 5 Man left)"
              />
            </ScrollView>
            {adjError && (
              <View style={{ backgroundColor: theme.danger + '15', borderColor: theme.danger, borderWidth: 1, borderRadius: 8, padding: 10, marginTop: 8 }}>
                <Text style={{ color: theme.danger, fontSize: 12.5, fontWeight: '700' }}>{adjError}</Text>
              </View>
            )}

            <View style={styles.modalFooter}>
              <Button title="Cancel" variant="outline" onPress={() => setAdjModalLot(null)} style={{ flex: 1 }} />
              <Button title="Apply Adjustment" onPress={handleSaveAdjustment} style={{ flex: 1 }} />
            </View>
          </View>
        </View>
      </Modal>

      {/* Full-Screen Stock-In Purchase Parchi Preview & Print Modal */}
      <Modal visible={!!stockSlipPreview} transparent={false} animationType="slide" onRequestClose={() => setStockSlipPreview(null)}>
        <View style={[styles.fullModal, { backgroundColor: theme.background }]}>
          <View style={[styles.fullModalInner, { backgroundColor: theme.backgroundElement, borderColor: theme.border, maxWidth: 640 }]}>
            <View style={[styles.fullModalHeader, { borderBottomColor: theme.border }]}>
              <Text style={[styles.modalTitle, { color: theme.text }]}>Stock-In Parchi · {stockSlipPreview?.slipNumber}</Text>
              <TouchableOpacity onPress={() => setStockSlipPreview(null)} style={{ padding: 6 }}>
                <Ionicons name="close" size={24} color={theme.text} />
              </TouchableOpacity>
            </View>
            {stockSlipPreview && (() => {
              if (Platform.OS === 'web') {
                const html = generateStockInPurchaseSlipHTML(
                  { businessName: user?.businessName || 'Commission Shop', ownerName: user?.name, phone: user?.phone, address: user?.address },
                  settings,
                  stockSlipPreview
                );
                return (
                  <View style={{ flex: 1, marginVertical: 10, borderRadius: 10, overflow: 'hidden', borderWidth: 1, borderColor: theme.border }}>
                    <iframe
                      title="Urdu Stock Parchi"
                      srcDoc={html}
                      style={{ width: '100%', height: '100%', border: 'none', minHeight: 460 } as any}
                    />
                  </View>
                );
              }
              const saafiMan = Math.floor(stockSlipPreview.netGrams / (maundKg * 1000));
              const saafiKg = Number(((stockSlipPreview.netGrams % (maundKg * 1000)) / 1000).toFixed(2));
              return (
                <ScrollView contentContainerStyle={{ paddingVertical: 16, alignItems: 'center' }}>
                  <View style={styles.thermalPaper}>
                    <Text style={styles.thermalShop}>{user?.businessName || 'COMMISSION SHOP'}</Text>
                    {settings.slipHeader ? <Text style={styles.thermalSub}>{settings.slipHeader}</Text> : null}
                    {user?.phone ? <Text style={styles.thermalSub}>Tel: {user.phone}</Text> : null}
                    <Text style={styles.thermalBadge}>STOCK-IN / PURCHASE PARCHI</Text>

                    <View style={styles.thermalDash} />
                    <View style={styles.thermalRow}><Text style={styles.thermalKey}>Slip #:</Text><Text style={styles.thermalVal}>{stockSlipPreview.slipNumber}</Text></View>
                    <View style={styles.thermalRow}><Text style={styles.thermalKey}>Date:</Text><Text style={styles.thermalVal}>{stockSlipPreview.lotDate}</Text></View>
                    <View style={styles.thermalRow}><Text style={styles.thermalKey}>Zamindar:</Text><Text style={styles.thermalValBold}>{stockSlipPreview.supplierName}</Text></View>
                    {stockSlipPreview.supplierPhone ? (
                      <View style={styles.thermalRow}><Text style={styles.thermalKey}>Phone:</Text><Text style={styles.thermalVal}>{stockSlipPreview.supplierPhone}</Text></View>
                    ) : null}
                    {stockSlipPreview.vehicleNumber ? (
                      <View style={styles.thermalRow}><Text style={styles.thermalKey}>Vehicle #:</Text><Text style={styles.thermalVal}>{stockSlipPreview.vehicleNumber}</Text></View>
                    ) : null}

                    <View style={styles.thermalDash} />
                    <View style={styles.thermalRow}><Text style={styles.thermalKey}>Jins Maal:</Text><Text style={styles.thermalValBold}>{stockSlipPreview.productName} ({stockSlipPreview.gradeName})</Text></View>
                    <View style={styles.thermalRow}><Text style={styles.thermalKey}>Tadaad Bori:</Text><Text style={styles.thermalVal}>{stockSlipPreview.bagCount || 0} ({stockSlipPreview.bagType === 'plastic' ? 'Plastic' : 'Jute'})</Text></View>
                    <View style={styles.thermalRow}><Text style={styles.thermalKey}>Kaanta Wazan:</Text><Text style={styles.thermalVal}>{(stockSlipPreview.kaantaGrams / 1000).toLocaleString('en-PK')} kg</Text></View>
                    <View style={styles.thermalRow}><Text style={styles.thermalKey}>Bardana Kaat:</Text><Text style={styles.thermalVal}>-{(stockSlipPreview.bardanaGrams / 1000).toLocaleString('en-PK')} kg</Text></View>
                    <View style={styles.thermalRow}><Text style={styles.thermalKey}>Mazdoori:</Text><Text style={styles.thermalVal}>-{(stockSlipPreview.mazdooriGrams / 1000).toLocaleString('en-PK')} kg</Text></View>
                    <View style={styles.thermalRow}><Text style={styles.thermalKey}>Kaat:</Text><Text style={styles.thermalVal}>-{(stockSlipPreview.kaatGrams / 1000).toLocaleString('en-PK')} kg</Text></View>
                    <View style={styles.thermalRow}><Text style={styles.thermalKeyBold}>Baqaya Wazan:</Text><Text style={styles.thermalValBold}>{(stockSlipPreview.netGrams / 1000).toLocaleString('en-PK')} kg</Text></View>
                    <View style={styles.thermalRow}><Text style={styles.thermalKeyBold}>Saafi Wazan:</Text><Text style={styles.thermalValBold}>{saafiMan} Man {saafiKg} Kg</Text></View>

                    <View style={styles.thermalDash} />
                    <View style={styles.thermalRow}><Text style={styles.thermalKey}>Rate / Man:</Text><Text style={styles.thermalVal}>{formatPaisa(stockSlipPreview.ratePaisa)}</Text></View>
                    <View style={styles.thermalRow}><Text style={styles.thermalKeyBold}>Total Amount:</Text><Text style={styles.thermalValBold}>{formatPaisa(stockSlipPreview.totalAmountPaisa)}</Text></View>
                    <View style={styles.thermalRow}><Text style={styles.thermalKey}>Paid Now:</Text><Text style={styles.thermalVal}>{formatPaisa(stockSlipPreview.paidNowPaisa)}</Text></View>

                    <View style={styles.thermalSolid} />
                    <View style={styles.thermalRow}>
                      <Text style={styles.thermalGrand}>REMAINING DENA:</Text>
                      <Text style={styles.thermalGrand}>{formatPaisa(stockSlipPreview.remainingDenaPaisa)}</Text>
                    </View>
                    <View style={styles.thermalDash} />
                    <Text style={styles.thermalFooter}>{settings.slipFooter || 'Prepared by Vaypar'}</Text>
                  </View>
                </ScrollView>
              );
            })()}
            {stockFormError && (
              <View style={{ backgroundColor: theme.danger + '15', borderColor: theme.danger, borderWidth: 1, borderRadius: 8, padding: 10, marginTop: 8 }}>
                <Text style={{ color: theme.danger, fontSize: 12.5, fontWeight: '700' }}>{stockFormError}</Text>
              </View>
            )}

            <View style={styles.modalFooter}>
              <Button
                title="Thermal Parchi"
                onPress={() => {
                  if (!stockSlipPreview) return;
                  printStockInThermalSlip(
                    { businessName: user?.businessName || 'Commission Shop', phone: user?.phone, address: user?.address },
                    settings,
                    stockSlipPreview
                  );
                }}
                style={{ flex: 1 }}
              />
              <Button
                title="Urdu Parchi"
                variant="outline"
                onPress={() => {
                  if (!stockSlipPreview) return;
                  const html = generateStockInPurchaseSlipHTML(
                    { businessName: user?.businessName || 'Commission Shop', ownerName: user?.name, phone: user?.phone, address: user?.address },
                    settings,
                    stockSlipPreview
                  );
                  printA4Html(html);
                }}
                style={{ flex: 1 }}
              />
              <Button title="Done" variant="outline" onPress={() => setStockSlipPreview(null)} style={{ flex: 0.7 }} />
            </View>
          </View>
        </View>
      </Modal>

      {/* Stock Lot Full Detail Modal */}
      <Modal
        visible={!!selectedLotDetail}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedLotDetail(null)}
      >
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', alignItems: 'center', padding: 16 }}>
          {selectedLotDetail && (() => {
            const lot = selectedLotDetail;
            const totalEst = Math.round((lot.netGrams / (maundKg * 1000)) * (lot.purchaseRatePaisa || 0));
            const pct = lot.netGrams > 0 ? Math.min(100, Math.max(0, Math.round((lot.remainingGrams / lot.netGrams) * 100))) : 0;
            const barColor = pct >= 50 ? '#16A34A' : pct >= 20 ? '#D97706' : '#DC2626';
            return (
              <Card style={{ width: '100%', maxWidth: 540, backgroundColor: theme.backgroundElement, borderColor: theme.border, padding: 20 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 14 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 12, fontWeight: '800', color: theme.accent }}>{lot.slipNumber} · {lot.lotDate}</Text>
                    <Text style={{ fontSize: 20, fontWeight: '800', color: theme.text, marginTop: 2 }}>
                      {lot.productName} ({lot.gradeName})
                    </Text>
                  </View>
                  <TouchableOpacity onPress={() => setSelectedLotDetail(null)} style={{ padding: 4 }}>
                    <Ionicons name="close" size={22} color={theme.text} />
                  </TouchableOpacity>
                </View>

                <ScrollView style={{ maxHeight: 420 }} showsVerticalScrollIndicator={false}>
                  <View style={{ gap: 10 }}>
                    <View style={{ backgroundColor: theme.background, borderColor: theme.border, borderWidth: 1, borderRadius: 12, padding: 12, gap: 6 }}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                        <Text style={{ fontSize: 12, color: theme.textSecondary }}>Zamindar / Supplier</Text>
                        <Text style={{ fontSize: 13, fontWeight: '800', color: theme.text }}>{lot.supplierName || 'Direct / Own Stock'}</Text>
                      </View>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                        <Text style={{ fontSize: 12, color: theme.textSecondary }}>Ownership</Text>
                        <Text style={{ fontSize: 12, fontWeight: '700', color: theme.text }}>{lot.ownership === 'commission' ? 'Commission' : 'Own Stock'}</Text>
                      </View>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                        <Text style={{ fontSize: 12, color: theme.textSecondary }}>Bags</Text>
                        <Text style={{ fontSize: 12, fontWeight: '700', color: theme.text }}>{lot.bagCount || 0} bags</Text>
                      </View>
                      {lot.vehicleNumber ? (
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                          <Text style={{ fontSize: 12, color: theme.textSecondary }}>Vehicle #</Text>
                          <Text style={{ fontSize: 12, fontWeight: '700', color: theme.text }}>{lot.vehicleNumber}</Text>
                        </View>
                      ) : null}
                    </View>

                    <View style={{ backgroundColor: theme.background, borderColor: theme.border, borderWidth: 1, borderRadius: 12, padding: 12, gap: 6 }}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                        <Text style={{ fontSize: 12, color: theme.textSecondary }}>Kaanta (Gross)</Text>
                        <Text style={{ fontSize: 12, fontWeight: '700', color: theme.text }}>{(lot.grossGrams / 1000).toLocaleString()} kg</Text>
                      </View>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                        <Text style={{ fontSize: 12, color: theme.textSecondary }}>Bardana Deduction</Text>
                        <Text style={{ fontSize: 12, fontWeight: '700', color: theme.text }}>-{((lot.bardanaDeductionGrams || 0) / 1000).toLocaleString()} kg</Text>
                      </View>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                        <Text style={{ fontSize: 12, color: theme.textSecondary }}>Kaat / Moisture</Text>
                        <Text style={{ fontSize: 12, fontWeight: '700', color: theme.text }}>-{((lot.kattDeductionGrams || 0) / 1000).toLocaleString()} kg</Text>
                      </View>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: theme.border, paddingTop: 6 }}>
                        <Text style={{ fontSize: 12, fontWeight: '700', color: theme.text }}>Purchased (Net)</Text>
                        <Text style={{ fontSize: 13, fontWeight: '800', color: theme.text }}>{formatWeight(lot.netGrams, maundKg)}</Text>
                      </View>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                        <Text style={{ fontSize: 12, fontWeight: '700', color: barColor }}>Available ({pct}%)</Text>
                        <Text style={{ fontSize: 14, fontWeight: '800', color: barColor }}>{formatWeight(lot.remainingGrams, maundKg)}</Text>
                      </View>
                    </View>

                    <View style={{ backgroundColor: theme.background, borderColor: theme.border, borderWidth: 1, borderRadius: 12, padding: 12, gap: 6 }}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                        <Text style={{ fontSize: 12, color: theme.textSecondary }}>Purchase Rate</Text>
                        <Text style={{ fontSize: 13, fontWeight: '800', color: theme.text }}>{formatPaisa(lot.purchaseRatePaisa || 0)} / Man</Text>
                      </View>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                        <Text style={{ fontSize: 12, color: theme.textSecondary }}>Total Value</Text>
                        <Text style={{ fontSize: 14, fontWeight: '800', color: theme.primary }}>{formatPaisa(totalEst)}</Text>
                      </View>
                      {lot.notes ? (
                        <View style={{ borderTopWidth: 1, borderTopColor: theme.border, paddingTop: 6 }}>
                          <Text style={{ fontSize: 11, color: theme.textSecondary }}>Notes: {lot.notes}</Text>
                        </View>
                      ) : null}
                    </View>
                  </View>
                </ScrollView>

                <View style={{ flexDirection: 'row', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
                  {lot.supplierName ? (
                    <Button
                      title="Open Khata"
                      size="small"
                      onPress={() => {
                        setSelectedLotDetail(null);
                        router.push(`/commission/khata?party=${encodeURIComponent(lot.supplierName)}` as any);
                      }}
                      style={{ flex: 1 }}
                    />
                  ) : null}
                  <Button
                    title="Edit Stock"
                    size="small"
                    variant="outline"
                    onPress={() => {
                      setSelectedLotDetail(null);
                      openEditLotModal(lot);
                    }}
                    style={{ flex: 1 }}
                  />
                  <Button
                    title="Urdu Parchi"
                    size="small"
                    variant="outline"
                    onPress={() => {
                      setSelectedLotDetail(null);
                      setStockSlipPreview({
                        slipNumber: lot.slipNumber,
                        lotDate: lot.lotDate,
                        supplierName: lot.supplierName || 'Own Stock',
                        productName: lot.productName,
                        gradeName: lot.gradeName,
                        bagCount: lot.bagCount || 0,
                        kaantaGrams: lot.grossGrams,
                        bardanaGrams: lot.bardanaDeductionGrams || 0,
                        mazdooriGrams: 0,
                        kaatGrams: lot.kattDeductionGrams || 0,
                        netGrams: lot.netGrams,
                        ratePaisa: lot.purchaseRatePaisa || 0,
                        totalAmountPaisa: totalEst,
                        paidNowPaisa: 0,
                        remainingDenaPaisa: totalEst,
                        vehicleNumber: lot.vehicleNumber,
                        notes: lot.notes,
                      });
                    }}
                    style={{ flex: 1 }}
                  />
                  <Button
                    title="Adjust"
                    size="small"
                    variant="outline"
                    onPress={() => {
                      const prod = products.find((p) => p.id === lot.productId || p.name.trim().toLowerCase() === lot.productName.trim().toLowerCase());
                      setSelectedLotDetail(null);
                      setAdjModalLot(lot);
                      setAdjType('shortage');
                      setAdjMaunds('0');
                      setAdjKg('0');
                      setAdjReason('');
                      setAdjError(null);
                      setAdjMinMan(prod && prod.minStockGrams > 0 ? String(Number((prod.minStockGrams / (maundKg * 1000)).toFixed(2))) : '');
                    }}
                    style={{ flex: 1 }}
                  />
                </View>
              </Card>
            );
          })()}
        </View>
      </Modal>

      {/* Edit Stock Modal */}
      <Modal visible={!!editLot} transparent animationType="fade" onRequestClose={() => setEditLot(null)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', alignItems: 'center', padding: 16 }}>
          <Card style={{ width: '100%', maxWidth: 500, backgroundColor: theme.backgroundElement, borderColor: theme.border, padding: 20 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <Text style={{ fontSize: 18, fontWeight: '800', color: theme.text }}>Edit Stock {editLot?.slipNumber}</Text>
              <TouchableOpacity onPress={() => setEditLot(null)} style={{ padding: 4 }}>
                <Ionicons name="close" size={22} color={theme.text} />
              </TouchableOpacity>
            </View>
            <ScrollView style={{ maxHeight: 420 }} showsVerticalScrollIndicator={false}>
              <Input label="Jins (Commodity Name) *" value={editProductName} onChangeText={setEditProductName} />
              <View style={styles.twoCol}>
                <View style={{ flex: 1 }}><Input label="Grade" value={editGradeName} onChangeText={setEditGradeName} /></View>
                <View style={{ flex: 1 }}><Input label="Bags" value={editBags} onChangeText={setEditBags} keyboardType="number-pad" /></View>
              </View>
              <View style={styles.twoCol}>
                <View style={{ flex: 1 }}><Input label={`Purchase Rate (per ${maundKg}kg Man)`} value={editRate} onChangeText={setEditRate} keyboardType="numeric" /></View>
                <View style={{ flex: 1 }}><Input label="Low Stock Reminder (Min Man)" value={editMinMan} onChangeText={setEditMinMan} keyboardType="numeric" placeholder="e.g. 5" /></View>
              </View>
              <Input label="Vehicle #" value={editVehicle} onChangeText={setEditVehicle} placeholder="Optional" />
              <Input label="Notes" value={editNotes} onChangeText={setEditNotes} placeholder="Optional" />
            </ScrollView>
            {editError && (
              <View style={{ backgroundColor: theme.danger + '15', borderColor: theme.danger, borderWidth: 1, borderRadius: 8, padding: 10, marginTop: 8 }}>
                <Text style={{ color: theme.danger, fontSize: 12.5, fontWeight: '700' }}>{editError}</Text>
              </View>
            )}
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
              <Button title="Cancel" variant="outline" onPress={() => setEditLot(null)} style={{ flex: 1 }} />
              <Button title="Save Changes" onPress={handleSaveEditLot} style={{ flex: 1 }} />
            </View>
          </Card>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  body: { padding: 16, paddingBottom: 40 },
  topBar: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 14 },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  smallChip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8, borderWidth: 1 },
  card: { padding: 16 },
  searchInput: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, fontSize: 13 },
  summaryGrid: { gap: 10 },
  summaryGridDesktop: { flexDirection: 'row', flexWrap: 'wrap' },
  summaryTile: { padding: 12, borderRadius: 10, borderWidth: 1, minWidth: 210, flex: 1 },
  emptyCard: { padding: 28, alignItems: 'center' },
  emptyTitle: { fontSize: 16, fontWeight: '800', marginTop: 8 },
  lotList: { gap: 12 },
  lotListDesktop: { flexDirection: 'row', flexWrap: 'wrap' },
  lotCard: { padding: 14, width: '100%' },
  lotCardDesktop: { width: '48.8%' as any },
  lotHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  weightBox: { flexDirection: 'row', justifyContent: 'space-between', padding: 10, borderRadius: 8, borderWidth: 1, marginTop: 10 },
  weightCol: { flex: 1 },
  fullModal: { flex: 1, padding: Platform.OS === 'web' ? 24 : 0, alignItems: 'center', justifyContent: 'center' },
  fullModalInner: { flex: 1, width: '100%', maxWidth: 1020, borderRadius: Platform.OS === 'web' ? 20 : 0, borderWidth: Platform.OS === 'web' ? 1 : 0, padding: 20, paddingTop: Platform.OS === 'ios' ? 48 : 20 },
  fullModalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 12, borderBottomWidth: 1 },
  modalTitle: { fontSize: 18, fontWeight: '800' },
  label: { fontSize: 12, fontWeight: '700', marginBottom: 6, marginTop: 4 },
  twoCol: { flexDirection: 'row', gap: 14 },
  netPreview: { padding: 12, borderRadius: 10, borderWidth: 1, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginVertical: 10 },
  modalFooter: { flexDirection: 'row', gap: 10, marginTop: 14 },
  thermalPaper: { width: '100%', maxWidth: 330, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#D1D5DB', borderRadius: 6, padding: 16, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.08, shadowRadius: 6, elevation: 2 },
  thermalShop: { fontSize: 16, fontWeight: '900', color: '#000', textAlign: 'center', textTransform: 'uppercase' },
  thermalSub: { fontSize: 11, color: '#222', textAlign: 'center', marginTop: 2 },
  thermalBadge: { fontSize: 11, fontWeight: '800', color: '#000', textAlign: 'center', marginTop: 6, letterSpacing: 0.5 },
  thermalDash: { borderTopWidth: 1, borderStyle: 'dashed', borderColor: '#000', marginVertical: 8 },
  thermalSolid: { borderTopWidth: 1.5, borderColor: '#000', marginVertical: 6 },
  thermalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginVertical: 2 },
  thermalKey: { fontSize: 12, color: '#222', fontFamily: Platform.OS === 'web' ? 'monospace' : undefined },
  thermalVal: { fontSize: 12, color: '#000', fontFamily: Platform.OS === 'web' ? 'monospace' : undefined, textAlign: 'right' },
  thermalKeyBold: { fontSize: 12.5, fontWeight: '800', color: '#000', fontFamily: Platform.OS === 'web' ? 'monospace' : undefined },
  thermalValBold: { fontSize: 12.5, fontWeight: '800', color: '#000', fontFamily: Platform.OS === 'web' ? 'monospace' : undefined, textAlign: 'right' },
  thermalGrand: { fontSize: 14, fontWeight: '900', color: '#000', fontFamily: Platform.OS === 'web' ? 'monospace' : undefined },
  thermalFooter: { fontSize: 10.5, color: '#444', textAlign: 'center', marginTop: 4 },
});
