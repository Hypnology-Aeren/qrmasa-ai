import React, { useEffect, useMemo, useState } from 'react';
import {
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CafeTable, Venue } from '../types';
import { getApiBaseUrl } from '../services/api';
import { colors, iconSize, radius, spacing, typography } from '../theme/tokens';
import { AppDialogHost } from './AppDialog';
import { QrCodeImage } from './QrCodeImage';
import {
  buildShareableQrText,
  copyTextCrossPlatform,
  downloadDataUriOnWeb,
  getTableQrPayload,
  renderQrPngDataUri,
} from '../utils/qrCode';
import { showAppDialog, showErrorDialog, useDialogStore } from '../store/useDialogStore';

interface Props {
  visible: boolean;
  venue: { id: number; slug?: string; name: string } | null;
  venues?: Venue[];
  onSelectVenue?: (venue: Venue) => void;
  tables: CafeTable[];
  selectedTable: CafeTable | null;
  onSelectTable: (table: CafeTable) => void;
  onClose: () => void;
  onEnterWithQr?: (qrPayload: string) => void;
  isAdminView?: boolean;
  onRegenerateQr?: (table: CafeTable) => Promise<void>;
  onDeleteTable?: (table: CafeTable) => Promise<void>;
}

export const TableQrModal: React.FC<Props> = ({
  visible,
  venue,
  venues,
  onSelectVenue,
  tables,
  selectedTable,
  onSelectTable,
  onClose,
  onEnterWithQr,
  isAdminView = false,
  onRegenerateQr,
  onDeleteTable,
}) => {
  const [copied, setCopied] = useState(false);
  const [busyAction, setBusyAction] = useState(false);

  const activeTable = useMemo(() => {
    if (!selectedTable) return tables[0] || null;
    return tables.find((t) => t.id === selectedTable.id) || selectedTable;
  }, [selectedTable, tables]);

  useEffect(() => {
    setCopied(false);
  }, [activeTable?.id, visible]);

  if (!venue) return null;

  const tableCode = activeTable
    ? String(activeTable.table_code || activeTable.tableCode || '')
    : '';
  const tableName = activeTable
    ? String(activeTable.table_name || activeTable.tableName || tableCode)
    : '';
  const qrPayload = activeTable ? getTableQrPayload(activeTable, venue.slug) : '';
  const isOccupied = Boolean(
    activeTable?.active_session_id || activeTable?.active_session_token
  );

  const handleClose = () => {
    if (useDialogStore.getState().dialog?.scope === 'qrModal') {
      if (!useDialogStore.getState().isSubmitting) {
        useDialogStore.getState().hideDialog();
      }
      return;
    }
    onClose();
  };

  const handleCopyOrShare = async () => {
    if (!activeTable || !qrPayload) return;
    if (Platform.OS === 'web') {
      const ok = await copyTextCrossPlatform(qrPayload);
      if (ok) {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      } else {
        showErrorDialog('Kopyalanamadı', 'QR kodu panoya kopyalanamadı.', 'qrModal');
      }
      return;
    }
    try {
      await Share.share({
        message: buildShareableQrText(venue.name, tableName, qrPayload),
      });
    } catch {
      // user dismissed share sheet
    }
  };

  const handleDownloadPng = () => {
    if (!activeTable || !qrPayload) return;
    try {
      const uri = renderQrPngDataUri(qrPayload, { scale: 12, margin: 4 });
      const safeVenue = (venue.slug || 'qrmasa').replace(/[^a-z0-9_-]/gi, '-');
      const safeTable = (tableCode || `masa-${activeTable.id}`).replace(/[^a-z0-9_-]/gi, '-');
      downloadDataUriOnWeb(uri, `${safeVenue}-${safeTable}-qr.png`);
    } catch (err: any) {
      showErrorDialog('İndirme hatası', err?.message || 'QR PNG dosyası oluşturulamadı.', 'qrModal');
    }
  };

  const handleOpenPrintPage = async (singleTable: boolean) => {
    const base = getApiBaseUrl();
    const url =
      singleTable && activeTable
        ? `${base}/api/venues/${venue.id}/qr-cards?tableId=${activeTable.id}`
        : `${base}/api/venues/${venue.id}/qr-cards`;
    try {
      await Linking.openURL(url);
    } catch {
      showErrorDialog(
        'Yazdırma sayfası açılamadı',
        'Tarayıcıda yazdırma sayfası açılırken bir hata oluştu.',
        'qrModal'
      );
    }
  };

  const handleRegeneratePress = () => {
    if (!activeTable || !onRegenerateQr || busyAction) return;
    showAppDialog({
      scope: 'qrModal',
      variant: 'warning',
      title: 'QR kodu yenilensin mi?',
      lines: [
        `${tableName} (${tableCode})`,
        'Yeni bir güvenlik anahtarlı QR kodu üretilecek. Daha önce basılmış eski QR kodu artık çalışmayacaktır.',
      ],
      cancelLabel: 'Vazgeç',
      confirmLabel: 'Yenile',
      onConfirm: async () => {
        setBusyAction(true);
        try {
          await onRegenerateQr(activeTable);
        } catch (err: any) {
          showErrorDialog('Yenileme hatası', err?.message || 'QR kodu yenilenemedi.', 'qrModal');
        } finally {
          setBusyAction(false);
        }
      },
    });
  };

  const handleDeletePress = () => {
    if (!activeTable || !onDeleteTable || busyAction) return;
    showAppDialog({
      scope: 'qrModal',
      variant: 'warning',
      confirmTone: 'danger',
      title: 'Masa kaldırılsın mı?',
      lines: [
        `${tableName} (${tableCode})`,
        'Geçmiş siparişi olan masalar gelir kayıtlarını korumak için arşivlenir; yeni masalarda kalıcı olarak silinir.',
      ],
      cancelLabel: 'Vazgeç',
      confirmLabel: 'Masayı kaldır',
      onConfirm: async () => {
        setBusyAction(true);
        try {
          await onDeleteTable(activeTable);
        } catch (err: any) {
          showErrorDialog('Silme hatası', err?.message || 'Masa kaldırılamadı.', 'qrModal');
        } finally {
          setBusyAction(false);
        }
      },
    });
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={handleClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={styles.headerTextCol}>
              <Text style={styles.title}>Masa QR kartı</Text>
              <Text style={styles.subtitle} numberOfLines={1}>
                {venue.name}
              </Text>
            </View>
            <Pressable
              style={({ pressed }) => [styles.closeBtn, pressed && styles.pressedSoft]}
              onPress={handleClose}
              accessibilityLabel="QR kartını kapat"
            >
              <Ionicons name="close" size={iconSize.md} color={colors.textPrimary} />
            </Pressable>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollBody}>
            {venues && venues.length > 1 && onSelectVenue ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.selectorRow}
                style={styles.selectorScroll}
              >
                {venues.map((v) => {
                  const active = v.id === venue.id;
                  return (
                    <Pressable
                      key={v.id}
                      style={({ pressed }) => [
                        styles.selectorChip,
                        active && styles.selectorChipActive,
                        pressed && styles.pressedSoft,
                      ]}
                      onPress={() => onSelectVenue(v)}
                    >
                      <Text
                        style={[
                          styles.selectorChipText,
                          active && styles.selectorChipTextActive,
                        ]}
                      >
                        {v.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            ) : null}

            {tables.length > 1 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.selectorRow}
                style={styles.selectorScroll}
              >
                {tables.map((t) => {
                  const code = String(t.table_code || t.tableCode || '');
                  const active = activeTable?.id === t.id;
                  return (
                    <Pressable
                      key={t.id}
                      style={({ pressed }) => [
                        styles.selectorChip,
                        active && styles.selectorChipActive,
                        pressed && styles.pressedSoft,
                      ]}
                      onPress={() => onSelectTable(t)}
                    >
                      <Text
                        style={[
                          styles.selectorChipText,
                          active && styles.selectorChipTextActive,
                        ]}
                      >
                        {code}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            ) : null}

            {activeTable ? (
              <>
                <View style={styles.printCard}>
                  <Text style={styles.cardBrand}>QRMasa</Text>
                  <Text style={styles.cardVenue}>{venue.name}</Text>
                  <Text style={styles.cardTable}>{tableName}</Text>

                  <View style={styles.metaRow}>
                    <Text style={styles.metaText}>{tableCode}</Text>
                    <Text style={styles.metaSep}>-</Text>
                    <Text style={styles.metaText}>{activeTable.capacity} kişilik</Text>
                    <View
                      style={[
                        styles.statusDot,
                        { backgroundColor: isOccupied ? colors.warning : colors.success },
                      ]}
                    />
                    <Text
                      style={[
                        styles.statusText,
                        { color: isOccupied ? colors.warning : colors.success },
                      ]}
                    >
                      {isOccupied ? 'Açık hesap' : 'Müsait'}
                    </Text>
                  </View>

                  <View style={styles.qrFrame}>
                    <QrCodeImage
                      value={qrPayload}
                      size={216}
                      margin={3}
                      accessibilityLabel={`${tableName} giriş QR kodu`}
                    />
                  </View>

                  <Text style={styles.scanHint}>
                    Kameranızla veya QRMasa içinden okutarak masaya bağlanın ve ortak hesaba katılın.
                  </Text>
                </View>

                {onEnterWithQr ? (
                  <Pressable
                    style={({ pressed }) => [styles.primaryBtn, pressed && styles.pressedAccent]}
                    onPress={() => {
                      onClose();
                      onEnterWithQr(qrPayload);
                    }}
                  >
                    <Ionicons name="enter-outline" size={iconSize.md} color={colors.textOnAccent} />
                    <Text style={styles.primaryBtnText}>Bu QR ile masaya bağlan</Text>
                  </Pressable>
                ) : null}

                <View style={styles.actionGrid}>
                  <Pressable
                    style={({ pressed }) => [styles.secondaryBtn, pressed && styles.pressedSoft]}
                    onPress={handleCopyOrShare}
                  >
                    <Ionicons
                      name={
                        Platform.OS === 'web'
                          ? copied
                            ? 'checkmark-outline'
                            : 'copy-outline'
                          : 'share-social-outline'
                      }
                      size={iconSize.sm}
                      color={colors.accentText}
                    />
                    <Text style={styles.secondaryBtnText}>
                      {Platform.OS === 'web'
                        ? copied
                          ? 'Kopyalandı'
                          : 'Kodu kopyala'
                        : 'Paylaş'}
                    </Text>
                  </Pressable>

                  {Platform.OS === 'web' ? (
                    <Pressable
                      style={({ pressed }) => [styles.secondaryBtn, pressed && styles.pressedSoft]}
                      onPress={handleDownloadPng}
                    >
                      <Ionicons
                        name="download-outline"
                        size={iconSize.sm}
                        color={colors.accentText}
                      />
                      <Text style={styles.secondaryBtnText}>PNG indir</Text>
                    </Pressable>
                  ) : null}

                  <Pressable
                    style={({ pressed }) => [styles.secondaryBtn, pressed && styles.pressedSoft]}
                    onPress={() => handleOpenPrintPage(true)}
                  >
                    <Ionicons name="print-outline" size={iconSize.sm} color={colors.accentText} />
                    <Text style={styles.secondaryBtnText}>Yazdır / PDF</Text>
                  </Pressable>
                </View>

                {tables.length > 1 ? (
                  <Pressable
                    style={({ pressed }) => [styles.textLinkBtn, pressed && styles.pressedSoft]}
                    onPress={() => handleOpenPrintPage(false)}
                  >
                    <Ionicons name="documents-outline" size={iconSize.sm} color={colors.textSecondary} />
                    <Text style={styles.textLinkLabel}>
                      Tüm masaların QR kartlarını yazdır ({tables.length})
                    </Text>
                  </Pressable>
                ) : null}

                {isAdminView ? (
                  <View style={styles.adminActionRow}>
                    {onRegenerateQr ? (
                      <Pressable
                        disabled={busyAction}
                        style={({ pressed }) => [
                          styles.outlineBtn,
                          busyAction && styles.disabledBtn,
                          pressed && !busyAction && styles.pressedSoft,
                        ]}
                        onPress={handleRegeneratePress}
                      >
                        <Ionicons
                          name="refresh-outline"
                          size={iconSize.sm}
                          color={colors.textPrimary}
                        />
                        <Text style={styles.outlineBtnText}>QR kodu yenile</Text>
                      </Pressable>
                    ) : null}

                    {onDeleteTable && !isOccupied ? (
                      <Pressable
                        disabled={busyAction}
                        style={({ pressed }) => [
                          styles.dangerBtn,
                          busyAction && styles.disabledBtn,
                          pressed && !busyAction && styles.pressedSoft,
                        ]}
                        onPress={handleDeletePress}
                      >
                        <Ionicons
                          name="trash-outline"
                          size={iconSize.sm}
                          color={colors.danger}
                        />
                        <Text style={styles.dangerBtnText}>Masayı kaldır</Text>
                      </Pressable>
                    ) : null}
                  </View>
                ) : null}
              </>
            ) : (
              <View style={styles.emptyBox}>
                <Ionicons name="qr-code-outline" size={iconSize.lg} color={colors.textMuted} />
                <Text style={styles.emptyText}>Bu işletmede henüz aktif masa bulunmuyor.</Text>
              </View>
            )}
          </ScrollView>
        </View>
        <AppDialogHost scope="qrModal" />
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
  sheet: {
    backgroundColor: colors.bgCanvas,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.xl,
    maxHeight: '92%',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  headerTextCol: {
    flex: 1,
    paddingRight: spacing.sm,
  },
  title: {
    ...typography.title,
  },
  subtitle: {
    fontSize: 13,
    color: colors.textMuted,
    marginTop: 2,
  },
  closeBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    backgroundColor: colors.bgSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollBody: {
    paddingBottom: spacing.md,
  },
  selectorScroll: {
    marginBottom: spacing.sm,
  },
  selectorRow: {
    gap: spacing.sm,
    paddingVertical: spacing.xs,
  },
  selectorChip: {
    minHeight: 40,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: colors.bgSurface,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    justifyContent: 'center',
  },
  selectorChipActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  selectorChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  selectorChipTextActive: {
    color: colors.textOnAccent,
    fontWeight: '700',
  },
  printCard: {
    backgroundColor: colors.bgSurface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: spacing.xl,
    alignItems: 'center',
    marginTop: spacing.xs,
  },
  cardBrand: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.accent,
    letterSpacing: 0.4,
  },
  cardVenue: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.textPrimary,
    marginTop: spacing.xs,
    textAlign: 'center',
  },
  cardTable: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.accentText,
    marginTop: 2,
    textAlign: 'center',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 6,
    marginTop: spacing.xs,
  },
  metaText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textMuted,
    ...typography.tabular,
  },
  metaSep: {
    fontSize: 12,
    color: colors.borderStrong,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginLeft: 2,
  },
  statusText: {
    fontSize: 12,
    fontWeight: '700',
  },
  qrFrame: {
    marginVertical: spacing.lg,
    padding: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    backgroundColor: colors.bgSurface,
  },
  scanHint: {
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 19,
    maxWidth: 280,
  },
  payloadText: {
    marginTop: spacing.sm,
    fontSize: 11,
    color: colors.textMuted,
    textAlign: 'center',
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    backgroundColor: colors.accent,
    minHeight: 48,
    borderRadius: radius.md,
    marginTop: spacing.lg,
    paddingHorizontal: spacing.lg,
  },
  primaryBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textOnAccent,
  },
  actionGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  secondaryBtn: {
    flex: 1,
    minWidth: 110,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.accentSoft,
  },
  secondaryBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.accentText,
  },
  textLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    marginTop: spacing.xs,
  },
  textLinkLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  adminActionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
  },
  outlineBtn: {
    flex: 1,
    minWidth: 132,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    borderRadius: radius.md,
    backgroundColor: colors.bgSurface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    paddingHorizontal: spacing.md,
  },
  outlineBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  dangerBtn: {
    flex: 1,
    minWidth: 132,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    borderRadius: radius.md,
    backgroundColor: colors.dangerSoft,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
    paddingHorizontal: spacing.md,
  },
  dangerBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.danger,
  },
  emptyBox: {
    backgroundColor: colors.bgSurface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: spacing.xxl,
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  emptyText: {
    fontSize: 14,
    color: colors.textMuted,
    textAlign: 'center',
  },
  pressedSoft: { opacity: 0.75 },
  pressedAccent: { backgroundColor: colors.accentPressed },
  disabledBtn: { opacity: 0.55 },
});
