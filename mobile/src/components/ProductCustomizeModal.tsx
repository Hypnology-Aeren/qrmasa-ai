import React, { useEffect, useState } from 'react';
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Product, ProductExtra } from '../types';
import { useCartStore } from '../store/useCartStore';
import { colors, iconSize, radius, spacing, typography } from '../theme/tokens';

interface Props {
  visible: boolean;
  product: Product | null;
  initialRemovedIngredients?: string[];
  onClose: () => void;
  onAdded?: () => void;
}

const SPICE_LABELS = ['Acısız', 'Az baharatlı', 'Orta acılı', 'Çok acılı'];

export const ProductCustomizeModal: React.FC<Props> = ({
  visible,
  product,
  initialRemovedIngredients = [],
  onClose,
  onAdded,
}) => {
  const addItem = useCartStore((s) => s.addItem);

  const [removedIngredients, setRemovedIngredients] = useState<string[]>([]);
  const [selectedExtras, setSelectedExtras] = useState<ProductExtra[]>([]);
  const [quantity, setQuantity] = useState(1);
  const [itemNote, setItemNote] = useState('');

  useEffect(() => {
    if (product && visible) {
      const validInitial = initialRemovedIngredients.filter((name) =>
        product.ingredients.some((i) => i.removable && i.name === name)
      );
      setRemovedIngredients(validInitial);
      setSelectedExtras([]);
      setQuantity(1);
      setItemNote('');
    }
  }, [product, visible]);

  if (!product) return null;

  const toggleRemovedIngredient = (name: string) => {
    setRemovedIngredients((prev) =>
      prev.includes(name) ? prev.filter((i) => i !== name) : [...prev, name]
    );
  };

  const toggleExtra = (extra: ProductExtra) => {
    setSelectedExtras((prev) =>
      prev.some((e) => e.id === extra.id)
        ? prev.filter((e) => e.id !== extra.id)
        : [...prev, extra]
    );
  };

  const extrasTotal = selectedExtras.reduce((sum, e) => sum + Number(e.price || 0), 0);
  const unitPrice = product.price + extrasTotal;
  const totalPrice = unitPrice * quantity;

  const handleAddToCart = () => {
    addItem({
      product,
      quantity,
      removedIngredients,
      addedExtras: selectedExtras,
      itemNote,
    });
    onClose();
    if (onAdded) onAdded();
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.headerTitle} numberOfLines={1}>
              Ürün detayı ve özelleştirme
            </Text>
            <Pressable
              onPress={onClose}
              style={({ pressed }) => [styles.closeBtn, pressed && styles.pressedSoft]}
              accessibilityLabel="Kapat"
            >
              <Ionicons name="close" size={iconSize.md} color={colors.textPrimary} />
            </Pressable>
          </View>

          <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
            {product.imageUrl ? (
              <Image source={{ uri: product.imageUrl }} style={styles.image} />
            ) : null}

            <View style={styles.titleRow}>
              <Text style={styles.productName}>{product.name}</Text>
              <Text style={styles.basePrice}>{product.price.toFixed(0)} ₺</Text>
            </View>

            <Text style={styles.description}>{product.description}</Text>

            <View style={styles.metaStrip}>
              <Text style={styles.metaText}>{product.prepTimeMinutes} dk</Text>
              <View style={styles.metaDivider} />
              <Text style={styles.metaText}>{product.calories} kcal</Text>
              <View style={styles.metaDivider} />
              <Text style={styles.metaText}>{SPICE_LABELS[product.spiceLevel] || 'Acısız'}</Text>
            </View>

            {product.allergens.length > 0 && (
              <View style={styles.allergenBox}>
                <Ionicons name="alert-circle-outline" size={iconSize.sm} color={colors.warning} />
                <Text style={styles.allergenText}>
                  Alerjen bilgisi: {product.allergens.join(', ')}
                </Text>
              </View>
            )}

            <Text style={styles.sectionTitle}>Malzemeler</Text>
            <View style={styles.listBox}>
              {product.ingredients.map((ing) => {
                const isRemoved = removedIngredients.includes(ing.name);
                return (
                  <Pressable
                    key={ing.name}
                    disabled={!ing.removable}
                    onPress={() => toggleRemovedIngredient(ing.name)}
                    style={({ pressed }) => [
                      styles.optionRow,
                      isRemoved && styles.optionRowRemoved,
                      !ing.removable && styles.optionRowLocked,
                      pressed && ing.removable && styles.pressedSoft,
                    ]}
                  >
                    <View style={styles.optionLeft}>
                      <Ionicons
                        name={
                          !ing.removable
                            ? 'lock-closed-outline'
                            : isRemoved
                            ? 'close-circle'
                            : 'checkmark-circle'
                        }
                        size={iconSize.md}
                        color={
                          !ing.removable
                            ? colors.textMuted
                            : isRemoved
                            ? colors.danger
                            : colors.success
                        }
                      />
                      <Text
                        style={[
                          styles.optionLabel,
                          isRemoved && styles.optionLabelRemoved,
                        ]}
                      >
                        {ing.name}
                      </Text>
                    </View>
                    <Text style={styles.optionHint}>
                      {!ing.removable
                        ? 'Sabit malzeme'
                        : isRemoved
                        ? 'Çıkarıldı'
                        : 'Çıkar'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {product.optionalExtras.length > 0 && (
              <>
                <Text style={styles.sectionTitle}>Ekstra malzemeler</Text>
                <View style={styles.listBox}>
                  {product.optionalExtras.map((extra) => {
                    const isChecked = selectedExtras.some((e) => e.id === extra.id);
                    return (
                      <Pressable
                        key={extra.id}
                        onPress={() => toggleExtra(extra)}
                        style={({ pressed }) => [
                          styles.optionRow,
                          isChecked && styles.optionRowAdded,
                          pressed && styles.pressedSoft,
                        ]}
                      >
                        <View style={styles.optionLeft}>
                          <Ionicons
                            name={isChecked ? 'checkbox' : 'square-outline'}
                            size={iconSize.md}
                            color={isChecked ? colors.accent : colors.textMuted}
                          />
                          <Text style={styles.optionLabel}>{extra.name}</Text>
                        </View>
                        <Text style={styles.extraPrice}>+{extra.price.toFixed(0)} ₺</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </>
            )}

            <Text style={styles.sectionTitle}>Hazırlık notu</Text>
            <TextInput
              value={itemNote}
              onChangeText={setItemNote}
              placeholder="Örn: Sosu ayrı kapta gelsin"
              placeholderTextColor={colors.textMuted}
              style={styles.noteInput}
            />

            <View style={{ height: spacing.xl }} />
          </ScrollView>

          <View style={styles.footer}>
            <View style={styles.qtyControl}>
              <Pressable
                style={({ pressed }) => [styles.qtyBtn, pressed && styles.pressedSoft]}
                onPress={() => setQuantity((q) => Math.max(1, q - 1))}
                accessibilityLabel="Adedi azalt"
              >
                <Ionicons name="remove" size={iconSize.md} color={colors.textPrimary} />
              </Pressable>
              <Text style={styles.qtyValue}>{quantity}</Text>
              <Pressable
                style={({ pressed }) => [styles.qtyBtn, pressed && styles.pressedSoft]}
                onPress={() => setQuantity((q) => Math.min(product.stock, q + 1))}
                accessibilityLabel="Adedi artır"
              >
                <Ionicons name="add" size={iconSize.md} color={colors.textPrimary} />
              </Pressable>
            </View>

            <Pressable
              style={({ pressed }) => [
                styles.addBtn,
                !product.isAvailable && styles.addBtnDisabled,
                pressed && product.isAvailable && styles.pressedAccent,
              ]}
              disabled={!product.isAvailable}
              onPress={handleAddToCart}
            >
              <Ionicons name="bag-add-outline" size={iconSize.md} color={colors.textOnAccent} />
              <Text style={styles.addBtnText}>
                {product.isAvailable
                  ? `Sepete ekle (${totalPrice.toFixed(2)} ₺)`
                  : 'Stokta yok'}
              </Text>
            </Pressable>
          </View>
        </View>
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
  pressedSoft: {
    opacity: 0.72,
  },
  pressedAccent: {
    backgroundColor: colors.accentPressed,
  },
  sheet: {
    backgroundColor: colors.bgCanvas,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    maxHeight: '92%',
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
    backgroundColor: colors.bgSurface,
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  closeBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.bgSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    paddingHorizontal: spacing.lg,
  },
  image: {
    width: '100%',
    height: 196,
    borderRadius: radius.md,
    marginTop: spacing.lg,
    backgroundColor: colors.bgSubtle,
  },
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginTop: spacing.lg,
    gap: spacing.md,
  },
  productName: {
    flex: 1,
    fontSize: 20,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  basePrice: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.accent,
    ...typography.tabular,
  },
  description: {
    fontSize: 14,
    color: colors.textSecondary,
    lineHeight: 20,
    marginTop: spacing.sm,
  },
  metaStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.md,
    paddingVertical: spacing.sm,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: colors.borderSubtle,
  },
  metaText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
    ...typography.tabular,
  },
  metaDivider: {
    width: 1,
    height: 12,
    backgroundColor: colors.borderStrong,
  },
  allergenBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.warningSoft,
    borderLeftWidth: 3,
    borderLeftColor: colors.warning,
    padding: spacing.md,
    borderRadius: radius.sm,
    marginTop: spacing.md,
  },
  allergenText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.warning,
    flex: 1,
  },
  sectionTitle: {
    ...typography.sectionTitle,
    marginTop: spacing.xl,
    marginBottom: spacing.sm,
  },
  listBox: {
    gap: spacing.sm,
  },
  optionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 48,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    backgroundColor: colors.bgSurface,
  },
  optionRowRemoved: {
    backgroundColor: colors.dangerSoft,
    borderColor: colors.dangerBorder,
  },
  optionRowAdded: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.accent,
  },
  optionRowLocked: {
    backgroundColor: colors.bgSubtle,
  },
  optionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    flex: 1,
  },
  optionLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  optionLabelRemoved: {
    textDecorationLine: 'line-through',
    color: colors.danger,
  },
  optionHint: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textMuted,
  },
  extraPrice: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.accent,
    ...typography.tabular,
  },
  noteInput: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.bgSurface,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    minHeight: 48,
    fontSize: 14,
    color: colors.textPrimary,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
    backgroundColor: colors.bgSurface,
  },
  qtyControl: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    backgroundColor: colors.bgCanvas,
  },
  qtyBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qtyValue: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
    minWidth: 26,
    textAlign: 'center',
    ...typography.tabular,
  },
  addBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    backgroundColor: colors.accent,
    minHeight: 52,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
  },
  addBtnDisabled: {
    backgroundColor: colors.borderStrong,
  },
  addBtnText: {
    color: colors.textOnAccent,
    fontSize: 15,
    fontWeight: '700',
    ...typography.tabular,
  },
});
