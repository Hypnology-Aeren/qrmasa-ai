import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  Vibration,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSessionStore } from '../store/useSessionStore';
import { useAuthStore } from '../store/useAuthStore';
import { showAppDialog, showErrorDialog } from '../store/useDialogStore';
import { apiRequest } from '../services/api';
import { OrderStatus } from '../types';
import { PaymentWebViewModal } from '../components/PaymentWebViewModal';
import { AnimatedFoodLoader } from '../components/AnimatedFoodLoader';
import { colors, iconSize, radius, spacing, typography } from '../theme/tokens';

const STATUS_STEPS: { key: OrderStatus; label: string }[] = [
  { key: 'PENDING', label: 'Alındı' },
  { key: 'PREPARING', label: 'Hazırlanıyor' },
  { key: 'READY', label: 'Hazır' },
  { key: 'SERVED', label: 'Servis edildi' },
];

export const OrdersAndBillScreen: React.FC = () => {
  const { session, billSummary, isLoadingBill, fetchBillAndOrders, setBillSummary, leaveTable } =
    useSessionStore();
  const { user, refreshProfile } = useAuthStore();

  const [subTab, setSubTab] = useState<'TRACK' | 'BILL'>('TRACK');
  const [payMode, setPayMode] = useState<'FULL' | 'EQUAL_SPLIT' | 'ITEM_SPLIT'>('FULL');
  const [totalPeople, setTotalPeople] = useState(2);
  const [payingShares, setPayingShares] = useState(1);
  const [selectedItemIds, setSelectedItemIds] = useState<number[]>([]);

  const [initiatingPay, setInitiatingPay] = useState(false);
  const [manualRefreshing, setManualRefreshing] = useState(false);
  const [checkoutUrl, setCheckoutUrl] = useState<string | null>(null);
  const [checkoutToken, setCheckoutToken] = useState<string | null>(null);
  const [guestPayerName, setGuestPayerName] = useState('');
  const [tipPercent, setTipPercent] = useState<number>(0);
  const [couponCode, setCouponCode] = useState('');
  const [readyAlertOrderId, setReadyAlertOrderId] = useState<number | null>(null);
  const prevStatusesRef = useRef<Map<number, OrderStatus>>(new Map());

  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewSubmitted, setReviewSubmitted] = useState(false);

  const handleManualRefresh = async () => {
    setManualRefreshing(true);
    try {
      await fetchBillAndOrders();
    } finally {
      setManualRefreshing(false);
    }
  };

  useEffect(() => {
    setReviewSubmitted(false);
    setReviewComment('');
    setReviewRating(5);
    fetchBillAndOrders();
    const interval = setInterval(() => {
      fetchBillAndOrders(true);
    }, 6000);
    return () => clearInterval(interval);
  }, [session?.sessionToken]);

  useEffect(() => {
    const orders = billSummary?.orders || [];
    const prevMap = prevStatusesRef.current;
    let newlyReadyId: number | null = null;
    for (const o of orders) {
      const prev = prevMap.get(o.id);
      if (prev && prev !== 'READY' && o.status === 'READY') {
        newlyReadyId = o.id;
      }
      prevMap.set(o.id, o.status);
    }
    if (newlyReadyId !== null) {
      setReadyAlertOrderId(newlyReadyId);
      Vibration.vibrate([0, 220, 100, 220]);
    }
  }, [billSummary?.orders]);

  const handleSubmitReview = async () => {
    if (!billSummary?.session.venueId || submittingReview) return;
    const cleanComment = reviewComment.trim();
    if (!cleanComment) {
      showAppDialog({
        variant: 'info',
        title: 'Yorum eksik',
        lines: ['Lütfen kısa bir yorum yazın.'],
      });
      return;
    }
    setSubmittingReview(true);
    try {
      await apiRequest(`/api/venues/${billSummary.session.venueId}/reviews`, {
        method: 'POST',
        body: {
          rating: reviewRating,
          comment: cleanComment,
          customerName: user?.fullName || 'Misafir',
          tableSessionId: billSummary.session.id,
        },
      });
      setReviewSubmitted(true);
      setReviewComment('');
    } catch (err: any) {
      showErrorDialog('Değerlendirme gönderilemedi', err.message || 'Bir hata oluştu.');
    } finally {
      setSubmittingReview(false);
    }
  };

  const toggleItemSelection = (id: number) => {
    setSelectedItemIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const totalAmount = billSummary?.totalAmount || 0;
  const paidAmount = billSummary?.paidAmount || 0;
  const remainingAmount = billSummary?.remainingAmount || 0;
  const unpaidItems = billSummary?.unpaidItems || [];

  const calculatePreviewAmount = (): number => {
    if (remainingAmount <= 0) return 0;
    if (payMode === 'FULL') return remainingAmount;
    if (payMode === 'EQUAL_SPLIT') {
      const share = (totalAmount / totalPeople) * payingShares;
      const rounded = Math.round(share * 100) / 100;
      return Math.min(remainingAmount, rounded >= remainingAmount - 0.05 ? remainingAmount : rounded);
    }
    if (payMode === 'ITEM_SPLIT') {
      const sum = unpaidItems
        .filter((it) => selectedItemIds.includes(it.id))
        .reduce((acc, it) => acc + it.lineTotal, 0);
      return Math.min(remainingAmount, Math.round(sum * 100) / 100);
    }
    return 0;
  };

  const previewAmount = calculatePreviewAmount();
  const computedTip = Math.round(((previewAmount * tipPercent) / 100) * 100) / 100;
  const normalizedCoupon = couponCode.trim().toUpperCase();
  const computedDiscount =
    normalizedCoupon === 'HOSGELDIN10'
      ? Math.round(previewAmount * 0.1 * 100) / 100
      : normalizedCoupon === 'KAHVE15'
      ? Math.round(previewAmount * 0.15 * 100) / 100
      : normalizedCoupon === 'QRMASA20'
      ? Math.min(previewAmount, 20)
      : 0;
  const finalPayPreview = Math.max(0, Math.round((previewAmount - computedDiscount + computedTip) * 100) / 100);

  const handleStartPayment = async () => {
    if (!session?.sessionToken) return;
    if (payMode === 'ITEM_SPLIT' && selectedItemIds.length === 0) {
      showAppDialog({
        variant: 'info',
        title: 'Ürün seçin',
        lines: ['Lütfen ödemek istediğiniz en az 1 ürünü işaretleyin.'],
      });
      return;
    }

    setInitiatingPay(true);
    try {
      const res = await apiRequest<{
        checkoutUrl: string;
        checkoutToken: string;
        amount: number;
      }>('/api/payments/initiate', {
        method: 'POST',
        body: {
          sessionToken: session.sessionToken,
          payerName: user?.fullName || guestPayerName.trim() || 'Misafir',
          paymentMode: payMode,
          totalPeople,
          payingShares,
          itemIds: selectedItemIds,
          tipAmount: computedTip,
          couponCode: normalizedCoupon || undefined,
        },
      });

      setCheckoutToken(res.checkoutToken);
      setCheckoutUrl(res.checkoutUrl);
    } catch (err: any) {
      showErrorDialog('Ödeme başlatılamadı', err.message || 'Bir hata oluştu.');
    } finally {
      setInitiatingPay(false);
    }
  };

  const getStepIndex = (status: OrderStatus): number => {
    return STATUS_STEPS.findIndex((s) => s.key === status);
  };

  if (!session) {
    return (
      <View style={styles.container}>
        <View style={styles.noSessionWrap}>
          <View style={styles.emptyCard}>
            <View style={styles.emptyIconCircle}>
              <Ionicons name="receipt-outline" size={iconSize.lg} color={colors.textMuted} />
            </View>
            <Text style={styles.emptyTitle}>Henüz masaya bağlanmadınız</Text>
            <Text style={styles.emptySub}>
              Sipariş durumunu ve masa hesabını görüntülemek için oturduğunuz masayı seçin.
            </Text>
            <Pressable
              style={({ pressed }) => [styles.returnBtn, pressed && styles.pressedAccent]}
              onPress={() => leaveTable()}
            >
              <Text style={styles.returnBtnText}>Mekan ve masa seçimine dön</Text>
            </Pressable>
          </View>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {readyAlertOrderId ? (
        <Pressable
          onPress={() => setReadyAlertOrderId(null)}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: spacing.sm,
            backgroundColor: colors.success,
            paddingHorizontal: spacing.lg,
            paddingVertical: spacing.sm,
          }}
        >
          <Ionicons name="checkmark-circle" size={iconSize.sm} color="#FFFFFF" />
          <Text style={{ color: '#FFFFFF', fontSize: 13, fontWeight: '700', flex: 1 }}>
            Siparişiniz hazır! (#{readyAlertOrderId})
          </Text>
          <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '600' }}>Tamam</Text>
        </Pressable>
      ) : null}

      <View style={styles.tabHeader}>
        <Pressable
          style={({ pressed }) => [
            styles.tabBtn,
            subTab === 'TRACK' && styles.tabBtnActive,
            pressed && styles.pressedSoft,
          ]}
          onPress={() => setSubTab('TRACK')}
        >
          <Ionicons
            name="time-outline"
            size={iconSize.sm}
            color={subTab === 'TRACK' ? colors.textPrimary : colors.textSecondary}
          />
          <Text style={[styles.tabBtnText, subTab === 'TRACK' && styles.tabBtnTextActive]}>
            Siparişler ({billSummary?.orders.length || 0})
          </Text>
        </Pressable>

        <Pressable
          style={({ pressed }) => [
            styles.tabBtn,
            subTab === 'BILL' && styles.tabBtnActive,
            pressed && styles.pressedSoft,
          ]}
          onPress={() => setSubTab('BILL')}
        >
          <Ionicons
            name="card-outline"
            size={iconSize.sm}
            color={subTab === 'BILL' ? colors.textPrimary : colors.textSecondary}
          />
          <Text style={[styles.tabBtnText, subTab === 'BILL' && styles.tabBtnTextActive]}>
            Hesap ({remainingAmount.toFixed(0)} ₺)
          </Text>
        </Pressable>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={{ paddingBottom: 96 }}
        refreshControl={
          <RefreshControl
            refreshing={manualRefreshing || isLoadingBill}
            onRefresh={handleManualRefresh}
            tintColor={colors.accent}
          />
        }
      >
        {manualRefreshing && (
          <View style={styles.refreshWrap}>
            <AnimatedFoodLoader variant="refresh" title="Sipariş durumu güncelleniyor" />
          </View>
        )}
        {subTab === 'TRACK' ? (
          !billSummary || billSummary.orders.length === 0 ? (
            <View style={styles.emptyCard}>
              <View style={styles.emptyIconCircle}>
                <Ionicons name="receipt-outline" size={iconSize.lg} color={colors.textMuted} />
              </View>
              <Text style={styles.emptyTitle}>Henüz sipariş verilmedi</Text>
              <Text style={styles.emptySub}>
                Menüden sipariş verdiğinizde hazırlık aşamalarını buradan canlı takip edebilirsiniz.
              </Text>
            </View>
          ) : (
            billSummary.orders.map((order) => {
              const currentStep = getStepIndex(order.status);
              const isCancelled = order.status === 'CANCELLED';

              return (
                <View key={order.id} style={styles.orderCard}>
                  <View style={styles.orderHeader}>
                    <View>
                      <Text style={styles.orderId}>Sipariş #{order.id}</Text>
                      <Text style={styles.orderCustomer}>{order.customerName}</Text>
                    </View>
                    <Text style={styles.orderTotal}>{order.totalAmount.toFixed(2)} ₺</Text>
                  </View>

                  {isCancelled ? (
                    <View style={styles.cancelledBanner}>
                      <Ionicons
                        name="close-circle-outline"
                        size={iconSize.sm}
                        color={colors.danger}
                      />
                      <Text style={styles.cancelledText}>
                        Bu sipariş iptal edildi
                        {order.cancelReason ? ` (${order.cancelReason})` : ''}
                      </Text>
                    </View>
                  ) : (
                    <View style={styles.stepperRow}>
                      {STATUS_STEPS.map((st, idx) => {
                        const done = idx <= currentStep;
                        return (
                          <View key={st.key} style={styles.stepItem}>
                            <View style={[styles.stepDot, done && styles.stepDotActive]}>
                              {done ? (
                                <Ionicons
                                  name="checkmark"
                                  size={iconSize.sm}
                                  color={colors.textOnAccent}
                                />
                              ) : (
                                <View style={styles.stepInnerDot} />
                              )}
                            </View>
                            <Text style={[styles.stepLabel, done && styles.stepLabelActive]}>
                              {st.label}
                            </Text>
                          </View>
                        );
                      })}
                    </View>
                  )}

                  <View style={styles.itemsDivider} />
                  {order.items.map((item) => (
                    <View key={item.id} style={styles.orderItemRow}>
                      <View style={styles.orderItemLeft}>
                        <Text style={styles.orderItemName}>
                          {item.quantity}x {item.productName}
                        </Text>
                        {item.removedIngredients.length > 0 && (
                          <Text style={styles.removedNote}>
                            Çıkarılan: {item.removedIngredients.join(', ')}
                          </Text>
                        )}
                        {item.addedExtras.length > 0 && (
                          <Text style={styles.addedNote}>
                            Ekstra: {item.addedExtras.map((e) => e.name).join(', ')}
                          </Text>
                        )}
                      </View>
                      <View style={styles.orderItemRight}>
                        <Text style={styles.orderItemPrice}>{item.lineTotal.toFixed(2)} ₺</Text>
                        {item.isPaid && (
                          <View style={styles.paidRow}>
                            <Ionicons name="checkmark" size={iconSize.sm} color={colors.success} />
                            <Text style={styles.paidTag}>Ödendi</Text>
                          </View>
                        )}
                      </View>
                    </View>
                  ))}
                </View>
              );
            })
          )
        ) : (
          <View style={styles.billWrap}>
            <View style={styles.billSummaryCard}>
              <Text style={styles.billVenueTitle}>
                {billSummary?.session.venueName}, {billSummary?.session.tableName}
              </Text>
              <View style={styles.billNumbersRow}>
                <View>
                  <Text style={styles.billNumLabel}>Toplam</Text>
                  <Text style={styles.billNumVal}>{totalAmount.toFixed(2)} ₺</Text>
                </View>
                <View>
                  <Text style={styles.billNumLabel}>Ödenen</Text>
                  <Text style={[styles.billNumVal, { color: colors.successOnDark }]}>
                    {paidAmount.toFixed(2)} ₺
                  </Text>
                </View>
                <View>
                  <Text style={styles.billNumLabel}>Kalan</Text>
                  <Text style={[styles.billNumVal, { color: colors.warningOnDark }]}>
                    {remainingAmount.toFixed(2)} ₺
                  </Text>
                </View>
              </View>
            </View>

            {remainingAmount <= 0.01 && totalAmount > 0 ? (
              <View style={styles.fullyPaidBox}>
                <View style={styles.fullyPaidIconCircle}>
                  <Ionicons name="checkmark-circle" size={iconSize.lg} color={colors.success} />
                </View>
                <Text style={styles.fullyPaidTitle}>Masa hesabı kapandı</Text>
                <Text style={styles.fullyPaidSub}>Teşekkür ederiz, afiyet olsun.</Text>

                {reviewSubmitted ? (
                  <View style={styles.reviewDoneBox}>
                    <Ionicons
                      name="checkmark-circle-outline"
                      size={iconSize.sm}
                      color={colors.success}
                    />
                    <Text style={styles.reviewDoneText}>
                      Değerlendirmeniz işletmeye iletildi.
                    </Text>
                  </View>
                ) : (
                  <View style={styles.reviewFormBox}>
                    <Text style={styles.reviewFormTitle}>Deneyiminizi değerlendirin</Text>
                    <View style={styles.reviewStarsRow}>
                      {[1, 2, 3, 4, 5].map((n) => (
                        <Pressable
                          key={n}
                          style={({ pressed }) => [styles.starTapBtn, pressed && styles.pressedSoft]}
                          onPress={() => setReviewRating(n)}
                          accessibilityRole="button"
                          accessibilityLabel={`${n} yıldız`}
                        >
                          <Ionicons
                            name={n <= reviewRating ? 'star' : 'star-outline'}
                            size={iconSize.lg}
                            color={n <= reviewRating ? colors.warning : colors.borderStrong}
                          />
                        </Pressable>
                      ))}
                    </View>
                    <TextInput
                      style={styles.reviewInput}
                      value={reviewComment}
                      onChangeText={setReviewComment}
                      placeholder="Hizmet ve lezzet hakkında kısa yorumunuz..."
                      placeholderTextColor={colors.textMuted}
                      multiline
                      maxLength={500}
                    />
                    <Pressable
                      style={({ pressed }) => [
                        styles.reviewSubmitBtn,
                        submittingReview && styles.payNowBtnDisabled,
                        pressed && !submittingReview && styles.pressedDark,
                      ]}
                      disabled={submittingReview}
                      onPress={handleSubmitReview}
                    >
                      {submittingReview ? (
                        <ActivityIndicator color={colors.textOnDark} />
                      ) : (
                        <Text style={styles.reviewSubmitText}>Değerlendirmeyi gönder</Text>
                      )}
                    </Pressable>
                  </View>
                )}

                <Pressable
                  style={({ pressed }) => [styles.leaveAfterPayBtn, pressed && styles.pressedAccent]}
                  onPress={() => leaveTable()}
                >
                  <Text style={styles.leaveAfterPayText}>Masadan ayrıl</Text>
                </Pressable>
              </View>
            ) : remainingAmount > 0 ? (
              <View style={styles.splitSection}>
                <Text style={styles.sectionTitle}>Ödeme yöntemi</Text>

                <View style={styles.payModeRow}>
                  <Pressable
                    style={({ pressed }) => [
                      styles.payModeCard,
                      payMode === 'FULL' && styles.payModeCardActive,
                      pressed && styles.pressedSoft,
                    ]}
                    onPress={() => setPayMode('FULL')}
                  >
                    <Ionicons
                      name="wallet-outline"
                      size={iconSize.md}
                      color={payMode === 'FULL' ? colors.accent : colors.textMuted}
                    />
                    <Text style={styles.payModeTitle}>Tamamı</Text>
                    <Text style={styles.payModeDesc}>Kalan tutar</Text>
                  </Pressable>

                  <Pressable
                    style={({ pressed }) => [
                      styles.payModeCard,
                      payMode === 'EQUAL_SPLIT' && styles.payModeCardActive,
                      pressed && styles.pressedSoft,
                    ]}
                    onPress={() => setPayMode('EQUAL_SPLIT')}
                  >
                    <Ionicons
                      name="people-outline"
                      size={iconSize.md}
                      color={payMode === 'EQUAL_SPLIT' ? colors.accent : colors.textMuted}
                    />
                    <Text style={styles.payModeTitle}>Eşit böl</Text>
                    <Text style={styles.payModeDesc}>Kişi sayısına göre</Text>
                  </Pressable>

                  <Pressable
                    style={({ pressed }) => [
                      styles.payModeCard,
                      payMode === 'ITEM_SPLIT' && styles.payModeCardActive,
                      pressed && styles.pressedSoft,
                    ]}
                    onPress={() => setPayMode('ITEM_SPLIT')}
                  >
                    <Ionicons
                      name="checkbox-outline"
                      size={iconSize.md}
                      color={payMode === 'ITEM_SPLIT' ? colors.accent : colors.textMuted}
                    />
                    <Text style={styles.payModeTitle}>Ürüne göre</Text>
                    <Text style={styles.payModeDesc}>Seçili kalemler</Text>
                  </Pressable>
                </View>

                {payMode === 'EQUAL_SPLIT' && (
                  <View style={styles.splitControlCard}>
                    <View style={styles.stepperLine}>
                      <Text style={styles.stepperLabel}>Toplam kişi sayısı</Text>
                      <View style={styles.counterGroup}>
                        <Pressable
                          style={({ pressed }) => [styles.counterBtn, pressed && styles.pressedSoft]}
                          onPress={() => {
                            const next = Math.max(2, totalPeople - 1);
                            setTotalPeople(next);
                            if (payingShares > next) setPayingShares(next);
                          }}
                          accessibilityLabel="Kişi sayısını azalt"
                        >
                          <Ionicons name="remove" size={iconSize.sm} color={colors.textPrimary} />
                        </Pressable>
                        <Text style={styles.counterVal}>{totalPeople} kişi</Text>
                        <Pressable
                          style={({ pressed }) => [styles.counterBtn, pressed && styles.pressedSoft]}
                          onPress={() => setTotalPeople((p) => Math.min(12, p + 1))}
                          accessibilityLabel="Kişi sayısını artır"
                        >
                          <Ionicons name="add" size={iconSize.sm} color={colors.textPrimary} />
                        </Pressable>
                      </View>
                    </View>

                    <View style={[styles.stepperLine, { marginTop: spacing.md }]}>
                      <Text style={styles.stepperLabel}>Ödeyeceğiniz pay</Text>
                      <View style={styles.counterGroup}>
                        <Pressable
                          style={({ pressed }) => [styles.counterBtn, pressed && styles.pressedSoft]}
                          onPress={() => setPayingShares((s) => Math.max(1, s - 1))}
                          accessibilityLabel="Payı azalt"
                        >
                          <Ionicons name="remove" size={iconSize.sm} color={colors.textPrimary} />
                        </Pressable>
                        <Text style={styles.counterVal}>{payingShares} pay</Text>
                        <Pressable
                          style={({ pressed }) => [styles.counterBtn, pressed && styles.pressedSoft]}
                          onPress={() => setPayingShares((s) => Math.min(totalPeople, s + 1))}
                          accessibilityLabel="Payı artır"
                        >
                          <Ionicons name="add" size={iconSize.sm} color={colors.textPrimary} />
                        </Pressable>
                      </View>
                    </View>

                    <Text style={styles.perPersonNote}>
                      Kişi başı tutar: {(totalAmount / totalPeople).toFixed(2)} ₺
                    </Text>
                  </View>
                )}

                {payMode === 'ITEM_SPLIT' && (
                  <View style={styles.splitControlCard}>
                    <Text style={styles.stepperTitle}>Ödemek istediğiniz ürünleri seçin</Text>
                    {unpaidItems.map((it) => {
                      const checked = selectedItemIds.includes(it.id);
                      return (
                        <Pressable
                          key={it.id}
                          style={({ pressed }) => [
                            styles.selectableItem,
                            checked && styles.selectableItemActive,
                            pressed && styles.pressedSoft,
                          ]}
                          onPress={() => toggleItemSelection(it.id)}
                        >
                          <Ionicons
                            name={checked ? 'checkbox' : 'square-outline'}
                            size={iconSize.md}
                            color={checked ? colors.accent : colors.textMuted}
                          />
                          <Text style={styles.selectableName}>
                            {it.quantity}x {it.productName}
                          </Text>
                          <Text style={styles.selectablePrice}>{it.lineTotal.toFixed(2)} ₺</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                )}

                {!user && (
                  <View style={styles.guestPayBox}>
                    <View style={{ marginBottom: spacing.md, gap: spacing.sm }}>
                    <Text style={styles.guestPayLabel}>Bahşiş (isteğe bağlı)</Text>
                    <View style={{ flexDirection: 'row', gap: spacing.xs }}>
                      {[0, 5, 10, 15].map((pct) => (
                        <Pressable
                          key={pct}
                          onPress={() => setTipPercent(pct)}
                          style={{
                            flex: 1,
                            paddingVertical: 8,
                            borderRadius: radius.sm,
                            alignItems: 'center',
                            borderWidth: 1,
                            borderColor: tipPercent === pct ? colors.accent : colors.borderSubtle,
                            backgroundColor: tipPercent === pct ? colors.accentSoft : colors.bgCanvas,
                          }}
                        >
                          <Text
                            style={{
                              fontSize: 12,
                              fontWeight: '700',
                              color: tipPercent === pct ? colors.accentText : colors.textSecondary,
                            }}
                          >
                            {pct === 0 ? 'Yok' : `%${pct}`}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                    <Text style={styles.guestPayLabel}>Kupon kodu (HOSGELDIN10, KAHVE15, QRMASA20)</Text>
                    <TextInput
                      value={couponCode}
                      onChangeText={(txt) => setCouponCode(txt.toUpperCase())}
                      placeholder="Kupon kodu giriniz"
                      placeholderTextColor={colors.textMuted}
                      autoCapitalize="characters"
                      style={styles.guestPayInput}
                    />
                    {computedDiscount > 0 || computedTip > 0 ? (
                      <Text style={{ fontSize: 12, fontWeight: '600', color: colors.textSecondary }}>
                        Ara toplam: {previewAmount.toFixed(2)} ₺
                        {computedDiscount > 0 ? `  •  İndirim: -${computedDiscount.toFixed(2)} ₺` : ''}
                        {computedTip > 0 ? `  •  Bahşiş: +${computedTip.toFixed(2)} ₺` : ''}
                        {`  •  Ödenecek: ${finalPayPreview.toFixed(2)} ₺`}
                      </Text>
                    ) : null}
                  </View>

                  <Text style={styles.guestPayLabel}>Ödeyen adı (isteğe bağlı)</Text>
                    <TextInput
                      value={guestPayerName}
                      onChangeText={setGuestPayerName}
                      placeholder="Misafir"
                      placeholderTextColor={colors.textMuted}
                      style={styles.guestPayInput}
                    />
                  </View>
                )}

                <Pressable
                  style={({ pressed }) => [
                    styles.payNowBtn,
                    previewAmount <= 0 && styles.payNowBtnDisabled,
                    pressed && previewAmount > 0 && styles.pressedAccent,
                  ]}
                  disabled={previewAmount <= 0 || initiatingPay}
                  onPress={handleStartPayment}
                >
                  {initiatingPay ? (
                    <ActivityIndicator color={colors.textOnAccent} />
                  ) : (
                    <>
                      <Ionicons
                        name="lock-closed-outline"
                        size={iconSize.sm}
                        color={colors.textOnAccent}
                      />
                      <Text style={styles.payNowText}>
                        {user
                          ? `3D Secure ile öde (${previewAmount.toFixed(2)} ₺)`
                          : `Giriş yapmadan öde (${previewAmount.toFixed(2)} ₺)`}
                      </Text>
                    </>
                  )}
                </Pressable>

                <View style={styles.demoCardHintBox}>
                  <Ionicons name="card-outline" size={iconSize.sm} color={colors.accent} />
                  <Text style={styles.demoCardHintText}>
                    Deneme banka kartları ödeme ekranında tek dokunuşla doldurulabilir (3DS kodu:
                    123456).
                  </Text>
                </View>
              </View>
            ) : null}

            {billSummary && billSummary.payments.length > 0 && (
              <View style={styles.paymentsSection}>
                <Text style={styles.sectionTitle}>Tamamlanan ödemeler</Text>
                {billSummary.payments.map((pay) => (
                  <View key={pay.id} style={styles.paymentReceiptRow}>
                    <View style={styles.receiptLeft}>
                      <View style={styles.receiptNameRow}>
                        <Ionicons name="checkmark-circle" size={iconSize.sm} color={colors.success} />
                        <Text style={styles.receiptPayer}>
                          {pay.payer_name} (
                          {pay.provider === 'CASH' || pay.masked_card === 'Nakit'
                            ? 'Nakit ödeme'
                            : pay.masked_card}
                          )
                        </Text>
                      </View>
                      <Text style={styles.receiptRef}>Referans: {pay.transaction_ref}</Text>
                    </View>
                    <Text style={styles.receiptAmount}>{pay.amount.toFixed(2)} ₺</Text>
                  </View>
                ))}
              </View>
            )}
          </View>
        )}
      </ScrollView>

      <PaymentWebViewModal
        visible={Boolean(checkoutUrl)}
        checkoutUrl={checkoutUrl}
        checkoutToken={checkoutToken}
        onClose={() => {
          setCheckoutUrl(null);
          setCheckoutToken(null);
          fetchBillAndOrders();
        }}
        onPaymentCompleted={(updatedBill) => {
          setBillSummary(updatedBill);
          setSelectedItemIds([]);
          setCheckoutUrl(null);
          setCheckoutToken(null);
          if (user) {
            refreshProfile();
          }
          showAppDialog({
            variant: 'success',
            title: 'Ödeme başarılı',
            lines: ['Ödemeniz alındı ve masa hesabından düşüldü.'],
          });
        }}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bgCanvas,
  },
  pressedSoft: {
    opacity: 0.72,
  },
  pressedAccent: {
    backgroundColor: colors.accentPressed,
  },
  pressedDark: {
    opacity: 0.88,
  },
  tabHeader: {
    flexDirection: 'row',
    margin: spacing.lg,
    backgroundColor: colors.bgSubtle,
    borderRadius: radius.md,
    padding: spacing.xs,
  },
  tabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    borderRadius: radius.sm,
  },
  tabBtnActive: {
    backgroundColor: colors.bgSurface,
  },
  tabBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
    ...typography.tabular,
  },
  tabBtnTextActive: {
    color: colors.textPrimary,
    fontWeight: '700',
  },
  scroll: {
    flex: 1,
    paddingHorizontal: spacing.lg,
  },
  refreshWrap: {
    marginHorizontal: -spacing.lg,
    marginBottom: spacing.sm,
  },
  guestPayBox: {
    marginTop: spacing.md,
  },
  guestPayLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
    marginBottom: spacing.xs,
  },
  guestPayInput: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.bgSurface,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    minHeight: 46,
    fontSize: 14,
    color: colors.textPrimary,
  },
  demoCardHintBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.sm,
    backgroundColor: colors.accentSoft,
  },
  demoCardHintText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '500',
    color: colors.accentText,
    lineHeight: 17,
  },
  noSessionWrap: {
    flex: 1,
    paddingHorizontal: spacing.lg,
    justifyContent: 'center',
  },
  returnBtn: {
    marginTop: spacing.lg,
    backgroundColor: colors.accent,
    paddingHorizontal: spacing.xl,
    minHeight: 48,
    justifyContent: 'center',
    borderRadius: radius.md,
  },
  returnBtnText: {
    color: colors.textOnAccent,
    fontWeight: '700',
    fontSize: 14,
  },
  leaveAfterPayBtn: {
    marginTop: spacing.md,
    backgroundColor: colors.accent,
    paddingHorizontal: spacing.xl,
    minHeight: 44,
    justifyContent: 'center',
    borderRadius: radius.md,
  },
  leaveAfterPayText: {
    color: colors.textOnAccent,
    fontWeight: '700',
    fontSize: 14,
  },
  reviewFormBox: {
    width: '100%',
    backgroundColor: colors.bgSurface,
    borderRadius: radius.md,
    padding: spacing.lg,
    marginTop: spacing.lg,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  reviewFormTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
    textAlign: 'center',
  },
  reviewStarsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: spacing.xs,
    marginTop: spacing.sm,
    marginBottom: spacing.md,
  },
  starTapBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
  },
  reviewInput: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    backgroundColor: colors.bgCanvas,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    minHeight: 76,
    textAlignVertical: 'top',
    fontSize: 14,
    color: colors.textPrimary,
  },
  reviewSubmitBtn: {
    marginTop: spacing.md,
    backgroundColor: colors.bgInverse,
    minHeight: 48,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reviewSubmitText: {
    color: colors.textOnDark,
    fontSize: 14,
    fontWeight: '700',
  },
  reviewDoneBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.bgSurface,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    marginTop: spacing.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  reviewDoneText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.success,
  },
  emptyCard: {
    backgroundColor: colors.bgSurface,
    borderRadius: radius.lg,
    padding: spacing.xxl,
    alignItems: 'center',
    marginTop: spacing.lg,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  emptyIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.bgSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.textPrimary,
    marginTop: spacing.md,
  },
  emptySub: {
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: spacing.xs,
    lineHeight: 19,
  },
  orderCard: {
    backgroundColor: colors.bgSurface,
    borderRadius: radius.md,
    padding: spacing.lg,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  orderHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  orderId: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
    ...typography.tabular,
  },
  orderCustomer: {
    fontSize: 13,
    color: colors.textMuted,
    marginTop: 2,
  },
  orderTotal: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.textPrimary,
    ...typography.tabular,
  },
  stepperRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: spacing.lg,
    backgroundColor: colors.bgSubtle,
    padding: spacing.md,
    borderRadius: radius.md,
  },
  stepItem: {
    alignItems: 'center',
    flex: 1,
  },
  stepDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  stepDotActive: {
    backgroundColor: colors.accent,
  },
  stepInnerDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.textMuted,
  },
  stepLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textMuted,
    textAlign: 'center',
  },
  stepLabelActive: {
    color: colors.textPrimary,
    fontWeight: '700',
  },
  cancelledBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.dangerSoft,
    padding: spacing.md,
    borderRadius: radius.sm,
    marginTop: spacing.md,
    borderLeftWidth: 3,
    borderLeftColor: colors.danger,
  },
  cancelledText: {
    color: colors.danger,
    fontWeight: '700',
    fontSize: 13,
  },
  itemsDivider: {
    height: 1,
    backgroundColor: colors.borderSubtle,
    marginVertical: spacing.md,
  },
  orderItemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
    gap: spacing.md,
  },
  orderItemLeft: {
    flex: 1,
  },
  orderItemRight: {
    alignItems: 'flex-end',
  },
  orderItemName: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  removedNote: {
    fontSize: 12,
    color: colors.danger,
    fontWeight: '500',
    marginTop: 2,
  },
  addedNote: {
    fontSize: 12,
    color: colors.success,
    fontWeight: '500',
    marginTop: 2,
  },
  orderItemPrice: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
    ...typography.tabular,
  },
  paidRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    marginTop: 2,
  },
  paidTag: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.success,
  },
  billWrap: {
    paddingBottom: spacing.xxl,
  },
  billSummaryCard: {
    backgroundColor: colors.bgInverse,
    borderRadius: radius.lg,
    padding: spacing.xl,
  },
  billVenueTitle: {
    color: colors.textMutedOnDark,
    fontSize: 13,
    fontWeight: '600',
  },
  billNumbersRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: spacing.lg,
  },
  billNumLabel: {
    color: colors.textMutedOnDark,
    fontSize: 12,
  },
  billNumVal: {
    color: colors.textOnDark,
    fontSize: 19,
    fontWeight: '700',
    marginTop: spacing.xs,
    ...typography.tabular,
  },
  fullyPaidBox: {
    backgroundColor: colors.successSoft,
    borderRadius: radius.lg,
    padding: spacing.xl,
    alignItems: 'center',
    marginTop: spacing.lg,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  fullyPaidIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.bgSurface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullyPaidTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.success,
    marginTop: spacing.sm,
  },
  fullyPaidSub: {
    fontSize: 13,
    color: colors.textSecondary,
    marginTop: spacing.xs,
    textAlign: 'center',
  },
  splitSection: {
    marginTop: spacing.xl,
  },
  sectionTitle: {
    ...typography.sectionTitle,
    marginBottom: spacing.md,
  },
  payModeRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  payModeCard: {
    flex: 1,
    minHeight: 88,
    backgroundColor: colors.bgSurface,
    borderRadius: radius.md,
    padding: spacing.md,
    borderWidth: 1.5,
    borderColor: colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  payModeCardActive: {
    borderColor: colors.accent,
    backgroundColor: colors.accentSoft,
  },
  payModeTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
    marginTop: spacing.xs,
  },
  payModeDesc: {
    fontSize: 11,
    color: colors.textMuted,
    marginTop: 2,
    textAlign: 'center',
  },
  splitControlCard: {
    backgroundColor: colors.bgSurface,
    borderRadius: radius.md,
    padding: spacing.lg,
    marginTop: spacing.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  stepperTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
    marginBottom: spacing.xs,
  },
  stepperLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  stepperLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
    flex: 1,
  },
  counterGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  counterBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.sm,
    backgroundColor: colors.bgSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  counterVal: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.accent,
    minWidth: 56,
    textAlign: 'center',
    ...typography.tabular,
  },
  perPersonNote: {
    marginTop: spacing.md,
    fontSize: 12,
    color: colors.textMuted,
    fontWeight: '600',
    ...typography.tabular,
  },
  selectableItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 48,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    marginTop: spacing.sm,
  },
  selectableItemActive: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.accent,
  },
  selectableName: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  selectablePrice: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.accent,
    ...typography.tabular,
  },
  payNowBtn: {
    marginTop: spacing.lg,
    backgroundColor: colors.accent,
    borderRadius: radius.md,
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  payNowBtnDisabled: {
    backgroundColor: colors.borderStrong,
  },
  payNowText: {
    color: colors.textOnAccent,
    fontSize: 15,
    fontWeight: '700',
    ...typography.tabular,
  },
  paymentsSection: {
    marginTop: spacing.xl,
  },
  paymentReceiptRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.bgSurface,
    padding: spacing.md,
    borderRadius: radius.md,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  receiptLeft: {
    flex: 1,
    paddingRight: spacing.sm,
  },
  receiptNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  receiptPayer: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  receiptRef: {
    fontSize: 11,
    color: colors.textMuted,
    marginTop: 2,
  },
  receiptAmount: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.success,
    ...typography.tabular,
  },
});
