import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  And,
  In,
  LessThanOrEqual,
  MoreThan,
  MoreThanOrEqual,
  Repository,
} from 'typeorm';
import {
  Appointment,
  AppointmentStatus,
} from '../appointments/entities/appointment.entity';
import { formatWhen } from '../common/format-when';
import { EmailService } from '../notification/email.service';
import { Organization } from '../organizations/entities/organization.entity';
import { WhatsappConnectionService } from '../whatsapp/connection.service';
import { toWaId } from '../whatsapp/phone';
import {
  TEMPLATE_CONFIRMATION,
  TEMPLATE_LANG,
  TEMPLATE_REMINDER,
} from '../whatsapp/templates';
import { WhatsappApiClient } from '../whatsapp/whatsapp-api.client';
import { ReminderChannel, ReminderLog } from './entities/reminder-log.entity';

export const MAX_ATTEMPTS = 3;
const HOUR_MS = 3_600_000;
const TEMPLATE_REFRESH_MS = 10 * 60_000;
const CONFIRMATION_MAX_AGE_MS = HOUR_MS;
export const ACTIVE_STATUSES: AppointmentStatus[] = ['agendado', 'confirmado'];
export const KIND_CONFIRMATION = 'confirmacao';
export const reminderKind = (leadHours: number) => `lembrete_${leadHours}h`;

// Template params, in the order of templates.ts: paciente, serviço, profissional, data, hora, clínica.
export function templateParams(a: Appointment): string[] {
  const { date, time } = formatWhen(a.startDate, a.organization.timezone);
  return [
    a.client.name,
    a.service?.name ?? 'consulta',
    a.professional.name,
    date,
    time,
    a.organization.name,
  ];
}

interface LogKey {
  appointmentId: string;
  organizationId: string;
  appointmentStart: Date;
}

@Injectable()
export class ReminderService {
  private readonly logger = new Logger(ReminderService.name);

  constructor(
    @InjectRepository(ReminderLog)
    private readonly logs: Repository<ReminderLog>,
    @InjectRepository(Appointment)
    private readonly appointments: Repository<Appointment>,
    @InjectRepository(Organization)
    private readonly orgs: Repository<Organization>,
    private readonly connections: WhatsappConnectionService,
    private readonly api: WhatsappApiClient,
    private readonly email: EmailService,
  ) {}

  // Never throws: one organization (or send) failing must not stop the others.
  async runOnce(now = new Date()) {
    const orgs = await this.orgs.find({ where: { enabled: true } });
    for (const org of orgs) {
      try {
        await this.runOrganization(org, now);
      } catch (err) {
        this.logger.error(`Reminders failed for ${org.id}: ${String(err)}`);
      }
    }
  }

  private async runOrganization(org: Organization, now: Date) {
    const cfg = org.settings?.reminders;
    if (!cfg || (!cfg.email && !cfg.whatsapp)) return;
    const wa = cfg.whatsapp ? await this.whatsappFor(org.id) : null;
    const base = {
      organization: { id: org.id },
      status: In(ACTIVE_STATUSES),
    };
    const relations = ['professional', 'service'];

    for (const n of cfg.leadHours ?? []) {
      const window = n * HOUR_MS;
      const due = await this.appointments.find({
        where: {
          ...base,
          startDate: And(
            MoreThan(now),
            LessThanOrEqual(new Date(now.getTime() + window)),
          ),
        },
        relations,
      });
      for (const a of due) {
        // Booked inside the window: the confirmation already served as the reminder.
        if (a.createdAt.getTime() > a.startDate.getTime() - window) continue;
        const params = templateParams(a);
        if (cfg.email && a.client.email) {
          await this.deliver(a, 'email', reminderKind(n), () =>
            this.email.sendAppointmentReminder({
              clientEmail: a.client.email as string,
              clientName: a.client.name,
              professionalName: a.professional.name,
              ...formatWhen(a.startDate, org.timezone),
              organizationName: org.name,
              organizationPhone: org.phone,
              organizationEmail: org.email,
            }),
          );
        }
        if (wa?.reminder && canWhatsapp(a)) {
          await this.deliver(a, 'whatsapp', reminderKind(n), () =>
            this.api.sendTemplate(
              wa.auth,
              toWaId(a.client),
              TEMPLATE_REMINDER,
              TEMPLATE_LANG,
              params,
            ),
          );
        }
      }
    }

    if (wa?.confirmation) {
      const created = await this.appointments.find({
        where: {
          ...base,
          source: 'agenda',
          createdAt: MoreThanOrEqual(
            new Date(now.getTime() - CONFIRMATION_MAX_AGE_MS),
          ),
          startDate: MoreThan(now),
        },
        relations,
      });
      for (const a of created.filter(canWhatsapp)) {
        await this.deliver(a, 'whatsapp', KIND_CONFIRMATION, () =>
          this.api.sendTemplate(
            wa.auth,
            toWaId(a.client),
            TEMPLATE_CONFIRMATION,
            TEMPLATE_LANG,
            templateParams(a),
          ),
        );
      }
    }
  }

