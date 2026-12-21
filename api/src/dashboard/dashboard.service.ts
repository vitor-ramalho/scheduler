import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  Repository,
  And,
  In,
  LessThan,
  MoreThan,
  MoreThanOrEqual,
  Not,
} from 'typeorm';
import { Appointment } from '../appointments/entities/appointment.entity';
import { Client } from '../clients/entities/client.entity';
import { Professional } from '../professional/entities/professional.entity';
import {
  CLINIC_TIME_ZONE,
  clinicDayRange,
  clinicMonthRange,
} from '../common/time/clinic-time';

/** [from, to) as a find operator; day/month bounds are clinic-time instants. */
const within = (from: Date, to: Date) =>
  And(MoreThanOrEqual(from), LessThan(to));

@Injectable()
export class DashboardService {
  constructor(
    @InjectRepository(Appointment)
    private appointmentRepository: Repository<Appointment>,
    @InjectRepository(Client)
    private clientRepository: Repository<Client>,
    @InjectRepository(Professional)
    private professionalRepository: Repository<Professional>,
  ) {}

  async getDashboardStats(organizationId: string) {
    const now = new Date();
    const [startOfDay, endOfDay] = clinicDayRange(now);

    const [
      totalClients,
      totalProfessionals,
      todayAppointments,
      totalAppointments,
      noShowsThisMonth,
    ] = await Promise.all([
      this.clientRepository.count({
        where: { organization: { id: organizationId } },
      }),
      this.professionalRepository.count({
        where: { organization: { id: organizationId } },
      }),
      this.appointmentRepository.count({
        where: {
          organization: { id: organizationId },
          startDate: within(startOfDay, endOfDay),
          status: Not('cancelado'),
        },
      }),
      this.appointmentRepository.count({
        where: {
          organization: { id: organizationId },
          status: Not('cancelado'),
        },
      }),
      this.appointmentRepository.count({
        where: {
          organization: { id: organizationId },
          status: 'faltou',
          startDate: within(...clinicMonthRange(now)),
        },
      }),
    ]);

    return {
      totalClients,
      totalProfessionals,
      todayAppointments,
      totalAppointments,
      noShowsThisMonth,
    };
  }

  async getRecentAppointments(organizationId: string) {
    const appointments = await this.appointmentRepository.find({
      where: { organization: { id: organizationId } },
      order: { createdAt: 'DESC' },
      take: 5,
      relations: ['client', 'professional'],
    });

    return appointments.map((appointment) => ({
      id: appointment.id,
      clientName: appointment.client?.name || 'Unknown Client',
      professionalName:
        appointment.professional?.name || 'Unknown Professional',
      startDate: appointment.startDate,
      endDate: appointment.endDate,
    }));
  }

  async getUpcomingAppointments(organizationId: string) {
    const now = new Date();
    const [startOfDay, endOfDay] = clinicDayRange(now);

    // today's appointments not yet over: an in-progress one stays until its end time
    const appointments = await this.appointmentRepository.find({
      where: {
        organization: { id: organizationId },
        status: Not('cancelado'),
        startDate: within(startOfDay, endOfDay),
        endDate: MoreThan(now),
      },
      order: { startDate: 'ASC' },
      take: 10,
      relations: ['client', 'professional'],
    });

    return appointments.map((appointment) => ({
      id: appointment.id,
      clientName: appointment.client?.name || 'Unknown Client',
      professionalName:
        appointment.professional?.name || 'Unknown Professional',
      startDate: appointment.startDate,
      endDate: appointment.endDate,
      status: appointment.status,
    }));
  }

  /**
   * Atendimentos (appointments that took place) per clinic month, last 6 months. An appointment
   * counts once its start time has passed, unless it was cancelled or a no-show; future
   * agendado/confirmado are not atendimentos yet. Past ones not marked "realizado" still count,
   * since marking realizado is optional in the agenda.
   */
  async getMonthlyStats(organizationId: string) {
    const now = new Date();
    const months = [-5, -4, -3, -2, -1, 0].map((i) => clinicMonthRange(now, i));

    // shortcut: 6 small COUNT queries; switch to one GROUP BY date_trunc if the window grows.
    return Promise.all(
      months.map(async ([start, end]) => ({
        month: start.toLocaleDateString('pt-BR', {
          month: 'short',
          year: 'numeric',
          timeZone: CLINIC_TIME_ZONE,
        }),
        appointments: await this.appointmentRepository.count({
          where: {
            organization: { id: organizationId },
            status: Not(In(['cancelado', 'faltou'])),
            startDate: within(start, end < now ? end : now),
          },
        }),
      })),
    );
  }
}
