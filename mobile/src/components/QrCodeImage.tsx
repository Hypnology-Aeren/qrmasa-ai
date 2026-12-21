import React, { useMemo } from 'react';
import { Image, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, iconSize, radius } from '../theme/tokens';
import { parseHexRgb, QrErrorCorrectionLevel, renderQrPngDataUri } from '../utils/qrCode';

interface Props {
  value: string;
  size?: number;
  margin?: number;
  darkColor?: string;
  lightColor?: string;
  ecLevel?: QrErrorCorrectionLevel;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}

export const QrCodeImage: React.FC<Props> = ({
  value,
  size = 200,
  margin = 3,
  darkColor = colors.textPrimary,
  lightColor = colors.bgSurface,
  ecLevel = 'M',
  accessibilityLabel = 'Masa QR kodu',
  style,
}) => {
  const dataUri = useMemo(() => {
    const trimmed = String(value || '').trim();
    if (!trimmed) return null;
    try {
      const darkRgb = parseHexRgb(darkColor, [28, 25, 23]);
      const lightRgb = parseHexRgb(lightColor, [255, 255, 255]);
      const scale = size >= 180 ? 8 : size >= 100 ? 6 : 4;
      return renderQrPngDataUri(trimmed, {
        scale,
        margin,
        darkRgb,
        lightRgb,
        ecLevel,
      });
    } catch {
      return null;
    }
  }, [value, size, margin, darkColor, lightColor, ecLevel]);

  if (!dataUri) {
    return (
      <View
        style={[
          styles.placeholder,
          { width: size, height: size, backgroundColor: lightColor },
          style,
        ]}
        accessibilityLabel={accessibilityLabel}
      >
        <Ionicons name="qr-code-outline" size={iconSize.lg} color={colors.textMuted} />
      </View>
    );
  }

  return (
    <View
      style={[
        styles.frame,
        { width: size, height: size, backgroundColor: lightColor },
        style,
      ]}
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
    >
      <Image
        source={{ uri: dataUri }}
        style={{ width: size, height: size }}
        resizeMode="contain"
      />
    </View>
  );
};

const styles = StyleSheet.create({
  frame: {
    borderRadius: radius.sm,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeholder: {
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
