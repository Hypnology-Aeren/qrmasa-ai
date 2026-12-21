import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

const memoryFallback: Record<string, string> = {};

export async function setSecureItem(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') {
    try {
      window.localStorage.setItem(key, value);
      return;
    } catch {
      memoryFallback[key] = value;
      return;
    }
  }
  await SecureStore.setItemAsync(key, value);
}

export async function getSecureItem(key: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return memoryFallback[key] || null;
    }
  }
  return SecureStore.getItemAsync(key);
}

export async function deleteSecureItem(key: string): Promise<void> {
  if (Platform.OS === 'web') {
    try {
      window.localStorage.removeItem(key);
      return;
    } catch {
      delete memoryFallback[key];
      return;
    }
  }
  await SecureStore.deleteItemAsync(key);
}
