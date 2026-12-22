import React, { MutableRefObject, useEffect, useRef, useState } from 'react';
import {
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
  useWindowDimensions,
  View,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Ionicons } from '@expo/vector-icons';
import { CafeTable, USER_ROLE_LABELS, Venue } from '../types';
import { apiRequest, getApiBaseUrl, setApiBaseUrl } from '../services/api';
import { useSessionStore } from '../store/useSessionStore';
import { useAuthStore } from '../store/useAuthStore';
import { showErrorDialog } from '../store/useDialogStore';
import { AnimatedFoodLoader } from '../components/AnimatedFoodLoader';
import { colors, hitSlop, iconSize, radius, spacing, typography } from '../theme/tokens';

interface Props {
  onOpenAuth: () => void;
  onOpenProfile: () => void;
  backHandlerRef?: MutableRefObject<(() => boolean) | null>;
}

export const EntryScreen: React.FC<Props> = ({
  onOpenAuth,
  onOpenProfile,
  backHandlerRef,
}) => {
  const { browseVenue, enterWithQr, enterWithTable, enterWithShareCode } = useSessionStore();
  const { user } = useAuthStore();
  const { width } = useWindowDimensions();

  const [mode, setMode] = useState<'VENUES' | 'QR'>('VENUES');
  const [venues, setVenues] = useState<Venue[]>([]);
  const [selectedVenue, setSelectedVenue] = useState<Venue | null>(null);
  const [tables, setTables] = useState<CafeTable[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [entering, setEntering] = useState(false);
  const [shareCodeInput, setShareCodeInput] = useState('');

  const venueCardWidth =
    venues.length <= 1
      ? Math.max(260, width - spacing.lg * 2)
      : Math.min(320, Math.max(260, Math.round(width * 0.78)));

  const [permission, requestPermission] = useCameraPermissions();
  const [scannedLock, setScannedLock] = useState(false);

  const [apiUrlInput, setApiUrlInput] = useState(getApiBaseUrl());

  const ambientFade = useRef(new Animated.Value(1)).current;
  const ambientKb = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(ambientKb, {
          toValue: 1,
          duration: 5000,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(ambientKb, {
          toValue: 0,
          duration: 5000,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [ambientKb]);

  const loadVenues = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await apiRequest<{ venues: Venue[] }>('/api/venues');
      setVenues(res.venues);
      setApiUrlInput(getApiBaseUrl());
      if (res.venues.length > 0) {
        await selectVenue(res.venues[0]);
      } else {
        setSelectedVenue(null);
        setTables([]);
      }
    } catch (err: any) {
      setLoadError(err?.message || 'Sunucuya bağlanılamadı.');
    } finally {
      setLoading(false);
    }
  };

  const selectVenue = async (venue: Venue) => {
    setSelectedVenue(venue);
    ambientFade.setValue(0.3);
    Animated.timing(ambientFade, {
      toValue: 1,
      duration: 380,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
    try {
      const detail = await apiRequest<{ venue: Venue; tables: CafeTable[] }>(
        `/api/venues/${venue.id}`
      );
      setTables(detail.tables);
    } catch {
      setTables([]);
    }
  };

  const handleVenueCarouselMomentumEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (venues.length <= 1) return;
    const step = venueCardWidth + spacing.md;
    const idx = Math.round(e.nativeEvent.contentOffset.x / step);
    const snapped = venues[Math.max(0, Math.min(venues.length - 1, idx))];
    if (snapped && snapped.id !== selectedVenue?.id) {
      selectVenue(snapped);
    }
  };

  useEffect(() => {
    loadVenues();
  }, []);

  useEffect(() => {
    if (!backHandlerRef) return;
    backHandlerRef.current = () => {
      if (mode === 'QR') {
        setMode('VENUES');
        return true;
      }
      return false;
    };
    return () => {
      if (backHandlerRef) backHandlerRef.current = null;
    };
  }, [backHandlerRef, mode]);

  const handleQrScan = async (qrData: string) => {
    if (scannedLock || entering) return;
    setScannedLock(true);
    setEntering(true);
    try {
      await enterWithQr(qrData);
    } catch (err: any) {
      showErrorDialog('QR kod hatası', err.message || 'Masa QR kodu okunamadı.');
      setScannedLock(false);
    } finally {
      setEntering(false);
    }
  };

  const handleTablePress = async (tableId: number) => {
    if (!selectedVenue || entering) return;
    setEntering(true);
    try {
      await enterWithTable(selectedVenue.id, tableId);
    } catch (err: any) {
      showErrorDialog('Giriş hatası', err.message || 'Masaya bağlanılamadı.');
    } finally {
      setEntering(false);
    }
  };

  const handleSaveApiUrl = async () => {
    await setApiBaseUrl(apiUrlInput);
    loadVenues();
  };

  const ambientScale = ambientKb.interpolate({ inputRange: [0, 1], outputRange: [1.04, 1.12] });

  return (
    <View style={styles.container}>
      {selectedVenue?.cover_image ? (
        <View style={styles.ambientBackdrop} pointerEvents="none">
          <Animated.Image
            source={{ uri: selectedVenue.cover_image }}
            blurRadius={Platform.OS === 'web' ? 14 : 18}
            style={[
              styles.ambientImg,
              { opacity: ambientFade, transform: [{ scale: ambientScale }] },
            ]}
          />
          <View style={styles.ambientVeil} />
        </View>
      ) : null}

      <View style={styles.header}>
        <View style={styles.brandCol}>
          <Text style={styles.brandTitle}>QRMasa</Text>
          <Text style={styles.brandSubtitle}>Masadan menü, sipariş ve ortak hesap</Text>
        </View>
        <View style={styles.headerActions}>
          <Pressable
            style={({ pressed }) => [styles.profileBtn, pressed && styles.pressedSoft]}
            onPress={() => (user ? onOpenProfile() : onOpenAuth())}
          >
            <Ionicons name="person-outline" size={iconSize.sm} color={colors.accent} />
            <Text style={styles.profileBtnText} numberOfLines={1}>
              {user
                ? `${
                    user.role === 'RESTAURANT' && user.managedVenueName
                      ? user.managedVenueName.split(' ')[0]
                      : user.fullName.split(' ')[0]
                  } (${USER_ROLE_LABELS[user.role]})`
                : 'Giriş yap'}
            </Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.modeSwitch}>
        <Pressable
          style={({ pressed }) => [
            styles.modeBtn,
            mode === 'VENUES' && styles.modeBtnActive,
            pressed && styles.pressedSoft,
          ]}
          onPress={() => setMode('VENUES')}
        >
          <Ionicons
            name={mode === 'VENUES' ? 'restaurant' : 'restaurant-outline'}
            size={iconSize.sm}
            color={mode === 'VENUES' ? colors.textPrimary : colors.textSecondary}
          />
          <Text style={[styles.modeBtnText, mode === 'VENUES' && styles.modeBtnTextActive]}>
            Mekan ve masa seç
          </Text>
        </Pressable>

        <Pressable
          style={({ pressed }) => [
            styles.modeBtn,
            mode === 'QR' && styles.modeBtnActive,
            pressed && styles.pressedSoft,
          ]}
          onPress={() => {
            setScannedLock(false);
            setMode('QR');
          }}
        >
          <Ionicons
            name={mode === 'QR' ? 'qr-code' : 'qr-code-outline'}
            size={iconSize.sm}
            color={mode === 'QR' ? colors.textPrimary : colors.textSecondary}
          />
          <Text style={[styles.modeBtnText, mode === 'QR' && styles.modeBtnTextActive]}>
            QR kod okut
          </Text>
        </Pressable>
      </View>

      <ScrollView
        style={styles.scroll}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={loading} onRefresh={loadVenues} tintColor={colors.accent} />
        }
      >
        {loading && venues.length > 0 && mode === 'VENUES' && (
          <View style={styles.refreshWrap}>
            <AnimatedFoodLoader variant="refresh" title="Mekanlar güncelleniyor" />
          </View>
        )}

        {mode === 'QR' ? (
          <View style={styles.qrSection}>
            <Text style={styles.sectionTitle}>Masadaki QR kodu okutun</Text>

            {Platform.OS !== 'web' ? (
              permission?.granted ? (
                <View style={styles.cameraWrapper}>
                  <CameraView
                    style={styles.camera}
                    facing="back"
                    barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                    onBarcodeScanned={(res) => {
                      if (res?.data) handleQrScan(res.data);
                    }}
                  />
                  <View style={styles.qrFrameOverlay} />
                </View>
              ) : (
                <View style={styles.permBox}>
                  <View style={styles.permIconCircle}>
                    <Ionicons name="camera-outline" size={iconSize.lg} color={colors.accent} />
                  </View>
                  <Text style={styles.permText}>
                    QR menü kodunu taramak için kamera izni vermeniz gerekiyor.
                  </Text>
                  <Pressable
                    style={({ pressed }) => [styles.permBtn, pressed && styles.pressedAccent]}
                    onPress={requestPermission}
                  >
                    <Text style={styles.permBtnText}>Kamera iznini etkinleştir</Text>
                  </Pressable>
                </View>
              )
            ) : (
              <View style={styles.permBox}>
                <View style={styles.permIconCircle}>
                  <Ionicons name="camera-outline" size={iconSize.lg} color={colors.accent} />
                </View>
                <Text style={styles.permText}>
                  Kamera ile QR okutma mobil cihazlarda kullanılabilir. Web üzerinden giriş için
                  Mekan ve masa seç sekmesini kullanabilirsiniz.
                </Text>
                <Pressable
                  style={({ pressed }) => [styles.permBtn, pressed && styles.pressedAccent]}
                  onPress={() => setMode('VENUES')}
                >
                  <Text style={styles.permBtnText}>Mekan ve masa seç</Text>
                </Pressable>
              </View>
            )}
          </View>
        ) : loading && venues.length === 0 ? (
          <View style={styles.loaderBox}>
            <AnimatedFoodLoader variant="fullscreen" title="Mekanlar ve menüler yükleniyor..." />
          </View>
        ) : loadError && venues.length === 0 ? (
          <View style={styles.errorStateBox}>
            <View style={styles.errorIconCircle}>
              <Ionicons name="cloud-offline-outline" size={iconSize.lg} color={colors.danger} />
            </View>
            <Text style={styles.errorStateTitle}>Mekanlara bağlanılamadı</Text>
            <Text style={styles.errorStateText}>{loadError}</Text>
            <Text style={styles.apiConfigLabel}>Sunucu adresi</Text>
            <TextInput
              value={apiUrlInput}
              onChangeText={setApiUrlInput}
              autoCapitalize="none"
              style={styles.errorApiInput}
              placeholder="http://192.168.1.x:4000"
              placeholderTextColor={colors.textMuted}
            />
            <Pressable
              style={({ pressed }) => [styles.retryBtn, pressed && styles.pressedAccent]}
              onPress={handleSaveApiUrl}
            >
              <Ionicons name="refresh-outline" size={iconSize.md} color={colors.textOnAccent} />
              <Text style={styles.retryBtnText}>Tekrar bağlan</Text>
            </Pressable>
          </View>
        ) : venues.length === 0 ? (
          <View style={styles.errorStateBox}>
            <Text style={styles.errorStateTitle}>Henüz kayıtlı mekan bulunmuyor</Text>
            <Pressable
              style={({ pressed }) => [styles.retryBtn, pressed && styles.pressedAccent]}
              onPress={loadVenues}
            >
              <Text style={styles.retryBtnText}>Yenile</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.venueSection}>
            <View style={styles.venueSectionHeader}>
              <Text style={styles.sectionTitle}>Mekan seçimi</Text>
              <Text style={styles.sectionCount}>{venues.length} mekan</Text>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              decelerationRate="fast"
              snapToInterval={venueCardWidth + spacing.md}
              snapToAlignment="start"
              onMomentumScrollEnd={handleVenueCarouselMomentumEnd}
              style={styles.venueHorizontalScroll}
              contentContainerStyle={styles.venueHorizontalContent}
            >
              {venues.map((v) => {
                const active = selectedVenue?.id === v.id;
                return (
                  <Pressable
                    key={v.id}
                    style={({ pressed }) => [
                      styles.venueCard,
                      { width: venueCardWidth },
                      active && styles.venueCardActive,
                      pressed && styles.pressedSoft,
                    ]}
                    onPress={() => selectVenue(v)}
                  >
                    {v.cover_image ? (
                      <Image source={{ uri: v.cover_image }} style={styles.venueImg} />
                    ) : null}
                    <View style={styles.venueInfo}>
                      <View>
                        <View style={styles.venueHeaderRow}>
                          <Text style={styles.venueName} numberOfLines={1}>
                            {v.name}
                          </Text>
                          {active && (
                            <View style={styles.selectedBadge}>
                              <Text style={styles.selectedBadgeText}>Seçili</Text>
                            </View>
                          )}
                        </View>
                        <Text style={styles.venueDesc} numberOfLines={2}>
                          {v.description}
                        </Text>
                        <View style={styles.addrRow}>
                          <Ionicons
                            name="location-outline"
                            size={iconSize.sm}
                            color={colors.textMuted}
                          />
                          <Text style={styles.venueAddr} numberOfLines={1}>
                            {v.address}
                          </Text>
                        </View>
                      </View>
                      <View style={styles.venueActionsRow}>
                        <Pressable
                          style={({ pressed }) => [
                            styles.browseMenuBtn,
                            v.is_open === false && { opacity: 0.5 },
                            pressed && styles.pressedSoft,
                          ]}
                          disabled={v.is_open === false}
                          onPress={async () => {
                            try {
                              await browseVenue(v);
                            } catch (err: any) {
                              showErrorDialog('Menü yüklenemedi', err?.message || 'Lütfen tekrar deneyin.');
                            }
                          }}
                        >
                          <Ionicons
                            name={v.is_open === false ? 'lock-closed-outline' : 'book-outline'}
                            size={iconSize.sm}
                            color={v.is_open === false ? colors.textMuted : colors.accent}
                          />
                          <Text
                            style={[
                              styles.browseMenuText,
                              v.is_open === false && { color: colors.textMuted },
                            ]}
                          >
                            {v.is_open === false ? 'Şu an kapalı' : 'Menüyü incele'}
                          </Text>
                        </Pressable>
                      </View>
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>

            {selectedVenue && (
              <View style={styles.joinByCodeCard}>
                <Text style={styles.sectionTitleCompact}>Masaya katılım</Text>
                <Text style={styles.joinHintText}>
                  Başkalarının hesabına erişilmemesi için masaya QR okutarak veya arkadaşlarınızın
                  paylaştığı 6 haneli masa kodu ile katılabilirsiniz.
                </Text>
                <View style={styles.shareCodeRow}>
                  <TextInput
                    value={shareCodeInput}
                    onChangeText={(txt) => setShareCodeInput(txt.toUpperCase())}
                    placeholder="Örn: A7K2M9"
                    placeholderTextColor={colors.textMuted}
                    autoCapitalize="characters"
                    maxLength={8}
                    style={styles.shareCodeInput}
                  />
                  <Pressable
                    style={({ pressed }) => [styles.joinBtn, pressed && styles.pressedSoft]}
                    disabled={entering || !shareCodeInput.trim()}
                    onPress={async () => {
                      if (!shareCodeInput.trim()) return;
                      setEntering(true);
                      try {
                        await enterWithShareCode(shareCodeInput.trim());
                        setShareCodeInput('');
                      } catch (err: any) {
                        showErrorDialog('Masa kodu hatası', err?.message || 'Oturuma katılınamadı.');
                      } finally {
                        setEntering(false);
                      }
                    }}
                  >
                    <Text style={styles.joinBtnText}>Katıl</Text>
                  </Pressable>
                </View>

                {tables.length > 0 && selectedVenue.is_open !== false ? (
                  <Pressable
                    style={({ pressed }) => [styles.demoTableBtn, pressed && styles.pressedSoft]}
                    disabled={entering}
                    onPress={() => handleTablePress(tables[0].id)}
                  >
                    <Ionicons name="flask-outline" size={iconSize.sm} color={colors.accent} />
                    <Text style={styles.demoTableBtnText}>
                      Demo Masa Aç ({tables[0].table_name || tables[0].tableName})
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            )}
          </View>
        )}

        <View style={styles.teamFooter}>
          <Text style={styles.teamFooterTitle}>Proje ekibi</Text>
          <Text style={styles.teamFooterNames}>
            Selman Özoğul, Abdullah Emirhan Yıldırım, Burhan Keseli, Eren Akın Özdemir
          </Text>
        </View>
      </ScrollView>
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
    backgroundColor: 'rgba(250, 248, 245, 0.84)',
  },
  refreshWrap: {
    marginHorizontal: -spacing.lg,
  },
  pressedSoft: {
    opacity: 0.78,
  },
  pressedDark: {
    opacity: 0.88,
  },
  pressedAccent: {
    backgroundColor: colors.accentPressed,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: colors.bgCanvas,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  brandCol: {
    flex: 1,
    paddingRight: spacing.sm,
  },
  brandTitle: {
    ...typography.display,
  },
  brandSubtitle: {
    fontSize: 12,
    color: colors.textMuted,
    fontWeight: '500',
    marginTop: 2,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    backgroundColor: colors.bgSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    backgroundColor: colors.accentSoft,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  profileBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.accentText,
  },
  apiConfigBox: {
    backgroundColor: colors.bgSurface,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  apiConfigLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
    marginBottom: spacing.xs,
  },
  apiConfigRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  apiInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.bgCanvas,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    minHeight: 44,
    fontSize: 13,
    color: colors.textPrimary,
  },
  apiSaveBtn: {
    backgroundColor: colors.bgInverse,
    paddingHorizontal: spacing.lg,
    minHeight: 44,
    justifyContent: 'center',
    borderRadius: radius.md,
  },
  apiSaveText: {
    color: colors.textOnDark,
    fontWeight: '700',
    fontSize: 13,
  },
  adminBanner: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.bgInverse,
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.md,
    minHeight: 56,
  },
  adminBannerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    flex: 1,
  },
  adminTextCol: {
    flex: 1,
  },
  adminBannerTitle: {
    color: colors.textOnDark,
    fontWeight: '700',
    fontSize: 14,
  },
  adminBannerSub: {
    color: colors.textMutedOnDark,
    fontSize: 12,
    marginTop: 2,
  },
  errorStateBox: {
    marginTop: spacing.xl,
    backgroundColor: colors.bgSurface,
    borderRadius: radius.lg,
    padding: spacing.xl,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    alignItems: 'center',
  },
  errorIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.dangerSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  errorStateTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.textPrimary,
    textAlign: 'center',
  },
  errorStateText: {
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: spacing.xs,
    marginBottom: spacing.lg,
    lineHeight: 19,
  },
  errorApiInput: {
    width: '100%',
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.bgCanvas,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    minHeight: 46,
    fontSize: 13,
    color: colors.textPrimary,
    marginBottom: spacing.md,
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    backgroundColor: colors.accent,
    paddingHorizontal: spacing.xl,
    minHeight: 48,
    borderRadius: radius.md,
    width: '100%',
  },
  retryBtnText: {
    color: colors.textOnAccent,
    fontWeight: '700',
    fontSize: 14,
  },
  venueActionsRow: {
    flexDirection: 'row',
    marginTop: spacing.md,
  },
  browseMenuBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.accentSoft,
    paddingHorizontal: spacing.md,
    minHeight: 44,
    borderRadius: radius.sm,
  },
  browseMenuText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.accentText,
  },
  modeSwitch: {
    flexDirection: 'row',
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    backgroundColor: colors.bgSubtle,
    borderRadius: radius.md,
    padding: spacing.xs,
  },
  modeBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    borderRadius: radius.sm,
  },
  modeBtnActive: {
    backgroundColor: colors.bgSurface,
  },
  modeBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  modeBtnTextActive: {
    color: colors.textPrimary,
    fontWeight: '700',
  },
  scroll: {
    flex: 1,
    paddingHorizontal: spacing.lg,
  },
  sectionTitle: {
    ...typography.sectionTitle,
    marginTop: spacing.xl,
    marginBottom: spacing.md,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.xl,
    marginBottom: spacing.md,
  },
  sectionTitleCompact: {
    ...typography.sectionTitle,
    flex: 1,
  },
  qrVenueChipsScroll: {
    marginBottom: spacing.md,
  },
  qrVenueChipsRow: {
    gap: spacing.sm,
  },
  qrVenueChip: {
    minHeight: 40,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: colors.bgSurface,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    justifyContent: 'center',
  },
  qrVenueChipActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  qrVenueChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  qrVenueChipTextActive: {
    color: colors.textOnAccent,
    fontWeight: '700',
  },
  venueSection: {
    paddingBottom: spacing.md,
  },
  venueSectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
  },
  sectionCount: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textMuted,
    ...typography.tabular,
  },
  venueHorizontalScroll: {
    marginHorizontal: -spacing.lg,
  },
  venueHorizontalContent: {
    paddingHorizontal: spacing.lg,
    gap: spacing.md,
    paddingBottom: spacing.xs,
  },
  venueCard: {
    backgroundColor: colors.bgSurface,
    borderRadius: radius.lg,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: colors.borderSubtle,
  },
  venueCardActive: {
    borderColor: colors.accent,
  },
  venueImg: {
    width: '100%',
    height: 128,
    backgroundColor: colors.bgSubtle,
  },
  venueInfo: {
    flex: 1,
    justifyContent: 'space-between',
    padding: spacing.lg,
  },
  venueHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  venueName: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.textPrimary,
    flex: 1,
  },
  selectedBadge: {
    backgroundColor: colors.accentSoft,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  selectedBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.accentText,
  },
  venueDesc: {
    fontSize: 13,
    color: colors.textSecondary,
    marginTop: spacing.xs,
    lineHeight: 19,
  },
  addrRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.sm,
  },
  venueAddr: {
    fontSize: 12,
    color: colors.textMuted,
    fontWeight: '500',
    flex: 1,
  },
  tableGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  tableCard: {
    width: '48.5%',
    minHeight: 88,
    backgroundColor: colors.bgSurface,
    borderRadius: radius.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    justifyContent: 'space-between',
  },
  tableCardOccupied: {
    borderColor: colors.warningBorder,
    backgroundColor: colors.warningSoft,
  },
  tableTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.xs,
  },
  statusIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  tableStatusBadge: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.success,
  },
  tableStatusOccupied: {
    color: colors.warning,
  },
  tableName: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  tableCap: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 2,
  },
  qrSection: {
    paddingBottom: spacing.lg,
  },
  cameraWrapper: {
    height: 260,
    borderRadius: radius.lg,
    overflow: 'hidden',
    backgroundColor: colors.bgInverse,
    position: 'relative',
  },
  camera: {
    flex: 1,
  },
  qrFrameOverlay: {
    position: 'absolute',
    top: '20%',
    left: '20%',
    right: '20%',
    bottom: '20%',
    borderWidth: 2,
    borderColor: colors.bgCanvas,
    borderRadius: radius.md,
  },
  permBox: {
    backgroundColor: colors.bgSurface,
    borderRadius: radius.lg,
    padding: spacing.xl,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  permIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  permText: {
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: spacing.md,
    lineHeight: 19,
  },
  permBtn: {
    marginTop: spacing.lg,
    backgroundColor: colors.accent,
    paddingHorizontal: spacing.xl,
    minHeight: 48,
    justifyContent: 'center',
    borderRadius: radius.md,
  },
  permBtnText: {
    color: colors.textOnAccent,
    fontWeight: '700',
    fontSize: 14,
  },
  qrSimGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  qrSimCard: {
    width: '48.5%',
    backgroundColor: colors.bgSurface,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    alignItems: 'center',
  },
  qrMiniFrame: {
    padding: spacing.xs,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    backgroundColor: colors.bgSurface,
    marginBottom: spacing.sm,
  },
  qrSimName: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
    textAlign: 'center',
  },
  qrSimCode: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.accent,
    marginTop: 2,
    ...typography.tabular,
  },
  qrSimStatus: {
    fontSize: 11,
    fontWeight: '600',
    marginTop: 2,
  },
  qrEnterBtn: {
    marginTop: spacing.sm,
    width: '100%',
    minHeight: 40,
    borderRadius: radius.sm,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qrEnterBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textOnAccent,
  },
  manualQrRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  manualQrInput: {
    flex: 1,
    backgroundColor: colors.bgSurface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    minHeight: 48,
    fontSize: 13,
    color: colors.textPrimary,
  },
  manualQrBtn: {
    backgroundColor: colors.accent,
    paddingHorizontal: spacing.xl,
    minHeight: 48,
    justifyContent: 'center',
    borderRadius: radius.md,
  },
  manualQrBtnText: {
    color: colors.textOnAccent,
    fontWeight: '700',
    fontSize: 14,
  },
  loaderBox: {
    paddingVertical: 50,
    alignItems: 'center',
  },
  loaderText: {
    marginTop: spacing.md,
    color: colors.textMuted,
    fontSize: 14,
  },
  joinByCodeCard: {
    backgroundColor: colors.bgSurface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: spacing.lg,
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  joinHintText: {
    fontSize: 12,
    color: colors.textSecondary,
    lineHeight: 18,
  },
  shareCodeRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  shareCodeInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 1.5,
    color: colors.textPrimary,
    backgroundColor: colors.bgCanvas,
  },
  joinBtn: {
    backgroundColor: colors.accent,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.sm,
    justifyContent: 'center',
    alignItems: 'center',
  },
  joinBtnText: {
    color: colors.textOnAccent,
    fontSize: 14,
    fontWeight: '700',
  },
  demoTableBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: radius.sm,
    backgroundColor: colors.accentSoft,
    marginTop: spacing.xs,
  },
  demoTableBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.accentText,
  },
  teamFooter: {
    marginTop: spacing.xl,
    marginBottom: spacing.xxl,
    alignItems: 'center',
    paddingVertical: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
  },
  teamFooterTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  teamFooterNames: {
    fontSize: 12,
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: spacing.xs,
    lineHeight: 18,
  },
});
