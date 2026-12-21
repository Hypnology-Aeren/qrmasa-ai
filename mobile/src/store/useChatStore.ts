import { create } from 'zustand';
import { AIRecommendationItem, ChatMessage } from '../types';
import { apiRequest } from '../services/api';

interface ChatState {
  messages: ChatMessage[];
  isSending: boolean;
  sendMessage: (params: {
    venueId: number;
    message: string;
    allergies: string[];
    dislikedIngredients: string[];
  }) => Promise<void>;
  resetChat: (venueName?: string) => void;
}

function createWelcomeMessage(venueName = 'Anadolu Bistro & Roastery'): ChatMessage {
  return {
    id: 'welcome-msg',
    sender: 'ai',
    text: `Merhaba. ${venueName} menüsünden damak tadınıza, beslenme tercihlerinize veya alerjilerinize uygun tabakları birlikte seçebiliriz.\n\nÖrneğin: "Acısız, tavuklu ve doyurucu bir tabak arıyorum."`,
    timestamp: new Date().toISOString(),
  };
}

export const useChatStore = create<ChatState>((set) => ({
  messages: [createWelcomeMessage()],
  isSending: false,

  sendMessage: async ({ venueId, message, allergies, dislikedIngredients }) => {
    const trimmed = message.trim();
    if (!trimmed) return;

    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      sender: 'user',
      text: trimmed,
      timestamp: new Date().toISOString(),
    };

    set((state) => ({
      messages: [...state.messages, userMsg],
      isSending: true,
    }));

    try {
      const res = await apiRequest<{
        provider: string;
        reply: string;
        recommendations: AIRecommendationItem[];
      }>('/api/ai/chat', {
        method: 'POST',
        body: {
          venueId,
          message: trimmed,
          allergies,
          dislikedIngredients,
        },
      });

      const aiMsg: ChatMessage = {
        id: `a_${Date.now()}`,
        sender: 'ai',
        text: res.reply,
        timestamp: new Date().toISOString(),
        recommendations: res.recommendations,
        provider: res.provider,
      };

      set((state) => ({
        messages: [...state.messages, aiMsg],
        isSending: false,
      }));
    } catch (err: any) {
      const errMsg: ChatMessage = {
        id: `e_${Date.now()}`,
        sender: 'ai',
        text: err.message || 'Şu anda yapay zeka servisine ulaşılamıyor. Lütfen tekrar deneyin.',
        timestamp: new Date().toISOString(),
      };
      set((state) => ({
        messages: [...state.messages, errMsg],
        isSending: false,
      }));
    }
  },

  resetChat: (venueName) => {
    set({ messages: [createWelcomeMessage(venueName)], isSending: false });
  },
}));
