import { create } from 'zustand';

export type DialogScope = 'root' | 'cart' | 'productModal' | 'tableModal' | 'qrModal';
export type DialogVariant = 'success' | 'error' | 'warning' | 'info' | 'cash';

export interface DialogConfig {
  scope?: DialogScope;
  variant?: DialogVariant;
  title: string;
  lines: string[];
  highlightText?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  confirmTone?: 'default' | 'danger';
  onConfirm?: () => void | Promise<void>;
  onCancel?: () => void;
}

interface DialogState {
  dialog: DialogConfig | null;
  isSubmitting: boolean;
  showDialog: (config: DialogConfig) => void;
  hideDialog: () => void;
  setSubmitting: (v: boolean) => void;
}

export const useDialogStore = create<DialogState>((set) => ({
  dialog: null,
  isSubmitting: false,
  showDialog: (config) => set({ dialog: config, isSubmitting: false }),
  hideDialog: () => set({ dialog: null, isSubmitting: false }),
  setSubmitting: (v) => set({ isSubmitting: v }),
}));

export function showAppDialog(config: DialogConfig): void {
  useDialogStore.getState().showDialog(config);
}

export function showErrorDialog(
  title: string,
  message: string | string[],
  scope: DialogScope = 'root'
): void {
  const lines = Array.isArray(message)
    ? message.filter(Boolean)
    : [message || 'İşlem sırasında bir hata oluştu.'];
  useDialogStore.getState().showDialog({
    scope,
    variant: 'error',
    title,
    lines,
    confirmLabel: 'Tamam',
  });
}
