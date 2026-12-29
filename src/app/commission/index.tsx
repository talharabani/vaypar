import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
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
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { KhataTab } from '../../components/commission/KhataTab';
import { LotsAndProductsTab } from '../../components/commission/LotsAndProductsTab';
import { ReportsTab } from '../../components/commission/ReportsTab';
import { SalesPosTab } from '../../components/commission/SalesPosTab';
import { SlipPreviewModal } from '../../components/commission/SlipPreviewModal';
import { Input } from '../../components/Input';
import ScreenWrapper from '../../components/ScreenWrapper';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../hooks/use-theme';
import * as commissionDb from '../../services/commissionDb';
import type { CommissionChargeType, CommissionGrade, CommissionSettings } from '../../services/commissionDb';
import type { ChargeCalcMode, ChargePayer } from '../../services/commissionMath';
import { formatPaisa, ROUNDING_RULE_DOC, toPaisa } from '../../services/commissionMath';
import {
  exportKhataToExcel,
  generateKhataStatementHTML,
  printA4Html,
  shareOrDownloadPdf,
} from '../../services/commissionPrinting';

type CommissionTab = 'pos' | 'lots' | 'khata' | 'reports' | 'settings';

const TAB_ITEMS: Array<{ id: CommissionTab; label: string; labelUr: string; icon: string }> = [
  { id: 'pos', label: 'POS / Sale', labelUr: 'فروخت', icon: 'receipt-outline' },
  { id: 'lots', label: 'Stock & Lots', labelUr: 'اسٹاک / لاٹ', icon: 'cube-outline' },
  { id: 'khata', label: 'Khata', labelUr: 'کھاتہ', icon: 'book-outline' },
  { id: 'reports', label: 'Reports', labelUr: 'رپورٹس', icon: 'bar-chart-outline' },
  { id: 'settings', label: 'Settings', labelUr: 'سیٹنگز', icon: 'settings-outline' },
];

