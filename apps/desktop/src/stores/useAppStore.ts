import { create } from "zustand";
import { persist } from "zustand/middleware";
import { services } from "@/services";
import { loadPreview } from "@/services/mock/storage";
import type {
  AppSettings,
  BackendConnectionState,
  ConfirmationRequest,
  CustomRule,
  Device,
  DiagnosticsData,
  FilterCategory,
  PageId,
  ProtectionData,
  Schedule,
  SecurityConfig,
  ToastMessage,
  UpdateState,
} from "@/types";

interface AppState {
  currentPage: PageId;
  sidebarCollapsed: boolean;
  backendStatus: BackendConnectionState;
  settings: AppSettings;
  protection: ProtectionData | null;
  devices: Device[];
  categories: FilterCategory[];
  rules: CustomRule[];
  schedules: Schedule[];
  security: SecurityConfig | null;
  updates: UpdateState | null;
  diagnostics: DiagnosticsData | null;
  toasts: ToastMessage[];
  confirmations: ConfirmationRequest[];

  setPage: (page: PageId) => void;
  toggleSidebar: () => void;
  setBackendStatus: (status: BackendConnectionState) => void;
  setSettings: (settings: AppSettings) => void;
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  resetSettings: () => Promise<void>;
  setProtection: (protection: ProtectionData) => void;
  setDevices: (devices: Device[]) => void;
  setCategories: (categories: FilterCategory[]) => void;
  setRules: (rules: CustomRule[]) => void;
  setSchedules: (schedules: Schedule[]) => void;
  setSecurity: (security: SecurityConfig) => void;
  setUpdates: (updates: UpdateState) => void;
  setDiagnostics: (diagnostics: DiagnosticsData) => void;
  addToast: (toast: Omit<ToastMessage, "id">) => string;
  dismissToast: (id: string) => void;
  requestConfirmation: (request: Omit<ConfirmationRequest, "id">) => void;
  resolveConfirmation: (id: string, confirmed: boolean) => void;
}

const preview = loadPreview();

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      currentPage: "dashboard",
      sidebarCollapsed: false,
      backendStatus: "connecting",
      settings: preview.settings,
      protection: preview.protection,
      devices: [],
      categories: [],
      rules: [],
      schedules: [],
      security: null,
      updates: null,
      diagnostics: null,
      toasts: [],
      confirmations: [],

      setPage: (page) => set({ currentPage: page }),
      toggleSidebar: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
      setBackendStatus: (backendStatus) => set({ backendStatus }),

      setSettings: (settings) => set({ settings }),
      updateSettings: async (patch) => {
        const settings = await services.settings.update(patch);
        set({ settings });
      },
      resetSettings: async () => {
        const settings = await services.settings.reset();
        set({ settings });
      },

      setProtection: (protection) => set({ protection }),
      setDevices: (devices) => set({ devices }),
      setCategories: (categories) => set({ categories }),
      setRules: (rules) => set({ rules }),
      setSchedules: (schedules) => set({ schedules }),
      setSecurity: (security) => set({ security }),
      setUpdates: (updates) => set({ updates }),
      setDiagnostics: (diagnostics) => set({ diagnostics }),

      addToast: (toast) => {
        const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        set((state) => ({ toasts: [...state.toasts, { ...toast, id }] }));
        return id;
      },
      dismissToast: (id) =>
        set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) })),

      requestConfirmation: (request) => {
        const id = `confirm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        set((state) => ({ confirmations: [...state.confirmations, { ...request, id }] }));
      },
      resolveConfirmation: (id, confirmed) => {
        const request = get().confirmations.find((item) => item.id === id);
        set((state) => ({ confirmations: state.confirmations.filter((item) => item.id !== id) }));
        if (confirmed && request) request.onConfirm();
      },
    }),
    {
      name: "inferno.ui.v1",
      partialize: (state) => ({
        currentPage: state.currentPage,
        sidebarCollapsed: state.sidebarCollapsed,
      }),
    },
  ),
);
