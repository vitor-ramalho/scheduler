"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

/** Remarcar: the modal opens in edit mode for this appointment. */
export interface EditingAppointment {
  id: string;
  client: { id?: string; name: string; phone: string; identifier?: string };
  professionalId: string;
  startDate: string;
  endDate: string;
}

interface NewAppointmentState {
  open: boolean;
  editing?: EditingAppointment;
  initialStart?: string;
  initialProfessionalId?: string;
}

interface UiState {
  sidebarCollapsed: boolean;
  toggleSidebar: () => void;
  searchOpen: boolean;
  openSearch: () => void;
  closeSearch: () => void;
  newAppointment: NewAppointmentState;
  openNewAppointment: (opts?: Omit<NewAppointmentState, "open">) => void;
  closeNewAppointment: () => void;
}

export const useUiStore = create<UiState>()(
  persist(
    (set) => ({
      sidebarCollapsed: false,
      toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
      searchOpen: false,
      openSearch: () => set({ searchOpen: true }),
      closeSearch: () => set({ searchOpen: false }),
      newAppointment: { open: false },
      openNewAppointment: (opts) => set({ newAppointment: { ...opts, open: true } }),
      closeNewAppointment: () => set({ newAppointment: { open: false } }),
    }),
    {
      name: "ui-store",
      partialize: (s) => ({ sidebarCollapsed: s.sidebarCollapsed }),
      skipHydration: true, // rehydrated in useEffect (Sidebar) to avoid SSR mismatch
    },
  ),
);
