import { create } from 'zustand';
import { CartItem, Product, ProductExtra } from '../types';

interface CartState {
  items: CartItem[];
  orderNote: string;
  addItem: (params: {
    product: Product;
    quantity: number;
    removedIngredients: string[];
    addedExtras: ProductExtra[];
    itemNote: string;
  }) => void;
  updateQuantity: (cartItemId: string, delta: number) => void;
  removeItem: (cartItemId: string) => void;
  setOrderNote: (note: string) => void;
  clearCart: () => void;
  getTotalCount: () => number;
  getTotalAmount: () => number;
}

function buildSignature(
  productId: number,
  removed: string[],
  extras: ProductExtra[],
  note: string
): string {
  const r = [...removed].sort().join('|');
  const e = extras
    .map((x) => x.id)
    .sort()
    .join('|');
  return `${productId}__${r}__${e}__${note.trim()}`;
}

export const useCartStore = create<CartState>((set, get) => ({
  items: [],
  orderNote: '',

  addItem: ({ product, quantity, removedIngredients, addedExtras, itemNote }) => {
    const extrasSum = addedExtras.reduce((acc, ext) => acc + Number(ext.price || 0), 0);
    const unitPrice = Math.round((product.price + extrasSum) * 100) / 100;
    const sig = buildSignature(product.id, removedIngredients, addedExtras, itemNote);

    set((state) => {
      const existingIdx = state.items.findIndex((i) => i.cartItemId === sig);
      if (existingIdx >= 0) {
        const updated = [...state.items];
        const newQty = updated[existingIdx].quantity + quantity;
        updated[existingIdx] = {
          ...updated[existingIdx],
          quantity: newQty,
          lineTotal: Math.round(unitPrice * newQty * 100) / 100,
        };
        return { items: updated };
      }

      const newItem: CartItem = {
        cartItemId: sig,
        product,
        quantity,
        removedIngredients,
        addedExtras,
        itemNote: itemNote.trim(),
        unitPrice,
        lineTotal: Math.round(unitPrice * quantity * 100) / 100,
      };
      return { items: [...state.items, newItem] };
    });
  },

  updateQuantity: (cartItemId, delta) => {
    set((state) => {
      const updated = state.items
        .map((item) => {
          if (item.cartItemId !== cartItemId) return item;
          const nextQty = item.quantity + delta;
          if (nextQty <= 0) return null;
          return {
            ...item,
            quantity: nextQty,
            lineTotal: Math.round(item.unitPrice * nextQty * 100) / 100,
          };
        })
        .filter(Boolean) as CartItem[];
      return { items: updated };
    });
  },

  removeItem: (cartItemId) => {
    set((state) => ({
      items: state.items.filter((i) => i.cartItemId !== cartItemId),
    }));
  },

  setOrderNote: (note) => set({ orderNote: note }),

  clearCart: () => set({ items: [], orderNote: '' }),

  getTotalCount: () => get().items.reduce((acc, item) => acc + item.quantity, 0),

  getTotalAmount: () =>
    Math.round(get().items.reduce((acc, item) => acc + item.lineTotal, 0) * 100) / 100,
}));
