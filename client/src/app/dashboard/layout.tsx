"use client";

import React, { useEffect } from "react";
import AuthGuard from "@/components/AuthGuard";
import Sidebar from "@/components/ui/sidebar";
import Header from "@/components/ui/header";
import CreateAppointmentModal from "@/components/modals/CreateAppointmentModal";
import CommandPalette from "@/components/command-palette";
import { useUiStore } from "@/store/uiStore";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { open, initialStart, initialProfessionalId, initialClient, editing } = useUiStore((s) => s.newAppointment);
  const closeNewAppointment = useUiStore((s) => s.closeNewAppointment);

  // Render expanded on server/first paint, then apply the persisted value.
  useEffect(() => {
    useUiStore.persist.rehydrate();
  }, []);

  return (
    <AuthGuard>
      <div className="flex min-h-screen bg-ground">
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <Header />
          <main className="flex-1 p-4 md:p-6">{children}</main>
        </div>
      </div>
      <CommandPalette />
      <CreateAppointmentModal
        isOpen={open}
        onClose={closeNewAppointment}
        initialStart={initialStart}
        initialProfessionalId={initialProfessionalId}
        initialClient={initialClient}
        editing={editing}
      />
    </AuthGuard>
  );
}
