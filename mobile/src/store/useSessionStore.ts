import { create } from 'zustand';
import { BillSummary, CafeTable, Category, Product, TableSession, Venue } from '../types';
import { apiRequest } from '../services/api';
import { useCartStore } from './useCartStore';
import { useChatStore } from './useChatStore';

interface SessionState {
  session: TableSession | null;
  venue: Venue | null;
  table: CafeTable | null;
  categories: Category[];
  products: Product[];
  popularProducts: Product[];
  billSummary: BillSummary | null;
  isLoadingMenu: boolean;
  isLoadingBill: boolean;
  browseVenue: (venue: Venue) => Promise<void>;
  enterWithQr: (qrPayload: string) => Promise<void>;
  enterWithTable: (venueId: number, tableId: number) => Promise<void>;
  enterWithShareCode: (shareCode: string) => Promise<void>;
  fetchMenu: (venueId?: number) => Promise<void>;
  fetchBillAndOrders: (silent?: boolean) => Promise<void>;
  setBillSummary: (bill: BillSummary) => void;
  leaveTable: () => Promise<void>;
}

export const useSessionStore = create<SessionState>((set, get) => ({
  session: null,
  venue: null,
  table: null,
  categories: [],
  products: [],
  popularProducts: [],
  billSummary: null,
  isLoadingMenu: false,
  isLoadingBill: false,

  browseVenue: async (venue) => {
    const prevVenueId = get().venue?.id;
    const prevToken = get().session?.sessionToken;

    if (!prevVenueId || prevVenueId !== venue.id) {
      if (prevVenueId && prevVenueId !== venue.id) {
        useCartStore.getState().clearCart();
      }
      useChatStore.getState().resetChat(venue.name);
    }

    if (prevToken) {
      apiRequest('/api/venues/leave', {
        method: 'POST',
        body: { sessionToken: prevToken },
      }).catch(() => {});
    }

    set({
      venue,
      table: null,
      session: null,
      billSummary: null,
    });

    await get().fetchMenu(venue.id);
  },

  enterWithQr: async (qrPayload) => {
    const prevVenueId = get().venue?.id;
    const res = await apiRequest<{
      session: TableSession;
      venue: Venue;
      table: CafeTable;
    }>('/api/venues/enter', {
      method: 'POST',
      body: { qrPayload },
    });

    if (!prevVenueId || prevVenueId !== res.venue.id) {
      if (prevVenueId && prevVenueId !== res.venue.id) {
        useCartStore.getState().clearCart();
      }
      useChatStore.getState().resetChat(res.venue.name);
    }

    set({
      session: res.session,
      venue: res.venue,
      table: res.table,
    });

    await Promise.all([get().fetchMenu(res.venue.id), get().fetchBillAndOrders()]);
  },

  enterWithShareCode: async (shareCode) => {
    const prevVenueId = get().venue?.id;
    const res = await apiRequest<{
      session: TableSession;
      venue: Venue;
      table: CafeTable;
    }>('/api/venues/enter', {
      method: 'POST',
      body: { shareCode: shareCode.trim().toUpperCase() },
    });

    if (!prevVenueId || prevVenueId !== res.venue.id) {
      if (prevVenueId && prevVenueId !== res.venue.id) {
        useCartStore.getState().clearCart();
      }
      useChatStore.getState().resetChat(res.venue.name);
    }

    set({
      session: res.session,
      venue: res.venue,
      table: res.table,
    });

    await Promise.all([get().fetchMenu(res.venue.id), get().fetchBillAndOrders()]);
  },

  enterWithTable: async (venueId, tableId) => {
    const prevVenueId = get().venue?.id;
    const res = await apiRequest<{
      session: TableSession;
      venue: Venue;
      table: CafeTable;
    }>('/api/venues/enter', {
      method: 'POST',
      body: { venueId, tableId },
    });

    if (!prevVenueId || prevVenueId !== res.venue.id) {
      if (prevVenueId && prevVenueId !== res.venue.id) {
        useCartStore.getState().clearCart();
      }
      useChatStore.getState().resetChat(res.venue.name);
    }

    set({
      session: res.session,
      venue: res.venue,
      table: res.table,
    });

    await Promise.all([get().fetchMenu(res.venue.id), get().fetchBillAndOrders()]);
  },

  fetchMenu: async (venueIdParam) => {
    const venueId = venueIdParam || get().venue?.id;
    if (!venueId) return;
    set({ isLoadingMenu: true });
    try {
      const res = await apiRequest<{
        categories: Category[];
        products: Product[];
        popularProducts: Product[];
      }>(`/api/venues/${venueId}/menu`);

      set({
        categories: res.categories,
        products: res.products,
        popularProducts: res.popularProducts,
        isLoadingMenu: false,
      });
    } catch (err) {
      set({ isLoadingMenu: false });
      throw err;
    }
  },

  fetchBillAndOrders: async (silent = false) => {
    const token = get().session?.sessionToken;
    if (!token) return;
    if (!silent) {
      set({ isLoadingBill: true });
    }
    try {
      const bill = await apiRequest<BillSummary>(`/api/orders/session/${token}`);
      if (get().session?.sessionToken !== token) return;
      set({ billSummary: bill, isLoadingBill: false });
    } catch {
      if (!silent) {
        set({ isLoadingBill: false });
      }
    }
  },

  setBillSummary: (bill) => set({ billSummary: bill }),

  leaveTable: async () => {
    const prevToken = get().session?.sessionToken;
    useCartStore.getState().clearCart();
    useChatStore.getState().resetChat();
    set({
      session: null,
      venue: null,
      table: null,
      categories: [],
      products: [],
      popularProducts: [],
      billSummary: null,
    });

    if (prevToken) {
      try {
        await apiRequest('/api/venues/leave', {
          method: 'POST',
          body: { sessionToken: prevToken },
        });
      } catch {
        // ignore transient network errors on leave
      }
    }
  },
}));
