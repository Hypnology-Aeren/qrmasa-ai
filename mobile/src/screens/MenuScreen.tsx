import React, { MutableRefObject, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Image,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Product, USER_ROLE_LABELS } from '../types';
import { apiRequest } from '../services/api';
import { useSessionStore } from '../store/useSessionStore';
import { useAuthStore } from '../store/useAuthStore';
import { showAppDialog, showErrorDialog } from '../store/useDialogStore';
import { AnimatedFoodLoader } from '../components/AnimatedFoodLoader';
import { colors, hitSlop, iconSize, radius, spacing, typography } from '../theme/tokens';

interface Props {
  onSelectProduct: (product: Product, suggestedRemoved?: string[]) => void;
  onOpenAiTab: () => void;
  onOpenProfile: () => void;
  onOpenAuth: () => void;
  backHandlerRef?: MutableRefObject<(() => boolean) | null>;
}

const QUICK_FILTERS = [
  { id: 'ALL', label: 'Tümü' },
  { id: 'FAVORITES', label: 'Favoriler' },
  { id: 'POPULAR', label: 'Popüler' },
  { id: 'CHICKEN', label: 'Tavuklu' },
  { id: 'MILD', label: 'Acısız' },
  { id: 'GLUTEN_FREE', label: 'Glutensiz' },
  { id: 'VEG', label: 'Vejetaryen' },
];

const POP_CARD_WIDTH = 228;
const POP_CARD_GAP = 12;

