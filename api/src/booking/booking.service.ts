import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThan, MoreThan, Not, QueryFailedError, Repository } from 'typeorm';
import { AppointmentsService } from '../appointments/appointments.service';
import {
  Appointment,
  AppointmentSource,
  AppointmentStatus,
} from '../appointments/entities/appointment.entity';
import { DepositExpiry } from './deposit-expiry';
import { CUSTOMER } from '../common/audit/audit';
import { Client } from '../clients/entities/client.entity';
import { EmailService } from '../notification/email.service';
import {
  BookingSettings,
  bookingSettings,
  Organization,
} from '../organizations/entities/organization.entity';
import { Professional } from '../professional/entities/professional.entity';
import { Service } from '../services/entities/service.entity';
import { normalizePhoneBR } from '../whatsapp/phone';
import {
  addDays,
  availableSlots,
  localDate,
  localDays,
  zonedToUtc,
} from './availability';

export class SlotTakenError extends Error {
  constructor() {
    super('Slot is no longer available');
    this.name = 'SlotTakenError';
  }
}

export type ProfessionalChoice = string; // a professional id or 'any'
export interface Slot {
  start: Date;
  professionalId: string;
}

// Self-service channels (public link, WhatsApp bot) only offer visible professionals with hours.
const offerable = (p: Professional) =>
  (p.workingHours?.length ?? 0) > 0 && p.onlineVisible !== false;

export interface ClientLookupOptions {
  source: 'whatsapp' | 'link_publico';
  consent: boolean; // reminders consent given in this contact
  email?: string | null;
}

@Injectable()
export class BookingService {
  private readonly logger = new Logger(BookingService.name);

  constructor(
    @InjectRepository(Service)
    private readonly services: Repository<Service>,
    @InjectRepository(Appointment)
    private readonly appointments: Repository<Appointment>,
    @InjectRepository(Client)
    private readonly clients: Repository<Client>,
    @InjectRepository(Organization)
    private readonly organizations: Repository<Organization>,
    private readonly appointmentsService: AppointmentsService,
    private readonly emailService: EmailService,
    private readonly expiry: DepositExpiry,
  ) {}

  async listServices(organizationId: string) {
    const services = await this.services.find({
      where: {
        organization: { id: organizationId },
        active: true,
        onlineVisible: true,
      },
      relations: ['professionals'],
      order: { name: 'ASC' },
    });
    return services.filter((s) => s.professionals?.some(offerable));
  }

  async listProfessionals(organizationId: string, serviceId: string) {
    return (await this.loadService(organizationId, serviceId)).professionals;
  }

  async listDays(
    organizationId: string,
    serviceId: string,
    professional: ProfessionalChoice,
    days?: number,
    ignoreAppointmentId?: string,
  ) {
    const { service, timeZone, rules } = await this.context(
      organizationId,
      serviceId,
      professional,
    );
    const now = new Date();
    const dates = localDays(now, days ?? rules.maxDays, timeZone);
    const slots = await this.slotsBetween(
      service,
      professional,
      now,
      zonedToUtc(addDays(dates[dates.length - 1], 1), '00:00', timeZone),
      timeZone,
      rules,
      ignoreAppointmentId,
    );
    const withSlots = new Set(slots.map((s) => localDate(s.start, timeZone)));
    return dates.filter((d) => withSlots.has(d));
  }

  async listSlots(
    organizationId: string,
    serviceId: string,
    professional: ProfessionalChoice,
    date: string,
    // rescheduling: the appointment being moved does not block its own new slot
    ignoreAppointmentId?: string,
  ) {
    const { service, timeZone, rules } = await this.context(
      organizationId,
      serviceId,
      professional,
    );
    return this.slotsBetween(
      service,
      professional,
      zonedToUtc(date, '00:00', timeZone),
      zonedToUtc(addDays(date, 1), '00:00', timeZone),
      timeZone,
      rules,
      ignoreAppointmentId,
    );
  }

