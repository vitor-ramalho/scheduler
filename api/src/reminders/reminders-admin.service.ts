import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, MoreThan, Repository } from 'typeorm';
import { Appointment } from '../appointments/entities/appointment.entity';
import { formatWhen } from '../common/format-when';
import {
  Organization,
  OrganizationSettings,
} from '../organizations/entities/organization.entity';
import {
  reminderEmailSubject,
  REMINDER_EMAIL_INTRO,
} from '../notification/email.service';
import { TEMPLATE_DEFS, TEMPLATE_REMINDER } from '../whatsapp/templates';
import { UpdateReminderSettingsDto } from './dto/update-reminder-settings.dto';
import { ReminderLog } from './entities/reminder-log.entity';
import { ACTIVE_STATUSES, templateParams } from './reminder.service';

const PAGE_SIZE = 20;
const DEFAULT_SETTINGS: OrganizationSettings = {
  reminders: { email: true, whatsapp: false, leadHours: [24] },
  whatsappBooking: false,
};

@Injectable()
export class RemindersAdminService {
  constructor(
    @InjectRepository(Organization)
    private readonly orgs: Repository<Organization>,
    @InjectRepository(Appointment)
    private readonly appointments: Repository<Appointment>,
    @InjectRepository(ReminderLog)
    private readonly logs: Repository<ReminderLog>,
  ) {}

  private async org(organizationId: string) {
    const org = await this.orgs.findOne({ where: { id: organizationId } });
    if (!org) throw new NotFoundException('Organization not found');
    return org;
  }

  private flat(s?: OrganizationSettings) {
    const { reminders, whatsappBooking } = { ...DEFAULT_SETTINGS, ...s };
    return { ...reminders, whatsappBooking };
  }

  async getSettings(organizationId: string) {
    return this.flat((await this.org(organizationId)).settings);
  }

  async updateSettings(organizationId: string, dto: UpdateReminderSettingsDto) {
    const org = await this.org(organizationId);
    const cur = this.flat(org.settings);
    const next = {
      email: dto.email ?? cur.email,
      whatsapp: dto.whatsapp ?? cur.whatsapp,
      leadHours: dto.leadHours ?? cur.leadHours,
      whatsappBooking: dto.whatsappBooking ?? cur.whatsappBooking,
    };
    const { whatsappBooking, ...reminders } = next;
    await this.orgs.update(organizationId, {
      // keep the other keys (booking, deposit) of the same jsonb
      settings: { ...org.settings, reminders, whatsappBooking },
    });
    return next;
  }

  // The rendered messages for a real appointment (given, else the next upcoming), else sample data.
  async preview(organizationId: string, appointmentId?: string) {
    const org = await this.org(organizationId);
    const relations = ['professional', 'service', 'client'];
    const a = appointmentId
      ? await this.appointments.findOne({
          where: { id: appointmentId, organization: { id: organizationId } },
          relations,
        })
      : await this.appointments.findOne({
          where: {
            organization: { id: organizationId },
            status: In(ACTIVE_STATUSES),
            startDate: MoreThan(new Date()),
          },
          order: { startDate: 'ASC' },
          relations,
        });
    if (appointmentId && !a)
      throw new NotFoundException('Appointment not found');

    const params = a ? templateParams(a) : this.sampleParams(org);
    const [, , professional, date, time, clinic] = params;
    const def = TEMPLATE_DEFS.find((d) => d.name === TEMPLATE_REMINDER)!;
    return {
      sample: !a,
      // Which appointment the preview used, so the UI can say so.
      appointment: a
        ? {
            id: a.id,
            clientName: a.client?.name ?? null,
            startDate: a.startDate,
          }
        : null,
      email: {
        subject: reminderEmailSubject(clinic),
        text: [
          `Olá ${params[0]},`,
          REMINDER_EMAIL_INTRO,
          `Profissional: ${professional}`,
          `Data: ${date}`,
          `Horário: ${time}`,
          `Local: ${clinic}`,
        ].join('\n'),
      },
      whatsapp: {
        template: def.name,
        body: def.body.replace(/\{\{(\d)\}\}/g, (_, n) => params[+n - 1]),
        footer: def.footer,
        buttons: def.buttons,
      },
    };
  }

  private sampleParams(org: Organization) {
    const { date, time } = formatWhen(
      new Date(Date.now() + 86_400_000),
      org.timezone,
    );
    return ['Maria', 'consulta', 'Dr. João', date, time, org.name];
  }

  async history(
    organizationId: string,
    appointmentId?: string,
    page?: number,
    channel?: 'email' | 'whatsapp',
  ) {
    const p = Math.max(1, page ?? 1);
    const [rows, total] = await this.logs.findAndCount({
      where: {
        organizationId,
        ...(appointmentId && { appointmentId }),
        ...(channel && { channel }),
      },
      relations: ['appointment', 'appointment.client'],
      order: { createdAt: 'DESC' },
      ...(!appointmentId && { take: PAGE_SIZE, skip: (p - 1) * PAGE_SIZE }),
    });
    const items = rows.map((r) => ({
      id: r.id,
      appointmentId: r.appointmentId,
      appointmentStart: r.appointmentStart,
      clientName: r.appointment?.client?.name ?? null,
      channel: r.channel,
      kind: r.kind,
      status: r.status,
      attempts: r.attempts,
      error: r.error,
      response: r.response,
      updatedAt: r.updatedAt,
    }));
    return { items, total, pageSize: PAGE_SIZE };
  }
}