export default function CommissionWorkspaceScreen() {
  const { user } = useAuth();
  const theme = useTheme();
  const params = useLocalSearchParams<{ tab?: string }>();
  const { width } = useWindowDimensions();
  const isDesktop = width >= 900;

  const [activeTab, setActiveTab] = useState<CommissionTab>(
    (params.tab as CommissionTab) || 'pos'
  );
  const [slipModalVisible, setSlipModalVisible] = useState(false);
  const [slipSaleId, setSlipSaleId] = useState<string | null>(null);
  const [slipPaymentId, setSlipPaymentId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Settings state
  const [settings, setSettings] = useState<CommissionSettings | null>(null);
  const [maundKgInput, setMaundKgInput] = useState('40');
  const [language, setLanguage] = useState<'en' | 'ur' | 'bilingual'>('en');
  const [slipHeader, setSlipHeader] = useState('');
  const [slipFooter, setSlipFooter] = useState('');
  const [slipLogoUri, setSlipLogoUri] = useState('');
  const [stockInPrefix, setStockInPrefix] = useState('IN-');
  const [salePrefix, setSalePrefix] = useState('SL-');
  const [paymentPrefix, setPaymentPrefix] = useState('PM-');
  const [settlementPrefix, setSettlementPrefix] = useState('ST-');

  // Grades state
  const [grades, setGrades] = useState<CommissionGrade[]>([]);
  const [newGradeName, setNewGradeName] = useState('');
  const [editingGrade, setEditingGrade] = useState<CommissionGrade | null>(null);
  const [editGradeName, setEditGradeName] = useState('');

  // Charges state
  const [charges, setCharges] = useState<CommissionChargeType[]>([]);
  const [chargeModalOpen, setChargeModalOpen] = useState(false);
  const [editingCharge, setEditingCharge] = useState<CommissionChargeType | null>(null);
  const [chargeName, setChargeName] = useState('');
  const [chargeNameUr, setChargeNameUr] = useState('');
  const [chargeCalcMode, setChargeCalcMode] = useState<ChargeCalcMode>('fixed');
  const [chargeRateInput, setChargeRateInput] = useState('0');
  const [chargePayer, setChargePayer] = useState<ChargePayer>('farmer');

  const businessId = user?.businessId || 'local_business';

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
    } catch (err) {
      console.error('[Commission] Failed to load settings:', err);
      Alert.alert('Error', 'Failed to load Commission Shop settings.');
    } finally {
      setLoading(false);
    }
  }, [businessId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (params.tab && TAB_ITEMS.some((t) => t.id === params.tab)) {
      setActiveTab(params.tab as CommissionTab);
    }
  }, [params.tab]);

  const handleSaveGeneralSettings = async () => {
    const parsedMaund = parseInt(maundKgInput, 10);
    if (isNaN(parsedMaund) || parsedMaund < 1 || parsedMaund > 200) {
      Alert.alert('Invalid Maund Size', 'Please enter a valid number of kg per maund (e.g. 40).');
      return;
    }
    setSaving(true);
    try {
      const updated = await commissionDb.saveCommissionSettings(businessId, {
        maundKg: parsedMaund,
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
      Alert.alert('Saved', 'Commission Shop settings updated successfully.');
    } catch (err) {
      Alert.alert('Error', 'Could not save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddGrade = async () => {
    const trimmed = newGradeName.trim();
    if (!trimmed) return;
    try {
      await commissionDb.upsertGrade(businessId, {
        name: trimmed,
        sortOrder: grades.length,
        active: 1,
      });
      setNewGradeName('');
      setGrades(await commissionDb.getGrades(businessId, false));
    } catch {
      Alert.alert('Error', 'Failed to add grade.');
    }
  };

  const handleSaveGradeRename = async () => {
    if (!editingGrade || !editGradeName.trim()) return;
    try {
      await commissionDb.upsertGrade(businessId, {
        id: editingGrade.id,
        name: editGradeName.trim(),
        sortOrder: editingGrade.sortOrder,
        active: editingGrade.active,
      });
      setEditingGrade(null);
      setEditGradeName('');
      setGrades(await commissionDb.getGrades(businessId, false));
    } catch {
      Alert.alert('Error', 'Failed to rename grade.');
    }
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
      setChargeRateInput(
        ch.calcMode === 'percent'
          ? (ch.defaultRate / 100).toString()
          : (ch.defaultRate / 100).toString()
      );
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
    if (!chargeName.trim()) {
      Alert.alert('Required', 'Charge name is required.');
      return;
    }
    const numericVal = parseFloat(chargeRateInput || '0');
    if (isNaN(numericVal) || numericVal < 0) {
      Alert.alert('Invalid Rate', 'Please enter a valid non-negative rate.');
      return;
    }
    // Basis points for percent (2.5% -> 250), paisa for per_maund / fixed (Rs 50 -> 5000)
    const storedRate = toPaisa(numericVal);
    try {
      await commissionDb.upsertChargeType(businessId, {
        id: editingCharge?.id,
        code: editingCharge?.code,
        name: chargeName.trim(),
        nameUr: chargeNameUr.trim(),
        calcMode: chargeCalcMode,
        defaultRate: storedRate,
        defaultPayer: chargePayer,
        active: editingCharge ? editingCharge.active : 1,
        sortOrder: editingCharge ? editingCharge.sortOrder : charges.length,
      });
      setChargeModalOpen(false);
      setCharges(await commissionDb.getChargeTypes(businessId, false));
    } catch {
      Alert.alert('Error', 'Failed to save charge type.');
    }
  };

  const handleToggleCharge = async (ch: CommissionChargeType) => {
    await commissionDb.toggleChargeTypeActive(businessId, ch.id, ch.active !== 1);
    setCharges(await commissionDb.getChargeTypes(businessId, false));
  };

  const isUrdu = language === 'ur';
  const showUrduLabels = language === 'ur' || language === 'bilingual';

  const formatChargeRate = (ch: CommissionChargeType) => {
    if (ch.calcMode === 'percent') return `${(ch.defaultRate / 100).toFixed(2)}%`;
    if (ch.calcMode === 'per_maund') return `Rs ${(ch.defaultRate / 100).toFixed(0)} / maund`;
    return `Rs ${(ch.defaultRate / 100).toFixed(0)} fixed`;
  };

  return (
    <ScreenWrapper>
      {/* Header */}
      <View style={[styles.header, { borderBottomColor: theme.border, backgroundColor: theme.backgroundElement }]}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: theme.text }]}>
            {isUrdu ? 'کمیشن شاپ (آڑھت)' : 'Commission Shop (Aarhat)'}
            {language === 'bilingual' ? ' · آڑھت' : ''}
          </Text>
          <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
            {user?.businessName || 'Mandi Workspace'} · 1 Maund = {settings?.maundKg ?? 40} kg
          </Text>
        </View>
      </View>

      {/* Sub-navigation bar (responsive horizontal scroll on mobile, clean bar on laptop) */}
      <View style={[styles.tabBarWrap, { borderBottomColor: theme.border, backgroundColor: theme.backgroundElement }]}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabBarContent}>
          {TAB_ITEMS.map((t) => {
            const active = activeTab === t.id;
            return (
              <TouchableOpacity
                key={t.id}
                onPress={() => setActiveTab(t.id)}
                style={[
                  styles.tabPill,
                  {
                    backgroundColor: active ? theme.primary : 'transparent',
                    borderColor: active ? theme.primary : theme.border,
                  },
                ]}
              >
                <Ionicons
                  name={t.icon as any}
                  size={16}
                  color={active ? '#FFFFFF' : theme.textSecondary}
                />
                <Text style={[styles.tabText, { color: active ? '#FFFFFF' : theme.text }]}>
                  {isUrdu ? t.labelUr : t.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={theme.primary} />
        </View>
      ) : activeTab === 'pos' && settings ? (
        <SalesPosTab
          businessId={businessId}
          settings={settings}
          chargeTypes={charges}
          createdBy={user?.name || user?.id || 'owner'}
          onOpenSlip={(saleId) => {
            setSlipSaleId(saleId);
            setSlipPaymentId(null);
            setSlipModalVisible(true);
          }}
        />
      ) : activeTab === 'lots' && settings ? (
        <LotsAndProductsTab
          businessId={businessId}
          settings={settings}
          grades={grades}
          createdBy={user?.name || user?.id || 'owner'}
        />
      ) : activeTab === 'khata' && settings ? (
        <KhataTab
          businessId={businessId}
          settings={settings}
          createdBy={user?.name || user?.id || 'owner'}
          onOpenPaymentSlip={(paymentId) => {
            setSlipSaleId(null);
            setSlipPaymentId(paymentId);
            setSlipModalVisible(true);
          }}
          onExportPartyExcel={(party, entries) => exportKhataToExcel(party, entries, settings.maundKg)}
          onPrintPartyStatement={(party, entries) => {
            const html = generateKhataStatementHTML(
              { businessName: user?.businessName || 'Commission Shop', phone: user?.phone, address: user?.address },
              settings,
              party,
              entries
            );
            return printA4Html(html);
          }}
          onExportPartyPdf={(party, entries) => {
            const html = generateKhataStatementHTML(
              { businessName: user?.businessName || 'Commission Shop', phone: user?.phone, address: user?.address },
              settings,
              party,
              entries
            );
            return shareOrDownloadPdf(html, `Khata_${party.name.replace(/\s+/g, '_')}`);
          }}
          onSharePartyWhatsApp={(party, entries) => {
            const html = generateKhataStatementHTML(
              { businessName: user?.businessName || 'Commission Shop', phone: user?.phone, address: user?.address },
              settings,
              party,
              entries
            );
            const balText =
              party.balancePaisa > 0
                ? `${formatPaisa(party.balancePaisa)} To Receive (Lena)`
                : party.balancePaisa < 0
                  ? `${formatPaisa(Math.abs(party.balancePaisa))} To Pay (Dena)`
                  : 'Rs 0 Settled';
            return shareOrDownloadPdf(
              html,
              `Khata_${party.name.replace(/\s+/g, '_')}`,
              party.phone,
              `${user?.businessName || 'Commission Shop'} - Khata Statement for ${party.name}: Current Balance ${balText}`
            );
          }}
        />
      ) : activeTab === 'reports' && settings ? (
        <ReportsTab businessId={businessId} settings={settings} />
      ) : (
        <ScrollView contentContainerStyle={styles.scrollBody} showsVerticalScrollIndicator={false}>
          <View style={[styles.grid, isDesktop && styles.gridDesktop]}>
            {/* Card 1: Units & Language */}
            <Card style={[styles.card, isDesktop && styles.cardHalf]}>
              <Text style={[styles.cardTitle, { color: theme.text }]}>
                {showUrduLabels ? 'Units & Language · پیمائش اور زبان' : 'Units & Language'}
              </Text>
              <Input
                label="Kilograms per Maund (Default 40)"
                value={maundKgInput}
                onChangeText={setMaundKgInput}
                keyboardType="numeric"
                placeholder="40"
              />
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

            {/* Card 2: Slip Header, Footer & Numbering */}
            <Card style={[styles.card, isDesktop && styles.cardHalf]}>
              <Text style={[styles.cardTitle, { color: theme.text }]}>
                {showUrduLabels ? 'Slip Header & Numbering · پرچی سیٹنگز' : 'Slip Header & Numbering'}
              </Text>
              <Input
                label="Slip Header (Mandi / Shop Tagline)"
                value={slipHeader}
                onChangeText={setSlipHeader}
                placeholder="e.g. Bismillah Grain Commission Agents, Ghalla Mandi"
              />
              <Input
                label="Slip Footer Note"
                value={slipFooter}
                onChangeText={setSlipFooter}
                placeholder="e.g. Errors & omissions excepted"
              />
              <Input
                label="Slip Logo URL (optional)"
                value={slipLogoUri}
                onChangeText={setSlipLogoUri}
                placeholder="https://..."
              />
              <View style={styles.prefixGrid}>
                <View style={styles.prefixCell}>
                  <Input label="Stock-In Prefix" value={stockInPrefix} onChangeText={setStockInPrefix} />
                </View>
                <View style={styles.prefixCell}>
                  <Input label="Sale Prefix" value={salePrefix} onChangeText={setSalePrefix} />
                </View>
                <View style={styles.prefixCell}>
                  <Input label="Payment Prefix" value={paymentPrefix} onChangeText={setPaymentPrefix} />
                </View>
                <View style={styles.prefixCell}>
                  <Input label="Settlement Prefix" value={settlementPrefix} onChangeText={setSettlementPrefix} />
                </View>
              </View>
              <Button
                title={saving ? 'Saving...' : 'Save Settings'}
                onPress={handleSaveGeneralSettings}
                disabled={saving}
              />
            </Card>

            {/* Card 3: Quality Grades */}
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
                      <Text style={[styles.rowTitle, { color: g.active ? theme.text : theme.textMuted }]}>
                        Grade {g.name}
                      </Text>
                      <View style={styles.rowActions}>
                        <TouchableOpacity
                          onPress={() => {
                            setEditingGrade(g);
                            setEditGradeName(g.name);
                          }}
                          style={styles.iconBtn}
                        >
                          <Ionicons name="pencil-outline" size={18} color={theme.primary} />
                        </TouchableOpacity>
                        <Switch value={g.active === 1} onValueChange={() => handleToggleGrade(g)} />
                      </View>
                    </>
                  )}
                </View>
              ))}
            </Card>

            {/* Card 4: Charge Types & Default Payers */}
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
        </ScrollView>
      )}

      {/* Charge Edit / Create Modal */}
      <Modal visible={chargeModalOpen} transparent animationType="fade" onRequestClose={() => setChargeModalOpen(false)}>
        <View style={styles.modalOverlay}>
          <Card style={[styles.modalBox, { backgroundColor: theme.backgroundElement }]}>
            <Text style={[styles.cardTitle, { color: theme.text }]}>
              {editingCharge ? 'Edit Charge Type' : 'Add Custom Charge'}
            </Text>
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
              placeholder="0"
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

            <View style={styles.modalFooter}>
              <Button title="Cancel" variant="outline" onPress={() => setChargeModalOpen(false)} style={{ flex: 1 }} />
              <Button title="Save Charge" onPress={handleSaveCharge} style={{ flex: 1 }} />
            </View>
          </Card>
        </View>
      </Modal>

      {settings && (
        <SlipPreviewModal
          visible={slipModalVisible}
          onClose={() => setSlipModalVisible(false)}
          businessId={businessId}
          shop={{
            businessName: user?.businessName || 'Commission Shop',
            phone: user?.phone,
            address: user?.address,
          }}
          settings={settings}
          saleId={slipSaleId}
          paymentId={slipPaymentId}
        />
      )}
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: { fontSize: 20, fontWeight: '800' },
  subtitle: { fontSize: 12, marginTop: 2 },
  tabBarWrap: { borderBottomWidth: 1 },
  tabBarContent: { paddingHorizontal: 16, paddingVertical: 10, gap: 8, flexDirection: 'row' },
  tabPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
  },
  tabText: { fontSize: 13, fontWeight: '700' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40 },
  scrollBody: { padding: 16, paddingBottom: 40 },
  grid: { gap: 16 },
  gridDesktop: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start' },
  card: { padding: 16, width: '100%' },
  cardHalf: { width: '48.8%' as any },
  cardTitle: { fontSize: 16, fontWeight: '800', marginBottom: 12 },
  cardHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  fieldLabel: { fontSize: 12, fontWeight: '700', marginBottom: 6, marginTop: 4 },
  segmentRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  segmentBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
  },
  hintText: { fontSize: 11, marginTop: 4 },
  prefixGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  prefixCell: { width: '48%' as any },
  addRow: { flexDirection: 'row', gap: 8, alignItems: 'center', marginBottom: 12, flex: 1 },
  inlineInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: Platform.OS === 'web' ? 8 : 6,
    fontSize: 13,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  rowTitle: { fontSize: 14, fontWeight: '700' },
  rowActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconBtn: { padding: 4 },
  placeholderCard: { padding: 32, alignItems: 'center', maxWidth: 520, alignSelf: 'center', width: '100%' },
  placeholderTitle: { fontSize: 17, fontWeight: '800', marginTop: 12, textAlign: 'center' },
  placeholderDesc: { fontSize: 13, marginTop: 6, textAlign: 'center', lineHeight: 19 },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  modalBox: { width: '100%', maxWidth: 460, padding: 20 },
  modalFooter: { flexDirection: 'row', gap: 10, marginTop: 14 },
});
