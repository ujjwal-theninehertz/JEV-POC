import { create } from 'zustand';

export type Theme = 'light' | 'dark';

const useThemeStore = create<{ theme: Theme; toggle: () => void }>((set) => ({
  theme: document.documentElement.classList.contains('dark') ? 'dark' : 'light',
  toggle: () =>
    set((s) => {
      const theme: Theme = s.theme === 'dark' ? 'light' : 'dark';
      document.documentElement.classList.toggle('dark', theme === 'dark');
      try {
        localStorage.setItem('jev-theme', theme);
      } catch {
        // storage unavailable: theme still switches for this session
      }
      return { theme };
    }),
}));

export function useTheme() {
  return useThemeStore();
}
