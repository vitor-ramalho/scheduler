'use client'

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { useTranslations } from "next-intl";

import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import {
  fetchHandoffConversations, fetchReminderHistory, fetchReminderPreview, fetchReminderSettings, fetchWhatsappConnection,
  patchReminderSettings, releaseConversation,
  type HandoffConversation, type ReminderLogRow, type ReminderPreview, type ReminderSettings, type WhatsappConnection,
} from "@/services/reminderService";
import { fetchServices, whatsappState, type ServiceItem } from "@/services/serviceService";
import { useUserStore } from "@/store/userStore";
import { useLoad } from "@/hooks/useLoad";
import ConnectionCard, { templatesPending } from "./components/ConnectionCard";
import { BookingCard, RemindersCard } from "./components/SettingsCards";
import PreviewCard from "./components/PreviewCard";
import HandoffCard from "./components/HandoffCard";
import HistoryCard from "./components/HistoryCard";

// Latest page only; "Ver tudo" pages through the rest.
const loadLatestHistory = async () => (await fetchReminderHistory()).items;

export default function RemindersPage() {
  const t = useTranslations("Lembretes");
  const canEdit = useUserStore((s) => s.user?.orgRole) === "admin";

  const settings = useLoad<ReminderSettings | null>(fetchReminderSettings, null);
  const connection = useLoad<WhatsappConnection | null>(fetchWhatsappConnection, null);
  const services = useLoad<ServiceItem[]>(fetchServices, []);
  const preview = useLoad<ReminderPreview | null>(fetchReminderPreview, null);
  const history = useLoad<ReminderLogRow[]>(loadLatestHistory, []);
  const handoff = useLoad<HandoffConversation[]>(fetchHandoffConversations, []);
  const [releasing, setReleasing] = useState<string | null>(null);

  // No polling: the waiting list refreshes when the window regains focus.
  const reloadHandoff = handoff.load;
  useEffect(() => {
    const onFocus = () => reloadHandoff(true);
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [reloadHandoff]);

  // Optimistic: apply now, PATCH, and on error put the previous value back and say so.
  const { data: current, setData: setSettings } = settings;
  const save = async (patch: Partial<ReminderSettings>) => {
    if (!current) return;
    const prev = Object.fromEntries(Object.keys(patch).map((k) => [k, current[k as keyof ReminderSettings]]));
    setSettings({ ...current, ...patch });
    try {
      await patchReminderSettings(patch);
    } catch (err) {
      console.error("Error saving reminder settings:", err);
      setSettings((s) => (s ? { ...s, ...prev } : s));
      toast.error(t("settings.saveError"));
    }
  };

  const release = async (waId: string) => {
    setReleasing(waId);
    try {
      await releaseConversation(waId);
      handoff.setData((rows) => rows.filter((r) => r.waId !== waId));
      toast.success(t("handoff.released"));
    } catch (err) {
      console.error("Error releasing conversation:", err);
      toast.error(t("handoff.releaseError"));
    } finally {
      setReleasing(null);
    }
  };

  if (settings.status === "error") return <ErrorState title={t("settings.loadError")} onRetry={() => settings.load()} />;
  if (!current) {
    return (
      <div aria-busy="true" className="grid gap-4 md:grid-cols-2">
        {[0, 1].map((n) => <div key={n} className="space-y-4">{[0, 1, 2].map((m) => <Skeleton key={m} className="h-36 w-full rounded-xl" />)}</div>)}
      </div>
    );
  }

  const connected = connection.data?.connected === true;
  const available = services.data.filter((s) => whatsappState(s) === "available");
  const professionalsWithHours = new Set(available.flatMap((s) => s.professionals.filter((p) => p.workingHours?.length).map((p) => p.id))).size;
  const common = {
    settings: current, save, canEdit, connected,
    templatePending: templatesPending(connection.data),
    availableServices: available.length, professionalsWithHours,
  };

  return (
    <div className="grid items-start gap-4 md:grid-cols-2">
      <div className="space-y-4">
        <ConnectionCard connection={connection.data} status={connection.status} onRetry={() => connection.load()} canEdit={canEdit} />
        <RemindersCard {...common} />
        <BookingCard {...common} />
      </div>
      <div className="space-y-4">
        <PreviewCard preview={preview.data} status={preview.status} onRetry={() => preview.load()} />
        <HandoffCard rows={handoff.data} status={handoff.status} releasing={releasing} onRelease={release} onRetry={() => handoff.load()} />
        <HistoryCard rows={history.data} status={history.status} onRetry={() => history.load()} />
      </div>
    </div>
  );
}
