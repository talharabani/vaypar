import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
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

  // Buy / Add Stock Modal (Purchase from Farmer / Zamindar)
  const [stockModalOpen, setStockModalOpen] = useState(false);
  const [lotDate, setLotDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [farmerName, setFarmerName] = useState('');
  const [farmerPhone, setFarmerPhone] = useState('');
  const [selectedFarmerId, setSelectedFarmerId] = useState('');
  const [lotProductId, setLotProductId] = useState('');
  const [useCustomCommodity, setUseCustomCommodity] = useState(false);
  const [customCommodityName, setCustomCommodityName] = useState('');
  const [customCommodityCategory, setCustomCommodityCategory] = useState('Grain');
  const [lotGradeName, setLotGradeName] = useState(activeGrades[0]?.name || 'A');
  const [bagType, setBagType] = useState<BagType>('jute');
  const [lotBags, setLotBags] = useState('');
  const [kaantaKg, setKaantaKg] = useState('');
  const [bardanaKg, setBardanaKg] = useState('0');
  const [bardanaManual, setBardanaManual] = useState(false);
  const [mazdooriKg, setMazdooriKg] = useState('0');
  const [mazdooriManual, setMazdooriManual] = useState(false);
  const [kaatKg, setKaatKg] = useState('0');
  const [purchaseRate, setPurchaseRate] = useState('');
  const [paidNow, setPaidNow] = useState('0');
  const [payMethod, setPayMethod] = useState<CommissionPaymentMethod>('cash');
  const [vehicleNo, setVehicleNo] = useState('');
  const [notes, setNotes] = useState('');
  const [stockSlipPreview, setStockSlipPreview] = useState<StockInPurchaseSlipData | null>(null);

  // Adjustment Modal
  const [adjModalLot, setAdjModalLot] = useState<CommissionLot | null>(null);
  const [adjType, setAdjType] = useState<StockAdjustmentType>('shortage');
  const [adjMaunds, setAdjMaunds] = useState('0');
  const [adjKg, setAdjKg] = useState('0');
  const [adjDirection, setAdjDirection] = useState<'deduct' | 'add'>('deduct');
  const [adjReason, setAdjReason] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [l, p, f] = await Promise.all([
        commissionDb.getLots(businessId),
        commissionDb.getCommissionProducts(businessId, false),
        commissionDb.getParties(businessId, 'farmer'),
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

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openBuyStockModal = useCallback(() => {
    setLotDate(new Date().toISOString().split('T')[0]);
    setSelectedFarmerId('');
    setFarmerName('');
    setFarmerPhone('');
    setLotProductId(products[0]?.id || '');
    setUseCustomCommodity(products.length === 0);
    setCustomCommodityName('');
    setCustomCommodityCategory('Grain');
    setLotGradeName(products[0]?.defaultGradeName || activeGrades[0]?.name || 'A');
    setBagType('jute');
    setLotBags('');
    setKaantaKg('');
    setBardanaKg('0');
    setBardanaManual(false);
    setMazdooriKg('0');
    setMazdooriManual(false);
    setKaatKg('0');
    setPurchaseRate(products[0] ? String(Math.round(products[0].ratePaisa / 100)) : '');
    setPaidNow('0');
    setPayMethod('cash');
    setVehicleNo('');
    setNotes('');
    setStockModalOpen(true);
  }, [products, activeGrades]);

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

  const kaantaGrams = Math.max(0, Math.round((parseFloat(kaantaKg || '0') || 0) * 1000));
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
    let product = products.find((p) => p.id === lotProductId);
    if (useCustomCommodity) {
      const customName = customCommodityName.trim();
      if (!customName) {
        Alert.alert('Commodity Name Required', 'Please enter the commodity / item name.');
        return;
      }
      product = await commissionDb.upsertCommissionProduct(businessId, {
        name: customName,
        category: customCommodityCategory.trim() || 'Other',
        defaultGradeName: lotGradeName || 'A',
        ratePaisa: ratePaisa,
        rateUnit: 'maund',
      });
    }
    if (!product) {
      Alert.alert('Select Commodity', 'Please select or enter a commodity.');
      return;
    }
    if (calc.baqayaGrams <= 0) {
      Alert.alert('Invalid Weight', 'Baqaya Wazan must be greater than 0 kg.');
      return;
    }

    try {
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
          const created = await commissionDb.upsertParty(businessId, {
            name: supplierName,
            phone: cleanPhone,
            role: 'farmer',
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

      const paidPaisa = Math.max(0, toPaisa(parseFloat(paidNow || '0')));
      // If Farmer/Zamindar & purchase total > 0, credit Farmer Khata (and record Paid Now if > 0)
      if (supplierId && calc.raqamPaisa > 0) {
        const remainingDena = Math.max(0, calc.raqamPaisa - paidPaisa);
        await commissionDb.addManualLedgerEntry(businessId, {
          partyId: supplierId,
          entryDate: lotDate,
          type: 'credit',
          amountPaisa: calc.raqamPaisa,
          description: `Stock Purchase ${lot.slipNumber} — ${product.name} (${calc.saafiMaunds} Man ${calc.saafiKg} Kg · Paid ${formatPaisa(paidPaisa)} · Remaining ${formatPaisa(remainingDena)})`,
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
      }

      setStockModalOpen(false);
      await loadData();
      setStockSlipPreview({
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
      });
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Failed to save stock.');
    }
  };

  const handleSaveAdjustment = async () => {
    if (!adjModalLot) return;
    const grams = toGrams(parseFloat(adjMaunds || '0'), parseFloat(adjKg || '0'), maundKg);
    if (grams <= 0 || !adjReason.trim()) {
      Alert.alert('Required', 'Enter weight and reason.');
      return;
    }
    const delta = adjType === 'adjustment' && adjDirection === 'add' ? grams : -grams;
    try {
      await commissionDb.recordLotAdjustment(businessId, {
        lotId: adjModalLot.id,
        adjustmentType: adjType,
        gramsDelta: delta,
        reason: adjReason.trim(),
        createdBy,
      });
      setAdjModalLot(null);
      setAdjReason('');
      await loadData();
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Could not record adjustment.');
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
          {/* Only Commodities With Added Stock */}
          {commoditySummaries.length > 0 && (
            <Card style={styles.card}>
              <View style={[styles.summaryGrid, isDesktop && styles.summaryGridDesktop]}>
                {commoditySummaries.map((item) => {
                  const key = item.name.trim().toLowerCase();
                  const isSelected = selectedCommodityFilter === key;
                  const { maunds, kg } = fromGrams(item.remainingGrams, maundKg);
                  return (
                    <TouchableOpacity
                      key={key}
                      onPress={() => setSelectedCommodityFilter(isSelected ? null : key)}
                      style={[
                        styles.summaryTile,
                        {
                          borderColor: isSelected ? theme.primary : theme.border,
                          backgroundColor: isSelected ? theme.primary + '12' : theme.background,
                        },
                      ]}
                    >
                      <Text style={{ fontWeight: '800', color: theme.text, fontSize: 14 }}>{item.name}</Text>
                      <Text style={{ fontSize: 16, fontWeight: '800', color: item.remainingGrams > 0 ? theme.primary : theme.textMuted, marginTop: 4 }}>
                        {(item.remainingGrams / 1000).toLocaleString('en-PK')} kg · {item.totalBags} bags
                      </Text>
                      <Text style={{ fontSize: 11, color: theme.textSecondary, marginTop: 2 }}>
                        {maunds} Man {kg} Kg · {item.lotCount} {item.lotCount === 1 ? 'purchase' : 'purchases'}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </Card>
          )}

          {/* Zamindar / Commodity Search */}
          {lots.length > 0 && (
            <Card style={styles.card}>
              <TextInput
                value={stockSearch}
                onChangeText={setStockSearch}
                placeholder="Search by Zamindar name, commodity, or slip #..."
                placeholderTextColor={theme.textMuted}
                style={[styles.searchInput, { color: theme.text, borderColor: theme.border, backgroundColor: theme.background }]}
              />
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
              {filteredLots.map((lot) => (
                <Card key={lot.id} style={[styles.lotCard, isDesktop && styles.lotCardDesktop]}>
                  <View style={styles.lotHeader}>
                    <View>
                      <Text style={{ fontSize: 11, fontWeight: '800', color: theme.accent }}>{lot.slipNumber} · {lot.lotDate}</Text>
                      <Text style={{ fontSize: 16, fontWeight: '800', color: theme.text, marginTop: 2 }}>
                        {lot.productName} ({lot.gradeName})
                      </Text>
                    </View>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textSecondary }}>
                      {lot.bagCount} bags
                    </Text>
                  </View>
                  <TouchableOpacity
                    disabled={!lot.supplierName}
                    onPress={() => {
                      if (lot.supplierName) {
                        router.push(`/commission/khata?party=${encodeURIComponent(lot.supplierName)}` as any);
                      }
                    }}
                    style={{ marginTop: 4 }}
                  >
                    <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                      Zamindar / Supplier:{' '}
                      <Text style={{ fontWeight: '800', color: lot.supplierName ? theme.primary : theme.text }}>
                        {lot.supplierName || 'Direct'}
                      </Text>
                    </Text>
                  </TouchableOpacity>
                  <View style={[styles.weightBox, { backgroundColor: theme.background, borderColor: theme.border }]}>
                    <View style={styles.weightCol}>
                      <Text style={{ fontSize: 10, color: theme.textMuted }}>PURCHASED</Text>
                      <Text style={{ fontSize: 12, fontWeight: '700', color: theme.text }}>{formatWeight(lot.netGrams, maundKg)}</Text>
                    </View>
                    <View style={styles.weightCol}>
                      <Text style={{ fontSize: 10, color: theme.textMuted }}>AVAILABLE</Text>
                      <Text style={{ fontSize: 13, fontWeight: '800', color: lot.remainingGrams > 0 ? theme.success : theme.danger }}>
                        {formatWeight(lot.remainingGrams, maundKg)}
                      </Text>
                    </View>
                  </View>
                  <View style={{ flexDirection: 'row', justifyContent: 'flex-end', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
                    {lot.supplierName ? (
                      <Button
                        title="Khata"
                        size="small"
                        variant="outline"
                        onPress={() => router.push(`/commission/khata?party=${encodeURIComponent(lot.supplierName)}` as any)}
                      />
                    ) : null}
                    <Button
                      title="Parchi"
                      size="small"
                      variant="outline"
                      onPress={() => {
                        const totalEst = Math.round(((lot.netGrams / (maundKg * 1000)) * (lot.purchaseRatePaisa || 0)));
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
                    />
                    <Button
                      title="Shortage / Adjust"
                      size="small"
                      variant="outline"
                      onPress={() => {
                        setAdjModalLot(lot);
                        setAdjType('shortage');
                        setAdjMaunds('0');
                        setAdjKg('0');
                        setAdjReason('');
                      }}
                    />
                  </View>
                </Card>
              ))}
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
                  <View style={styles.twoCol}>
                    <View style={{ flex: 1 }}>
                      <Input
                        label="Zamindar / Farmer Name"
                        value={farmerName}
                        onChangeText={(v) => { setFarmerName(v); setSelectedFarmerId(''); }}
                        placeholder="e.g. Haji Ali"
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Input label="Phone Number" value={farmerPhone} onChangeText={setFarmerPhone} keyboardType="phone-pad" placeholder="0300-1234567" />
                    </View>
                  </View>

                  {farmers.length > 0 && (
                    <View style={styles.pillRow}>
                      {farmers.slice(0, 6).map((f) => (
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
                  )}

                  <Text style={[styles.label, { color: theme.textSecondary }]}>Jins Maal (Commodity)</Text>
                  <View style={styles.pillRow}>
                    {products.map((p) => (
                      <TouchableOpacity
                        key={p.id}
                        onPress={() => {
                          setUseCustomCommodity(false);
                          setLotProductId(p.id);
                          setLotGradeName(p.defaultGradeName);
                          setPurchaseRate(String(Math.round(p.ratePaisa / 100)));
                        }}
                        style={[
                          styles.smallChip,
                          {
                            backgroundColor: !useCustomCommodity && lotProductId === p.id ? theme.primary : theme.background,
                            borderColor: !useCustomCommodity && lotProductId === p.id ? theme.primary : theme.border,
                          },
                        ]}
                      >
                        <Text style={{ color: !useCustomCommodity && lotProductId === p.id ? '#FFF' : theme.text, fontWeight: '700', fontSize: 12 }}>{p.name}</Text>
                      </TouchableOpacity>
                    ))}
                    <TouchableOpacity
                      onPress={() => setUseCustomCommodity(true)}
                      style={[
                        styles.smallChip,
                        {
                          backgroundColor: useCustomCommodity ? theme.accent : theme.background,
                          borderColor: useCustomCommodity ? theme.accent : theme.border,
                        },
                      ]}
                    >
                      <Text style={{ color: useCustomCommodity ? '#FFF' : theme.text, fontWeight: '700', fontSize: 12 }}>+ Custom / New Item</Text>
                    </TouchableOpacity>
                  </View>

                  {useCustomCommodity && (
                    <View style={styles.twoCol}>
                      <View style={{ flex: 1 }}>
                        <Input
                          label="Custom Commodity Name *"
                          value={customCommodityName}
                          onChangeText={setCustomCommodityName}
                          placeholder="e.g. Sarson / Chana / Rice"
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Input
                          label="Category"
                          value={customCommodityCategory}
                          onChangeText={setCustomCommodityCategory}
                          placeholder="e.g. Grain / Seed / Other"
                        />
                      </View>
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
                      <Input label="Kaanta Wazan (kg)" value={kaantaKg} onChangeText={setKaantaKg} keyboardType="numeric" placeholder="0" />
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
                      <Input label="Paid Now to Zamindar (PKR)" value={paidNow} onChangeText={setPaidNow} keyboardType="numeric" />
                    </View>
                  </View>

                  {calc.raqamPaisa > 0 && (
                    <View style={[styles.netPreview, { backgroundColor: theme.background, borderColor: theme.border, marginBottom: 10 }]}>
                      <View>
                        <Text style={{ fontSize: 11, color: theme.textSecondary }}>Total: {formatPaisa(calc.raqamPaisa)}</Text>
                        <Text style={{ fontSize: 11, color: theme.success }}>Paid: {formatPaisa(Math.max(0, toPaisa(parseFloat(paidNow || '0'))))}</Text>
                      </View>
                      <Text style={{ fontSize: 14, fontWeight: '800', color: theme.danger }}>
                        Remaining Dena: {formatPaisa(Math.max(0, calc.raqamPaisa - Math.max(0, toPaisa(parseFloat(paidNow || '0')))))}
                      </Text>
                    </View>
                  )}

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
              <Input label="Reason (Required)" value={adjReason} onChangeText={setAdjReason} placeholder="e.g. Moisture loss" />
            </ScrollView>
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
            {stockSlipPreview && (
              <ScrollView contentContainerStyle={{ paddingVertical: 16, gap: 10 }}>
                <Card style={styles.card}>
                  <Text style={{ fontSize: 16, fontWeight: '800', color: theme.text }}>{stockSlipPreview.supplierName}</Text>
                  {stockSlipPreview.supplierPhone ? (
                    <Text style={{ fontSize: 12, color: theme.textSecondary }}>{stockSlipPreview.supplierPhone}</Text>
                  ) : null}
                  <Text style={{ fontSize: 12, color: theme.textSecondary, marginTop: 4 }}>
                    {stockSlipPreview.lotDate} · {stockSlipPreview.productName} ({stockSlipPreview.gradeName}) · {stockSlipPreview.bagCount} bags
                  </Text>
                  <View style={[styles.weightBox, { backgroundColor: theme.background, borderColor: theme.border }]}>
                    <View style={styles.weightCol}>
                      <Text style={{ fontSize: 10, color: theme.textMuted }}>KAANTA</Text>
                      <Text style={{ fontSize: 13, fontWeight: '700', color: theme.text }}>{(stockSlipPreview.kaantaGrams / 1000).toLocaleString()} kg</Text>
                    </View>
                    <View style={styles.weightCol}>
                      <Text style={{ fontSize: 10, color: theme.textMuted }}>BAQAYA (NET)</Text>
                      <Text style={{ fontSize: 13, fontWeight: '800', color: theme.primary }}>{formatWeight(stockSlipPreview.netGrams, maundKg)}</Text>
                    </View>
                  </View>
                  <View style={{ marginTop: 12, gap: 4 }}>
                    <Text style={{ fontSize: 13, color: theme.text }}>Rate: {formatPaisa(stockSlipPreview.ratePaisa)} / Man</Text>
                    <Text style={{ fontSize: 14, fontWeight: '800', color: theme.text }}>Total Amount: {formatPaisa(stockSlipPreview.totalAmountPaisa)}</Text>
                    <Text style={{ fontSize: 13, fontWeight: '700', color: theme.success }}>Paid Now: {formatPaisa(stockSlipPreview.paidNowPaisa)}</Text>
                    <Text style={{ fontSize: 15, fontWeight: '800', color: theme.danger }}>Remaining Dena: {formatPaisa(stockSlipPreview.remainingDenaPaisa)}</Text>
                  </View>
                </Card>
              </ScrollView>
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
                title="Print A4"
                variant="outline"
                onPress={() => {
                  if (!stockSlipPreview) return;
                  const html = generateStockInPurchaseSlipHTML(
                    { businessName: user?.businessName || 'Commission Shop', phone: user?.phone, address: user?.address },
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
});
