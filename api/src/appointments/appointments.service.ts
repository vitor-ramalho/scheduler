import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThan, MoreThan, Not, Repository } from 'typeorm';
import { Professional } from '../professional/entities/professional.entity';
import { UpdateAppointmentDto } from './dto/update-appointment.dto';
import {
  Appointment,
  AppointmentSource,
  AppointmentStatus,
} from './entities/appointment.entity';
import { Client } from '../clients/entities/client.entity';
import { Service } from '../services/entities/service.entity';
import { AppointmentDto } from './dto/appointment.dto';
import { EmailService } from '../notification/email.service';
import { OsOutboxService } from '../integrations/os-outbox.service';
import { LoyaltyOutboxService } from '../integrations/loyalty-outbox.service';
import { CommissionLedgerService } from '../commissions/commission-ledger.service';
import { formatWhen } from '../common/format-when';
import { Actor, audit, SYSTEM } from '../common/audit/audit';
import { DepositService } from '../deposits/deposit.service';

export interface StatusChange {
  by: 'staff' | 'customer';
  actor: Actor;
}

@Injectable()
export class AppointmentsService {
  constructor(
    @InjectRepository(Appointment)
    private readonly appointmentRepository: Repository<Appointment>,
    @InjectRepository(Client)
    private readonly clientRepository: Repository<Client>,
    @InjectRepository(Professional)
    private readonly professionalRepository: Repository<Professional>,
    @InjectRepository(Service)
    private readonly serviceRepository: Repository<Service>,
    private readonly emailService: EmailService,
    private readonly osOutbox: OsOutboxService,
    private readonly loyaltyOutbox: LoyaltyOutboxService,
    private readonly deposits: DepositService,
    private readonly commissions: CommissionLedgerService,
  ) {}

  async createAppointment(
    appointmentData: AppointmentDto,
    organizationId: string,
    professionalId: string,
    // internal only (never set by the HTTP controller)
    options?: {
      source?: AppointmentSource;
      status?: AppointmentStatus;
      publicToken?: string;
      skipClientEmail?: boolean;
    },
  ) {
    const client = await this.clientRepository.findOne({
      where: {
        id: appointmentData.clientId,
        organization: { id: organizationId },
      },
    });

    if (!client) {
      throw new NotFoundException('Client not found');
    }

    const { serviceId, ...fields } = appointmentData;
    const service = serviceId
      ? await this.serviceRepository.findOne({
          where: { id: serviceId, organization: { id: organizationId } },
        })
      : null;
    if (serviceId && !service) {
      throw new NotFoundException('Service not found');
    }

    const start = new Date(appointmentData.startDate);
    let end: Date;
    if (appointmentData.endDate) {
      end = new Date(appointmentData.endDate);
    } else if (service) {
      end = new Date(start.getTime() + service.durationMin * 60_000);
    } else {
      throw new BadRequestException('endDate is required without a service');
    }
    if (end < start) {
      throw new BadRequestException('endDate must not be before startDate');
    }

    // The professional comes from the URL: it must belong to this clinic (cross-tenant IDOR).
    const professional = await this.professionalRepository.findOne({
      where: { id: professionalId, organization: { id: organizationId } },
    });
    if (!professional) {
      throw new NotFoundException('Professional not found');
    }

    await this.assertNoConflict(organizationId, professionalId, start, end);

    const appointment = this.appointmentRepository.create({
      ...fields,
      ...(options?.source && { source: options.source }),
      ...(options?.status && { status: options.status }),
      ...(options?.publicToken && { publicToken: options.publicToken }),
      startDate: start,
      endDate: end,
      service,
      client,
      organization: {
        id: organizationId,
      },
      professional,
    });

    const savedAppointment = await this.appointmentRepository.save(appointment);

    // Load full appointment with relations for email
    const fullAppointment = await this.appointmentRepository.findOne({
      where: { id: savedAppointment.id },
      relations: ['client', 'professional', 'organization'],
    });

    // Send emails (won't block if they fail)
    if (fullAppointment) {
      this.sendAppointmentEmails(
        fullAppointment,
        !options?.skipClientEmail,
      ).catch((error) => {
        console.error('Error sending appointment emails:', error);
      });
    }

    return savedAppointment;
  }

