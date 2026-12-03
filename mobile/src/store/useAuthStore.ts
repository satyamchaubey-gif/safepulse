import { create } from 'zustand';
import { safeStorage } from '../utils/storage';
import { registerDevice } from '../services/device.service';

interface User {
  id: string;
  email: string;
  role: 'USER' | 'GUARDIAN' | 'CHILD' | 'ADMIN';
}

interface AuthState {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  setAuth: (user: User | null) => Promise<void>;
  logout: () => Promise<void>;
  checkAuth: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  isAuthenticated: false,
  isLoading: true,

  setAuth: async (user) => {
    if (user) {
      await safeStorage.setItem('user', JSON.stringify(user));
      try {
        await registerDevice(user.id);
      } catch (e) {
        console.log('Automatic device registration skipped or failed');
      }
    } else {
      await safeStorage.deleteItem('user');
    }
    set({ user, isAuthenticated: !!user, isLoading: false });
  },

  logout: async () => {
    await safeStorage.deleteItem('accessToken');
    await safeStorage.deleteItem('refreshToken');
    await safeStorage.deleteItem('user');
    set({ user: null, isAuthenticated: false, isLoading: false });
  },

  checkAuth: async () => {
    try {
      const userJson = await safeStorage.getItem('user');
      const token = await safeStorage.getItem('accessToken');
      if (userJson && token) {
        const user = JSON.parse(userJson);
        set({ user, isAuthenticated: true, isLoading: false });
        try {
          await registerDevice(user.id);
        } catch (e) {
          // ignore
        }
      } else {
        set({ user: null, isAuthenticated: false, isLoading: false });
      }
    } catch {
      set({ user: null, isAuthenticated: false, isLoading: false });
    }
  },
}));
