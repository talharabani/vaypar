import { Ionicons } from '@expo/vector-icons';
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
  const [rateInput, setRateInput] = useState('');
  const [rateUnit, setRateUnit] = useState<RateUnit>('maund');
  const [paidInput, setPaidInput] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState<CommissionPaymentMethod>('cash');
  const [notes, setNotes] = useState('');

  // Editable charges for current sale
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
        commissionDb.getSales(businessId, 25),
      ]);
      setBuyers(b);
      setLots(l);
      setRecentSales(s);
      if (b.length > 0 && !selectedBuyerId) setSelectedBuyerId(b[0].id);
      if (l.length > 0 && !selectedLotId) setSelectedLotId(l[0].id);
    } catch (err) {
      console.error('[SalesPOS] Load error:', err);
    } finally {
      setLoading(false);
    }
  }, [businessId, selectedBuyerId, selectedLotId]);

  useEffect(() => {
    initChargeRows();
  }, [initChargeRows]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const selectedLot = useMemo(() => lots.find((l) => l.id === selectedLotId) || null, [lots, selectedLotId]);

  const filteredBuyers = useMemo(() => {
    const q = buyerSearch.trim().toLowerCase();
    if (!q) return buyers;
    return buyers.filter(
      (b) =>
        b.name.toLowerCase().includes(q) ||
        b.phone.toLowerCase().includes(q) ||
        b.village.toLowerCase().includes(q) ||
        b.accountNumber.toLowerCase().includes(q)
    );
  }, [buyers, buyerSearch]);

  const weightGrams = toGrams(parseFloat(maundsInput || '0'), parseFloat(kgInput || '0'), maundKg);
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
        rateUnit,
        maundKg,
        charges: activeChargeInputs,
      }),
    [weightGrams, ratePaisa, rateUnit, maundKg, activeChargeInputs]
  );

  const exceedsStock = selectedLot ? weightGrams > selectedLot.remainingGrams : false;

  const handleSaveSale = async () => {
    if (!selectedBuyerId) {
      Alert.alert('Select Buyer', 'Please select or create a buyer first.');
      return;
    }
    if (!selectedLot) {
      Alert.alert('Select Lot', 'Please select an active stock lot.');
      return;
    }
    if (weightGrams <= 0) {
      Alert.alert('Invalid Weight', 'Enter a valid sale weight.');
      return;
    }
    if (exceedsStock) {
      Alert.alert(
        'Insufficient Stock',
        `Available in lot ${selectedLot.slipNumber}: ${formatWeight(selectedLot.remainingGrams, maundKg)}`
      );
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
        rateUnit,
        charges: activeChargeInputs,
        paidAmountPaisa,
        paymentMethod,
        notes,
        createdBy,
      });

      setMaundsInput('');
      setKgInput('');
      setPaidInput('0');
      setNotes('');
      await loadData();
      Alert.alert('Sale Recorded', `Slip ${sale.slipNumber} saved and posted to Khata.`);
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
        {/* Left: Sale Entry Form */}
        <Card style={[styles.formCard, isDesktop && styles.leftCol]}>
          <Text style={[styles.title, { color: theme.text }]}>New Aarhat Sale</Text>
          <Input label="Sale Date (YYYY-MM-DD)" value={saleDate} onChangeText={setSaleDate} />

          {/* Buyer Search & Picker */}
          <Text style={[styles.label, { color: theme.textSecondary }]}>Buyer</Text>
          <TextInput
            style={[styles.searchInput, { color: theme.text, borderColor: theme.border, backgroundColor: theme.background }]}
            placeholder="Search buyer by name, phone, village..."
            placeholderTextColor={theme.textMuted}
            value={buyerSearch}
            onChangeText={setBuyerSearch}
          />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
            <View style={styles.pillRow}>
              {filteredBuyers.map((b) => {
                const sel = selectedBuyerId === b.id;
                return (
                  <TouchableOpacity
                    key={b.id}
                    onPress={() => setSelectedBuyerId(b.id)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: sel ? theme.primary : theme.background,
                        borderColor: sel ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <Text style={{ color: sel ? '#FFF' : theme.text, fontWeight: '700', fontSize: 12 }}>
                      {b.name} {b.village ? `(${b.village})` : ''}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </ScrollView>

          {/* Lot Picker */}
          <Text style={[styles.label, { color: theme.textSecondary }]}>Stock Lot</Text>
          {lots.length === 0 ? (
            <Text style={{ color: theme.danger, fontSize: 12, marginBottom: 10 }}>
              No stock lots available. Add stock in Stock & Lots first.
            </Text>
          ) : (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
              <View style={styles.pillRow}>
                {lots.map((l) => {
                  const sel = selectedLotId === l.id;
                  return (
                    <TouchableOpacity
                      key={l.id}
                      onPress={() => setSelectedLotId(l.id)}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: sel ? theme.primary : theme.background,
                          borderColor: sel ? theme.primary : theme.border,
                        },
                      ]}
                    >
                      <Text style={{ color: sel ? '#FFF' : theme.text, fontWeight: '700', fontSize: 12 }}>
                        {l.slipNumber} · {l.productName} ({l.gradeName}) · {formatWeight(l.remainingGrams, maundKg)}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </ScrollView>
          )}

          {/* Weight Input */}
          <Text style={[styles.label, { color: theme.textSecondary }]}>
            Weight (1 Maund = {maundKg} kg) {selectedLot ? `· Available: ${formatWeight(selectedLot.remainingGrams, maundKg)}` : ''}
          </Text>
          <View style={styles.twoCol}>
            <View style={{ flex: 1 }}>
              <Input label="Maunds" value={maundsInput} onChangeText={setMaundsInput} keyboardType="numeric" placeholder="12" />
            </View>
            <View style={{ flex: 1 }}>
              <Input label="Kg" value={kgInput} onChangeText={setKgInput} keyboardType="numeric" placeholder="15" />
            </View>
          </View>
          {weightGrams > 0 && (
            <Text style={{ fontSize: 12, fontWeight: '700', color: exceedsStock ? theme.danger : theme.primary, marginBottom: 8 }}>
              {exceedsStock ? 'Exceeds available lot weight! ' : ''}Total: {formatWeight(weightGrams, maundKg)}
            </Text>
          )}

          {/* Rate & Unit */}
          <View style={styles.twoCol}>
            <View style={{ flex: 1 }}>
              <Input label="Rate (PKR)" value={rateInput} onChangeText={setRateInput} keyboardType="numeric" placeholder="4000" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.label, { color: theme.textSecondary }]}>Rate Unit</Text>
              <View style={styles.pillRow}>
                {(['maund', 'kg'] as RateUnit[]).map((u) => (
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
                    <Text style={{ color: rateUnit === u ? '#FFF' : theme.text, fontWeight: '700', fontSize: 12 }}>
                      /{u}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          </View>

          {/* Configurable Charges */}
          <Text style={[styles.label, { color: theme.textSecondary, marginTop: 6 }]}>Charges & Who Pays</Text>
          {saleCharges.map((ch, idx) => (
            <View key={ch.id} style={[styles.chargeRow, { borderColor: theme.border, backgroundColor: theme.background }]}>
              <TouchableOpacity
                onPress={() => {
                  const next = [...saleCharges];
                  next[idx].enabled = !next[idx].enabled;
                  setSaleCharges(next);
                }}
                style={{ marginRight: 8 }}
              >
                <Ionicons
                  name={ch.enabled ? 'checkbox' : 'square-outline'}
                  size={20}
                  color={ch.enabled ? theme.primary : theme.textMuted}
                />
              </TouchableOpacity>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 12, fontWeight: '700', color: theme.text }}>
                  {ch.name} ({ch.calcMode === 'percent' ? '%' : ch.calcMode === 'per_maund' ? 'Rs/m' : 'Rs'})
                </Text>
              </View>
              <TextInput
                style={[styles.rateSmallInput, { color: theme.text, borderColor: theme.border, backgroundColor: theme.backgroundElement }]}
                value={ch.rateText}
                keyboardType="numeric"
                onChangeText={(txt) => {
                  const next = [...saleCharges];
                  next[idx].rateText = txt;
                  setSaleCharges(next);
                }}
              />
              <TouchableOpacity
                onPress={() => {
                  const order: ChargePayer[] = ['buyer', 'farmer', 'shop'];
                  const nextPayer = order[(order.indexOf(ch.payer) + 1) % order.length];
                  const next = [...saleCharges];
                  next[idx].payer = nextPayer;
                  setSaleCharges(next);
                }}
                style={[styles.payerBadge, { backgroundColor: theme.accent + '30' }]}
              >
                <Text style={{ fontSize: 10, fontWeight: '800', color: theme.text }}>
                  {ch.payer.toUpperCase()}
                </Text>
              </TouchableOpacity>
            </View>
          ))}

          {/* Payment */}
          <View style={[styles.twoCol, { marginTop: 10 }]}>
            <View style={{ flex: 1 }}>
              <Input label="Amount Paid Now (PKR)" value={paidInput} onChangeText={setPaidInput} keyboardType="numeric" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.label, { color: theme.textSecondary }]}>Payment Method</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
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
              </ScrollView>
            </View>
          </View>

          <Input label="Notes" value={notes} onChangeText={setNotes} placeholder="Optional sale notes" />
        </Card>

        {/* Right: Live Breakdown & Recent Sales */}
        <View style={[styles.rightCol, isDesktop && styles.rightColDesktop]}>
          <Card style={styles.formCard}>
            <Text style={[styles.title, { color: theme.text }]}>Live Calculation</Text>

            <View style={[styles.calcRow, { borderBottomColor: theme.border }]}>
              <Text style={{ color: theme.textSecondary, fontWeight: '600' }}>Gross Amount</Text>
              <Text style={{ color: theme.text, fontWeight: '800', fontSize: 16 }}>
                {formatPaisa(breakdown.grossAmountPaisa)}
              </Text>
            </View>

            {breakdown.charges
              .filter((c) => c.amountPaisa > 0)
              .map((c) => (
                <View key={c.id} style={[styles.calcRow, { borderBottomColor: theme.border }]}>
                  <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                    {c.name} ({c.payer})
                  </Text>
                  <Text style={{ color: theme.text, fontWeight: '700', fontSize: 13 }}>
                    {formatPaisa(c.amountPaisa)}
                  </Text>
                </View>
              ))}

            <View style={[styles.totalBox, { backgroundColor: theme.primary + '12', borderColor: theme.primary + '35' }]}>
              <View style={styles.calcRowNoBorder}>
                <Text style={{ color: theme.text, fontWeight: '800' }}>Buyer Total</Text>
                <Text style={{ color: theme.primary, fontWeight: '800', fontSize: 18 }}>
                  {formatPaisa(breakdown.buyerTotalPaisa)}
                </Text>
              </View>
              <View style={styles.calcRowNoBorder}>
                <Text style={{ color: theme.textSecondary, fontSize: 12 }}>Paid Now</Text>
                <Text style={{ color: theme.success, fontWeight: '700' }}>
                  {formatPaisa(paidAmountPaisa)}
                </Text>
              </View>
              <View style={styles.calcRowNoBorder}>
                <Text style={{ color: theme.textSecondary, fontSize: 12 }}>Buyer Balance (Lena)</Text>
                <Text style={{ color: theme.danger, fontWeight: '800' }}>
                  {formatPaisa(breakdown.buyerTotalPaisa - paidAmountPaisa)}
                </Text>
              </View>
            </View>

            {selectedLot?.ownership === 'commission' && (
              <View style={[styles.totalBox, { backgroundColor: theme.secondary + '12', borderColor: theme.secondary + '35', marginTop: 10 }]}>
                <View style={styles.calcRowNoBorder}>
                  <Text style={{ color: theme.text, fontWeight: '800' }}>Farmer Net ({selectedLot.supplierName})</Text>
                  <Text style={{ color: theme.secondary, fontWeight: '800', fontSize: 18 }}>
                    {formatPaisa(breakdown.farmerNetPaisa)}
                  </Text>
                </View>
                <Text style={{ fontSize: 11, color: theme.textSecondary, marginTop: 2 }}>
                  Farmer charges deducted: {formatPaisa(breakdown.farmerChargesPaisa)}
                </Text>
              </View>
            )}

            <Button
              title={saving ? 'Saving...' : 'Complete Sale & Post Khata'}
              onPress={handleSaveSale}
              disabled={saving || exceedsStock}
              style={{ marginTop: 14 }}
            />
          </Card>

          <Card style={styles.formCard}>
            <Text style={[styles.title, { color: theme.text }]}>Recent Sales</Text>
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
                    <Text style={{ fontWeight: '800', color: theme.text, fontSize: 13 }}>
                      {s.slipNumber} · {s.buyerName}
                    </Text>
                    <Text style={{ fontSize: 11, color: theme.textSecondary }}>
                      {s.saleDate} · {s.productName} ({s.gradeName}) · {formatWeight(s.weightGrams, s.maundKgSnapshot)}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={{ fontWeight: '800', color: theme.primary, fontSize: 13 }}>
                      {formatPaisa(s.buyerTotalPaisa)}
                    </Text>
                    <Text style={{ fontSize: 10, color: theme.textMuted }}>
                      Bal: {formatPaisa(s.balancePaisa)}
                    </Text>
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
  formCard: { padding: 16 },
  leftCol: { flex: 1.25 },
  rightCol: { gap: 16 },
  rightColDesktop: { flex: 1 },
  title: { fontSize: 16, fontWeight: '800', marginBottom: 12 },
  label: { fontSize: 12, fontWeight: '700', marginBottom: 6, marginTop: 4 },
  searchInput: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, fontSize: 13, marginBottom: 8 },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 6 },
  chip: { paddingHorizontal: 10, paddingVertical: 7, borderRadius: 8, borderWidth: 1 },
  twoCol: { flexDirection: 'row', gap: 10 },
  chargeRow: { flexDirection: 'row', alignItems: 'center', padding: 8, borderRadius: 8, borderWidth: 1, marginBottom: 6 },
  rateSmallInput: { width: 64, borderWidth: 1, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4, fontSize: 12, textAlign: 'right', marginRight: 6 },
  payerBadge: { paddingHorizontal: 8, paddingVertical: 5, borderRadius: 6 },
  calcRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8, borderBottomWidth: 1 },
  calcRowNoBorder: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 3 },
  totalBox: { padding: 12, borderRadius: 10, borderWidth: 1, marginTop: 12 },
  saleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1 },
});
