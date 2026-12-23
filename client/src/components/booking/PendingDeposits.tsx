"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { Hourglass } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useLoad } from "@/hooks/useLoad";
import { formatBRL } from "@/lib/booking-format";
import { fetchPendingDeposits } from "@/services/bookingSettingsService";
import { useAppointmentStore } from "@/store/appointmentStore";
import { fmtDayMonthTime } from "@/utils/dateUtils";

/** "Já paguei" waiting for a human: first thing on the page so a real payer is not left hanging. */
export default function PendingDeposits({ showLink = true }: { showLink?: boolean }) {
  const t = useTranslations("OnlineBooking.pending");
  const locale = useLocale();
  const { data, status, load } = useLoad(fetchPendingDeposits, []);
  // the Agenda patches the store when a deposit is confirmed/released: refresh quietly then (skip the first render)
  const appointments = useAppointmentStore((st) => st.appointments);
  const seen = useRef(appointments);
  useEffect(() => {
    if (seen.current === appointments) return;
    seen.current = appointments;
    void load(true);
  }, [appointments, load]);
  if (status !== "ok" || data.length === 0) return null;
  return (
    <section role="status" aria-labelledby="ob-pending" className="rounded-xl border-2 border-status-sinal bg-status-sinal-tint p-4">
      <h3 id="ob-pending" className="flex items-center gap-2 text-[15px] font-bold text-status-sinal"><Hourglass className="size-5" aria-hidden />{t("title", { n: data.length })}</h3>
      <p className="mb-2 text-[13px] text-foreground">{t("hint")}</p>
      <ul className="space-y-1 text-sm text-foreground">
        {data.map((p) => (
          <li key={p.appointmentId}>
            <strong>{p.clientName}</strong> · {formatBRL(p.amountCents)} · {fmtDayMonthTime(p.startDate, locale)} · {p.professionalName}
            {p.serviceName && ` · ${p.serviceName}`} — {t("until", { when: fmtDayMonthTime(p.deadlineAt, locale) })}
          </li>
        ))}
      </ul>
      {showLink && <Link href="/dashboard/calendar" className="mt-2 inline-block text-sm font-semibold underline">{t("open")}</Link>}
    </section>
  );
}
