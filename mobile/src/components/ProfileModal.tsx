import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuthStore } from '../store/useAuthStore';
import { useCartStore } from '../store/useCartStore';
import { useSessionStore } from '../store/useSessionStore';
import { showAppDialog } from '../store/useDialogStore';
import { apiRequest } from '../services/api';
import { OrderHistoryItem, Venue, VenueReview, VenueReviewSummary } from '../types';
import { colors, hitSlop, iconSize, radius, spacing, typography } from '../theme/tokens';

interface Props {
  visible: boolean;
  onClose: () => void;
  onOpenAuth: () => void;
}

const ALLERGY_OPTIONS = ['Laktoz', 'Gluten', 'Kuruyemiş', 'Yumurta', 'Soya', 'Susam'];
const DISLIKE_OPTIONS = ['Soğan', 'Sarımsak', 'Mantar', 'Turşu', 'Domates', 'Jalapeno'];

export const ProfileModal: React.FC<Props> = ({ visible, onClose, onOpenAuth }) => {
  const {
    user,
    savedCards,
    guestAllergies,
    guestDislikes,
    logout,
    updateDietaryPreferences,
    deleteCard,
  } = useAuthStore();

  const [selectedAllergies, setSelectedAllergies] = useState<string[]>([]);
  const [selectedDislikes, setSelectedDislikes] = useState<string[]>([]);
  const [reviews, setReviews] = useState<VenueReview[]>([]);
  const [reviewSummary, setReviewSummary] = useState<VenueReviewSummary | null>(null);
  const [loadingReviews, setLoadingReviews] = useState(false);
  const [reviewsError, setReviewsError] = useState<string | null>(null);
  const [venues, setVenues] = useState<Venue[]>([]);
  const [selectedVenueFilter, setSelectedVenueFilter] = useState<number | 'ALL'>('ALL');
  const [orderHistory, setOrderHistory] = useState<OrderHistoryItem[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [dialogState, setDialogState] = useState<{
    title: string;
    lines: string[];
    isError?: boolean;
  } | null>(null);

  const isBusinessAccount = user?.role === 'RESTAURANT' || user?.role === 'ADMIN';
  const isSystemAdmin = user?.role === 'ADMIN';

  const fetchReviews = useCallback(
    async (venueFilter: number | 'ALL' = selectedVenueFilter) => {
      if (!isBusinessAccount) return;
      setLoadingReviews(true);
      setReviewsError(null);
      try {
        const query =
          isSystemAdmin && venueFilter !== 'ALL' ? `?venueId=${venueFilter}` : '';
        const res = await apiRequest<{
          summary: VenueReviewSummary;
          reviews: VenueReview[];
        }>(`/api/admin/reviews${query}`);
        setReviewSummary(res.summary);
        setReviews(res.reviews || []);
      } catch (err: any) {
        setReviewsError(err.message || 'Yorumlar yüklenemedi.');
      } finally {
        setLoadingReviews(false);
      }
    },
    [isBusinessAccount, isSystemAdmin, selectedVenueFilter]
  );

  useEffect(() => {
    setDialogState(null);
    if (user) {
      setSelectedAllergies(user.allergies || []);
      setSelectedDislikes(user.dislikedIngredients || []);
    } else {
      setSelectedAllergies(guestAllergies);
      setSelectedDislikes(guestDislikes);
    }
  }, [user, guestAllergies, guestDislikes, visible]);

  useEffect(() => {
    if (!visible || !user || isBusinessAccount) return;
    setLoadingHistory(true);
    apiRequest<{ orders: OrderHistoryItem[] }>('/api/orders/my-history')
      .then((res) => setOrderHistory(res.orders || []))
      .catch(() => setOrderHistory([]))
      .finally(() => setLoadingHistory(false));
  }, [visible, user, isBusinessAccount]);

  useEffect(() => {
    if (!visible || !isBusinessAccount) return;
    fetchReviews(selectedVenueFilter);
    if (isSystemAdmin) {
      apiRequest<{ venues: Venue[] }>('/api/venues')
        .then((res) => setVenues(res.venues || []))
        .catch(() => {});
    }
  }, [visible, isBusinessAccount, isSystemAdmin, selectedVenueFilter, fetchReviews]);

  const formatReviewDate = (iso: string): string => {
    try {
      return new Date(iso).toLocaleDateString('tr-TR', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
    } catch {
      return '';
    }
  };

  const toggleItem = (list: string[], item: string, setter: (v: string[]) => void) => {
    setter(list.includes(item) ? list.filter((i) => i !== item) : [...list, item]);
  };

  const handleSavePreferences = async () => {
    const prevAllergies = user ? user.allergies || [] : guestAllergies;
    const prevDislikes = user ? user.dislikedIngredients || [] : guestDislikes;

    const addedAllergies = selectedAllergies.filter((a) => !prevAllergies.includes(a));
    const removedAllergies = prevAllergies.filter((a) => !selectedAllergies.includes(a));
    const addedDislikes = selectedDislikes.filter((d) => !prevDislikes.includes(d));
    const removedDislikes = prevDislikes.filter((d) => !selectedDislikes.includes(d));

    const lines: string[] = [];
    if (addedAllergies.length > 0) {
      lines.push(`Eklenen alerji: ${addedAllergies.join(', ')}`);
    }
    if (removedAllergies.length > 0) {
      lines.push(`Kaldırılan alerji: ${removedAllergies.join(', ')}`);
    }
    if (addedDislikes.length > 0) {
      lines.push(`Eklenen istenmeyen malzeme: ${addedDislikes.join(', ')}`);
    }
    if (removedDislikes.length > 0) {
      lines.push(`Kaldırılan istenmeyen malzeme: ${removedDislikes.join(', ')}`);
    }
    if (lines.length === 0) {
      lines.push('Değişiklik yapılmadı, mevcut tercihleriniz korundu.');
    }

    try {
      await updateDietaryPreferences(selectedAllergies, selectedDislikes);
      setDialogState({
        title: 'Tercihler kaydedildi',
        lines,
      });
    } catch (err: any) {
      setDialogState({
        title: 'Kaydedilemedi',
        lines: [err.message || 'Tercihler güncellenemedi.'],
        isError: true,
      });
    }
  };

  const handleDialogConfirm = () => {
    if (!dialogState) return;
    const wasError = dialogState.isError;
    setDialogState(null);
    if (!wasError) {
      onClose();
    }
  };

  const roleLabel =
    user?.role === 'ADMIN'
      ? 'Sistem yöneticisi'
      : user?.role === 'RESTAURANT'
      ? 'Restoran hesabı'
      : 'Müşteri hesabı';

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={() => {
        if (dialogState) {
          handleDialogConfirm();
        } else {
          onClose();
        }
      }}
    >
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.headerTitle}>
              {user?.role === 'ADMIN'
                ? 'Yönetici hesabı ve yorumlar'
                : user?.role === 'RESTAURANT'
                ? 'İşletme hesabı ve yorumlar'
                : user
                ? 'Hesap ve tercihler'
                : 'Misafir'}
            </Text>
            <Pressable
              onPress={onClose}
              style={({ pressed }) => [styles.closeBtn, pressed && styles.pressedSoft]}
              accessibilityLabel="Kapat"
            >
              <Ionicons name="close" size={iconSize.md} color={colors.textPrimary} />
            </Pressable>
          </View>

          <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
            {user ? (
              <View style={styles.userCard}>
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>
                    {user.fullName.slice(0, 1).toUpperCase()}
                  </Text>
                </View>
                <View style={styles.userInfoCol}>
                  <Text style={styles.userName}>{user.fullName}</Text>
                  <Text style={styles.userEmail}>{user.email}</Text>
                  <Text style={styles.roleBadge}>{roleLabel}</Text>
                </View>
                <Pressable
                  onPress={logout}
                  style={({ pressed }) => [styles.logoutBtn, pressed && styles.pressedSoft]}
                >
                  <Text style={styles.logoutText}>Çıkış</Text>
                </Pressable>
              </View>
            ) : (
              <View style={styles.guestCard}>
                <Text style={styles.guestTitle}>Henüz giriş yapmadınız</Text>
                <Text style={styles.guestSub}>
                  Menüleri inceleyebilir, giriş yapmadan sipariş ve ödeme yapabilirsiniz. Alerjen ve
                  malzeme tercihlerinizi belirlemek için giriş yapmanız gerekir.
                </Text>
                <Pressable
                  style={({ pressed }) => [styles.primaryBtn, pressed && styles.pressedAccent]}
                  onPress={() => {
                    onClose();
                    onOpenAuth();
                  }}
                >
                  <Text style={styles.primaryBtnText}>Giriş yap</Text>
                </Pressable>
              </View>
            )}

            {isBusinessAccount ? (
              <View style={styles.reviewsSection}>
                {isSystemAdmin && venues.length > 1 && (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.venueFilterRow}
                  >
                    <Pressable
                      style={({ pressed }) => [
                        styles.filterChip,
                        selectedVenueFilter === 'ALL' && styles.venueChipActive,
                        pressed && styles.pressedSoft,
                      ]}
                      hitSlop={hitSlop}
                      onPress={() => setSelectedVenueFilter('ALL')}
                    >
                      <Text
                        style={[
                          styles.filterChipText,
                          selectedVenueFilter === 'ALL' && styles.filterChipTextActive,
                        ]}
                      >
                        Tüm mekanlar
                      </Text>
                    </Pressable>
                    {venues.map((v) => {
                      const active = selectedVenueFilter === v.id;
                      return (
                        <Pressable
                          key={v.id}
                          style={({ pressed }) => [
                            styles.filterChip,
                            active && styles.venueChipActive,
                            pressed && styles.pressedSoft,
                          ]}
                          hitSlop={hitSlop}
                          onPress={() => setSelectedVenueFilter(v.id)}
                        >
                          <Text
                            style={[styles.filterChipText, active && styles.filterChipTextActive]}
                          >
                            {v.name}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                )}

                <View style={styles.reviewSectionHeader}>
                  <Text style={styles.reviewSectionHeading}>Müşteri değerlendirmeleri</Text>
                  <Pressable
                    style={({ pressed }) => [styles.refreshReviewsBtn, pressed && styles.pressedSoft]}
                    onPress={() => fetchReviews(selectedVenueFilter)}
                    disabled={loadingReviews}
                    accessibilityLabel="Yorumları yenile"
                  >
                    <Ionicons name="refresh-outline" size={iconSize.sm} color={colors.accent} />
                    <Text style={styles.refreshReviewsText}>Yenile</Text>
                  </Pressable>
                </View>

                {reviewSummary && (
                  <View style={styles.summaryCard}>
                    <View style={styles.summaryLeft}>
                      <Text style={styles.avgRatingNum}>
                        {reviewSummary.averageRating.toFixed(1)}
                      </Text>
                      <View style={styles.starsRow}>
                        {[1, 2, 3, 4, 5].map((n) => (
                          <Ionicons
                            key={n}
                            name={
                              n <= Math.round(reviewSummary.averageRating) ? 'star' : 'star-outline'
                            }
                            size={iconSize.sm}
                            color={colors.warning}
                          />
                        ))}
                      </View>
                      <Text style={styles.totalReviewsText}>
                        {reviewSummary.totalReviews} değerlendirme
                      </Text>
                    </View>

                    <View style={styles.summaryBars}>
                      {(['5', '4', '3', '2', '1'] as const).map((starKey) => {
                        const count = reviewSummary.distribution[starKey] || 0;
                        const pct =
                          reviewSummary.totalReviews > 0
                            ? Math.round((count / reviewSummary.totalReviews) * 100)
                            : 0;
                        return (
                          <View key={starKey} style={styles.distRow}>
                            <Text style={styles.distLabel}>{starKey}</Text>
                            <View style={styles.distTrack}>
                              <View style={[styles.distFill, { width: `${pct}%` }]} />
                            </View>
                            <Text style={styles.distCount}>{count}</Text>
                          </View>
                        );
                      })}
                    </View>
                  </View>
                )}

                <Text style={styles.sectionTitle}>Güncel yorumlar</Text>

                {loadingReviews ? (
                  <View style={styles.reviewsStateCard}>
                    <ActivityIndicator color={colors.accent} />
                    <Text style={styles.reviewsStateText}>Yorumlar yükleniyor</Text>
                  </View>
                ) : reviewsError ? (
                  <View style={styles.reviewsStateCard}>
                    <Text style={styles.reviewsErrorText}>{reviewsError}</Text>
                    <Pressable
                      style={({ pressed }) => [styles.retryBtn, pressed && styles.pressedSoft]}
                      onPress={() => fetchReviews(selectedVenueFilter)}
                    >
                      <Text style={styles.retryBtnText}>Tekrar dene</Text>
                    </Pressable>
                  </View>
                ) : reviews.length === 0 ? (
                  <View style={styles.reviewsStateCard}>
                    <Ionicons
                      name="chatbubble-outline"
                      size={iconSize.md}
                      color={colors.textMuted}
                    />
                    <Text style={styles.reviewsStateText}>Henüz müşteri yorumu bulunmuyor.</Text>
                  </View>
                ) : (
                  reviews.map((rev) => (
                    <View key={rev.id} style={styles.reviewCard}>
                      <View style={styles.reviewTopRow}>
                        <View style={styles.reviewMetaCol}>
                          <Text style={styles.reviewerName}>{rev.customerName}</Text>
                          <Text style={styles.reviewDate}>
                            {isSystemAdmin && selectedVenueFilter === 'ALL' && rev.venueName
                              ? `${rev.venueName}, ${formatReviewDate(rev.createdAt)}`
                              : formatReviewDate(rev.createdAt)}
                          </Text>
                        </View>
                        <View style={styles.reviewStarsWrap}>
                          <View style={styles.starsRow}>
                            {[1, 2, 3, 4, 5].map((n) => (
                              <Ionicons
                                key={n}
                                name={n <= rev.rating ? 'star' : 'star-outline'}
                                size={iconSize.sm}
                                color={n <= rev.rating ? colors.warning : colors.borderStrong}
                              />
                            ))}
                          </View>
                          <Text style={styles.reviewScoreText}>{rev.rating}/5</Text>
                        </View>
                      </View>
                      <Text style={styles.reviewComment}>{rev.comment}</Text>
                    </View>
                  ))
                )}
              </View>
            ) : user ? (
              <>
                <Text style={styles.sectionTitle}>Alerjilerim</Text>
                <View style={styles.chipWrap}>
                  {ALLERGY_OPTIONS.map((alg) => {
                    const active = selectedAllergies.includes(alg);
                    return (
                      <Pressable
                        key={alg}
                        onPress={() => toggleItem(selectedAllergies, alg, setSelectedAllergies)}
                        hitSlop={hitSlop}
                        style={({ pressed }) => [
                          styles.filterChip,
                          active && styles.filterChipDanger,
                          pressed && styles.pressedSoft,
                        ]}
                      >
                        {active && (
                          <Ionicons
                            name="alert-circle"
                            size={iconSize.sm}
                            color={colors.textOnAccent}
                          />
                        )}
                        <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                          {alg}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <Text style={styles.sectionTitle}>İstemediğim malzemeler</Text>
                <View style={styles.chipWrap}>
                  {DISLIKE_OPTIONS.map((dis) => {
                    const active = selectedDislikes.includes(dis);
                    return (
                      <Pressable
                        key={dis}
                        onPress={() => toggleItem(selectedDislikes, dis, setSelectedDislikes)}
                        hitSlop={hitSlop}
                        style={({ pressed }) => [
                          styles.filterChip,
                          active && styles.filterChipInverse,
                          pressed && styles.pressedSoft,
                        ]}
                      >
                        {active && (
                          <Ionicons name="close" size={iconSize.sm} color={colors.textOnDark} />
                        )}
                        <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                          {dis}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <Pressable
                  style={({ pressed }) => [styles.savePrefBtn, pressed && styles.pressedDark]}
                  onPress={handleSavePreferences}
                >
                  <Text style={styles.savePrefText}>Tercihleri kaydet</Text>
                </Pressable>

                {user && (
                  <>
                    <Text style={styles.sectionTitle}>Kayıtlı ödeme kartlarım</Text>
                    {savedCards.length === 0 ? (
                      <Text style={styles.mutedText}>
                        Henüz kayıtlı kartınız yok. Ödeme sırasında kartınızı güvenli token ile
                        kaydedebilirsiniz.
                      </Text>
                    ) : (
                      savedCards.map((card) => (
                        <View key={card.id} style={styles.cardRow}>
                          <View style={styles.cardInfoCol}>
                            <Text style={styles.cardTitle}>
                              {card.card_brand}  {card.masked_pan}
                            </Text>
                            <Text style={styles.cardSub}>
                              {card.card_holder}, SKT {card.expiry_month}/{card.expiry_year}
                            </Text>
                          </View>
                          <Pressable
                            onPress={() => {
                              showAppDialog({
                                variant: 'warning',
                                confirmTone: 'danger',
                                title: 'Kartı sil',
                                lines: [
                                  `${card.masked_pan} numaralı kayıtlı kartı silmek istediğinize emin misiniz?`,
                                ],
                                cancelLabel: 'Vazgeç',
                                confirmLabel: 'Sil',
                                onConfirm: async () => {
                                  try {
                                    await deleteCard(card.id);
                                  } catch (err: any) {
                                    setDialogState({
                                      title: 'Kart silinemedi',
                                      lines: [err?.message || 'Lütfen tekrar deneyin.'],
                                      isError: true,
                                    });
                                  }
                                },
                              });
                            }}
                            style={({ pressed }) => [styles.deleteCardBtn, pressed && styles.pressedSoft]}
                            accessibilityLabel="Kartı sil"
                          >
                            <Ionicons name="trash-outline" size={iconSize.md} color={colors.danger} />
                          </Pressable>
                        </View>
                      ))
                    )}

                    <View style={{ height: 1, backgroundColor: colors.borderSubtle, marginVertical: spacing.lg }} />
                    <Text style={styles.sectionTitle}>Geçmiş siparişlerim</Text>
                    {loadingHistory ? (
                      <ActivityIndicator size="small" color={colors.accent} />
                    ) : orderHistory.length === 0 ? (
                      <Text style={styles.mutedText}>Henüz geçmiş siparişiniz bulunmuyor.</Text>
                    ) : (
                      orderHistory.map((ord) => {
                        const sessionState = useSessionStore.getState();
                        const canReorder = sessionState.venue?.id === ord.venueId && ord.items.length > 0;
                        return (
                          <View key={ord.id} style={styles.cardRow}>
                            <View style={styles.cardInfoCol}>
                              <Text style={styles.cardTitle}>
                                {ord.venueName} — {ord.totalAmount.toFixed(0)} ₺
                              </Text>
                              <Text style={styles.cardSub}>
                                {ord.items.map((i) => `${i.quantity}x ${i.productName}`).join(', ')}
                              </Text>
                              {ord.cancelReason ? (
                                <Text style={[styles.cardSub, { color: colors.danger }]}>
                                  İptal nedeni: {ord.cancelReason}
                                </Text>
                              ) : null}
                            </View>
                            {canReorder ? (
                              <Pressable
                                style={({ pressed }) => [
                                  {
                                    backgroundColor: colors.accentSoft,
                                    paddingHorizontal: spacing.sm,
                                    paddingVertical: 6,
                                    borderRadius: radius.sm,
                                  },
                                  pressed && styles.pressedSoft,
                                ]}
                                onPress={() => {
                                  const prodMap = new Map(sessionState.products.map((p) => [p.id, p]));
                                  let added = 0;
                                  for (const it of ord.items) {
                                    const prod = prodMap.get(it.productId);
                                    if (prod && prod.isAvailable) {
                                      useCartStore.getState().addItem({
                                        product: prod,
                                        quantity: it.quantity,
                                        removedIngredients: it.removedIngredients || [],
                                        addedExtras: it.addedExtras || [],
                                        itemNote: '',
                                      });
                                      added += 1;
                                    }
                                  }
                                  if (added > 0) {
                                    onClose();
                                    showAppDialog({
                                      variant: 'success',
                                      title: 'Sepete eklendi',
                                      lines: [`${added} ürün tekrar sepetinize eklendi.`],
                                    });
                                  }
                                }}
                              >
                                <Text style={{ fontSize: 11, fontWeight: '700', color: colors.accentText }}>
                                  Tekrar
                                </Text>
                              </Pressable>
                            ) : null}
                          </View>
                        );
                      })
                    )}
                  </>
                )}
              </>
            ) : null}

            <View style={{ height: spacing.xxl }} />
          </ScrollView>
        </View>

        {dialogState && (
          <View style={styles.dialogOverlay}>
            <View style={styles.dialogCard}>
              <View
                style={[
                  styles.dialogIconCircle,
                  dialogState.isError && styles.dialogIconCircleError,
                ]}
              >
                <Ionicons
                  name={dialogState.isError ? 'alert-circle-outline' : 'checkmark'}
                  size={iconSize.lg}
                  color={dialogState.isError ? colors.danger : colors.accent}
                />
              </View>
              <Text style={styles.dialogTitle}>{dialogState.title}</Text>
              <View style={styles.dialogLinesBox}>
                {dialogState.lines.map((line, idx) => (
                  <Text key={idx} style={styles.dialogLineText}>
                    {line}
                  </Text>
                ))}
              </View>
              <Pressable
                style={({ pressed }) => [
                  styles.dialogConfirmBtn,
                  pressed && styles.pressedSoft,
                ]}
                onPress={handleDialogConfirm}
              >
                <Text style={styles.dialogConfirmText}>Tamam</Text>
              </Pressable>
            </View>
          </View>
        )}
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
  pressedDark: {
    opacity: 0.88,
  },
  pressedAccent: {
    backgroundColor: colors.accentPressed,
  },
  sheet: {
    backgroundColor: colors.bgCanvas,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    maxHeight: '90%',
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
  headerTitle: {
    ...typography.title,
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
  userCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.bgSurface,
    padding: spacing.md,
    borderRadius: radius.md,
    marginTop: spacing.lg,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: colors.textOnAccent,
    fontSize: 19,
    fontWeight: '700',
  },
  userInfoCol: {
    flex: 1,
  },
  userName: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  userEmail: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 1,
  },
  roleBadge: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.accent,
    marginTop: 2,
  },
  logoutBtn: {
    backgroundColor: colors.dangerSoft,
    paddingHorizontal: spacing.md,
    minHeight: 40,
    justifyContent: 'center',
    borderRadius: radius.sm,
  },
  logoutText: {
    color: colors.danger,
    fontWeight: '700',
    fontSize: 12,
  },
  guestCard: {
    backgroundColor: colors.bgSurface,
    borderRadius: radius.md,
    padding: spacing.lg,
    marginTop: spacing.lg,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  guestTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  guestSub: {
    fontSize: 13,
    color: colors.textSecondary,
    lineHeight: 19,
    marginTop: spacing.xs,
    marginBottom: spacing.md,
  },
  primaryBtn: {
    backgroundColor: colors.accent,
    borderRadius: radius.md,
    minHeight: 48,
    justifyContent: 'center',
    alignItems: 'center',
  },
  primaryBtnText: {
    color: colors.textOnAccent,
    fontWeight: '700',
    fontSize: 15,
  },
  sectionTitle: {
    ...typography.sectionTitle,
    marginTop: spacing.xl,
    marginBottom: spacing.sm,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    minHeight: 38,
    borderRadius: radius.pill,
    backgroundColor: colors.bgSurface,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  filterChipDanger: {
    backgroundColor: colors.danger,
    borderColor: colors.danger,
  },
  filterChipInverse: {
    backgroundColor: colors.bgInverse,
    borderColor: colors.bgInverse,
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  filterChipTextActive: {
    color: colors.textOnAccent,
  },
  savePrefBtn: {
    marginTop: spacing.lg,
    backgroundColor: colors.bgInverse,
    borderRadius: radius.md,
    minHeight: 48,
    justifyContent: 'center',
    alignItems: 'center',
  },
  savePrefText: {
    color: colors.textOnDark,
    fontSize: 14,
    fontWeight: '700',
  },
  mutedText: {
    fontSize: 13,
    color: colors.textMuted,
    lineHeight: 19,
  },
  cardRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.bgSurface,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    marginBottom: spacing.sm,
  },
  cardInfoCol: {
    flex: 1,
    paddingRight: spacing.sm,
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
    ...typography.tabular,
  },
  cardSub: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 2,
  },
  deleteCardBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dialogOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 50,
    backgroundColor: colors.scrim,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl,
  },
  dialogCard: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: colors.bgSurface,
    borderRadius: radius.lg,
    padding: spacing.xl,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  dialogIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  dialogIconCircleError: {
    backgroundColor: colors.dangerSoft,
  },
  dialogTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.textPrimary,
    textAlign: 'center',
    marginBottom: spacing.md,
  },
  dialogLinesBox: {
    width: '100%',
    backgroundColor: colors.bgCanvas,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.xs,
    marginBottom: spacing.lg,
  },
  dialogLineText: {
    fontSize: 13,
    color: colors.textSecondary,
    lineHeight: 19,
    textAlign: 'center',
  },
  dialogConfirmBtn: {
    alignSelf: 'center',
    minHeight: 44,
    minWidth: 136,
    paddingHorizontal: spacing.xl,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.accent,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dialogConfirmText: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.accentText,
  },
  reviewsSection: {
    marginTop: spacing.md,
  },
  venueFilterRow: {
    gap: spacing.sm,
    paddingVertical: spacing.xs,
  },
  venueChipActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  reviewSectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.md,
    marginBottom: spacing.sm,
  },
  reviewSectionHeading: {
    ...typography.sectionTitle,
  },
  refreshReviewsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    minHeight: 44,
    paddingHorizontal: spacing.sm,
  },
  refreshReviewsText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.accent,
  },
  summaryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
    backgroundColor: colors.bgSurface,
    borderRadius: radius.md,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  summaryLeft: {
    alignItems: 'center',
    minWidth: 96,
  },
  avgRatingNum: {
    fontSize: 32,
    fontWeight: '700',
    color: colors.textPrimary,
    ...typography.tabular,
  },
  starsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    marginTop: spacing.xs,
  },
  totalReviewsText: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: spacing.xs,
    fontWeight: '500',
    ...typography.tabular,
  },
  summaryBars: {
    flex: 1,
    gap: 6,
  },
  distRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  distLabel: {
    width: 12,
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
    textAlign: 'right',
    ...typography.tabular,
  },
  distTrack: {
    flex: 1,
    height: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.bgSubtle,
    overflow: 'hidden',
  },
  distFill: {
    height: '100%',
    borderRadius: radius.pill,
    backgroundColor: colors.warning,
  },
  distCount: {
    width: 20,
    fontSize: 12,
    fontWeight: '600',
    color: colors.textMuted,
    textAlign: 'right',
    ...typography.tabular,
  },
  reviewsStateCard: {
    backgroundColor: colors.bgSurface,
    borderRadius: radius.md,
    padding: spacing.xl,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    alignItems: 'center',
    gap: spacing.sm,
  },
  reviewsStateText: {
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  reviewsErrorText: {
    fontSize: 13,
    color: colors.danger,
    textAlign: 'center',
    fontWeight: '600',
  },
  retryBtn: {
    minHeight: 44,
    paddingHorizontal: spacing.lg,
    justifyContent: 'center',
    borderRadius: radius.sm,
    backgroundColor: colors.accentSoft,
  },
  retryBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.accentText,
  },
  reviewCard: {
    backgroundColor: colors.bgSurface,
    borderRadius: radius.md,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    marginBottom: spacing.sm,
  },
  reviewTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  reviewMetaCol: {
    flex: 1,
  },
  reviewerName: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  reviewDate: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 2,
  },
  reviewStarsWrap: {
    alignItems: 'flex-end',
  },
  reviewScoreText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textSecondary,
    marginTop: 2,
    ...typography.tabular,
  },
  reviewComment: {
    fontSize: 14,
    color: colors.textSecondary,
    lineHeight: 20,
  },
});
