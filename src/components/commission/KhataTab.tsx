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
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { useTheme } from '../../hooks/use-theme';
import * as commissionDb from '../../services/commissionDb';
import type {
  CommissionLedgerEntry,
  CommissionLot,
  CommissionParty,
  CommissionPaymentMethod,
  CommissionSettings,
  LedgerEntryType,
  PartyRole,
  PaymentDirection,
} from '../../services/commissionDb';
import { formatPaisa, formatWeight, toPaisa } from '../../services/commissionMath';
import { Button } from '../Button';
import { Card } from '../Card';
import { Input } from '../Input';

export function KhataTab({
  businessId,
  settings,
  createdBy,
  initialPartyQuery,
  onExportPartyPdf,
  onExportPartyExcel,
  onPrintPartyStatement,
  onPrintPartyThermal,
  onSharePartyWhatsApp,
  onOpenPaymentSlip,
}: {
  businessId: string;
  settings: CommissionSettings;
  createdBy: string;
  initialPartyQuery?: string;
  onExportPartyPdf?: (party: CommissionParty, entries: CommissionLedgerEntry[]) => void;
  onExportPartyExcel?: (party: CommissionParty, entries: CommissionLedgerEntry[]) => void;
  onPrintPartyStatement?: (party: CommissionParty, entries: CommissionLedgerEntry[]) => void;
  onPrintPartyThermal?: (party: CommissionParty, entries: CommissionLedgerEntry[]) => void;
  onSharePartyWhatsApp?: (party: CommissionParty, entries: CommissionLedgerEntry[]) => void;
  onOpenPaymentSlip?: (paymentId: string) => void;
}) {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const isDesktop = width >= 900;
  const maundKg = settings.maundKg || 40;

  const [loading, setLoading] = useState(true);
  const [parties, setParties] = useState<CommissionParty[]>([]);
  const [searchQuery, setSearchQuery] = useState(initialPartyQuery || '');
  const [roleFilter, setRoleFilter] = useState<'all' | PartyRole>('all');
  const [balanceFilter, setBalanceFilter] = useState<'all' | 'lena' | 'dena'>('all');
  const [unpaidOnly, setUnpaidOnly] = useState(false);

  // Selected party detail
  const [selectedParty, setSelectedParty] = useState<CommissionParty | null>(null);
  const [entries, setEntries] = useState<CommissionLedgerEntry[]>([]);
  const [partyLots, setPartyLots] = useState<CommissionLot[]>([]);

  // Ledger filters
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [entryTypeFilter, setEntryTypeFilter] = useState<'all' | LedgerEntryType>('all');

  // Payment / Advance Modal
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [payDirection, setPayDirection] = useState<PaymentDirection>('received');
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<CommissionPaymentMethod>('cash');
  const [payDate, setPayDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [payNotes, setPayNotes] = useState('');

  // Manual Entry Modal
  const [manualModalOpen, setManualModalOpen] = useState(false);
  const [manualType, setManualType] = useState<'debit' | 'credit'>('debit');
  const [manualAmount, setManualAmount] = useState('');
  const [manualDesc, setManualDesc] = useState('');
  const [manualDate, setManualDate] = useState(() => new Date().toISOString().split('T')[0]);

  // Reversal Modal
  const [reverseEntryTarget, setReverseEntryTarget] = useState<CommissionLedgerEntry | null>(null);
  const [reverseReason, setReverseReason] = useState('');

  // Quick Add Account Modal
  const [newAcctOpen, setNewAcctOpen] = useState(false);
  const [newAcctName, setNewAcctName] = useState('');
  const [newAcctPhone, setNewAcctPhone] = useState('');
  const [newAcctVillage, setNewAcctVillage] = useState('');
  const [newAcctRole, setNewAcctRole] = useState<PartyRole>('buyer');
  const [newAcctOpenBal, setNewAcctOpenBal] = useState('0');
  const [newAcctDir, setNewAcctDir] = useState<'lena' | 'dena'>('lena');

  const didAutoOpenInitialRef = React.useRef(false);
  const selectedPartyIdRef = React.useRef<string | null>(null);

  const loadParties = useCallback(async () => {
    setLoading(true);
    try {
      const list = searchQuery.trim()
        ? await commissionDb.searchParties(businessId, searchQuery)
        : await commissionDb.getParties(businessId);
      setParties(list);
      const activeId = selectedPartyIdRef.current;
      if (activeId) {
        const refreshed = list.find((p) => p.id === activeId) || null;
        setSelectedParty(refreshed);
      }
    } finally {
      setLoading(false);
    }
  }, [businessId, searchQuery]);

  const loadPartyDetail = useCallback(
    async (party: CommissionParty) => {
      const [led, lots] = await Promise.all([
        commissionDb.getLedgerEntries(businessId, {
          partyId: party.id,
          fromDate: fromDate.trim() || undefined,
          toDate: toDate.trim() || undefined,
          entryType: entryTypeFilter === 'all' ? undefined : entryTypeFilter,
        }),
        commissionDb.getLots(businessId),
      ]);
      setEntries(led);
      setPartyLots(lots.filter((l) => l.supplierId === party.id));
    },
    [businessId, fromDate, toDate, entryTypeFilter]
  );

  useFocusEffect(
    useCallback(() => {
      loadParties();
    }, [loadParties])
  );

  useEffect(() => {
    if (selectedParty) {
      loadPartyDetail(selectedParty);
    }
  }, [selectedParty, loadPartyDetail]);

  useEffect(() => {
    if (initialPartyQuery) {
      didAutoOpenInitialRef.current = false;
      setSearchQuery(initialPartyQuery);
    }
  }, [initialPartyQuery]);

  useEffect(() => {
    if (initialPartyQuery && !didAutoOpenInitialRef.current && parties.length > 0 && !selectedParty) {
      const q = initialPartyQuery.trim().toLowerCase();
      const exact = parties.find(
        (p) => p.phone?.toLowerCase() === q || p.name.toLowerCase() === q
      );
      const target = exact || (parties.length === 1 ? parties[0] : null);
      if (target) {
        didAutoOpenInitialRef.current = true;
        selectedPartyIdRef.current = target.id;
        setSelectedParty(target);
      }
    }
  }, [initialPartyQuery, parties, selectedParty]);

  const summaryTotals = useMemo(() => {
    let totalDebitPaisa = 0;
    let totalCreditPaisa = 0;
    for (const e of entries) {
      totalDebitPaisa += e.debitPaisa || 0;
      totalCreditPaisa += e.creditPaisa || 0;
    }
    return { totalDebitPaisa, totalCreditPaisa };
  }, [entries]);

  const khataTotals = useMemo(() => {
    let totalLenaPaisa = 0;
    let totalDenaPaisa = 0;
    let lenaCount = 0;
    let denaCount = 0;
    for (const p of parties) {
      if (p.balancePaisa > 0) {
        totalLenaPaisa += p.balancePaisa;
        lenaCount += 1;
      } else if (p.balancePaisa < 0) {
        totalDenaPaisa += Math.abs(p.balancePaisa);
        denaCount += 1;
      }
    }
    return { totalLenaPaisa, totalDenaPaisa, lenaCount, denaCount };
  }, [parties]);

  const filteredParties = useMemo(() => {
    const list = parties.filter((p) => {
      if (roleFilter !== 'all' && p.role !== roleFilter && p.role !== 'both') return false;
      if (unpaidOnly && p.balancePaisa === 0) return false;
      if (balanceFilter === 'lena' && p.balancePaisa <= 0) return false;
      if (balanceFilter === 'dena' && p.balancePaisa >= 0) return false;
      return true;
    });
    if (balanceFilter === 'lena') {
      return [...list].sort((a, b) => b.balancePaisa - a.balancePaisa);
    }
    if (balanceFilter === 'dena') {
      return [...list].sort((a, b) => a.balancePaisa - b.balancePaisa);
    }
    return list;
  }, [parties, roleFilter, unpaidOnly, balanceFilter]);

  const handleRecordPayment = async () => {
    if (!selectedParty) return;
    const amt = parseFloat(payAmount || '0');
    if (isNaN(amt) || amt <= 0) {
      Alert.alert('Invalid Amount', 'Enter an amount greater than 0.');
      return;
    }
    try {
      const pmt = await commissionDb.recordPayment(businessId, {
        paymentDate: payDate,
        partyId: selectedParty.id,
        direction: payDirection,
        amountPaisa: toPaisa(amt),
        paymentMethod: payMethod,
        notes: payNotes,
        createdBy,
      });
      setPayModalOpen(false);
      setPayAmount('');
      setPayNotes('');
      await loadParties();
      if (onOpenPaymentSlip) onOpenPaymentSlip(pmt.id);
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Failed to record payment.');
    }
  };

  const handleManualEntry = async () => {
    if (!selectedParty) return;
    const amt = parseFloat(manualAmount || '0');
    if (isNaN(amt) || amt <= 0 || !manualDesc.trim()) {
      Alert.alert('Required', 'Enter a valid amount and description.');
      return;
    }
    try {
      await commissionDb.addManualLedgerEntry(businessId, {
        partyId: selectedParty.id,
        entryDate: manualDate,
        type: manualType,
        amountPaisa: toPaisa(amt),
        description: manualDesc.trim(),
        createdBy,
      });
      setManualModalOpen(false);
      setManualAmount('');
      setManualDesc('');
      await loadParties();
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Failed to post entry.');
    }
  };

  const handleConfirmReverse = async () => {
    if (!reverseEntryTarget || !reverseReason.trim()) {
      Alert.alert('Reason Required', 'Please provide a reason for reversing this entry.');
      return;
    }
    try {
      await commissionDb.reverseLedgerEntry(businessId, {
        entryId: reverseEntryTarget.id,
        reason: reverseReason.trim(),
        reversedBy: createdBy,
      });
      setReverseEntryTarget(null);
      setReverseReason('');
      await loadParties();
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Failed to reverse entry.');
    }
  };

  const handleSaveNewAccount = async () => {
    if (!newAcctName.trim()) {
      Alert.alert('Required', 'Name is required.');
      return;
    }
    const amt = parseFloat(newAcctOpenBal || '0') || 0;
    const openingBalancePaisa = (newAcctDir === 'lena' ? 1 : -1) * toPaisa(amt);
    try {
      await commissionDb.upsertParty(businessId, {
        name: newAcctName.trim(),
        phone: newAcctPhone.trim(),
        village: newAcctVillage.trim(),
        role: newAcctRole,
        openingBalancePaisa,
      });
      setNewAcctOpen(false);
      setNewAcctName('');
      setNewAcctPhone('');
      setNewAcctVillage('');
      setNewAcctOpenBal('0');
      await loadParties();
    } catch {
      Alert.alert('Error', 'Could not create Khata account.');
    }
  };

  const formatShortDesc = (e: CommissionLedgerEntry) => {
    const raw = (e.description || '').trim();
    if (e.productName && raw.toLowerCase().startsWith('stock purchase')) {
      const slipMatch = raw.match(/IN-\d+/i);
      return `${e.productName}${e.gradeName ? ` (${e.gradeName})` : ''}${slipMatch ? ` · ${slipMatch[0]}` : ''}`;
    }
    if (raw.toLowerCase().startsWith('payment paid')) {
      const slipMatch = raw.match(/IN-\d+|SL-\d+/i);
      const linked = slipMatch
        ? entries.find((x) => x.productName && x.description.includes(slipMatch[0]))
        : null;
      if (linked) return `${linked.productName} · نقد ادائیگی (${slipMatch![0]})`;
      return slipMatch ? `نقد ادائیگی (${slipMatch[0]})` : 'نقد ادائیگی (Cash Paid)';
    }
    if (raw.toLowerCase().startsWith('payment received')) {
      const slipMatch = raw.match(/IN-\d+|SL-\d+/i);
      const linked = slipMatch
        ? entries.find((x) => x.productName && x.description.includes(slipMatch[0]))
        : null;
      if (linked) return `${linked.productName} · نقد وصولی (${slipMatch![0]})`;
      return slipMatch ? `نقد وصولی (${slipMatch[0]})` : 'نقد وصولی (Cash Received)';
    }
    if (raw.toLowerCase().includes('advance') || e.entryType === 'advance') {
      return 'پیشگی / ایڈوانس (Peshgi)';
    }
    // Trim long parenthetical math if already shown in weight/amount columns
    return raw.replace(/\s*\([^)]*Paid Rs[^)]*\)/i, '').trim();
  };

  const formatShortWeight = (e: CommissionLedgerEntry) => {
    const mKg = e.maundKgSnapshot || maundKg || 40;
    const totalKg = e.weightGrams / 1000;
    const m = Math.floor(totalKg / mKg);
    const kg = Number((totalKg % mKg).toFixed(2));
    return m > 0 ? `${m.toLocaleString()} Man ${kg} Kg` : `${kg} Kg`;
  };

  const formatBalanceLabel = (balPaisa: number) => {
    if (balPaisa > 0) return `${formatPaisa(balPaisa)} · To Receive (Lena)`;
    if (balPaisa < 0) return `${formatPaisa(Math.abs(balPaisa))} · To Pay (Dena)`;
    return 'Rs 0 · Settled';
  };

  return (
    <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
      {!selectedParty ? (
        <View style={{ gap: 12 }}>
          {/* Khata Overall Summary (Interactive Filter Buttons) */}
          <View style={styles.summaryRow}>
            <Card
              onPress={() => setBalanceFilter((prev) => (prev === 'lena' ? 'all' : 'lena'))}
              style={[
                styles.summaryCard,
                balanceFilter === 'lena' && { borderColor: theme.success, borderWidth: 2, backgroundColor: theme.success + '0D' },
              ]}
            >
              <Text style={{ fontSize: 11, fontWeight: '700', color: theme.textSecondary }}>TOTAL RECEIVABLES (LENA)</Text>
              <Text style={{ fontSize: 17, fontWeight: '800', color: theme.success, marginTop: 4 }}>
                {formatPaisa(khataTotals.totalLenaPaisa)}
              </Text>
              <Text style={{ fontSize: 10, fontWeight: '700', color: theme.success, marginTop: 3 }}>
                {khataTotals.lenaCount} لوگ · {balanceFilter === 'lena' ? 'Showing Lena ✓' : 'Tap to view'}
              </Text>
            </Card>
            <Card
              onPress={() => setBalanceFilter((prev) => (prev === 'dena' ? 'all' : 'dena'))}
              style={[
                styles.summaryCard,
                balanceFilter === 'dena' && { borderColor: theme.danger, borderWidth: 2, backgroundColor: theme.danger + '0D' },
              ]}
            >
              <Text style={{ fontSize: 11, fontWeight: '700', color: theme.textSecondary }}>TOTAL PAYABLES (DENA)</Text>
              <Text style={{ fontSize: 17, fontWeight: '800', color: theme.danger, marginTop: 4 }}>
                {formatPaisa(khataTotals.totalDenaPaisa)}
              </Text>
              <Text style={{ fontSize: 10, fontWeight: '700', color: theme.danger, marginTop: 3 }}>
                {khataTotals.denaCount} لوگ · {balanceFilter === 'dena' ? 'Showing Dena ✓' : 'Tap to view'}
              </Text>
            </Card>
            <Card
              onPress={() => {
                setBalanceFilter('all');
                setRoleFilter('all');
                setUnpaidOnly(false);
              }}
              style={[
                styles.summaryCard,
                balanceFilter === 'all' && roleFilter === 'all' && !unpaidOnly && { borderColor: theme.primary, borderWidth: 2 },
              ]}
            >
              <Text style={{ fontSize: 11, fontWeight: '700', color: theme.textSecondary }}>ACTIVE ACCOUNTS</Text>
              <Text style={{ fontSize: 17, fontWeight: '800', color: theme.text, marginTop: 4 }}>
                {parties.length}
              </Text>
              <Text style={{ fontSize: 10, fontWeight: '700', color: theme.textSecondary, marginTop: 3 }}>
                {balanceFilter === 'all' ? 'Showing All ✓' : 'Tap to show all'}
              </Text>
            </Card>
          </View>

          <Card style={styles.card}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4, gap: 10, flexWrap: 'wrap' }}>
              <Text style={[styles.sectionTitle, { color: theme.text, marginBottom: 0 }]}>
                Khata Accounts (زمیندار · کسٹمر · آڑھتی)
              </Text>
              <Button title="+ New Account" size="small" onPress={() => setNewAcctOpen(true)} />
            </View>
            <Text style={{ fontSize: 12, color: theme.textSecondary, marginBottom: 10 }}>
              کسی بھی نام پر کلک کر کے اس کا مکمل کھاتہ، پیشگی اور اردو پرچی دیکھیں۔
            </Text>
            <TextInput
              style={[styles.searchInput, { color: theme.text, borderColor: theme.border, backgroundColor: theme.background }]}
              placeholder="Search Khata by name (e.g. Ali), phone, village, or account #..."
              placeholderTextColor={theme.textMuted}
              value={searchQuery}
              onChangeText={setSearchQuery}
            />
            <View style={styles.filterRow}>
              {([
                ['all', 'All'],
                ['farmer', 'Zamindar'],
                ['buyer', 'Customer'],
                ['aarhti', 'Aarhtiya'],
              ] as const).map(([r, label]) => (
                <TouchableOpacity
                  key={r}
                  onPress={() => setRoleFilter(r)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: roleFilter === r ? theme.primary : theme.background,
                      borderColor: roleFilter === r ? theme.primary : theme.border,
                    },
                  ]}
                >
                  <Text style={{ color: roleFilter === r ? '#FFF' : theme.text, fontWeight: '700', fontSize: 11 }}>
                    {label}
                  </Text>
                </TouchableOpacity>
              ))}
              <TouchableOpacity
                onPress={() => setUnpaidOnly(!unpaidOnly)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: unpaidOnly ? theme.accent : theme.background,
                    borderColor: unpaidOnly ? theme.accent : theme.border,
                  },
                ]}
              >
                <Text style={{ color: unpaidOnly ? '#1A1A1A' : theme.text, fontWeight: '700', fontSize: 11 }}>
                  UNPAID ONLY
                </Text>
              </TouchableOpacity>
            </View>
          </Card>

          {loading ? (
            <ActivityIndicator size="large" color={theme.primary} style={{ marginTop: 30 }} />
          ) : filteredParties.length === 0 ? (
            <Card style={styles.emptyCard}>
              <Text style={{ fontWeight: '800', color: theme.text }}>No Matching Accounts</Text>
            </Card>
          ) : (
            filteredParties.map((p) => (
              <Card
                key={p.id}
                onPress={() => {
                  selectedPartyIdRef.current = p.id;
                  setSelectedParty(p);
                }}
                style={styles.partyRow}
              >
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <Text style={{ fontSize: 15, fontWeight: '800', color: theme.text }}>
                        {p.name}
                      </Text>
                      <Text style={{ fontSize: 11, fontWeight: '700', color: theme.accent }}>({p.accountNumber})</Text>
                      <View style={{ backgroundColor: theme.background, borderColor: theme.border, borderWidth: 1, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1 }}>
                        <Text style={{ fontSize: 10, fontWeight: '700', color: theme.textSecondary }}>
                          {p.role === 'farmer' ? 'ZAMINDAR (زمیندار)' : p.role === 'buyer' ? 'CUSTOMER (کسٹمر)' : p.role === 'aarhti' ? 'AARHTIYA (آڑھتی)' : 'BOTH'}
                        </Text>
                      </View>
                    </View>
                    <Text style={{ fontSize: 12, color: theme.textSecondary, marginTop: 3 }}>
                      {p.phone || 'No phone'} {p.village ? `· ${p.village}` : ''}
                    </Text>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text
                        style={{
                          fontSize: 15,
                          fontWeight: '800',
                          color: p.balancePaisa > 0 ? theme.success : p.balancePaisa < 0 ? theme.danger : theme.textMuted,
                        }}
                      >
                        {formatPaisa(Math.abs(p.balancePaisa))}
                      </Text>
                      <Text style={{ fontSize: 10, fontWeight: '700', color: p.balancePaisa > 0 ? theme.success : p.balancePaisa < 0 ? theme.danger : theme.textMuted }}>
                        {p.balancePaisa > 0 ? 'Lena / Peshgi (لینا)' : p.balancePaisa < 0 ? 'Dena (دینا)' : 'Settled (صاف)'}
                      </Text>
                    </View>
                    <View style={{ backgroundColor: theme.primary + '14', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 5, flexDirection: 'row', alignItems: 'center', gap: 2 }}>
                      <Text style={{ fontSize: 11, fontWeight: '700', color: theme.primary }}>Khata</Text>
                      <Ionicons name="chevron-forward" size={14} color={theme.primary} />
                    </View>
                  </View>
                </Card>
            ))
          )}
        </View>
      ) : (
        <View style={{ gap: 14 }}>
          {/* Party Profile Header */}
          <Card style={styles.card}>
            <View style={styles.profileTop}>
              <TouchableOpacity
                onPress={() => {
                  didAutoOpenInitialRef.current = true;
                  selectedPartyIdRef.current = null;
                  setSelectedParty(null);
                  loadParties();
                }}
                style={styles.backBtn}
              >
                <Ionicons name="arrow-back" size={20} color={theme.text} />
              </TouchableOpacity>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 18, fontWeight: '800', color: theme.text }}>
                  {selectedParty.name} ({selectedParty.accountNumber})
                </Text>
                <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                  {selectedParty.phone} {selectedParty.village ? `· ${selectedParty.village}` : ''} · {selectedParty.role.toUpperCase()}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={{ fontSize: 11, color: theme.textMuted }}>Current Balance</Text>
                <Text
                  style={{
                    fontSize: 16,
                    fontWeight: '800',
                    color: selectedParty.balancePaisa > 0 ? theme.success : selectedParty.balancePaisa < 0 ? theme.danger : theme.text,
                  }}
                >
                  {formatBalanceLabel(selectedParty.balancePaisa)}
                </Text>
              </View>
            </View>

            <View style={styles.actionRow}>
              <Button
                title="+ Peshgi / Advance"
                size="small"
                onPress={() => {
                  setPayDirection('advance_peshgi');
                  setPayModalOpen(true);
                }}
              />
              <Button
                title="Payment (Wasooli / Adaigi)"
                size="small"
                variant="outline"
                onPress={() => {
                  setPayDirection(selectedParty.balancePaisa < 0 ? 'paid' : 'received');
                  setPayModalOpen(true);
                }}
              />
              {onExportPartyPdf && (
                <Button title="Download" size="small" variant="outline" onPress={() => onExportPartyPdf(selectedParty, entries)} />
              )}
              {onSharePartyWhatsApp && (
                <Button title="WhatsApp" size="small" variant="outline" onPress={() => onSharePartyWhatsApp(selectedParty, entries)} />
              )}
              {onPrintPartyStatement && (
                <Button title="Print (اردو پرنٹ)" size="small" variant="outline" onPress={() => onPrintPartyStatement(selectedParty, entries)} />
              )}
            </View>
          </Card>

          {/* Personalized Account Summary (Interactive Filter Buttons) */}
          <View style={styles.summaryRow}>
            <Card
              onPress={() => setEntryTypeFilter((prev) => (prev === 'payment' ? 'all' : 'payment'))}
              style={[
                styles.summaryCard,
                entryTypeFilter === 'payment' && { borderColor: theme.danger, borderWidth: 2 },
              ]}
            >
              <Text style={{ fontSize: 11, fontWeight: '700', color: theme.textSecondary }}>NAAM / CASH & PESHGI (نام)</Text>
              <Text style={{ fontSize: 17, fontWeight: '800', color: theme.danger, marginTop: 4 }}>
                {formatPaisa(summaryTotals.totalDebitPaisa)}
              </Text>
              <Text style={{ fontSize: 10, fontWeight: '700', color: theme.textMuted, marginTop: 2 }}>Tap to filter payments</Text>
            </Card>
            <Card
              onPress={() => setEntryTypeFilter((prev) => (prev === 'settlement' ? 'all' : 'settlement'))}
              style={[
                styles.summaryCard,
                entryTypeFilter === 'settlement' && { borderColor: theme.success, borderWidth: 2 },
              ]}
            >
              <Text style={{ fontSize: 11, fontWeight: '700', color: theme.textSecondary }}>JAMA / MAAL & WASOOLI (جمع)</Text>
              <Text style={{ fontSize: 17, fontWeight: '800', color: theme.success, marginTop: 4 }}>
                {formatPaisa(summaryTotals.totalCreditPaisa)}
              </Text>
              <Text style={{ fontSize: 10, fontWeight: '700', color: theme.textMuted, marginTop: 2 }}>Tap to filter stock/maal</Text>
            </Card>
            <Card
              onPress={() => setEntryTypeFilter('all')}
              style={[
                styles.summaryCard,
                entryTypeFilter === 'all' && { borderColor: theme.primary, borderWidth: 2 },
              ]}
            >
              <Text style={{ fontSize: 11, fontWeight: '700', color: theme.textSecondary }}>NET KHATA BALANCE (صافی کھاتہ)</Text>
              <Text
                style={{
                  fontSize: 17,
                  fontWeight: '800',
                  color: selectedParty.balancePaisa > 0 ? theme.success : selectedParty.balancePaisa < 0 ? theme.danger : theme.text,
                  marginTop: 4,
                }}
              >
                {formatBalanceLabel(selectedParty.balancePaisa)}
              </Text>
              <Text style={{ fontSize: 10, fontWeight: '700', color: theme.textMuted, marginTop: 2 }}>Tap to show all</Text>
            </Card>
          </View>

          {/* Filters */}
          <Card style={styles.card}>
            <View style={[styles.twoCol, { flexWrap: 'wrap' }]}>
              <View style={{ flex: 1, minWidth: 130 }}>
                <Input label="From Date" value={fromDate} onChangeText={setFromDate} placeholder="YYYY-MM-DD" />
              </View>
              <View style={{ flex: 1, minWidth: 130 }}>
                <Input label="To Date" value={toDate} onChangeText={setToDate} placeholder="YYYY-MM-DD" />
              </View>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={styles.filterRow}>
                {([
                  ['all', 'All (سب)'],
                  ['sale', 'Sale (فروخت)'],
                  ['settlement', 'Maal / Stock (مال)'],
                  ['payment', 'Payment (ادائیگی)'],
                  ['advance', 'Peshgi (پیشگی)'],
                  ['manual', 'Manual'],
                  ['reversal', 'Reversal'],
                ] as const).map(([et, etLabel]) => (
                  <TouchableOpacity
                    key={et}
                    onPress={() => setEntryTypeFilter(et)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: entryTypeFilter === et ? theme.primary : theme.background,
                        borderColor: entryTypeFilter === et ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <Text style={{ color: entryTypeFilter === et ? '#FFF' : theme.text, fontWeight: '700', fontSize: 11 }}>
                      {etLabel}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </ScrollView>
          </Card>

          {/* Running Khata Table */}
          <Card style={styles.card}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>Khata Ledger ({entries.length})</Text>
            {entries.length === 0 ? (
              <Text style={{ color: theme.textSecondary, fontSize: 13 }}>No entries match these filters.</Text>
            ) : isDesktop ? (
              <View>
                <View style={[styles.tableHeader, { borderBottomColor: theme.border, backgroundColor: theme.background }]}>
                  <Text style={[styles.th, { flex: 1.1, color: theme.textSecondary }]}>Date / Slip</Text>
                  <Text style={[styles.th, { flex: 2.2, color: theme.textSecondary }]}>Jins / Name (نام و جنس)</Text>
                  <Text style={[styles.th, { flex: 1.2, color: theme.textSecondary }]}>Weight (وزن)</Text>
                  <Text style={[styles.th, { flex: 1, textAlign: 'right', color: theme.textSecondary }]}>Naam (نام)</Text>
                  <Text style={[styles.th, { flex: 1, textAlign: 'right', color: theme.textSecondary }]}>Jama (جمع)</Text>
                  <Text style={[styles.th, { flex: 1.2, textAlign: 'right', color: theme.textSecondary }]}>Balance (بقایا)</Text>
                  <Text style={[styles.th, { flex: 0.7, textAlign: 'right', color: theme.textSecondary }]}>Action</Text>
                </View>
                {entries.slice().reverse().map((e) => (
                  <View key={e.id} style={[styles.tableRow, { borderBottomColor: theme.border }]}>
                    <View style={{ flex: 1.1 }}>
                      <Text style={{ fontSize: 12, fontWeight: '700', color: theme.text }}>{e.entryDate}</Text>
                      <Text style={{ fontSize: 11, fontWeight: '800', color: theme.accent }}>{e.entryNumber}</Text>
                    </View>
                    <View style={{ flex: 2.2, paddingRight: 8 }}>
                      <Text style={{ fontSize: 13, fontWeight: '700', color: theme.text }}>{formatShortDesc(e)}</Text>
                      {e.reversedAt ? (
                        <Text style={{ fontSize: 11, color: theme.danger, marginTop: 2 }}>
                          Reversed ({e.reversalReason})
                        </Text>
                      ) : null}
                    </View>
                    <View style={{ flex: 1.2 }}>
                      {e.weightGrams > 0 ? (
                        <View>
                          <Text style={{ fontSize: 12, fontWeight: '700', color: theme.text }}>{formatShortWeight(e)}</Text>
                          <Text style={{ fontSize: 11, color: theme.textSecondary }}>@ {formatPaisa(e.ratePaisa)}/{e.rateUnit === 'maund' ? 'Man' : 'Kg'}</Text>
                        </View>
                      ) : (
                        <Text style={{ fontSize: 12, color: theme.textMuted }}>-</Text>
                      )}
                    </View>
                    <Text style={{ flex: 1, textAlign: 'right', fontSize: 12, fontWeight: '800', color: e.debitPaisa > 0 ? theme.danger : theme.textMuted }}>
                      {e.debitPaisa > 0 ? formatPaisa(e.debitPaisa) : '-'}
                    </Text>
                    <Text style={{ flex: 1, textAlign: 'right', fontSize: 12, fontWeight: '800', color: e.creditPaisa > 0 ? theme.success : theme.textMuted }}>
                      {e.creditPaisa > 0 ? formatPaisa(e.creditPaisa) : '-'}
                    </Text>
                    <View style={{ flex: 1.2, alignItems: 'flex-end' }}>
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: '800',
                          color: e.runningBalancePaisa > 0 ? theme.success : e.runningBalancePaisa < 0 ? theme.danger : theme.textMuted,
                        }}
                      >
                        {formatPaisa(Math.abs(e.runningBalancePaisa))}
                      </Text>
                      <Text style={{ fontSize: 10, fontWeight: '700', color: e.runningBalancePaisa > 0 ? theme.success : e.runningBalancePaisa < 0 ? theme.danger : theme.textMuted }}>
                        {e.runningBalancePaisa > 0 ? 'Lena (لینا)' : e.runningBalancePaisa < 0 ? 'Dena (دینا)' : 'Settled'}
                      </Text>
                    </View>
                    <View style={{ flex: 0.7, alignItems: 'flex-end' }}>
                      {!e.reversedAt && e.isReversal === 0 && (
                        <TouchableOpacity
                          onPress={() => {
                            setReverseEntryTarget(e);
                            setReverseReason('');
                          }}
                        >
                          <Text style={{ fontSize: 11, fontWeight: '700', color: theme.warning }}>Reverse</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                ))}
              </View>
            ) : (
              entries.slice().reverse().map((e) => (
                <View key={e.id} style={[styles.entryRow, { borderBottomColor: theme.border }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 11, fontWeight: '800', color: theme.accent }}>
                      {e.entryNumber} · {e.entryDate} · {e.entryType.toUpperCase()}
                    </Text>
                    <Text style={{ fontSize: 13, fontWeight: '700', color: theme.text, marginTop: 2 }}>
                      {e.description}
                    </Text>
                    {e.weightGrams > 0 && (
                      <Text style={{ fontSize: 11, color: theme.textSecondary }}>
                        {e.productName} ({e.gradeName}) · {formatWeight(e.weightGrams, e.maundKgSnapshot)} @ {formatPaisa(e.ratePaisa)}/{e.rateUnit}
                      </Text>
                    )}
                    {e.reversedAt ? (
                      <Text style={{ fontSize: 11, color: theme.danger, marginTop: 2 }}>
                        Reversed by {e.reversedBy} ({e.reversalReason})
                      </Text>
                    ) : null}
                  </View>

                  <View style={{ alignItems: 'flex-end', marginLeft: 10 }}>
                    {e.debitPaisa > 0 && (
                      <Text style={{ fontSize: 12, fontWeight: '800', color: theme.danger }}>
                        Naam: {formatPaisa(e.debitPaisa)}
                      </Text>
                    )}
                    {e.creditPaisa > 0 && (
                      <Text style={{ fontSize: 12, fontWeight: '800', color: theme.success }}>
                        Jama: {formatPaisa(e.creditPaisa)}
                      </Text>
                    )}
                    <Text style={{ fontSize: 11, fontWeight: '700', color: theme.text, marginTop: 2 }}>
                      Bal: {formatBalanceLabel(e.runningBalancePaisa)}
                    </Text>
                    {!e.reversedAt && e.isReversal === 0 && (
                      <TouchableOpacity
                        onPress={() => {
                          setReverseEntryTarget(e);
                          setReverseReason('');
                        }}
                        style={{ marginTop: 4 }}
                      >
                        <Text style={{ fontSize: 11, fontWeight: '700', color: theme.warning }}>Reverse</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
              ))
            )}
          </Card>

          {/* Party Lots (if supplier/farmer) */}
          {partyLots.length > 0 && (
            <Card style={styles.card}>
              <Text style={[styles.sectionTitle, { color: theme.text }]}>Consignment / Supply Lots</Text>
              {partyLots.map((l) => (
                <View key={l.id} style={[styles.entryRow, { borderBottomColor: theme.border }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontWeight: '800', color: theme.text, fontSize: 13 }}>
                      {l.slipNumber} · {l.productName} (Grade {l.gradeName})
                    </Text>
                    <Text style={{ fontSize: 11, color: theme.textSecondary }}>
                      {l.lotDate} · Net In: {formatWeight(l.netGrams, maundKg)}
                    </Text>
                  </View>
                  <Text style={{ fontWeight: '800', color: l.remainingGrams > 0 ? theme.primary : theme.textMuted, fontSize: 12 }}>
                    Rem: {formatWeight(l.remainingGrams, maundKg)}
                  </Text>
                </View>
              ))}
            </Card>
          )}
        </View>
      )}

      {/* Full-Screen Payment / Advance Modal */}
      <Modal visible={payModalOpen} transparent={false} animationType="slide" onRequestClose={() => setPayModalOpen(false)}>
        <View style={[styles.modalOverlay, { backgroundColor: theme.background }]}>
          <Card style={[styles.modalBox, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
            <View style={[styles.fullModalHeader, { borderBottomColor: theme.border }]}>
              <Text style={[styles.sectionTitle, { color: theme.text, marginBottom: 0 }]}>Record Payment / Advance</Text>
              <TouchableOpacity onPress={() => setPayModalOpen(false)} style={{ padding: 6 }}><Ionicons name="close" size={24} color={theme.text} /></TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={{ paddingVertical: 16 }}>
            <View style={styles.filterRow}>
              {(['received', 'paid', 'advance_peshgi'] as PaymentDirection[]).map((d) => (
                <TouchableOpacity
                  key={d}
                  onPress={() => setPayDirection(d)}
                  style={[
                    styles.chip,
                    {
                      flex: 1,
                      alignItems: 'center',
                      backgroundColor: payDirection === d ? theme.primary : theme.background,
                      borderColor: payDirection === d ? theme.primary : theme.border,
                    },
                  ]}
                >
                  <Text style={{ color: payDirection === d ? '#FFF' : theme.text, fontWeight: '700', fontSize: 11 }}>
                    {d === 'received' ? 'Received (وصولی)' : d === 'paid' ? 'Paid (ادائیگی)' : 'Peshgi / Advance (پیشگی)'}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            {payDirection === 'advance_peshgi' && (
              <View style={{ backgroundColor: '#ECFDF5', borderColor: '#10B981', borderWidth: 1, borderRadius: 10, padding: 10, marginBottom: 12 }}>
                <Text style={{ fontSize: 12, fontWeight: '700', color: '#065F46' }}>
                  Peshgi / Advance (پیشگی): Cash given to Zamindar in advance. It will automatically be deducted when they bring wheat/grain in Buy / Add Stock.
                </Text>
              </View>
            )}
            <Input label="Date (YYYY-MM-DD)" value={payDate} onChangeText={setPayDate} />
            <Input label="Amount (PKR)" value={payAmount} onChangeText={setPayAmount} keyboardType="numeric" placeholder="20000" />
            {selectedParty && selectedParty.balancePaisa !== 0 && payDirection !== 'advance_peshgi' && (
              <TouchableOpacity
                onPress={() => setPayAmount(String(Math.round(Math.abs(selectedParty.balancePaisa) / 100)))}
                style={{
                  alignSelf: 'flex-start',
                  backgroundColor: theme.primary + '15',
                  borderColor: theme.primary,
                  borderWidth: 1,
                  borderRadius: 8,
                  paddingHorizontal: 10,
                  paddingVertical: 5,
                  marginBottom: 10,
                }}
              >
                <Text style={{ fontSize: 11, fontWeight: '800', color: theme.primary }}>
                  Fill Full Balance ({formatPaisa(Math.abs(selectedParty.balancePaisa))})
                </Text>
              </TouchableOpacity>
            )}
            <View style={styles.filterRow}>
              {(['cash', 'bank', 'cheque', 'mobile_wallet'] as CommissionPaymentMethod[]).map((pm) => (
                <TouchableOpacity
                  key={pm}
                  onPress={() => setPayMethod(pm)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: payMethod === pm ? theme.primary : theme.background,
                      borderColor: payMethod === pm ? theme.primary : theme.border,
                    },
                  ]}
                >
                  <Text style={{ color: payMethod === pm ? '#FFF' : theme.text, fontWeight: '700', fontSize: 10 }}>
                    {pm.replace('_', ' ').toUpperCase()}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <Input label="Notes" value={payNotes} onChangeText={setPayNotes} placeholder="Optional notes" />
              {/* Full-Screen New Account Modal */}
      <Modal visible={newAcctOpen} transparent={false} animationType="slide" onRequestClose={() => setNewAcctOpen(false)}>
        <View style={[styles.modalOverlay, { backgroundColor: theme.background }]}>
          <Card style={[styles.modalBox, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
            <View style={[styles.fullModalHeader, { borderBottomColor: theme.border }]}>
              <Text style={[styles.sectionTitle, { color: theme.text, marginBottom: 0 }]}>New Khata Account</Text>
              <TouchableOpacity onPress={() => setNewAcctOpen(false)} style={{ padding: 6 }}><Ionicons name="close" size={24} color={theme.text} /></TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={{ paddingVertical: 16 }}>
              <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textSecondary, marginBottom: 6 }}>Account Type</Text>
              <View style={styles.filterRow}>
                {([
                  ['farmer', 'Zamindar (زمیندار)'],
                  ['buyer', 'Customer (عام کسٹمر)'],
                  ['aarhti', 'Aarhtiya (آڑھتی)'],
                  ['both', 'Both'],
                ] as const).map(([r, label]) => (
                  <TouchableOpacity
                    key={r}
                    onPress={() => setNewAcctRole(r)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: newAcctRole === r ? theme.primary : theme.background,
                        borderColor: newAcctRole === r ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <Text style={{ color: newAcctRole === r ? '#FFF' : theme.text, fontWeight: '700', fontSize: 12 }}>{label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Input label="Full Name *" value={newAcctName} onChangeText={setNewAcctName} placeholder="e.g. Haji Ali Muhammad" />
              <Input label="Phone" value={newAcctPhone} onChangeText={setNewAcctPhone} keyboardType="phone-pad" placeholder="0300-1234567" />
              <Input label="Village / Mandi" value={newAcctVillage} onChangeText={setNewAcctVillage} placeholder="e.g. Chak 45 / Ghalla Mandi" />
              <View style={styles.twoCol}>
                <View style={{ flex: 1 }}>
                  <Input label="Opening Balance (PKR)" value={newAcctOpenBal} onChangeText={setNewAcctOpenBal} keyboardType="numeric" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textSecondary, marginBottom: 6 }}>Balance Type</Text>
                  <View style={styles.filterRow}>
                    {(['lena', 'dena'] as const).map((d) => (
                      <TouchableOpacity
                        key={d}
                        onPress={() => setNewAcctDir(d)}
                        style={[
                          styles.chip,
                          {
                            flex: 1,
                            alignItems: 'center',
                            backgroundColor: newAcctDir === d ? theme.primary : theme.background,
                            borderColor: newAcctDir === d ? theme.primary : theme.border,
                          },
                        ]}
                      >
                        <Text style={{ color: newAcctDir === d ? '#FFF' : theme.text, fontWeight: '700', fontSize: 12 }}>
                          {d === 'lena' ? 'Lena' : 'Dena'}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              </View>
            </ScrollView>
            <View style={styles.modalFooter}>
              <Button title="Cancel" variant="outline" onPress={() => setNewAcctOpen(false)} style={{ flex: 1 }} />
              <Button title="Create Khata" onPress={handleSaveNewAccount} style={{ flex: 1 }} />
            </View>
          </Card>
        </View>
      </Modal>
    </ScrollView>
            <View style={styles.modalFooter}>
              <Button title="Cancel" variant="outline" onPress={() => setPayModalOpen(false)} style={{ flex: 1 }} />
              <Button title="Save Payment" onPress={handleRecordPayment} style={{ flex: 1 }} />
            </View>
          </Card>
        </View>
      </Modal>

      {/* Full-Screen Manual Entry Modal */}
      <Modal visible={manualModalOpen} transparent={false} animationType="slide" onRequestClose={() => setManualModalOpen(false)}>
        <View style={[styles.modalOverlay, { backgroundColor: theme.background }]}>
          <Card style={[styles.modalBox, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
            <View style={[styles.fullModalHeader, { borderBottomColor: theme.border }]}>
              <Text style={[styles.sectionTitle, { color: theme.text, marginBottom: 0 }]}>Manual Khata Entry</Text>
              <TouchableOpacity onPress={() => setManualModalOpen(false)} style={{ padding: 6 }}><Ionicons name="close" size={24} color={theme.text} /></TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={{ paddingVertical: 16 }}>
            <View style={styles.filterRow}>
              {(['debit', 'credit'] as const).map((t) => (
                <TouchableOpacity
                  key={t}
                  onPress={() => setManualType(t)}
                  style={[
                    styles.chip,
                    {
                      flex: 1,
                      alignItems: 'center',
                      backgroundColor: manualType === t ? theme.primary : theme.background,
                      borderColor: manualType === t ? theme.primary : theme.border,
                    },
                  ]}
                >
                  <Text style={{ color: manualType === t ? '#FFF' : theme.text, fontWeight: '700', fontSize: 12 }}>
                    {t === 'debit' ? 'Debit (Naam)' : 'Credit (Jama)'}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <Input label="Date (YYYY-MM-DD)" value={manualDate} onChangeText={setManualDate} />
            <Input label="Amount (PKR)" value={manualAmount} onChangeText={setManualAmount} keyboardType="numeric" />
            <Input label="Description" value={manualDesc} onChangeText={setManualDesc} placeholder="Reason / details" />
            </ScrollView>
            <View style={styles.modalFooter}>
              <Button title="Cancel" variant="outline" onPress={() => setManualModalOpen(false)} style={{ flex: 1 }} />
              <Button title="Post Entry" onPress={handleManualEntry} style={{ flex: 1 }} />
            </View>
          </Card>
        </View>
      </Modal>

      {/* Full-Screen Reversal Modal */}
      <Modal visible={!!reverseEntryTarget} transparent={false} animationType="slide" onRequestClose={() => setReverseEntryTarget(null)}>
        <View style={[styles.modalOverlay, { backgroundColor: theme.background }]}>
          <Card style={[styles.modalBox, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
            <View style={[styles.fullModalHeader, { borderBottomColor: theme.border }]}>
              <Text style={[styles.sectionTitle, { color: theme.text, marginBottom: 0 }]}>Reverse {reverseEntryTarget?.entryNumber}</Text>
              <TouchableOpacity onPress={() => setReverseEntryTarget(null)} style={{ padding: 6 }}><Ionicons name="close" size={24} color={theme.text} /></TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={{ paddingVertical: 16 }}>
              <Text style={{ fontSize: 13, color: theme.textSecondary, marginBottom: 12 }}>
                Original entries are never deleted. A compensating reversal entry will be posted with an audit trail.
              </Text>
              <Input label="Reversal Reason (Required)" value={reverseReason} onChangeText={setReverseReason} placeholder="e.g. Wrong weight entered" />
            </ScrollView>
            <View style={styles.modalFooter}>
              <Button title="Cancel" variant="outline" onPress={() => setReverseEntryTarget(null)} style={{ flex: 1 }} />
              <Button title="Confirm Reversal" onPress={handleConfirmReverse} style={{ flex: 1 }} />
            </View>
          </Card>
        </View>
      </Modal>
      {/* Full-Screen New Account Modal */}
      <Modal visible={newAcctOpen} transparent={false} animationType="slide" onRequestClose={() => setNewAcctOpen(false)}>
        <View style={[styles.modalOverlay, { backgroundColor: theme.background }]}>
          <Card style={[styles.modalBox, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
            <View style={[styles.fullModalHeader, { borderBottomColor: theme.border }]}>
              <Text style={[styles.sectionTitle, { color: theme.text, marginBottom: 0 }]}>New Khata Account</Text>
              <TouchableOpacity onPress={() => setNewAcctOpen(false)} style={{ padding: 6 }}><Ionicons name="close" size={24} color={theme.text} /></TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={{ paddingVertical: 16 }}>
              <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textSecondary, marginBottom: 6 }}>Account Type</Text>
              <View style={styles.filterRow}>
                {([
                  ['farmer', 'Zamindar (زمیندار)'],
                  ['buyer', 'Customer (عام کسٹمر)'],
                  ['aarhti', 'Aarhtiya (آڑھتی)'],
                  ['both', 'Both'],
                ] as const).map(([r, label]) => (
                  <TouchableOpacity
                    key={r}
                    onPress={() => setNewAcctRole(r)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: newAcctRole === r ? theme.primary : theme.background,
                        borderColor: newAcctRole === r ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <Text style={{ color: newAcctRole === r ? '#FFF' : theme.text, fontWeight: '700', fontSize: 12 }}>{label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Input label="Full Name *" value={newAcctName} onChangeText={setNewAcctName} placeholder="e.g. Haji Ali Muhammad" />
              <Input label="Phone" value={newAcctPhone} onChangeText={setNewAcctPhone} keyboardType="phone-pad" placeholder="0300-1234567" />
              <Input label="Village / Mandi" value={newAcctVillage} onChangeText={setNewAcctVillage} placeholder="e.g. Chak 45 / Ghalla Mandi" />
              <View style={styles.twoCol}>
                <View style={{ flex: 1 }}>
                  <Input label="Opening Balance (PKR)" value={newAcctOpenBal} onChangeText={setNewAcctOpenBal} keyboardType="numeric" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textSecondary, marginBottom: 6 }}>Balance Type</Text>
                  <View style={styles.filterRow}>
                    {(['lena', 'dena'] as const).map((d) => (
                      <TouchableOpacity
                        key={d}
                        onPress={() => setNewAcctDir(d)}
                        style={[
                          styles.chip,
                          {
                            flex: 1,
                            alignItems: 'center',
                            backgroundColor: newAcctDir === d ? theme.primary : theme.background,
                            borderColor: newAcctDir === d ? theme.primary : theme.border,
                          },
                        ]}
                      >
                        <Text style={{ color: newAcctDir === d ? '#FFF' : theme.text, fontWeight: '700', fontSize: 12 }}>
                          {d === 'lena' ? 'Lena' : 'Dena'}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              </View>
            </ScrollView>
            <View style={styles.modalFooter}>
              <Button title="Cancel" variant="outline" onPress={() => setNewAcctOpen(false)} style={{ flex: 1 }} />
              <Button title="Create Khata" onPress={handleSaveNewAccount} style={{ flex: 1 }} />
            </View>
          </Card>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  body: { padding: 16, paddingBottom: 40 },
  card: { padding: 16 },
  searchInput: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, fontSize: 13, marginBottom: 10 },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, borderWidth: 1 },
  emptyCard: { padding: 28, alignItems: 'center' },
  partyRow: { padding: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  profileTop: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  backBtn: { padding: 6 },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  twoCol: { flexDirection: 'row', gap: 10 },
  sectionTitle: { fontSize: 15, fontWeight: '800', marginBottom: 10 },
  entryRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 10, borderBottomWidth: 1 },
  summaryRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  summaryCard: { flex: 1, minWidth: 150, padding: 14 },
  tableHeader: { flexDirection: 'row', paddingVertical: 10, paddingHorizontal: 8, borderBottomWidth: 1, borderRadius: 6 },
  th: { fontSize: 11, fontWeight: '800', textTransform: 'uppercase' },
  tableRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, paddingHorizontal: 8, borderBottomWidth: 1 },
  modalOverlay: { flex: 1, padding: Platform.OS === 'web' ? 24 : 0, justifyContent: 'center', alignItems: 'center' },
  modalBox: { flex: 1, width: '100%', maxWidth: 880, borderRadius: Platform.OS === 'web' ? 20 : 0, padding: 20, paddingTop: Platform.OS === 'ios' ? 48 : 20 },
  fullModalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 12, borderBottomWidth: 1 },
  modalFooter: { flexDirection: 'row', gap: 10, marginTop: 14 },
});
