import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { DialogScope, DialogVariant, useDialogStore } from '../store/useDialogStore';
import { colors, iconSize, radius, spacing, typography } from '../theme/tokens';

interface Props {
  scope?: DialogScope;
}

function getVariantVisual(variant: DialogVariant = 'info') {
  switch (variant) {
    case 'error':
      return {
        circleBg: colors.dangerSoft,
        iconColor: colors.danger,
        iconName: 'alert-circle-outline' as const,
      };
    case 'warning':
      return {
        circleBg: colors.warningSoft,
        iconColor: colors.warning,
        iconName: 'alert-circle-outline' as const,
      };
    case 'success':
      return {
        circleBg: colors.accentSoft,
        iconColor: colors.accent,
        iconName: 'checkmark' as const,
      };
    case 'cash':
      return {
        circleBg: colors.accentSoft,
        iconColor: colors.accent,
        iconName: 'cash-outline' as const,
      };
    case 'info':
    default:
      return {
        circleBg: colors.accentSoft,
        iconColor: colors.accent,
        iconName: 'information-circle-outline' as const,
      };
  }
}

export const AppDialogHost: React.FC<Props> = ({ scope = 'root' }) => {
  const dialog = useDialogStore((s) => s.dialog);
  const isSubmitting = useDialogStore((s) => s.isSubmitting);
  const hideDialog = useDialogStore((s) => s.hideDialog);
  const setSubmitting = useDialogStore((s) => s.setSubmitting);

  if (!dialog || (dialog.scope || 'root') !== scope) {
    return null;
  }

  const visual = getVariantVisual(dialog.variant);
  const hasCancel = Boolean(dialog.cancelLabel);
  const isDangerConfirm = dialog.confirmTone === 'danger';

  const handleCancel = () => {
    if (isSubmitting) return;
    const current = dialog;
    hideDialog();
    current.onCancel?.();
  };

  const handleConfirm = async () => {
    if (isSubmitting) return;
    const current = dialog;
    if (!current.onConfirm) {
      hideDialog();
      return;
    }
    setSubmitting(true);
    try {
      await current.onConfirm();
    } finally {
      if (useDialogStore.getState().dialog === current) {
        hideDialog();
      } else {
        setSubmitting(false);
      }
    }
  };

  return (
    <View style={styles.dialogOverlay}>
      <View style={styles.dialogCard}>
        <View style={[styles.dialogIconCircle, { backgroundColor: visual.circleBg }]}>
          <Ionicons name={visual.iconName} size={iconSize.lg} color={visual.iconColor} />
        </View>

        <Text style={styles.dialogTitle}>{dialog.title}</Text>

        <View style={styles.dialogLinesBox}>
          {dialog.lines.map((line, idx) => (
            <Text key={idx} style={styles.dialogLineText}>
              {line}
            </Text>
          ))}
          {dialog.highlightText ? (
            <Text style={styles.dialogHighlightText}>{dialog.highlightText}</Text>
          ) : null}
        </View>

        {hasCancel ? (
          <View style={styles.dialogBtnRow}>
            <Pressable
              style={({ pressed }) => [
                styles.dialogCancelBtn,
                isDangerConfirm && styles.dialogStayBtn,
                isSubmitting && styles.btnDisabled,
                pressed && !isSubmitting && styles.pressedSoft,
              ]}
              disabled={isSubmitting}
              onPress={handleCancel}
            >
              <Text
                style={[
                  styles.dialogCancelText,
                  isDangerConfirm && styles.dialogStayText,
                ]}
              >
                {dialog.cancelLabel}
              </Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [
                styles.dialogConfirmBtnFlex,
                isDangerConfirm && styles.dialogDangerBtn,
                isSubmitting && styles.btnDisabled,
                pressed && !isSubmitting && styles.pressedSoft,
              ]}
              disabled={isSubmitting}
              onPress={handleConfirm}
            >
              {isSubmitting ? (
                <ActivityIndicator
                  size="small"
                  color={isDangerConfirm ? colors.danger : colors.accentText}
                />
              ) : (
                <Text
                  style={[
                    styles.dialogConfirmTextFlex,
                    isDangerConfirm && styles.dialogDangerText,
                  ]}
                >
                  {dialog.confirmLabel || 'Tamam'}
                </Text>
              )}
            </Pressable>
          </View>
        ) : (
          <Pressable
            style={({ pressed }) => [
              styles.dialogConfirmBtn,
              isSubmitting && styles.btnDisabled,
              pressed && !isSubmitting && styles.pressedSoft,
            ]}
            disabled={isSubmitting}
            onPress={handleConfirm}
          >
            {isSubmitting ? (
              <ActivityIndicator size="small" color={colors.accentText} />
            ) : (
              <Text style={styles.dialogConfirmText}>{dialog.confirmLabel || 'Tamam'}</Text>
            )}
          </Pressable>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  dialogOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 120,
    backgroundColor: colors.scrim,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl,
  },
  dialogCard: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: colors.bgSurface,
    borderRadius: radius.lg,
    padding: spacing.xl,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  dialogIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  dialogTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.textPrimary,
    textAlign: 'center',
    marginBottom: spacing.md,
  },
  dialogLinesBox: {
    width: '100%',
    backgroundColor: colors.bgCanvas,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.xs,
    marginBottom: spacing.lg,
  },
  dialogLineText: {
    fontSize: 13,
    color: colors.textSecondary,
    lineHeight: 19,
    textAlign: 'center',
  },
  dialogHighlightText: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.accentText,
    textAlign: 'center',
    marginTop: spacing.xs,
    ...typography.tabular,
  },
  dialogBtnRow: {
    flexDirection: 'row',
    width: '100%',
    gap: spacing.sm,
  },
  dialogCancelBtn: {
    flex: 1,
    minHeight: 44,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.bgSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dialogCancelText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textSecondary,
    textAlign: 'center',
  },
  dialogStayBtn: {
    borderWidth: 1.5,
    borderColor: colors.accent,
    backgroundColor: colors.accentSoft,
  },
  dialogStayText: {
    color: colors.accentText,
  },
  dialogConfirmBtnFlex: {
    flex: 1,
    minHeight: 44,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.accent,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dialogConfirmTextFlex: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.accentText,
    textAlign: 'center',
  },
  dialogDangerBtn: {
    borderColor: colors.danger,
    backgroundColor: colors.dangerSoft,
  },
  dialogDangerText: {
    color: colors.danger,
  },
  dialogConfirmBtn: {
    alignSelf: 'center',
    minHeight: 44,
    minWidth: 136,
    paddingHorizontal: spacing.xl,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.accent,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dialogConfirmText: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.accentText,
  },
  pressedSoft: {
    opacity: 0.72,
  },
  btnDisabled: {
    opacity: 0.6,
  },
});
