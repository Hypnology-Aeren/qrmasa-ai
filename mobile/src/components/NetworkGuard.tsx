import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { Ionicons } from '@expo/vector-icons';
import { colors, iconSize, radius, spacing } from '../theme/tokens';

interface Props {
  children: React.ReactNode;
}

export const NetworkGuard: React.FC<Props> = ({ children }) => {
  const [isOffline, setIsOffline] = useState(false);

  const checkConnection = async () => {
    const state = await NetInfo.fetch();
    const offline =
      state.isConnected === false ||
      (state.isInternetReachable !== null && state.isInternetReachable === false);
    setIsOffline(offline);
  };

  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((state) => {
      const offline =
        state.isConnected === false ||
        (state.isInternetReachable !== null && state.isInternetReachable === false);
      setIsOffline(offline);
    });
    return () => unsubscribe();
  }, []);

  if (isOffline) {
    return (
      <View style={styles.container}>
        <View style={styles.card}>
          <View style={styles.iconCircle}>
            <Ionicons name="cloud-offline-outline" size={iconSize.lg} color={colors.danger} />
          </View>
          <Text style={styles.title}>İnternet bağlantısı yok</Text>
          <Text style={styles.subtitle}>
            Menüyü görüntülemek, sipariş vermek ve ödeme yapmak için bağlantınızı kontrol edin.
          </Text>
          <Pressable
            style={({ pressed }) => [styles.retryBtn, pressed && styles.retryBtnPressed]}
            onPress={checkConnection}
          >
            <Ionicons name="refresh-outline" size={iconSize.md} color={colors.textOnAccent} />
            <Text style={styles.retryText}>Tekrar kontrol et</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return <>{children}</>;
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bgInverse,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl,
  },
  card: {
    backgroundColor: colors.bgCanvas,
    borderRadius: radius.lg,
    padding: spacing.xl,
    alignItems: 'center',
    maxWidth: 400,
    width: '100%',
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  iconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.dangerSoft,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: spacing.lg,
  },
  title: {
    fontSize: 19,
    fontWeight: '700',
    color: colors.textPrimary,
    textAlign: 'center',
    marginBottom: spacing.sm,
  },
  subtitle: {
    fontSize: 14,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: spacing.xl,
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    backgroundColor: colors.accent,
    minHeight: 48,
    paddingHorizontal: spacing.xl,
    borderRadius: radius.md,
  },
  retryBtnPressed: {
    backgroundColor: colors.accentPressed,
  },
  retryText: {
    color: colors.textOnAccent,
    fontWeight: '700',
    fontSize: 15,
  },
});
