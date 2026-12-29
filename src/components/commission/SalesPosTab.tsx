import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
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
  CommissionChargeType,
  CommissionLot,
  CommissionParty,
  CommissionPaymentMethod,
  CommissionSale,
  CommissionSettings,
} from '../../services/commissionDb';
import {
  calculateSaleBreakdown,
  ChargeInput,
  ChargePayer,
  formatPaisa,
  formatWeight,
  RateUnit,
  toGrams,
  toPaisa,
} from '../../services/commissionMath';
import { Button } from '../Button';
import { Card } from '../Card';
import { Input } from '../Input';
import { sanitizeDecimal } from '../../utils/inputSanitizers';

export function SalesPosTab({
  businessId,
  settings,
  chargeTypes,
  createdBy,
  onOpenSlip,
}: {
  businessId: string;
  settings: CommissionSettings;
  chargeTypes: CommissionChargeType[];
  createdBy: string;
  onOpenSlip?: (saleId: string) => void;
}) {
  const theme = useTheme();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isDesktop = width >= 960;
  const maundKg = settings.maundKg || 40;

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [buyers, setBuyers] = useState<CommissionParty[]>([]);
  const [lots, setLots] = useState<CommissionLot[]>([]);
  const [recentSales, setRecentSales] = useState<CommissionSale[]>([]);

  // Form state
  const [saleDate, setSaleDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [buyerSearch, setBuyerSearch] = useState('');
  const [selectedBuyerId, setSelectedBuyerId] = useState('');
  const [selectedLotId, setSelectedLotId] = useState('');
  const [maundsInput, setMaundsInput] = useState('');
  const [kgInput, setKgInput] = useState('');
  const [tonsInput, setTonsInput] = useState('');
  const [qtyInput, setQtyInput] = useState('');
  const [rateInput, setRateInput] = useState('');
  const [rateUnit, setRateUnit] = useState<RateUnit>('maund');
  const [paidInput, setPaidInput] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState<CommissionPaymentMethod>('cash');
  const [notes, setNotes] = useState('');
  const [showCharges, setShowCharges] = useState(false);

  const [saleCharges, setSaleCharges] = useState<
    Array<ChargeInput & { rateText: string; enabled: boolean }>
  >([]);

  const initChargeRows = useCallback(() => {
    setSaleCharges(
      chargeTypes
        .filter((c) => c.active === 1)
        .map((c) => ({
          id: c.id,
          code: c.code,
          name: c.name,
          nameUr: c.nameUr,
          calcMode: c.calcMode,
          rate: c.defaultRate,
          rateText: (c.defaultRate / 100).toString(),
          payer: c.defaultPayer,
          enabled: true,
        }))
    );
  }, [chargeTypes]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [b, l, s] = await Promise.all([
        commissionDb.getParties(businessId, 'buyer'),
        commissionDb.getLots(businessId, { inStockOnly: true }),
        commissionDb.getSales(businessId, 15),
      ]);
      setBuyers(b);
      setLots(l);
      setRecentSales(s);
      if (b.length > 0 && !selectedBuyerId) setSelectedBuyerId(b[0].id);
      if (l.length > 0 && !selectedLotId) {
        setSelectedLotId(l[0].id);
        setRateUnit(l[0].trackingMode === 'quantity' ? 'unit' : 'maund');
      }
    } catch (err) {
      console.error('[SalesPOS] Load error:', err);
    } finally {
      setLoading(false);
    }
  }, [businessId, selectedBuyerId, selectedLotId]);

  useEffect(() => { initChargeRows(); }, [initChargeRows]);
  useEffect(() => { loadData(); }, [loadData]);

  const selectedLot = useMemo(() => lots.find((l) => l.id === selectedLotId) || null, [lots, selectedLotId]);
  const isQtyLot = selectedLot?.trackingMode === 'quantity';

  const filteredBuyers = useMemo(() => {
    const q = buyerSearch.trim().toLowerCase();
    if (!q) return buyers;
    return buyers.filter(
      (b) =>
        b.name.toLowerCase().includes(q) ||
        b.phone.toLowerCase().includes(q) ||
        b.village.toLowerCase().includes(q)
    );
  }, [buyers, buyerSearch]);

  const weightGrams = isQtyLot
    ? Math.max(0, Math.round(parseFloat(qtyInput || '0')))
    : rateUnit === 'ton' && tonsInput
      ? Math.round(parseFloat(tonsInput || '0') * 1_000_000)
      : toGrams(parseFloat(maundsInput || '0'), parseFloat(kgInput || '0'), maundKg);

  const ratePaisa = toPaisa(parseFloat(rateInput || '0'));
  const paidAmountPaisa = toPaisa(parseFloat(paidInput || '0'));

  const activeChargeInputs: ChargeInput[] = useMemo(
    () =>
      saleCharges
        .filter((c) => c.enabled)
        .map((c) => ({
          id: c.id,
          code: c.code,
          name: c.name,
          nameUr: c.nameUr,
          calcMode: c.calcMode,
          rate: toPaisa(parseFloat(c.rateText || '0')),
          payer: c.payer,
        })),
    [saleCharges]
  );

  const breakdown = useMemo(
    () =>
      calculateSaleBreakdown({
        weightGrams,
        ratePaisa,
        rateUnit: isQtyLot ? 'unit' : rateUnit,
        maundKg,
        charges: activeChargeInputs,
      }),
    [weightGrams, ratePaisa, rateUnit, isQtyLot, maundKg, activeChargeInputs]
  );

  const exceedsStock = selectedLot ? weightGrams > selectedLot.remainingGrams : false;

  const handleSaveSale = async () => {
    if (!selectedBuyerId) {
      Alert.alert('Select Buyer', 'Please select a buyer first.');
      return;
    }
    if (!selectedLot) {
      Alert.alert('Select Lot', 'Please select an active stock lot.');
      return;
    }
    if (weightGrams <= 0) {
      Alert.alert('Invalid Quantity/Weight', 'Enter a valid quantity or weight.');
      return;
    }
    if (exceedsStock) {
      Alert.alert('Insufficient Stock', 'Sale exceeds available stock in this lot.');
      return;
    }
    if (ratePaisa <= 0) {
      Alert.alert('Invalid Rate', 'Enter a valid rate greater than 0.');
      return;
    }

    setSaving(true);
    try {
      const { sale } = await commissionDb.createSale(businessId, {
        saleDate,
        lotId: selectedLot.id,
        buyerId: selectedBuyerId,
        weightGrams,
        ratePaisa,
        rateUnit: isQtyLot ? 'unit' : rateUnit,
        charges: activeChargeInputs,
        paidAmountPaisa,
        paymentMethod,
        notes,
        createdBy,
      });

      setMaundsInput('');
      setKgInput('');
      setTonsInput('');
      setQtyInput('');
      setPaidInput('0');
      setNotes('');
      await loadData();
      Alert.alert('Sale Saved', `Slip ${sale.slipNumber} saved and posted to Khata.`);
      if (onOpenSlip) onOpenSlip(sale.id);
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Could not save sale.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={theme.primary} />
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
      <View style={[styles.layout, isDesktop && styles.layoutDesktop]}>
        {/* Left Panel: Clean Step-by-Step POS */}
        <View style={isDesktop ? styles.leftCol : { gap: 14 }}>
          {/* Step 1: Buyer */}
          <Card style={styles.card}>
            <View style={styles.stepHeader}>
              <Text style={[styles.stepTitle, { color: theme.text }]}>1. Select Buyer</Text>
              <Button title="+ Add Buyer / Stock" size="small" variant="outline" onPress={() => router.push('/commission/lots' as any)} />
            </View>
            <TextInput
              style={[styles.searchInput, { color: theme.text, borderColor: theme.border, backgroundColor: theme.background }]}
              placeholder="Search buyer by name, phone, village..."
              placeholderTextColor={theme.textMuted}
              value={buyerSearch}
              onChangeText={setBuyerSearch}
            />
            {filteredBuyers.length === 0 ? (
              <Text style={{ fontSize: 12, color: theme.textMuted }}>No buyers found. Add a buyer in Inventory.</Text>
            ) : (
              <View style={styles.gridCards}>
                {filteredBuyers.slice(0, 8).map((b) => {
                  const sel = selectedBuyerId === b.id;
                  return (
                    <TouchableOpacity
                      key={b.id}
                      onPress={() => setSelectedBuyerId(b.id)}
                      style={[
                        styles.pickCard,
                        {
                          backgroundColor: sel ? theme.primary : theme.background,
                          borderColor: sel ? theme.primary : theme.border,
                        },
                      ]}
                    >
                      <Text style={{ color: sel ? '#FFF' : theme.text, fontWeight: '800', fontSize: 13 }} numberOfLines={1}>{b.name}</Text>
                      <Text style={{ color: sel ? '#E5E7EB' : theme.textSecondary, fontSize: 11 }} numberOfLines={1}>
                        {b.village || b.phone || b.accountNumber}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}
          </Card>

          {/* Step 2: Product / Lot */}
          <Card style={styles.card}>
            <Text style={[styles.stepTitle, { color: theme.text, marginBottom: 10 }]}>2. Select Stock Lot</Text>
            {lots.length === 0 ? (
              <View style={{ paddingVertical: 12 }}>
                <Text style={{ color: theme.danger, fontSize: 13, fontWeight: '600' }}>
                  No stock lots available. Go to Inventory to add stock first.
                </Text>
              </View>
            ) : (
              <View style={styles.gridCards}>
                {lots.map((l) => {
                  const sel = selectedLotId === l.id;
                  const remLabel = l.trackingMode === 'quantity' ? `${l.remainingGrams} pcs` : formatWeight(l.remainingGrams, maundKg);
                  return (
                    <TouchableOpacity
                      key={l.id}
                      onPress={() => {
                        setSelectedLotId(l.id);
                        setRateUnit(l.trackingMode === 'quantity' ? 'unit' : 'maund');
                      }}
                      style={[
                        styles.pickCard,
                        {
                          backgroundColor: sel ? theme.primary : theme.background,
                          borderColor: sel ? theme.primary : theme.border,
                        },
                      ]}
                    >
                      <Text style={{ color: sel ? '#FFF' : theme.text, fontWeight: '800', fontSize: 13 }} numberOfLines={1}>
                        {l.productName} ({l.gradeName})
                      </Text>
                      <Text style={{ color: sel ? '#E5E7EB' : theme.textSecondary, fontSize: 11 }}>
                        {l.slipNumber} · {remLabel}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}
          </Card>

          {/* Step 3: Weight / Quantity & Rate */}
          <Card style={styles.card}>
            <Text style={[styles.stepTitle, { color: theme.text, marginBottom: 10 }]}>
              3. {isQtyLot ? 'Quantity & Rate' : 'Weight & Rate'}
            </Text>
            {isQtyLot ? (
              <View style={styles.twoCol}>
                <View style={{ flex: 1 }}>
                  <Input label="Quantity (Pcs / Bags)" value={qtyInput} onChangeText={setQtyInput} keyboardType="numeric" placeholder="10" />
                </View>
                <View style={{ flex: 1 }}>
                  <Input label="Rate per Unit (PKR)" value={rateInput} onChangeText={setRateInput} keyboardType="numeric" placeholder="4500" />
                </View>
              </View>
            ) : (
              <>
                <View style={styles.twoCol}>
                  <View style={{ flex: 1 }}>
                    <Input label="Maunds" value={maundsInput} onChangeText={(v) => { setMaundsInput(v); setTonsInput(''); }} keyboardType="numeric" placeholder="12" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Input label="Kg" value={kgInput} onChangeText={(v) => { setKgInput(v); setTonsInput(''); }} keyboardType="numeric" placeholder="15" />
                  </View>
                  {rateUnit === 'ton' && (
                    <View style={{ flex: 1 }}>
                      <Input label="Tons" value={tonsInput} onChangeText={setTonsInput} keyboardType="numeric" placeholder="1.5" />
                    </View>
                  )}
                </View>
                <View style={styles.twoCol}>
                  <View style={{ flex: 1 }}>
                    <Input label="Rate (PKR)" value={rateInput} onChangeText={setRateInput} keyboardType="numeric" placeholder="4000" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.label, { color: theme.textSecondary }]}>Rate Unit</Text>
                    <View style={styles.pillRow}>
                      {(['maund', 'kg', 'ton'] as RateUnit[]).map((u) => (
                        <TouchableOpacity
                          key={u}
                          onPress={() => setRateUnit(u)}
                          style={[
                            styles.chip,
                            {
                              flex: 1,
                              alignItems: 'center',
                              backgroundColor: rateUnit === u ? theme.primary : theme.background,
                              borderColor: rateUnit === u ? theme.primary : theme.border,
                            },
                          ]}
                        >
                          <Text style={{ color: rateUnit === u ? '#FFF' : theme.text, fontWeight: '700', fontSize: 12 }}>/{u}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>
                </View>
              </>
            )}

            {weightGrams > 0 && (
              <Text style={{ fontSize: 12, fontWeight: '700', color: exceedsStock ? theme.danger : theme.primary, marginTop: 4 }}>
                {exceedsStock ? 'Exceeds available lot stock! ' : ''}
                {isQtyLot ? `${weightGrams} pcs / bags` : formatWeight(weightGrams, maundKg, settings.language)}
              </Text>
            )}

            {/* Collapsible Charges */}
            <TouchableOpacity onPress={() => setShowCharges(!showCharges)} style={styles.chargesToggle}>
              <Text style={{ fontSize: 13, fontWeight: '800', color: theme.primary }}>
                {showCharges ? 'Hide Charges' : 'Edit Commission & Charges'}
              </Text>
              <Ionicons name={showCharges ? 'chevron-up' : 'chevron-down'} size={16} color={theme.primary} />
            </TouchableOpacity>

            {showCharges &&
              saleCharges.map((ch, idx) => (
                <View key={ch.id} style={[styles.chargeRow, { borderColor: theme.border, backgroundColor: theme.background }]}>
                  <TouchableOpacity
                    onPress={() => {
                      const next = [...saleCharges];
                      next[idx].enabled = !next[idx].enabled;
                      setSaleCharges(next);
                    }}
                    style={{ marginRight: 8 }}
                  >
                    <Ionicons name={ch.enabled ? 'checkbox' : 'square-outline'} size={20} color={ch.enabled ? theme.primary : theme.textMuted} />
                  </TouchableOpacity>
                  <Text style={{ flex: 1, fontSize: 12, fontWeight: '700', color: theme.text }}>
                    {ch.name} ({ch.calcMode === 'percent' ? '%' : ch.calcMode === 'per_maund' ? 'Rs/m' : 'Rs'})
                  </Text>
                  <TextInput
                    style={[styles.rateSmallInput, { color: theme.text, borderColor: theme.border, backgroundColor: theme.backgroundElement }]}
                    value={ch.rateText}
                    keyboardType="numeric"
                    onChangeText={(txt) => {
                      const next = [...saleCharges];
                      next[idx].rateText = sanitizeDecimal(txt);
                      setSaleCharges(next);
                    }}
                  />
                  <TouchableOpacity
                    onPress={() => {
                      const order: ChargePayer[] = ['buyer', 'farmer', 'shop'];
                      const next = [...saleCharges];
                      next[idx].payer = order[(order.indexOf(ch.payer) + 1) % order.length];
                      setSaleCharges(next);
                    }}
                    style={[styles.payerBadge, { backgroundColor: theme.accent + '30' }]}
                  >
                    <Text style={{ fontSize: 10, fontWeight: '800', color: theme.text }}>{ch.payer.toUpperCase()}</Text>
                  </TouchableOpacity>
                </View>
              ))}
          </Card>
        </View>

        {/* Right Panel: Bill Summary & Payment */}
        <View style={[styles.rightCol, isDesktop && styles.rightColDesktop]}>
          <Card style={styles.card}>
            <Text style={[styles.stepTitle, { color: theme.text, marginBottom: 12 }]}>Bill Summary</Text>

            <View style={[styles.calcRow, { borderBottomColor: theme.border }]}>
              <Text style={{ color: theme.textSecondary, fontWeight: '600' }}>Gross Amount</Text>
              <Text style={{ color: theme.text, fontWeight: '800', fontSize: 16 }}>{formatPaisa(breakdown.grossAmountPaisa)}</Text>
            </View>
            {breakdown.charges.filter((c) => c.amountPaisa > 0).map((c) => (
              <View key={c.id} style={[styles.calcRow, { borderBottomColor: theme.border }]}>
                <Text style={{ color: theme.textSecondary, fontSize: 12 }}>{c.name} ({c.payer})</Text>
                <Text style={{ color: theme.text, fontWeight: '700', fontSize: 13 }}>{formatPaisa(c.amountPaisa)}</Text>
              </View>
            ))}

            <View style={[styles.totalBox, { backgroundColor: theme.primary + '12', borderColor: theme.primary + '35' }]}>
              <View style={styles.calcRowNoBorder}>
                <Text style={{ color: theme.text, fontWeight: '800', fontSize: 15 }}>Total Bill</Text>
                <Text style={{ color: theme.primary, fontWeight: '800', fontSize: 22 }}>{formatPaisa(breakdown.buyerTotalPaisa)}</Text>
              </View>
              <View style={styles.calcRowNoBorder}>
                <Text style={{ color: theme.textSecondary, fontSize: 12 }}>Paid Now</Text>
                <Text style={{ color: theme.success, fontWeight: '700' }}>{formatPaisa(paidAmountPaisa)}</Text>
              </View>
              <View style={styles.calcRowNoBorder}>
                <Text style={{ color: theme.textSecondary, fontSize: 12 }}>Balance (Lena)</Text>
                <Text style={{ color: theme.danger, fontWeight: '800' }}>{formatPaisa(breakdown.buyerTotalPaisa - paidAmountPaisa)}</Text>
              </View>
            </View>

            {selectedLot?.ownership === 'commission' && (
              <View style={[styles.totalBox, { backgroundColor: theme.secondary + '12', borderColor: theme.secondary + '35', marginTop: 10 }]}>
                <View style={styles.calcRowNoBorder}>
                  <Text style={{ color: theme.text, fontWeight: '800' }}>Farmer Net ({selectedLot.supplierName})</Text>
                  <Text style={{ color: theme.secondary, fontWeight: '800', fontSize: 17 }}>{formatPaisa(breakdown.farmerNetPaisa)}</Text>
                </View>
              </View>
            )}

            <View style={{ marginTop: 12 }}>
              <Input label="Cash / Amount Paid Now (PKR)" value={paidInput} onChangeText={setPaidInput} keyboardType="numeric" />
              <Text style={[styles.label, { color: theme.textSecondary }]}>Payment Method</Text>
              <View style={styles.pillRow}>
                {(['cash', 'bank', 'cheque', 'mobile_wallet'] as CommissionPaymentMethod[]).map((pm) => (
                  <TouchableOpacity
                    key={pm}
                    onPress={() => setPaymentMethod(pm)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: paymentMethod === pm ? theme.primary : theme.background,
                        borderColor: paymentMethod === pm ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <Text style={{ color: paymentMethod === pm ? '#FFF' : theme.text, fontWeight: '700', fontSize: 11 }}>
                      {pm.replace('_', ' ').toUpperCase()}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Input label="Sale Date" value={saleDate} onChangeText={setSaleDate} />
            </View>

            <Button
              title={saving ? 'Saving...' : 'Complete Sale & Print Slip'}
              onPress={handleSaveSale}
              disabled={saving || exceedsStock}
              size="large"
              style={{ marginTop: 8 }}
            />
          </Card>

          <Card style={styles.card}>
            <Text style={[styles.stepTitle, { color: theme.text, marginBottom: 8 }]}>Recent Sales</Text>
            {recentSales.length === 0 ? (
              <Text style={{ color: theme.textSecondary, fontSize: 12 }}>No sales recorded yet.</Text>
            ) : (
              recentSales.map((s) => (
                <TouchableOpacity
                  key={s.id}
                  onPress={() => onOpenSlip && onOpenSlip(s.id)}
                  style={[styles.saleRow, { borderBottomColor: theme.border }]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontWeight: '800', color: theme.text, fontSize: 13 }}>{s.slipNumber} · {s.buyerName}</Text>
                    <Text style={{ fontSize: 11, color: theme.textSecondary }}>{s.saleDate} · {s.productName} ({s.gradeName})</Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={{ fontWeight: '800', color: theme.primary, fontSize: 13 }}>{formatPaisa(s.buyerTotalPaisa)}</Text>
                    <Text style={{ fontSize: 10, color: theme.textMuted }}>Bal: {formatPaisa(s.balancePaisa)}</Text>
                  </View>
                </TouchableOpacity>
              ))
            )}
          </Card>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40 },
  body: { padding: 16, paddingBottom: 40 },
  layout: { gap: 16 },
  layoutDesktop: { flexDirection: 'row', alignItems: 'flex-start' },
  leftCol: { flex: 1.35, gap: 14 },
  rightCol: { gap: 14 },
  rightColDesktop: { flex: 1 },
  card: { padding: 16 },
  stepHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  stepTitle: { fontSize: 16, fontWeight: '800' },
  label: { fontSize: 12, fontWeight: '700', marginBottom: 6, marginTop: 4 },
  searchInput: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 9, fontSize: 13, marginBottom: 10 },
  gridCards: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pickCard: { paddingHorizontal: 12, paddingVertical: 9, borderRadius: 10, borderWidth: 1, minWidth: 150, flexGrow: 1 },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 6 },
  chip: { paddingHorizontal: 10, paddingVertical: 7, borderRadius: 8, borderWidth: 1 },
  twoCol: { flexDirection: 'row', gap: 10 },
  chargesToggle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10, marginTop: 6 },
  chargeRow: { flexDirection: 'row', alignItems: 'center', padding: 8, borderRadius: 8, borderWidth: 1, marginBottom: 6 },
  rateSmallInput: { width: 64, borderWidth: 1, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4, fontSize: 12, textAlign: 'right', marginRight: 6 },
  payerBadge: { paddingHorizontal: 8, paddingVertical: 5, borderRadius: 6 },
  calcRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8, borderBottomWidth: 1 },
  calcRowNoBorder: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 3 },
  totalBox: { padding: 12, borderRadius: 10, borderWidth: 1, marginTop: 10 },
  saleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1 },
});
