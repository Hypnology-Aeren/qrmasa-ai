import React, { MutableRefObject, useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { apiRequest } from '../services/api';
import { USER_ROLE_LABELS, VenueReview, VenueReviewSummary } from '../types';
import { useAuthStore } from '../store/useAuthStore';
import { showErrorDialog } from '../store/useDialogStore';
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

  useEffect(() => {
    if (!backHandlerRef) return;
    backHandlerRef.current = () => {
      if (tab === 'REVIEWS') {
        setTab('RESTAURANTS');
        return true;
      }
      return false;
    };
    return () => {
      if (backHandlerRef) backHandlerRef.current = null;
    };
  }, [backHandlerRef, tab]);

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
            Restoran ciroları, yıldız puanları ve müşteri yorumları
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

      {summary ? (
        <View style={styles.kpiRow}>
          <View style={styles.kpiCard}>
            <Text style={styles.kpiVal}>{Number(summary.totalRevenue || 0).toFixed(0)} ₺</Text>
            <Text style={styles.kpiLabel}>Toplam ciro</Text>
          </View>
          <View style={styles.kpiCard}>
            <View style={styles.kpiStarRow}>
              <Ionicons name="star" size={iconSize.sm} color={colors.warning} />
              <Text style={styles.kpiVal}>{Number(summary.averageRating || 0).toFixed(1)}</Text>
            </View>
            <Text style={styles.kpiLabel}>Ortalama puan</Text>
          </View>
          <View style={styles.kpiCard}>
            <Text style={styles.kpiVal}>{summary.totalReviews}</Text>
            <Text style={styles.kpiLabel}>Toplam yorum</Text>
          </View>
        </View>
      ) : null}

      <View style={styles.tabs}>
        <Pressable
          style={({ pressed }) => [
            styles.tabItem,
            tab === 'RESTAURANTS' && styles.tabItemActive,
            pressed && styles.pressedSoft,
          ]}
          onPress={() => setTab('RESTAURANTS')}
        >
          <Text style={[styles.tabText, tab === 'RESTAURANTS' && styles.tabTextActive]}>
            Restoranlar ({restaurants.length})
          </Text>
        </Pressable>
        <Pressable
          style={({ pressed }) => [
            styles.tabItem,
            tab === 'REVIEWS' && styles.tabItemActive,
            pressed && styles.pressedSoft,
          ]}
          onPress={() => setTab('REVIEWS')}
        >
          <Text style={[styles.tabText, tab === 'REVIEWS' && styles.tabTextActive]}>
            Yorumlar ({summary?.totalReviews || reviews.length})
          </Text>
        </Pressable>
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
        ) : tab === 'RESTAURANTS' ? (
          restaurants.length === 0 ? (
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
                    <Text style={styles.viewReviewsLink}>Yorumları gör</Text>
                    <Ionicons name="chevron-forward" size={iconSize.sm} color={colors.accent} />
                  </View>
                </View>
              </Pressable>
            ))
          )
        ) : (
          <View>
            {restaurants.length > 1 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.filterChipsRow}
                style={styles.filterScroll}
              >
                <Pressable
                  hitSlop={hitSlop}
                  style={({ pressed }) => [
                    styles.filterChip,
                    selectedVenueId === 'ALL' && styles.filterChipActive,
                    pressed && styles.pressedSoft,
                  ]}
                  onPress={() => setSelectedVenueId('ALL')}
                >
                  <Text
                    style={[
                      styles.filterChipText,
                      selectedVenueId === 'ALL' && styles.filterChipTextActive,
                    ]}
                  >
                    Tüm restoranlar
                  </Text>
                </Pressable>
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
                      <Text style={styles.reviewDate}>
                        {selectedVenueId === 'ALL' && rev.venueName
                          ? `${rev.venueName}, ${formatDate(rev.createdAt)}`
                          : formatDate(rev.createdAt)}
                      </Text>
                    </View>
                    <View style={styles.reviewScoreBox}>
                      <Ionicons name="star" size={iconSize.sm} color={colors.warning} />
                      <Text style={styles.reviewScoreText}>{rev.rating}/5</Text>
                    </View>
                  </View>
                  <Text style={styles.reviewComment}>{rev.comment}</Text>
                </View>
              ))
            )}
          </View>
        )}
      </ScrollView>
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
