import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useCartStore } from '../store/useCartStore';
import { useSessionStore } from '../store/useSessionStore';
import { useAuthStore } from '../store/useAuthStore';
import { showAppDialog, showErrorDialog, useDialogStore } from '../store/useDialogStore';
import { AppDialogHost } from './AppDialog';
import { apiRequest } from '../services/api';
import { BillSummary, CafeTable } from '../types';
import { colors, iconSize, radius, spacing, typography } from '../theme/tokens';

interface Props {
  visible: boolean;
  onClose: () => void;
  onOrderSuccess: () => void;
  onRequireAuth: () => void;
}

export const CartModal: React.FC<Props> = ({
  visible,
  onClose,
  onOrderSuccess,
  onRequireAuth,
}) => {
  const { items, orderNote, updateQuantity, removeItem, setOrderNote, clearCart, getTotalAmount } =
    useCartStore();
  const { session, venue, setBillSummary, fetchMenu, enterWithTable } = useSessionStore();
  const user = useAuthStore((s) => s.user);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [guestName, setGuestName] = useState('');
  const [availableTables, setAvailableTables] = useState<CafeTable[]>([]);
  const [selectedTableId, setSelectedTableId] = useState<number | null>(null);
  const [loadingTables, setLoadingTables] = useState(false);

  const totalAmount = getTotalAmount();

  useEffect(() => {
    setSelectedTableId(null);
    setAvailableTables([]);
  }, [venue?.id]);

  useEffect(() => {
    if (!visible || session || !venue?.id) return;
    let active = true;
    setLoadingTables(true);
    apiRequest<{ tables: CafeTable[] }>(`/api/venues/${venue.id}`)
      .then((res) => {
        if (!active) return;
        setAvailableTables(res.tables || []);
        if (res.tables && res.tables.length > 0) {
          setSelectedTableId((curr) =>
            curr && res.tables.some((t) => t.id === curr) ? curr : res.tables[0].id
          );
        }
      })
      .catch(() => {
        if (active) setAvailableTables([]);
      })
      .finally(() => {
        if (active) setLoadingTables(false);
      });
    return () => {
      active = false;
    };
  }, [visible, session, venue?.id]);

  const handleCreateOrder = async () => {
    if (items.length === 0) return;

    setSubmitting(true);
    setErrorMsg('');

    try {
      let activeSessionToken = session?.sessionToken;

      if (!activeSessionToken) {
        if (!venue?.id || !selectedTableId) {
          setSubmitting(false);
          showAppDialog({
            scope: 'cart',
            variant: 'info',
            title: 'Masa seçimi',
            lines: ['Sipariş vermek için lütfen oturduğunuz masayı seçin.'],
          });
          return;
        }
        await enterWithTable(venue.id, selectedTableId);
        activeSessionToken = useSessionStore.getState().session?.sessionToken;
      }

      if (!activeSessionToken) {
        throw new Error('Masa oturumu başlatılamadı.');
      }

      const payload = {
        sessionToken: activeSessionToken,
        customerName: user?.fullName || guestName.trim() || 'Misafir',
        note: orderNote,
        items: items.map((item) => ({
          productId: item.product.id,
          quantity: item.quantity,
          removedIngredients: item.removedIngredients,
          addedExtras: item.addedExtras,
          itemNote: item.itemNote,
        })),
      };

      const res = await apiRequest<{ orderId: number; billSummary: BillSummary }>('/api/orders', {
        method: 'POST',
        body: payload,
      });

      setBillSummary(res.billSummary);
      clearCart();
      setSubmitting(false);
      onClose();
      onOrderSuccess();
      fetchMenu().catch(() => {});
    } catch (err: any) {
      setSubmitting(false);
      const msg = err.message || 'Sipariş oluşturulamadı.';
      setErrorMsg(msg);
      showErrorDialog('Sipariş hatası', msg, 'cart');
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={() => {
        if (useDialogStore.getState().dialog?.scope === 'cart') {
          useDialogStore.getState().hideDialog();
          return;
        }
        onClose();
      }}
    >
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>Sepetim ({items.length} kalem)</Text>
            <Pressable
              onPress={onClose}
              style={({ pressed }) => [styles.closeBtn, pressed && styles.pressedSoft]}
              accessibilityLabel="Sepeti kapat"
            >
              <Ionicons name="close" size={iconSize.md} color={colors.textPrimary} />
            </Pressable>
          </View>

          <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
            {items.length === 0 ? (
              <View style={styles.emptyBox}>
                <View style={styles.emptyIconCircle}>
                  <Ionicons name="basket-outline" size={iconSize.lg} color={colors.textMuted} />
                </View>
                <Text style={styles.emptyText}>Sepetiniz boş</Text>
              </View>
            ) : (
              <>
                {items.map((item) => (
                  <View key={item.cartItemId} style={styles.itemCard}>
                    <View style={styles.itemTop}>
                      <Text style={styles.itemName}>{item.product.name}</Text>
                      <Pressable
                        onPress={() => removeItem(item.cartItemId)}
                        style={({ pressed }) => [styles.deleteBtn, pressed && styles.pressedSoft]}
                        accessibilityLabel="Ürünü kaldır"
                      >
                        <Ionicons name="trash-outline" size={iconSize.md} color={colors.danger} />
                      </Pressable>
                    </View>

                    {item.removedIngredients.length > 0 && (
                      <View style={styles.tagWrap}>
                        {item.removedIngredients.map((rem) => (
                          <View key={rem} style={styles.removedTag}>
                            <Text style={styles.removedTagText}>{rem} olmasın</Text>
                          </View>
                        ))}
                      </View>
                    )}

                    {item.addedExtras.length > 0 && (
                      <View style={styles.tagWrap}>
                        {item.addedExtras.map((ext) => (
                          <View key={ext.id} style={styles.addedTag}>
                            <Text style={styles.addedTagText}>
                              +{ext.name} (+{ext.price} ₺)
                            </Text>
                          </View>
                        ))}
                      </View>
                    )}

                    {item.itemNote ? (
                      <Text style={styles.itemNote}>Not: {item.itemNote}</Text>
                    ) : null}

                    <View style={styles.itemBottom}>
                      <View style={styles.qtyBox}>
                        <Pressable
                          style={({ pressed }) => [styles.qtyBtn, pressed && styles.pressedSoft]}
                          onPress={() => updateQuantity(item.cartItemId, -1)}
                          accessibilityLabel="Azalt"
                        >
                          <Ionicons name="remove" size={iconSize.sm} color={colors.textPrimary} />
                        </Pressable>
                        <Text style={styles.qtyText}>{item.quantity}</Text>
                        <Pressable
                          style={({ pressed }) => [styles.qtyBtn, pressed && styles.pressedSoft]}
                          onPress={() => updateQuantity(item.cartItemId, 1)}
                          accessibilityLabel="Artır"
                        >
                          <Ionicons name="add" size={iconSize.sm} color={colors.textPrimary} />
                        </Pressable>
                      </View>
                      <Text style={styles.lineTotal}>{item.lineTotal.toFixed(2)} ₺</Text>
                    </View>
                  </View>
                ))}

                {!session && venue && (
                  <View style={styles.fieldGroup}>
                    <Text style={styles.label}>Oturduğunuz masa</Text>
                    {loadingTables ? (
                      <ActivityIndicator size="small" color={colors.accent} />
                    ) : (
                      <View style={styles.tableChipWrap}>
                        {availableTables.map((t) => {
                          const active = selectedTableId === t.id;
                          return (
                            <Pressable
                              key={t.id}
                              style={({ pressed }) => [
                                styles.tableChip,
                                active && styles.tableChipActive,
                                pressed && styles.pressedSoft,
                              ]}
                              onPress={() => setSelectedTableId(t.id)}
                            >
                              <Text
                                style={[
                                  styles.tableChipText,
                                  active && styles.tableChipTextActive,
                                ]}
                              >
                                {t.table_name || t.tableName}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    )}
                  </View>
                )}

                <View style={styles.fieldGroup}>
                  <Text style={styles.label}>Genel sipariş notu</Text>
                  <TextInput
                    value={orderNote}
                    onChangeText={setOrderNote}
                    placeholder="Örn: İçecekler yemekle birlikte gelsin"
                    placeholderTextColor={colors.textMuted}
                    style={styles.input}
                  />
                </View>

                {!user && (
                  <View style={styles.fieldGroup}>
                    <Text style={styles.label}>Adınız (isteğe bağlı)</Text>
                    <TextInput
                      value={guestName}
                      onChangeText={setGuestName}
                      placeholder="Misafir"
                      placeholderTextColor={colors.textMuted}
                      style={styles.input}
                    />
                  </View>
                )}

                {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}
              </>
            )}
            <View style={{ height: spacing.xl }} />
          </ScrollView>

          {items.length > 0 && (
            <View style={styles.footer}>
              <View style={styles.totalRow}>
                <Text style={styles.totalLabel}>Sipariş toplamı</Text>
                <Text style={styles.totalValue}>{totalAmount.toFixed(2)} ₺</Text>
              </View>
              <Pressable
                style={({ pressed }) => [styles.submitBtn, pressed && styles.pressedAccent]}
                disabled={submitting}
                onPress={handleCreateOrder}
              >
                {submitting ? (
                  <ActivityIndicator color={colors.textOnAccent} />
                ) : (
                  <>
                    <Ionicons
                      name="checkmark-circle-outline"
                      size={iconSize.md}
                      color={colors.textOnAccent}
                    />
                    <Text style={styles.submitBtnText}>
                      {user ? 'Siparişi mutfağa gönder' : 'Giriş yapmadan sipariş ver'}
                    </Text>
                  </>
                )}
              </Pressable>
              {!user && (
                <Pressable
                  style={({ pressed }) => [styles.secondaryAuthBtn, pressed && styles.pressedSoft]}
                  disabled={submitting}
                  onPress={onRequireAuth}
                >
                  <Ionicons
                    name="log-in-outline"
                    size={iconSize.sm}
                    color={colors.accentText}
                  />
                  <Text style={styles.secondaryAuthBtnText}>Giriş yap ve devam et</Text>
                </Pressable>
              )}
            </View>
          )}
        </View>
        <AppDialogHost scope="cart" />
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.scrim,
    justifyContent: 'flex-end',
  },
  pressedSoft: {
    opacity: 0.72,
  },
  pressedAccent: {
    backgroundColor: colors.accentPressed,
  },
  sheet: {
    backgroundColor: colors.bgCanvas,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    maxHeight: '88%',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
    backgroundColor: colors.bgSurface,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
  },
  title: {
    ...typography.title,
    ...typography.tabular,
  },
  closeBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.bgSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    paddingHorizontal: spacing.lg,
  },
  emptyBox: {
    alignItems: 'center',
    paddingVertical: 48,
  },
  emptyIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.bgSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    marginTop: spacing.md,
    fontSize: 15,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  itemCard: {
    backgroundColor: colors.bgSurface,
    borderRadius: radius.md,
    padding: spacing.md,
    marginTop: spacing.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  itemTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  itemName: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textPrimary,
    flex: 1,
    paddingRight: spacing.sm,
  },
  deleteBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tagWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: spacing.xs,
  },
  removedTag: {
    backgroundColor: colors.dangerSoft,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
  },
  removedTagText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.danger,
  },
  addedTag: {
    backgroundColor: colors.successSoft,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
  },
  addedTagText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.success,
  },
  itemNote: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: spacing.xs,
  },
  itemBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.md,
  },
  qtyBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.bgCanvas,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  qtyBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qtyText: {
    fontSize: 14,
    fontWeight: '700',
    minWidth: 24,
    textAlign: 'center',
    color: colors.textPrimary,
    ...typography.tabular,
  },
  lineTotal: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
    ...typography.tabular,
  },
  fieldGroup: {
    marginTop: spacing.lg,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
    marginBottom: spacing.xs,
  },
  tableChipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  tableChip: {
    paddingHorizontal: spacing.md,
    minHeight: 40,
    justifyContent: 'center',
    borderRadius: radius.sm,
    backgroundColor: colors.bgSurface,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  tableChipActive: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.accent,
  },
  tableChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  tableChipTextActive: {
    color: colors.accentText,
    fontWeight: '700',
  },
  input: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.bgSurface,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    minHeight: 48,
    fontSize: 14,
    color: colors.textPrimary,
  },
  authNoticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.accentSoft,
    borderLeftWidth: 3,
    borderLeftColor: colors.accent,
    padding: spacing.md,
    borderRadius: radius.sm,
    marginTop: spacing.lg,
  },
  authNoticeText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: colors.accentText,
    lineHeight: 18,
  },
  errorText: {
    color: colors.danger,
    fontSize: 13,
    marginTop: spacing.md,
    fontWeight: '600',
  },
  footer: {
    padding: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
    backgroundColor: colors.bgSurface,
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  totalLabel: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  totalValue: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.textPrimary,
    ...typography.tabular,
  },
  submitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    backgroundColor: colors.accent,
    minHeight: 52,
    borderRadius: radius.md,
  },
  submitBtnText: {
    color: colors.textOnAccent,
    fontSize: 15,
    fontWeight: '700',
  },
  secondaryAuthBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    marginTop: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.accentSoft,
  },
  secondaryAuthBtnText: {
    color: colors.accentText,
    fontSize: 13,
    fontWeight: '700',
  },
});
