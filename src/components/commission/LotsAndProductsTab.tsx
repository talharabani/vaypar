import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useState } from 'react';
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
import { useTheme } from '../../hooks/use-theme';
import * as commissionDb from '../../services/commissionDb';
import type {
  CommissionGrade,
  CommissionLot,
  CommissionParty,
  CommissionProduct,
  CommissionSettings,
  LotOwnership,
  PartyRole,
  ProductGradeStockSummary,
  StockAdjustmentType,
} from '../../services/commissionDb';
import { formatPaisa, formatWeight, fromGrams, RateUnit, toGrams, toPaisa } from '../../services/commissionMath';
import { Button } from '../Button';
import { Card } from '../Card';
import { Input } from '../Input';

type SubSection = 'lots' | 'products' | 'parties';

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
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const isDesktop = width >= 900;
  const maundKg = settings.maundKg || 40;
  const activeGrades = grades.filter((g) => g.active === 1);

  const [section, setSection] = useState<SubSection>('lots');
  const [loading, setLoading] = useState(true);
  const [lots, setLots] = useState<CommissionLot[]>([]);
  const [products, setProducts] = useState<CommissionProduct[]>([]);
  const [parties, setParties] = useState<CommissionParty[]>([]);
  const [stockSummary, setStockSummary] = useState<ProductGradeStockSummary[]>([]);
  const [ownershipFilter, setOwnershipFilter] = useState<'all' | LotOwnership>('all');

  // Product Modal
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<CommissionProduct | null>(null);
  const [prodName, setProdName] = useState('');
  const [prodCategory, setProdCategory] = useState('Grain');
  const [prodGradeName, setProdGradeName] = useState(activeGrades[0]?.name || 'A');
  const [prodRateInput, setProdRateInput] = useState('');
  const [prodRateUnit, setProdRateUnit] = useState<RateUnit>('maund');
  const [prodMinMaunds, setProdMinMaunds] = useState('0');
  const [prodMinKg, setProdMinKg] = useState('0');
  const [prodNotes, setProdNotes] = useState('');

  // Party Modal
  const [partyModalOpen, setPartyModalOpen] = useState(false);
  const [editingParty, setEditingParty] = useState<CommissionParty | null>(null);
  const [partyName, setPartyName] = useState('');
  const [partyPhone, setPartyPhone] = useState('');
  const [partyVillage, setPartyVillage] = useState('');
  const [partyRole, setPartyRole] = useState<PartyRole>('both');
  const [partyOpenAmt, setPartyOpenAmt] = useState('0');
  const [partyOpenDir, setPartyOpenDir] = useState<'lena' | 'dena'>('lena');
  const [partyNotes, setPartyNotes] = useState('');

  // Stock-In Lot Modal
  const [lotModalOpen, setLotModalOpen] = useState(false);
  const [lotDate, setLotDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [lotOwnership, setLotOwnership] = useState<LotOwnership>('commission');
  const [lotSupplierId, setLotSupplierId] = useState('');
  const [lotProductId, setLotProductId] = useState('');
  const [lotGradeName, setLotGradeName] = useState(activeGrades[0]?.name || 'A');
  const [lotGrossMaunds, setLotGrossMaunds] = useState('');
  const [lotGrossKg, setLotGrossKg] = useState('');
  const [lotBags, setLotBags] = useState('');
  const [lotBardanaKg, setLotBardanaKg] = useState('0');
  const [lotKattKg, setLotKattKg] = useState('0');
  const [lotPurchaseRate, setLotPurchaseRate] = useState('');
  const [lotPurchaseUnit, setLotPurchaseUnit] = useState<RateUnit>('maund');
  const [lotVehicle, setLotVehicle] = useState('');
  const [lotNotes, setLotNotes] = useState('');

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
      const [l, p, pt, sum] = await Promise.all([
        commissionDb.getLots(businessId),
        commissionDb.getCommissionProducts(businessId, false),
        commissionDb.getParties(businessId),
        commissionDb.getStockSummaryByProductGrade(businessId),
      ]);
      setLots(l);
      setProducts(p);
      setParties(pt);
      setStockSummary(sum);
    } catch (err) {
      console.error('[Commission Lots] Failed to load:', err);
      Alert.alert('Error', 'Failed to load stock & lots.');
    } finally {
      setLoading(false);
    }
  }, [businessId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (initialAction === 'addProduct' && !loading) {
      setSection('products');
      openProductModal();
    }
  }, [initialAction, loading]);

  // ─── Product Handlers ──────────────────────────────────────────────────────
  const openProductModal = (prod?: CommissionProduct) => {
    if (prod) {
      setEditingProduct(prod);
      setProdName(prod.name);
      setProdCategory(prod.category);
      setProdGradeName(prod.defaultGradeName);
      setProdRateInput((prod.ratePaisa / 100).toString());
      setProdRateUnit(prod.rateUnit);
      const min = fromGrams(prod.minStockGrams, maundKg);
      setProdMinMaunds(String(min.maunds));
      setProdMinKg(String(min.kg));
      setProdNotes(prod.notes);
    } else {
      setEditingProduct(null);
      setProdName('');
      setProdCategory('Grain');
      setProdGradeName(activeGrades[0]?.name || 'A');
      setProdRateInput('');
      setProdRateUnit('maund');
      setProdMinMaunds('0');
      setProdMinKg('0');
      setProdNotes('');
    }
    setProductModalOpen(true);
  };

  const handleSaveProduct = async () => {
    if (!prodName.trim()) {
      Alert.alert('Required', 'Product name is required.');
      return;
    }
    const rateNum = parseFloat(prodRateInput || '0');
    if (isNaN(rateNum) || rateNum < 0) {
      Alert.alert('Invalid Rate', 'Enter a valid rate in PKR.');
      return;
    }
    const minGrams = toGrams(parseFloat(prodMinMaunds || '0'), parseFloat(prodMinKg || '0'), maundKg);
    try {
      await commissionDb.upsertCommissionProduct(businessId, {
        id: editingProduct?.id,
        name: prodName.trim(),
        category: prodCategory.trim() || 'Grain',
        defaultGradeName: prodGradeName,
        ratePaisa: toPaisa(rateNum),
        rateUnit: prodRateUnit,
        minStockGrams: minGrams,
        notes: prodNotes.trim(),
      });
      setProductModalOpen(false);
      await loadData();
    } catch {
      Alert.alert('Error', 'Failed to save product.');
    }
  };

  // ─── Party Handlers ────────────────────────────────────────────────────────
  const openPartyModal = (p?: CommissionParty) => {
    if (p) {
      setEditingParty(p);
      setPartyName(p.name);
      setPartyPhone(p.phone);
      setPartyVillage(p.village);
      setPartyRole(p.role);
      setPartyOpenAmt((Math.abs(p.openingBalancePaisa) / 100).toString());
      setPartyOpenDir(p.openingBalancePaisa >= 0 ? 'lena' : 'dena');
      setPartyNotes(p.notes);
    } else {
      setEditingParty(null);
      setPartyName('');
      setPartyPhone('');
      setPartyVillage('');
      setPartyRole('both');
      setPartyOpenAmt('0');
      setPartyOpenDir('lena');
      setPartyNotes('');
    }
    setPartyModalOpen(true);
  };

  const handleSaveParty = async () => {
    if (!partyName.trim()) {
      Alert.alert('Required', 'Party name is required.');
      return;
    }
    const amt = parseFloat(partyOpenAmt || '0') || 0;
    const openingBalancePaisa = (partyOpenDir === 'lena' ? 1 : -1) * toPaisa(amt);
    try {
      await commissionDb.upsertParty(businessId, {
        id: editingParty?.id,
        name: partyName.trim(),
        phone: partyPhone.trim(),
        village: partyVillage.trim(),
        role: partyRole,
        openingBalancePaisa,
        notes: partyNotes.trim(),
      });
      setPartyModalOpen(false);
      await loadData();
    } catch {
      Alert.alert('Error', 'Failed to save party.');
    }
  };

  // ─── Lot Stock-In Handlers ─────────────────────────────────────────────────
  const openLotModal = () => {
    setLotDate(new Date().toISOString().split('T')[0]);
    setLotOwnership('commission');
    const farmers = parties.filter((p) => p.role === 'farmer' || p.role === 'both');
    setLotSupplierId(farmers[0]?.id || '');
    setLotProductId(products[0]?.id || '');
    setLotGradeName(products[0]?.defaultGradeName || activeGrades[0]?.name || 'A');
    setLotGrossMaunds('');
    setLotGrossKg('');
    setLotBags('');
    setLotBardanaKg('0');
    setLotKattKg('0');
    setLotPurchaseRate('');
    setLotPurchaseUnit('maund');
    setLotVehicle('');
    setLotNotes('');
    setLotModalOpen(true);
  };

  const grossGramsPreview = toGrams(parseFloat(lotGrossMaunds || '0'), parseFloat(lotGrossKg || '0'), maundKg);
  const bardanaGramsPreview = toGrams(0, parseFloat(lotBardanaKg || '0'), maundKg);
  const kattGramsPreview = toGrams(0, parseFloat(lotKattKg || '0'), maundKg);
  const netGramsPreview = Math.max(0, grossGramsPreview - bardanaGramsPreview - kattGramsPreview);

  const handleSaveLot = async () => {
    const product = products.find((p) => p.id === lotProductId);
    if (!product) {
      Alert.alert('Select Product', 'Please create and select a product first.');
      return;
    }
    const supplier = parties.find((p) => p.id === lotSupplierId);
    if (lotOwnership === 'commission' && !supplier) {
      Alert.alert('Select Farmer / Supplier', 'Consignment (commission) stock requires a farmer / supplier.');
      return;
    }
    if (netGramsPreview <= 0) {
      Alert.alert('Invalid Weight', 'Net weight after deductions must be greater than 0.');
      return;
    }

    try {
      await commissionDb.createLot(businessId, {
        lotDate,
        supplierId: supplier?.id || '',
        supplierName: supplier?.name || '',
        productId: product.id,
        productName: product.name,
        gradeName: lotGradeName,
        ownership: lotOwnership,
        grossGrams: grossGramsPreview,
        bagCount: parseInt(lotBags || '0', 10) || 0,
        bardanaDeductionGrams: bardanaGramsPreview,
        kattDeductionGrams: kattGramsPreview,
        purchaseRatePaisa: lotPurchaseRate ? toPaisa(parseFloat(lotPurchaseRate)) : 0,
        purchaseRateUnit: lotPurchaseUnit,
        vehicleNumber: lotVehicle.trim(),
        notes: lotNotes.trim(),
      });
      setLotModalOpen(false);
      await loadData();
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Failed to save stock lot.');
    }
  };

  // ─── Adjustment Handler ────────────────────────────────────────────────────
  const handleSaveAdjustment = async () => {
    if (!adjModalLot) return;
    const grams = toGrams(parseFloat(adjMaunds || '0'), parseFloat(adjKg || '0'), maundKg);
    if (grams <= 0) {
      Alert.alert('Invalid Weight', 'Enter weight greater than 0.');
      return;
    }
    if (!adjReason.trim()) {
      Alert.alert('Reason Required', 'Please enter a reason for this stock adjustment.');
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

  const filteredLots = lots.filter((l) => ownershipFilter === 'all' || l.ownership === ownershipFilter);
  const farmers = parties.filter((p) => p.role === 'farmer' || p.role === 'both');

  return (
    <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
      {/* Sub-section switcher + Action buttons */}
      <View style={styles.topBar}>
        <View style={styles.pillRow}>
          {(['lots', 'products', 'parties'] as SubSection[]).map((sec) => (
            <TouchableOpacity
              key={sec}
              onPress={() => setSection(sec)}
              style={[
                styles.pill,
                {
                  backgroundColor: section === sec ? theme.primary : theme.backgroundElement,
                  borderColor: section === sec ? theme.primary : theme.border,
                },
              ]}
            >
              <Text style={{ color: section === sec ? '#FFF' : theme.text, fontWeight: '700', fontSize: 12 }}>
                {sec === 'lots' ? 'Stock Lots' : sec === 'products' ? `Products (${products.length})` : `Parties (${parties.length})`}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
        <View style={styles.actionBtns}>
          <Button title="+ Party" size="small" variant="outline" onPress={() => openPartyModal()} />
          <Button title="+ Product" size="small" variant="outline" onPress={() => openProductModal()} />
          <Button title="+ Stock-In" size="small" onPress={openLotModal} />
        </View>
      </View>

      {loading ? (
        <ActivityIndicator size="large" color={theme.primary} style={{ marginTop: 40 }} />
      ) : section === 'lots' ? (
        <View style={{ gap: 14 }}>
          {/* Stock Summary by Product & Grade */}
          {stockSummary.length > 0 && (
            <Card style={styles.card}>
              <Text style={[styles.sectionHeading, { color: theme.text }]}>Available Stock by Product & Grade</Text>
              <View style={[styles.summaryGrid, isDesktop && styles.summaryGridDesktop]}>
                {stockSummary.map((s) => (
                  <View
                    key={`${s.productId}_${s.gradeName}`}
                    style={[
                      styles.summaryTile,
                      {
                        borderColor: s.isLowStock ? theme.danger : theme.border,
                        backgroundColor: s.isLowStock ? theme.danger + '10' : theme.background,
                      },
                    ]}
                  >
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Text style={{ fontWeight: '800', color: theme.text, fontSize: 14 }}>
                        {s.productName} · Grade {s.gradeName}
                      </Text>
                      {s.isLowStock && (
                        <Text style={{ fontSize: 10, fontWeight: '800', color: theme.danger }}>LOW STOCK</Text>
                      )}
                    </View>
                    <Text style={{ fontSize: 15, fontWeight: '800', color: theme.primary, marginTop: 4 }}>
                      {formatWeight(s.totalRemainingGrams, maundKg, settings.language)}
                    </Text>
                    <Text style={{ fontSize: 11, color: theme.textSecondary, marginTop: 2 }}>
                      {s.lotCount} active lot{s.lotCount === 1 ? '' : 's'}
                    </Text>
                  </View>
                ))}
              </View>
            </Card>
          )}

          {/* Filter by Ownership */}
          <View style={styles.pillRow}>
            {(['all', 'commission', 'own'] as const).map((f) => (
              <TouchableOpacity
                key={f}
                onPress={() => setOwnershipFilter(f)}
                style={[
                  styles.smallChip,
                  {
                    backgroundColor: ownershipFilter === f ? theme.accent : theme.backgroundElement,
                    borderColor: ownershipFilter === f ? theme.accent : theme.border,
                  },
                ]}
              >
                <Text style={{ fontSize: 11, fontWeight: '700', color: ownershipFilter === f ? '#1A1A1A' : theme.textSecondary }}>
                  {f === 'all' ? 'All Lots' : f === 'commission' ? 'Commission (Consignment)' : 'Own Stock'}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {filteredLots.length === 0 ? (
            <Card style={styles.emptyCard}>
              <Ionicons name="cube-outline" size={34} color={theme.textMuted} />
              <Text style={[styles.emptyTitle, { color: theme.text }]}>No Stock Lots Yet</Text>
              <Text style={{ color: theme.textSecondary, fontSize: 13, textAlign: 'center', marginTop: 4 }}>
                Add a product and a party first, then tap "+ Stock-In" to record your first grain lot.
              </Text>
            </Card>
          ) : (
            <View style={[styles.lotList, isDesktop && styles.lotListDesktop]}>
              {filteredLots.map((lot) => (
                <Card key={lot.id} style={[styles.lotCard, isDesktop && styles.lotCardDesktop]}>
                  <View style={styles.lotHeader}>
                    <View>
                      <Text style={{ fontSize: 11, fontWeight: '800', color: theme.accent }}>
                        {lot.slipNumber} · {lot.lotDate}
                      </Text>
                      <Text style={{ fontSize: 16, fontWeight: '800', color: theme.text, marginTop: 2 }}>
                        {lot.productName} (Grade {lot.gradeName})
                      </Text>
                    </View>
                    <View
                      style={{
                        paddingHorizontal: 8,
                        paddingVertical: 3,
                        borderRadius: 6,
                        backgroundColor: lot.ownership === 'commission' ? theme.primary + '15' : theme.secondary + '20',
                      }}
                    >
                      <Text style={{ fontSize: 10, fontWeight: '800', color: lot.ownership === 'commission' ? theme.primary : theme.secondary }}>
                        {lot.ownership === 'commission' ? 'COMMISSION' : 'OWN STOCK'}
                      </Text>
                    </View>
                  </View>

                  <Text style={{ fontSize: 12, color: theme.textSecondary, marginTop: 6 }}>
                    Supplier: <Text style={{ fontWeight: '700', color: theme.text }}>{lot.supplierName || 'Shop Own'}</Text>
                    {lot.vehicleNumber ? ` · Vehicle: ${lot.vehicleNumber}` : ''}
                    {lot.bagCount > 0 ? ` · ${lot.bagCount} bori` : ''}
                  </Text>

                  <View style={[styles.weightBox, { backgroundColor: theme.background, borderColor: theme.border }]}>
                    <View style={styles.weightCol}>
                      <Text style={{ fontSize: 10, color: theme.textMuted }}>NET IN</Text>
                      <Text style={{ fontSize: 12, fontWeight: '700', color: theme.text }}>
                        {formatWeight(lot.netGrams, maundKg)}
                      </Text>
                    </View>
                    <View style={styles.weightCol}>
                      <Text style={{ fontSize: 10, color: theme.textMuted }}>REMAINING</Text>
                      <Text style={{ fontSize: 13, fontWeight: '800', color: lot.remainingGrams > 0 ? theme.success : theme.danger }}>
                        {formatWeight(lot.remainingGrams, maundKg)}
                      </Text>
                    </View>
                  </View>

                  <View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginTop: 8 }}>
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
      ) : section === 'products' ? (
        <View style={{ gap: 10 }}>
          {products.length === 0 ? (
            <Card style={styles.emptyCard}>
              <Text style={[styles.emptyTitle, { color: theme.text }]}>No Products Added</Text>
              <Button title="+ Add Crop / Product" onPress={() => openProductModal()} style={{ marginTop: 10 }} />
            </Card>
          ) : (
            products.map((p) => (
              <Card key={p.id} style={styles.rowCard}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 15, fontWeight: '800', color: theme.text }}>
                    {p.name} <Text style={{ fontSize: 12, color: theme.textSecondary }}>({p.category})</Text>
                  </Text>
                  <Text style={{ fontSize: 12, color: theme.textSecondary, marginTop: 2 }}>
                    Default Grade: {p.defaultGradeName} · Rate: {formatPaisa(p.ratePaisa)} / {p.rateUnit}
                    {p.minStockGrams > 0 ? ` · Min Stock: ${formatWeight(p.minStockGrams, maundKg)}` : ''}
                  </Text>
                </View>
                <TouchableOpacity onPress={() => openProductModal(p)} style={{ padding: 6 }}>
                  <Ionicons name="pencil-outline" size={18} color={theme.primary} />
                </TouchableOpacity>
              </Card>
            ))
          )}
        </View>
      ) : (
        <View style={{ gap: 10 }}>
          {parties.length === 0 ? (
            <Card style={styles.emptyCard}>
              <Text style={[styles.emptyTitle, { color: theme.text }]}>No Buyers or Farmers Yet</Text>
              <Button title="+ Add Party" onPress={() => openPartyModal()} style={{ marginTop: 10 }} />
            </Card>
          ) : (
            parties.map((pt) => (
              <Card key={pt.id} style={styles.rowCard}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 15, fontWeight: '800', color: theme.text }}>
                    {pt.name} <Text style={{ fontSize: 11, color: theme.accent }}>({pt.accountNumber})</Text>
                  </Text>
                  <Text style={{ fontSize: 12, color: theme.textSecondary, marginTop: 2 }}>
                    Role: {pt.role.toUpperCase()} {pt.phone ? `· ${pt.phone}` : ''} {pt.village ? `· ${pt.village}` : ''}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end', marginRight: 8 }}>
                  <Text style={{ fontSize: 13, fontWeight: '800', color: pt.balancePaisa >= 0 ? theme.success : theme.danger }}>
                    {formatPaisa(Math.abs(pt.balancePaisa))}
                  </Text>
                  <Text style={{ fontSize: 10, color: theme.textMuted }}>
                    {pt.balancePaisa >= 0 ? 'To Receive (Lena)' : 'To Pay (Dena)'}
                  </Text>
                </View>
                <TouchableOpacity onPress={() => openPartyModal(pt)} style={{ padding: 6 }}>
                  <Ionicons name="pencil-outline" size={18} color={theme.primary} />
                </TouchableOpacity>
              </Card>
            ))
          )}
        </View>
      )}

      {/* ─── Product Modal ─── */}
      <Modal visible={productModalOpen} transparent animationType="fade" onRequestClose={() => setProductModalOpen(false)}>
        <View style={styles.modalOverlay}>
          <Card style={[styles.modalBox, { backgroundColor: theme.backgroundElement }]}>
            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={[styles.modalTitle, { color: theme.text }]}>
                {editingProduct ? 'Edit Product' : 'Add Crop / Product'}
              </Text>
              <Input label="Product Name" value={prodName} onChangeText={setProdName} placeholder="e.g. Wheat (Gandum)" />
              <Input label="Category" value={prodCategory} onChangeText={setProdCategory} placeholder="Grain" />

              <Text style={[styles.label, { color: theme.textSecondary }]}>Default Quality Grade</Text>
              <View style={styles.pillRow}>
                {activeGrades.map((g) => (
                  <TouchableOpacity
                    key={g.id}
                    onPress={() => setProdGradeName(g.name)}
                    style={[
                      styles.smallChip,
                      {
                        backgroundColor: prodGradeName === g.name ? theme.primary : theme.background,
                        borderColor: prodGradeName === g.name ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <Text style={{ color: prodGradeName === g.name ? '#FFF' : theme.text, fontWeight: '700', fontSize: 12 }}>
                      {g.name}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <View style={styles.twoCol}>
                <View style={{ flex: 1 }}>
                  <Input label="Rate (PKR)" value={prodRateInput} onChangeText={setProdRateInput} keyboardType="numeric" placeholder="4000" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.label, { color: theme.textSecondary }]}>Rate Unit</Text>
                  <View style={styles.pillRow}>
                    {(['maund', 'kg'] as RateUnit[]).map((u) => (
                      <TouchableOpacity
                        key={u}
                        onPress={() => setProdRateUnit(u)}
                        style={[
                          styles.smallChip,
                          {
                            flex: 1,
                            alignItems: 'center',
                            backgroundColor: prodRateUnit === u ? theme.primary : theme.background,
                            borderColor: prodRateUnit === u ? theme.primary : theme.border,
                          },
                        ]}
                      >
                        <Text style={{ color: prodRateUnit === u ? '#FFF' : theme.text, fontWeight: '700', fontSize: 12 }}>
                          /{u}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              </View>

              <Text style={[styles.label, { color: theme.textSecondary }]}>Minimum Stock Alert (Optional)</Text>
              <View style={styles.twoCol}>
                <View style={{ flex: 1 }}>
                  <Input label="Maunds" value={prodMinMaunds} onChangeText={setProdMinMaunds} keyboardType="numeric" />
                </View>
                <View style={{ flex: 1 }}>
                  <Input label="Kg" value={prodMinKg} onChangeText={setProdMinKg} keyboardType="numeric" />
                </View>
              </View>

              <Input label="Notes" value={prodNotes} onChangeText={setProdNotes} placeholder="Optional notes" />

              <View style={styles.modalFooter}>
                <Button title="Cancel" variant="outline" onPress={() => setProductModalOpen(false)} style={{ flex: 1 }} />
                <Button title="Save Product" onPress={handleSaveProduct} style={{ flex: 1 }} />
              </View>
            </ScrollView>
          </Card>
        </View>
      </Modal>

      {/* ─── Party Modal ─── */}
      <Modal visible={partyModalOpen} transparent animationType="fade" onRequestClose={() => setPartyModalOpen(false)}>
        <View style={styles.modalOverlay}>
          <Card style={[styles.modalBox, { backgroundColor: theme.backgroundElement }]}>
            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={[styles.modalTitle, { color: theme.text }]}>
                {editingParty ? 'Edit Party' : 'Add Buyer / Farmer'}
              </Text>
              <Input label="Full Name" value={partyName} onChangeText={setPartyName} placeholder="e.g. Haji Ali Muhammad" />
              <Input label="Phone" value={partyPhone} onChangeText={setPartyPhone} placeholder="0300-1234567" keyboardType="phone-pad" />
              <Input label="Village / City" value={partyVillage} onChangeText={setPartyVillage} placeholder="e.g. Chak 45" />

              <Text style={[styles.label, { color: theme.textSecondary }]}>Role</Text>
              <View style={styles.pillRow}>
                {(['buyer', 'farmer', 'both'] as PartyRole[]).map((r) => (
                  <TouchableOpacity
                    key={r}
                    onPress={() => setPartyRole(r)}
                    style={[
                      styles.smallChip,
                      {
                        flex: 1,
                        alignItems: 'center',
                        backgroundColor: partyRole === r ? theme.primary : theme.background,
                        borderColor: partyRole === r ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <Text style={{ color: partyRole === r ? '#FFF' : theme.text, fontWeight: '700', fontSize: 12 }}>
                      {r.toUpperCase()}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              {!editingParty && (
                <>
                  <Text style={[styles.label, { color: theme.textSecondary }]}>Opening Balance (PKR)</Text>
                  <View style={styles.twoCol}>
                    <View style={{ flex: 1 }}>
                      <Input label="Amount" value={partyOpenAmt} onChangeText={setPartyOpenAmt} keyboardType="numeric" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.label, { color: theme.textSecondary }]}>Balance Type</Text>
                      <View style={styles.pillRow}>
                        {(['lena', 'dena'] as const).map((d) => (
                          <TouchableOpacity
                            key={d}
                            onPress={() => setPartyOpenDir(d)}
                            style={[
                              styles.smallChip,
                              {
                                flex: 1,
                                alignItems: 'center',
                                backgroundColor: partyOpenDir === d ? theme.primary : theme.background,
                                borderColor: partyOpenDir === d ? theme.primary : theme.border,
                              },
                            ]}
                          >
                            <Text style={{ color: partyOpenDir === d ? '#FFF' : theme.text, fontWeight: '700', fontSize: 11 }}>
                              {d === 'lena' ? 'Lena' : 'Dena'}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    </View>
                  </View>
                </>
              )}

              <Input label="Notes" value={partyNotes} onChangeText={setPartyNotes} placeholder="Optional notes" />

              <View style={styles.modalFooter}>
                <Button title="Cancel" variant="outline" onPress={() => setPartyModalOpen(false)} style={{ flex: 1 }} />
                <Button title="Save Party" onPress={handleSaveParty} style={{ flex: 1 }} />
              </View>
            </ScrollView>
          </Card>
        </View>
      </Modal>

      {/* ─── Stock-In Lot Modal ─── */}
      <Modal visible={lotModalOpen} transparent animationType="fade" onRequestClose={() => setLotModalOpen(false)}>
        <View style={styles.modalOverlay}>
          <Card style={[styles.modalBox, { backgroundColor: theme.backgroundElement, maxHeight: '90%' }]}>
            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={[styles.modalTitle, { color: theme.text }]}>Stock-In (New Lot)</Text>

              <Text style={[styles.label, { color: theme.textSecondary }]}>Stock Ownership</Text>
              <View style={styles.pillRow}>
                {(['commission', 'own'] as LotOwnership[]).map((ow) => (
                  <TouchableOpacity
                    key={ow}
                    onPress={() => setLotOwnership(ow)}
                    style={[
                      styles.smallChip,
                      {
                        flex: 1,
                        alignItems: 'center',
                        backgroundColor: lotOwnership === ow ? theme.primary : theme.background,
                        borderColor: lotOwnership === ow ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <Text style={{ color: lotOwnership === ow ? '#FFF' : theme.text, fontWeight: '700', fontSize: 12 }}>
                      {ow === 'commission' ? 'Commission (Farmer)' : 'Own Stock'}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Input label="Date (YYYY-MM-DD)" value={lotDate} onChangeText={setLotDate} />

              <Text style={[styles.label, { color: theme.textSecondary }]}>Farmer / Supplier</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
                <View style={styles.pillRow}>
                  {farmers.map((f) => (
                    <TouchableOpacity
                      key={f.id}
                      onPress={() => setLotSupplierId(f.id)}
                      style={[
                        styles.smallChip,
                        {
                          backgroundColor: lotSupplierId === f.id ? theme.primary : theme.background,
                          borderColor: lotSupplierId === f.id ? theme.primary : theme.border,
                        },
                      ]}
                    >
                      <Text style={{ color: lotSupplierId === f.id ? '#FFF' : theme.text, fontWeight: '700', fontSize: 12 }}>
                        {f.name}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </ScrollView>

              <Text style={[styles.label, { color: theme.textSecondary }]}>Product</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
                <View style={styles.pillRow}>
                  {products.map((p) => (
                    <TouchableOpacity
                      key={p.id}
                      onPress={() => {
                        setLotProductId(p.id);
                        setLotGradeName(p.defaultGradeName);
                      }}
                      style={[
                        styles.smallChip,
                        {
                          backgroundColor: lotProductId === p.id ? theme.primary : theme.background,
                          borderColor: lotProductId === p.id ? theme.primary : theme.border,
                        },
                      ]}
                    >
                      <Text style={{ color: lotProductId === p.id ? '#FFF' : theme.text, fontWeight: '700', fontSize: 12 }}>
                        {p.name}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </ScrollView>

              <Text style={[styles.label, { color: theme.textSecondary }]}>Quality Grade</Text>
              <View style={styles.pillRow}>
                {activeGrades.map((g) => (
                  <TouchableOpacity
                    key={g.id}
                    onPress={() => setLotGradeName(g.name)}
                    style={[
                      styles.smallChip,
                      {
                        backgroundColor: lotGradeName === g.name ? theme.primary : theme.background,
                        borderColor: lotGradeName === g.name ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <Text style={{ color: lotGradeName === g.name ? '#FFF' : theme.text, fontWeight: '700', fontSize: 12 }}>
                      {g.name}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={[styles.label, { color: theme.textSecondary }]}>Gross Weight (1 Maund = {maundKg} kg)</Text>
              <View style={styles.twoCol}>
                <View style={{ flex: 1 }}>
                  <Input label="Maunds" value={lotGrossMaunds} onChangeText={setLotGrossMaunds} keyboardType="numeric" placeholder="0" />
                </View>
                <View style={{ flex: 1 }}>
                  <Input label="Kg" value={lotGrossKg} onChangeText={setLotGrossKg} keyboardType="numeric" placeholder="0" />
                </View>
              </View>

              <View style={styles.twoCol}>
                <View style={{ flex: 1 }}>
                  <Input label="Bags (Bori, optional)" value={lotBags} onChangeText={setLotBags} keyboardType="numeric" placeholder="0" />
                </View>
                <View style={{ flex: 1 }}>
                  <Input label="Bardana Deduct (kg)" value={lotBardanaKg} onChangeText={setLotBardanaKg} keyboardType="numeric" placeholder="0" />
                </View>
              </View>

              <View style={styles.twoCol}>
                <View style={{ flex: 1 }}>
                  <Input label="Katt / Moisture (kg)" value={lotKattKg} onChangeText={setLotKattKg} keyboardType="numeric" placeholder="0" />
                </View>
                <View style={{ flex: 1 }}>
                  <Input label="Vehicle Number" value={lotVehicle} onChangeText={setLotVehicle} placeholder="e.g. LHR-4412" />
                </View>
              </View>

              {lotOwnership === 'own' && (
                <View style={styles.twoCol}>
                  <View style={{ flex: 1 }}>
                    <Input label="Purchase Rate (PKR)" value={lotPurchaseRate} onChangeText={setLotPurchaseRate} keyboardType="numeric" placeholder="3800" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.label, { color: theme.textSecondary }]}>Rate Unit</Text>
                    <View style={styles.pillRow}>
                      {(['maund', 'kg'] as RateUnit[]).map((u) => (
                        <TouchableOpacity
                          key={u}
                          onPress={() => setLotPurchaseUnit(u)}
                          style={[
                            styles.smallChip,
                            {
                              flex: 1,
                              alignItems: 'center',
                              backgroundColor: lotPurchaseUnit === u ? theme.primary : theme.background,
                              borderColor: lotPurchaseUnit === u ? theme.primary : theme.border,
                            },
                          ]}
                        >
                          <Text style={{ color: lotPurchaseUnit === u ? '#FFF' : theme.text, fontWeight: '700', fontSize: 12 }}>
                            /{u}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>
                </View>
              )}

              <View style={[styles.netPreview, { backgroundColor: theme.primary + '12', borderColor: theme.primary + '30' }]}>
                <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textSecondary }}>Net Stock Weight:</Text>
                <Text style={{ fontSize: 15, fontWeight: '800', color: theme.primary }}>
                  {formatWeight(netGramsPreview, maundKg)}
                </Text>
              </View>

              <Input label="Notes" value={lotNotes} onChangeText={setLotNotes} placeholder="Optional notes" />

              <View style={styles.modalFooter}>
                <Button title="Cancel" variant="outline" onPress={() => setLotModalOpen(false)} style={{ flex: 1 }} />
                <Button title="Save Stock-In" onPress={handleSaveLot} style={{ flex: 1 }} />
              </View>
            </ScrollView>
          </Card>
        </View>
      </Modal>

      {/* ─── Shortage / Adjustment Modal ─── */}
      <Modal visible={!!adjModalLot} transparent animationType="fade" onRequestClose={() => setAdjModalLot(null)}>
        <View style={styles.modalOverlay}>
          <Card style={[styles.modalBox, { backgroundColor: theme.backgroundElement }]}>
            <Text style={[styles.modalTitle, { color: theme.text }]}>
              Adjust Lot {adjModalLot?.slipNumber}
            </Text>
            <Text style={{ fontSize: 12, color: theme.textSecondary, marginBottom: 10 }}>
              Current remaining: {adjModalLot ? formatWeight(adjModalLot.remainingGrams, maundKg) : ''}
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
                  <Text style={{ color: adjType === t ? '#FFF' : theme.text, fontWeight: '700', fontSize: 11 }}>
                    {t.toUpperCase()}
                  </Text>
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
                    <Text style={{ color: adjDirection === d ? '#1A1A1A' : theme.text, fontWeight: '700', fontSize: 11 }}>
                      {d === 'deduct' ? 'Deduct (-)' : 'Add (+)'}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}

            <View style={styles.twoCol}>
              <View style={{ flex: 1 }}>
                <Input label="Maunds" value={adjMaunds} onChangeText={setAdjMaunds} keyboardType="numeric" />
              </View>
              <View style={{ flex: 1 }}>
                <Input label="Kg" value={adjKg} onChangeText={setAdjKg} keyboardType="numeric" />
              </View>
            </View>

            <Input label="Reason (Required)" value={adjReason} onChangeText={setAdjReason} placeholder="e.g. Moisture loss / drying" />

            <View style={styles.modalFooter}>
              <Button title="Cancel" variant="outline" onPress={() => setAdjModalLot(null)} style={{ flex: 1 }} />
              <Button title="Apply" onPress={handleSaveAdjustment} style={{ flex: 1 }} />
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
  pill: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, borderWidth: 1 },
  smallChip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, borderWidth: 1 },
  actionBtns: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  card: { padding: 16 },
  sectionHeading: { fontSize: 15, fontWeight: '800', marginBottom: 10 },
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
  rowCard: { padding: 14, flexDirection: 'row', alignItems: 'center' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', padding: 16 },
  modalBox: { width: '100%', maxWidth: 500, padding: 20 },
  modalTitle: { fontSize: 17, fontWeight: '800', marginBottom: 12 },
  label: { fontSize: 12, fontWeight: '700', marginBottom: 6, marginTop: 4 },
  twoCol: { flexDirection: 'row', gap: 10 },
  netPreview: { padding: 12, borderRadius: 10, borderWidth: 1, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginVertical: 10 },
  modalFooter: { flexDirection: 'row', gap: 10, marginTop: 14 },
});
