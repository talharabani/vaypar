import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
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
} from 'react-native';
import { useTheme } from '../../hooks/use-theme';
import * as commissionDb from '../../services/commissionDb';
import type {
  CommissionParty,
  CommissionPaymentMethod,
  PartyRole,
} from '../../services/commissionDb';
import { formatPaisa, toPaisa } from '../../services/commissionMath';
import { Button } from '../Button';
import { Card } from '../Card';
import { Input } from '../Input';

export function PayablesTab({
  businessId,
  createdBy,
  onOpenPaymentSlip,
}: {
  businessId: string;
  createdBy: string;
  onOpenPaymentSlip?: (paymentId: string) => void;
}) {
  const theme = useTheme();
  const [loading, setLoading] = useState(true);
  const [parties, setParties] = useState<CommissionParty[]>([]);
  const [searchQuery, setSearchQuery] = useState('');

  // Pay Now Modal
  const [payTarget, setPayTarget] = useState<CommissionParty | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<CommissionPaymentMethod>('cash');
  const [payDate, setPayDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [payNotes, setPayNotes] = useState('');

  // Add New Payable / Udhar Taken Modal
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newRole, setNewRole] = useState<PartyRole>('farmer');
  const [newAmount, setNewAmount] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newDate, setNewDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [newDueDate, setNewDueDate] = useState('');

  const loadPayables = useCallback(async () => {
    setLoading(true);
    try {
      const list = await commissionDb.getParties(businessId);
      setParties(list);
    } finally {
      setLoading(false);
    }
  }, [businessId]);

  useFocusEffect(
    useCallback(() => {
      loadPayables();
    }, [loadPayables])
  );

  const payableParties = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return parties
      .filter((p) => p.balancePaisa < 0)
      .filter((p) => {
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          (p.phone || '').toLowerCase().includes(q) ||
          (p.village || '').toLowerCase().includes(q) ||
          (p.accountNumber || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.balancePaisa - b.balancePaisa); // most negative (highest owed) first
  }, [parties, searchQuery]);

  const totalPayablePaisa = useMemo(() => {
    return parties
      .filter((p) => p.balancePaisa < 0)
      .reduce((sum, p) => sum + Math.abs(p.balancePaisa), 0);
  }, [parties]);

  const handlePayNow = async () => {
    if (!payTarget) return;
    const amt = parseFloat(payAmount || '0');
    if (isNaN(amt) || amt <= 0) {
      Alert.alert('Invalid Amount', 'Enter an amount greater than 0.');
      return;
    }
    try {
      const pmt = await commissionDb.recordPayment(businessId, {
        paymentDate: payDate,
        partyId: payTarget.id,
        direction: 'paid',
        amountPaisa: toPaisa(amt),
        paymentMethod: payMethod,
        notes: payNotes.trim() || `Payable settlement to ${payTarget.name}`,
        createdBy,
      });
      setPayTarget(null);
      setPayAmount('');
      setPayNotes('');
      await loadPayables();
      if (onOpenPaymentSlip) {
        onOpenPaymentSlip(pmt.id);
      } else {
        Alert.alert('Payment Recorded', `Paid ${formatPaisa(pmt.amountPaisa)} to ${payTarget.name}.`);
      }
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Failed to record payment.');
    }
  };

  const handleAddPayable = async () => {
    const cleanName = newName.trim();
    const amt = parseFloat(newAmount || '0');
    if (!cleanName || isNaN(amt) || amt <= 0) {
      Alert.alert('Required', 'Enter person name and payable amount.');
      return;
    }
    try {
      const cleanPhone = newPhone.trim();
      let party = parties.find(
        (p) =>
          (cleanPhone && p.phone === cleanPhone) ||
          p.name.toLowerCase() === cleanName.toLowerCase()
      );
      if (!party) {
        party = await commissionDb.upsertParty(businessId, {
          name: cleanName,
          phone: cleanPhone,
          role: newRole,
          openingBalancePaisa: 0,
        });
      }
      await commissionDb.addManualLedgerEntry(businessId, {
        partyId: party.id,
        entryDate: newDate,
        type: 'credit',
        amountPaisa: toPaisa(amt),
        description: `${newDesc.trim() || 'Payable / Udhar Taken'}${newDueDate.trim() ? ` · Due: ${newDueDate.trim()}` : ''}`,
        createdBy,
      });
      if (newDueDate.trim()) {
        await commissionDb.setPartyDueDate(businessId, party.id, newDueDate.trim());
      }
      setAddModalOpen(false);
      setNewName('');
      setNewPhone('');
      setNewAmount('');
      setNewDesc('');
      setNewDueDate('');
      await loadPayables();
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Could not add payable.');
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
      {/* Summary Header */}
      <Card style={[styles.summaryCard, { borderColor: theme.danger + '40' }]}>
        <View style={styles.summaryTop}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textSecondary }}>
              TOTAL PAYABLES (DENA / واجب الادا)
            </Text>
            <Text style={{ fontSize: 26, fontWeight: '900', color: theme.danger, marginTop: 4 }}>
              {formatPaisa(totalPayablePaisa)}
            </Text>
            <Text style={{ fontSize: 12, color: theme.textSecondary, marginTop: 2 }}>
              {payableParties.length} {payableParties.length === 1 ? 'person' : 'people'} to pay
            </Text>
          </View>
          <Button title="+ Add Payable / Udhar" size="small" onPress={() => setAddModalOpen(true)} />
        </View>
      </Card>

      {/* Search */}
      <Card style={styles.card}>
        <TextInput
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder="Search Zamindar / Supplier by name, phone, or account #..."
          placeholderTextColor={theme.textMuted}
          style={[styles.searchInput, { color: theme.text, borderColor: theme.border, backgroundColor: theme.background }]}
        />
      </Card>

      {/* Payables List */}
      {loading ? (
        <ActivityIndicator size="large" color={theme.primary} style={{ marginTop: 32 }} />
      ) : payableParties.length === 0 ? (
        <Card style={styles.emptyCard}>
          <Ionicons name="checkmark-circle-outline" size={40} color={theme.success} />
          <Text style={{ fontSize: 15, fontWeight: '800', color: theme.text, marginTop: 8 }}>
            No Pending Payables
          </Text>
          <Text style={{ fontSize: 12, color: theme.textSecondary, marginTop: 4, textAlign: 'center' }}>
            Whenever you buy stock on credit from a Zamindar or add a payable, it will appear here and in Khata.
          </Text>
        </Card>
      ) : (
        <View style={{ gap: 10 }}>
          {payableParties.map((p) => {
            const owedPaisa = Math.abs(p.balancePaisa);
            return (
              <Card key={p.id} style={styles.partyCard}>
                <View style={styles.partyRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 16, fontWeight: '800', color: theme.text }}>
                      {p.name}
                    </Text>
                    <Text style={{ fontSize: 12, color: theme.textSecondary, marginTop: 2 }}>
                      {p.accountNumber} · {p.role.toUpperCase()} {p.phone ? `· ${p.phone}` : ''} {p.village ? `· ${p.village}` : ''}
                    </Text>
                    {p.dueDate ? (() => {
                      const todayStr = new Date().toISOString().split('T')[0];
                      const isOverdue = p.dueDate <= todayStr;
                      return (
                        <View style={{
                          alignSelf: 'flex-start',
                          marginTop: 5,
                          paddingHorizontal: 8,
                          paddingVertical: 3,
                          borderRadius: 6,
                          backgroundColor: isOverdue ? theme.danger + '18' : theme.warning + '18',
                          borderWidth: 1,
                          borderColor: isOverdue ? theme.danger + '50' : theme.warning + '50',
                        }}>
                          <Text style={{ fontSize: 11, fontWeight: '800', color: isOverdue ? theme.danger : theme.warning }}>
                            Payment Due: {p.dueDate}{isOverdue ? ' (Due / Overdue)' : ''}
                          </Text>
                        </View>
                      );
                    })() : null}
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={{ fontSize: 11, fontWeight: '700', color: theme.textMuted }}>TO PAY (DENA)</Text>
                    <Text style={{ fontSize: 17, fontWeight: '900', color: theme.danger }}>
                      {formatPaisa(owedPaisa)}
                    </Text>
                  </View>
                </View>
                <View style={styles.actionRow}>
                  <Button
                    title="Pay Now"
                    size="small"
                    onPress={() => {
                      setPayTarget(p);
                      setPayAmount(String(Math.round(owedPaisa / 100)));
                      setPayMethod('cash');
                      setPayNotes('');
                    }}
                  />
                  <Button
                    title="Open Khata"
                    size="small"
                    variant="outline"
                    onPress={() => {
                      router.push(`/commission/khata?party=${encodeURIComponent(p.phone || p.name)}` as any);
                    }}
                  />
                </View>
              </Card>
            );
          })}
        </View>
      )}

      {/* Pay Now Modal */}
      <Modal visible={!!payTarget} transparent={false} animationType="slide" onRequestClose={() => setPayTarget(null)}>
        <View style={[styles.modalOverlay, { backgroundColor: theme.background }]}>
          <Card style={[styles.modalBox, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
            <View style={[styles.modalHeader, { borderBottomColor: theme.border }]}>
              <Text style={[styles.modalTitle, { color: theme.text }]}>Pay {payTarget?.name}</Text>
              <TouchableOpacity onPress={() => setPayTarget(null)} style={{ padding: 6 }}>
                <Ionicons name="close" size={24} color={theme.text} />
              </TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={{ paddingVertical: 16 }}>
              {payTarget && (
                <Text style={{ fontSize: 13, fontWeight: '700', color: theme.danger, marginBottom: 12 }}>
                  Total Dena: {formatPaisa(Math.abs(payTarget.balancePaisa))}
                </Text>
              )}
              <Input label="Date (YYYY-MM-DD)" value={payDate} onChangeText={setPayDate} />
              <Input label="Amount to Pay (PKR)" value={payAmount} onChangeText={setPayAmount} keyboardType="numeric" />
              <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textSecondary, marginBottom: 6 }}>Payment Method</Text>
              <View style={styles.filterRow}>
                {(['cash', 'bank', 'mobile_wallet', 'cheque'] as CommissionPaymentMethod[]).map((pm) => (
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
                    <Text style={{ color: payMethod === pm ? '#FFF' : theme.text, fontWeight: '700', fontSize: 11 }}>
                      {pm === 'mobile_wallet' ? 'JazzCash / EasyPaisa' : pm.toUpperCase()}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Input label="Notes" value={payNotes} onChangeText={setPayNotes} placeholder="Optional reference" />
            </ScrollView>
            <View style={styles.modalFooter}>
              <Button title="Cancel" variant="outline" onPress={() => setPayTarget(null)} style={{ flex: 1 }} />
              <Button title="Confirm Payment" onPress={handlePayNow} style={{ flex: 1 }} />
            </View>
          </Card>
        </View>
      </Modal>

      {/* Add New Payable Modal */}
      <Modal visible={addModalOpen} transparent={false} animationType="slide" onRequestClose={() => setAddModalOpen(false)}>
        <View style={[styles.modalOverlay, { backgroundColor: theme.background }]}>
          <Card style={[styles.modalBox, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
            <View style={[styles.modalHeader, { borderBottomColor: theme.border }]}>
              <Text style={[styles.modalTitle, { color: theme.text }]}>Add Payable / Udhar Taken</Text>
              <TouchableOpacity onPress={() => setAddModalOpen(false)} style={{ padding: 6 }}>
                <Ionicons name="close" size={24} color={theme.text} />
              </TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={{ paddingVertical: 16 }}>
              <View style={styles.filterRow}>
                {([
                  ['farmer', 'Zamindar (زمیندار)'],
                  ['aarhti', 'Aarhtiya (آڑھتی)'],
                  ['buyer', 'Supplier / Other'],
                ] as const).map(([r, lbl]) => (
                  <TouchableOpacity
                    key={r}
                    onPress={() => setNewRole(r)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: newRole === r ? theme.primary : theme.background,
                        borderColor: newRole === r ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <Text style={{ color: newRole === r ? '#FFF' : theme.text, fontWeight: '700', fontSize: 12 }}>{lbl}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Input label="Person / Supplier Name *" value={newName} onChangeText={setNewName} placeholder="e.g. Haji Akram" />
              <Input label="Phone" value={newPhone} onChangeText={setNewPhone} keyboardType="phone-pad" placeholder="0300-1234567" />
              <Input label="Date (YYYY-MM-DD)" value={newDate} onChangeText={setNewDate} />
              <Input label="Payment Due Date (ادائیگی کی تاریخ)" value={newDueDate} onChangeText={setNewDueDate} placeholder="YYYY-MM-DD (e.g. 2027-01-10)" />
              <Input label="Amount Owed / Dena (PKR) *" value={newAmount} onChangeText={setNewAmount} keyboardType="numeric" placeholder="50000" />
              <Input label="Reason / Details" value={newDesc} onChangeText={setNewDesc} placeholder="e.g. Wheat stock credit / Cash loan" />
            </ScrollView>
            <View style={styles.modalFooter}>
              <Button title="Cancel" variant="outline" onPress={() => setAddModalOpen(false)} style={{ flex: 1 }} />
              <Button title="Save Payable" onPress={handleAddPayable} style={{ flex: 1 }} />
            </View>
          </Card>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  body: { padding: 16, paddingBottom: 40, gap: 12 },
  summaryCard: { padding: 16, borderWidth: 1 },
  summaryTop: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  card: { padding: 14 },
  searchInput: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, fontSize: 13 },
  emptyCard: { padding: 28, alignItems: 'center' },
  partyCard: { padding: 14 },
  partyRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  actionRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, borderWidth: 1 },
  modalOverlay: { flex: 1, padding: Platform.OS === 'web' ? 24 : 0, justifyContent: 'center', alignItems: 'center' },
  modalBox: { flex: 1, width: '100%', maxWidth: 680, borderRadius: Platform.OS === 'web' ? 20 : 0, padding: 20, paddingTop: Platform.OS === 'ios' ? 48 : 20 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 12, borderBottomWidth: 1 },
  modalTitle: { fontSize: 18, fontWeight: '800' },
  modalFooter: { flexDirection: 'row', gap: 10, marginTop: 14 },
});
