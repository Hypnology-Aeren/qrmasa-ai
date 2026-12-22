import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BackHandler,
  Linking,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  Vibration,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';

import { NetworkGuard } from './src/components/NetworkGuard';
import { AnimatedFoodLoader } from './src/components/AnimatedFoodLoader';
import { ProductCustomizeModal } from './src/components/ProductCustomizeModal';
import { CartModal } from './src/components/CartModal';
import { ProfileModal } from './src/components/ProfileModal';
import { AppDialogHost } from './src/components/AppDialog';

import { EntryScreen } from './src/screens/EntryScreen';
import { AuthScreen } from './src/screens/AuthScreen';
import { MenuScreen } from './src/screens/MenuScreen';
import { AIChatScreen } from './src/screens/AIChatScreen';
import { OrdersAndBillScreen } from './src/screens/OrdersAndBillScreen';
import { AdminDashboardScreen } from './src/screens/AdminDashboardScreen';
import { SystemAdminScreen } from './src/screens/SystemAdminScreen';

import { useAuthStore } from './src/store/useAuthStore';
import { useCartStore } from './src/store/useCartStore';
import { showAppDialog, showErrorDialog, useDialogStore } from './src/store/useDialogStore';
import { useSessionStore } from './src/store/useSessionStore';
import { extractQrPayloadFromUrl } from './src/utils/qrCode';
import { OrderStatus, Product, User, USER_ROLE_LABELS } from './src/types';
import { colors, iconSize, radius, spacing, typography } from './src/theme/tokens';

type ActiveTab = 'MENU' | 'BILL';