  // The caller never gets to show an existing client's data back: it only learns the id.
  async findOrCreateClientByPhone(
    organizationId: string,
    waId: string,
    name?: string,
    opts: ClientLookupOptions = { source: 'whatsapp', consent: true },
  ) {
    const fromWhatsapp = opts.source === 'whatsapp';
    const byWaId = fromWhatsapp
      ? await this.clients.findOne({
          where: { waId, organization: { id: organizationId } },
        })
      : null;
    if (byWaId) return byWaId;

    const candidates = normalizePhoneBR(waId);
    const byPhone = candidates.length
      ? await this.clients
          .createQueryBuilder('c')
          .where('c."organizationId" = :organizationId', { organizationId })
          .andWhere(
            `regexp_replace(c.phone, '\\D', '', 'g') IN (:...candidates)`,
            {
              candidates,
            },
          )
          .getOne()
      : null;
    if (byPhone) {
      let changed = false;
      if (fromWhatsapp && !byPhone.waId) {
        byPhone.waId = waId;
        changed = true;
      }
      // A new explicit consent (public link checkbox) is recorded unless the client opted out.
      if (
        !fromWhatsapp &&
        opts.consent &&
        !byPhone.whatsappConsentAt &&
        !byPhone.whatsappOptOutAt
      ) {
        byPhone.whatsappConsentAt = new Date();
        byPhone.whatsappConsentSource = opts.source;
        changed = true;
      }
      if (changed) await this.clients.save(byPhone);
      return byPhone;
    }

    if (!name?.trim()) return null;
    const email = opts.email?.trim().toLowerCase() || null;
    // E-mail is unique per org: someone else's address is simply not stored.
    const emailTaken =
      email &&
      (await this.clients.findOne({
        where: { email, organization: { id: organizationId } },
      }));
    // Starting the WhatsApp conversation counts as consent (PRD A); the link needs the checkbox.
    return this.clients.save(
      this.clients.create({
        name: name.trim(),
        phone: candidates[0] ?? waId,
        email: emailTaken ? null : email,
        waId: fromWhatsapp ? waId : null,
        whatsappConsentAt: opts.consent ? new Date() : null,
        whatsappConsentSource: opts.consent ? opts.source : null,
        organization: { id: organizationId },
      }),
    );
  }

  /** True when the client never had an attended (realizado) appointment in this organization. */
  async isNewClient(organizationId: string, clientId: string) {
    const attended = await this.appointments.count({
      where: {
        organization: { id: organizationId },
        client: { id: clientId },
        status: 'realizado',
      },
    });
    return attended === 0;
  }

  async book(
    organizationId: string,
    input: {
      serviceId: string;
      professionalId: ProfessionalChoice;
      start: Date;
      clientId: string;
      // internal: channel-specific extras (public link)
      source?: AppointmentSource;
      status?: AppointmentStatus;
      publicToken?: string;
      skipClientEmail?: boolean;
    },
  ) {
    const { service, timeZone, rules } = await this.context(
      organizationId,
      input.serviceId,
      input.professionalId,
    );
    const start = new Date(input.start);
    // Re-validate: the slot may have been taken since it was offered.
    const slot = (
      await this.slotsBetween(
        service,
        input.professionalId,
        start,
        new Date(start.getTime() + 1),
        timeZone,
        rules,
      )
    )[0];
    if (!slot) throw new SlotTakenError();

    try {
      const created = await this.appointmentsService.createAppointment(
        { clientId: input.clientId, serviceId: service.id, startDate: start },
        organizationId,
        slot.professionalId,
        {
          source: input.source ?? 'whatsapp',
          status: input.status,
          publicToken: input.publicToken,
          skipClientEmail: input.skipClientEmail,
        },
      );
      return await this.appointments.findOneOrFail({
        where: { id: created.id },
        relations: ['client', 'professional', 'service', 'organization'],
      });
    } catch (error) {
      if (
        error instanceof ConflictException ||
        (error instanceof QueryFailedError &&
          (error.driverError as { code?: string })?.code === '23P01')
      ) {
        throw new SlotTakenError();
      }
      throw error;
    }
  }

  upcoming(organizationId: string, clientId: string) {
    return this.appointments.find({
      where: {
        organization: { id: organizationId },
        client: { id: clientId },
        status: Not('cancelado'),
        startDate: MoreThan(new Date()),
      },
      relations: ['service', 'professional'],
      order: { startDate: 'ASC' },
    });
  }

  async cancel(
    organizationId: string,
    clientId: string,
    appointmentId: string,
  ) {
    const appointment = await this.appointments.findOne({
      where: {
        id: appointmentId,
        organization: { id: organizationId },
        client: { id: clientId },
      },
      relations: ['client', 'professional', 'organization'],
    });
    if (
      !appointment ||
      appointment.status === 'cancelado' ||
      new Date(appointment.startDate) <= new Date()
    ) {
      throw new NotFoundException('Appointment not found');
    }

    await this.appointmentsService.updateStatus(
      appointmentId,
      organizationId,
      'cancelado',
      { by: 'customer', actor: CUSTOMER },
    );

    const when = new Date(appointment.startDate).toLocaleString('pt-BR', {
      dateStyle: 'full',
      timeStyle: 'short',
      timeZone: appointment.organization.timezone,
    });
    await this.notifyReception(
      organizationId,
      'Consulta cancelada pelo WhatsApp',
      [
        `Cliente: ${appointment.client.name} (${appointment.client.phone})`,
        `Profissional: ${appointment.professional.name}`,
        `Horário: ${when}`,
      ],
    );
    return { id: appointmentId, status: 'cancelado' as const };
  }