export const MenuScreen: React.FC<Props> = ({
  onSelectProduct,
  onOpenAiTab,
  onOpenProfile,
  onOpenAuth,
  backHandlerRef,
}) => {
  const {
    session,
    venue,
    table,
    categories,
    products,
    popularProducts,
    isLoadingMenu,
    fetchMenu,
    leaveTable,
  } = useSessionStore();
  const { user, favoriteIds, toggleFavorite } = useAuthStore();

  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null>(null);
  const [quickFilter, setQuickFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const [activeShowcaseIdx, setActiveShowcaseIdx] = useState(0);
  const [prevShowcaseIdx, setPrevShowcaseIdx] = useState(0);
  const [showFloatingBar, setShowFloatingBar] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);

  const scrollY = useRef(new Animated.Value(0)).current;
  const popScrollX = useRef(new Animated.Value(0)).current;
  const dishFadeAnim = useRef(new Animated.Value(1)).current;
  const kenBurnsAnim = useRef(new Animated.Value(0)).current;
  const currentOffsetRef = useRef(0);
  const activeIdxRef = useRef(0);

  const activeAllergies = user ? user.allergies : [];

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      if (selectedCategoryId && p.categoryId !== selectedCategoryId) return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLocaleLowerCase('tr-TR');
        const haystack = `${p.name} ${p.description} ${p.ingredients
          .map((i) => i.name)
          .join(' ')}`.toLocaleLowerCase('tr-TR');
        if (!haystack.includes(q)) return false;
      }

      if (quickFilter === 'FAVORITES' && !favoriteIds.includes(p.id)) return false;
      if (quickFilter === 'POPULAR' && !p.isPopular) return false;
      if (quickFilter === 'CHICKEN' && !p.dietaryTags.includes('tavuklu')) return false;
      if (quickFilter === 'MILD' && p.spiceLevel > 0) return false;
      if (quickFilter === 'GLUTEN_FREE' && p.allergens.includes('Gluten')) return false;
      if (quickFilter === 'VEG' && !p.dietaryTags.includes('vejetaryen')) return false;

      return true;
    });
  }, [products, selectedCategoryId, searchQuery, quickFilter, favoriteIds]);

  const showcaseDishes = useMemo(() => {
    const withImages = filteredProducts.filter((p) => Boolean(p.imageUrl));
    if (withImages.length > 0) return withImages.slice(0, 8);
    const fallbackPop = popularProducts.filter((p) => Boolean(p.imageUrl));
    if (fallbackPop.length > 0) return fallbackPop.slice(0, 8);
    return products.filter((p) => Boolean(p.imageUrl)).slice(0, 8);
  }, [filteredProducts, popularProducts, products]);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) setReduceMotion(Boolean(enabled));
      })
      .catch(() => {});

    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', (enabled) => {
      setReduceMotion(Boolean(enabled));
    });

    return () => {
      mounted = false;
      sub?.remove?.();
    };
  }, []);

  useEffect(() => {
    if (reduceMotion) return;
    const kbLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(kenBurnsAnim, {
          toValue: 1,
          duration: 5000,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(kenBurnsAnim, {
          toValue: 0,
          duration: 5000,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );
    kbLoop.start();
    return () => kbLoop.stop();
  }, [reduceMotion, kenBurnsAnim]);

  const switchShowcaseTo = useCallback(
    (nextIdx: number) => {
      if (showcaseDishes.length === 0) return;
      const safeNext = ((nextIdx % showcaseDishes.length) + showcaseDishes.length) % showcaseDishes.length;
      if (safeNext === activeIdxRef.current) return;
      setPrevShowcaseIdx(activeIdxRef.current);
      activeIdxRef.current = safeNext;
      setActiveShowcaseIdx(safeNext);

      if (!reduceMotion) {
        dishFadeAnim.setValue(0);
        Animated.timing(dishFadeAnim, {
          toValue: 1,
          duration: 420,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }).start();
      } else {
        dishFadeAnim.setValue(1);
      }
    },
    [showcaseDishes.length, reduceMotion, dishFadeAnim]
  );

  useEffect(() => {
    activeIdxRef.current = 0;
    setActiveShowcaseIdx(0);
    setPrevShowcaseIdx(0);
  }, [showcaseDishes.length, selectedCategoryId, quickFilter]);

  useEffect(() => {
    if (reduceMotion || showcaseDishes.length <= 1) return;
    const timer = setInterval(() => {
      if (currentOffsetRef.current < 40) {
        switchShowcaseTo(activeIdxRef.current + 1);
      }
    }, 4800);
    return () => clearInterval(timer);
  }, [reduceMotion, showcaseDishes.length, switchShowcaseTo]);

  const handleScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const offsetY = e.nativeEvent.contentOffset.y;
      currentOffsetRef.current = offsetY;

      const shouldFloat = offsetY > 185;
      setShowFloatingBar((prev) => (prev !== shouldFloat ? shouldFloat : prev));

      if (showcaseDishes.length > 1) {
        const bandIndex = Math.floor(Math.max(0, offsetY) / 210) % showcaseDishes.length;
        if (bandIndex !== activeIdxRef.current) {
          switchShowcaseTo(bandIndex);
        }
      }
    },
    [showcaseDishes.length, switchShowcaseTo]
  );

  const hasUserAllergenConflict = (product: Product): string[] => {
    if (!activeAllergies || activeAllergies.length === 0) return [];
    return product.allergens.filter((alg) =>
      activeAllergies.some((ua) => alg.toLowerCase() === ua.toLowerCase())
    );
  };

  const resetFilters = () => {
    setSelectedCategoryId(null);
    setQuickFilter('ALL');
    setSearchQuery('');
  };

  useEffect(() => {
    if (!backHandlerRef) return;
    backHandlerRef.current = () => {
      if (searchQuery.trim() || selectedCategoryId !== null || quickFilter !== 'ALL') {
        resetFilters();
        return true;
      }
      return false;
    };
    return () => {
      if (backHandlerRef) backHandlerRef.current = null;
    };
  }, [backHandlerRef, searchQuery, selectedCategoryId, quickFilter]);

  const activeDish = showcaseDishes[activeShowcaseIdx % Math.max(1, showcaseDishes.length)] || null;
  const prevDish = showcaseDishes[prevShowcaseIdx % Math.max(1, showcaseDishes.length)] || activeDish;

  const ambientScale = reduceMotion
    ? 1.06
    : kenBurnsAnim.interpolate({ inputRange: [0, 1], outputRange: [1.04, 1.14] });
  const ambientTranslateY = scrollY.interpolate({
    inputRange: [-80, 0, 900],
    outputRange: [24, 0, -48],
    extrapolate: 'clamp',
  });

  const heroScale = reduceMotion
    ? 1
    : kenBurnsAnim.interpolate({ inputRange: [0, 1], outputRange: [1, 1.1] });
  const heroShiftX = reduceMotion
    ? 0
    : kenBurnsAnim.interpolate({ inputRange: [0, 1], outputRange: [-8, 8] });
  const heroPullScale = scrollY.interpolate({
    inputRange: [-120, 0, 200],
    outputRange: [1.14, 1, 1],
    extrapolate: 'clamp',
  });

  const floatingBarOpacity = scrollY.interpolate({
    inputRange: [155, 205],
    outputRange: [0, 1],
    extrapolate: 'clamp',
  });
  const floatingBarTranslateY = scrollY.interpolate({
    inputRange: [155, 205],
    outputRange: [-14, 0],
    extrapolate: 'clamp',
  });

  if (isLoadingMenu && products.length === 0) {
    return (
      <View style={styles.container}>
        <AnimatedFoodLoader
          variant="fullscreen"
          title="Mutfak menüsü hazırlanıyor..."
          subtitle={venue?.name}
        />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {activeDish && (
        <View style={styles.ambientBackdrop} pointerEvents="none">
          {prevDish?.imageUrl ? (
            <Animated.Image
              source={{ uri: prevDish.imageUrl }}
              blurRadius={Platform.OS === 'web' ? 12 : 16}
              style={[
                styles.ambientImg,
                { transform: [{ scale: ambientScale }, { translateY: ambientTranslateY }] },
              ]}
            />
          ) : null}
          {activeDish.imageUrl ? (
            <Animated.Image
              source={{ uri: activeDish.imageUrl }}
              blurRadius={Platform.OS === 'web' ? 12 : 16}
              style={[
                styles.ambientImg,
                {
                  opacity: dishFadeAnim,
                  transform: [{ scale: ambientScale }, { translateY: ambientTranslateY }],
                },
              ]}
            />
          ) : null}
          <View style={styles.ambientVeil} />
        </View>
      )}

      <View style={styles.topBar}>
        <Pressable
          style={({ pressed }) => [styles.backBtn, pressed && styles.pressedSoft]}
          onPress={() => {
            leaveTable();
          }}
          accessibilityLabel="Mekan seçimine dön"
        >
          <Ionicons name="arrow-back" size={iconSize.md} color={colors.textPrimary} />
        </Pressable>

        <View style={styles.topBarLeft}>
          <Text style={styles.venueName} numberOfLines={1}>
            {venue?.name}
          </Text>
          <View style={styles.tableRow}>
            <Text style={styles.tableLabel} numberOfLines={1}>
              {table
                ? `${table.tableName || table.table_name} (${table.tableCode || table.table_code})`
                : 'Menü inceleme modu'}
            </Text>
            {table ? (
              <>
                {session?.shareCode ? (
                  <Pressable
                    onPress={() =>
                      showAppDialog({
                        variant: 'info',
                        title: 'Masa paylaşım kodu',
                        lines: [
                          `Kod: ${session.shareCode}`,
                          'Aynı masadaki arkadaşlarınız bu kodu giriş ekranında yazarak ortak hesaba katılabilir.',
                        ],
                      })
                    }
                    hitSlop={hitSlop}
                    style={({ pressed }) => [styles.leaveBtn, pressed && styles.pressedSoft]}
                  >
                    <Text style={[styles.leaveText, { textDecorationLine: 'none' }]}>
                      Kod: {session.shareCode}
                    </Text>
                  </Pressable>
                ) : null}
                <Pressable
                  onPress={() => {
                    if (!session?.sessionToken) return;
                    showAppDialog({
                      variant: 'info',
                      title: 'Garson çağır',
                      lines: ['Masaya garson yönlendirilsin mi?'],
                      cancelLabel: 'Vazgeç',
                      confirmLabel: 'Çağır',
                      onConfirm: async () => {
                        try {
                          await apiRequest('/api/orders/service-request', {
                            method: 'POST',
                            body: { sessionToken: session.sessionToken, requestType: 'WAITER' },
                          });
                          showAppDialog({
                            variant: 'success',
                            title: 'Çağrı iletildi',
                            lines: ['Garson çağrınız restorana iletildi.'],
                          });
                        } catch (err: any) {
                          showErrorDialog('Çağrı gönderilemedi', err?.message || 'Lütfen tekrar deneyin.');
                        }
                      },
                    });
                  }}
                  hitSlop={hitSlop}
                  style={({ pressed }) => [styles.leaveBtn, pressed && styles.pressedSoft]}
                >
                  <Text style={[styles.leaveText, { textDecorationLine: 'none' }]}>Garson</Text>
                </Pressable>
                <Pressable
                  onPress={() => leaveTable()}
                  hitSlop={hitSlop}
                  style={({ pressed }) => [styles.leaveBtn, pressed && styles.pressedSoft]}
                >
                  <Text style={styles.leaveText}>Masadan ayrıl</Text>
                </Pressable>
              </>
            ) : null}
          </View>
        </View>

        {user ? (
          <Pressable
            style={({ pressed }) => [styles.loginPill, pressed && styles.pressedSoft]}
            onPress={onOpenProfile}
            accessibilityLabel="Profil ve tercihler"
          >
            <Text style={styles.loginPillText} numberOfLines={1}>
              {user.fullName.split(' ')[0]} ({USER_ROLE_LABELS[user.role]})
            </Text>
          </Pressable>
        ) : (
          <Pressable
            style={({ pressed }) => [styles.loginPill, pressed && styles.pressedSoft]}
            onPress={onOpenAuth}
          >
            <Text style={styles.loginPillText}>Giriş yap</Text>
          </Pressable>
        )}
      </View>

      {activeDish && (
        <Animated.View
          pointerEvents={showFloatingBar ? 'auto' : 'none'}
          style={[
            styles.floatingShowcaseWrap,
            {
              opacity: floatingBarOpacity,
              transform: [{ translateY: floatingBarTranslateY }],
            },
          ]}
        >
          <Pressable
            style={({ pressed }) => [styles.floatingShowcaseBar, pressed && styles.pressedSoft]}
            onPress={() => onSelectProduct(activeDish)}
          >
            <View style={styles.floatingThumbBox}>
              <Animated.Image
                source={{ uri: activeDish.imageUrl }}
                style={[
                  styles.floatingThumbImg,
                  { opacity: dishFadeAnim, transform: [{ scale: heroScale }] },
                ]}
              />
            </View>
            <View style={styles.floatingShowcaseTextCol}>
              <Text style={styles.floatingShowcaseKicker}>Vitrinde</Text>
              <Animated.Text
                style={[styles.floatingShowcaseName, { opacity: dishFadeAnim }]}
                numberOfLines={1}
              >
                {activeDish.name}
              </Animated.Text>
            </View>
            <Text style={styles.floatingShowcasePrice}>{activeDish.price.toFixed(0)} ₺</Text>
          </Pressable>
        </Animated.View>
      )}

      <Animated.ScrollView
        style={styles.scroll}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
          useNativeDriver: true,
          listener: handleScroll,
        })}
        refreshControl={
          <RefreshControl
            refreshing={isLoadingMenu}
            onRefresh={() => fetchMenu()}
            tintColor={colors.accent}
          />
        }
      >
        {isLoadingMenu && products.length > 0 && (
          <AnimatedFoodLoader
            variant="refresh"
            title="Menü yenileniyor"
            dishes={showcaseDishes}
          />
        )}

        {activeDish && (
          <View style={styles.heroWrap}>
            <Pressable
              style={({ pressed }) => [styles.heroCard, pressed && styles.pressedSoft]}
              onPress={() => onSelectProduct(activeDish)}
            >
              <Animated.View
                style={[
                  StyleSheet.absoluteFill,
                  { transform: [{ scale: heroPullScale }] },
                ]}
              >
                {prevDish?.imageUrl ? (
                  <Animated.Image
                    source={{ uri: prevDish.imageUrl }}
                    style={styles.heroBgImage}
                  />
                ) : null}
                {activeDish.imageUrl ? (
                  <Animated.Image
                    source={{ uri: activeDish.imageUrl }}
                    style={[
                      styles.heroBgImage,
                      {
                        opacity: dishFadeAnim,
                        transform: [{ scale: heroScale }, { translateX: heroShiftX }],
                      },
                    ]}
                  />
                ) : null}
              </Animated.View>

              <View style={styles.heroScrim}>
                <View style={styles.heroTopRow}>
                  <View style={styles.heroCategoryPill}>
                    <Text style={styles.heroCategoryText}>{activeDish.categoryName}</Text>
                  </View>
                  {showcaseDishes.length > 1 && (
                    <View style={styles.heroNavBtns}>
                      <Pressable
                        style={({ pressed }) => [styles.heroNavBtn, pressed && styles.pressedSoft]}
                        onPress={() => switchShowcaseTo(activeShowcaseIdx - 1)}
                        accessibilityLabel="Önceki yemek"
                      >
                        <Ionicons name="chevron-back" size={iconSize.sm} color={colors.textOnDark} />
                      </Pressable>
                      <Pressable
                        style={({ pressed }) => [styles.heroNavBtn, pressed && styles.pressedSoft]}
                        onPress={() => switchShowcaseTo(activeShowcaseIdx + 1)}
                        accessibilityLabel="Sonraki yemek"
                      >
                        <Ionicons
                          name="chevron-forward"
                          size={iconSize.sm}
                          color={colors.textOnDark}
                        />
                      </Pressable>
                    </View>
                  )}
                </View>

                <View style={styles.heroBottom}>
                  <View style={styles.heroTextCol}>
                    <Text style={styles.heroTitle} numberOfLines={1}>
                      {activeDish.name}
                    </Text>
                    <Text style={styles.heroMeta}>
                      {activeDish.prepTimeMinutes} dk, {activeDish.calories} kcal
                    </Text>
                  </View>
                  <View style={styles.heroActionPill}>
                    <Text style={styles.heroPrice}>{activeDish.price.toFixed(0)} ₺</Text>
                    <Text style={styles.heroInspect}>İncele</Text>
                  </View>
                </View>

                {showcaseDishes.length > 1 && (
                  <View style={styles.heroProgressRow}>
                    {showcaseDishes.map((d, idx) => (
                      <View
                        key={d.id}
                        style={[
                          styles.heroProgressBar,
                          idx === activeShowcaseIdx && styles.heroProgressBarActive,
                        ]}
                      />
                    ))}
                  </View>
                )}
              </View>
            </Pressable>
          </View>
        )}

        <Pressable
          style={({ pressed }) => [styles.assistantBar, pressed && styles.pressedSoft]}
          onPress={onOpenAiTab}
        >
          <View style={styles.assistantIconBox}>
            <Ionicons name="chatbubble-ellipses-outline" size={iconSize.md} color={colors.accent} />
          </View>
          <View style={styles.assistantTextCol}>
            <Text style={styles.assistantTitle}>Kararsız mısınız?</Text>
            <Text style={styles.assistantSub}>
              Damak tadınıza ve alerjinize göre menüden öneri alın
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={iconSize.sm} color={colors.textMuted} />
        </Pressable>

        <View style={styles.searchBox}>
          <Ionicons name="search-outline" size={iconSize.md} color={colors.textMuted} />
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Yemek veya malzeme ara"
            placeholderTextColor={colors.textMuted}
            style={styles.searchInput}
          />
          {searchQuery.length > 0 && (
            <Pressable
              onPress={() => setSearchQuery('')}
              style={styles.clearSearchBtn}
              accessibilityLabel="Aramayı temizle"
            >
              <Ionicons name="close-circle" size={iconSize.md} color={colors.textMuted} />
            </Pressable>
          )}
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {QUICK_FILTERS.map((f) => {
            const active = quickFilter === f.id;
            return (
              <Pressable
                key={f.id}
                onPress={() => setQuickFilter(f.id)}
                hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
                style={({ pressed }) => [
                  styles.filterPill,
                  active && styles.filterPillActive,
                  pressed && styles.pressedSoft,
                ]}
              >
                <Text style={[styles.filterPillText, active && styles.filterPillTextActive]}>
                  {f.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {!searchQuery && quickFilter === 'ALL' && !selectedCategoryId && popularProducts.length > 0 && (
          <View style={styles.popularSection}>
            <Text style={styles.sectionHeading}>Öne çıkanlar</Text>
            <Animated.ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              decelerationRate="fast"
              snapToInterval={POP_CARD_WIDTH + POP_CARD_GAP}
              snapToAlignment="start"
              scrollEventThrottle={16}
              onScroll={Animated.event(
                [{ nativeEvent: { contentOffset: { x: popScrollX } } }],
                { useNativeDriver: true }
              )}
              contentContainerStyle={styles.popularRow}
            >
              {popularProducts.map((pop, idx) => {
                const centerOffset = idx * (POP_CARD_WIDTH + POP_CARD_GAP);
                const cardScale = reduceMotion
                  ? 1
                  : popScrollX.interpolate({
                      inputRange: [
                        centerOffset - POP_CARD_WIDTH,
                        centerOffset,
                        centerOffset + POP_CARD_WIDTH,
                      ],
                      outputRange: [0.95, 1, 0.95],
                      extrapolate: 'clamp',
                    });

                return (
                  <Animated.View
                    key={pop.id}
                    style={[styles.popCardAnim, { transform: [{ scale: cardScale }] }]}
                  >
                    <Pressable
                      style={({ pressed }) => [styles.popCard, pressed && styles.pressedSoft]}
                      onPress={() => onSelectProduct(pop)}
                    >
                      {pop.imageUrl ? (
                        <Image source={{ uri: pop.imageUrl }} style={styles.popImgFull} />
                      ) : null}
                      <View style={styles.popScrim}>
                        <Text style={styles.popNameLight} numberOfLines={1}>
                          {pop.name}
                        </Text>
                        <View style={styles.popFooter}>
                          <View>
                            <Text style={styles.popMetaLight}>
                              {pop.prepTimeMinutes} dk, {pop.calories} kcal
                            </Text>
                            <Text style={styles.popPriceLight}>{pop.price.toFixed(0)} ₺</Text>
                          </View>
                          <View style={styles.popAddCircle}>
                            <Ionicons name="add" size={iconSize.md} color={colors.textOnAccent} />
                          </View>
                        </View>
                      </View>
                    </Pressable>
                  </Animated.View>
                );
              })}
            </Animated.ScrollView>
          </View>
        )}

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.catRow}
          style={styles.catScroll}
        >
          <Pressable
            onPress={() => setSelectedCategoryId(null)}
            style={({ pressed }) => [
              styles.catTab,
              selectedCategoryId === null && styles.catTabActive,
              pressed && styles.pressedSoft,
            ]}
          >
            <Text
              style={[styles.catTabText, selectedCategoryId === null && styles.catTabTextActive]}
            >
              Tüm menü
            </Text>
          </Pressable>
          {categories.map((cat) => {
            const active = selectedCategoryId === cat.id;
            return (
              <Pressable
                key={cat.id}
                onPress={() => setSelectedCategoryId(cat.id)}
                style={({ pressed }) => [
                  styles.catTab,
                  active && styles.catTabActive,
                  pressed && styles.pressedSoft,
                ]}
              >
                <Text style={[styles.catTabText, active && styles.catTabTextActive]}>
                  {cat.name}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={styles.productListCard}>
          {filteredProducts.length === 0 ? (
            <View style={styles.emptyState}>
              <Text style={styles.emptyTitle}>Aramanızla eşleşen ürün bulunamadı</Text>
              <Pressable
                style={({ pressed }) => [styles.emptyResetBtn, pressed && styles.pressedSoft]}
                onPress={resetFilters}
              >
                <Text style={styles.emptyResetText}>Filtreleri temizle</Text>
              </Pressable>
            </View>
          ) : (
            filteredProducts.map((product, index) => {
              const conflicts = hasUserAllergenConflict(product);
              const isLast = index === filteredProducts.length - 1;

              return (
                <Pressable
                  key={product.id}
                  style={({ pressed }) => [
                    styles.prodRow,
                    !isLast && styles.prodRowDivider,
                    !product.isAvailable && styles.prodRowDisabled,
                    pressed && styles.pressedSoft,
                  ]}
                  onPress={() => onSelectProduct(product)}
                >
                  <View style={styles.prodInfo}>
                    <View style={styles.prodTitleRow}>
                      <Text style={styles.prodName}>{product.name}</Text>
                      {product.spiceLevel >= 2 && (
                        <View style={styles.spiceBadge}>
                          <Text style={styles.spiceTag}>Acılı</Text>
                        </View>
                      )}
                    </View>

                    <Text style={styles.prodDesc} numberOfLines={2}>
                      {product.description}
                    </Text>

                    <Text style={styles.ingPreview} numberOfLines={1}>
                      {product.ingredients.map((i) => i.name).join(', ')}
                    </Text>

                    {conflicts.length > 0 ? (
                      <View style={styles.conflictAlert}>
                        <Ionicons name="alert-circle" size={iconSize.sm} color={colors.danger} />
                        <Text style={styles.conflictAlertText}>
                          Alerjen uyarısı: {conflicts.join(', ')} içerir
                        </Text>
                      </View>
                    ) : product.allergens.length > 0 ? (
                      <Text style={styles.allergenSub}>
                        Alerjenler: {product.allergens.join(', ')}
                      </Text>
                    ) : null}

                    <View style={styles.prodBottom}>
                      <Text style={styles.prodPrice}>{product.price.toFixed(0)} ₺</Text>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                        {user ? (
                          <Pressable
                            hitSlop={hitSlop}
                            onPress={(e) => {
                              e.stopPropagation();
                              toggleFavorite(product.id).catch(() => {});
                            }}
                            accessibilityLabel="Favorilere ekle"
                          >
                            <Ionicons
                              name={favoriteIds.includes(product.id) ? 'heart' : 'heart-outline'}
                              size={iconSize.md}
                              color={favoriteIds.includes(product.id) ? colors.danger : colors.textMuted}
                            />
                          </Pressable>
                        ) : null}
                        <Text
                          style={[
                            styles.customizeLink,
                            !product.isAvailable && styles.customizeSoldOut,
                          ]}
                        >
                          {product.isAvailable ? 'Özelleştir' : 'Tükendi'}
                        </Text>
                      </View>
                    </View>
                  </View>

                  {product.imageUrl ? (
                    <Image source={{ uri: product.imageUrl }} style={styles.prodImg} />
                  ) : null}
                </Pressable>
              );
            })
          )}
        </View>

        <View style={{ height: 88 }} />
      </Animated.ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bgCanvas,
  },
  ambientBackdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    overflow: 'hidden',
  },
  ambientImg: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    width: '100%',
    height: '100%',
  },
  ambientVeil: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(250, 248, 245, 0.80)',
  },
  pressedSoft: {
    opacity: 0.72,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: 'rgba(250, 248, 245, 0.92)',
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
    gap: spacing.sm,
    zIndex: 10,
  },
  backBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.bgSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topBarLeft: {
    flex: 1,
    paddingRight: spacing.xs,
  },
  venueName: {
    fontSize: 19,
    fontWeight: '700',
    color: colors.textPrimary,
    letterSpacing: -0.2,
  },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: 2,
  },
  tableLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
    flexShrink: 1,
  },
  leaveBtn: {
    minHeight: 28,
    justifyContent: 'center',
  },
  leaveText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.accent,
    textDecorationLine: 'underline',
  },
  loginPill: {
    minHeight: 40,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: colors.accentSoft,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  loginPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.accentText,
  },
  floatingShowcaseWrap: {
    position: 'absolute',
    top: 66,
    left: spacing.lg,
    right: spacing.lg,
    zIndex: 20,
  },
  floatingShowcaseBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.bgInverse,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    minHeight: 48,
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  floatingThumbBox: {
    width: 38,
    height: 38,
    borderRadius: 19,
    overflow: 'hidden',
    backgroundColor: colors.bgSubtle,
  },
  floatingThumbImg: {
    width: '100%',
    height: '100%',
  },
  floatingShowcaseTextCol: {
    flex: 1,
  },
  floatingShowcaseKicker: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.warningOnDark,
  },
  floatingShowcaseName: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textOnDark,
  },
  floatingShowcasePrice: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textOnDark,
    paddingRight: spacing.sm,
    ...typography.tabular,
  },
  scroll: {
    flex: 1,
  },
  heroWrap: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
  },
  heroCard: {
    height: 208,
    borderRadius: radius.lg,
    overflow: 'hidden',
    backgroundColor: colors.bgInverse,
    justifyContent: 'flex-end',
  },
  heroBgImage: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    width: '100%',
    height: '100%',
  },
  heroScrim: {
    flex: 1,
    justifyContent: 'space-between',
    padding: spacing.lg,
    backgroundColor: 'rgba(28, 25, 23, 0.42)',
  },
  heroTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  heroCategoryPill: {
    backgroundColor: 'rgba(28, 25, 23, 0.72)',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
  },
  heroCategoryText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.warningOnDark,
  },
  heroNavBtns: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  heroNavBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(28, 25, 23, 0.65)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroBottom: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: spacing.md,
    backgroundColor: 'rgba(28, 25, 23, 0.72)',
    marginHorizontal: -spacing.lg,
    marginBottom: -spacing.lg,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.lg,
  },
  heroTextCol: {
    flex: 1,
  },
  heroTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.textOnDark,
  },
  heroMeta: {
    fontSize: 12,
    color: colors.textMutedOnDark,
    marginTop: 2,
  },
  heroActionPill: {
    alignItems: 'flex-end',
  },
  heroPrice: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.warningOnDark,
    ...typography.tabular,
  },
  heroInspect: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textOnDark,
    marginTop: 2,
  },
  heroProgressRow: {
    position: 'absolute',
    bottom: 6,
    left: spacing.lg,
    right: spacing.lg,
    flexDirection: 'row',
    gap: 4,
  },
  heroProgressBar: {
    flex: 1,
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.28)',
  },
  heroProgressBarActive: {
    backgroundColor: colors.warningOnDark,
  },
  assistantBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    minHeight: 56,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderLeftWidth: 3,
    borderLeftColor: colors.accent,
    gap: spacing.md,
  },
  assistantIconBox: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  assistantTextCol: {
    flex: 1,
  },
  assistantTitle: {
    color: colors.textPrimary,
    fontWeight: '700',
    fontSize: 14,
  },
  assistantSub: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 2,
    lineHeight: 16,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    paddingLeft: spacing.md,
    paddingRight: spacing.xs,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    minHeight: 48,
    gap: spacing.sm,
  },
  searchInput: {
    flex: 1,
    paddingVertical: spacing.sm,
    fontSize: 14,
    color: colors.textPrimary,
  },
  clearSearchBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterRow: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    gap: spacing.sm,
  },
  filterPill: {
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    paddingHorizontal: spacing.md,
    minHeight: 38,
    justifyContent: 'center',
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  filterPillActive: {
    backgroundColor: colors.bgInverse,
    borderColor: colors.bgInverse,
  },
  filterPillText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  filterPillTextActive: {
    color: colors.textOnDark,
  },
  popularSection: {
    marginTop: spacing.xl,
  },
  sectionHeading: {
    ...typography.title,
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.md,
  },
  popularRow: {
    paddingHorizontal: spacing.lg,
    gap: POP_CARD_GAP,
  },
  popCardAnim: {
    width: POP_CARD_WIDTH,
  },
  popCard: {
    width: POP_CARD_WIDTH,
    height: 164,
    backgroundColor: colors.bgInverse,
    borderRadius: radius.lg,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  popImgFull: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    width: '100%',
    height: '100%',
  },
  popScrim: {
    backgroundColor: 'rgba(28, 25, 23, 0.72)',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  popNameLight: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textOnDark,
  },
  popFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.xs,
  },
  popMetaLight: {
    fontSize: 11,
    color: colors.textMutedOnDark,
  },
  popPriceLight: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.warningOnDark,
    marginTop: 1,
    ...typography.tabular,
  },
  popAddCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  catScroll: {
    marginTop: spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  catRow: {
    paddingHorizontal: spacing.lg,
    gap: spacing.xl,
  },
  catTab: {
    minHeight: 44,
    justifyContent: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  catTabActive: {
    borderBottomColor: colors.textPrimary,
  },
  catTabText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.textMuted,
  },
  catTabTextActive: {
    color: colors.textPrimary,
    fontWeight: '700',
  },
  productListCard: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    backgroundColor: 'rgba(255, 255, 255, 0.88)',
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  emptyState: {
    paddingVertical: spacing.xxl,
    alignItems: 'center',
    gap: spacing.md,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  emptyResetBtn: {
    minHeight: 44,
    paddingHorizontal: spacing.lg,
    justifyContent: 'center',
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  emptyResetText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  prodRow: {
    flexDirection: 'row',
    paddingVertical: spacing.lg,
    gap: spacing.md,
    alignItems: 'flex-start',
  },
  prodRowDivider: {
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  prodRowDisabled: {
    opacity: 0.5,
  },
  prodInfo: {
    flex: 1,
  },
  prodTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
  prodName: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  spiceBadge: {
    backgroundColor: colors.dangerSoft,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.sm,
  },
  spiceTag: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.danger,
  },
  prodDesc: {
    fontSize: 13,
    color: colors.textSecondary,
    marginTop: spacing.xs,
    lineHeight: 19,
  },
  ingPreview: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: spacing.xs,
  },
  allergenSub: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: spacing.xs,
    fontWeight: '500',
  },
  conflictAlert: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.dangerSoft,
    borderLeftWidth: 3,
    borderLeftColor: colors.danger,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
    marginTop: spacing.sm,
    alignSelf: 'flex-start',
  },
  conflictAlertText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.danger,
  },
  prodBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.md,
  },
  prodPrice: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
    ...typography.tabular,
  },
  customizeLink: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.accent,
  },
  customizeSoldOut: {
    color: colors.textMuted,
  },
  prodImg: {
    width: 94,
    height: 94,
    borderRadius: radius.md,
    backgroundColor: colors.bgSubtle,
  },
});
