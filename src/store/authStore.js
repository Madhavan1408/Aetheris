import { create } from 'zustand';
import axios from 'axios';

// We import api dynamically to avoid circular imports during creation
const getApi = () => {
  return import('../api/axios').then((module) => module.default);
};

export const useAuthStore = create((set, get) => ({
  user: null,
  token: null,
  role: null,
  isAuthenticated: false,
  isLoading: true,

  loadFromStorage: () => {
    try {
      const storedToken = localStorage.getItem('nexus_token');
      const storedUser = localStorage.getItem('nexus_user');
      
      if (storedToken && storedUser) {
        const parsedUser = JSON.parse(storedUser);
        set({
          token: storedToken,
          user: parsedUser,
          role: parsedUser.role,
          isAuthenticated: true,
          isLoading: false
        });
      } else {
        set({ isLoading: false });
      }
    } catch (e) {
      console.error("Error loading session from localStorage", e);
      set({ isLoading: false });
    }
  },

  login: async (username, password, rememberMe = false) => {
    const api = await getApi();
    try {
      const response = await api.post('/auth/login', { username, password });
      const { access_token, user } = response.data;
      
      set({
        token: access_token,
        user,
        role: user.role,
        isAuthenticated: true,
      });

      if (rememberMe) {
        localStorage.setItem('nexus_token', access_token);
        localStorage.setItem('nexus_user', JSON.stringify(user));
      } else {
        localStorage.removeItem('nexus_token');
        localStorage.removeItem('nexus_user');
      }
      return user;
    } catch (error) {
      throw error.response?.data || new Error("Connection failed");
    }
  },

  refreshToken: async () => {
    // We bypass api interceptors to avoid loops, using raw axios for refresh
    const baseURL = import.meta.env.VITE_API_URL || 'http://localhost:8000';
    try {
      const response = await axios.post(`${baseURL}/auth/refresh`, {}, { withCredentials: true });
      const { access_token, user } = response.data;

      set({
        token: access_token,
        user,
        role: user.role,
        isAuthenticated: true,
      });

      // Update localStorage if it was already set
      if (localStorage.getItem('nexus_token')) {
        localStorage.setItem('nexus_token', access_token);
        localStorage.setItem('nexus_user', JSON.stringify(user));
      }
      return access_token;
    } catch (error) {
      get().logout();
      throw error;
    }
  },

  logout: async () => {
    const baseURL = import.meta.env.VITE_API_URL || 'http://localhost:8000';
    try {
      // Call logout endpoint to clear backend cookies
      const csrfCookie = document.cookie
        .split('; ')
        .find((row) => row.startsWith('csrf_token='))
        ?.split('=')[1];

      await axios.post(`${baseURL}/auth/logout`, {}, {
        withCredentials: true,
        headers: csrfCookie ? { 'X-CSRF-Token': csrfCookie } : {}
      });
    } catch (e) {
      console.warn("Backend logout cookie clearance failed", e);
    }
    
    // Clear frontend store states and localStorage
    localStorage.removeItem('nexus_token');
    localStorage.removeItem('nexus_user');
    
    set({
      user: null,
      token: null,
      role: null,
      isAuthenticated: false,
    });
  },

  verifySession: async () => {
    const api = await getApi();
    try {
      const response = await api.get('/auth/me');
      set({
        user: response.data,
        role: response.data.role,
        isAuthenticated: true,
        isLoading: false
      });
    } catch (error) {
      // If verify fails, clear states
      localStorage.removeItem('nexus_token');
      localStorage.removeItem('nexus_user');
      set({
        user: null,
        token: null,
        role: null,
        isAuthenticated: false,
        isLoading: false
      });
    }
  }
}));
