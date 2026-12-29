import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { useTheme } from '../../hooks/use-theme';
import * as commissionDb from '../../services/commissionDb';
import type {
  CommissionLot,
  CommissionParty,
  CommissionPayment,
  CommissionSale,
  CommissionSettings,
} from '../../services/commissionDb';
import { formatPaisa, formatWeight } from '../../services/commissionMath';
import { Card } from '../Card';
import { Input } from '../Input';

type ReportView = 'overview' | 'stock' | 'sales' | 'cashbook' | 'receivables' | 'payables' | 'settlements';

export function ReportsTab({
  businessId,
  settings,
}: {
  businessId: string;
  settings: CommissionSettings;
}) {
  const theme = useTheme();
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

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [l, s, p, pt] = await Promise.all([
        commissionDb.getLots(businessId),
        commissionDb.getSales(businessId, 500),
        commissionDb.getPayments(businessId, 500),
        commissionDb.getParties(businessId),
      ]);
      setLots(l);
      setSales(s);
      setPayments(p);
      setParties(pt);
    } finally {
      setLoading(false);
    }
  }, [businessId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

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
        items.push({ date: s.saleDate, label: `Sale ${s.slipNumber} (${s.buyerName})`, inPaisa: s.paidAmountPaisa, outPaisa: 0 });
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
    return items.sort((a, b) => b.date.localeCompare(a.date));
  }, [sales, payments]);

  return (
    <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 14 }}>
        <View style={styles.pillRow}>
          {([
            ['overview', 'Overview'],
            ['stock', 'Stock by Lot'],
            ['sales', 'Daily Sales'],
            ['cashbook', 'Cash Book'],
            ['receivables', 'Receivables (Lena)'],
            ['payables', 'Payables (Dena)'],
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
        <View style={[styles.kpiGrid, isDesktop && styles.kpiGridDesktop]}>
          <Card style={[styles.kpiCard, isDesktop && styles.kpiHalf]}>
            <Text style={{ fontSize: 12, color: theme.textSecondary }}>Commission Income (Total)</Text>
            <Text style={{ fontSize: 22, fontWeight: '800', color: theme.primary, marginTop: 4 }}>
              {formatPaisa(totalCommissionIncome)}
            </Text>
          </Card>
          <Card style={[styles.kpiCard, isDesktop && styles.kpiHalf]}>
            <Text style={{ fontSize: 12, color: theme.textSecondary }}>Receivables (To Receive / Lena)</Text>
            <Text style={{ fontSize: 22, fontWeight: '800', color: theme.success, marginTop: 4 }}>
              {formatPaisa(totalReceivables)}
            </Text>
          </Card>
          <Card style={[styles.kpiCard, isDesktop && styles.kpiHalf]}>
            <Text style={{ fontSize: 12, color: theme.textSecondary }}>Payables (To Pay / Dena)</Text>
            <Text style={{ fontSize: 22, fontWeight: '800', color: theme.danger, marginTop: 4 }}>
              {formatPaisa(totalPayables)}
            </Text>
          </Card>
          <Card style={[styles.kpiCard, isDesktop && styles.kpiHalf]}>
            <Text style={{ fontSize: 12, color: theme.textSecondary }}>Active Stock Lots</Text>
            <Text style={{ fontSize: 22, fontWeight: '800', color: theme.text, marginTop: 4 }}>
              {lots.filter((l) => l.remainingGrams > 0).length} lots
            </Text>
          </Card>
        </View>
      ) : view === 'stock' ? (
        <Card style={styles.card}>
          <Text style={[styles.title, { color: theme.text }]}>Stock by Product, Grade & Lot</Text>
          {lots.map((l) => (
            <View key={l.id} style={[styles.row, { borderBottomColor: theme.border }]}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '800', color: theme.text }}>{l.slipNumber} · {l.productName} ({l.gradeName})</Text>
                <Text style={{ fontSize: 11, color: theme.textSecondary }}>{l.ownership.toUpperCase()} · {l.supplierName || 'Shop'}</Text>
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
                <Text style={{ fontWeight: '800', color: theme.text }}>{s.slipNumber} · {s.buyerName}</Text>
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
          <Text style={[styles.title, { color: theme.text }]}>
            {view === 'receivables' ? 'Receivables (To Receive / Lena)' : 'Payables (To Pay / Dena)'}
          </Text>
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
});
