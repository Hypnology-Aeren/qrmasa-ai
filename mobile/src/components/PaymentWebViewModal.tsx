import React, { useEffect } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { Ionicons } from '@expo/vector-icons';
import { apiRequest } from '../services/api';
import { BillSummary } from '../types';
import { colors, iconSize, radius, spacing } from '../theme/tokens';

interface Props {
  visible: boolean;
  checkoutUrl: string | null;
  checkoutToken: string | null;
  onClose: () => void;
  onPaymentCompleted: (billSummary: BillSummary) => void;
}

export const PaymentWebViewModal: React.FC<Props> = ({
  visible,
  checkoutUrl,
  checkoutToken,
  onClose,
  onPaymentCompleted,
}) => {
  const handleRawMessage = (rawData: string) => {
    try {
      const parsed = JSON.parse(rawData);
      if (parsed?.type === 'PAYMENT_SUCCESS' && parsed?.billSummary) {
        onPaymentCompleted(parsed.billSummary);
      }
    } catch {
      // ignore unrelated messages
    }
  };

  useEffect(() => {
    if (Platform.OS !== 'web' || !visible) return;
    const listener = (event: MessageEvent) => {
      if (typeof event.data === 'string') {
        handleRawMessage(event.data);
      }
    };
    window.addEventListener('message', listener);
    return () => window.removeEventListener('message', listener);
  }, [visible, checkoutToken]);

  const checkStatusAndClose = async () => {
    if (checkoutToken) {
      try {
        const res = await apiRequest<{
          payment: { status: string };
          billSummary: BillSummary;
        }>(`/api/payments/status/${checkoutToken}`);
        if (res.payment.status === 'SUCCESS') {
          onPaymentCompleted(res.billSummary);
          return;
        }
      } catch {
        // ignore
      }
    }
    onClose();
  };

  if (!checkoutUrl) return null;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={checkStatusAndClose}>
      <SafeAreaProvider>
        <SafeAreaView style={styles.container}>
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <Ionicons name="shield-checkmark-outline" size={iconSize.md} color={colors.accent} />
              <Text style={styles.headerTitle}>Güvenli 3D Secure Ödeme</Text>
            </View>
            <Pressable
              onPress={checkStatusAndClose}
              style={({ pressed }) => [styles.closeBtn, pressed && styles.pressedSoft]}
            >
              <Text style={styles.closeText}>Kapat</Text>
            </Pressable>
          </View>

          <View style={styles.webviewContainer}>
            {Platform.OS === 'web' ? (
              React.createElement('iframe', {
                src: checkoutUrl,
                style: { width: '100%', height: '100%', border: 'none' },
                title: 'QRMasa 3D Secure Payment',
              })
            ) : (
              <WebView
                source={{ uri: checkoutUrl }}
                javaScriptEnabled
                domStorageEnabled
                onMessage={(e) => handleRawMessage(e.nativeEvent.data)}
                startInLoadingState
              />
            )}
          </View>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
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
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: colors.bgSurface,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  headerTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  closeBtn: {
    backgroundColor: colors.bgSubtle,
    paddingHorizontal: spacing.md,
    minHeight: 44,
    justifyContent: 'center',
    borderRadius: radius.sm,
  },
  closeText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  webviewContainer: {
    flex: 1,
  },
});
