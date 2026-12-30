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
import { useLanguage } from '../../context/LanguageContext';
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
  BagType,
  calculateDefaultBardanaGrams,
  calculateDefaultMazdooriGrams,
  calculateParchiBreakdown,
  calculateSaleBreakdown,
  ChargeInput,
  ChargePayer,
  formatPaisa,
  formatWeight,
  toPaisa,
} from '../../services/commissionMath';
import { sanitizeDecimal } from '../../utils/inputSanitizers';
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
  const { t } = useLanguage();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isDesktop = width >= 960;
  const maundKg = settings.maundKg || 40;
  const juteBardanaPerBagGrams = settings.bardanaGramsPerBag ?? 2250;
  const plasticBardanaPerBagGrams = settings.plasticBardanaGramsPerBag ?? 1250;
  const mazdooriPerBagGrams = settings.mazdooriGramsPerBag ?? 500;

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [buyers, setBuyers] = useState<CommissionParty[]>([]);
  const [lots, setLots] = useState<CommissionLot[]>([]);
  const [recentSales, setRecentSales] = useState<CommissionSale[]>([]);

  // Parchi / Register Entry fields (Section 1)
  const [hawalaInput, setHawalaInput] = useState(String(settings.nextHawalaNumber || 1));
  const [saleDate, setSaleDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [buyerSearch, setBuyerSearch] = useState('');
  const [selectedBuyerId, setSelectedBuyerId] = useState('');
  const [selectedLotId, setSelectedLotId] = useState('');

  const [bagsInput, setBagsInput] = useState('');
  const [bagType, setBagType] = useState<BagType>('jute');
  const [kaantaKgInput, setKaantaKgInput] = useState('');
  const [bardanaKgInput, setBardanaKgInput] = useState('0');
  const [bardanaEditedManually, setBardanaEditedManually] = useState(false);
  const [mazdooriKgInput, setMazdooriKgInput] = useState('0');
  const [mazdooriEditedManually, setMazdooriEditedManually] = useState(false);
  const [kaatKgInput, setKaatKgInput] = useState('0');
  const [rateInput, setRateInput] = useState('');
  const [extraLabelInput, setExtraLabelInput] = useState('');
  const [extraAmountInput, setExtraAmountInput] = useState('0');
  const [extraSign, setExtraSign] = useState<'+' | '-'>('+');

  const [paidInput, setPaidInput] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState<CommissionPaymentMethod>('cash');
  const [notes, setNotes] = useState('');
  const [showCharges, setShowCharges] = useState(false);

  // Quick inline New Customer
  const [quickCustOpen, setQuickCustOpen] = useState(false);
  const [quickCustName, setQuickCustName] = useState('');
  const [quickCustPhone, setQuickCustPhone] = useState('');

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
      const [b, l, s, latestSettings] = await Promise.all([
        commissionDb.getParties(businessId, 'buyer'),
        commissionDb.getLots(businessId, { inStockOnly: true }),
        commissionDb.getSales(businessId, 20),
        commissionDb.getCommissionSettings(businessId),
      ]);
      setBuyers(b);
      setLots(l);
      setRecentSales(s);
      setHawalaInput(String(latestSettings.nextHawalaNumber || 1));
      if (b.length > 0 && !selectedBuyerId) setSelectedBuyerId(b[0].id);
      if (l.length > 0 && !selectedLotId) setSelectedLotId(l[0].id);
    } catch (err) {
      console.error('[SalesPOS] Load error:', err);
    } finally {
      setLoading(false);
    }
  }, [businessId, selectedBuyerId, selectedLotId]);

  useEffect(() => { initChargeRows(); }, [initChargeRows]);
  useEffect(() => { loadData(); }, [loadData]);

  const selectedLot = useMemo(() => lots.find((l) => l.id === selectedLotId) || null, [lots, selectedLotId]);
  const selectedBuyer = useMemo(() => buyers.find((b) => b.id === selectedBuyerId) || null, [buyers, selectedBuyerId]);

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

  // Auto-calculate Bardana Kaat & Mazdoori when Tadaad Bori or Bag Type changes (unless manually edited)
  const applyBagAutoFills = (bagsVal: string, nextBagType: BagType, forceBardana = false) => {
    const bags = parseFloat(bagsVal || '0') || 0;
    const perBagGrams = nextBagType === 'jute' ? juteBardanaPerBagGrams : plasticBardanaPerBagGrams;
    if (!bardanaEditedManually || forceBardana) {
      setBardanaKgInput((calculateDefaultBardanaGrams(bags, perBagGrams) / 1000).toString());
    }
    if (!mazdooriEditedManually) {
      setMazdooriKgInput((calculateDefaultMazdooriGrams(bags, mazdooriPerBagGrams) / 1000).toString());
    }
  };

  const handleBagsChange = (txt: string) => {
    setBagsInput(txt);
    applyBagAutoFills(txt, bagType);
  };

  const handleBagTypeChange = (nextType: BagType) => {
    setBagType(nextType);
    setBardanaEditedManually(false);
    applyBagAutoFills(bagsInput, nextType, true);
  };

  const kaantaGrams = Math.max(0, Math.round((parseFloat(kaantaKgInput || '0') || 0) * 1000));
  const bardanaGrams = Math.max(0, Math.round((parseFloat(bardanaKgInput || '0') || 0) * 1000));
  const mazdooriGrams = Math.max(0, Math.round((parseFloat(mazdooriKgInput || '0') || 0) * 1000));
  const kaatGrams = Math.max(0, Math.round((parseFloat(kaatKgInput || '0') || 0) * 1000));
  const ratePerManPaisa = toPaisa(parseFloat(rateInput || '0'));
  const rawExtraPaisa = toPaisa(parseFloat(extraAmountInput || '0'));
  const extraChargesPaisa = extraSign === '-' ? -rawExtraPaisa : rawExtraPaisa;
  const paidAmountPaisa = toPaisa(parseFloat(paidInput || '0'));

  const parchi = useMemo(
    () =>
      calculateParchiBreakdown({
        kaantaGrams,
        bardanaGrams,
        mazdooriGrams,
        kaatGrams,
        ratePerManPaisa,
        extraChargesPaisa,
        maundKg,
      }),
    [kaantaGrams, bardanaGrams, mazdooriGrams, kaatGrams, ratePerManPaisa, extraChargesPaisa, maundKg]
  );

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
        weightGrams: parchi.baqayaGrams,
        ratePaisa: ratePerManPaisa,
        rateUnit: 'maund',
        maundKg,
        charges: activeChargeInputs,
      }),
    [parchi.baqayaGrams, ratePerManPaisa, maundKg, activeChargeInputs]
  );

  const buyerTotalWithExtra = breakdown.buyerTotalPaisa + extraChargesPaisa;
  const exceedsStock = selectedLot ? parchi.baqayaGrams > selectedLot.remainingGrams : false;

  const handleQuickAddCustomer = async () => {
    if (!quickCustName.trim()) {
      Alert.alert('Required', 'Customer name is required.');
      return;
    }
    try {
      const created = await commissionDb.upsertParty(businessId, {
        name: quickCustName.trim(),
        phone: quickCustPhone.trim(),
        role: 'buyer',
        openingBalancePaisa: 0,
      });
      setBuyers((prev) => [...prev, created]);
      setSelectedBuyerId(created.id);
      setQuickCustName('');
      setQuickCustPhone('');
      setQuickCustOpen(false);
    } catch {
      Alert.alert('Error', 'Could not add customer.');
    }
  };

  const handleSaveSale = async () => {
    if (!selectedBuyerId) {
      Alert.alert('Select Customer', 'Please select a customer first.');
      return;
    }
    if (!selectedLot) {
      Alert.alert('Select Jins Maal / Lot', 'Please select an active stock lot.');
      return;
    }
    if (parchi.baqayaGrams <= 0) {
      Alert.alert('Invalid Weight', 'Baqaya Wazan must be greater than 0 kg.');
      return;
    }
    if (exceedsStock) {
      Alert.alert(
        'Insufficient Stock Warning',
        `Sale (${(parchi.baqayaGrams / 1000).toLocaleString()} kg) exceeds available stock (${(selectedLot.remainingGrams / 1000).toLocaleString()} kg) in ${selectedLot.productName}!`
      );
      return;
    }
    if (ratePerManPaisa <= 0) {
      Alert.alert('Invalid Rate', 'Enter a valid Rate per Man.');
      return;
    }

    setSaving(true);
    try {
      const { sale } = await commissionDb.createSale(businessId, {
        saleDate,
        hawalaNumber: hawalaInput.trim(),
        lotId: selectedLot.id,
        buyerId: selectedBuyerId,
        weightGrams: parchi.baqayaGrams,
        bagCount: parseInt(bagsInput || '0', 10) || 0,
        bagType,
        kaantaGrams,
        bardanaGrams,
        mazdooriGrams,
        kaatGrams,
        extraChargeLabel: extraLabelInput.trim(),
        extraChargePaisa: extraChargesPaisa,
        ratePaisa: ratePerManPaisa,
        rateUnit: 'maund',
        charges: activeChargeInputs,
        paidAmountPaisa,
        paymentMethod,
        notes,
        createdBy,
      });

      setBagsInput('');
      setBagType('jute');
      setKaantaKgInput('');
      setBardanaKgInput('0');
      setBardanaEditedManually(false);
      setMazdooriKgInput('0');
      setMazdooriEditedManually(false);
      setKaatKgInput('0');
      setExtraLabelInput('');
      setExtraAmountInput('0');
      setPaidInput('0');
      setNotes('');
      await loadData();
      Alert.alert('Parchi Saved', `Hawala #${sale.hawalaNumber || sale.slipNumber} saved and posted to Khata.`);
      if (onOpenSlip) onOpenSlip(sale.id);
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Could not save entry.');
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
        {/* Left Panel: Exact Parchi / Register Entry */}
        <View style={isDesktop ? styles.leftCol : { gap: 14 }}>
          <Card style={styles.card}>
            <View style={styles.stepHeader}>
              <Text style={[styles.stepTitle, { color: theme.text }]}>{t('Parchi / Register Entry')}</Text>
              <Button title={t('Inventory')} size="small" variant="outline" onPress={() => router.push('/commission/lots' as any)} />
            </View>

            <View style={styles.twoCol}>
              <View style={{ flex: 1 }}>
                <Input label={t('Hawala Number')} value={hawalaInput} onChangeText={setHawalaInput} placeholder="362" />
              </View>
              <View style={{ flex: 1 }}>
                <Input label={t('Date (Tareekh)')} value={saleDate} onChangeText={setSaleDate} placeholder="YYYY-MM-DD" />
              </View>
            </View>

            {/* Customer Name & Phone */}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
              <Text style={[styles.label, { color: theme.textSecondary, marginBottom: 0 }]}>{t('Customer Name & Phone')}</Text>
              <TouchableOpacity onPress={() => setQuickCustOpen(!quickCustOpen)}>
                <Text style={{ fontSize: 12, fontWeight: '800', color: theme.primary }}>
                  {quickCustOpen ? 'Close' : '+ New Customer'}
                </Text>
              </TouchableOpacity>
            </View>
            {quickCustOpen && (
              <View style={[styles.calcHighlight, { backgroundColor: theme.background, borderColor: theme.primary, marginBottom: 10 }]}>
                <View style={styles.twoCol}>
                  <View style={{ flex: 1 }}>
                    <Input label="Customer Name" value={quickCustName} onChangeText={setQuickCustName} placeholder="e.g. Zia ur Rehman" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Input label="Phone Number" value={quickCustPhone} onChangeText={setQuickCustPhone} keyboardType="phone-pad" placeholder="0300-1234567" />
                  </View>
                </View>
                <Button title="Save & Select Customer" size="small" onPress={handleQuickAddCustomer} />
              </View>
            )}
            <TextInput
              style={[styles.searchInput, { color: theme.text, borderColor: theme.border, backgroundColor: theme.background }]}
              placeholder="Search customer by name or phone..."
              placeholderTextColor={theme.textMuted}
              value={buyerSearch}
              onChangeText={setBuyerSearch}
            />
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
                      {b.phone || b.village || b.accountNumber}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            {selectedBuyer && (
              <Text style={{ fontSize: 12, color: theme.textSecondary, marginTop: 6 }}>
                Selected: <Text style={{ fontWeight: '700', color: theme.text }}>{selectedBuyer.name}</Text> {selectedBuyer.phone ? `(${selectedBuyer.phone})` : ''}
              </Text>
            )}

            {/* Jins Maal (Lot / Commodity) */}
            <Text style={[styles.label, { color: theme.textSecondary, marginTop: 12 }]}>Jins Maal (Commodity & Lot)</Text>
            {lots.length === 0 ? (
              <Text style={{ color: theme.danger, fontSize: 12, marginBottom: 8 }}>
                No stock lots available. Add Stock-In in Inventory first.
              </Text>
            ) : (
              <View style={styles.gridCards}>
                {lots.map((l) => {
                  const sel = selectedLotId === l.id;
                  return (
                    <TouchableOpacity
                      key={l.id}
                      onPress={() => setSelectedLotId(l.id)}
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
                        {l.slipNumber} · {formatWeight(l.remainingGrams, maundKg)} · {l.bagCount} bags
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}

            {/* Weight & Deduction Fields in exact order */}
            <Text style={[styles.label, { color: theme.textSecondary, marginTop: 10 }]}>Bag Type (باردانہ قسم)</Text>
            <View style={styles.pillRow}>
              {([
                ['jute', `Jute Bori (${(juteBardanaPerBagGrams / 1000).toFixed(2)} kg)`],
                ['plastic', `Plastic Bag / Tora (${(plasticBardanaPerBagGrams / 1000).toFixed(2)} kg)`],
              ] as const).map(([bt, label]) => (
                <TouchableOpacity
                  key={bt}
                  onPress={() => handleBagTypeChange(bt)}
                  style={[
                    styles.chip,
                    {
                      flex: 1,
                      alignItems: 'center',
                      backgroundColor: bagType === bt ? theme.primary : theme.background,
                      borderColor: bagType === bt ? theme.primary : theme.border,
                    },
                  ]}
                >
                  <Text style={{ color: bagType === bt ? '#FFF' : theme.text, fontWeight: '700', fontSize: 12 }}>{label}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <View style={[styles.twoCol, { marginTop: 4 }]}>
              <View style={{ flex: 1 }}>
                <Input label="Tadaad Bori (Bags)" value={bagsInput} onChangeText={handleBagsChange} keyboardType="number-pad" placeholder="387" />
              </View>
              <View style={{ flex: 1 }}>
                <Input label="Kaanta Wazan (kg)" value={kaantaKgInput} onChangeText={setKaantaKgInput} keyboardType="numeric" placeholder="24200" />
              </View>
            </View>

            <View style={styles.twoCol}>
              <View style={{ flex: 1 }}>
                <Input
                  label={`Bardana Kaat (kg)`}
                  value={bardanaKgInput}
                  onChangeText={(txt) => {
                    setBardanaEditedManually(true);
                    setBardanaKgInput(txt);
                  }}
                  keyboardType="numeric"
                  placeholder="736"
                />
              </View>
              <View style={{ flex: 1 }}>
                <Input
                  label={`Mazdoori / Chungi (kg) [${(mazdooriPerBagGrams / 1000).toFixed(1)}/bag]`}
                  value={mazdooriKgInput}
                  onChangeText={(txt) => {
                    setMazdooriEditedManually(true);
                    setMazdooriKgInput(txt);
                  }}
                  keyboardType="numeric"
                  placeholder="293"
                />
              </View>
              <View style={{ flex: 1 }}>
                <Input label="Kaat (kg, optional)" value={kaatKgInput} onChangeText={setKaatKgInput} keyboardType="numeric" placeholder="0" />
              </View>
            </View>

            {/* Auto-calculated Baqaya & Saafi */}
            <View style={[styles.calcHighlight, { backgroundColor: theme.background, borderColor: exceedsStock ? theme.danger : theme.border }]}>
              <View style={styles.calcRowNoBorder}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: theme.textSecondary }}>Baqaya Wazan (kg)</Text>
                <Text style={{ fontSize: 16, fontWeight: '800', color: exceedsStock ? theme.danger : theme.text }}>
                  {(parchi.baqayaGrams / 1000).toLocaleString('en-PK')} kg
                </Text>
              </View>
              <View style={styles.calcRowNoBorder}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: theme.textSecondary }}>Saafi Wazan (Man + Kg)</Text>
                <Text style={{ fontSize: 16, fontWeight: '800', color: theme.primary }}>
                  {parchi.saafiMaunds} Man {parchi.saafiKg} Kg
                </Text>
              </View>
              {exceedsStock && (
                <Text style={{ fontSize: 12, fontWeight: '800', color: theme.danger, marginTop: 4 }}>
                  Warning: Exceeds available stock ({((selectedLot?.remainingGrams || 0) / 1000).toLocaleString()} kg)!
                </Text>
              )}
            </View>

            <View style={styles.twoCol}>
              <View style={{ flex: 1 }}>
                <Input label={`Rate (PKR per ${maundKg} kg Man)`} value={rateInput} onChangeText={setRateInput} keyboardType="numeric" placeholder="2400" />
              </View>
              <View style={{ flex: 1 }}>
                <Input label="Optional Extra Charge Label" value={extraLabelInput} onChangeText={setExtraLabelInput} placeholder="e.g. Commission / Expense" />
              </View>
              <View style={{ flex: 1 }}>
                <Input label="Extra Charge (Rs, optional)" value={extraAmountInput} onChangeText={setExtraAmountInput} keyboardType="numeric" placeholder="0" />
              </View>
              <View style={{ justifyContent: 'flex-end', paddingBottom: 8 }}>
                <View style={styles.pillRow}>
                  {(['+', '-'] as const).map((sgn) => (
                    <TouchableOpacity
                      key={sgn}
                      onPress={() => setExtraSign(sgn)}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: extraSign === sgn ? theme.primary : theme.background,
                          borderColor: extraSign === sgn ? theme.primary : theme.border,
                        },
                      ]}
                    >
                      <Text style={{ color: extraSign === sgn ? '#FFF' : theme.text, fontWeight: '800', fontSize: 13 }}>{sgn}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            </View>

            {/* Optional Commission/Charge Rules */}
            <TouchableOpacity onPress={() => setShowCharges(!showCharges)} style={styles.chargesToggle}>
              <Text style={{ fontSize: 13, fontWeight: '800', color: theme.primary }}>
                {showCharges ? 'Hide Charge Rules' : 'Show Configurable Charge Rules'}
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

        {/* Right Panel: Raqam & Payment Summary */}
        <View style={[styles.rightCol, isDesktop && styles.rightColDesktop]}>
          <Card style={styles.card}>
            <Text style={[styles.stepTitle, { color: theme.text, marginBottom: 12 }]}>{t('Parchi Calculation')}</Text>

            <View style={[styles.calcRow, { borderBottomColor: theme.border }]}>
              <Text style={{ color: theme.textSecondary, fontWeight: '600' }}>{t('Raqam (Rs)')}</Text>
              <Text style={{ color: theme.text, fontWeight: '800', fontSize: 17 }}>{formatPaisa(parchi.raqamPaisa)}</Text>
            </View>
            {breakdown.charges.filter((c) => c.amountPaisa > 0).map((c) => (
              <View key={c.id} style={[styles.calcRow, { borderBottomColor: theme.border }]}>
                <Text style={{ color: theme.textSecondary, fontSize: 12 }}>{c.name} ({c.payer})</Text>
                <Text style={{ color: theme.text, fontWeight: '700', fontSize: 13 }}>{formatPaisa(c.amountPaisa)}</Text>
              </View>
            ))}
            {extraChargesPaisa !== 0 && (
              <View style={[styles.calcRow, { borderBottomColor: theme.border }]}>
                <Text style={{ color: theme.textSecondary, fontSize: 12 }}>{extraLabelInput.trim() || 'Extra Adjustment'}</Text>
                <Text style={{ color: theme.text, fontWeight: '700', fontSize: 13 }}>
                  {extraChargesPaisa < 0 ? `- ${formatPaisa(Math.abs(extraChargesPaisa))}` : formatPaisa(extraChargesPaisa)}
                </Text>
              </View>
            )}

            <View style={[styles.totalBox, { backgroundColor: theme.primary + '12', borderColor: theme.primary + '35' }]}>
              <View style={styles.calcRowNoBorder}>
                <Text style={{ color: theme.text, fontWeight: '800', fontSize: 15 }}>Total (Customer)</Text>
                <Text style={{ color: theme.primary, fontWeight: '800', fontSize: 22 }}>{formatPaisa(buyerTotalWithExtra)}</Text>
              </View>
              <View style={styles.calcRowNoBorder}>
                <Text style={{ color: theme.textSecondary, fontSize: 12 }}>Paid Now</Text>
                <Text style={{ color: theme.success, fontWeight: '700' }}>{formatPaisa(paidAmountPaisa)}</Text>
              </View>
              <View style={styles.calcRowNoBorder}>
                <Text style={{ color: theme.textSecondary, fontSize: 12 }}>Balance (Khata Lena)</Text>
                <Text style={{ color: theme.danger, fontWeight: '800' }}>{formatPaisa(buyerTotalWithExtra - paidAmountPaisa)}</Text>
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
              <Input label="Amount Paid Now (PKR)" value={paidInput} onChangeText={setPaidInput} keyboardType="numeric" />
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
                      {pm === 'mobile_wallet' ? 'JAZZCASH / EASYPAISA' : pm.toUpperCase()}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            <Button
              title={saving ? 'Saving...' : t('Save Parchi & Print Slip')}
              onPress={handleSaveSale}
              disabled={saving || exceedsStock}
              size="large"
              style={{ marginTop: 8 }}
            />
          </Card>

          <Card style={styles.card}>
            <Text style={[styles.stepTitle, { color: theme.text, marginBottom: 8 }]}>{t('Recent Parchis')}</Text>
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
                      Hawala #{s.hawalaNumber || s.slipNumber} · {s.buyerName}
                    </Text>
                    <Text style={{ fontSize: 11, color: theme.textSecondary }}>
                      {s.saleDate} · {s.productName} · {(s.weightGrams / 1000).toLocaleString()} kg
                    </Text>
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
  leftCol: { flex: 1.4, gap: 14 },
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
  twoCol: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
  calcHighlight: { padding: 12, borderRadius: 10, borderWidth: 1, marginVertical: 10, gap: 4 },
  chargesToggle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10, marginTop: 6 },
  chargeRow: { flexDirection: 'row', alignItems: 'center', padding: 8, borderRadius: 8, borderWidth: 1, marginBottom: 6 },
  rateSmallInput: { width: 64, borderWidth: 1, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4, fontSize: 12, textAlign: 'right', marginRight: 6 },
  payerBadge: { paddingHorizontal: 8, paddingVertical: 5, borderRadius: 6 },
  calcRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8, borderBottomWidth: 1 },
  calcRowNoBorder: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 3 },
  totalBox: { padding: 12, borderRadius: 10, borderWidth: 1, marginTop: 10 },
  saleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1 },
});