  // E-mail failure or a missing address never breaks the caller's flow.
  async notifyReception(
    organizationId: string,
    subject: string,
    lines: string[],
  ) {
    try {
      const org = await this.organizations.findOne({
        where: { id: organizationId },
      });
      if (!org?.email) {
        this.logger.warn(`Org ${organizationId} has no email: notice skipped`);
        return;
      }
      await this.emailService.sendReceptionNotice({
        to: org.email,
        subject,
        lines,
      });
    } catch (error) {
      this.logger.error(
        `Reception notice failed: ${error instanceof Error ? error.message : error}`,
      );
    }
  }

  private async loadService(organizationId: string, serviceId: string) {
    const service = await this.services.findOne({
      where: {
        id: serviceId,
        active: true,
        organization: { id: organizationId },
      },
      relations: ['professionals'],
    });
    if (!service || service.onlineVisible === false) {
      throw new NotFoundException('Service not found');
    }
    service.professionals = (service.professionals ?? [])
      .filter(offerable)
      .sort((a, b) => a.name.localeCompare(b.name));
    return service;
  }

  private async context(
    organizationId: string,
    serviceId: string,
    professional: ProfessionalChoice,
  ) {
    const service = await this.loadService(organizationId, serviceId);
    if (
      professional !== 'any' &&
      !service.professionals.some((p) => p.id === professional)
    ) {
      throw new NotFoundException('Professional not found');
    }
    const org = await this.organizations.findOne({
      where: { id: organizationId },
    });
    if (!org) throw new NotFoundException('Organization not found');
    // Lazy release: an unpaid deposit past its deadline must not hold the slot (job is backup).
    await this.expiry.run(organizationId);
    return { service, timeZone: org.timezone, rules: bookingSettings(org) };
  }

  // Free starts in [from, to), one professional per start ('any': first by name).
  private async slotsBetween(
    service: Service,
    choice: ProfessionalChoice,
    from: Date,
    toRequested: Date,
    timeZone: string,
    rules: BookingSettings,
    ignoreAppointmentId?: string,
  ): Promise<Slot[]> {
    const now = new Date();
    // Booking window: today + maxDays local days, the same days listDays offers.
    const windowEnd = zonedToUtc(
      addDays(localDate(now, timeZone), rules.maxDays),
      '00:00',
      timeZone,
    );
    const to = new Date(Math.min(toRequested.getTime(), windowEnd.getTime()));
    if (to <= from) return [];
    const professionals = service.professionals.filter(
      (p) => choice === 'any' || p.id === choice,
    );
    const byStart = new Map<number, Slot>();
    const bufferMs = rules.bufferMin * 60_000;
    // A slot starting just before `to` still runs for durationMin (+ buffer) past it.
    const busyUntil = new Date(
      to.getTime() + service.durationMin * 60_000 + bufferMs,
    );
    for (const professional of professionals) {
      // Same rule as the Agenda (assertNoConflict): not cancelled, overlapping.
      const busy = await this.appointments.find({
        where: {
          professional: { id: professional.id },
          status: Not('cancelado'),
          startDate: LessThan(busyUntil),
          endDate: MoreThan(new Date(from.getTime() - bufferMs)),
          ...(ignoreAppointmentId && { id: Not(ignoreAppointmentId) }),
        },
      });
      const starts = availableSlots({
        workingHours: professional.workingHours,
        durationMin: service.durationMin,
        busy: busy.map((a) => ({
          start: new Date(a.startDate),
          end: new Date(a.endDate),
        })),
        from,
        to,
        now,
        timeZone,
        leadMin: rules.minNoticeMin,
        // shortcut: the buffer is enforced here only; the DB constraint guards real overlap. Two
        // concurrent bookings closer than the buffer can both pass (accepted, PRD risk note).
        bufferMin: rules.bufferMin,
      });
      for (const start of starts) {
        if (!byStart.has(start.getTime())) {
          byStart.set(start.getTime(), {
            start,
            professionalId: professional.id,
          });
        }
      }
    }
    return [...byStart.values()].sort(
      (a, b) => a.start.getTime() - b.start.getTime(),
    );
  }
}
