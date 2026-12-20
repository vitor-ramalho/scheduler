"use client";

import { useLocale, useTranslations } from "next-intl";
import { Pill } from "@/components/ui/pill";
import type { ReminderLogRow } from "@/services/reminderService";
import { fmtDayMonthTime } from "@/utils/dateUtils";
import { statusTone, useReminderLabels } from "@/utils/reminders";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const th = "h-9 bg-[#F9FBFB] px-3 text-xs font-semibold text-muted";
const td = "px-3 py-2 text-[13px]";

/** History rows: a table from md up, stacked lines on phones (contract 5i). */
export default function HistoryRows({ rows }: { rows: ReminderLogRow[] }) {
  const t = useTranslations("Lembretes.history");
  const locale = useLocale();
  const labels = useReminderLabels();
  const pill = (r: ReminderLogRow, className?: string) => {
    const { text, full } = labels.status(r);
    return <Pill tone={statusTone(r.status)} title={full} aria-label={full} role="note" className={className}>{text}</Pill>;
  };

  return (
    <>
      <div className="hidden overflow-x-auto md:block">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-[#F9FBFB]">
              <TableHead className={th}>{t("when")}</TableHead>
              <TableHead className={th}>{t("client")}</TableHead>
              <TableHead className={th}>{t("channel")}</TableHead>
              <TableHead className={th}>{t("status")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className={`${td} whitespace-nowrap`}>{fmtDayMonthTime(r.updatedAt, locale)}</TableCell>
                <TableCell className={td}>{r.clientName ?? "—"} · <span className="whitespace-nowrap">{fmtDayMonthTime(r.appointmentStart, locale)}</span><small className="block text-muted">{labels.kind(r.kind)}</small></TableCell>
                <TableCell className={`${td} whitespace-nowrap`}>{labels.channel(r.channel)}</TableCell>
                <TableCell className={`${td} min-w-[7.5rem]`}>{pill(r, "whitespace-normal")}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <ul className="md:hidden">
        {rows.map((r) => (
          <li key={r.id} className="border-t border-border/60 py-2 text-[13px]">
            <b>{r.clientName ?? "—"}</b> · {fmtDayMonthTime(r.appointmentStart, locale)}
            <small className="mt-0.5 flex flex-wrap items-center gap-1.5 text-muted">{labels.channel(r.channel)} · {labels.kind(r.kind)} · {pill(r)}</small>
          </li>
        ))}
      </ul>
    </>
  );
}
