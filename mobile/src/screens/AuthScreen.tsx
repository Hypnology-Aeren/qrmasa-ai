import React, { useState } from 'react';
import {
  ActivityIndicator,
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
import { useAuthStore } from '../store/useAuthStore';
import { User } from '../types';
import { colors, hitSlop, iconSize, radius, spacing, typography } from '../theme/tokens';

interface Props {
  contextMessage?: string | null;
  onClose: () => void;
  onAuthSuccess: (user: User) => void;
}

const ALLERGY_OPTIONS = ['Laktoz', 'Gluten', 'Kuruyemiş', 'Yumurta', 'Soya', 'Susam'];

const QUICK_ACCOUNTS = [
  {
    id: 'customer',
    label: 'Eren Akın Özdemir',
    roleLabel: 'Müşteri',
    email: 'eren@qrmasa.com',
    password: '123456',
  },
  {
    id: 'rest-bistro',
    label: 'Anadolu Bistro & Roastery',
    roleLabel: 'Restoran',
    email: 'restoran@qrmasa.com',
    password: 'Restoran123!',
  },
  {
    id: 'rest-sahil',
    label: 'Moda Sahil Kahve & Mutfak',
    roleLabel: 'Restoran',
    email: 'modasahil@qrmasa.com',
    password: 'Restoran123!',
  },
  {
    id: 'admin',
    label: 'Sistem Yöneticisi',
    roleLabel: 'Yönetici',
    email: 'admin@qrmasa.com',
    password: 'Admin123!',
  },
];

export const AuthScreen: React.FC<Props> = ({
  contextMessage,
  onClose,
  onAuthSuccess,
}) => {
  const { login, register, registerRestaurant, isLoading, guestAllergies } = useAuthStore();

  const [mode, setMode] = useState<'LOGIN' | 'REGISTER'>('LOGIN');
  const [registerType, setRegisterType] = useState<'CUSTOMER' | 'RESTAURANT'>('CUSTOMER');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [selectedAllergies, setSelectedAllergies] = useState<string[]>(guestAllergies);

  // Restoran kayıt alanları
  const [venueName, setVenueName] = useState('');
  const [venueDesc, setVenueDesc] = useState('');
  const [venueAddress, setVenueAddress] = useState('');

  const [rememberMe, setRememberMe] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const toggleAllergy = (alg: string) => {
    setSelectedAllergies((prev) =>
      prev.includes(alg) ? prev.filter((x) => x !== alg) : [...prev, alg]
    );
  };

  const handleSubmit = async () => {
    setErrorMsg('');
    try {
      if (mode === 'LOGIN') {
        const logged = await login(email, password, { rememberMe });
        onAuthSuccess(logged);
        return;
      }

      if (registerType === 'CUSTOMER') {
        const registered = await register(
          {
            fullName,
            email,
            password,
            phone,
            allergies: selectedAllergies,
          },
          { rememberMe }
        );
        onAuthSuccess(registered);
      } else {
        const created = await registerRestaurant(
          {
            venueName,
            description: venueDesc,
            address: venueAddress,
            phone,
            fullName,
            email,
            password,
          },
          { rememberMe }
        );
        onAuthSuccess(created);
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Giriş işlemi tamamlanamadı.');
    }
  };

  const handleQuickSignIn = async (testEmail: string, testPassword: string) => {
    setErrorMsg('');
    try {
      const logged = await login(testEmail, testPassword, { rememberMe });
      onAuthSuccess(logged);
    } catch (err: any) {
      setErrorMsg(err.message || 'Hızlı giriş tamamlanamadı.');
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={styles.header}>
        <Pressable
          style={({ pressed }) => [styles.backBtn, pressed && styles.pressedSoft]}
          onPress={onClose}
          accessibilityLabel="Geri dön"
        >
          <Ionicons name="arrow-back" size={iconSize.md} color={colors.textPrimary} />
        </Pressable>
        <Text style={styles.headerTitle}>Giriş Paneli</Text>
        <Pressable
          style={({ pressed }) => [styles.guestBtn, pressed && styles.pressedSoft]}
          hitSlop={hitSlop}
          onPress={onClose}
        >
          <Text style={styles.guestBtnText}>Misafir devam et</Text>
        </Pressable>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {contextMessage ? (
          <View style={styles.contextBanner}>
            <Ionicons name="information-circle-outline" size={iconSize.md} color={colors.accent} />
            <Text style={styles.contextText}>{contextMessage}</Text>
          </View>
        ) : null}

        <View style={styles.modeSwitch}>
          <Pressable
            style={({ pressed }) => [
              styles.modeBtn,
              mode === 'LOGIN' && styles.modeBtnActive,
              pressed && styles.pressedSoft,
            ]}
            onPress={() => {
              setMode('LOGIN');
              setErrorMsg('');
            }}
          >
            <Text style={[styles.modeText, mode === 'LOGIN' && styles.modeTextActive]}>
              Giriş yap
            </Text>
          </Pressable>

          <Pressable
            style={({ pressed }) => [
              styles.modeBtn,
              mode === 'REGISTER' && styles.modeBtnActive,
              pressed && styles.pressedSoft,
            ]}
            onPress={() => {
              setMode('REGISTER');
              setErrorMsg('');
            }}
          >
            <Text style={[styles.modeText, mode === 'REGISTER' && styles.modeTextActive]}>
              Kayıt ol
            </Text>
          </Pressable>
        </View>

        <View style={styles.panel}>
          {mode === 'LOGIN' ? (
            <Text style={styles.autoDetectHint}>
              Hesap türünüz (Müşteri, Restoran veya Yönetici) giriş yaptığınızda otomatik
              belirlenir.
            </Text>
          ) : (
            <View style={styles.subSwitch}>
              <Pressable
                style={({ pressed }) => [
                  styles.subBtn,
                  registerType === 'CUSTOMER' && styles.subBtnActive,
                  pressed && styles.pressedSoft,
                ]}
                onPress={() => {
                  setRegisterType('CUSTOMER');
                  setErrorMsg('');
                }}
              >
                <Text style={[styles.subText, registerType === 'CUSTOMER' && styles.subTextActive]}>
                  Müşteri hesabı
                </Text>
              </Pressable>
              <Pressable
                style={({ pressed }) => [
                  styles.subBtn,
                  registerType === 'RESTAURANT' && styles.subBtnActive,
                  pressed && styles.pressedSoft,
                ]}
                onPress={() => {
                  setRegisterType('RESTAURANT');
                  setErrorMsg('');
                }}
              >
                <Text
                  style={[styles.subText, registerType === 'RESTAURANT' && styles.subTextActive]}
                >
                  Restoran hesabı
                </Text>
              </Pressable>
            </View>
          )}

          {mode === 'REGISTER' && registerType === 'CUSTOMER' && (
            <>
              <Text style={styles.fieldLabel}>Ad Soyad</Text>
              <TextInput
                value={fullName}
                onChangeText={setFullName}
                placeholder="Adınız ve soyadınız"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />

              <Text style={styles.fieldLabel}>Telefon (isteğe bağlı)</Text>
              <TextInput
                value={phone}
                onChangeText={setPhone}
                placeholder="+90 555 000 00 00"
                placeholderTextColor={colors.textMuted}
                keyboardType="phone-pad"
                style={styles.input}
              />
            </>
          )}

          {mode === 'REGISTER' && registerType === 'RESTAURANT' && (
            <>
              <Text style={styles.fieldLabel}>Restoran veya kafe adı</Text>
              <TextInput
                value={venueName}
                onChangeText={setVenueName}
                placeholder="Örn: Galata Fırın & Kahve"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />

              <Text style={styles.fieldLabel}>Kısa açıklama</Text>
              <TextInput
                value={venueDesc}
                onChangeText={setVenueDesc}
                placeholder="Örn: Taze kahve ve günlük mutfak"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />

              <Text style={styles.fieldLabel}>Adres</Text>
              <TextInput
                value={venueAddress}
                onChangeText={setVenueAddress}
                placeholder="İlçe / Şehir"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />

              <Text style={styles.fieldLabel}>Yetkili adı</Text>
              <TextInput
                value={fullName}
                onChangeText={setFullName}
                placeholder="İşletme yetkilisi"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </>
          )}

          <Text style={styles.fieldLabel}>E-posta</Text>
          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder="ornek@qrmasa.com"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            keyboardType="email-address"
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>Şifre</Text>
          <TextInput
            value={password}
            onChangeText={setPassword}
            placeholder="En az 6 karakter"
            placeholderTextColor={colors.textMuted}
            secureTextEntry
            style={styles.input}
          />

          {mode === 'REGISTER' && registerType === 'CUSTOMER' && (
            <View style={styles.allergySection}>
              <Text style={styles.fieldLabel}>Alerjiler (isteğe bağlı)</Text>
              <View style={styles.chipWrap}>
                {ALLERGY_OPTIONS.map((alg) => {
                  const active = selectedAllergies.includes(alg);
                  return (
                    <Pressable
                      key={alg}
                      onPress={() => toggleAllergy(alg)}
                      hitSlop={hitSlop}
                      style={({ pressed }) => [
                        styles.allergyChip,
                        active && styles.allergyChipActive,
                        pressed && styles.pressedSoft,
                      ]}
                    >
                      <Text
                        style={[styles.allergyChipText, active && styles.allergyChipTextActive]}
                      >
                        {alg}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          )}

          <Pressable
            style={({ pressed }) => [styles.rememberRow, pressed && styles.pressedSoft]}
            onPress={() => setRememberMe((v) => !v)}
          >
            <Ionicons
              name={rememberMe ? 'checkbox' : 'square-outline'}
              size={iconSize.md}
              color={rememberMe ? colors.accent : colors.textMuted}
            />
            <Text style={styles.rememberText}>Oturumumu açık tut</Text>
          </Pressable>

          {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

          <Pressable
            style={({ pressed }) => [
              styles.submitBtn,
              isLoading && styles.submitBtnDisabled,
              pressed && !isLoading && styles.pressedAccent,
            ]}
            disabled={isLoading}
            onPress={handleSubmit}
          >
            {isLoading ? (
              <ActivityIndicator color={colors.textOnAccent} />
            ) : (
              <Text style={styles.submitBtnText}>
                {mode === 'LOGIN'
                  ? 'Giriş yap'
                  : registerType === 'CUSTOMER'
                  ? 'Müşteri hesabı oluştur'
                  : 'Restoranı kaydet ve aç'}
              </Text>
            )}
          </Pressable>
        </View>

        {__DEV__ && mode === 'LOGIN' && (
          <View style={styles.helperBox}>
            <Text style={styles.helperTitle}>Tek dokunuşla hızlı giriş</Text>
            <View style={styles.helperStack}>
              {QUICK_ACCOUNTS.map((acc) => (
                <Pressable
                  key={acc.id}
                  disabled={isLoading}
                  style={({ pressed }) => [styles.quickRow, pressed && styles.pressedSoft]}
                  onPress={() => handleQuickSignIn(acc.email, acc.password)}
                >
                  <View style={styles.quickRowLeft}>
                    <Text style={styles.quickRowName}>{acc.label}</Text>
                    <Text style={styles.quickRowEmail}>{acc.email}</Text>
                  </View>
                  <View style={styles.quickRoleBadge}>
                    <Text style={styles.quickRoleText}>{acc.roleLabel}</Text>
                  </View>
                </Pressable>
              ))}
            </View>
          </View>
        )}
      </ScrollView>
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
  pressedAccent: {
    backgroundColor: colors.accentPressed,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
    backgroundColor: colors.bgCanvas,
  },
  backBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.bgSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    ...typography.title,
  },
  guestBtn: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: spacing.xs,
  },
  guestBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.accent,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
  },
  contextBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.accentSoft,
    borderLeftWidth: 3,
    borderLeftColor: colors.accent,
    padding: spacing.md,
    borderRadius: radius.sm,
    marginBottom: spacing.lg,
  },
  contextText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: colors.accentText,
    lineHeight: 19,
  },
  modeSwitch: {
    flexDirection: 'row',
    backgroundColor: colors.bgSubtle,
    borderRadius: radius.md,
    padding: spacing.xs,
    marginBottom: spacing.lg,
  },
  modeBtn: {
    flex: 1,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: radius.sm,
  },
  modeBtnActive: {
    backgroundColor: colors.bgSurface,
  },
  modeText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  modeTextActive: {
    color: colors.textPrimary,
    fontWeight: '700',
  },
  panel: {
    backgroundColor: colors.bgSurface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  autoDetectHint: {
    fontSize: 13,
    color: colors.textSecondary,
    lineHeight: 19,
    marginBottom: spacing.sm,
  },
  subSwitch: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
    marginBottom: spacing.md,
  },
  subBtn: {
    flex: 1,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  subBtnActive: {
    borderBottomColor: colors.accent,
  },
  subText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textMuted,
  },
  subTextActive: {
    color: colors.accent,
    fontWeight: '700',
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
    marginTop: spacing.sm,
    marginBottom: spacing.xs,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.bgCanvas,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    minHeight: 48,
    fontSize: 14,
    color: colors.textPrimary,
  },
  allergySection: {
    marginTop: spacing.xs,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  allergyChip: {
    paddingHorizontal: spacing.md,
    minHeight: 36,
    justifyContent: 'center',
    borderRadius: radius.pill,
    backgroundColor: colors.bgCanvas,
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
  rememberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 44,
    marginTop: spacing.md,
  },
  rememberText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  errorText: {
    color: colors.danger,
    fontSize: 13,
    fontWeight: '600',
    marginTop: spacing.sm,
  },
  submitBtn: {
    marginTop: spacing.lg,
    backgroundColor: colors.accent,
    minHeight: 50,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitBtnDisabled: {
    opacity: 0.65,
  },
  submitBtnText: {
    color: colors.textOnAccent,
    fontSize: 15,
    fontWeight: '700',
  },
  helperBox: {
    marginTop: spacing.lg,
    padding: spacing.md,
    backgroundColor: colors.bgSubtle,
    borderRadius: radius.md,
  },
  helperTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textMuted,
    marginBottom: spacing.sm,
  },
  helperStack: {
    gap: spacing.sm,
  },
  quickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.bgSurface,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: radius.sm,
    minHeight: 52,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    gap: spacing.sm,
  },
  quickRowLeft: {
    flex: 1,
  },
  quickRowName: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  quickRowEmail: {
    fontSize: 11,
    color: colors.textMuted,
    marginTop: 1,
  },
  quickRoleBadge: {
    backgroundColor: colors.accentSoft,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
  },
  quickRoleText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.accentText,
  },
});