  // WhatsApp is usable only with an active connection and the template approved by Meta.
  private async whatsappFor(organizationId: string) {
    try {
      await this.connections.refreshTemplates(
        organizationId,
        TEMPLATE_REFRESH_MS,
      );
      const conn =
        await this.connections.resolveByOrganizationId(organizationId);
      if (!conn) return null;
      return {
        auth: {
          phoneNumberId: conn.phoneNumberId,
          accessToken: conn.accessToken,
        },
        reminder: await this.connections.isTemplateApproved(
          organizationId,
          TEMPLATE_REMINDER,
        ),
        confirmation: await this.connections.isTemplateApproved(
          organizationId,
          TEMPLATE_CONFIRMATION,
        ),
      };
    } catch (err) {
      this.logger.error(
        `WhatsApp unavailable for ${organizationId}: ${String(err)}`,
      );
      return null;
    }
  }

  // Claim first (INSERT ... ON CONFLICT DO NOTHING), then send: only the claimer sends.
  private async deliver(
    a: Appointment,
    channel: ReminderChannel,
    kind: string,
    send: () => Promise<string>,
  ) {
    try {
      const id = await this.claim(
        {
          appointmentId: a.id,
          organizationId: a.organization.id,
          appointmentStart: a.startDate,
        },
        channel,
        kind,
      );
      if (!id) return;
      try {
        const providerMessageId = await send();
        await this.logs.update(id, {
          status: 'enviado',
          providerMessageId: providerMessageId || null,
          error: null,
        });
      } catch (err) {
        // The message of the error only (the API client already scrubs the token).
        const error = (err instanceof Error ? err.message : String(err)).slice(
          0,
          500,
        );
        await this.logs.update(id, { status: 'falhou', error });
      }
    } catch (err) {
      this.logger.error(`Reminder bookkeeping failed: ${String(err)}`);
    }
  }

  // Returns the log id when this caller won the right to send, else null.
  async claim(
    key: LogKey,
    channel: ReminderChannel,
    kind: string,
    status: 'enviando' | 'respondido' = 'enviando',
    response: string | null = null,
  ): Promise<string | null> {
    const rows = (await this.logs.query(
      `INSERT INTO reminder_log ("appointmentId", "organizationId", channel, kind, "appointmentStart", status, attempts, response)
       VALUES ($1, $2, $3, $4, $5, $6, 1, $7)
       ON CONFLICT ("appointmentId", channel, kind, "appointmentStart") DO NOTHING
       RETURNING id`,
      [
        key.appointmentId,
        key.organizationId,
        channel,
        kind,
        key.appointmentStart,
        status,
        response,
      ],
    )) as { id: string }[];
    if (rows.length) return rows[0].id;

    const existing = await this.logs.findOne({
      where: {
        appointmentId: key.appointmentId,
        channel,
        kind,
        appointmentStart: key.appointmentStart,
      },
    });
    if (
      !existing ||
      !['falhou', 'enviando'].includes(existing.status) ||
      existing.attempts >= MAX_ATTEMPTS
    ) {
      return null;
    }
    // Retry a failure, or a claim whose process died before recording the
    // result (stuck in 'enviando'). The latter may resend once if the crash
    // happened after the provider accepted it: better than never reminding.
    const reclaimed = (await this.logs.query(
      `UPDATE reminder_log SET status = 'enviando', attempts = attempts + 1, "updatedAt" = now()
       WHERE id = $1 AND attempts < $2
         AND (status = 'falhou' OR (status = 'enviando' AND "updatedAt" < now() - interval '10 minutes'))
       RETURNING id`,
      [existing.id, MAX_ATTEMPTS],
    )) as [{ id: string }[], number] | { id: string }[];
    const updated = Array.isArray(reclaimed[0]) ? reclaimed[0] : reclaimed;
    return (updated as { id: string }[]).length ? existing.id : null;
  }
}

// Opt-in recorded and not revoked (L-AC4).
function canWhatsapp(a: Appointment) {
  return !!a.client.whatsappConsentAt && !a.client.whatsappOptOutAt;
}
