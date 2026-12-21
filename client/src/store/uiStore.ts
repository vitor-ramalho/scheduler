"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Client } from "@/services/clientService";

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
  initialClient?: Client; // "Agendar para <cliente>": opens with this client selected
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
  /** Bumped when a client is created outside the Clientes page, so it refetches. */
  clientsVersion: number;
  clientsChanged: () => void;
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
      clientsVersion: 0,
      clientsChanged: () => set((s) => ({ clientsVersion: s.clientsVersion + 1 })),
    }),
    {
      name: "ui-store",
      partialize: (s) => ({ sidebarCollapsed: s.sidebarCollapsed }),
      skipHydration: true, // rehydrated in useEffect (Sidebar) to avoid SSR mismatch
    },
  ),
);
