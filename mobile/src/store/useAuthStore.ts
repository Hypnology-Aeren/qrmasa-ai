import { create } from 'zustand';
import { SavedCard, User, UserRole } from '../types';
import { apiRequest, loadSavedApiBaseUrl, setApiAuthToken } from '../services/api';
import { deleteSecureItem, getSecureItem, setSecureItem } from '../utils/secureStorage';
import { useCartStore } from './useCartStore';
import { useSessionStore } from './useSessionStore';
import { useChatStore } from './useChatStore';

const LEGACY_TOKEN_KEY = 'qrmasa_jwt_token';
const TOKEN_KEY = 'qrmasa_auth_token_v2';
const REMEMBER_KEY = 'qrmasa_remember_me_v2';

interface AuthOptions {
  expectedRole?: UserRole;
  rememberMe?: boolean;
}

interface AuthState {
  user: User | null;
  token: string | null;
  savedCards: SavedCard[];
  favoriteIds: number[];
  isHydrated: boolean;
  isLoading: boolean;
  guestAllergies: string[];
  guestDislikes: string[];
  hydrate: () => Promise<void>;
  login: (email: string, password: string, options?: AuthOptions) => Promise<User>;
  register: (
    payload: {
      fullName: string;
      email: string;
      password: string;
      phone?: string;
      allergies?: string[];
    },
    options?: AuthOptions
  ) => Promise<User>;
  registerRestaurant: (
    payload: {
      venueName: string;
      description?: string;
      address?: string;
      phone?: string;
      fullName?: string;
      email: string;
      password: string;
    },
    options?: AuthOptions
  ) => Promise<User>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  updateDietaryPreferences: (allergies: string[], dislikes: string[]) => Promise<void>;
  deleteCard: (cardId: number) => Promise<void>;
  fetchFavorites: () => Promise<void>;
  toggleFavorite: (productId: number) => Promise<boolean>;
}

async function persistSessionIfRequested(token: string, rememberMe?: boolean) {
  if (rememberMe) {
    await setSecureItem(TOKEN_KEY, token);
    await setSecureItem(REMEMBER_KEY, 'true');
  } else {
    await deleteSecureItem(TOKEN_KEY);
    await deleteSecureItem(REMEMBER_KEY);
  }
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  token: null,
  savedCards: [],
  favoriteIds: [],
  isHydrated: false,
  isLoading: false,
  guestAllergies: [],
  guestDislikes: [],

  hydrate: async () => {
    try {
      await loadSavedApiBaseUrl();
      await deleteSecureItem(LEGACY_TOKEN_KEY);
      const rememberFlag = await getSecureItem(REMEMBER_KEY);
      const storedToken = rememberFlag === 'true' ? await getSecureItem(TOKEN_KEY) : null;

      if (storedToken) {
        setApiAuthToken(storedToken);
        const me = await apiRequest<{ user: User; savedCards: SavedCard[]; favoriteIds?: number[] }>('/api/auth/me', {
          token: storedToken,
        });
        set({
          token: storedToken,
          user: me.user,
          savedCards: me.savedCards || [],
          favoriteIds: me.favoriteIds || [],
          isHydrated: true,
        });
        return;
      }

      await deleteSecureItem(TOKEN_KEY);
    } catch {
      await deleteSecureItem(TOKEN_KEY);
      await deleteSecureItem(REMEMBER_KEY);
      setApiAuthToken(null);
    }
    set({ isHydrated: true });
  },

  login: async (email, password, options) => {
    set({ isLoading: true });
    try {
      const res = await apiRequest<{ token: string; user: User }>('/api/auth/login', {
        method: 'POST',
        body: {
          email,
          password,
          expectedRole: options?.expectedRole,
        },
      });
      await persistSessionIfRequested(res.token, options?.rememberMe);
      setApiAuthToken(res.token);
      set({ token: res.token, user: res.user, isLoading: false });
      await get().refreshProfile();
      return res.user;
    } catch (err) {
      set({ isLoading: false });
      throw err;
    }
  },

  register: async (payload, options) => {
    set({ isLoading: true });
    try {
      const res = await apiRequest<{ token: string; user: User }>('/api/auth/register', {
        method: 'POST',
        body: payload,
      });
      await persistSessionIfRequested(res.token, options?.rememberMe);
      setApiAuthToken(res.token);
      set({ token: res.token, user: res.user, savedCards: [], isLoading: false });
      return res.user;
    } catch (err) {
      set({ isLoading: false });
      throw err;
    }
  },

  registerRestaurant: async (payload, options) => {
    set({ isLoading: true });
    try {
      const res = await apiRequest<{ token: string; user: User }>('/api/auth/register-restaurant', {
        method: 'POST',
        body: payload,
      });
      await persistSessionIfRequested(res.token, options?.rememberMe);
      setApiAuthToken(res.token);
      set({ token: res.token, user: res.user, savedCards: [], isLoading: false });
      return res.user;
    } catch (err) {
      set({ isLoading: false });
      throw err;
    }
  },

  logout: async () => {
    await deleteSecureItem(LEGACY_TOKEN_KEY);
    await deleteSecureItem(TOKEN_KEY);
    await deleteSecureItem(REMEMBER_KEY);
    setApiAuthToken(null);
    useCartStore.getState().clearCart();
    useSessionStore.getState().leaveTable().catch(() => {});
    useChatStore.getState().resetChat();
    set({ user: null, token: null, savedCards: [], favoriteIds: [] });
  },

  refreshProfile: async () => {
    if (!get().token) return;
    try {
      const me = await apiRequest<{ user: User; savedCards: SavedCard[]; favoriteIds?: number[] }>('/api/auth/me');
      set({ user: me.user, savedCards: me.savedCards || [], favoriteIds: me.favoriteIds || [] });
    } catch {
      // ignore transient error
    }
  },

  updateDietaryPreferences: async (allergies, dislikes) => {
    const currentUser = get().user;
    if (!currentUser) {
      set({ guestAllergies: allergies, guestDislikes: dislikes });
      return;
    }
    const res = await apiRequest<{ user: User }>('/api/auth/preferences', {
      method: 'PUT',
      body: { allergies, dislikedIngredients: dislikes },
    });
    set({ user: res.user });
  },

  deleteCard: async (cardId) => {
    await apiRequest(`/api/auth/cards/${cardId}`, { method: 'DELETE' });
    set((state) => ({
      savedCards: state.savedCards.filter((c) => c.id !== cardId),
    }));
  },

  fetchFavorites: async () => {
    if (!get().token) {
      set({ favoriteIds: [] });
      return;
    }
    try {
      const res = await apiRequest<{ favoriteIds: number[] }>('/api/auth/favorites');
      set({ favoriteIds: res.favoriteIds || [] });
    } catch {
      // ignore transient error
    }
  },

  toggleFavorite: async (productId) => {
    const res = await apiRequest<{ favorited: boolean; favoriteIds: number[] }>(
      `/api/auth/favorites/${productId}/toggle`,
      { method: 'POST' }
    );
    set({ favoriteIds: res.favoriteIds || [] });
    return Boolean(res.favorited);
  },
}));
