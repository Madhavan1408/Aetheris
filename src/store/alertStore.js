import { create } from 'zustand';
import api from '../api/axios';

// Audio chime using Web Audio API
export const playAlertChime = () => {
  try {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    const ctx = new AudioContext();
    
    // Resume audio context if suspended (browser security policies)
    if (ctx.state === 'suspended') {
      ctx.resume();
    }
    
    const playTone = (freq, startTime, duration) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, startTime);
      
      gain.gain.setValueAtTime(0.05, startTime);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
      
      osc.connect(gain);
      gain.connect(ctx.destination);
      
      osc.start(startTime);
      osc.stop(startTime + duration);
    };

    const now = ctx.currentTime;
    // Play dual electronic alert chime (C5 -> G5)
    playTone(523.25, now, 0.15); 
    playTone(783.99, now + 0.12, 0.35);
  } catch (err) {
    console.warn("Auditory alert chime blocked or unsupported:", err);
  }
};

export const useAlertStore = create((set, get) => ({
  alerts: [],
  unreadAlertCount: 0,
  isSidebarOpen: false,

  toggleSidebar: () => {
    set(state => {
      const nextOpen = !state.isSidebarOpen;
      return {
        isSidebarOpen: nextOpen,
        unreadAlertCount: nextOpen ? 0 : state.unreadAlertCount // reset count when opened
      };
    });
  },

  fetchActiveAlerts: async () => {
    try {
      const response = await api.get('/monitor/alerts/active');
      set({
        alerts: response.data,
        unreadAlertCount: response.data.length
      });
    } catch (e) {
      console.error("Fetch active alerts failed", e);
    }
  },

  addAlert: (alert) => {
    set(state => {
      // Avoid duplicate alert cards in feed
      if (state.alerts.some(a => a.id === alert.id)) return {};
      
      const isCritical = alert.risk_score_at_generation >= 80 || alert.vitals_snapshot?.news2_score >= 7;
      
      if (isCritical) {
        playAlertChime();
      }
      
      return {
        alerts: [alert, ...state.alerts],
        unreadAlertCount: state.isSidebarOpen ? 0 : state.unreadAlertCount + 1
      };
    });
  },

  acknowledgeAlert: async (id) => {
    try {
      await api.post(`/monitor/alerts/${id}/acknowledge`);
      set(state => {
        const nextAlerts = state.alerts.filter(a => a.id !== id);
        return {
          alerts: nextAlerts,
          unreadAlertCount: Math.max(0, state.unreadAlertCount - 1)
        };
      });
    } catch (e) {
      console.error("Acknowledge alert failed", e);
    }
  },

  clearAlerts: () => {
    set({ alerts: [], unreadAlertCount: 0 });
  }
}));
