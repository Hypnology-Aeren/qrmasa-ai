import React, { MutableRefObject, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Image,
  Linking,
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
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
import { apiRequest, getApiBaseUrl } from '../services/api';
import { CafeTable, Category, Order, OrderStatus, Product, ServiceRequest, USER_ROLE_LABELS, Venue } from '../types';
import { useAuthStore } from '../store/useAuthStore';
import { showAppDialog, showErrorDialog, useDialogStore } from '../store/useDialogStore';
import { AppDialogHost } from '../components/AppDialog';
import { QrCodeImage } from '../components/QrCodeImage';
import { TableQrModal } from '../components/TableQrModal';
import { getTableQrPayload } from '../utils/qrCode';
import { pickProductImageFromGallery } from '../utils/imagePicker';
import { colors, hitSlop, iconSize, radius, spacing, typography } from '../theme/tokens';
import { AnimatedFoodLoader } from '../components/AnimatedFoodLoader';

interface Props {
  onLogout: () => void;
  backHandlerRef?: MutableRefObject<(() => boolean) | null>;
}

const STATUS_LABELS: Record<OrderStatus, string> = {
  PENDING: 'Bekliyor',
  PREPARING: 'Hazırlanıyor',
  READY: 'Servise hazır',
  SERVED: 'Servis edildi',
  CANCELLED: 'İptal edildi',
};

const NEXT_STATUS: Record<OrderStatus, { next: OrderStatus; label: string; color: string } | null> =
  {
    PENDING: { next: 'PREPARING', label: 'Hazırlamaya başla', color: colors.warning },
    PREPARING: { next: 'READY', label: 'Servise hazır', color: colors.accent },
    READY: { next: 'SERVED', label: 'Servis edildi', color: colors.success },
    SERVED: null,
    CANCELLED: null,
  };

export const AdminDashboardScreen: React.FC<Props> = ({
  onLogout,
  backHandlerRef,
}) => {
  const user = useAuthStore((s) => s.user);

  const [venues, setVenues] = useState<Venue[]>([]);

  const [tab, setTab] = useState<'ORDERS' | 'PRODUCTS' | 'TABLES'>('ORDERS');
  const [refreshing, setRefreshing] = useState(false);

  const [stats, setStats] = useState<any>(null);
  const [topProducts, setTopProducts] = useState<any[]>([]);
  const [serviceRequests, setServiceRequests] = useState<ServiceRequest[]>([]);
  const [period, setPeriod] = useState<'day' | 'week' | 'month' | 'all'>('all');
  const [newOrderBanner, setNewOrderBanner] = useState<string | null>(null);
  const [cancelOrderTarget, setCancelOrderTarget] = useState<number | null>(null);
  const prevPendingIdsRef = useRef<Set<number>>(new Set());
  const firstLoadDoneRef = useRef(false);
  const [orders, setOrders] = useState<Order[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [tables, setTables] = useState<any[]>([]);
  const [expandedTableDishIds, setExpandedTableDishIds] = useState<Record<number, boolean>>({});

  const [showProductModal, setShowProductModal] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [formName, setFormName] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formPrice, setFormPrice] = useState('');
  const [formCatId, setFormCatId] = useState<number>(1);
  const [formIngredients, setFormIngredients] = useState('Izgara Tavuk, Soğan, Domates');
  const [formExtras, setFormExtras] = useState('Ekstra Peynir:35, Avokado:50');
  const [formPopular, setFormPopular] = useState(false);
  const [formImageUrl, setFormImageUrl] = useState('');
  const [pickingImage, setPickingImage] = useState(false);

  const [qrModalTable, setQrModalTable] = useState<CafeTable | null>(null);
  const [showTableModal, setShowTableModal] = useState(false);
  const [tableFormMode, setTableFormMode] = useState<'SINGLE' | 'BULK'>('SINGLE');
  const [tableFormCode, setTableFormCode] = useState('');
  const [tableFormName, setTableFormName] = useState('');
  const [tableFormCapacity, setTableFormCapacity] = useState('4');
  const [tableFormBulkCount, setTableFormBulkCount] = useState('4');
  const [tableFormArea, setTableFormArea] = useState('Bahçe');
  const [savingTable, setSavingTable] = useState(false);

  const [reduceMotion, setReduceMotion] = useState(false);
  const [activeShowcaseIdx, setActiveShowcaseIdx] = useState(0);
  const [prevShowcaseIdx, setPrevShowcaseIdx] = useState(0);

  const scrollY = useRef(new Animated.Value(0)).current;
  const kenBurnsAnim = useRef(new Animated.Value(0)).current;
  const dishFadeAnim = useRef(new Animated.Value(1)).current;
  const isAtTopRef = useRef(true);

  const showcaseDishes = useMemo(() => {
    const withImg = products.filter((p) => Boolean(p.imageUrl));
    const popular = withImg.filter((p) => p.isPopular);
    return [...popular, ...withImg.filter((p) => !p.isPopular)].slice(0, 8);
  }, [products]);

  const productById = useMemo(() => {
    const map = new Map<number, Product>();
    for (const p of products) {
      map.set(p.id, p);
    }
    return map;
  }, [products]);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) setReduceMotion(enabled);
      })
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => {
      mounted = false;
      sub.remove();
    };
  }, []);

  useEffect(() => {
    if (reduceMotion) {
      kenBurnsAnim.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(kenBurnsAnim, {
          toValue: 1,
          duration: 7000,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(kenBurnsAnim, {
          toValue: 0,
          duration: 7000,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [kenBurnsAnim, reduceMotion]);

  const switchShowcaseTo = useCallback(
    (nextIdx: number) => {
      if (showcaseDishes.length === 0) return;
      const normalized =
        ((nextIdx % showcaseDishes.length) + showcaseDishes.length) % showcaseDishes.length;
      if (normalized === activeShowcaseIdx) return;
      setPrevShowcaseIdx(activeShowcaseIdx);
      setActiveShowcaseIdx(normalized);
      if (reduceMotion) {
        dishFadeAnim.setValue(1);
        return;
      }
      dishFadeAnim.setValue(0);
      Animated.timing(dishFadeAnim, {
        toValue: 1,
        duration: 420,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
    },
    [activeShowcaseIdx, dishFadeAnim, reduceMotion, showcaseDishes.length]
  );

  const activeVenueId = user?.managedVenueId || 1;
  const activeVenue = venues.find((v) => v.id === activeVenueId) || null;
  const activeVenueName = activeVenue?.name || user?.managedVenueName || 'Restoran Yönetimi';
  const activeVenueSlug = activeVenue?.slug || 'anadolu-bistro';

  useEffect(() => {
    setActiveShowcaseIdx(0);
    setPrevShowcaseIdx(0);
  }, [activeVenueId, showcaseDishes.length]);

  useEffect(() => {
    if (reduceMotion || showcaseDishes.length <= 1) return;
    const timer = setInterval(() => {
      if (isAtTopRef.current) {
        switchShowcaseTo(activeShowcaseIdx + 1);
      }
    }, 6500);
    return () => clearInterval(timer);
  }, [activeShowcaseIdx, reduceMotion, showcaseDishes.length, switchShowcaseTo]);

  const handleScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const y = e.nativeEvent.contentOffset.y;
      scrollY.setValue(y);
      isAtTopRef.current = y < 40;
      if (showcaseDishes.length > 1 && y >= 40) {
        const band = Math.floor(Math.max(0, y) / 200) % showcaseDishes.length;
        if (band !== activeShowcaseIdx) {
          switchShowcaseTo(band);
        }
      }
    },
    [activeShowcaseIdx, scrollY, showcaseDishes.length, switchShowcaseTo]
  );

  const loadVenues = async () => {
    try {
      const res = await apiRequest<{ venues: Venue[] }>('/api/venues');
      setVenues(res.venues || []);
    } catch {
      // ignore
    }
  };

  const loadAll = async (venueIdParam = activeVenueId, silent = false) => {
    if (!silent) setRefreshing(true);
    try {
      const [dashRes, ordRes, prodRes, tabRes, reqRes] = await Promise.all([
        apiRequest(`/api/admin/dashboard?venueId=${venueIdParam}`),
        apiRequest(`/api/admin/orders?venueId=${venueIdParam}`),
        apiRequest(`/api/admin/products?venueId=${venueIdParam}`),
        apiRequest(`/api/admin/tables?venueId=${venueIdParam}`),
        apiRequest<{ requests: ServiceRequest[] }>(`/api/admin/service-requests?venueId=${venueIdParam}`).catch(
          () => ({ requests: [] as ServiceRequest[] })
        ),
      ]);
      setStats(dashRes.stats);
      setTopProducts(dashRes.topProducts || []);
      setOrders(ordRes.orders);
      setCategories(prodRes.categories);
      setProducts(prodRes.products);
      setTables(tabRes.tables);
      setServiceRequests((reqRes.requests || []).filter((r) => r.status === 'PENDING'));

      const currentPending = new Set<number>(
        (ordRes.orders || []).filter((o: Order) => o.status === 'PENDING').map((o: Order) => o.id)
      );
      if (firstLoadDoneRef.current) {
        const added = [...currentPending].filter((id) => !prevPendingIdsRef.current.has(id));
        if (added.length > 0) {
          const newest = (ordRes.orders || []).find((o: Order) => o.id === added[0]);
          const tableLabel = newest?.tableName || newest?.tableCode || 'Masa';
          const itemsPreview = (newest?.items || [])
            .map((i: any) => `${i.quantity}x ${i.productName}`)
            .join(', ');
          const totalText = `${Number(newest?.totalAmount || 0).toFixed(0)} ₺`;
          setNewOrderBanner(
            `Yeni sipariş! ${tableLabel} • ${totalText}${itemsPreview ? ` (${itemsPreview})` : ''}`
          );
          Vibration.vibrate([0, 300, 120, 300, 120, 300]);
          if (!showProductModal && !showTableModal && !qrModalTable && cancelOrderTarget === null) {
            showAppDialog({
              variant: 'info',
              title: 'Yeni sipariş geldi!',
              lines: [
                `Masa: ${tableLabel}`,
                ...(itemsPreview ? [`Ürünler: ${itemsPreview}`] : []),
                `Toplam: ${Number(newest?.totalAmount || 0).toFixed(2)} ₺`,
              ],
              cancelLabel: 'Kapat',
              confirmLabel: 'Siparişlere git',
              onConfirm: () => setTab('ORDERS'),
            });
          }
        }
      } else {
        firstLoadDoneRef.current = true;
      }
      prevPendingIdsRef.current = currentPending;

      if (!showProductModal && prodRes.categories.length > 0) {
        setFormCatId((curr) =>
          prodRes.categories.some((c: Category) => c.id === curr) ? curr : prodRes.categories[0].id
        );
      }
    } catch (err: any) {
      if (!silent) showErrorDialog('Yönetim paneli hatası', err.message);
    } finally {
      if (!silent) setRefreshing(false);
    }
  };

  useEffect(() => {
    loadVenues();
  }, []);

  useEffect(() => {
    firstLoadDoneRef.current = false;
    loadAll(activeVenueId);
    const timer = setInterval(() => {
      loadAll(activeVenueId, true);
    }, 5000);
    return () => clearInterval(timer);
  }, [activeVenueId]);

  useEffect(() => {
    if (!backHandlerRef) return;
    backHandlerRef.current = () => {
      const currentDialog = useDialogStore.getState().dialog;
      if (
        currentDialog?.scope === 'productModal' ||
        currentDialog?.scope === 'tableModal' ||
        currentDialog?.scope === 'qrModal'
      ) {
        if (!useDialogStore.getState().isSubmitting) {
          useDialogStore.getState().hideDialog();
        }
        return true;
      }
      if (qrModalTable) {
        setQrModalTable(null);
        return true;
      }
      if (showTableModal) {
        setShowTableModal(false);
        return true;
      }
      if (showProductModal) {
        setShowProductModal(false);
        return true;
      }
      if (tab !== 'ORDERS') {
        setTab('ORDERS');
        return true;
      }
      return false;
    };
    return () => {
      if (backHandlerRef) backHandlerRef.current = null;
    };
  }, [backHandlerRef, qrModalTable, showTableModal, showProductModal, tab]);

  const handleUpdateOrderStatus = async (
    orderId: number,
    status: OrderStatus,
    cancelReason?: string
  ) => {
    try {
      await apiRequest(`/api/admin/orders/${orderId}/status`, {
        method: 'PATCH',
        body: { status, ...(cancelReason ? { cancelReason } : {}) },
      });
      await loadAll(activeVenueId);
    } catch (err: any) {
      showErrorDialog('İşlem başarısız', err.message);
    }
  };

  const handleResolveServiceRequest = async (reqId: number) => {
    try {
      await apiRequest(`/api/admin/service-requests/${reqId}/resolve`, {
        method: 'PATCH',
      });
      setServiceRequests((prev) => prev.filter((r) => r.id !== reqId));
    } catch (err: any) {
      showErrorDialog('Çağrı kapatılamadı', err.message);
    }
  };

  const handleToggleProductAvailability = async (product: Product) => {
    try {
      await apiRequest(`/api/admin/products/${product.id}/stock`, {
        method: 'PATCH',
        body: {
          isAvailable: !product.isAvailable,
        },
      });
      await loadAll(activeVenueId);
    } catch (err: any) {
      showErrorDialog('Güncelleme hatası', err.message);
    }
  };

  const handlePickGalleryImage = async () => {
    if (pickingImage) return;
    setPickingImage(true);
    try {
      const res = await pickProductImageFromGallery();
      if (res.error) {
        showErrorDialog('Fotoğraf seçilemedi', res.error, 'productModal');
      } else if (res.uri) {
        setFormImageUrl(res.uri);
      }
    } finally {
      setPickingImage(false);
    }
  };

  const handleCloseTable = async (tableId: number) => {
    try {
      await apiRequest(`/api/admin/tables/${tableId}/close`, {
        method: 'POST',
      });
      await loadAll(activeVenueId);
    } catch (err: any) {
      showErrorDialog('Masa kapatma hatası', err.message);
    }
  };

  const computeNextTableNumber = () => {
    let maxNo = 0;
    for (const row of tables) {
      const m = String(row.table_code || row.tableCode || '').match(/(\d+)$/);
      if (m) {
        const n = Number(m[1]);
        if (Number.isFinite(n) && n > maxNo) maxNo = n;
      }
    }
    return maxNo + 1;
  };

  const openNewTableModal = () => {
    const nextNo = computeNextTableNumber();
    setTableFormMode('SINGLE');
    setTableFormCode(`MASA-${String(nextNo).padStart(2, '0')}`);
    setTableFormName(`Masa ${nextNo}`);
    setTableFormCapacity('4');
    setTableFormBulkCount('4');
    setTableFormArea('Bahçe');
    setShowTableModal(true);
  };

  const handleSaveTable = async () => {
    if (savingTable) return;
    setSavingTable(true);
    try {
      const cap = Math.min(24, Math.max(1, Math.round(Number(tableFormCapacity) || 4)));
      if (tableFormMode === 'BULK') {
        const cnt = Math.min(30, Math.max(2, Math.round(Number(tableFormBulkCount) || 4)));
        const res = await apiRequest<{ tables: CafeTable[]; createdCount: number }>(
          '/api/admin/tables',
          {
            method: 'POST',
            body: {
              venueId: activeVenueId,
              count: cnt,
              capacity: cap,
              areaName: tableFormArea.trim(),
            },
          }
        );
        setShowTableModal(false);
        await loadAll(activeVenueId);
        showAppDialog({
          variant: 'success',
          title: 'Masalar oluşturuldu',
          lines: [
            `${res.createdCount} yeni masa ve QR kodu başarıyla hazırlandı.`,
            'QR kartlarını tek tek paylaşabilir veya toplu olarak yazdırabilirsiniz.',
          ],
          confirmLabel: 'Tamam',
        });
      } else {
        const code = tableFormCode.trim().toUpperCase().replace(/\s+/g, '-');
        const res = await apiRequest<{ table: CafeTable }>('/api/admin/tables', {
          method: 'POST',
          body: {
            venueId: activeVenueId,
            tableCode: code,
            tableName: tableFormName.trim(),
            capacity: cap,
          },
        });
        setShowTableModal(false);
        await loadAll(activeVenueId);
        if (res.table) {
          setQrModalTable(res.table);
        }
      }
    } catch (err: any) {
      showErrorDialog(
        'Masa oluşturulamadı',
        err?.message || 'Masa ve QR kodu oluşturulamadı.',
        'tableModal'
      );
    } finally {
      setSavingTable(false);
    }
  };

  const handleRegenerateTableQr = async (table: CafeTable) => {
    const res = await apiRequest<{ table: CafeTable }>(
      `/api/admin/tables/${table.id}/regenerate-qr`,
      { method: 'POST' }
    );
    await loadAll(activeVenueId);
    if (res.table) {
      setQrModalTable(res.table);
    }
  };

  const handleDeleteTable = async (table: CafeTable) => {
    await apiRequest(`/api/admin/tables/${table.id}`, {
      method: 'DELETE',
    });
    setQrModalTable(null);
    await loadAll(activeVenueId);
  };

  const handleOpenAllQrCards = async () => {
    const url = `${getApiBaseUrl()}/api/venues/${activeVenueId}/qr-cards`;
    try {
      await Linking.openURL(url);
    } catch {
      showErrorDialog('Sayfa açılamadı', 'Yazdırılabilir QR kart sayfası açılamadı.');
    }
  };

  const handleRequestCloseTable = (t: any) => {
    const remaining = Number(t.remaining_amount || 0);
    if (remaining > 0.01) {
      showAppDialog({
        variant: 'warning',
        title: 'Masayı boşalt',
        lines: [
          `${t.table_name} (${t.table_code})`,
          `Bu masada tahsil edilmemiş ${remaining.toFixed(2)} ₺ açık hesap bulunuyor.`,
          'Masa yeni müşterilere açılır; kalan ödemeyi Siparişler sekmesinden Hesap ödendi ile kaydedebilirsiniz.',
        ],
        cancelLabel: 'Vazgeç',
        confirmLabel: 'Masayı boşalt',
        onConfirm: () => handleCloseTable(t.id),
      });
      return;
    }
    handleCloseTable(t.id);
  };

  const openCashConfirmDialog = (target: {
    kind: 'ORDER' | 'TABLE';
    id: number;
    title: string;
    subtitle: string;
    amount: number;
  }) => {
    showAppDialog({
      variant: 'cash',
      title: 'Nakit ödemeyi onayla',
      lines: [
        target.title,
        target.subtitle,
        'Onayladığınızda tutar nakit ödeme olarak kaydedilir, masa hesabından düşülür ve toplam ciroya eklenir.',
      ],
      highlightText: `Tahsil edilen nakit: ${target.amount.toFixed(2)} ₺`,
      cancelLabel: 'Vazgeç',
      confirmLabel: 'Hesap ödendi',
      onConfirm: async () => {
        try {
          if (target.kind === 'ORDER') {
            await apiRequest(`/api/admin/orders/${target.id}/pay-cash`, {
              method: 'POST',
            });
          } else {
            await apiRequest(`/api/admin/tables/${target.id}/pay-cash`, {
              method: 'POST',
            });
          }
          await loadAll(activeVenueId);
        } catch (err: any) {
          await loadAll(activeVenueId).catch(() => {});
          showErrorDialog(
            'Ödeme kaydedilemedi',
            err.message || 'Nakit ödeme kaydedilemedi.'
          );
        }
      },
    });
  };

  const openNewProductModal = () => {
    setEditingProduct(null);
    setFormName('');
    setFormDesc('');
    setFormPrice('');
    setFormCatId(categories[0]?.id || 1);
    setFormIngredients('Tavuk Bonfile, Soğan, Marul');
    setFormExtras('Ekstra Sos:25, Cheddar:35');
    setFormPopular(false);
    setFormImageUrl('');
    setShowProductModal(true);
  };

  const openEditProductModal = (p: Product) => {
    setEditingProduct(p);
    setFormName(p.name);
    setFormDesc(p.description);
    setFormPrice(String(p.price));
    setFormCatId(p.categoryId);
    setFormIngredients(p.ingredients.map((i) => i.name).join(', '));
    setFormExtras(p.optionalExtras.map((e) => `${e.name}:${e.price}`).join(', '));
    setFormPopular(p.isPopular);
    setFormImageUrl(p.imageUrl || '');
    setShowProductModal(true);
  };

  const handleSaveProduct = async () => {
    if (!formName.trim() || !formPrice.trim()) {
      showErrorDialog('Eksik bilgi', 'Ürün adı ve fiyat zorunludur.', 'productModal');
      return;
    }

    const parsedIngredients = formIngredients
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((name, idx) => ({
        name,
        removable: idx > 0,
      }));

    const parsedPrice = Number(formPrice.trim().replace(',', '.'));
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      showErrorDialog('Geçersiz fiyat', 'Lütfen 0 veya üzeri geçerli bir fiyat giriniz.', 'productModal');
      return;
    }

    const parsedExtras = formExtras
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((pair, idx) => {
        const [n, pr] = pair.split(':');
        const extraPrice = Number((pr || '25').trim().replace(',', '.'));
        return {
          id: `custom_ext_${idx}_${Date.now()}`,
          name: (n || '').trim(),
          price: Number.isFinite(extraPrice) && extraPrice >= 0 ? extraPrice : 25,
        };
      })
      .filter((e) => e.name);

    const body = {
      venueId: activeVenueId,
      categoryId: formCatId,
      name: formName.trim(),
      description: formDesc.trim() || formName.trim(),
      price: parsedPrice,
      isAvailable: editingProduct ? editingProduct.isAvailable : true,
      isPopular: formPopular,
      imageUrl: formImageUrl.trim() || undefined,
      ingredients: parsedIngredients,
      optionalExtras: parsedExtras,
    };

    try {
      if (editingProduct) {
        await apiRequest(`/api/admin/products/${editingProduct.id}`, {
          method: 'PUT',
          body,
        });
      } else {
        await apiRequest('/api/admin/products', {
          method: 'POST',
          body,
        });
      }
      setShowProductModal(false);
      await loadAll(activeVenueId);
    } catch (err: any) {
      showErrorDialog('Kayıt hatası', err.message, 'productModal');
    }
  };

  const activeDish = showcaseDishes[activeShowcaseIdx] || null;
  const prevDish = showcaseDishes[prevShowcaseIdx] || activeDish;
  const backdropScale = kenBurnsAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1.08, 1.15],
  });
  const backdropTranslateY = scrollY.interpolate({
    inputRange: [0, 600],
    outputRange: [0, -24],
    extrapolate: 'clamp',
  });
  const showcaseScale = kenBurnsAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1.0, 1.07],
  });
  const showcaseTranslateX = kenBurnsAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -10],
  });

  if (refreshing && products.length === 0 && !stats) {
    return (
      <View style={styles.container}>
        <AnimatedFoodLoader
          variant="fullscreen"
          title="İşletme paneli hazırlanıyor"
          subtitle="Menü görselleri, siparişler ve masa durumu yükleniyor"
          dishes={showcaseDishes}
        />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {activeDish && (
        <View style={styles.ambientBackdropWrap} pointerEvents="none">
          {prevDish && prevDish.id !== activeDish.id && (
            <Image
              source={{ uri: prevDish.imageUrl }}
              style={styles.ambientBackdropImage}
              blurRadius={Platform.OS === 'web' ? 12 : 16}
              resizeMode="cover"
            />
          )}
          <Animated.Image
            source={{ uri: activeDish.imageUrl }}
            style={[
              styles.ambientBackdropImage,
              {
                opacity: dishFadeAnim,
                transform: [{ scale: backdropScale }, { translateY: backdropTranslateY }],
              },
            ]}
            blurRadius={Platform.OS === 'web' ? 12 : 16}
            resizeMode="cover"
          />
          <View style={styles.ambientBackdropVeil} />
        </View>
      )}

      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <View style={styles.headerTitleRow}>
            <Text style={styles.headerTitle}>Restoran Paneli</Text>
            {user?.role ? (
              <View style={styles.rolePill}>
                <Text style={styles.rolePillText}>{USER_ROLE_LABELS[user.role]}</Text>
              </View>
            ) : null}
          </View>
          <Text style={styles.headerSub} numberOfLines={1}>
            {activeVenueName}
          </Text>
        </View>
        <View style={styles.headerActions}>
          <Pressable
            style={({ pressed }) => [styles.logoutBtnWithLabel, pressed && styles.pressedSoft]}
            onPress={onLogout}
            accessibilityLabel="Çıkış yap"
          >
            <Ionicons name="log-out-outline" size={iconSize.sm} color={colors.textOnDark} />
            <Text style={styles.logoutBtnLabel}>Çıkış</Text>
          </Pressable>
        </View>
      </View>

      {newOrderBanner ? (
        <Pressable
          onPress={() => {
            setNewOrderBanner(null);
            setTab('ORDERS');
          }}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: spacing.sm,
            backgroundColor: colors.warning,
            paddingHorizontal: spacing.lg,
            paddingVertical: spacing.sm,
          }}
        >
          <Ionicons name="notifications" size={iconSize.sm} color="#FFFFFF" />
          <Text style={{ color: '#FFFFFF', fontSize: 13, fontWeight: '700', flex: 1 }}>
            {newOrderBanner}
          </Text>
          <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '600' }}>Kapat</Text>
        </Pressable>
      ) : null}

      {stats && (
        <>
          <View
            style={{
              flexDirection: 'row',
              gap: spacing.xs,
              paddingHorizontal: spacing.lg,
              paddingTop: spacing.sm,
            }}
          >
            {(
              [
                ['day', 'Bugün'],
                ['week', 'Bu Hafta'],
                ['month', 'Bu Ay'],
                ['all', 'Tümü'],
              ] as const
            ).map(([key, label]) => (
              <Pressable
                key={key}
                onPress={() => setPeriod(key)}
                style={{
                  flex: 1,
                  paddingVertical: 6,
                  borderRadius: radius.pill,
                  alignItems: 'center',
                  backgroundColor: period === key ? colors.accent : colors.bgSubtle,
                }}
              >
                <Text
                  style={{
                    fontSize: 11,
                    fontWeight: '700',
                    color: period === key ? colors.textOnAccent : colors.textSecondary,
                  }}
                >
                  {label}
                </Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.kpiRow}>
            <View style={styles.kpiCard}>
              <Text style={styles.kpiVal}>
                {Number(stats.periodStats?.[period]?.revenue ?? stats.totalRevenue ?? 0).toFixed(0)} ₺
              </Text>
              <Text style={styles.kpiLabel}>Ciro ({period === 'day' ? 'Bugün' : period === 'week' ? '7g' : period === 'month' ? '30g' : 'Toplam'})</Text>
            </View>
            <View style={styles.kpiCard}>
              <Text style={styles.kpiVal}>
                {Number(stats.pending_orders || 0) + Number(stats.preparing_orders || 0)}
              </Text>
              <Text style={styles.kpiLabel}>Aktif sipariş</Text>
            </View>
            <View style={styles.kpiCard}>
              <Text style={styles.kpiVal}>{stats.activeTables}</Text>
              <Text style={styles.kpiLabel}>Açık masa</Text>
            </View>
          </View>
        </>
      )}

      <View style={styles.tabs}>
        <Pressable
          style={({ pressed }) => [
            styles.tabItem,
            tab === 'ORDERS' && styles.tabItemActive,
            pressed && styles.pressedSoft,
          ]}
          onPress={() => setTab('ORDERS')}
        >
          <Text style={[styles.tabText, tab === 'ORDERS' && styles.tabTextActive]}>
            Siparişler ({orders.length})
          </Text>
        </Pressable>
        <Pressable
          style={({ pressed }) => [
            styles.tabItem,
            tab === 'PRODUCTS' && styles.tabItemActive,
            pressed && styles.pressedSoft,
          ]}
          onPress={() => setTab('PRODUCTS')}
        >
          <Text style={[styles.tabText, tab === 'PRODUCTS' && styles.tabTextActive]}>
            Menü ({products.length})
          </Text>
        </Pressable>
        <Pressable
          style={({ pressed }) => [
            styles.tabItem,
            tab === 'TABLES' && styles.tabItemActive,
            pressed && styles.pressedSoft,
          ]}
          onPress={() => setTab('TABLES')}
        >
          <Text style={[styles.tabText, tab === 'TABLES' && styles.tabTextActive]}>
            Masalar ({tables.length})
          </Text>
        </Pressable>
      </View>

      <Animated.ScrollView
        style={styles.scroll}
        onScroll={handleScroll}
        scrollEventThrottle={16}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadAll(activeVenueId)}
            tintColor={colors.accent}
          />
        }
      >
        {refreshing && (
          <AnimatedFoodLoader
            variant="refresh"
            title="Panel verileri güncelleniyor"
            subtitle="Siparişler ve menü yenileniyor"
            dishes={showcaseDishes}
          />
        )}

        {tab === 'ORDERS' && serviceRequests.length > 0 ? (
          <View
            style={{
              backgroundColor: colors.warningSoft,
              borderRadius: radius.md,
              borderWidth: 1,
              borderColor: colors.warning,
              padding: spacing.md,
              marginBottom: spacing.md,
              gap: spacing.sm,
            }}
          >
            <Text style={{ fontSize: 13, fontWeight: '700', color: colors.textPrimary }}>
              Garson Çağrıları ({serviceRequests.length})
            </Text>
            {serviceRequests.map((sr) => (
              <View
                key={sr.id}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: spacing.sm,
                }}
              >
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 13, fontWeight: '700', color: colors.textPrimary }}>
                    {sr.tableName || sr.tableCode}
                  </Text>
                  <Text style={{ fontSize: 12, color: colors.textSecondary }}>
                    {sr.requestType === 'BILL_CASH'
                      ? 'Nakit hesap istedi'
                      : sr.requestType === 'WATER_NAPKIN'
                      ? 'Su / peçete istedi'
                      : 'Garson çağırdı'}
                  </Text>
                </View>
                <Pressable
                  onPress={() => handleResolveServiceRequest(sr.id)}
                  style={{
                    backgroundColor: colors.accent,
                    paddingHorizontal: spacing.md,
                    paddingVertical: 6,
                    borderRadius: radius.sm,
                  }}
                >
                  <Text style={{ color: colors.textOnAccent, fontSize: 12, fontWeight: '700' }}>
                    İlgilenildi
                  </Text>
                </Pressable>
              </View>
            ))}
          </View>
        ) : null}

        {tab === 'ORDERS' && topProducts.length > 0 ? (
          <View
            style={{
              backgroundColor: colors.bgSurface,
              borderRadius: radius.md,
              borderWidth: 1,
              borderColor: colors.borderSubtle,
              padding: spacing.md,
              marginBottom: spacing.md,
              gap: 6,
            }}
          >
            <Text style={{ fontSize: 13, fontWeight: '700', color: colors.textPrimary, marginBottom: 2 }}>
              En çok satan ürünler
            </Text>
            {topProducts.slice(0, 5).map((tp, idx) => (
              <View
                key={tp.id || idx}
                style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}
              >
                <Text style={{ fontSize: 12, color: colors.textSecondary, flex: 1 }} numberOfLines={1}>
                  {idx + 1}. {tp.productName || tp.name}
                </Text>
                <Text style={{ fontSize: 12, fontWeight: '700', color: colors.textPrimary }}>
                  {tp.totalQty ?? tp.orderCount ?? 0} adet
                </Text>
              </View>
            ))}
          </View>
        ) : null}

        {tab === 'PRODUCTS' && activeDish && (
          <View style={styles.showcaseCard}>
            <Pressable
              style={styles.showcasePressArea}
              onPress={() => openEditProductModal(activeDish)}
            >
              {prevDish && prevDish.id !== activeDish.id && (
                <Image
                  source={{ uri: prevDish.imageUrl }}
                  style={styles.showcaseImage}
                  resizeMode="cover"
                />
              )}
              <Animated.Image
                source={{ uri: activeDish.imageUrl }}
                style={[
                  styles.showcaseImage,
                  {
                    opacity: dishFadeAnim,
                    transform: [{ scale: showcaseScale }, { translateX: showcaseTranslateX }],
                  },
                ]}
                resizeMode="cover"
              />
              <View style={styles.showcaseScrim} />
              <View style={styles.showcaseOverlay}>
                <View style={styles.showcaseTopRow}>
                  <Text style={styles.showcaseEyebrow}>Menü vitrini</Text>
                  <View style={styles.showcaseProgressRow}>
                    {showcaseDishes.map((dish, idx) => (
                      <View
                        key={dish.id}
                        style={[
                          styles.showcaseProgressBar,
                          idx === activeShowcaseIdx && styles.showcaseProgressBarActive,
                        ]}
                      />
                    ))}
                  </View>
                </View>

                <View style={styles.showcaseBottomRow}>
                  <View style={styles.showcaseInfo}>
                    <Text style={styles.showcaseTitle} numberOfLines={1}>
                      {activeDish.name}
                    </Text>
                    <Text style={styles.showcaseSub} numberOfLines={1}>
                      {activeDish.categoryName}, {activeDish.price.toFixed(0)} ₺
                    </Text>
                  </View>
                </View>
              </View>
            </Pressable>

            {showcaseDishes.length > 1 && (
              <View style={styles.showcaseNavRow}>
                <Pressable
                  style={({ pressed }) => [styles.showcaseNavBtn, pressed && styles.pressedSoft]}
                  onPress={() => switchShowcaseTo(activeShowcaseIdx - 1)}
                  accessibilityLabel="Önceki yemek"
                >
                  <Ionicons name="chevron-back" size={iconSize.sm} color={colors.textOnDark} />
                </Pressable>
                <Pressable
                  style={({ pressed }) => [styles.showcaseNavBtn, pressed && styles.pressedSoft]}
                  onPress={() => switchShowcaseTo(activeShowcaseIdx + 1)}
                  accessibilityLabel="Sonraki yemek"
                >
                  <Ionicons name="chevron-forward" size={iconSize.sm} color={colors.textOnDark} />
                </Pressable>
              </View>
            )}
          </View>
        )}

        {tab === 'ORDERS' && (
          <View style={styles.tabBody}>
            {orders.length === 0 ? (
              <View style={styles.emptyOrdersCard}>
                {showcaseDishes.length > 0 && (
                  <View style={styles.emptyThumbRow}>
                    {showcaseDishes.slice(0, 4).map((dish) => (
                      <Image
                        key={dish.id}
                        source={{ uri: dish.imageUrl }}
                        style={styles.emptyThumb}
                        resizeMode="cover"
                      />
                    ))}
                  </View>
                )}
                <Text style={styles.emptyMsg}>Henüz gelen sipariş bulunmuyor.</Text>
                <Text style={styles.emptyMsgSub}>
                  Menüdeki aktif ürünler sipariş geldiğinde burada listelenir.
                </Text>
              </View>
            ) : (
              orders.map((ord) => {
                const action = NEXT_STATUS[ord.status];
                const isOrderPaid = Boolean(ord.isPaid);
                const payableAmount =
                  ord.unpaidAmount !== undefined ? ord.unpaidAmount : ord.totalAmount;
                return (
                  <View key={ord.id} style={styles.card}>
                    <View style={styles.cardTop}>
                      <View style={styles.cardTitleCol}>
                        <Text style={styles.cardTitle}>
                          #{ord.id}, {ord.tableName} ({ord.tableCode})
                        </Text>
                        <Text style={styles.cardSub}>Müşteri: {ord.customerName}</Text>
                      </View>
                      <View style={styles.cardBadgesCol}>
                        <View style={styles.statusPill}>
                          <Text style={styles.statusPillText}>{STATUS_LABELS[ord.status]}</Text>
                        </View>
                        {isOrderPaid ? (
                          <View style={styles.paidPill}>
                            <Ionicons
                              name="checkmark-circle"
                              size={iconSize.sm}
                              color={colors.success}
                            />
                            <Text style={styles.paidPillText}>
                              {ord.paymentMethod === 'CASH'
                                ? 'Hesap ödendi (Nakit)'
                                : 'Hesap ödendi'}
                            </Text>
                          </View>
                        ) : ord.status !== 'CANCELLED' ? (
                          <Text style={styles.unpaidCaption}>Ödeme bekliyor</Text>
                        ) : null}
                      </View>
                    </View>

                    {ord.items.map((it) => {
                      const prod = productById.get(it.productId);
                      return (
                        <View key={it.id} style={styles.kitchenItem}>
                          <View style={styles.kitchenItemRow}>
                            {prod?.imageUrl ? (
                              <Image
                                source={{ uri: prod.imageUrl }}
                                style={styles.kitchenThumb}
                                resizeMode="cover"
                              />
                            ) : (
                              <View style={styles.kitchenThumbPlaceholder}>
                                <Ionicons
                                  name="restaurant-outline"
                                  size={iconSize.md}
                                  color={colors.textMuted}
                                />
                              </View>
                            )}
                            <View style={styles.kitchenItemContent}>
                              <Text style={styles.kitchenItemTitle}>
                                {it.quantity}x {it.productName}
                              </Text>
                              {it.removedIngredients.length > 0 && (
                                <Text style={styles.kitchenRemove}>
                                  Çıkarılacak: {it.removedIngredients.join(', ')}
                                </Text>
                              )}
                              {it.addedExtras.length > 0 && (
                                <Text style={styles.kitchenExtra}>
                                  Ekstra: {it.addedExtras.map((e) => e.name).join(', ')}
                                </Text>
                              )}
                              {it.itemNote ? (
                                <Text style={styles.kitchenNote}>Not: {it.itemNote}</Text>
                              ) : null}
                            </View>
                          </View>
                        </View>
                      );
                    })}

                    {ord.note ? (
                      <Text style={styles.kitchenNote}>Sipariş notu: {ord.note}</Text>
                    ) : null}

                    <View style={styles.orderFooter}>
                      <View>
                        <Text style={styles.orderAmount}>{ord.totalAmount.toFixed(2)} ₺</Text>
                        {!isOrderPaid &&
                          ord.status !== 'CANCELLED' &&
                          payableAmount > 0 &&
                          payableAmount < ord.totalAmount - 0.01 && (
                            <Text style={styles.orderRemainingSub}>
                              Kalan: {payableAmount.toFixed(2)} ₺
                            </Text>
                          )}
                      </View>
                      <View style={styles.actionBtns}>
                        {ord.status !== 'CANCELLED' && ord.status !== 'SERVED' && !isOrderPaid && (
                          <Pressable
                            style={({ pressed }) => [styles.cancelBtn, pressed && styles.pressedSoft]}
                            onPress={() => setCancelOrderTarget(ord.id)}
                          >
                            <Text style={styles.cancelBtnText}>İptal</Text>
                          </Pressable>
                        )}
                        {ord.status === 'SERVED' && !isOrderPaid && payableAmount > 0.01 && (
                          <Pressable
                            style={({ pressed }) => [
                              styles.cashPaidPrimaryBtn,
                              pressed && styles.pressedAccent,
                            ]}
                            onPress={() =>
                              openCashConfirmDialog({
                                kind: 'ORDER',
                                id: ord.id,
                                title: `${ord.tableName || 'Masa'} (${ord.tableCode || ''}), Sipariş #${ord.id}`,
                                subtitle: `Müşteri: ${ord.customerName}`,
                                amount: payableAmount,
                              })
                            }
                          >
                            <Ionicons
                              name="cash-outline"
                              size={iconSize.sm}
                              color={colors.textOnAccent}
                            />
                            <Text style={styles.cashPaidPrimaryText}>Hesap ödendi</Text>
                          </Pressable>
                        )}
                        {action && (
                          <Pressable
                            style={({ pressed }) => [
                              styles.nextStatusBtn,
                              { backgroundColor: action.color },
                              pressed && styles.pressedSoft,
                            ]}
                            onPress={() => handleUpdateOrderStatus(ord.id, action.next)}
                          >
                            <Text style={styles.nextStatusText}>{action.label}</Text>
                          </Pressable>
                        )}
                      </View>
                    </View>
                  </View>
                );
              })
            )}
          </View>
        )}

        {tab === 'PRODUCTS' && (
          <View style={styles.tabBody}>
            <Pressable
              style={({ pressed }) => [styles.addProdBtn, pressed && styles.pressedAccent]}
              onPress={openNewProductModal}
            >
              <Ionicons name="add-circle-outline" size={iconSize.md} color={colors.textOnAccent} />
              <Text style={styles.addProdText}>Yeni menü ürünü ekle</Text>
            </Pressable>

            {products.map((p) => (
              <View key={p.id} style={styles.card}>
                <View style={styles.cardTop}>
                  {p.imageUrl ? (
                    <Image
                      source={{ uri: p.imageUrl }}
                      style={styles.prodThumb}
                      resizeMode="cover"
                    />
                  ) : (
                    <View style={styles.prodThumbPlaceholder}>
                      <Ionicons
                        name="image-outline"
                        size={iconSize.lg}
                        color={colors.textMuted}
                      />
                    </View>
                  )}
                  <View style={styles.cardTitleCol}>
                    <View style={styles.prodTitleRow}>
                      <Text style={styles.cardTitle}>{p.name}</Text>
                      {p.isPopular && (
                        <View style={styles.popularBadge}>
                          <Text style={styles.popularBadgeText}>Öne çıkan</Text>
                        </View>
                      )}
                    </View>
                    <Text style={styles.cardSub}>
                      {p.categoryName}, {p.price.toFixed(0)} ₺
                    </Text>
                  </View>
                  <Pressable
                    style={({ pressed }) => [styles.editMiniBtn, pressed && styles.pressedSoft]}
                    hitSlop={hitSlop}
                    onPress={() => openEditProductModal(p)}
                  >
                    <Ionicons name="create-outline" size={iconSize.sm} color={colors.accent} />
                    <Text style={styles.editMiniText}>Düzenle</Text>
                  </Pressable>
                </View>

                <View style={styles.stockRow}>
                  <View style={styles.availStatusWrap}>
                    <View
                      style={[
                        styles.statusDot,
                        { backgroundColor: p.isAvailable ? colors.success : colors.danger },
                      ]}
                    />
                    <Text
                      style={[
                        styles.stockLabel,
                        !p.isAvailable && { color: colors.danger, fontWeight: '700' },
                      ]}
                    >
                      {p.isAvailable ? 'Satışta' : 'Satışa kapalı'}
                    </Text>
                  </View>
                  <Pressable
                    style={({ pressed }) => [
                      styles.stockChip,
                      p.isAvailable && styles.stockChipDanger,
                      pressed && styles.pressedSoft,
                    ]}
                    hitSlop={hitSlop}
                    onPress={() => handleToggleProductAvailability(p)}
                  >
                    <Text
                      style={[
                        styles.stockChipText,
                        { color: p.isAvailable ? colors.danger : colors.success },
                      ]}
                    >
                      {p.isAvailable ? 'Satışa kapat' : 'Satışa aç'}
                    </Text>
                  </Pressable>
                </View>
              </View>
            ))}
          </View>
        )}

        {tab === 'TABLES' && (
          <View style={styles.tabBody}>
            <View style={styles.tableToolbar}>
              <Pressable
                style={({ pressed }) => [styles.addTableBtn, pressed && styles.pressedAccent]}
                onPress={openNewTableModal}
              >
                <Ionicons name="qr-code-outline" size={iconSize.md} color={colors.textOnAccent} />
                <Text style={styles.addProdText}>Yeni masa ve QR oluştur</Text>
              </Pressable>
              <Pressable
                style={({ pressed }) => [styles.printAllBtn, pressed && styles.pressedSoft]}
                onPress={handleOpenAllQrCards}
                accessibilityLabel="Tüm masa QR kartlarını yazdır"
              >
                <Ionicons name="print-outline" size={iconSize.md} color={colors.accentText} />
                <Text style={styles.printAllBtnText}>Tümünü yazdır</Text>
              </Pressable>
            </View>

            {tables.map((t) => {
              const occupied = Boolean(t.active_session_id);
              const tableTotal = Number(t.total_amount || 0);
              const tablePaid = Number(t.paid_amount || 0);
              const tableRemaining = Number(t.remaining_amount || 0);
              const allOrdersServed = Boolean(t.all_orders_served);
              const qrPayload = getTableQrPayload(t, activeVenueSlug);
              const tableOrders = orders.filter(
                (o) =>
                  o.status !== 'CANCELLED' &&
                  ((t.active_session_id && o.tableSessionId === t.active_session_id) ||
                    (t.table_code && o.tableCode === t.table_code))
              );
              const tableDishMap = new Map<
                number,
                { productId: number; name: string; quantity: number; imageUrl: string }
              >();
              for (const ord of tableOrders) {
                for (const item of ord.items) {
                  const prod = productById.get(item.productId);
                  const prev = tableDishMap.get(item.productId);
                  if (prev) {
                    prev.quantity += item.quantity;
                  } else {
                    tableDishMap.set(item.productId, {
                      productId: item.productId,
                      name: item.productName,
                      quantity: item.quantity,
                      imageUrl: prod?.imageUrl || '',
                    });
                  }
                }
              }
              const tableDishes = Array.from(tableDishMap.values());
              const isExpanded = Boolean(expandedTableDishIds[t.id]);
              const visibleTableDishes = isExpanded ? tableDishes : tableDishes.slice(0, 3);
              const hiddenCount = Math.max(0, tableDishes.length - 3);

              return (
                <View key={t.id} style={styles.card}>
                  <View style={styles.cardTop}>
                    <Pressable
                      style={({ pressed }) => [styles.tableQrThumbWrap, pressed && styles.pressedSoft]}
                      onPress={() => setQrModalTable(t)}
                      accessibilityLabel={`${t.table_name} QR kartını aç`}
                    >
                      <QrCodeImage
                        value={qrPayload}
                        size={68}
                        margin={2}
                        accessibilityLabel={`${t.table_name} QR kodu`}
                      />
                    </Pressable>
                    <View style={styles.cardTitleCol}>
                      <Text style={styles.cardTitle}>
                        {t.table_name} ({t.table_code})
                      </Text>
                      <Text style={styles.cardSub}>{t.capacity || 4} kişilik</Text>
                    </View>
                    <View style={styles.tableStatusRow}>
                      <View
                        style={[
                          styles.statusDot,
                          { backgroundColor: occupied ? colors.warning : colors.success },
                        ]}
                      />
                      <Text
                        style={[
                          styles.tableStatusText,
                          { color: occupied ? colors.warning : colors.success },
                        ]}
                      >
                        {occupied ? 'Açık hesap' : 'Müsait'}
                      </Text>
                    </View>
                  </View>

                  {tableDishes.length > 0 && (
                    <View style={styles.tableDishStrip}>
                      <Text style={styles.tableDishStripLabel}>
                        Masadaki ürünler ({tableDishes.length})
                      </Text>
                      <View style={styles.tableDishList}>
                        {visibleTableDishes.map((dish) => (
                          <View key={dish.productId} style={styles.tableDishItemRow}>
                            {dish.imageUrl ? (
                              <Image
                                source={{ uri: dish.imageUrl }}
                                style={styles.tableDishThumb}
                                resizeMode="cover"
                              />
                            ) : (
                              <View style={styles.tableDishThumbPlaceholder}>
                                <Ionicons
                                  name="restaurant-outline"
                                  size={iconSize.sm}
                                  color={colors.textMuted}
                                />
                              </View>
                            )}
                            <Text style={styles.tableDishName} numberOfLines={1}>
                              {dish.name}
                            </Text>
                            <Text style={styles.tableDishQty}>{dish.quantity}x</Text>
                          </View>
                        ))}
                      </View>
                      {hiddenCount > 0 && (
                        <Pressable
                          style={({ pressed }) => [
                            styles.expandDishesBtn,
                            pressed && styles.pressedSoft,
                          ]}
                          onPress={() =>
                            setExpandedTableDishIds((prev) => ({
                              ...prev,
                              [t.id]: !prev[t.id],
                            }))
                          }
                        >
                          <Text style={styles.expandDishesText}>
                            {isExpanded
                              ? 'Daha az göster'
                              : `Daha fazla göster (+${hiddenCount})`}
                          </Text>
                          <Ionicons
                            name={isExpanded ? 'chevron-up' : 'chevron-down'}
                            size={iconSize.sm}
                            color={colors.accent}
                          />
                        </Pressable>
                      )}
                    </View>
                  )}

                  {occupied && (
                    <>
                      <View style={styles.tableBillRow}>
                        <View style={styles.tableBillItem}>
                          <Text style={styles.tableBillLabel}>Toplam hesap</Text>
                          <Text style={styles.tableBillVal}>{tableTotal.toFixed(2)} ₺</Text>
                        </View>
                        {tablePaid > 0 && (
                          <View style={styles.tableBillItem}>
                            <Text style={styles.tableBillLabel}>Ödenen</Text>
                            <Text style={[styles.tableBillVal, { color: colors.success }]}>
                              {tablePaid.toFixed(2)} ₺
                            </Text>
                          </View>
                        )}
                        <View style={styles.tableBillItem}>
                          <Text style={styles.tableBillLabel}>Kalan</Text>
                          <Text style={[styles.tableBillVal, { color: colors.warning }]}>
                            {tableRemaining.toFixed(2)} ₺
                          </Text>
                        </View>
                      </View>
                      {tableRemaining > 0.01 && !allOrdersServed && (
                        <Text style={styles.tableServedHint}>
                          Siparişler servis edildiğinde nakit ödeme alınabilir.
                        </Text>
                      )}
                    </>
                  )}

                  <View style={styles.tableActionRow}>
                    <Pressable
                      style={({ pressed }) => [styles.qrCardBtn, pressed && styles.pressedSoft]}
                      onPress={() => setQrModalTable(t)}
                    >
                      <Ionicons
                        name="qr-code-outline"
                        size={iconSize.sm}
                        color={colors.textPrimary}
                      />
                      <Text style={styles.qrCardBtnText}>QR kartı</Text>
                    </Pressable>

                    {occupied && tableRemaining > 0.01 && allOrdersServed && (
                      <Pressable
                        style={({ pressed }) => [
                          styles.cashPaidPrimaryBtn,
                          pressed && styles.pressedAccent,
                        ]}
                        onPress={() =>
                          openCashConfirmDialog({
                            kind: 'TABLE',
                            id: t.id,
                            title: `${t.table_name} (${t.table_code})`,
                            subtitle: 'Kalan masa hesabı kapatılacak',
                            amount: tableRemaining,
                          })
                        }
                      >
                        <Ionicons
                          name="cash-outline"
                          size={iconSize.sm}
                          color={colors.textOnAccent}
                        />
                        <Text style={styles.cashPaidPrimaryText}>Hesap ödendi</Text>
                      </Pressable>
                    )}

                    {occupied && (
                      <Pressable
                        style={({ pressed }) => [
                          styles.clearTableBtn,
                          pressed && styles.pressedSoft,
                        ]}
                        onPress={() => handleRequestCloseTable(t)}
                      >
                        <Ionicons
                          name="checkmark-done-outline"
                          size={iconSize.sm}
                          color={colors.accentText}
                        />
                        <Text style={styles.clearTableText}>Masayı boşalt</Text>
                      </Pressable>
                    )}
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </Animated.ScrollView>

      <Modal
        visible={showProductModal}
        animationType="slide"
        transparent
        onRequestClose={() => {
          if (useDialogStore.getState().dialog?.scope === 'productModal') {
            useDialogStore.getState().hideDialog();
            return;
          }
          setShowProductModal(false);
        }}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <Text style={styles.modalTitle}>
              {editingProduct ? 'Ürünü düzenle' : 'Yeni menü ürünü ekle'}
            </Text>

            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={styles.fieldLabel}>Kategori</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View style={styles.catChipRow}>
                  {categories.map((c) => (
                    <Pressable
                      key={c.id}
                      onPress={() => setFormCatId(c.id)}
                      style={({ pressed }) => [
                        styles.catSelectChip,
                        formCatId === c.id && styles.catSelectChipActive,
                        pressed && styles.pressedSoft,
                      ]}
                    >
                      <Text
                        style={[
                          styles.catSelectText,
                          formCatId === c.id && { color: colors.textOnAccent },
                        ]}
                      >
                        {c.name}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </ScrollView>

              <Text style={styles.fieldLabel}>Görsel önizlemesi</Text>
              {formImageUrl.trim() ? (
                <Image
                  source={{ uri: formImageUrl.trim() }}
                  style={styles.modalImagePreview}
                  resizeMode="cover"
                />
              ) : (
                <View style={styles.modalImagePlaceholder}>
                  <Ionicons name="image-outline" size={iconSize.lg} color={colors.textMuted} />
                  <Text style={styles.modalImagePlaceholderText}>
                    Galeriden fotoğraf seçin veya bağlantı ekleyin
                  </Text>
                </View>
              )}

              <View style={styles.galleryBtnRow}>
                <Pressable
                  style={({ pressed }) => [
                    styles.galleryPickBtn,
                    pickingImage && { opacity: 0.6 },
                    pressed && !pickingImage && styles.pressedSoft,
                  ]}
                  disabled={pickingImage}
                  onPress={handlePickGalleryImage}
                >
                  <Ionicons name="images-outline" size={iconSize.sm} color={colors.accentText} />
                  <Text style={styles.galleryPickText}>
                    {pickingImage ? 'Açılıyor...' : 'Galeriden fotoğraf seç'}
                  </Text>
                </Pressable>
                {formImageUrl.trim() ? (
                  <Pressable
                    style={({ pressed }) => [styles.removeImgBtn, pressed && styles.pressedSoft]}
                    onPress={() => setFormImageUrl('')}
                  >
                    <Ionicons name="trash-outline" size={iconSize.sm} color={colors.danger} />
                    <Text style={styles.removeImgText}>Kaldır</Text>
                  </Pressable>
                ) : null}
              </View>

              {showcaseDishes.length > 0 && (
                <>
                  <Text style={styles.fieldLabel}>Mevcut menü görsellerinden seç</Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.quickPickRow}
                  >
                    {showcaseDishes.slice(0, 6).map((dish) => {
                      const selected = formImageUrl.trim() === dish.imageUrl;
                      return (
                        <Pressable
                          key={dish.id}
                          style={({ pressed }) => [
                            styles.quickPickBtn,
                            selected && styles.quickPickBtnActive,
                            pressed && styles.pressedSoft,
                          ]}
                          onPress={() => setFormImageUrl(dish.imageUrl)}
                        >
                          <Image
                            source={{ uri: dish.imageUrl }}
                            style={styles.quickPickImg}
                            resizeMode="cover"
                          />
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                </>
              )}

              {formImageUrl.startsWith('data:image/') ? (
                <View style={styles.selectedGalleryInfo}>
                  <Ionicons name="checkmark-circle-outline" size={iconSize.sm} color={colors.success} />
                  <Text style={styles.selectedGalleryText}>
                    Galeriden fotoğraf seçildi. Kaydettiğinizde menüye yüklenecektir.
                  </Text>
                </View>
              ) : (
                <>
                  <Text style={styles.fieldLabel}>Görsel bağlantısı (URL, isteğe bağlı)</Text>
                  <TextInput
                    value={formImageUrl}
                    onChangeText={setFormImageUrl}
                    placeholder="https://..."
                    placeholderTextColor={colors.textMuted}
                    autoCapitalize="none"
                    keyboardType="url"
                    style={styles.input}
                  />
                </>
              )}

              <Text style={styles.fieldLabel}>Ürün adı</Text>
              <TextInput value={formName} onChangeText={setFormName} style={styles.input} />

              <Text style={styles.fieldLabel}>Açıklama</Text>
              <TextInput
                value={formDesc}
                onChangeText={setFormDesc}
                style={[styles.input, styles.multilineInput]}
                multiline
              />

              <Text style={styles.fieldLabel}>Fiyat (₺)</Text>
              <TextInput
                value={formPrice}
                onChangeText={setFormPrice}
                keyboardType="numeric"
                style={styles.input}
              />

              <Text style={styles.fieldLabel}>Malzemeler (virgülle ayırın)</Text>
              <TextInput
                value={formIngredients}
                onChangeText={setFormIngredients}
                style={styles.input}
              />

              <Text style={styles.fieldLabel}>Ekstra malzemeler (Ad:Fiyat)</Text>
              <TextInput value={formExtras} onChangeText={setFormExtras} style={styles.input} />

              <Pressable
                style={({ pressed }) => [styles.popToggle, pressed && styles.pressedSoft]}
                onPress={() => setFormPopular((v) => !v)}
              >
                <Ionicons
                  name={formPopular ? 'checkbox' : 'square-outline'}
                  size={iconSize.md}
                  color={colors.accent}
                />
                <Text style={styles.popToggleText}>Öne çıkan ürün olarak göster</Text>
              </Pressable>

              <View style={styles.modalBtnRow}>
                <Pressable
                  style={({ pressed }) => [styles.modalCancelBtn, pressed && styles.pressedSoft]}
                  onPress={() => setShowProductModal(false)}
                >
                  <Text style={styles.modalCancelText}>Vazgeç</Text>
                </Pressable>
                <Pressable
                  style={({ pressed }) => [styles.modalSaveBtn, pressed && styles.pressedAccent]}
                  onPress={handleSaveProduct}
                >
                  <Text style={styles.modalSaveText}>Kaydet</Text>
                </Pressable>
              </View>
            </ScrollView>
          </View>
          <AppDialogHost scope="productModal" />
        </View>
      </Modal>

      <Modal
        visible={showTableModal}
        animationType="slide"
        transparent
        onRequestClose={() => {
          if (useDialogStore.getState().dialog?.scope === 'tableModal') {
            useDialogStore.getState().hideDialog();
            return;
          }
          setShowTableModal(false);
        }}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <Text style={styles.modalTitle}>Yeni masa ve QR oluştur</Text>

            <View style={styles.tableModeRow}>
              <Pressable
                style={({ pressed }) => [
                  styles.tableModeBtn,
                  tableFormMode === 'SINGLE' && styles.tableModeBtnActive,
                  pressed && styles.pressedSoft,
                ]}
                onPress={() => setTableFormMode('SINGLE')}
              >
                <Text
                  style={[
                    styles.tableModeText,
                    tableFormMode === 'SINGLE' && styles.tableModeTextActive,
                  ]}
                >
                  Tek masa ekle
                </Text>
              </Pressable>
              <Pressable
                style={({ pressed }) => [
                  styles.tableModeBtn,
                  tableFormMode === 'BULK' && styles.tableModeBtnActive,
                  pressed && styles.pressedSoft,
                ]}
                onPress={() => setTableFormMode('BULK')}
              >
                <Text
                  style={[
                    styles.tableModeText,
                    tableFormMode === 'BULK' && styles.tableModeTextActive,
                  ]}
                >
                  Toplu masa oluştur
                </Text>
              </Pressable>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              {tableFormMode === 'SINGLE' ? (
                <>
                  <View style={styles.liveQrPreviewBox}>
                    <QrCodeImage
                      value={`qrmasa://venue/${activeVenueSlug}/table/${
                        tableFormCode.trim().toUpperCase().replace(/\s+/g, '-') || 'MASA-01'
                      }`}
                      size={132}
                      margin={2}
                      accessibilityLabel="Yeni masa QR önizlemesi"
                    />
                    <Text style={styles.liveQrCaption} numberOfLines={1}>
                      {`Masa kodu: ${
                        tableFormCode.trim().toUpperCase().replace(/\s+/g, '-') || 'MASA-01'
                      }`}
                    </Text>
                  </View>

                  <Text style={styles.fieldLabel}>Masa adı</Text>
                  <TextInput
                    value={tableFormName}
                    onChangeText={setTableFormName}
                    placeholder="Örn: Masa 9 (Bahçe)"
                    placeholderTextColor={colors.textMuted}
                    style={styles.input}
                  />

                  <Text style={styles.fieldLabel}>Masa kodu</Text>
                  <TextInput
                    value={tableFormCode}
                    onChangeText={(val) => setTableFormCode(val.toUpperCase())}
                    autoCapitalize="characters"
                    placeholder="Örn: MASA-09"
                    placeholderTextColor={colors.textMuted}
                    style={styles.input}
                  />
                </>
              ) : (
                <>
                  <Text style={styles.fieldLabel}>Oluşturulacak masa adedi</Text>
                  <View style={styles.presetChipRow}>
                    {['2', '4', '6', '8', '10'].map((cnt) => {
                      const active = tableFormBulkCount === cnt;
                      return (
                        <Pressable
                          key={cnt}
                          style={({ pressed }) => [
                            styles.catSelectChip,
                            active && styles.catSelectChipActive,
                            pressed && styles.pressedSoft,
                          ]}
                          onPress={() => setTableFormBulkCount(cnt)}
                        >
                          <Text
                            style={[
                              styles.catSelectText,
                              active && { color: colors.textOnAccent },
                            ]}
                          >
                            {cnt} masa
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  <Text style={styles.fieldLabel}>Bölüm adı (isteğe bağlı)</Text>
                  <TextInput
                    value={tableFormArea}
                    onChangeText={setTableFormArea}
                    placeholder="Örn: Bahçe, Teras, İç Mekan"
                    placeholderTextColor={colors.textMuted}
                    style={styles.input}
                  />
                  <View style={styles.presetChipRow}>
                    {['Bahçe', 'Teras', 'İç Mekan'].map((area) => (
                      <Pressable
                        key={area}
                        style={({ pressed }) => [
                          styles.catSelectChip,
                          tableFormArea === area && styles.catSelectChipActive,
                          pressed && styles.pressedSoft,
                        ]}
                        onPress={() => setTableFormArea(area)}
                      >
                        <Text
                          style={[
                            styles.catSelectText,
                            tableFormArea === area && { color: colors.textOnAccent },
                          ]}
                        >
                          {area}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </>
              )}

              <Text style={styles.fieldLabel}>Kapasite</Text>
              <View style={styles.presetChipRow}>
                {['2', '4', '6', '8'].map((cap) => {
                  const active = tableFormCapacity === cap;
                  return (
                    <Pressable
                      key={cap}
                      style={({ pressed }) => [
                        styles.catSelectChip,
                        active && styles.catSelectChipActive,
                        pressed && styles.pressedSoft,
                      ]}
                      onPress={() => setTableFormCapacity(cap)}
                    >
                      <Text
                        style={[
                          styles.catSelectText,
                          active && { color: colors.textOnAccent },
                        ]}
                      >
                        {cap} kişilik
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={styles.modalBtnRow}>
                <Pressable
                  style={({ pressed }) => [styles.modalCancelBtn, pressed && styles.pressedSoft]}
                  onPress={() => setShowTableModal(false)}
                >
                  <Text style={styles.modalCancelText}>Vazgeç</Text>
                </Pressable>
                <Pressable
                  disabled={savingTable}
                  style={({ pressed }) => [
                    styles.modalSaveBtn,
                    savingTable && { opacity: 0.6 },
                    pressed && !savingTable && styles.pressedAccent,
                  ]}
                  onPress={handleSaveTable}
                >
                  <Text style={styles.modalSaveText}>
                    {savingTable
                      ? 'Oluşturuluyor...'
                      : tableFormMode === 'BULK'
                      ? `${tableFormBulkCount} masa oluştur`
                      : 'Masa ve QR oluştur'}
                  </Text>
                </Pressable>
              </View>
            </ScrollView>
          </View>
          <AppDialogHost scope="tableModal" />
        </View>
      </Modal>

      <Modal visible={cancelOrderTarget !== null} transparent animationType="fade">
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
            <Text style={{ fontSize: 16, fontWeight: '700', color: colors.textPrimary }}>
              Sipariş iptal nedeni
            </Text>
            {['Malzeme tükendi', 'Müşteri talebi', 'Mutfak yoğunluğu', 'Diğer'].map((reason) => (
              <Pressable
                key={reason}
                style={{
                  paddingVertical: 12,
                  paddingHorizontal: spacing.md,
                  borderRadius: radius.sm,
                  borderWidth: 1,
                  borderColor: colors.borderSubtle,
                  backgroundColor: colors.bgCanvas,
                }}
                onPress={async () => {
                  const targetId = cancelOrderTarget;
                  setCancelOrderTarget(null);
                  if (targetId !== null) {
                    await handleUpdateOrderStatus(targetId, 'CANCELLED', reason);
                  }
                }}
              >
                <Text style={{ fontSize: 14, fontWeight: '600', color: colors.textPrimary }}>
                  {reason}
                </Text>
              </Pressable>
            ))}
            <Pressable
              onPress={() => setCancelOrderTarget(null)}
              style={{ alignItems: 'center', paddingVertical: 10 }}
            >
              <Text style={{ fontSize: 13, fontWeight: '700', color: colors.textMuted }}>
                Vazgeç
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      <TableQrModal
        visible={Boolean(qrModalTable)}
        venue={activeVenue || { id: activeVenueId, slug: activeVenueSlug, name: activeVenueName }}
        tables={tables}
        selectedTable={qrModalTable}
        onSelectTable={(t) => setQrModalTable(t)}
        onClose={() => setQrModalTable(null)}
        isAdminView
        onRegenerateQr={handleRegenerateTableQr}
        onDeleteTable={handleDeleteTable}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bgCanvas },
  ambientBackdropWrap: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    overflow: 'hidden',
  },
  ambientBackdropImage: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    width: '100%',
    height: '100%',
  },
  ambientBackdropVeil: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(250, 248, 245, 0.82)',
  },
  pressedSoft: { opacity: 0.72 },
  pressedAccent: { backgroundColor: colors.accentPressed },
  flexOne: { flex: 1 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.bgInverse,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  headerLeft: { flex: 1, paddingRight: spacing.sm },
  headerTitleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  headerTitle: { color: colors.textOnDark, fontSize: 18, fontWeight: '700' },
  rolePill: {
    backgroundColor: 'rgba(255,255,255,0.16)',
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  rolePillText: { color: colors.textOnDark, fontSize: 11, fontWeight: '700' },
  headerSub: { color: colors.textMutedOnDark, fontSize: 12, marginTop: 2 },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  exitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.bgCanvas,
    paddingHorizontal: spacing.md,
    minHeight: 44,
    borderRadius: radius.sm,
  },
  exitText: { fontSize: 12, fontWeight: '700', color: colors.textPrimary },
  logoutHeaderBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.sm,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  venueSwitchScroll: {
    maxHeight: 52,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
  },
  venueSwitchRow: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    gap: spacing.sm,
    alignItems: 'center',
  },
  venuePill: {
    paddingHorizontal: spacing.md,
    minHeight: 36,
    justifyContent: 'center',
    borderRadius: radius.pill,
    backgroundColor: colors.bgSubtle,
  },
  venuePillActive: {
    backgroundColor: colors.accent,
  },
  venuePillText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  venuePillTextActive: {
    color: colors.textOnAccent,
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
    backgroundColor: 'rgba(255, 255, 255, 0.90)',
    borderRadius: radius.md,
    padding: spacing.sm,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  kpiVal: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
    ...typography.tabular,
  },
  kpiLabel: { fontSize: 11, color: colors.textMuted, marginTop: 2, fontWeight: '600' },
  tabs: {
    flexDirection: 'row',
    margin: spacing.lg,
    backgroundColor: 'rgba(242, 237, 230, 0.92)',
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
  tabItemActive: { backgroundColor: colors.bgSurface },
  tabText: { fontSize: 12, fontWeight: '600', color: colors.textSecondary },
  tabTextActive: { color: colors.textPrimary, fontWeight: '700' },
  scroll: { flex: 1, paddingHorizontal: spacing.lg },
  showcaseCard: {
    height: 136,
    borderRadius: radius.lg,
    overflow: 'hidden',
    marginBottom: spacing.md,
    backgroundColor: colors.bgInverse,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  showcasePressArea: {
    flex: 1,
  },
  showcaseImage: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    width: '100%',
    height: '100%',
  },
  showcaseScrim: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(20, 16, 13, 0.56)',
  },
  showcaseOverlay: {
    flex: 1,
    justifyContent: 'space-between',
    padding: spacing.md,
  },
  showcaseTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  showcaseEyebrow: {
    color: colors.textOnDark,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  showcaseProgressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  showcaseProgressBar: {
    width: 14,
    height: 3,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.35)',
  },
  showcaseProgressBarActive: {
    width: 24,
    backgroundColor: colors.textOnDark,
  },
  showcaseBottomRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    paddingRight: 96,
  },
  showcaseInfo: {
    flex: 1,
  },
  showcaseTitle: {
    color: colors.textOnDark,
    fontSize: 16,
    fontWeight: '700',
  },
  showcaseSub: {
    color: colors.textMutedOnDark,
    fontSize: 12,
    marginTop: 2,
    ...typography.tabular,
  },
  showcaseNavRow: {
    position: 'absolute',
    right: spacing.sm,
    bottom: spacing.sm,
    flexDirection: 'row',
    gap: spacing.xs,
  },
  showcaseNavBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(20, 16, 13, 0.65)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabBody: { paddingBottom: spacing.xxl },
  emptyOrdersCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.90)',
    borderRadius: radius.md,
    padding: spacing.xl,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    marginTop: spacing.sm,
  },
  emptyThumbRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  emptyThumb: {
    width: 56,
    height: 56,
    borderRadius: radius.md,
    backgroundColor: colors.bgSubtle,
  },
  emptyMsg: { textAlign: 'center', color: colors.textPrimary, fontSize: 15, fontWeight: '700' },
  emptyMsgSub: {
    textAlign: 'center',
    color: colors.textMuted,
    fontSize: 13,
    marginTop: spacing.xs,
  },
  card: {
    backgroundColor: 'rgba(255, 255, 255, 0.90)',
    borderRadius: radius.md,
    padding: spacing.lg,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: spacing.sm },
  cardTitleCol: { flex: 1 },
  prodTitleRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.sm },
  cardTitle: { fontSize: 15, fontWeight: '700', color: colors.textPrimary, ...typography.tabular },
  cardSub: { fontSize: 12, color: colors.textMuted, marginTop: 2, ...typography.tabular },
  popularBadge: {
    backgroundColor: colors.accentSoft,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.sm,
  },
  popularBadgeText: { fontSize: 11, fontWeight: '700', color: colors.accentText },
  cardBadgesCol: {
    alignItems: 'flex-end',
    gap: spacing.xs,
  },
  statusPill: {
    backgroundColor: colors.bgSubtle,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
  },
  statusPillText: { fontSize: 11, fontWeight: '700', color: colors.textPrimary },
  paidPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.successSoft,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
  },
  paidPillText: { fontSize: 11, fontWeight: '700', color: colors.success },
  unpaidCaption: { fontSize: 11, fontWeight: '600', color: colors.warning },
  kitchenItem: {
    marginTop: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
  },
  kitchenItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  kitchenThumb: {
    width: 48,
    height: 48,
    borderRadius: radius.sm,
    backgroundColor: colors.bgSubtle,
  },
  kitchenThumbPlaceholder: {
    width: 48,
    height: 48,
    borderRadius: radius.sm,
    backgroundColor: colors.bgSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kitchenItemContent: { flex: 1 },
  prodThumb: {
    width: 76,
    height: 76,
    borderRadius: radius.md,
    backgroundColor: colors.bgSubtle,
  },
  prodThumbPlaceholder: {
    width: 76,
    height: 76,
    borderRadius: radius.md,
    backgroundColor: colors.bgSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kitchenItemTitle: { fontSize: 14, fontWeight: '600', color: colors.textPrimary },
  kitchenRemove: { fontSize: 12, fontWeight: '600', color: colors.danger, marginTop: 2 },
  kitchenExtra: { fontSize: 12, fontWeight: '600', color: colors.success, marginTop: 2 },
  kitchenNote: { fontSize: 12, color: colors.textSecondary, marginTop: spacing.xs },
  orderFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.lg,
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
  orderAmount: { fontSize: 16, fontWeight: '700', color: colors.textPrimary, ...typography.tabular },
  orderRemainingSub: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.warning,
    marginTop: 2,
    ...typography.tabular,
  },
  actionBtns: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    gap: spacing.sm,
  },
  cancelBtn: {
    backgroundColor: colors.dangerSoft,
    paddingHorizontal: spacing.md,
    minHeight: 44,
    justifyContent: 'center',
    borderRadius: radius.sm,
  },
  cancelBtnText: { color: colors.danger, fontSize: 12, fontWeight: '700' },
  cashPaidPrimaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.accent,
    paddingHorizontal: spacing.md,
    minHeight: 44,
    justifyContent: 'center',
    borderRadius: radius.sm,
  },
  cashPaidPrimaryText: { color: colors.textOnAccent, fontSize: 12, fontWeight: '700' },
  nextStatusBtn: {
    paddingHorizontal: spacing.md,
    minHeight: 44,
    justifyContent: 'center',
    borderRadius: radius.sm,
  },
  nextStatusText: { color: colors.textOnAccent, fontSize: 12, fontWeight: '700' },
  addProdBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    backgroundColor: colors.accent,
    minHeight: 48,
    borderRadius: radius.md,
    marginBottom: spacing.md,
  },
  addProdText: { color: colors.textOnAccent, fontWeight: '700', fontSize: 14 },
  editMiniBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.accentSoft,
    paddingHorizontal: spacing.md,
    minHeight: 40,
    borderRadius: radius.sm,
  },
  editMiniText: { fontSize: 12, fontWeight: '700', color: colors.accent },
  logoutBtnWithLabel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: spacing.md,
    borderRadius: radius.sm,
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  logoutBtnLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textOnDark,
  },
  availStatusWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  tableDishList: {
    gap: spacing.xs,
  },
  tableDishItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  tableDishThumbPlaceholder: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    backgroundColor: colors.bgSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tableDishName: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  tableDishQty: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
    ...typography.tabular,
  },
  expandDishesBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    marginTop: spacing.sm,
    minHeight: 36,
    borderRadius: radius.sm,
    backgroundColor: colors.accentSoft,
  },
  expandDishesText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.accentText,
  },
  galleryBtnRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.sm,
    marginBottom: spacing.xs,
  },
  galleryPickBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    borderRadius: radius.md,
    backgroundColor: colors.accentSoft,
    paddingHorizontal: spacing.md,
  },
  galleryPickText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.accentText,
  },
  removeImgBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    borderRadius: radius.md,
    backgroundColor: colors.dangerSoft,
    paddingHorizontal: spacing.md,
  },
  removeImgText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.danger,
  },
  selectedGalleryInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.sm,
    backgroundColor: colors.successSoft,
  },
  selectedGalleryText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: colors.success,
  },
  stockRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
  },
  stockLabel: { fontSize: 13, color: colors.textSecondary, fontWeight: '600', ...typography.tabular },
  stockActions: { flexDirection: 'row', gap: 6 },
  stockChip: {
    backgroundColor: colors.bgSubtle,
    paddingHorizontal: spacing.md,
    minHeight: 40,
    justifyContent: 'center',
    borderRadius: radius.sm,
  },
  stockChipDanger: {
    backgroundColor: colors.dangerSoft,
  },
  stockChipText: { fontSize: 12, fontWeight: '700', color: colors.textPrimary, ...typography.tabular },
  tableStatusRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  tableStatusText: { fontSize: 12, fontWeight: '700' },
  qrCodeText: { fontSize: 11, color: colors.textMuted, marginTop: spacing.xs },
  tableToolbar: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  addTableBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    backgroundColor: colors.accent,
    minHeight: 48,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
  },
  printAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.accentSoft,
    minHeight: 48,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
  },
  printAllBtnText: {
    color: colors.accentText,
    fontWeight: '700',
    fontSize: 13,
  },
  tableQrThumbWrap: {
    padding: spacing.xs,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    backgroundColor: colors.bgSurface,
  },
  qrCardBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.bgSubtle,
    paddingHorizontal: spacing.md,
    minHeight: 44,
    borderRadius: radius.sm,
  },
  qrCardBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  tableModeRow: {
    flexDirection: 'row',
    backgroundColor: colors.bgSubtle,
    borderRadius: radius.md,
    padding: spacing.xs,
    marginBottom: spacing.md,
  },
  tableModeBtn: {
    flex: 1,
    minHeight: 42,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tableModeBtnActive: {
    backgroundColor: colors.bgSurface,
  },
  tableModeText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  tableModeTextActive: {
    color: colors.textPrimary,
    fontWeight: '700',
  },
  liveQrPreviewBox: {
    alignItems: 'center',
    backgroundColor: colors.bgSurface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  liveQrCaption: {
    marginTop: spacing.sm,
    fontSize: 11,
    color: colors.textMuted,
  },
  presetChipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.xs,
    marginBottom: spacing.sm,
  },
  tableDishStrip: {
    marginTop: spacing.md,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
  },
  tableDishStripLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textMuted,
    marginBottom: spacing.xs,
  },
  tableDishRow: {
    gap: spacing.xs,
  },
  tableDishThumb: {
    width: 38,
    height: 38,
    borderRadius: radius.sm,
    backgroundColor: colors.bgSubtle,
  },
  tableBillRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginTop: spacing.md,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
  },
  tableBillItem: {
    flex: 1,
  },
  tableBillLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textMuted,
  },
  tableBillVal: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
    marginTop: 2,
    ...typography.tabular,
  },
  tableActionRow: {
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    gap: spacing.sm,
  },
  tableServedHint: {
    marginTop: spacing.sm,
    fontSize: 12,
    color: colors.textMuted,
    fontWeight: '500',
  },
  clearTableBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.accentSoft,
    paddingHorizontal: spacing.md,
    minHeight: 44,
    borderRadius: radius.sm,
  },
  clearTableText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.accentText,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: colors.scrim,
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: colors.bgCanvas,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    padding: spacing.lg,
    maxHeight: '90%',
  },
  modalTitle: { ...typography.title, marginBottom: spacing.md },
  modalImagePreview: {
    width: '100%',
    height: 136,
    borderRadius: radius.md,
    backgroundColor: colors.bgSubtle,
    marginBottom: spacing.xs,
  },
  modalImagePlaceholder: {
    width: '100%',
    height: 136,
    borderRadius: radius.md,
    backgroundColor: colors.bgSubtle,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    marginBottom: spacing.xs,
  },
  modalImagePlaceholderText: {
    fontSize: 12,
    color: colors.textMuted,
    fontWeight: '600',
  },
  quickPickRow: {
    gap: spacing.sm,
    paddingVertical: spacing.xs,
  },
  quickPickBtn: {
    width: 52,
    height: 52,
    borderRadius: radius.sm,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  quickPickBtnActive: {
    borderColor: colors.accent,
  },
  quickPickImg: {
    width: '100%',
    height: '100%',
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
    marginTop: spacing.sm,
    marginBottom: spacing.xs,
  },
  catChipRow: { flexDirection: 'row', gap: 6, marginBottom: spacing.sm },
  input: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.bgSurface,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    minHeight: 44,
    fontSize: 14,
    color: colors.textPrimary,
  },
  multilineInput: {
    minHeight: 72,
    paddingVertical: spacing.sm,
  },
  twoColRow: { flexDirection: 'row', gap: spacing.sm },
  catSelectChip: {
    backgroundColor: colors.bgSurface,
    paddingHorizontal: spacing.md,
    minHeight: 38,
    justifyContent: 'center',
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  catSelectChipActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  catSelectText: { fontSize: 12, fontWeight: '600', color: colors.textSecondary },
  popToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.lg,
    minHeight: 44,
  },
  popToggleText: { fontSize: 14, fontWeight: '600', color: colors.textPrimary },
  modalBtnRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.lg, marginBottom: spacing.md },
  modalCancelBtn: {
    flex: 1,
    backgroundColor: colors.bgSubtle,
    minHeight: 48,
    justifyContent: 'center',
    borderRadius: radius.md,
    alignItems: 'center',
  },
  modalCancelText: { fontWeight: '700', color: colors.textPrimary },
  modalSaveBtn: {
    flex: 1,
    backgroundColor: colors.accent,
    minHeight: 48,
    justifyContent: 'center',
    borderRadius: radius.md,
    alignItems: 'center',
  },
  modalSaveText: { fontWeight: '700', color: colors.textOnAccent },
});
