import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThan, MoreThan, Not, QueryFailedError, Repository } from 'typeorm';
import { AppointmentsService } from '../appointments/appointments.service';
import { Appointment } from '../appointments/entities/appointment.entity';
import { Client } from '../clients/entities/client.entity';
import { EmailService } from '../notification/email.service';
import { Organization } from '../organizations/entities/organization.entity';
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

const hasHours = (p: Professional) => (p.workingHours?.length ?? 0) > 0;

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
  ) {}

  async listServices(organizationId: string) {
    const services = await this.services.find({
      where: { organization: { id: organizationId }, active: true },
      relations: ['professionals'],
      order: { name: 'ASC' },
    });
    return services.filter((s) => s.professionals?.some(hasHours));
  }

  async listProfessionals(organizationId: string, serviceId: string) {
    return (await this.loadService(organizationId, serviceId)).professionals;
  }

  async listDays(
    organizationId: string,
    serviceId: string,
    professional: ProfessionalChoice,
    days = 14,
  ) {
    const { service, timeZone } = await this.context(
      organizationId,
      serviceId,
      professional,
    );
    const now = new Date();
    const dates = localDays(now, days, timeZone);
    const slots = await this.slotsBetween(
      service,
      professional,
      now,
      zonedToUtc(addDays(dates[dates.length - 1], 1), '00:00', timeZone),
      timeZone,
    );
    const withSlots = new Set(slots.map((s) => localDate(s.start, timeZone)));
    return dates.filter((d) => withSlots.has(d));
  }

  async listSlots(
    organizationId: string,
    serviceId: string,
    professional: ProfessionalChoice,
    date: string,
  ) {
    const { service, timeZone } = await this.context(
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
    );
  }

  async findOrCreateClientByPhone(
    organizationId: string,
    waId: string,
    name?: string,
  ) {
    const byWaId = await this.clients.findOne({
      where: { waId, organization: { id: organizationId } },
    });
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
      if (!byPhone.waId) {
        byPhone.waId = waId;
        await this.clients.save(byPhone);
      }
      return byPhone;
    }

    if (!name?.trim()) return null;
    // Starting the conversation counts as consent (PRD A).
    return this.clients.save(
      this.clients.create({
        name: name.trim(),
        phone: candidates[0] ?? waId,
        email: null,
        waId,
        whatsappConsentAt: new Date(),
        whatsappConsentSource: 'whatsapp',
        organization: { id: organizationId },
      }),
    );
  }

  async book(
    organizationId: string,
    input: {
      serviceId: string;
      professionalId: ProfessionalChoice;
      start: Date;
      clientId: string;
    },
  ) {
    const { service, timeZone } = await this.context(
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
      )
    )[0];
    if (!slot) throw new SlotTakenError();

    try {
      const created = await this.appointmentsService.createAppointment(
        { clientId: input.clientId, serviceId: service.id, startDate: start },
        organizationId,
        slot.professionalId,
        { source: 'whatsapp' },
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
    if (!service) throw new NotFoundException('Service not found');
    service.professionals = (service.professionals ?? [])
      .filter(hasHours)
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
    return { service, timeZone: org.timezone };
  }

  // Free starts in [from, to), one professional per start ('any': first by name).
  private async slotsBetween(
    service: Service,
    choice: ProfessionalChoice,
    from: Date,
    to: Date,
    timeZone: string,
  ): Promise<Slot[]> {
    const professionals = service.professionals.filter(
      (p) => choice === 'any' || p.id === choice,
    );
    const byStart = new Map<number, Slot>();
    // A slot starting just before `to` still runs for durationMin past it.
    const busyUntil = new Date(to.getTime() + service.durationMin * 60_000);
    for (const professional of professionals) {
      // Same rule as the Agenda (assertNoConflict): not cancelled, overlapping.
      const busy = await this.appointments.find({
        where: {
          professional: { id: professional.id },
          status: Not('cancelado'),
          startDate: LessThan(busyUntil),
          endDate: MoreThan(from),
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
        now: new Date(),
        timeZone,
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
