import React, { MutableRefObject, useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { apiRequest } from '../services/api';
import { USER_ROLE_LABELS, VenueReview, VenueReviewSummary } from '../types';
import { useAuthStore } from '../store/useAuthStore';
import { showAppDialog, showErrorDialog } from '../store/useDialogStore';
import { colors, hitSlop, iconSize, radius, spacing, typography } from '../theme/tokens';

interface Props {
  onLogout: () => void;
  backHandlerRef?: MutableRefObject<(() => boolean) | null>;
}

interface OverviewRestaurant {
  id: number;
  slug: string;
  name: string;
  description: string;
  address: string;
  coverImage: string;
  isOpen: boolean;
  totalRevenue: number;
  totalOrders: number;
  averageRating: number;
  totalReviews: number;
  ratingDistribution: Record<'1' | '2' | '3' | '4' | '5', number>;
}

interface OverviewSummary {
  totalRevenue: number;
  totalOrders: number;
  totalVenues: number;
  totalReviews: number;
  averageRating: number;
}

export const SystemAdminScreen: React.FC<Props> = ({ onLogout, backHandlerRef }) => {
  const user = useAuthStore((s) => s.user);
  const [tab, setTab] = useState<'RESTAURANTS' | 'REVIEWS'>('RESTAURANTS');
  const [selectedVenueId, setSelectedVenueId] = useState<number | 'ALL'>('ALL');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [summary, setSummary] = useState<OverviewSummary | null>(null);
  const [restaurants, setRestaurants] = useState<OverviewRestaurant[]>([]);
  const [reviewsSummary, setReviewsSummary] = useState<VenueReviewSummary | null>(null);
  const [reviews, setReviews] = useState<VenueReview[]>([]);
  const [showAddVenueModal, setShowAddVenueModal] = useState(false);
  const [newVenueName, setNewVenueName] = useState('');
  const [newVenueAddress, setNewVenueAddress] = useState('');
  const [newVenueDesc, setNewVenueDesc] = useState('');
  const [savingVenue, setSavingVenue] = useState(false);

  const loadOverview = useCallback(
    async (venueFilter: number | 'ALL' = selectedVenueId, isPull = false) => {
      if (isPull) {
        setRefreshing(true);
      } else if (!summary) {
        setLoading(true);
      }
      try {
        const query = venueFilter !== 'ALL' ? `?venueId=${venueFilter}` : '';
        const res = await apiRequest<{
          summary: OverviewSummary;
          restaurants: OverviewRestaurant[];
          reviewsSummary: VenueReviewSummary;
          reviews: VenueReview[];
        }>(`/api/admin/overview${query}`);
        setSummary(res.summary);
        setRestaurants(res.restaurants || []);
        setReviewsSummary(res.reviewsSummary);
        setReviews(res.reviews || []);
      } catch (err: any) {
        showErrorDialog('Rapor yüklenemedi', err?.message || 'Yönetici özeti alınamadı.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [selectedVenueId, summary]
  );

  useEffect(() => {
    loadOverview(selectedVenueId, false);
  }, [selectedVenueId]);

  const selectedRestaurant =
    selectedVenueId !== 'ALL'
      ? restaurants.find((r) => r.id === selectedVenueId) || null
      : null;
  const isInRestaurant = tab === 'REVIEWS' && selectedVenueId !== 'ALL';

  const handleBackToRestaurants = useCallback(() => {
    setSelectedVenueId('ALL');
    setTab('RESTAURANTS');
  }, []);

  useEffect(() => {
    if (!backHandlerRef) return;
    backHandlerRef.current = () => {
      if (tab === 'REVIEWS') {
        handleBackToRestaurants();
        return true;
      }
      return false;
    };
    return () => {
      if (backHandlerRef) backHandlerRef.current = null;
    };
  }, [backHandlerRef, tab, handleBackToRestaurants]);

  const handleCreateVenue = async () => {
    if (!newVenueName.trim()) {
      showErrorDialog('Eksik bilgi', 'Restoran adı zorunludur.');
      return;
    }
    setSavingVenue(true);
    try {
      await apiRequest('/api/admin/venues', {
        method: 'POST',
        body: {
          name: newVenueName.trim(),
          address: newVenueAddress.trim(),
          description: newVenueDesc.trim(),
        },
      });
      setShowAddVenueModal(false);
      setNewVenueName('');
      setNewVenueAddress('');
      setNewVenueDesc('');
      await loadOverview(selectedVenueId, false);
    } catch (err: any) {
      showErrorDialog('Restoran eklenemedi', err?.message || 'Bir hata oluştu.');
    } finally {
      setSavingVenue(false);
    }
  };

  const handleToggleVenueStatus = async (rest: OverviewRestaurant) => {
    try {
      await apiRequest(`/api/admin/venues/${rest.id}/status`, {
        method: 'PATCH',
        body: { isOpen: !rest.isOpen },
      });
      await loadOverview(selectedVenueId, false);
    } catch (err: any) {
      showErrorDialog('Durum güncellenemedi', err?.message || 'Bir hata oluştu.');
    }
  };

  const handleToggleReviewVisibility = async (rev: VenueReview) => {
    try {
      await apiRequest(`/api/admin/reviews/${rev.id}/visibility`, {
        method: 'PATCH',
        body: { isHidden: !rev.isHidden },
      });
      await loadOverview(selectedVenueId, false);
    } catch (err: any) {
      showErrorDialog('Güncellenemedi', err?.message || 'Yorum görünürlüğü değiştirilemedi.');
    }
  };

  const handleDeleteReview = (rev: VenueReview) => {
    showAppDialog({
      variant: 'warning',
      confirmTone: 'danger',
      title: 'Yorumu sil',
      lines: ['Bu müşteri yorumunu kalıcı olarak silmek istediğinize emin misiniz?'],
      cancelLabel: 'Vazgeç',
      confirmLabel: 'Sil',
      onConfirm: async () => {
        try {
          await apiRequest(`/api/admin/reviews/${rev.id}`, { method: 'DELETE' });
          await loadOverview(selectedVenueId, false);
        } catch (err: any) {
          showErrorDialog('Silinemedi', err?.message || 'Yorum silinemedi.');
        }
      },
    });
  };

  const formatDate = (iso: string) => {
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

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        {isInRestaurant ? (
          <Pressable
            hitSlop={hitSlop}
            style={({ pressed }) => [styles.backBtn, pressed && styles.pressedSoft]}
            onPress={handleBackToRestaurants}
            accessibilityLabel="Restoranlara dön"
          >
            <Ionicons name="arrow-back" size={iconSize.md} color={colors.textOnDark} />
          </Pressable>
        ) : null}
        <View style={styles.headerLeft}>
          <View style={styles.headerTitleRow}>
            <Text style={styles.headerTitle}>Sistem Yönetici Paneli</Text>
            {user?.role ? (
              <View style={styles.rolePill}>
                <Text style={styles.rolePillText}>{USER_ROLE_LABELS[user.role]}</Text>
              </View>
            ) : null}
          </View>
          <Text style={styles.headerSub} numberOfLines={1}>
            {isInRestaurant && selectedRestaurant
              ? selectedRestaurant.name
              : 'Restoran ciroları, yıldız puanları ve müşteri yorumları'}
          </Text>
        </View>
        <Pressable
          style={({ pressed }) => [styles.logoutBtn, pressed && styles.pressedSoft]}
          onPress={onLogout}
          accessibilityLabel="Çıkış yap"
        >
          <Ionicons name="log-out-outline" size={iconSize.sm} color={colors.textOnDark} />
          <Text style={styles.logoutText}>Çıkış</Text>
        </Pressable>
      </View>

      {isInRestaurant && selectedRestaurant ? (
        <View style={styles.kpiRow}>
          <View style={styles.kpiCard}>
            <Text style={styles.kpiVal}>
              {Number(selectedRestaurant.totalRevenue || 0).toFixed(0)} ₺
            </Text>
            <Text style={styles.kpiLabel}>Toplam ciro</Text>
          </View>
          <View style={styles.kpiCard}>
            <View style={styles.kpiStarRow}>
              <Ionicons name="star" size={iconSize.sm} color={colors.warning} />
              <Text style={styles.kpiVal}>
                {Number(selectedRestaurant.averageRating || 0).toFixed(1)}
              </Text>
            </View>
            <Text style={styles.kpiLabel}>Ortalama puan</Text>
          </View>
          <View style={styles.kpiCard}>
            <Text style={styles.kpiVal}>{selectedRestaurant.totalReviews}</Text>
            <Text style={styles.kpiLabel}>Toplam yorum</Text>
          </View>
        </View>
      ) : null}

      <View style={styles.tabs}>
        {!isInRestaurant ? (
          <View style={[styles.tabItem, styles.tabItemActive]}>
            <Text style={[styles.tabText, styles.tabTextActive]}>
              Restoranlar ({restaurants.length})
            </Text>
          </View>
        ) : (
          <View style={[styles.tabItem, styles.tabItemActive]}>
            <Text style={[styles.tabText, styles.tabTextActive]}>
              Yorumlar ({selectedRestaurant?.totalReviews ?? reviews.length})
            </Text>
          </View>
        )}
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadOverview(selectedVenueId, true)}
            tintColor={colors.accent}
          />
        }
      >
        {loading && !summary ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="small" color={colors.accent} />
            <Text style={styles.stateText}>Özet veriler yükleniyor...</Text>
          </View>
        ) : !isInRestaurant ? (
          <>
            <Pressable
              style={({ pressed }) => [
                {
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  backgroundColor: colors.accent,
                  borderRadius: radius.md,
                  paddingVertical: 12,
                  marginBottom: spacing.md,
                },
                pressed && styles.pressedSoft,
              ]}
              onPress={() => setShowAddVenueModal(true)}
            >
              <Ionicons name="add-circle-outline" size={iconSize.md} color={colors.textOnAccent} />
              <Text style={{ color: colors.textOnAccent, fontSize: 14, fontWeight: '700' }}>
                Yeni Restoran Ekle
              </Text>
            </Pressable>
            {restaurants.length === 0 ? (
            <View style={styles.centerBox}>
              <Text style={styles.stateText}>Kayıtlı restoran bulunmuyor.</Text>
            </View>
          ) : (
            restaurants.map((rest) => (
              <Pressable
                key={rest.id}
                style={({ pressed }) => [styles.restCard, pressed && styles.pressedSoft]}
                onPress={() => {
                  setSelectedVenueId(rest.id);
                  setTab('REVIEWS');
                }}
              >
                <View style={styles.restTop}>
                  {rest.coverImage ? (
                    <Image
                      source={{ uri: rest.coverImage }}
                      style={styles.restImg}
                      resizeMode="cover"
                    />
                  ) : (
                    <View style={styles.restImgFallback}>
                      <Ionicons
                        name="restaurant-outline"
                        size={iconSize.md}
                        color={colors.textMuted}
                      />
                    </View>
                  )}
                  <View style={styles.restInfo}>
                    <Text style={styles.restName} numberOfLines={1}>
                      {rest.name}
                    </Text>
                    <Text style={styles.restAddr} numberOfLines={1}>
                      {rest.address}
                    </Text>
                    <View style={styles.starsRow}>
                      {[1, 2, 3, 4, 5].map((n) => (
                        <Ionicons
                          key={n}
                          name={n <= Math.round(rest.averageRating) ? 'star' : 'star-outline'}
                          size={iconSize.sm}
                          color={n <= Math.round(rest.averageRating) ? colors.warning : colors.borderStrong}
                        />
                      ))}
                      <Text style={styles.ratingValue}>
                        {rest.averageRating.toFixed(1)} ({rest.totalReviews} yorum)
                      </Text>
                    </View>
                  </View>
                </View>

                <View style={styles.restMetricsRow}>
                  <View style={styles.metricCol}>
                    <Text style={styles.metricLabel}>Toplam ciro</Text>
                    <Text style={styles.metricVal}>{rest.totalRevenue.toFixed(2)} ₺</Text>
                  </View>
                  <View style={styles.metricCol}>
                    <Text style={styles.metricLabel}>Toplam sipariş</Text>
                    <Text style={styles.metricVal}>{rest.totalOrders}</Text>
                  </View>
                  <View style={styles.metricActionCol}>
                    <Pressable
                      hitSlop={hitSlop}
                      onPress={(e) => {
                        e.stopPropagation();
                        handleToggleVenueStatus(rest);
                      }}
                      style={{
                        paddingHorizontal: 8,
                        paddingVertical: 4,
                        borderRadius: radius.pill,
                        backgroundColor: rest.isOpen ? colors.accentSoft : colors.dangerSoft,
                        marginRight: 4,
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 10,
                          fontWeight: '700',
                          color: rest.isOpen ? colors.accentText : colors.danger,
                        }}
                      >
                        {rest.isOpen ? 'Açık' : 'Kapalı'}
                      </Text>
                    </Pressable>
                    <Text style={styles.viewReviewsLink}>Yorumları gör</Text>
                    <Ionicons name="chevron-forward" size={iconSize.sm} color={colors.accent} />
                  </View>
                </View>
              </Pressable>
            ))
          )}
          </>
        ) : (
          <View>
            {restaurants.length > 1 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.filterChipsRow}
                style={styles.filterScroll}
              >
                {restaurants.map((r) => {
                  const active = selectedVenueId === r.id;
                  return (
                    <Pressable
                      key={r.id}
                      hitSlop={hitSlop}
                      style={({ pressed }) => [
                        styles.filterChip,
                        active && styles.filterChipActive,
                        pressed && styles.pressedSoft,
                      ]}
                      onPress={() => setSelectedVenueId(r.id)}
                    >
                      <Text
                        style={[
                          styles.filterChipText,
                          active && styles.filterChipTextActive,
                        ]}
                      >
                        {r.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            ) : null}

            {reviewsSummary ? (
              <View style={styles.summaryCard}>
                <View style={styles.summaryLeft}>
                  <Text style={styles.avgBig}>{reviewsSummary.averageRating.toFixed(1)}</Text>
                  <View style={styles.starsRow}>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <Ionicons
                        key={n}
                        name={n <= Math.round(reviewsSummary.averageRating) ? 'star' : 'star-outline'}
                        size={iconSize.sm}
                        color={colors.warning}
                      />
                    ))}
                  </View>
                  <Text style={styles.totalRevCaption}>
                    {reviewsSummary.totalReviews} değerlendirme
                  </Text>
                </View>

                <View style={styles.summaryBars}>
                  {(['5', '4', '3', '2', '1'] as const).map((starKey) => {
                    const count = reviewsSummary.distribution[starKey] || 0;
                    const pct =
                      reviewsSummary.totalReviews > 0
                        ? Math.round((count / reviewsSummary.totalReviews) * 100)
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
            ) : null}

            {reviews.length === 0 ? (
              <View style={styles.centerBox}>
                <Ionicons name="chatbubble-outline" size={iconSize.md} color={colors.textMuted} />
                <Text style={styles.stateText}>Seçili filtrede yorum bulunmuyor.</Text>
              </View>
            ) : (
              reviews.map((rev) => (
                <View key={rev.id} style={styles.reviewCard}>
                  <View style={styles.reviewTop}>
                    <View style={styles.reviewMeta}>
                      <Text style={styles.reviewerName}>{rev.customerName}</Text>
                      <Text style={styles.reviewDate}>{formatDate(rev.createdAt)}</Text>
                    </View>
                    <View style={styles.reviewScoreBox}>
                      <Ionicons name="star" size={iconSize.sm} color={colors.warning} />
                      <Text style={styles.reviewScoreText}>{rev.rating}/5</Text>
                    </View>
                  </View>
                  <Text style={styles.reviewComment}>
                    {rev.isHidden ? '[Gizli] ' : ''}
                    {rev.comment}
                  </Text>
                  <View
                    style={{
                      flexDirection: 'row',
                      gap: spacing.sm,
                      marginTop: spacing.sm,
                      justifyContent: 'flex-end',
                    }}
                  >
                    <Pressable
                      onPress={() => handleToggleReviewVisibility(rev)}
                      style={{
                        paddingHorizontal: spacing.sm,
                        paddingVertical: 5,
                        borderRadius: radius.sm,
                        backgroundColor: colors.bgSubtle,
                      }}
                    >
                      <Text style={{ fontSize: 11, fontWeight: '700', color: colors.textSecondary }}>
                        {rev.isHidden ? 'Göster' : 'Gizle'}
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => handleDeleteReview(rev)}
                      style={{
                        paddingHorizontal: spacing.sm,
                        paddingVertical: 5,
                        borderRadius: radius.sm,
                        backgroundColor: colors.dangerSoft,
                      }}
                    >
                      <Text style={{ fontSize: 11, fontWeight: '700', color: colors.danger }}>
                        Sil
                      </Text>
                    </Pressable>
                  </View>
                </View>
              ))
            )}
          </View>
        )}
      </ScrollView>

      <Modal visible={showAddVenueModal} transparent animationType="fade">
        <View
          style={{
            flex: 1,
            backgroundColor: 'rgba(0,0,0,0.45)',
            justifyContent: 'center',
            padding: spacing.lg,
          }}
        >
          <View
            style={{
              backgroundColor: colors.bgSurface,
              borderRadius: radius.md,
              padding: spacing.lg,
              gap: spacing.sm,
            }}
          >
            <Text style={{ fontSize: 17, fontWeight: '700', color: colors.textPrimary }}>
              Yeni Restoran Ekle
            </Text>
            <TextInput
              value={newVenueName}
              onChangeText={setNewVenueName}
              placeholder="Restoran adı"
              placeholderTextColor={colors.textMuted}
              style={{
                borderWidth: 1,
                borderColor: colors.borderStrong,
                borderRadius: radius.sm,
                paddingHorizontal: spacing.md,
                paddingVertical: 10,
                color: colors.textPrimary,
              }}
            />
            <TextInput
              value={newVenueAddress}
              onChangeText={setNewVenueAddress}
              placeholder="Adres"
              placeholderTextColor={colors.textMuted}
              style={{
                borderWidth: 1,
                borderColor: colors.borderStrong,
                borderRadius: radius.sm,
                paddingHorizontal: spacing.md,
                paddingVertical: 10,
                color: colors.textPrimary,
              }}
            />
            <TextInput
              value={newVenueDesc}
              onChangeText={setNewVenueDesc}
              placeholder="Kısa açıklama"
              placeholderTextColor={colors.textMuted}
              style={{
                borderWidth: 1,
                borderColor: colors.borderStrong,
                borderRadius: radius.sm,
                paddingHorizontal: spacing.md,
                paddingVertical: 10,
                color: colors.textPrimary,
              }}
            />
            <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs }}>
              <Pressable
                style={{
                  flex: 1,
                  paddingVertical: 12,
                  borderRadius: radius.sm,
                  backgroundColor: colors.bgSubtle,
                  alignItems: 'center',
                }}
                onPress={() => setShowAddVenueModal(false)}
              >
                <Text style={{ fontWeight: '700', color: colors.textSecondary }}>Vazgeç</Text>
              </Pressable>
              <Pressable
                disabled={savingVenue}
                style={{
                  flex: 1,
                  paddingVertical: 12,
                  borderRadius: radius.sm,
                  backgroundColor: colors.accent,
                  alignItems: 'center',
                }}
                onPress={handleCreateVenue}
              >
                <Text style={{ fontWeight: '700', color: colors.textOnAccent }}>
                  {savingVenue ? 'Kaydediliyor...' : 'Kaydet'}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bgCanvas,
  },
  pressedSoft: { opacity: 0.72 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.bgInverse,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    gap: spacing.sm,
  },
  backBtn: {
    minHeight: 40,
    minWidth: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  headerLeft: {
    flex: 1,
  },
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
  headerTitle: {
    color: colors.textOnDark,
    fontSize: 18,
    fontWeight: '700',
  },
  rolePill: {
    backgroundColor: 'rgba(255,255,255,0.16)',
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  rolePillText: {
    color: colors.textOnDark,
    fontSize: 11,
    fontWeight: '700',
  },
  headerSub: {
    color: colors.textMutedOnDark,
    fontSize: 12,
    marginTop: 2,
  },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: spacing.md,
    borderRadius: radius.sm,
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  logoutText: {
    color: colors.textOnDark,
    fontSize: 12,
    fontWeight: '700',
  },
  kpiRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
  },
  kpiCard: {
    flex: 1,
    backgroundColor: colors.bgSurface,
    borderRadius: radius.md,
    padding: spacing.md,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  kpiStarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  kpiVal: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.textPrimary,
    ...typography.tabular,
  },
  kpiLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textMuted,
    marginTop: 2,
  },
  tabs: {
    flexDirection: 'row',
    margin: spacing.lg,
    backgroundColor: colors.bgSubtle,
    borderRadius: radius.md,
    padding: spacing.xs,
  },
  tabItem: {
    flex: 1,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: radius.sm,
  },
  tabItemActive: {
    backgroundColor: colors.bgSurface,
  },
  tabText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  tabTextActive: {
    color: colors.textPrimary,
    fontWeight: '700',
  },
  scroll: {
    flex: 1,
    paddingHorizontal: spacing.lg,
  },
  scrollContent: {
    paddingBottom: spacing.xxl,
  },
  centerBox: {
    backgroundColor: colors.bgSurface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: spacing.xl,
    alignItems: 'center',
    gap: spacing.sm,
  },
  stateText: {
    fontSize: 13,
    color: colors.textMuted,
  },
  restCard: {
    backgroundColor: colors.bgSurface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: spacing.lg,
    marginBottom: spacing.md,
  },
  restTop: {
    flexDirection: 'row',
    gap: spacing.md,
    alignItems: 'center',
  },
  restImg: {
    width: 64,
    height: 64,
    borderRadius: radius.md,
    backgroundColor: colors.bgSubtle,
  },
  restImgFallback: {
    width: 64,
    height: 64,
    borderRadius: radius.md,
    backgroundColor: colors.bgSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  restInfo: {
    flex: 1,
  },
  restName: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  restAddr: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 2,
  },
  starsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    marginTop: 6,
    flexWrap: 'wrap',
  },
  ratingValue: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
    marginLeft: 6,
    ...typography.tabular,
  },
  restMetricsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
    gap: spacing.sm,
  },
  metricCol: {
    flex: 1,
  },
  metricLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textMuted,
  },
  metricVal: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textPrimary,
    marginTop: 2,
    ...typography.tabular,
  },
  metricActionCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  viewReviewsLink: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.accent,
  },
  filterScroll: {
    marginBottom: spacing.md,
  },
  filterChipsRow: {
    gap: spacing.sm,
  },
  filterChip: {
    minHeight: 38,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: colors.bgSurface,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    justifyContent: 'center',
  },
  filterChipActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  filterChipTextActive: {
    color: colors.textOnAccent,
    fontWeight: '700',
  },
  summaryCard: {
    flexDirection: 'row',
    gap: spacing.lg,
    backgroundColor: colors.bgSurface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: spacing.lg,
    marginBottom: spacing.md,
    alignItems: 'center',
  },
  summaryLeft: {
    alignItems: 'center',
    minWidth: 100,
  },
  avgBig: {
    fontSize: 32,
    fontWeight: '700',
    color: colors.textPrimary,
    ...typography.tabular,
  },
  totalRevCaption: {
    fontSize: 11,
    color: colors.textMuted,
    marginTop: spacing.xs,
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
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
    width: 12,
    textAlign: 'center',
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
    backgroundColor: colors.warning,
    borderRadius: radius.pill,
  },
  distCount: {
    fontSize: 12,
    color: colors.textMuted,
    width: 22,
    textAlign: 'right',
    ...typography.tabular,
  },
  reviewCard: {
    backgroundColor: colors.bgSurface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: spacing.lg,
    marginBottom: spacing.sm,
  },
  reviewTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  reviewMeta: {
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
  reviewScoreBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.warningSoft,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  reviewScoreText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.warning,
    ...typography.tabular,
  },
  reviewComment: {
    fontSize: 13,
    color: colors.textSecondary,
    lineHeight: 19,
    marginTop: spacing.sm,
  },
});
