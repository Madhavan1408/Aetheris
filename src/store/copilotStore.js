import { create } from 'zustand';
import api from '../api/axios';

export const useCopilotStore = create((set, get) => ({
  isOpen: false,
  activePatientId: null,
  messages: [],
  isStreaming: false,
  conversationId: null,
  error: null,

  openForPatient: async (patientId) => {
    set({
      isOpen: true,
      activePatientId: patientId,
      messages: [],
      error: null
    });
    await get().loadHistory(patientId);
  },

  openGeneral: async () => {
    set({
      isOpen: true,
      activePatientId: null,
      messages: [],
      error: null
    });
    await get().loadHistory(null);
  },

  closePanel: () => {
    set({ isOpen: false });
  },

  loadHistory: async (patientId) => {
    try {
      const url = patientId 
        ? `/ai/chat/history?patient_id=${patientId}`
        : '/ai/chat/history';
        
      const response = await api.get(url);
      const { conversation_id, messages } = response.data;
      
      const formattedMessages = messages.map(m => ({
        role: m.role,
        content: m.content,
        created_at: m.created_at
      }));

      set({
        conversationId: conversation_id,
        messages: formattedMessages
      });
    } catch (e) {
      console.error("Load copilot history failed", e);
    }
  },

  sendMessage: async (text) => {
    const { activePatientId, conversationId, messages } = get();
    const token = localStorage.getItem('nexus_token');
    const baseURL = import.meta.env.VITE_API_URL || 'http://localhost:8000';

    // 1. Append User Message
    const userMsg = {
      role: 'user',
      content: text,
      created_at: new Date().toISOString()
    };
    
    set({
      messages: [...messages, userMsg],
      isStreaming: true,
      error: null
    });

    try {
      // 2. Open POST SSE ReadableStream (Modern fetch pattern)
      const response = await fetch(`${baseURL}/ai/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': token ? `Bearer ${token}` : ''
        },
        body: JSON.stringify({
          message: text,
          patient_id: activePatientId,
          conversation_id: conversationId
        })
      });

      if (!response.ok) {
        throw new Error(`Server returned status ${response.status}`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      
      // Append initial assistant placeholder message
      const assistantMsgIdx = get().messages.length;
      set(state => ({
        messages: [
          ...state.messages,
          {
            role: 'assistant',
            content: '',
            created_at: new Date().toISOString()
          }
        ]
      }));

      let accumulated = '';
      
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        
        const chunk = decoder.decode(value, { stream: true });
        // Split chunk by SSE lines (data: ...)
        const lines = chunk.split('\n');
        
        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const dataStr = line.replace('data: ', '').trim();
            
            if (dataStr === '[DONE]') {
              continue;
            }
            
            try {
              const dataObj = JSON.parse(dataStr);
              if (dataObj.token) {
                accumulated += dataObj.token;
                
                // Update assistant message content in state
                set(state => {
                  const updatedMessages = [...state.messages];
                  if (updatedMessages[assistantMsgIdx]) {
                    updatedMessages[assistantMsgIdx] = {
                      ...updatedMessages[assistantMsgIdx],
                      content: accumulated
                    };
                  }
                  return {
                    messages: updatedMessages,
                    conversationId: dataObj.conversation_id || state.conversationId
                  };
                });
              }
            } catch (err) {
              // Ignore parse errors from partial lines
            }
          }
        }
      }
      
      set({ isStreaming: false });

    } catch (err) {
      console.error("SSE stream reading failed", err);
      set({
        isStreaming: false,
        error: "AI Assistant is currently offline. Retrying..."
      });
      
      // Fallback: Append static warning error response after 1.5s
      setTimeout(() => {
        set(state => ({
          error: null,
          messages: [
            ...state.messages,
            {
              role: 'assistant',
              content: "🔴 URGENT: Connection disrupted. CareSync is temporarily disconnected. Check network configuration and retry. [LOW - VERIFY WITH ATTENDING]",
              created_at: new Date().toISOString()
            }
          ]
        }));
      }, 1500);
    }
  },

  clearHistory: () => {
    set({
      messages: [],
      conversationId: null,
      error: null
    });
  }
}));