export default function App() {
  const { isHydrated, hydrate, user, logout } = useAuthStore();
  const { session, venue, billSummary, fetchBillAndOrders, leaveTable } = useSessionStore();
  const cartCount = useCartStore((s) => s.items.reduce((acc, it) => acc + it.quantity, 0));
  const activeDialog = useDialogStore((s) => s.dialog);
  const dialogSubmitting = useDialogStore((s) => s.isSubmitting);

  const [activeTab, setActiveTab] = useState<ActiveTab>('MENU');
  const [tabHistory, setTabHistory] = useState<ActiveTab[]>([]);

  const [authVisible, setAuthVisible] = useState(false);
  const [authContextMessage, setAuthContextMessage] = useState<string | null>(null);
  const [resumeCartAfterAuth, setResumeCartAfterAuth] = useState(false);
  const [roleBanner, setRoleBanner] = useState<string | null>(null);
  const [orderNotif, setOrderNotif] = useState<{
    type: 'CANCELLED' | 'READY';
    title: string;
    subtitle: string;
  } | null>(null);
  const prevOrderStatusMapRef = useRef<Map<number, OrderStatus>>(new Map());
  const billInitializedRef = useRef(false);

  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [suggestedRemoved, setSuggestedRemoved] = useState<string[]>([]);
  const [cartVisible, setCartVisible] = useState(false);
  const [assistantVisible, setAssistantVisible] = useState(false);
  const [profileVisible, setProfileVisible] = useState(false);

  const childBackRef = useRef<(() => boolean) | null>(null);
  const allowWebExitRef = useRef(false);

  const promptExitApp = useCallback(() => {
    showAppDialog({
      variant: 'warning',
      confirmTone: 'danger',
      title: 'Uygulamadan çıkılsın mı?',
      lines: ['Uygulamadan çıkmak üzeresiniz. Devam etmek istiyor musunuz?'],
      cancelLabel: 'Uygulamada kal',
      confirmLabel: 'Çık',
      onConfirm: () => {
        if (Platform.OS === 'web' && typeof window !== 'undefined') {
          allowWebExitRef.current = true;
          window.close();
          if (!window.closed) {
            window.location.replace('about:blank');
          }
        } else {
          BackHandler.exitApp();
        }
      },
    });
  }, []);

  useEffect(() => {
    hydrate();
  }, []);

  useEffect(() => {
    const isBusiness = user?.role === 'ADMIN' || user?.role === 'RESTAURANT';
    const token = session?.sessionToken;
    prevOrderStatusMapRef.current = new Map();
    billInitializedRef.current = false;
    setOrderNotif(null);

    if (isBusiness || !token) return;

    fetchBillAndOrders(true);
    const interval = setInterval(() => {
      fetchBillAndOrders(true);
    }, 5000);
    return () => clearInterval(interval);
  }, [session?.sessionToken, user?.role, fetchBillAndOrders]);

  useEffect(() => {
    const isBusiness = user?.role === 'ADMIN' || user?.role === 'RESTAURANT';
    if (isBusiness || !session?.sessionToken) return;
    const orders = billSummary?.orders || [];
    if (orders.length === 0) return;

    const prevMap = prevOrderStatusMapRef.current;
    if (!billInitializedRef.current) {
      for (const o of orders) {
        prevMap.set(o.id, o.status);
      }
      billInitializedRef.current = true;
      return;
    }

    for (const o of orders) {
      const prev = prevMap.get(o.id);
      if (prev && prev !== 'CANCELLED' && o.status === 'CANCELLED') {
        const itemSummary = (o.items || [])
          .map((i) => `${i.quantity}x ${i.productName}`)
          .join(', ');
        const reason = o.cancelReason || 'Restoran tarafından iptal edildi';
        Vibration.vibrate([0, 300, 120, 300]);
        setOrderNotif({
          type: 'CANCELLED',
          title: `Sipariş #${o.id} iptal edildi`,
          subtitle: `${itemSummary ? `${itemSummary} • ` : ''}Neden: ${reason}`,
        });
        showAppDialog({
          variant: 'error',
          title: 'Siparişiniz iptal edildi',
          lines: [
            `Sipariş #${o.id} restoran tarafından iptal edildi.`,
            ...(itemSummary ? [`Ürünler: ${itemSummary}`] : []),
            `İptal nedeni: ${reason}`,
          ],
          confirmLabel: 'Siparişlere git',
          cancelLabel: 'Kapat',
          onConfirm: () => setActiveTab('BILL'),
        });
      } else if (prev && prev !== 'READY' && o.status === 'READY') {
        Vibration.vibrate([0, 220, 100, 220]);
        setOrderNotif({
          type: 'READY',
          title: `Siparişiniz hazır! (#${o.id})`,
          subtitle: 'Siparişiniz servise hazır.',
        });
      }
      prevMap.set(o.id, o.status);
    }
  }, [billSummary?.orders, session?.sessionToken, user?.role]);

  useEffect(() => {
    if (!isHydrated) return;
    let active = true;

    const handleDeepLink = async (rawUrl: string | null | undefined) => {
      if (!active || !rawUrl) return;
      let qrPayload: string | null = null;
      try {
        qrPayload = extractQrPayloadFromUrl(rawUrl);
      } catch {
        return;
      }
      if (!qrPayload) return;
      try {
        await useSessionStore.getState().enterWithQr(qrPayload);
        if (Platform.OS === 'web' && typeof window !== 'undefined' && window.history?.replaceState) {
          const cleanUrl = window.location.pathname || '/';
          window.history.replaceState(window.history.state, '', cleanUrl);
        }
      } catch (err: any) {
        showErrorDialog('QR bağlantı hatası', err?.message || 'Masa QR kodu açılamadı.');
      }
    };

    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      handleDeepLink(window.location.href);
    } else {
      Linking.getInitialURL()
        .then(handleDeepLink)
        .catch(() => {});
    }

    const sub = Linking.addEventListener('url', (event) => {
      handleDeepLink(event.url);
    });

    return () => {
      active = false;
      sub.remove();
    };
  }, [isHydrated]);

  useEffect(() => {
    if (!venue) {
      setActiveTab('MENU');
      setTabHistory([]);
      setAssistantVisible(false);
    }
  }, [venue]);

  const navigateTab = useCallback(
    (nextTab: ActiveTab) => {
      if (nextTab === activeTab) return;
      setTabHistory((prev) => [...prev, activeTab]);
      setActiveTab(nextTab);
    },
    [activeTab]
  );

  const openAuthPanel = useCallback(
    (contextMsg: string | null = null, resumeCart = false) => {
      setAuthContextMessage(contextMsg);
      setResumeCartAfterAuth(resumeCart);
      setAuthVisible(true);
    },
    []
  );

  const handleAuthSuccess = useCallback(
    (loggedUser: User) => {
      setAuthVisible(false);
      setAuthContextMessage(null);
      const roleLabel = USER_ROLE_LABELS[loggedUser.role];
      const detail =
        loggedUser.role === 'RESTAURANT' && loggedUser.managedVenueName
          ? loggedUser.managedVenueName
          : loggedUser.fullName;
      setRoleBanner(`Giriş yapıldı: ${roleLabel} hesabı (${detail})`);
      setTimeout(() => {
        setRoleBanner(null);
      }, 3200);

      if (resumeCartAfterAuth) {
        setResumeCartAfterAuth(false);
        setCartVisible(true);
        return;
      }
    },
    [resumeCartAfterAuth]
  );

  const handleBackNavigation = useCallback((): boolean => {
    if (activeDialog) {
      if (!dialogSubmitting) {
        useDialogStore.getState().hideDialog();
      }
      return true;
    }
    if (selectedProduct) {
      setSelectedProduct(null);
      return true;
    }
    if (cartVisible) {
      setCartVisible(false);
      return true;
    }
    if (assistantVisible) {
      setAssistantVisible(false);
      return true;
    }
    if (profileVisible) {
      setProfileVisible(false);
      return true;
    }
    if (authVisible) {
      setAuthVisible(false);
      setResumeCartAfterAuth(false);
      setAuthContextMessage(null);
      return true;
    }
    if (childBackRef.current && childBackRef.current()) {
      return true;
    }
    if (user?.role === 'ADMIN' || user?.role === 'RESTAURANT') {
      promptExitApp();
      return true;
    }
    if (venue) {
      if (tabHistory.length > 0) {
        const prev = tabHistory[tabHistory.length - 1];
        setTabHistory((h) => h.slice(0, -1));
        setActiveTab(prev);
        return true;
      }
      if (activeTab !== 'MENU') {
        setActiveTab('MENU');
        return true;
      }
      leaveTable();
      return true;
    }
    promptExitApp();
    return true;
  }, [
    activeDialog,
    dialogSubmitting,
    selectedProduct,
    cartVisible,
    assistantVisible,
    profileVisible,
    authVisible,
    user?.role,
    venue,
    tabHistory,
    activeTab,
    leaveTable,
    promptExitApp,
  ]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', handleBackNavigation);
    return () => sub.remove();
  }, [handleBackNavigation]);

  // Web tarayıcı geri tuşu için geçmiş senkronizasyonu
  const canNavigateBack = Boolean(
    activeDialog ||
      selectedProduct ||
      cartVisible ||
      assistantVisible ||
      profileVisible ||
      authVisible ||
      user?.role === 'ADMIN' ||
      user?.role === 'RESTAURANT' ||
      venue
  );

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    if (allowWebExitRef.current) return;
    if (canNavigateBack) {
      window.history.pushState({ qrmasaNav: true }, '');
    } else if (!window.history.state?.qrmasaRoot && !window.history.state?.qrmasaNav) {
      window.history.pushState({ qrmasaRoot: true }, '');
    }
  }, [canNavigateBack, activeTab, user?.role, authVisible, assistantVisible, Boolean(venue)]);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onPopState = () => {
      if (allowWebExitRef.current) return;
      handleBackNavigation();
      if (!window.history.state?.qrmasaRoot && !window.history.state?.qrmasaNav) {
        window.history.pushState({ qrmasaRoot: true }, '');
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [handleBackNavigation]);

  const handleOpenProduct = (product: Product, preRemoved: string[] = []) => {
    setSuggestedRemoved(preRemoved);
    setSelectedProduct(product);
  };

  if (!isHydrated) {
    return (
      <View style={styles.loadingScreen}>
        <AnimatedFoodLoader variant="fullscreen" title="Menü hazırlanıyor..." />
      </View>
    );
  }

  const isAdmin = user?.role === 'ADMIN';
  const isRestaurant = user?.role === 'RESTAURANT';

  return (
    <SafeAreaProvider>
      <NetworkGuard>
        <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
          <StatusBar style="dark" />

          {roleBanner && (
            <View style={styles.roleToast}>
              <Ionicons
                name="checkmark-circle-outline"
                size={iconSize.sm}
                color={colors.successOnDark}
              />
              <Text style={styles.roleToastText} numberOfLines={1}>
                {roleBanner}
              </Text>
            </View>
          )}

          {orderNotif && !isAdmin && !isRestaurant && (
            <Pressable
              onPress={() => {
                setOrderNotif(null);
                setActiveTab('BILL');
              }}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: spacing.sm,
                backgroundColor: orderNotif.type === 'CANCELLED' ? colors.danger : colors.success,
                paddingHorizontal: spacing.lg,
                paddingVertical: spacing.sm,
              }}
            >
              <Ionicons
                name={orderNotif.type === 'CANCELLED' ? 'alert-circle' : 'checkmark-circle'}
                size={iconSize.md}
                color="#FFFFFF"
              />
              <View style={{ flex: 1 }}>
                <Text style={{ color: '#FFFFFF', fontSize: 13, fontWeight: '700' }}>
                  {orderNotif.title}
                </Text>
                <Text
                  style={{ color: 'rgba(255,255,255,0.92)', fontSize: 11 }}
                  numberOfLines={2}
                >
                  {orderNotif.subtitle}
                </Text>
              </View>
              <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '700' }}>Gör</Text>
            </Pressable>
          )}

          {authVisible ? (
            <AuthScreen
              contextMessage={authContextMessage}
              onClose={() => {
                setAuthVisible(false);
                setResumeCartAfterAuth(false);
                setAuthContextMessage(null);
              }}
              onAuthSuccess={handleAuthSuccess}
            />
          ) : isAdmin ? (
            <SystemAdminScreen
              onLogout={async () => {
                await logout();
              }}
              backHandlerRef={childBackRef}
            />
          ) : isRestaurant ? (
            <AdminDashboardScreen
              onLogout={async () => {
                await logout();
              }}
              backHandlerRef={childBackRef}
            />
          ) : !venue ? (
            <EntryScreen
              onOpenAuth={() => openAuthPanel()}
              onOpenProfile={() => setProfileVisible(true)}
              backHandlerRef={childBackRef}
            />
          ) : (
            <View style={styles.mainContent}>
              <View style={styles.screenArea}>
                {activeTab === 'MENU' && (
                  <MenuScreen
                    onSelectProduct={handleOpenProduct}
                    onOpenAiTab={() => setAssistantVisible(true)}
                    onOpenProfile={() => setProfileVisible(true)}
                    onOpenAuth={() => openAuthPanel()}
                    backHandlerRef={childBackRef}
                  />
                )}
                {activeTab === 'BILL' && <OrdersAndBillScreen />}
              </View>

              <View style={styles.bottomNav}>
                <Pressable
                  style={({ pressed }) => [styles.navItem, pressed && styles.navItemPressed]}
                  onPress={() => navigateTab('MENU')}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: activeTab === 'MENU' }}
                >
                  <Ionicons
                    name={activeTab === 'MENU' ? 'restaurant' : 'restaurant-outline'}
                    size={iconSize.lg}
                    color={activeTab === 'MENU' ? colors.accent : colors.textMuted}
                  />
                  <Text style={[styles.navText, activeTab === 'MENU' && styles.navTextActive]}>
                    Menü
                  </Text>
                </Pressable>

                <Pressable
                  style={({ pressed }) => [styles.navItem, pressed && styles.navItemPressed]}
                  onPress={() => setCartVisible(true)}
                  accessibilityRole="button"
                  accessibilityLabel={
                    cartCount > 0 ? `Sepeti aç, ${cartCount} ürün` : 'Sepeti aç'
                  }
                >
                  <View style={styles.iconWrap}>
                    <Ionicons
                      name={cartVisible ? 'cart' : 'cart-outline'}
                      size={iconSize.lg}
                      color={cartVisible || cartCount > 0 ? colors.accent : colors.textMuted}
                    />
                    {cartCount > 0 && (
                      <View style={styles.cartBadge}>
                        <Text style={styles.cartBadgeText}>
                          {cartCount > 99 ? '99+' : cartCount}
                        </Text>
                      </View>
                    )}
                  </View>
                  <Text
                    style={[
                      styles.navText,
                      (cartVisible || cartCount > 0) && styles.navTextActive,
                    ]}
                  >
                    Sepet
                  </Text>
                </Pressable>

                <Pressable
                  style={({ pressed }) => [styles.navItem, pressed && styles.navItemPressed]}
                  onPress={() => navigateTab('BILL')}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: activeTab === 'BILL' }}
                >
                  <View style={styles.iconWrap}>
                    <Ionicons
                      name={activeTab === 'BILL' ? 'receipt' : 'receipt-outline'}
                      size={iconSize.lg}
                      color={activeTab === 'BILL' ? colors.accent : colors.textMuted}
                    />
                    {billSummary && billSummary.remainingAmount > 0 && (
                      <View style={styles.navDot} />
                    )}
                  </View>
                  <Text style={[styles.navText, activeTab === 'BILL' && styles.navTextActive]}>
                    Hesap
                  </Text>
                </Pressable>
              </View>
            </View>
          )}

          <ProductCustomizeModal
            visible={Boolean(selectedProduct)}
            product={selectedProduct}
            initialRemovedIngredients={suggestedRemoved}
            onClose={() => setSelectedProduct(null)}
          />

          <CartModal
            visible={cartVisible}
            onClose={() => setCartVisible(false)}
            onOrderSuccess={() => navigateTab('BILL')}
            onRequireAuth={() => {
              setCartVisible(false);
              openAuthPanel(
                'Siparişinizi mutfağa göndermek için giriş yapın veya yeni hesap oluşturun.',
                true
              );
            }}
          />

          <ProfileModal
            visible={profileVisible}
            onClose={() => setProfileVisible(false)}
            onOpenAuth={() => openAuthPanel()}
          />

          <Modal
            visible={assistantVisible}
            transparent
            animationType="slide"
            onRequestClose={() => setAssistantVisible(false)}
          >
            <View style={styles.assistantBackdrop}>
              <Pressable
                style={styles.assistantBackdropDismiss}
                onPress={() => setAssistantVisible(false)}
                accessibilityLabel="Asistanı kapat"
              />
              <View style={styles.assistantSheet}>
                <AIChatScreen
                  onSelectProduct={(product, preRemoved) => {
                    setAssistantVisible(false);
                    handleOpenProduct(product, preRemoved);
                  }}
                  onClose={() => setAssistantVisible(false)}
                  onOpenAuth={() => {
                    setAssistantVisible(false);
                    openAuthPanel();
                  }}
                />
              </View>
            </View>
          </Modal>

          <AppDialogHost scope="root" />
        </SafeAreaView>
      </NetworkGuard>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.bgCanvas,
  },
  roleToast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.bgInverse,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderStrong,
  },
  roleToastText: {
    color: colors.textOnDark,
    fontSize: 12,
    fontWeight: '700',
    flex: 1,
  },
  loadingScreen: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.bgCanvas,
  },
  loadingText: {
    marginTop: spacing.md,
    fontSize: 15,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  mainContent: {
    flex: 1,
  },
  screenArea: {
    flex: 1,
    position: 'relative',
  },
  assistantFab: {
    position: 'absolute',
    right: spacing.lg,
    bottom: spacing.lg,
    zIndex: 30,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.bgInverse,
    borderRadius: radius.pill,
    minHeight: 48,
    paddingHorizontal: spacing.lg,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    elevation: 4,
    shadowColor: '#1C1917',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.22,
    shadowRadius: 6,
  },
  assistantFabPressed: {
    opacity: 0.85,
  },
  assistantFabText: {
    color: colors.textOnDark,
    fontSize: 13,
    fontWeight: '700',
  },
  assistantBackdrop: {
    flex: 1,
    backgroundColor: colors.scrim,
    justifyContent: 'flex-end',
  },
  assistantBackdropDismiss: {
    flex: 1,
  },
  assistantSheet: {
    height: '86%',
    backgroundColor: colors.bgCanvas,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    overflow: 'hidden',
  },
  cartBadge: {
    position: 'absolute',
    top: -6,
    right: -10,
    minWidth: 18,
    height: 18,
    borderRadius: radius.pill,
    paddingHorizontal: 4,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cartBadgeText: {
    color: colors.textOnAccent,
    fontSize: 10,
    fontWeight: '700',
    ...typography.tabular,
  },
  bottomNav: {
    flexDirection: 'row',
    backgroundColor: colors.bgSurface,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
    paddingTop: spacing.xs,
    paddingBottom: spacing.xs,
  },
  navItem: {
    flex: 1,
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  navItemPressed: {
    opacity: 0.65,
  },
  iconWrap: {
    position: 'relative',
  },
  navText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textMuted,
  },
  navTextActive: {
    color: colors.accent,
    fontWeight: '700',
    ...typography.tabular,
  },
  navDot: {
    position: 'absolute',
    top: -2,
    right: -5,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.warning,
  },
});
