import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { colors, radius, spacing } from '../theme/tokens';

export interface ShowcaseDish {
  id?: number | string;
  name: string;
  imageUrl: string;
}

const DEFAULT_DISHES: ShowcaseDish[] = [
  {
    id: 'd1',
    name: 'Izgara Tavuk Protein Bowl',
    imageUrl: 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=600',
  },
  {
    id: 'd2',
    name: 'Anadolu Gurme Smash Burger',
    imageUrl: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?w=600',
  },
  {
    id: 'd3',
    name: 'Kremalı Mantarlı Tavuklu Penne',
    imageUrl: 'https://images.unsplash.com/photo-1621996346565-e3dbc646d9a9?w=600',
  },
  {
    id: 'd4',
    name: 'Odun Ateşinde Margherita Pizza',
    imageUrl: 'https://images.unsplash.com/photo-1574071318508-1cdbab80d002?w=600',
  },
  {
    id: 'd5',
    name: 'Belçika Çikolatalı San Sebastian',
    imageUrl: 'https://images.unsplash.com/photo-1533134242443-d4fd215305ad?w=600',
  },
];

interface Props {
  variant?: 'fullscreen' | 'refresh';
  title?: string;
  subtitle?: string;
  dishes?: ShowcaseDish[];
}

export const AnimatedFoodLoader: React.FC<Props> = ({
  variant = 'fullscreen',
  title = 'Menü hazırlanıyor...',
  subtitle,
  dishes,
}) => {
  const reel = useMemo(() => {
    const valid = (dishes || []).filter((d) => Boolean(d.imageUrl));
    return valid.length > 0 ? valid.slice(0, 6) : DEFAULT_DISHES;
  }, [dishes]);

  const [index, setIndex] = useState(0);
  const [prevIndex, setPrevIndex] = useState(0);
  const [reduceMotion, setReduceMotion] = useState(false);

  const fadeAnim = useRef(new Animated.Value(1)).current;
  const kenBurnsAnim = useRef(new Animated.Value(0)).current;
  const floatAnim = useRef(new Animated.Value(0)).current;
  const spinAnim = useRef(new Animated.Value(0)).current;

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
          duration: 2400,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(kenBurnsAnim, {
          toValue: 0,
          duration: 2400,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );

    const floatLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(floatAnim, {
          toValue: 1,
          duration: 1500,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(floatAnim, {
          toValue: 0,
          duration: 1500,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );

    const spinLoop = Animated.loop(
      Animated.timing(spinAnim, {
        toValue: 1,
        duration: 4200,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );

    kbLoop.start();
    floatLoop.start();
    spinLoop.start();

    return () => {
      kbLoop.stop();
      floatLoop.stop();
      spinLoop.stop();
    };
  }, [reduceMotion, kenBurnsAnim, floatAnim, spinAnim]);

  useEffect(() => {
    if (reel.length <= 1) return;
    const interval = setInterval(() => {
      setIndex((curr) => {
        const next = (curr + 1) % reel.length;
        setPrevIndex(curr);
        if (!reduceMotion) {
          fadeAnim.setValue(0);
          Animated.timing(fadeAnim, {
            toValue: 1,
            duration: 450,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }).start();
        } else {
          fadeAnim.setValue(1);
        }
        return next;
      });
    }, 2200);

    return () => clearInterval(interval);
  }, [reel.length, reduceMotion, fadeAnim]);

  const activeDish = reel[index % reel.length];
  const prevDish = reel[prevIndex % reel.length];
  const leftDish = reel[(index + reel.length - 1) % reel.length];
  const rightDish = reel[(index + 1) % reel.length];

  const imgScale = reduceMotion
    ? 1
    : kenBurnsAnim.interpolate({ inputRange: [0, 1], outputRange: [1, 1.14] });
  const imgShiftX = reduceMotion
    ? 0
    : kenBurnsAnim.interpolate({ inputRange: [0, 1], outputRange: [-6, 6] });
  const centerFloatY = reduceMotion
    ? 0
    : floatAnim.interpolate({ inputRange: [0, 1], outputRange: [-5, 5] });
  const sideFloatY = reduceMotion
    ? 0
    : floatAnim.interpolate({ inputRange: [0, 1], outputRange: [5, -5] });
  const ringRotate = reduceMotion
    ? '0deg'
    : spinAnim.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });

  if (variant === 'refresh') {
    return (
      <View style={styles.refreshBanner}>
        <View style={styles.refreshStage}>
          <Animated.View
            style={[
              styles.refreshSideThumb,
              { transform: [{ translateY: sideFloatY }] },
            ]}
          >
            <Animated.Image source={{ uri: leftDish.imageUrl }} style={styles.coverImage} />
          </Animated.View>

          <Animated.View
            style={[
              styles.refreshCenterWrap,
              { transform: [{ translateY: centerFloatY }] },
            ]}
          >
            <Animated.View
              style={[
                styles.refreshSpinRing,
                { transform: [{ rotate: ringRotate }] },
              ]}
            />
            <View style={styles.refreshCenterFrame}>
              <Animated.Image
                source={{ uri: prevDish.imageUrl }}
                style={styles.coverImage}
              />
              <Animated.Image
                source={{ uri: activeDish.imageUrl }}
                style={[
                  styles.coverImage,
                  StyleSheet.absoluteFill,
                  {
                    opacity: fadeAnim,
                    transform: [{ scale: imgScale }, { translateX: imgShiftX }],
                  },
                ]}
              />
            </View>
          </Animated.View>

          <Animated.View
            style={[
              styles.refreshSideThumb,
              { transform: [{ translateY: sideFloatY }] },
            ]}
          >
            <Animated.Image source={{ uri: rightDish.imageUrl }} style={styles.coverImage} />
          </Animated.View>
        </View>

        <View style={styles.refreshTextCol}>
          <Text style={styles.refreshTitle}>{title}</Text>
          <Animated.Text style={[styles.refreshDishName, { opacity: fadeAnim }]} numberOfLines={1}>
            {activeDish.name}
          </Animated.Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.fullscreenWrap}>
      <View style={styles.fullscreenStage}>
        <Animated.View
          style={[
            styles.sideMedallion,
            styles.sideMedallionLeft,
            { transform: [{ translateY: sideFloatY }] },
          ]}
        >
          <Animated.Image source={{ uri: leftDish.imageUrl }} style={styles.coverImage} />
        </Animated.View>

        <Animated.View
          style={[
            styles.centerStageWrap,
            { transform: [{ translateY: centerFloatY }] },
          ]}
        >
          <Animated.View
            style={[
              styles.spinRing,
              { transform: [{ rotate: ringRotate }] },
            ]}
          />
          <View style={styles.centerDishFrame}>
            <Animated.Image source={{ uri: prevDish.imageUrl }} style={styles.coverImage} />
            <Animated.Image
              source={{ uri: activeDish.imageUrl }}
              style={[
                styles.coverImage,
                StyleSheet.absoluteFill,
                {
                  opacity: fadeAnim,
                  transform: [{ scale: imgScale }, { translateX: imgShiftX }],
                },
              ]}
            />
          </View>
        </Animated.View>

        <Animated.View
          style={[
            styles.sideMedallion,
            styles.sideMedallionRight,
            { transform: [{ translateY: sideFloatY }] },
          ]}
        >
          <Animated.Image source={{ uri: rightDish.imageUrl }} style={styles.coverImage} />
        </Animated.View>
      </View>

      <Text style={styles.fullscreenTitle}>{title}</Text>
      <Animated.Text style={[styles.fullscreenDishName, { opacity: fadeAnim }]} numberOfLines={1}>
        {activeDish.name}
      </Animated.Text>
      {subtitle ? <Text style={styles.fullscreenSubtitle}>{subtitle}</Text> : null}

      <View style={styles.progressRow}>
        {reel.map((item, idx) => (
          <View
            key={item.id ?? idx}
            style={[styles.progressPill, idx === index && styles.progressPillActive]}
          />
        ))}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  coverImage: {
    width: '100%',
    height: '100%',
  },
  fullscreenWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.xxl,
    backgroundColor: colors.bgCanvas,
  },
  fullscreenStage: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 156,
    marginBottom: spacing.lg,
  },
  centerStageWrap: {
    width: 136,
    height: 136,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  spinRing: {
    position: 'absolute',
    width: 136,
    height: 136,
    borderRadius: 68,
    borderWidth: 2.5,
    borderColor: colors.accentSoft,
    borderTopColor: colors.accent,
    borderRightColor: colors.warning,
  },
  centerDishFrame: {
    width: 124,
    height: 124,
    borderRadius: 62,
    overflow: 'hidden',
    backgroundColor: colors.bgSubtle,
    borderWidth: 2,
    borderColor: colors.bgSurface,
  },
  sideMedallion: {
    width: 58,
    height: 58,
    borderRadius: 29,
    overflow: 'hidden',
    backgroundColor: colors.bgSubtle,
    borderWidth: 2,
    borderColor: colors.bgSurface,
    opacity: 0.9,
  },
  sideMedallionLeft: {
    marginRight: -spacing.md,
  },
  sideMedallionRight: {
    marginLeft: -spacing.md,
  },
  fullscreenTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
    textAlign: 'center',
  },
  fullscreenDishName: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.accent,
    marginTop: spacing.xs,
    textAlign: 'center',
  },
  fullscreenSubtitle: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: spacing.xs,
    textAlign: 'center',
  },
  progressRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: spacing.lg,
  },
  progressPill: {
    width: 16,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.borderSubtle,
  },
  progressPillActive: {
    width: 28,
    backgroundColor: colors.accent,
  },
  refreshBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
    backgroundColor: colors.bgSurface,
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    overflow: 'hidden',
  },
  refreshStage: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
  },
  refreshSideThumb: {
    width: 34,
    height: 34,
    borderRadius: 17,
    overflow: 'hidden',
    backgroundColor: colors.bgSubtle,
    borderWidth: 1.5,
    borderColor: colors.bgSurface,
    opacity: 0.85,
  },
  refreshCenterWrap: {
    width: 58,
    height: 58,
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: -10,
    zIndex: 2,
  },
  refreshSpinRing: {
    position: 'absolute',
    width: 58,
    height: 58,
    borderRadius: 29,
    borderWidth: 2,
    borderColor: colors.accentSoft,
    borderTopColor: colors.accent,
    borderRightColor: colors.warning,
  },
  refreshCenterFrame: {
    width: 50,
    height: 50,
    borderRadius: 25,
    overflow: 'hidden',
    backgroundColor: colors.bgSubtle,
    borderWidth: 2,
    borderColor: colors.bgSurface,
  },
  refreshTextCol: {
    flex: 1,
  },
  refreshTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  refreshDishName: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.accent,
    marginTop: 2,
  },
});