  // Same professional, not cancelled, start < other.end && end > other.start.
  // Touching intervals (10:00-10:30 vs 10:30-11:00) do not conflict.
  private async assertNoConflict(
    organizationId: string,
    professionalId: string,
    start: Date,
    end: Date,
    excludeId?: string,
  ) {
    const other = await this.appointmentRepository.findOne({
      where: {
        organization: { id: organizationId },
        professional: { id: professionalId },
        status: Not('cancelado'),
        startDate: LessThan(end),
        endDate: MoreThan(start),
        ...(excludeId && { id: Not(excludeId) }),
      },
    });
    if (other) {
      throw new ConflictException({
        statusCode: 409,
        code: 'APPOINTMENT_CONFLICT',
        message: 'Professional already has an appointment in this period',
        conflictStart: new Date(other.startDate).toISOString(),
      });
    }
  }

  private async findOwned(id: string, organizationId: string) {
    const appointment = await this.appointmentRepository.findOne({
      where: { id, organization: { id: organizationId } },
      relations: ['client', 'professional', 'organization', 'service'],
    });
    if (!appointment) {
      throw new NotFoundException('Appointment not found');
    }
    return appointment;
  }

  // Spread makes a plain object, so @Exclude no longer applies: drop the bearer token by hand.
  private toListItem(full: Appointment) {
    const { publicToken, ...appointment } = full;
    void publicToken;
    return {
      ...appointment,
      clientName: appointment.client?.name || 'Cliente não encontrado',
      clientEmail: appointment.client?.email || '',
      professionalName:
        appointment.professional?.name || 'Profissional não encontrado',
    };
  }

  async updateDetails(
    id: string,
    organizationId: string,
    data: UpdateAppointmentDto,
    actorUserId?: string,
  ) {
    const appointment = await this.findOwned(id, organizationId);

    const oldStart = new Date(appointment.startDate).getTime();
    const oldEnd = new Date(appointment.endDate).getTime();
    const oldProfessionalId = appointment.professional?.id;

    const start = data.startDate
      ? new Date(data.startDate)
      : appointment.startDate;
    const end = data.endDate ? new Date(data.endDate) : appointment.endDate;
    if (new Date(end) <= new Date(start)) {
      throw new BadRequestException('endDate must be after startDate');
    }

    if (data.professionalId && data.professionalId !== oldProfessionalId) {
      const professional = await this.professionalRepository.findOne({
        where: {
          id: data.professionalId,
          organization: { id: organizationId },
        },
      });
      if (!professional) {
        throw new NotFoundException('Professional not found');
      }
      appointment.professional = professional;
    }

    await this.assertNoConflict(
      organizationId,
      appointment.professional.id,
      new Date(start),
      new Date(end),
      id,
    );

    appointment.startDate = start;
    appointment.endDate = end;
    if (data.notes !== undefined) appointment.notes = data.notes;
    const saved = await this.appointmentRepository.save(appointment);
    if (saved.professional?.id !== oldProfessionalId) {
      await this.commissions.reconcile(organizationId, id, actorUserId);
    }

    const moved =
      new Date(start).getTime() !== oldStart ||
      new Date(end).getTime() !== oldEnd ||
      saved.professional?.id !== oldProfessionalId;
    if (moved && saved.client?.email) {
      this.sendRescheduledEmail(saved).catch((error) => {
        console.error('Error sending reschedule email:', error);
      });
    }

    return this.toListItem(saved);
  }

