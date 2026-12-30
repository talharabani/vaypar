import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { useTheme } from '../../hooks/use-theme';
import * as commissionDb from '../../services/commissionDb';
import type { CommissionChargeType, CommissionGrade, CommissionSettings } from '../../services/commissionDb';
import type { ChargeCalcMode, ChargePayer } from '../../services/commissionMath';
import { ROUNDING_RULE_DOC, toPaisa } from '../../services/commissionMath';
import { Button } from '../Button';
import { Card } from '../Card';
import { Input } from '../Input';

export function CommissionSettingsPanel({ businessId }: { businessId: string }) {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const isDesktop = width >= 900;

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [settings, setSettings] = useState<CommissionSettings | null>(null);
  const [maundKgInput, setMaundKgInput] = useState('40');
  const [bardanaPerBagInput, setBardanaPerBagInput] = useState('2.25');
  const [plasticBardanaPerBagInput, setPlasticBardanaPerBagInput] = useState('1.25');
  const [mazdooriPerBagInput, setMazdooriPerBagInput] = useState('0.5');
  const [nextHawalaInput, setNextHawalaInput] = useState('1');
  const [language, setLanguage] = useState<'en' | 'ur' | 'bilingual'>('en');
  const [slipHeader, setSlipHeader] = useState('');
  const [slipFooter, setSlipFooter] = useState('');
  const [slipLogoUri, setSlipLogoUri] = useState('');
  const [stockInPrefix, setStockInPrefix] = useState('IN-');
  const [salePrefix, setSalePrefix] = useState('SL-');
  const [paymentPrefix, setPaymentPrefix] = useState('PM-');
  const [settlementPrefix, setSettlementPrefix] = useState('ST-');

  const [grades, setGrades] = useState<CommissionGrade[]>([]);
  const [newGradeName, setNewGradeName] = useState('');
  const [editingGrade, setEditingGrade] = useState<CommissionGrade | null>(null);
  const [editGradeName, setEditGradeName] = useState('');

  const [charges, setCharges] = useState<CommissionChargeType[]>([]);
  const [chargeModalOpen, setChargeModalOpen] = useState(false);
  const [editingCharge, setEditingCharge] = useState<CommissionChargeType | null>(null);
  const [chargeName, setChargeName] = useState('');
  const [chargeNameUr, setChargeNameUr] = useState('');
  const [chargeCalcMode, setChargeCalcMode] = useState<ChargeCalcMode>('fixed');
  const [chargeRateInput, setChargeRateInput] = useState('0');
  const [chargePayer, setChargePayer] = useState<ChargePayer>('farmer');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [s, g, c] = await Promise.all([
        commissionDb.getCommissionSettings(businessId),
        commissionDb.getGrades(businessId, false),
        commissionDb.getChargeTypes(businessId, false),
      ]);
      setSettings(s);
      setMaundKgInput(String(s.maundKg));
      setBardanaPerBagInput(((s.bardanaGramsPerBag ?? 2250) / 1000).toString());
      setPlasticBardanaPerBagInput(((s.plasticBardanaGramsPerBag ?? 1250) / 1000).toString());
      setMazdooriPerBagInput(((s.mazdooriGramsPerBag ?? 500) / 1000).toString());
      setNextHawalaInput(String(s.nextHawalaNumber ?? 1));
      setLanguage(s.language);
      setSlipHeader(s.slipHeader || '');
      setSlipFooter(s.slipFooter || '');
      setSlipLogoUri(s.slipLogoUri || '');
      setStockInPrefix(s.stockInPrefix);
      setSalePrefix(s.salePrefix);
      setPaymentPrefix(s.paymentPrefix);
      setSettlementPrefix(s.settlementPrefix);
      setGrades(g);
      setCharges(c);
    } finally {
      setLoading(false);
    }
  }, [businessId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSaveGeneralSettings = async () => {
    const parsedMaund = parseInt(maundKgInput, 10);
    if (isNaN(parsedMaund) || parsedMaund < 1 || parsedMaund > 200) {
      Alert.alert('Invalid Maund Size', 'Enter kg per maund (e.g. 40).');
      return;
    }
    const parsedBardanaKg = parseFloat(bardanaPerBagInput || '2.25');
    const parsedPlasticKg = parseFloat(plasticBardanaPerBagInput || '1.25');
    const parsedMazdooriKg = parseFloat(mazdooriPerBagInput || '0.5');
    const parsedHawala = parseInt(nextHawalaInput || '1', 10);
    setSaving(true);
    try {
      const updated = await commissionDb.saveCommissionSettings(businessId, {
        maundKg: parsedMaund,
        bardanaGramsPerBag: isNaN(parsedBardanaKg) ? 2250 : Math.max(0, Math.round(parsedBardanaKg * 1000)),
        plasticBardanaGramsPerBag: isNaN(parsedPlasticKg) ? 1250 : Math.max(0, Math.round(parsedPlasticKg * 1000)),
        mazdooriGramsPerBag: isNaN(parsedMazdooriKg) ? 500 : Math.max(0, Math.round(parsedMazdooriKg * 1000)),
        nextHawalaNumber: isNaN(parsedHawala) ? 1 : Math.max(1, parsedHawala),
        language,
        slipHeader: slipHeader.trim(),
        slipFooter: slipFooter.trim(),
        slipLogoUri: slipLogoUri.trim(),
        stockInPrefix: stockInPrefix.trim() || 'IN-',
        salePrefix: salePrefix.trim() || 'SL-',
        paymentPrefix: paymentPrefix.trim() || 'PM-',
        settlementPrefix: settlementPrefix.trim() || 'ST-',
      });
      setSettings(updated);
      Alert.alert('Saved', 'Commission Shop settings saved.');
    } catch {
      Alert.alert('Error', 'Could not save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddGrade = async () => {
    if (!newGradeName.trim()) return;
    await commissionDb.upsertGrade(businessId, { name: newGradeName.trim(), sortOrder: grades.length, active: 1 });
    setNewGradeName('');
    setGrades(await commissionDb.getGrades(businessId, false));
  };

  const handleSaveGradeRename = async () => {
    if (!editingGrade || !editGradeName.trim()) return;
    await commissionDb.upsertGrade(businessId, {
      id: editingGrade.id,
      name: editGradeName.trim(),
      sortOrder: editingGrade.sortOrder,
      active: editingGrade.active,
    });
    setEditingGrade(null);
    setEditGradeName('');
    setGrades(await commissionDb.getGrades(businessId, false));
  };

  const handleToggleGrade = async (g: CommissionGrade) => {
    await commissionDb.toggleGradeActive(businessId, g.id, g.active !== 1);
    setGrades(await commissionDb.getGrades(businessId, false));
  };

  const openChargeModal = (ch?: CommissionChargeType) => {
    if (ch) {
      setEditingCharge(ch);
      setChargeName(ch.name);
      setChargeNameUr(ch.nameUr || '');
      setChargeCalcMode(ch.calcMode);
      setChargeRateInput((ch.defaultRate / 100).toString());
      setChargePayer(ch.defaultPayer);
    } else {
      setEditingCharge(null);
      setChargeName('');
      setChargeNameUr('');
      setChargeCalcMode('fixed');
      setChargeRateInput('0');
      setChargePayer('farmer');
    }
    setChargeModalOpen(true);
  };

  const handleSaveCharge = async () => {
    if (!chargeName.trim()) return;
    const numericVal = parseFloat(chargeRateInput || '0');
    if (isNaN(numericVal) || numericVal < 0) return;
    await commissionDb.upsertChargeType(businessId, {
      id: editingCharge?.id,
      code: editingCharge?.code,
      name: chargeName.trim(),
      nameUr: chargeNameUr.trim(),
      calcMode: chargeCalcMode,
      defaultRate: toPaisa(numericVal),
      defaultPayer: chargePayer,
      active: editingCharge ? editingCharge.active : 1,
      sortOrder: editingCharge ? editingCharge.sortOrder : charges.length,
    });
    setChargeModalOpen(false);
    setCharges(await commissionDb.getChargeTypes(businessId, false));
  };

  const handleToggleCharge = async (ch: CommissionChargeType) => {
    await commissionDb.toggleChargeTypeActive(businessId, ch.id, ch.active !== 1);
    setCharges(await commissionDb.getChargeTypes(businessId, false));
  };

  const showUrduLabels = language === 'ur' || language === 'bilingual';
  const formatChargeRate = (ch: CommissionChargeType) => {
    if (ch.calcMode === 'percent') return `${(ch.defaultRate / 100).toFixed(2)}%`;
    if (ch.calcMode === 'per_maund') return `Rs ${(ch.defaultRate / 100).toFixed(0)} / maund`;
    return `Rs ${(ch.defaultRate / 100).toFixed(0)} fixed`;
  };

  if (loading || !settings) {
    return <ActivityIndicator size="small" color={theme.primary} style={{ marginVertical: 20 }} />;
  }

  return (
    <View style={{ gap: 16 }}>
      <View style={[styles.grid, isDesktop && styles.gridDesktop]}>
        <Card style={[styles.card, isDesktop && styles.cardHalf]}>
          <Text style={[styles.cardTitle, { color: theme.text }]}>
            {showUrduLabels ? 'Aarhat Units & Language · پیمائش اور زبان' : 'Aarhat Units & Language'}
          </Text>
          <Input
            label="Kilograms per Maund (Default 40)"
            value={maundKgInput}
            onChangeText={setMaundKgInput}
            keyboardType="numeric"
            placeholder="40"
          />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Input
                label="Jute Bardana / Bag (kg)"
                value={bardanaPerBagInput}
                onChangeText={setBardanaPerBagInput}
                keyboardType="numeric"
                placeholder="2.25"
              />
            </View>
            <View style={{ flex: 1 }}>
              <Input
                label="Plastic Bardana / Bag (kg)"
                value={plasticBardanaPerBagInput}
                onChangeText={setPlasticBardanaPerBagInput}
                keyboardType="numeric"
                placeholder="1.25"
              />
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Input
                label="Mazdoori / Chungi / Bag (kg)"
                value={mazdooriPerBagInput}
                onChangeText={setMazdooriPerBagInput}
                keyboardType="numeric"
                placeholder="0.5"
              />
            </View>
            <View style={{ flex: 1 }}>
              <Input
                label="Next Hawala #"
                value={nextHawalaInput}
                onChangeText={setNextHawalaInput}
                keyboardType="number-pad"
                placeholder="1"
              />
            </View>
          </View>
          <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>Display & Slip Language</Text>
          <View style={styles.segmentRow}>
            {(['en', 'ur', 'bilingual'] as const).map((lang) => {
              const sel = language === lang;
              return (
                <TouchableOpacity
                  key={lang}
                  onPress={() => setLanguage(lang)}
                  style={[
                    styles.segmentBtn,
                    {
                      backgroundColor: sel ? theme.primary : theme.background,
                      borderColor: sel ? theme.primary : theme.border,
                    },
                  ]}
                >
                  <Text style={{ color: sel ? '#FFF' : theme.text, fontWeight: '700', fontSize: 12 }}>
                    {lang === 'en' ? 'English' : lang === 'ur' ? 'اردو (RTL)' : 'Bilingual'}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <Text style={[styles.hintText, { color: theme.textMuted }]}>
            Rounding rule: {ROUNDING_RULE_DOC}
          </Text>
        </Card>

        <Card style={[styles.card, isDesktop && styles.cardHalf]}>
          <Text style={[styles.cardTitle, { color: theme.text }]}>
            {showUrduLabels ? 'Slip Header & Numbering · پرچی سیٹنگز' : 'Slip Header & Numbering'}
          </Text>
          <Input label="Slip Header (Mandi / Shop Tagline)" value={slipHeader} onChangeText={setSlipHeader} placeholder="e.g. Bismillah Grain Commission Agents" />
          <Input label="Slip Footer Note" value={slipFooter} onChangeText={setSlipFooter} placeholder="e.g. Errors & omissions excepted" />
          <Input label="Slip Logo URL (optional)" value={slipLogoUri} onChangeText={setSlipLogoUri} placeholder="https://..." />
          <View style={styles.prefixGrid}>
            <View style={styles.prefixCell}><Input label="Stock-In Prefix" value={stockInPrefix} onChangeText={setStockInPrefix} /></View>
            <View style={styles.prefixCell}><Input label="Sale Prefix" value={salePrefix} onChangeText={setSalePrefix} /></View>
            <View style={styles.prefixCell}><Input label="Payment Prefix" value={paymentPrefix} onChangeText={setPaymentPrefix} /></View>
            <View style={styles.prefixCell}><Input label="Settlement Prefix" value={settlementPrefix} onChangeText={setSettlementPrefix} /></View>
          </View>
          <Button title={saving ? 'Saving...' : 'Save Aarhat Settings'} onPress={handleSaveGeneralSettings} disabled={saving} />
        </Card>

        <Card style={[styles.card, isDesktop && styles.cardHalf]}>
          <Text style={[styles.cardTitle, { color: theme.text }]}>
            {showUrduLabels ? 'Quality Grades · کوالٹی گریڈ' : 'Quality Grades'}
          </Text>
          <View style={styles.addRow}>
            <TextInput
              style={[styles.inlineInput, { color: theme.text, borderColor: theme.border, backgroundColor: theme.background }]}
              placeholder="New grade name (e.g. Super A+)"
              placeholderTextColor={theme.textMuted}
              value={newGradeName}
              onChangeText={setNewGradeName}
            />
            <Button title="Add" size="small" onPress={handleAddGrade} />
          </View>
          {grades.map((g) => (
            <View key={g.id} style={[styles.listRow, { borderBottomColor: theme.border }]}>
              {editingGrade?.id === g.id ? (
                <View style={styles.addRow}>
                  <TextInput
                    style={[styles.inlineInput, { color: theme.text, borderColor: theme.primary, backgroundColor: theme.background }]}
                    value={editGradeName}
                    onChangeText={setEditGradeName}
                  />
                  <Button title="Save" size="small" onPress={handleSaveGradeRename} />
                  <Button title="Cancel" size="small" variant="outline" onPress={() => setEditingGrade(null)} />
                </View>
              ) : (
                <>
                  <Text style={[styles.rowTitle, { color: g.active ? theme.text : theme.textMuted }]}>Grade {g.name}</Text>
                  <View style={styles.rowActions}>
                    <TouchableOpacity onPress={() => { setEditingGrade(g); setEditGradeName(g.name); }} style={styles.iconBtn}>
                      <Ionicons name="pencil-outline" size={18} color={theme.primary} />
                    </TouchableOpacity>
                    <Switch value={g.active === 1} onValueChange={() => handleToggleGrade(g)} />
                  </View>
                </>
              )}
            </View>
          ))}
        </Card>

        <Card style={[styles.card, isDesktop && styles.cardHalf]}>
          <View style={styles.cardHeaderRow}>
            <Text style={[styles.cardTitle, { color: theme.text, marginBottom: 0 }]}>
              {showUrduLabels ? 'Charges & Payers · اخراجات' : 'Charges & Defaults'}
            </Text>
            <Button title="+ Custom Charge" size="small" onPress={() => openChargeModal()} />
          </View>
          {charges.map((ch) => (
            <View key={ch.id} style={[styles.listRow, { borderBottomColor: theme.border }]}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.rowTitle, { color: ch.active ? theme.text : theme.textMuted }]}>
                  {ch.name} {ch.nameUr ? `(${ch.nameUr})` : ''}
                </Text>
                <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                  {formatChargeRate(ch)} · Paid by: <Text style={{ fontWeight: '700' }}>{ch.defaultPayer.toUpperCase()}</Text>
                </Text>
              </View>
              <View style={styles.rowActions}>
                <TouchableOpacity onPress={() => openChargeModal(ch)} style={styles.iconBtn}>
                  <Ionicons name="pencil-outline" size={18} color={theme.primary} />
                </TouchableOpacity>
                <Switch value={ch.active === 1} onValueChange={() => handleToggleCharge(ch)} />
              </View>
            </View>
          ))}
        </Card>
      </View>

      {/* Full-screen Charge Modal */}
      <Modal visible={chargeModalOpen} transparent={false} animationType="slide" onRequestClose={() => setChargeModalOpen(false)}>
        <View style={[styles.fullModal, { backgroundColor: theme.background }]}>
          <View style={[styles.fullModalInner, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
            <View style={[styles.fullModalHeader, { borderBottomColor: theme.border }]}>
              <Text style={[styles.cardTitle, { color: theme.text, marginBottom: 0 }]}>
                {editingCharge ? 'Edit Charge Type' : 'Add Custom Charge'}
              </Text>
              <TouchableOpacity onPress={() => setChargeModalOpen(false)} style={{ padding: 6 }}>
                <Ionicons name="close" size={24} color={theme.text} />
              </TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={{ paddingVertical: 16 }}>
              <Input label="Charge Name (English)" value={chargeName} onChangeText={setChargeName} placeholder="e.g. Munshiana" />
              <Input label="Charge Name (Urdu, optional)" value={chargeNameUr} onChangeText={setChargeNameUr} placeholder="مثلاً منشیانہ" />
              <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>Calculation Mode</Text>
              <View style={styles.segmentRow}>
                {(['percent', 'per_maund', 'fixed'] as ChargeCalcMode[]).map((m) => (
                  <TouchableOpacity
                    key={m}
                    onPress={() => setChargeCalcMode(m)}
                    style={[
                      styles.segmentBtn,
                      {
                        backgroundColor: chargeCalcMode === m ? theme.primary : theme.background,
                        borderColor: chargeCalcMode === m ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <Text style={{ color: chargeCalcMode === m ? '#FFF' : theme.text, fontWeight: '700', fontSize: 12 }}>
                      {m === 'percent' ? '%' : m === 'per_maund' ? 'Per Maund' : 'Fixed Rs'}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Input
                label={chargeCalcMode === 'percent' ? 'Default Percentage (%)' : 'Default Amount (PKR)'}
                value={chargeRateInput}
                onChangeText={setChargeRateInput}
                keyboardType="numeric"
              />
              <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>Who Pays?</Text>
              <View style={styles.segmentRow}>
                {(['buyer', 'farmer', 'shop'] as ChargePayer[]).map((p) => (
                  <TouchableOpacity
                    key={p}
                    onPress={() => setChargePayer(p)}
                    style={[
                      styles.segmentBtn,
                      {
                        backgroundColor: chargePayer === p ? theme.primary : theme.background,
                        borderColor: chargePayer === p ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <Text style={{ color: chargePayer === p ? '#FFF' : theme.text, fontWeight: '700', fontSize: 12 }}>
                      {p.toUpperCase()}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </ScrollView>
            <View style={styles.modalFooter}>
              <Button title="Cancel" variant="outline" onPress={() => setChargeModalOpen(false)} style={{ flex: 1 }} />
              <Button title="Save Charge" onPress={handleSaveCharge} style={{ flex: 1 }} />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { gap: 16 },
  gridDesktop: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start' },
  card: { padding: 16, width: '100%' },
  cardHalf: { width: '48.8%' as any },
  cardTitle: { fontSize: 16, fontWeight: '800', marginBottom: 12 },
  cardHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  fieldLabel: { fontSize: 12, fontWeight: '700', marginBottom: 6, marginTop: 4 },
  segmentRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  segmentBtn: { flex: 1, paddingVertical: 9, borderRadius: 8, borderWidth: 1, alignItems: 'center' },
  hintText: { fontSize: 11, marginTop: 4 },
  prefixGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  prefixCell: { width: '48%' as any },
  addRow: { flexDirection: 'row', gap: 8, alignItems: 'center', marginBottom: 12, flex: 1 },
  inlineInput: { flex: 1, borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: Platform.OS === 'web' ? 8 : 6, fontSize: 13 },
  listRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10, borderBottomWidth: 1 },
  rowTitle: { fontSize: 14, fontWeight: '700' },
  rowActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconBtn: { padding: 4 },
  fullModal: { flex: 1, padding: Platform.OS === 'web' ? 24 : 0, alignItems: 'center', justifyContent: 'center' },
  fullModalInner: { flex: 1, width: '100%', maxWidth: 820, borderRadius: Platform.OS === 'web' ? 18 : 0, borderWidth: Platform.OS === 'web' ? 1 : 0, padding: 20, paddingTop: Platform.OS === 'ios' ? 48 : 20 },
  fullModalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 12, borderBottomWidth: 1 },
  modalFooter: { flexDirection: 'row', gap: 10, marginTop: 14 },
});
