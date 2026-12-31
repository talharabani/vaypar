import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { Modal, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../hooks/use-theme';
import * as commissionDb from '../../services/commissionDb';
import type {
  CommissionLedgerEntry,
  CommissionParty,
  CommissionPayment,
  CommissionSale,
  CommissionSaleCharge,
  CommissionSettings,
} from '../../services/commissionDb';
import { formatPaisa, formatWeight } from '../../services/commissionMath';
import {
  generateAarhatThermalSlipText,
  generateBuyerSaleSlipHTML,
  generateFarmerSettlementSlipHTML,
  generatePaymentSlipHTML,
  printA4Html,
  printThermalText,
  shareOrDownloadPdf,
  ShopPrintInfo,
} from '../../services/commissionPrinting';
import { Button } from '../Button';
import { Card } from '../Card';

export function SlipPreviewModal({
  visible,
  onClose,
  businessId,
  shop,
  settings,
  saleId,
  paymentId,
}: {
  visible: boolean;
  onClose: () => void;
  businessId: string;
  shop: ShopPrintInfo;
  settings: CommissionSettings;
  saleId?: string | null;
  paymentId?: string | null;
}) {
  const theme = useTheme();
  const [sale, setSale] = useState<CommissionSale | null>(null);
  const [charges, setCharges] = useState<CommissionSaleCharge[]>([]);
  const [payment, setPayment] = useState<CommissionPayment | null>(null);
  const [party, setParty] = useState<CommissionParty | null>(null);
  const [partyEntries, setPartyEntries] = useState<CommissionLedgerEntry[]>([]);
  const [copyType, setCopyType] = useState<'buyer' | 'farmer'>('buyer');

  useEffect(() => {
    if (!visible) return;
    setSale(null);
    setPayment(null);
    setParty(null);
    setPartyEntries([]);
    setCopyType('buyer');

    (async () => {
      if (saleId) {
        const [salesList, chList] = await Promise.all([
          commissionDb.getSales(businessId, 200),
          commissionDb.getSaleCharges(businessId, saleId),
        ]);
        setSale(salesList.find((s) => s.id === saleId) || null);
        setCharges(chList);
      } else if (paymentId) {
        const [pmts, partiesList] = await Promise.all([
          commissionDb.getPayments(businessId, 200),
          commissionDb.getParties(businessId),
        ]);
        const foundPmt = pmts.find((p) => p.id === paymentId) || null;
        setPayment(foundPmt);
        if (foundPmt) {
          const foundParty = partiesList.find((pt) => pt.id === foundPmt.partyId) || null;
          setParty(foundParty);
          const led = await commissionDb.getLedgerEntries(businessId, { partyId: foundPmt.partyId });
          setPartyEntries(led);
        }
      }
    })();
  }, [visible, businessId, saleId, paymentId]);

  if (!visible) return null;

  const getHtml = () => {
    if (sale) {
      return copyType === 'farmer'
        ? generateFarmerSettlementSlipHTML(shop, settings, sale, charges)
        : generateBuyerSaleSlipHTML(shop, settings, sale, charges);
    }
    if (payment) {
      return generatePaymentSlipHTML(shop, settings, payment, party || undefined, partyEntries);
    }
    return '';
  };

  const handlePrintA4 = async () => {
    const html = getHtml();
    if (html) await printA4Html(html);
  };

  const handlePrintThermal = async () => {
    if (sale) {
      const txt = generateAarhatThermalSlipText(shop, sale, charges, copyType);
      await printThermalText(txt);
    } else if (payment) {
      const txt = `${shop.businessName}\nPAYMENT SLIP: ${payment.slipNumber}\nDate: ${payment.paymentDate}\nParty: ${payment.partyName}\nAmount: ${formatPaisa(payment.amountPaisa)}\nMethod: ${payment.paymentMethod}`;
      await printThermalText(txt);
    }
  };

  const handleShare = async () => {
    const html = getHtml();
    if (!html) return;
    const filename = sale ? `${sale.slipNumber}_${copyType}` : payment ? payment.slipNumber : 'slip';
    const remBal = party
      ? party.balancePaisa > 0
        ? `${formatPaisa(party.balancePaisa)} Lena`
        : party.balancePaisa < 0
          ? `${formatPaisa(Math.abs(party.balancePaisa))} Dena`
          : 'Rs 0 Settled'
      : '';
    const summary = sale
      ? `${shop.businessName} - Slip ${sale.slipNumber}: ${sale.productName} ${formatWeight(sale.weightGrams, sale.maundKgSnapshot)}, Total ${formatPaisa(copyType === 'buyer' ? sale.buyerTotalPaisa : sale.farmerNetPaisa)}`
      : `${shop.businessName} - Payment ${payment?.slipNumber} (${payment?.partyName}): ${formatPaisa(payment?.amountPaisa || 0)} ${payment?.direction === 'received' ? 'Received' : 'Paid'}${remBal ? ` | Remaining Khata: ${remBal}` : ''}`;
    await shareOrDownloadPdf(html, filename, party?.phone || '', summary);
  };

  return (
    <Modal visible={visible} transparent={false} animationType="slide" onRequestClose={onClose}>
      <View style={[styles.overlay, { backgroundColor: theme.background }]}>
        <Card style={[styles.box, { backgroundColor: theme.backgroundElement }]}>
          <View style={styles.header}>
            <Text style={[styles.title, { color: theme.text }]}>
              {sale ? `Slip ${sale.slipNumber}` : payment ? `Payment ${payment.slipNumber}` : 'Slip Preview'}
            </Text>
            <TouchableOpacity onPress={onClose}>
              <Ionicons name="close" size={22} color={theme.text} />
            </TouchableOpacity>
          </View>

          {sale && sale.ownership === 'commission' && (
            <View style={styles.toggleRow}>
              {(['buyer', 'farmer'] as const).map((ct) => (
                <TouchableOpacity
                  key={ct}
                  onPress={() => setCopyType(ct)}
                  style={[
                    styles.toggleBtn,
                    {
                      backgroundColor: copyType === ct ? theme.primary : theme.background,
                      borderColor: copyType === ct ? theme.primary : theme.border,
                    },
                  ]}
                >
                  <Text style={{ color: copyType === ct ? '#FFF' : theme.text, fontWeight: '700', fontSize: 12 }}>
                    {ct === 'buyer' ? 'Buyer Slip' : 'Farmer Settlement Slip'}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          )}

          {Platform.OS === 'web' && getHtml() ? (
            <View style={[styles.previewBox, { padding: 0, overflow: 'hidden', backgroundColor: '#F3F4F6', borderColor: theme.border }]}>
              <iframe
                title="Urdu Parchi Preview"
                srcDoc={getHtml()}
                style={{ width: '100%', height: '100%', border: 'none', borderRadius: 10, minHeight: 480 } as any}
              />
            </View>
          ) : (
          <ScrollView style={[styles.previewBox, { backgroundColor: theme.background, borderColor: theme.border }]}>
            {sale ? (
              <View style={{ gap: 5 }}>
                <Text style={{ fontWeight: '800', fontSize: 15, color: theme.text }}>{shop.businessName}</Text>
                <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                  Hawala #: {sale.hawalaNumber || sale.slipNumber} · Date: {sale.saleDate}
                </Text>
                <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                  {copyType === 'buyer' ? `Customer: ${sale.buyerName} ${sale.buyerPhone || ''}` : `Farmer: ${sale.farmerName}`}
                </Text>
                <Text style={{ fontSize: 13, fontWeight: '700', color: theme.text, marginTop: 4 }}>
                  Jins Maal: {sale.productName} ({sale.gradeName}) · Tadaad Bori: {sale.bagCount || 0} ({sale.bagType === 'plastic' ? 'Plastic / Tora' : 'Jute Bori'})
                </Text>
                <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                  Kaanta: {((sale.kaantaGrams || sale.weightGrams) / 1000).toLocaleString('en-PK')} kg · Bardana: {((sale.bardanaGrams || 0) / 1000).toLocaleString('en-PK')} kg · Mazdoori: {((sale.mazdooriGrams || 0) / 1000).toLocaleString('en-PK')} kg · Kaat: {((sale.kaatGrams || 0) / 1000).toLocaleString('en-PK')} kg
                </Text>
                <Text style={{ fontSize: 13, fontWeight: '800', color: theme.text }}>
                  Baqaya: {(sale.weightGrams / 1000).toLocaleString('en-PK')} kg · Saafi: {Math.floor(sale.weightGrams / ((sale.maundKgSnapshot || 40) * 1000))} Man {Number(((sale.weightGrams % ((sale.maundKgSnapshot || 40) * 1000)) / 1000).toFixed(2))} Kg
                </Text>
                <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                  Rate/Man: {formatPaisa(sale.ratePaisa)} · Raqam: {formatPaisa(sale.grossAmountPaisa)}
                </Text>
                {charges
                  .filter((c) => c.payer === copyType && c.amountPaisa > 0)
                  .map((c) => (
                    <Text key={c.id} style={{ fontSize: 12, color: theme.textSecondary }}>
                      {c.name}: {copyType === 'farmer' ? '-' : '+'}{formatPaisa(c.amountPaisa)}
                    </Text>
                  ))}
                {copyType === 'buyer' && (sale.extraChargePaisa || 0) !== 0 && (
                  <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                    {sale.extraChargeLabel || 'Extra Adjustment'}: {(sale.extraChargePaisa || 0) < 0 ? '-' : '+'}{formatPaisa(Math.abs(sale.extraChargePaisa || 0))}
                  </Text>
                )}
                <Text style={{ fontSize: 16, fontWeight: '800', color: theme.primary, marginTop: 6 }}>
                  {copyType === 'buyer'
                    ? `Total: ${formatPaisa(sale.buyerTotalPaisa)} (Bal: ${formatPaisa(sale.balancePaisa)})`
                    : `Farmer Net Credited: ${formatPaisa(sale.farmerNetPaisa)}`}
                </Text>
              </View>
            ) : payment ? (
              <View style={{ gap: 12 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: theme.border, paddingBottom: 10 }}>
                  <View>
                    <Text style={{ fontWeight: '800', fontSize: 16, color: theme.text }}>{shop.businessName}</Text>
                    <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                      {payment.partyName} {party?.accountNumber ? `(${party.accountNumber})` : ''} {party?.phone ? `· ${party.phone}` : ''}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={{ fontSize: 12, fontWeight: '800', color: theme.accent }}>{payment.slipNumber}</Text>
                    <Text style={{ fontSize: 11, color: theme.textSecondary }}>{payment.paymentDate} · {payment.paymentMethod.toUpperCase()}</Text>
                  </View>
                </View>

                <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
                  <View style={{ flex: 1, minWidth: 160, backgroundColor: theme.backgroundElement, borderColor: theme.border, borderWidth: 1, borderRadius: 10, padding: 12 }}>
                    <Text style={{ fontSize: 11, fontWeight: '700', color: theme.textSecondary }}>
                      {payment.direction === 'received' ? 'CASH RECEIVED' : payment.direction === 'advance_peshgi' ? 'PESHGI / ADVANCE' : 'CASH PAID'}
                    </Text>
                    <Text style={{ fontSize: 18, fontWeight: '800', color: theme.primary, marginTop: 4 }}>
                      {formatPaisa(payment.amountPaisa)}
                    </Text>
                  </View>
                  {party && (
                    <View style={{ flex: 1, minWidth: 160, backgroundColor: theme.backgroundElement, borderColor: party.balancePaisa > 0 ? theme.success : party.balancePaisa < 0 ? theme.danger : theme.border, borderWidth: 1.5, borderRadius: 10, padding: 12 }}>
                      <Text style={{ fontSize: 11, fontWeight: '700', color: theme.textSecondary }}>REMAINING KHATA BALANCE</Text>
                      <Text style={{ fontSize: 18, fontWeight: '800', color: party.balancePaisa > 0 ? theme.success : party.balancePaisa < 0 ? theme.danger : theme.text, marginTop: 4 }}>
                        {formatPaisa(Math.abs(party.balancePaisa))} {party.balancePaisa > 0 ? 'Lena' : party.balancePaisa < 0 ? 'Dena' : 'Settled'}
                      </Text>
                    </View>
                  )}
                </View>

                {partyEntries.length > 0 && (
                  <View style={{ borderTopWidth: 1, borderTopColor: theme.border, paddingTop: 10 }}>
                    <Text style={{ fontSize: 12, fontWeight: '800', color: theme.text, marginBottom: 6 }}>
                      Recent Khata Statement ({partyEntries.length})
                    </Text>
                    {partyEntries.slice(-6).reverse().map((e) => (
                      <View key={e.id} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: theme.border }}>
                        <View style={{ flex: 1, paddingRight: 8 }}>
                          <Text style={{ fontSize: 12, fontWeight: '700', color: theme.text }} numberOfLines={1}>
                            {e.description}
                          </Text>
                          <Text style={{ fontSize: 10, color: theme.textSecondary }}>
                            {e.entryDate} · {e.entryNumber}
                          </Text>
                        </View>
                        <View style={{ alignItems: 'flex-end' }}>
                          <Text style={{ fontSize: 12, fontWeight: '800', color: e.debitPaisa > 0 ? theme.danger : theme.success }}>
                            {e.debitPaisa > 0 ? `+${formatPaisa(e.debitPaisa)}` : `-${formatPaisa(e.creditPaisa)}`}
                          </Text>
                          <Text style={{ fontSize: 10, fontWeight: '700', color: e.runningBalancePaisa > 0 ? theme.success : e.runningBalancePaisa < 0 ? theme.danger : theme.textMuted }}>
                            Bal: {formatPaisa(Math.abs(e.runningBalancePaisa))} {e.runningBalancePaisa > 0 ? 'Lena' : e.runningBalancePaisa < 0 ? 'Dena' : ''}
                          </Text>
                        </View>
                      </View>
                    ))}
                  </View>
                )}
              </View>
            ) : null}
          </ScrollView>
          )}

          <View style={styles.actions}>
            <Button title="Print A4 / PDF" size="small" onPress={handlePrintA4} style={{ flex: 1 }} />
            <Button title="Thermal 58mm" size="small" variant="outline" onPress={handlePrintThermal} style={{ flex: 1 }} />
            <Button title="Share / WA" size="small" variant="outline" onPress={handleShare} style={{ flex: 1 }} />
          </View>
        </Card>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: Platform.OS === 'web' ? 24 : 0 },
  box: { flex: 1, width: '100%', maxWidth: 880, borderRadius: Platform.OS === 'web' ? 20 : 0, padding: 20, paddingTop: Platform.OS === 'ios' ? 48 : 20 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  title: { fontSize: 18, fontWeight: '800' },
  toggleRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  toggleBtn: { flex: 1, paddingVertical: 8, borderRadius: 8, borderWidth: 1, alignItems: 'center' },
  previewBox: { flex: 1, padding: 16, borderRadius: 10, borderWidth: 1, marginBottom: 14 },
  actions: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
});
