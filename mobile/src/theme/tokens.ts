import { TextStyle } from 'react-native';

/**
 * Layer 1: Primitive palette and scale values.
 * Grounded in hospitality & dining (warm linen, roasted espresso, Anatolian olive).
 */
export const primitives = {
  linen50: '#FAF8F5',
  linen100: '#F2EFE9',
  linen200: '#E6E1D8',
  linen300: '#CFC8BC',
  white: '#FFFFFF',
  espresso900: '#1C1917',
  stone700: '#57534E',
  stone600: '#6B655E',
  stone300: '#C7C0B6',
  olive700: '#2D4F3C',
  olive800: '#223D2E',
  olive900: '#1F3A2C',
  olive50: '#ECF2EE',
  sage700: '#2D5A3C',
  sage50: '#EAF3EC',
  sage200: '#A7D7B8',
  amber700: '#9A4D14',
  amber50: '#FDF3E7',
  amber200: '#E9C89B',
  amber300: '#F3D19C',
  crimson700: '#9E2A2B',
  crimson50: '#FCEEEE',
  crimson200: '#E8BDBD',
} as const;

/**
 * Layer 2: Semantic color tokens (WCAG AA compliant).
 */
export const colors = {
  bgCanvas: primitives.linen50,
  bgSurface: primitives.white,
  bgSubtle: primitives.linen100,
  bgInverse: primitives.espresso900,

  textPrimary: primitives.espresso900,
  textSecondary: primitives.stone700,
  textMuted: primitives.stone600,
  textOnDark: primitives.linen50,
  textMutedOnDark: primitives.stone300,
  textOnAccent: primitives.white,

  accent: primitives.olive700,
  accentPressed: primitives.olive800,
  accentSoft: primitives.olive50,
  accentText: primitives.olive900,

  borderSubtle: primitives.linen200,
  borderStrong: primitives.linen300,

  success: primitives.sage700,
  successSoft: primitives.sage50,
  successOnDark: primitives.sage200,

  warning: primitives.amber700,
  warningSoft: primitives.amber50,
  warningBorder: primitives.amber200,
  warningOnDark: primitives.amber300,

  danger: primitives.crimson700,
  dangerSoft: primitives.crimson50,
  dangerBorder: primitives.crimson200,

  scrim: 'rgba(28, 25, 23, 0.52)',
} as const;

/**
 * 4/8pt spacing rhythm.
 */
export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  sheet: 24,
  pill: 999,
} as const;

/**
 * Strict vector icon size scale: 16, 20, 24.
 */
export const iconSize = {
  sm: 16,
  md: 20,
  lg: 24,
} as const;

export const hitSlop = {
  top: 8,
  bottom: 8,
  left: 8,
  right: 8,
} as const;

export const typography = {
  display: {
    fontSize: 22,
    fontWeight: '700',
    color: colors.textPrimary,
    letterSpacing: -0.3,
  } satisfies TextStyle,
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.textPrimary,
    letterSpacing: -0.2,
  } satisfies TextStyle,
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textPrimary,
  } satisfies TextStyle,
  body: {
    fontSize: 14,
    fontWeight: '400',
    color: colors.textSecondary,
    lineHeight: 20,
  } satisfies TextStyle,
  caption: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.textMuted,
    lineHeight: 16,
  } satisfies TextStyle,
  tabular: {
    fontVariant: ['tabular-nums'],
  } satisfies TextStyle,
} as const;