  async updateStatus(
    id: string,
    organizationId: string,
    status: AppointmentStatus,
    change: StatusChange = { by: 'staff', actor: SYSTEM },
  ) {
    const appointment = await this.findOwned(id, organizationId);
    const previous = appointment.status;
    const becameRealizado =
      status === 'realizado' && appointment.status !== 'realizado';
    appointment.status = status;
    // Price snapshot for the performance report: taken on entering realizado, dropped on leaving it.
    if (becameRealizado) {
      appointment.priceCents =
        appointment.service?.price == null
          ? null
          : Math.round(Number(appointment.service.price) * 100);
    } else if (status !== 'realizado') {
      appointment.priceCents = null;
    }
    // Status, deposit policy and audit trail commit together.
    const saved = await this.appointmentRepository.manager.transaction(
      async (em) => {
        const s = await em.save(appointment);
        if (previous !== status) {
          await this.deposits.onAppointmentStatus(
            em,
            s,
            status,
            change.by,
            change.actor,
          );
          if (status === 'cancelado') {
            await audit(
              em,
              organizationId,
              change.actor,
              'appointment.cancelled',
              { type: 'appointment', id },
              { by: change.by, from: previous },
            );
          }
        }
        return s;
      },
    );
    // State-based and idempotent: re-sending the same status heals a ledger write that failed.
    await this.commissions.reconcile(
      organizationId,
      id,
      change.actor.userId ?? undefined,
    );
    if (becameRealizado) {
      await this.osOutbox.enqueueOnRealizado(saved);
      await this.loyaltyOutbox.enqueue(saved, 'credit');
    } else if (previous === 'realizado' && status !== 'realizado') {
      await this.loyaltyOutbox.enqueue(saved, 'reversal');
    }
    return this.toListItem(saved);
  }

  private async sendRescheduledEmail(appointment: Appointment) {
    await this.emailService.sendAppointmentRescheduled({
      clientEmail: appointment.client.email as string,
      clientName: appointment.client.name,
      professionalName: appointment.professional.name,
      ...formatWhen(appointment.startDate, appointment.organization.timezone),
      organizationName: appointment.organization.name,
      organizationPhone: appointment.organization.phone,
      organizationEmail: appointment.organization.email,
    });
  }

  // Send appointment emails asynchronously
  private async sendAppointmentEmails(
    appointment: Appointment,
    toClient = true,
  ): Promise<void> {
    try {
      const { date: dateStr, time: timeStr } = formatWhen(
        appointment.startDate,
        appointment.organization.timezone,
      );

      // Send confirmation to client (clients may have no email)
      if (toClient && appointment.client.email) {
        await this.emailService.sendAppointmentConfirmation({
          clientEmail: appointment.client.email,
          clientName: appointment.client.name,
          professionalName: appointment.professional.name,
          date: dateStr,
          time: timeStr,
          organizationName: appointment.organization.name,
          organizationPhone: appointment.organization.phone,
          organizationEmail: appointment.organization.email,
        });
      }

      // Send notification to professional (only if email is available)
      if (appointment.professional.email) {
        await this.emailService.sendProfessionalNotification({
          professionalEmail: appointment.professional.email,
          professionalName: appointment.professional.name,
          clientName: appointment.client.name,
          date: dateStr,
          time: timeStr,
          organizationName: appointment.organization.name,
          organizationPhone: appointment.organization.phone,
          organizationEmail: appointment.organization.email,
        });
      }
    } catch (error) {
      console.error('Error in sendAppointmentEmails:', error);
      // Don't throw - emails failing shouldn't break appointment creation
    }
  }

  async findAppointments(organizationId: string) {
    const appointments = await this.appointmentRepository.find({
      where: { organization: { id: organizationId } },
      relations: ['client', 'professional', 'service', 'deposit'],
    });

    return appointments.map((appointment) => this.toListItem(appointment));
  }

  async findAppointmentsByProfessional(
    organizationId: string,
    professionalId: string,
  ) {
    const appointments = await this.appointmentRepository.find({
      where: {
        organization: {
          id: organizationId,
        },
        professional: {
          id: professionalId,
        },
      },
      relations: ['client', 'professional', 'service', 'deposit'],
    });

    // Retorna lista vazia se não houver agendamentos, não um erro
    return appointments;
  }
}
