import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { useLanguage } from '../../context/LanguageContext';
import { useTheme } from '../../hooks/use-theme';
import * as commissionDb from '../../services/commissionDb';
import type {
  BankChannel,
  CashAndBankSummary,
  CommissionBankTransaction,
  CommissionLot,
  CommissionParty,
  CommissionPayment,
  CommissionSale,
  CommissionSettings,
  WeeklyTotalsReport,
} from '../../services/commissionDb';
import { formatPaisa, formatWeight, toPaisa } from '../../services/commissionMath';
import { Button } from '../Button';
import { Card } from '../Card';
import { Input } from '../Input';

type ReportView = 'overview' | 'bank' | 'weekly' | 'stock' | 'sales' | 'cashbook' | 'receivables' | 'payables' | 'settlements';

export function ReportsTab({
  businessId,
  settings,
}: {
  businessId: string;
  settings: CommissionSettings;
}) {
  const theme = useTheme();
  const { t } = useLanguage();
  const { width } = useWindowDimensions();
  const isDesktop = width >= 900;
  const maundKg = settings.maundKg || 40;

  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<ReportView>('overview');
  const [dateFilter, setDateFilter] = useState(() => new Date().toISOString().split('T')[0]);

  const [lots, setLots] = useState<CommissionLot[]>([]);
  const [sales, setSales] = useState<CommissionSale[]>([]);
  const [payments, setPayments] = useState<CommissionPayment[]>([]);
  const [parties, setParties] = useState<CommissionParty[]>([]);
  const [cashBank, setCashBank] = useState<CashAndBankSummary>({ cashBalancePaisa: 0, bankBalancePaisa: 0 });
  const [bankTxs, setBankTxs] = useState<CommissionBankTransaction[]>([]);
  const [weekly, setWeekly] = useState<WeeklyTotalsReport | null>(null);

  // Bank / Cash Entry Modal
  const [bankModalOpen, setBankModalOpen] = useState(false);
  const [txDirection, setTxDirection] = useState<'in' | 'out'>('in');
  const [txChannel, setTxChannel] = useState<BankChannel>('bank');
  const [txAmount, setTxAmount] = useState('');
  const [txDate, setTxDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [txDesc, setTxDesc] = useState('');
  const [txRef, setTxRef] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [l, s, p, pt, cb, bt, wk] = await Promise.all([
        commissionDb.getLots(businessId),
        commissionDb.getSales(businessId, 500),
        commissionDb.getPayments(businessId, 500),
        commissionDb.getParties(businessId),
        commissionDb.getCashAndBankSummary(businessId),
        commissionDb.getBankTransactions(businessId, 100),
        commissionDb.getWeeklyTotals(businessId),
      ]);
      setLots(l);
      setSales(s);
      setPayments(p);
      setParties(pt);
      setCashBank(cb);
      setBankTxs(bt);
      setWeekly(wk);
    } finally {
      setLoading(false);
    }
  }, [businessId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useFocusEffect(
    useCallback(() => {
      loadAll();
    }, [loadAll])
  );

  const handleSaveBankTx = async () => {
    const amt = parseFloat(txAmount || '0');
    if (isNaN(amt) || amt <= 0) {
      Alert.alert('Invalid Amount', 'Enter an amount greater than 0.');
      return;
    }
    try {
      await commissionDb.recordBankTransaction(businessId, {
        txDate,
        direction: txDirection,
        channel: txChannel,
        amountPaisa: toPaisa(amt),
        description: txDesc.trim(),
        referenceNo: txRef.trim(),
      });
      setBankModalOpen(false);
      setTxAmount('');
      setTxDesc('');
      setTxRef('');
      await loadAll();
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Failed to record entry.');
    }
  };

  const dailySales = useMemo(() => sales.filter((s) => !dateFilter || s.saleDate === dateFilter), [sales, dateFilter]);
  const totalCommissionIncome = useMemo(() => sales.reduce((sum, s) => sum + s.commissionIncomePaisa, 0), [sales]);
  const receivables = useMemo(() => parties.filter((p) => p.balancePaisa > 0), [parties]);
  const payables = useMemo(() => parties.filter((p) => p.balancePaisa < 0), [parties]);
  const totalReceivables = useMemo(() => receivables.reduce((s, p) => s + p.balancePaisa, 0), [receivables]);
  const totalPayables = useMemo(() => payables.reduce((s, p) => s + Math.abs(p.balancePaisa), 0), [payables]);
  const farmerSettlements = useMemo(() => sales.filter((s) => s.ownership === 'commission'), [sales]);

  const cashBookEntries = useMemo(() => {
    const items: Array<{ date: string; label: string; inPaisa: number; outPaisa: number }> = [];
    for (const s of sales) {
      if (s.paidAmountPaisa > 0 && s.paymentMethod === 'cash') {
        items.push({ date: s.saleDate, label: `Sale #${s.hawalaNumber || s.slipNumber} (${s.buyerName})`, inPaisa: s.paidAmountPaisa, outPaisa: 0 });
      }
    }
    for (const p of payments) {
      if (p.paymentMethod === 'cash') {
        items.push({
          date: p.paymentDate,
          label: `${p.slipNumber} ${p.partyName} (${p.direction})`,
          inPaisa: p.direction === 'received' ? p.amountPaisa : 0,
          outPaisa: p.direction !== 'received' ? p.amountPaisa : 0,
        });
      }
    }
    for (const b of bankTxs) {
      if (b.channel === 'cash') {
        items.push({
          date: b.txDate,
          label: `Cash ${b.direction === 'in' ? 'In' : 'Out'}: ${b.description || b.channel}`,
          inPaisa: b.direction === 'in' ? b.amountPaisa : 0,
          outPaisa: b.direction === 'out' ? b.amountPaisa : 0,
        });
      }
    }
    return items.sort((a, b) => b.date.localeCompare(a.date));
  }, [sales, payments, bankTxs]);

  return (
    <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 14 }}>
        <View style={styles.pillRow}>
          {([
            ['overview', 'Overview'],
            ['bank', 'Bank & Cash'],
            ['weekly', 'Weekly Totals'],
            ['stock', 'Stock by Lot'],
            ['sales', 'Daily Sales'],
            ['cashbook', 'Cash Book'],
            ['receivables', 'Receivables (Lena)'],
            ['payables', 'Creditors (Dena)'],
            ['settlements', 'Farmer Settlements'],
          ] as Array<[ReportView, string]>).map(([id, label]) => (
            <TouchableOpacity
              key={id}
              onPress={() => setView(id)}
              style={[
                styles.pill,
                {
                  backgroundColor: view === id ? theme.primary : theme.backgroundElement,
                  borderColor: view === id ? theme.primary : theme.border,
                },
              ]}
            >
              <Text style={{ color: view === id ? '#FFF' : theme.text, fontWeight: '700', fontSize: 12 }}>{label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>

      {loading ? (
        <ActivityIndicator size="large" color={theme.primary} style={{ marginTop: 40 }} />
      ) : view === 'overview' ? (
        <View style={{ gap: 16 }}>
          <View style={[styles.kpiGrid, isDesktop && styles.kpiGridDesktop]}>
            <Card style={[styles.kpiCard, isDesktop && styles.kpiHalf]}>
              <Text style={{ fontSize: 12, color: theme.textSecondary }}>{t('Cash-in-Hand')}</Text>
              <Text style={{ fontSize: 22, fontWeight: '800', color: theme.success, marginTop: 4 }}>
                {formatPaisa(cashBank.cashBalancePaisa)}
              </Text>
            </Card>
            <Card style={[styles.kpiCard, isDesktop && styles.kpiHalf]}>
              <Text style={{ fontSize: 12, color: theme.textSecondary }}>{t('Bank / Wallet Balance')}</Text>
              <Text style={{ fontSize: 22, fontWeight: '800', color: theme.primary, marginTop: 4 }}>
                {formatPaisa(cashBank.bankBalancePaisa)}
              </Text>
            </Card>
            <Card style={[styles.kpiCard, isDesktop && styles.kpiHalf]}>
              <Text style={{ fontSize: 12, color: theme.textSecondary }}>{t('Receivables (Total Lena)')}</Text>
              <Text style={{ fontSize: 22, fontWeight: '800', color: theme.success, marginTop: 4 }}>
                {formatPaisa(totalReceivables)}
              </Text>
            </Card>
            <Card style={[styles.kpiCard, isDesktop && styles.kpiHalf]}>
              <Text style={{ fontSize: 12, color: theme.textSecondary }}>{t('Creditors Payable (Total Dena)')}</Text>
              <Text style={{ fontSize: 22, fontWeight: '800', color: theme.danger, marginTop: 4 }}>
                {formatPaisa(totalPayables)}
              </Text>
            </Card>
            <Card style={[styles.kpiCard, isDesktop && styles.kpiHalf]}>
              <Text style={{ fontSize: 12, color: theme.textSecondary }}>Commission Income (Total)</Text>
              <Text style={{ fontSize: 22, fontWeight: '800', color: theme.text, marginTop: 4 }}>
                {formatPaisa(totalCommissionIncome)}
              </Text>
            </Card>
            <Card style={[styles.kpiCard, isDesktop && styles.kpiHalf]}>
              <Text style={{ fontSize: 12, color: theme.textSecondary }}>Active Stock Lots</Text>
              <Text style={{ fontSize: 22, fontWeight: '800', color: theme.text, marginTop: 4 }}>
                {lots.filter((l) => l.remainingGrams > 0).length} lots
              </Text>
            </Card>
          </View>

          {weekly && (
            <Card style={styles.card}>
              <Text style={[styles.title, { color: theme.text }]}>Weekly Totals (Current Week vs Last 7 Days)</Text>
              <View style={[styles.kpiGrid, isDesktop && styles.kpiGridDesktop]}>
                <View style={[styles.weekBox, isDesktop && styles.kpiHalf, { borderColor: theme.border, backgroundColor: theme.background }]}>
                  <Text style={{ fontWeight: '800', color: theme.primary, marginBottom: 6 }}>Current Week (Last 7 Days)</Text>
                  <Text style={{ fontSize: 13, color: theme.text }}>Money In (Aaya): <Text style={{ fontWeight: '800', color: theme.success }}>{formatPaisa(weekly.currentWeek.moneyInPaisa)}</Text></Text>
                  <Text style={{ fontSize: 13, color: theme.text }}>Money Out (Gaya): <Text style={{ fontWeight: '800', color: theme.danger }}>{formatPaisa(weekly.currentWeek.moneyOutPaisa)}</Text></Text>
                  <Text style={{ fontSize: 13, color: theme.text }}>Purchases (Kharid): <Text style={{ fontWeight: '800' }}>{formatPaisa(weekly.currentWeek.purchasesPaisa)}</Text></Text>
                  <Text style={{ fontSize: 13, color: theme.text }}>Sales (Farokht): <Text style={{ fontWeight: '800' }}>{formatPaisa(weekly.currentWeek.salesPaisa)}</Text></Text>
                </View>
                <View style={[styles.weekBox, isDesktop && styles.kpiHalf, { borderColor: theme.border, backgroundColor: theme.background }]}>
                  <Text style={{ fontWeight: '800', color: theme.textSecondary, marginBottom: 6 }}>Pichle Haftay (Previous 7 Days)</Text>
                  <Text style={{ fontSize: 13, color: theme.text }}>Money In (Aaya): <Text style={{ fontWeight: '800', color: theme.success }}>{formatPaisa(weekly.previousWeek.moneyInPaisa)}</Text></Text>
                  <Text style={{ fontSize: 13, color: theme.text }}>Money Out (Gaya): <Text style={{ fontWeight: '800', color: theme.danger }}>{formatPaisa(weekly.previousWeek.moneyOutPaisa)}</Text></Text>
                  <Text style={{ fontSize: 13, color: theme.text }}>Purchases (Kharid): <Text style={{ fontWeight: '800' }}>{formatPaisa(weekly.previousWeek.purchasesPaisa)}</Text></Text>
                  <Text style={{ fontSize: 13, color: theme.text }}>Sales (Farokht): <Text style={{ fontWeight: '800' }}>{formatPaisa(weekly.previousWeek.salesPaisa)}</Text></Text>
                </View>
              </View>
            </Card>
          )}
        </View>
      ) : view === 'bank' ? (
        <View style={{ gap: 14 }}>
          <View style={[styles.kpiGrid, isDesktop && styles.kpiGridDesktop]}>
            <Card style={[styles.kpiCard, isDesktop && styles.kpiHalf]}>
              <Text style={{ fontSize: 12, color: theme.textSecondary }}>Cash-in-Hand</Text>
              <Text style={{ fontSize: 22, fontWeight: '800', color: theme.success, marginTop: 4 }}>{formatPaisa(cashBank.cashBalancePaisa)}</Text>
            </Card>
            <Card style={[styles.kpiCard, isDesktop && styles.kpiHalf]}>
              <Text style={{ fontSize: 12, color: theme.textSecondary }}>Bank / JazzCash / EasyPaisa Balance</Text>
              <Text style={{ fontSize: 22, fontWeight: '800', color: theme.primary, marginTop: 4 }}>{formatPaisa(cashBank.bankBalancePaisa)}</Text>
            </Card>
          </View>
          <Card style={styles.card}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <Text style={[styles.title, { color: theme.text, marginBottom: 0 }]}>Bank & Cash Entries</Text>
              <Button title="+ Record Money In / Out" size="small" onPress={() => setBankModalOpen(true)} />
            </View>
            {bankTxs.length === 0 ? (
              <Text style={{ color: theme.textSecondary, fontSize: 13 }}>No manual bank/cash entries yet.</Text>
            ) : (
              bankTxs.map((b) => (
                <View key={b.id} style={[styles.row, { borderBottomColor: theme.border }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontWeight: '800', color: theme.text }}>{b.channel.replace('_', ' / ').toUpperCase()} · {b.description || b.direction.toUpperCase()}</Text>
                    <Text style={{ fontSize: 11, color: theme.textSecondary }}>{b.txDate} {b.referenceNo ? `· Ref: ${b.referenceNo}` : ''}</Text>
                  </View>
                  <Text style={{ fontWeight: '800', color: b.direction === 'in' ? theme.success : theme.danger }}>
                    {b.direction === 'in' ? '+' : '-'}{formatPaisa(b.amountPaisa)}
                  </Text>
                </View>
              ))
            )}
          </Card>
        </View>
      ) : view === 'weekly' && weekly ? (
        <Card style={styles.card}>
          <Text style={[styles.title, { color: theme.text }]}>Weekly Totals (Current Week & Pichle Haftay)</Text>
          <View style={[styles.kpiGrid, isDesktop && styles.kpiGridDesktop]}>
            <View style={[styles.weekBox, isDesktop && styles.kpiHalf, { borderColor: theme.border, backgroundColor: theme.background }]}>
              <Text style={{ fontWeight: '800', color: theme.primary, marginBottom: 8, fontSize: 15 }}>Current Week (Last 7 Days)</Text>
              <Text style={{ fontSize: 14, color: theme.text, marginBottom: 4 }}>Money In (Aaya): <Text style={{ fontWeight: '800', color: theme.success }}>{formatPaisa(weekly.currentWeek.moneyInPaisa)}</Text></Text>
              <Text style={{ fontSize: 14, color: theme.text, marginBottom: 4 }}>Money Out (Gaya): <Text style={{ fontWeight: '800', color: theme.danger }}>{formatPaisa(weekly.currentWeek.moneyOutPaisa)}</Text></Text>
              <Text style={{ fontSize: 14, color: theme.text, marginBottom: 4 }}>Purchases (Kharid): <Text style={{ fontWeight: '800' }}>{formatPaisa(weekly.currentWeek.purchasesPaisa)}</Text></Text>
              <Text style={{ fontSize: 14, color: theme.text }}>Sales (Farokht): <Text style={{ fontWeight: '800' }}>{formatPaisa(weekly.currentWeek.salesPaisa)}</Text></Text>
            </View>
            <View style={[styles.weekBox, isDesktop && styles.kpiHalf, { borderColor: theme.border, backgroundColor: theme.background }]}>
              <Text style={{ fontWeight: '800', color: theme.textSecondary, marginBottom: 8, fontSize: 15 }}>Pichle Haftay (Previous 7 Days)</Text>
              <Text style={{ fontSize: 14, color: theme.text, marginBottom: 4 }}>Money In (Aaya): <Text style={{ fontWeight: '800', color: theme.success }}>{formatPaisa(weekly.previousWeek.moneyInPaisa)}</Text></Text>
              <Text style={{ fontSize: 14, color: theme.text, marginBottom: 4 }}>Money Out (Gaya): <Text style={{ fontWeight: '800', color: theme.danger }}>{formatPaisa(weekly.previousWeek.moneyOutPaisa)}</Text></Text>
              <Text style={{ fontSize: 14, color: theme.text, marginBottom: 4 }}>Purchases (Kharid): <Text style={{ fontWeight: '800' }}>{formatPaisa(weekly.previousWeek.purchasesPaisa)}</Text></Text>
              <Text style={{ fontSize: 14, color: theme.text }}>Sales (Farokht): <Text style={{ fontWeight: '800' }}>{formatPaisa(weekly.previousWeek.salesPaisa)}</Text></Text>
            </View>
          </View>
        </Card>
      ) : view === 'stock' ? (
        <Card style={styles.card}>
          <Text style={[styles.title, { color: theme.text }]}>Stock by Commodity, Grade & Lot</Text>
          {lots.map((l) => (
            <View key={l.id} style={[styles.row, { borderBottomColor: theme.border }]}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '800', color: theme.text }}>{l.slipNumber} · {l.productName} ({l.gradeName})</Text>
                <Text style={{ fontSize: 11, color: theme.textSecondary }}>{l.ownership.toUpperCase()} · {l.supplierName || 'Shop'} · {l.bagCount} bags</Text>
              </View>
              <Text style={{ fontWeight: '800', color: theme.primary }}>{formatWeight(l.remainingGrams, maundKg)}</Text>
            </View>
          ))}
        </Card>
      ) : view === 'sales' ? (
        <Card style={styles.card}>
          <Input label="Filter Date (YYYY-MM-DD, blank = all)" value={dateFilter} onChangeText={setDateFilter} />
          <Text style={[styles.title, { color: theme.text }]}>Sales ({dailySales.length})</Text>
          {dailySales.map((s) => (
            <View key={s.id} style={[styles.row, { borderBottomColor: theme.border }]}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '800', color: theme.text }}>Hawala #{s.hawalaNumber || s.slipNumber} · {s.buyerName}</Text>
                <Text style={{ fontSize: 11, color: theme.textSecondary }}>{s.productName} ({s.gradeName}) · {formatWeight(s.weightGrams, s.maundKgSnapshot)}</Text>
              </View>
              <Text style={{ fontWeight: '800', color: theme.primary }}>{formatPaisa(s.buyerTotalPaisa)}</Text>
            </View>
          ))}
        </Card>
      ) : view === 'cashbook' ? (
        <Card style={styles.card}>
          <Text style={[styles.title, { color: theme.text }]}>Cash Book</Text>
          {cashBookEntries.map((c, idx) => (
            <View key={idx} style={[styles.row, { borderBottomColor: theme.border }]}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '700', color: theme.text }}>{c.label}</Text>
                <Text style={{ fontSize: 11, color: theme.textSecondary }}>{c.date}</Text>
              </View>
              <Text style={{ fontWeight: '800', color: c.inPaisa > 0 ? theme.success : theme.danger }}>
                {c.inPaisa > 0 ? `+${formatPaisa(c.inPaisa)}` : `-${formatPaisa(c.outPaisa)}`}
              </Text>
            </View>
          ))}
        </Card>
      ) : view === 'receivables' || view === 'payables' ? (
        <Card style={styles.card}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <Text style={[styles.title, { color: theme.text, marginBottom: 0 }]}>
              {view === 'receivables' ? 'Receivables (To Receive / Lena)' : 'Creditors (Lene Dene Walay / Payable)'}
            </Text>
            <Text style={{ fontWeight: '800', fontSize: 15, color: view === 'receivables' ? theme.success : theme.danger }}>
              Total: {formatPaisa(view === 'receivables' ? totalReceivables : totalPayables)}
            </Text>
          </View>
          {(view === 'receivables' ? receivables : payables).map((p) => (
            <View key={p.id} style={[styles.row, { borderBottomColor: theme.border }]}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '800', color: theme.text }}>{p.name} ({p.accountNumber})</Text>
                <Text style={{ fontSize: 11, color: theme.textSecondary }}>{p.phone} {p.village ? `· ${p.village}` : ''}</Text>
              </View>
              <Text style={{ fontWeight: '800', color: view === 'receivables' ? theme.success : theme.danger }}>
                {formatPaisa(Math.abs(p.balancePaisa))}
              </Text>
            </View>
          ))}
        </Card>
      ) : (
        <Card style={styles.card}>
          <Text style={[styles.title, { color: theme.text }]}>Farmer Settlements ({farmerSettlements.length})</Text>
          {farmerSettlements.map((s) => (
            <View key={s.id} style={[styles.row, { borderBottomColor: theme.border }]}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '800', color: theme.text }}>{s.settlementSlipNumber || s.slipNumber} · {s.farmerName}</Text>
                <Text style={{ fontSize: 11, color: theme.textSecondary }}>{s.saleDate} · {s.productName} ({s.gradeName})</Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={{ fontWeight: '800', color: theme.secondary }}>Net: {formatPaisa(s.farmerNetPaisa)}</Text>
                <Text style={{ fontSize: 10, color: theme.textMuted }}>Comm: {formatPaisa(s.commissionIncomePaisa)}</Text>
              </View>
            </View>
          ))}
        </Card>
      )}

      {/* Full-Screen Bank / Cash Transaction Modal */}
      <Modal visible={bankModalOpen} transparent={false} animationType="slide" onRequestClose={() => setBankModalOpen(false)}>
        <View style={[styles.fullModal, { backgroundColor: theme.background }]}>
          <Card style={[styles.fullModalBox, { backgroundColor: theme.backgroundElement }]}>
            <View style={[styles.fullModalHeader, { borderBottomColor: theme.border }]}>
              <Text style={[styles.title, { color: theme.text, marginBottom: 0 }]}>Record Money In / Out</Text>
              <TouchableOpacity onPress={() => setBankModalOpen(false)} style={{ padding: 6 }}>
                <Ionicons name="close" size={24} color={theme.text} />
              </TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={{ paddingVertical: 16 }}>
              <View style={styles.pillRow}>
                {(['in', 'out'] as const).map((d) => (
                  <TouchableOpacity
                    key={d}
                    onPress={() => setTxDirection(d)}
                    style={[
                      styles.pill,
                      {
                        flex: 1,
                        alignItems: 'center',
                        backgroundColor: txDirection === d ? theme.primary : theme.background,
                        borderColor: txDirection === d ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <Text style={{ color: txDirection === d ? '#FFF' : theme.text, fontWeight: '700' }}>
                      {d === 'in' ? 'Money In (Aaya)' : 'Money Out (Gaya)'}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textSecondary, marginTop: 12, marginBottom: 6 }}>Channel</Text>
              <View style={[styles.pillRow, { flexWrap: 'wrap', marginBottom: 12 }]}>
                {([
                  ['cash', 'Cash'],
                  ['bank', 'Bank Transfer'],
                  ['jazzcash_easypaisa', 'JazzCash / EasyPaisa'],
                  ['cheque', 'Cheque'],
                ] as Array<[BankChannel, string]>).map(([ch, label]) => (
                  <TouchableOpacity
                    key={ch}
                    onPress={() => setTxChannel(ch)}
                    style={[
                      styles.pill,
                      {
                        backgroundColor: txChannel === ch ? theme.primary : theme.background,
                        borderColor: txChannel === ch ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <Text style={{ color: txChannel === ch ? '#FFF' : theme.text, fontWeight: '700', fontSize: 12 }}>{label}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Input label="Date (YYYY-MM-DD)" value={txDate} onChangeText={setTxDate} />
              <Input label="Amount (PKR)" value={txAmount} onChangeText={setTxAmount} keyboardType="numeric" placeholder="50000" />
              <Input label="Reference / Slip #" value={txRef} onChangeText={setTxRef} placeholder="Optional cheque / slip #" />
              <Input label="Description" value={txDesc} onChangeText={setTxDesc} placeholder="Details" />
            </ScrollView>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Button title="Cancel" variant="outline" onPress={() => setBankModalOpen(false)} style={{ flex: 1 }} />
              <Button title="Save Entry" onPress={handleSaveBankTx} style={{ flex: 1 }} />
            </View>
          </Card>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  body: { padding: 16, paddingBottom: 40 },
  pillRow: { flexDirection: 'row', gap: 8 },
  pill: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 18, borderWidth: 1 },
  kpiGrid: { gap: 12 },
  kpiGridDesktop: { flexDirection: 'row', flexWrap: 'wrap' },
  kpiCard: { padding: 18, width: '100%' },
  kpiHalf: { width: '48.8%' as any },
  card: { padding: 16 },
  title: { fontSize: 16, fontWeight: '800', marginBottom: 10 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1 },
  weekBox: { padding: 14, borderRadius: 12, borderWidth: 1, width: '100%' },
  fullModal: { flex: 1, padding: Platform.OS === 'web' ? 24 : 0, justifyContent: 'center', alignItems: 'center' },
  fullModalBox: { flex: 1, width: '100%', maxWidth: 820, borderRadius: Platform.OS === 'web' ? 20 : 0, padding: 20, paddingTop: Platform.OS === 'ios' ? 48 : 20 },
  fullModalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 12, borderBottomWidth: 1 },
});
