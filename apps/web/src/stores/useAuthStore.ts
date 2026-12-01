import { create } from "zustand";
import { persist } from "zustand/middleware";
import { api } from "../lib/api";

interface User {
  userId: number;
  username: string;
  displayName: string | null;
  email: string | null;
  permissions: string[];
}

interface AuthState {
  user: User | null;
  isAuthenticated: boolean;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
  setUser: (user: User) => void;
  clearAuth: () => void;
}

// Migrate legacy datax-auth to datazen-auth if present (stripping any legacy tokens)
if (typeof window !== "undefined") {
  localStorage.removeItem("datax-auth");
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      isAuthenticated: false,

      login: async (username: string, password: string) => {
        const res = await api.post("/api/auth/login", { username, password });
        const data = res.data;
        set({
          user: {
            userId: data.userId,
            username: data.username,
            displayName: data.displayName,
            email: data.email,
            permissions: data.permissions,
          },
          isAuthenticated: true,
        });
      },

      logout: async () => {
        try {
          await api.post("/api/auth/logout");
        } catch {
          // ignore
        }
        get().clearAuth();
      },

      refresh: async () => {
        const res = await api.post("/api/auth/refresh", {});
        const data = res.data;
        set({
          user: {
            userId: data.userId,
            username: data.username,
            displayName: data.displayName,
            email: data.email,
            permissions: data.permissions,
          },
          isAuthenticated: true,
        });
      },

      setUser: (user: User) => set({ user }),

      clearAuth: () => {
        set({
          user: null,
          isAuthenticated: false,
        });
      },
    }),
    {
      name: "datazen-auth",
      partialize: (state) => ({
        user: state.user,
        isAuthenticated: state.isAuthenticated,
      }),
    }
  )
);
