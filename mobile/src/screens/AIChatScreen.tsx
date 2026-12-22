import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Product } from '../types';
import { useChatStore } from '../store/useChatStore';
import { useSessionStore } from '../store/useSessionStore';
import { useAuthStore } from '../store/useAuthStore';
import { colors, hitSlop, iconSize, radius, spacing, typography } from '../theme/tokens';

interface Props {
  onSelectProduct: (product: Product, suggestedRemoved?: string[]) => void;
  onClose?: () => void;
  onOpenAuth?: () => void;
}

const SAMPLE_PROMPTS = [
  'Çok acı olmayan, tavuklu ve doyurucu bir yemek istiyorum.',
  'İşletmedeki en popüler ürünler neler?',
  'Laktoz alerjim var ve soğan istemiyorum, ne önerirsin?',
  'Kahve yanına yakışacak popüler bir tatlı önerir misin?',
];

const QUICK_ALLERGIES = ['Laktoz', 'Gluten', 'Kuruyemiş', 'Yumurta'];

export const AIChatScreen: React.FC<Props> = ({ onSelectProduct, onClose, onOpenAuth }) => {
  const { messages, isSending, sendMessage, resetChat } = useChatStore();
  const venue = useSessionStore((s) => s.venue);
  const { user, updateDietaryPreferences } = useAuthStore();

  const [input, setInput] = useState('');
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  const activeAllergies = user ? user.allergies : [];
  const activeDislikes = user ? user.dislikedIngredients : [];

  const toggleQuickAllergy = async (alg: string) => {
    if (!user) return;
    try {
      const next = activeAllergies.includes(alg)
        ? activeAllergies.filter((a) => a !== alg)
        : [...activeAllergies, alg];
      await updateDietaryPreferences(next, activeDislikes);
    } catch {
      // ignore transient error
    }
  };

  const handleSend = async (customText?: string) => {
    const text = (customText ?? input).trim();
    if (!text || isSending) return;
    if (!customText) setInput('');

    await sendMessage({
      venueId: venue?.id || 1,
      message: text,
      allergies: activeAllergies,
      dislikedIngredients: activeDislikes,
    });

    setTimeout(() => {
      scrollRef.current?.scrollToEnd({ animated: true });
    }, 150);
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'android' ? 24 : 0}
    >
      <View style={styles.header}>
        <View style={styles.headerTop}>
          <View style={styles.headerTitleCol}>
            <Text style={styles.headerTitle}>Menü Asistanı</Text>
            <Text style={styles.headerSub}>{venue?.name || 'Menü ve içerik rehberi'}</Text>
          </View>
          <View style={styles.headerActions}>
            <Pressable
              onPress={() => resetChat(venue?.name)}
              style={({ pressed }) => [styles.resetBtn, pressed && styles.pressedSoft]}
              accessibilityLabel="Sohbeti sıfırla"
            >
              <Ionicons name="refresh-outline" size={iconSize.md} color={colors.textSecondary} />
            </Pressable>
            {onClose && (
              <Pressable
                onPress={onClose}
                style={({ pressed }) => [styles.resetBtn, pressed && styles.pressedSoft]}
                accessibilityLabel="Asistanı kapat"
              >
                <Ionicons name="close" size={iconSize.md} color={colors.textPrimary} />
              </Pressable>
            )}
          </View>
        </View>

        {user ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.allergyBar}
          >
            <Text style={styles.allergyLabel}>Alerjen filtresi:</Text>
            {QUICK_ALLERGIES.map((alg) => {
              const active = activeAllergies.includes(alg);
              return (
                <Pressable
                  key={alg}
                  onPress={() => toggleQuickAllergy(alg)}
                  hitSlop={hitSlop}
                  style={({ pressed }) => [
                    styles.allergyChip,
                    active && styles.allergyChipActive,
                    pressed && styles.pressedSoft,
                  ]}
                >
                  {active && (
                    <Ionicons name="alert-circle" size={iconSize.sm} color={colors.textOnAccent} />
                  )}
                  <Text style={[styles.allergyChipText, active && styles.allergyChipTextActive]}>
                    {active ? `${alg} hariç` : alg}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : (
          <View style={styles.allergyLoginNotice}>
            <Ionicons name="information-circle-outline" size={iconSize.sm} color={colors.accent} />
            <Text style={styles.allergyLoginNoticeText}>
              Alerjen seçimi için giriş yapmanız gerekir.
            </Text>
            {onOpenAuth ? (
              <Pressable
                onPress={onOpenAuth}
                style={({ pressed }) => [styles.allergyLoginBtn, pressed && styles.pressedSoft]}
                hitSlop={hitSlop}
              >
                <Text style={styles.allergyLoginBtnText}>Giriş yap</Text>
              </Pressable>
            ) : null}
          </View>
        )}
      </View>

      <ScrollView
        ref={scrollRef}
        style={styles.chatArea}
        contentContainerStyle={styles.chatContent}
        onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
      >
        <View style={styles.promptBox}>
          <Text style={styles.promptHeading}>Örnek sorular</Text>
          {SAMPLE_PROMPTS.map((p) => (
            <Pressable
              key={p}
              style={({ pressed }) => [styles.promptChip, pressed && styles.pressedSoft]}
              onPress={() => handleSend(p)}
            >
              <Text style={styles.promptChipText}>{p}</Text>
            </Pressable>
          ))}
        </View>

        {messages.map((msg) => {
          const isUser = msg.sender === 'user';
          return (
            <View
              key={msg.id}
              style={[styles.msgWrapper, isUser ? styles.msgWrapperUser : styles.msgWrapperAi]}
            >
              <View style={[styles.bubble, isUser ? styles.bubbleUser : styles.bubbleAi]}>
                <Text style={[styles.msgText, isUser ? styles.msgTextUser : styles.msgTextAi]}>
                  {msg.text}
                </Text>
              </View>

              {msg.recommendations && msg.recommendations.length > 0 && (
                <View style={styles.recList}>
                  {msg.recommendations.map((rec) => (
                    <View key={rec.product.id} style={styles.recCard}>
                      <View style={styles.recTop}>
                        {rec.product.imageUrl ? (
                          <Image source={{ uri: rec.product.imageUrl }} style={styles.recImg} />
                        ) : null}
                        <View style={styles.recInfoCol}>
                          <Text style={styles.recName}>{rec.product.name}</Text>
                          <Text style={styles.recPrice}>{rec.product.price.toFixed(0)} ₺</Text>
                          <Text style={styles.recReason}>{rec.reason}</Text>
                        </View>
                      </View>

                      {rec.suggestedRemovedIngredients.length > 0 && (
                        <View style={styles.suggestedRemoveBanner}>
                          <Ionicons
                            name="remove-circle-outline"
                            size={iconSize.sm}
                            color={colors.warning}
                          />
                          <Text style={styles.suggestedRemoveText}>
                            Çıkarılacak: {rec.suggestedRemovedIngredients.join(', ')}
                          </Text>
                        </View>
                      )}

                      <Pressable
                        style={({ pressed }) => [styles.recActionBtn, pressed && styles.pressedDark]}
                        onPress={() =>
                          onSelectProduct(rec.product, rec.suggestedRemovedIngredients)
                        }
                      >
                        <Ionicons name="options-outline" size={iconSize.sm} color={colors.textOnDark} />
                        <Text style={styles.recActionText}>Özelleştir ve sepete ekle</Text>
                      </Pressable>
                    </View>
                  ))}
                </View>
              )}
            </View>
          );
        })}

        {isSending && (
          <View style={styles.typingRow}>
            <ActivityIndicator size="small" color={colors.accent} />
            <Text style={styles.typingText}>Menü içerikleri ve alerjenler inceleniyor...</Text>
          </View>
        )}
      </ScrollView>

      <View style={styles.inputBar}>
        <TextInput
          value={input}
          onChangeText={setInput}
          placeholder="İstediğiniz yemeği veya alerjinizi yazın"
          placeholderTextColor={colors.textMuted}
          style={styles.textInput}
          onSubmitEditing={() => handleSend()}
        />
        <Pressable
          style={({ pressed }) => [
            styles.sendBtn,
            (!input.trim() || isSending) && styles.sendBtnDisabled,
            pressed && styles.pressedAccent,
          ]}
          disabled={!input.trim() || isSending}
          onPress={() => handleSend()}
          accessibilityLabel="Mesaj gönder"
        >
          <Ionicons name="arrow-up" size={iconSize.md} color={colors.textOnAccent} />
        </Pressable>
      </View>
    </KeyboardAvoidingView>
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
  pressedDark: {
    opacity: 0.88,
  },
  pressedAccent: {
    backgroundColor: colors.accentPressed,
  },
  header: {
    backgroundColor: colors.bgCanvas,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  headerTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  headerTitleCol: {
    flex: 1,
  },
  headerTitle: {
    ...typography.title,
  },
  headerSub: {
    fontSize: 12,
    color: colors.textMuted,
    fontWeight: '500',
    marginTop: 2,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  resetBtn: {
    width: 44,
    height: 44,
    backgroundColor: colors.bgSubtle,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  allergyBar: {
    alignItems: 'center',
    gap: spacing.sm,
    paddingTop: spacing.md,
  },
  allergyLoginNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.sm,
    backgroundColor: colors.accentSoft,
  },
  allergyLoginNoticeText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: colors.accentText,
  },
  allergyLoginBtn: {
    paddingHorizontal: spacing.md,
    minHeight: 34,
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
    justifyContent: 'center',
  },
  allergyLoginBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textOnAccent,
  },
  allergyLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
    marginRight: spacing.xs,
  },
  allergyChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    minHeight: 36,
    borderRadius: radius.pill,
    backgroundColor: colors.bgSurface,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  allergyChipActive: {
    backgroundColor: colors.danger,
    borderColor: colors.danger,
  },
  allergyChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  allergyChipTextActive: {
    color: colors.textOnAccent,
  },
  chatArea: {
    flex: 1,
    paddingHorizontal: spacing.lg,
  },
  chatContent: {
    paddingVertical: spacing.lg,
  },
  promptBox: {
    marginBottom: spacing.lg,
    gap: spacing.sm,
  },
  promptHeading: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textMuted,
    marginBottom: 2,
  },
  promptChip: {
    backgroundColor: colors.bgSurface,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    minHeight: 44,
    justifyContent: 'center',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  promptChipText: {
    fontSize: 13,
    color: colors.textPrimary,
    fontWeight: '500',
    lineHeight: 18,
  },
  msgWrapper: {
    marginBottom: spacing.lg,
    maxWidth: '92%',
  },
  msgWrapperUser: {
    alignSelf: 'flex-end',
  },
  msgWrapperAi: {
    alignSelf: 'flex-start',
  },
  bubble: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radius.lg,
  },
  bubbleUser: {
    backgroundColor: colors.accent,
    borderBottomRightRadius: spacing.xs,
  },
  bubbleAi: {
    backgroundColor: colors.bgSurface,
    borderBottomLeftRadius: spacing.xs,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  msgText: {
    fontSize: 14,
    lineHeight: 21,
  },
  msgTextUser: {
    color: colors.textOnAccent,
    fontWeight: '500',
  },
  msgTextAi: {
    color: colors.textPrimary,
  },
  recList: {
    marginTop: spacing.sm,
    gap: spacing.sm,
  },
  recCard: {
    backgroundColor: colors.bgSurface,
    borderRadius: radius.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  recTop: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  recImg: {
    width: 64,
    height: 64,
    borderRadius: radius.sm,
    backgroundColor: colors.bgSubtle,
  },
  recInfoCol: {
    flex: 1,
  },
  recName: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  recPrice: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.accent,
    marginTop: 2,
    ...typography.tabular,
  },
  recReason: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: spacing.xs,
    lineHeight: 17,
  },
  suggestedRemoveBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.warningSoft,
    borderLeftWidth: 3,
    borderLeftColor: colors.warning,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
    marginTop: spacing.sm,
  },
  suggestedRemoveText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.warning,
    flex: 1,
  },
  recActionBtn: {
    marginTop: spacing.md,
    backgroundColor: colors.bgInverse,
    borderRadius: radius.sm,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  recActionText: {
    color: colors.textOnDark,
    fontSize: 13,
    fontWeight: '700',
  },
  typingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
  },
  typingText: {
    fontSize: 12,
    color: colors.textMuted,
  },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    backgroundColor: colors.bgSurface,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
  },
  textInput: {
    flex: 1,
    backgroundColor: colors.bgSubtle,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    minHeight: 48,
    fontSize: 14,
    color: colors.textPrimary,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnDisabled: {
    backgroundColor: colors.borderStrong,
  },
});
