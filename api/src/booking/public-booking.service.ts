import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomBytes } from 'node:crypto';
import { In, IsNull, Not, QueryFailedError, Repository } from 'typeorm';
import { AppointmentsService } from '../appointments/appointments.service';
import {
  Appointment,
  AppointmentStatus,
} from '../appointments/entities/appointment.entity';
import { audit, CUSTOMER } from '../common/audit/audit';
import { formatWhen } from '../common/format-when';
import { createRateLimiter } from '../common/rate-limit';
import { isValidSlug } from '../common/slug';
import { canCharge, DepositService } from '../deposits/deposit.service';
import { depositCents } from '../deposits/deposit-rules';
import { AppointmentDeposit } from '../deposits/entities/appointment-deposit.entity';
import {
  bookingSettings,
  depositSettings,
  Organization,
} from '../organizations/entities/organization.entity';
import { Professional } from '../professional/entities/professional.entity';
import { mobileBR } from '../whatsapp/phone';
import { BookingNotifier } from './booking-notifier';
import { DepositExpiry } from './deposit-expiry';
import { BookingService, SlotTakenError } from './booking.service';
import { CreatePublicBookingDto } from './dto/public-booking.dto';
import { localDate } from './availability';

const MIN = 60_000;
const HOUR = 60 * MIN;
const ACTIVE: AppointmentStatus[] = [
  'agendado',
  'confirmado',
  'aguardando_sinal',
];

// PRD AC10. shortcut: in-memory, per process (see common/rate-limit.ts).
const readsByIp = createRateLimiter(60, MIN);
const bookingsByIp = createRateLimiter(5, 10 * MIN);
const bookingsByPhone = createRateLimiter(3, HOUR);
const actionsByToken = createRateLimiter(20, 10 * MIN);

export class PublicError extends ConflictException {
  constructor(code: string, message: string) {
    super({ statusCode: 409, code, message });
  }
}

const tooMany = () =>
  new HttpException(
    { statusCode: 429, code: 'RATE_LIMITED', message: 'Too many requests' },
    HttpStatus.TOO_MANY_REQUESTS,
  );

/** 256-bit bearer token of the customer's booking page (PRD AC12: >= 128 bits). */
export const newPublicToken = () => randomBytes(32).toString('base64url');

/**
 * Public (no login) booking page. Every lookup goes through the slug (org) or the token
 * (one appointment), and the answer only carries business data + what the customer typed.
 */
@Injectable()
export class PublicBookingService {
  private readonly logger = new Logger(PublicBookingService.name);

  constructor(
    @InjectRepository(Organization)
    private readonly orgs: Repository<Organization>,
    @InjectRepository(Appointment)
    private readonly appointments: Repository<Appointment>,
    @InjectRepository(Professional)
    private readonly professionals: Repository<Professional>,
    private readonly booking: BookingService,
    private readonly appointmentsService: AppointmentsService,
    private readonly deposits: DepositService,
    private readonly notifier: BookingNotifier,
    private readonly expiry: DepositExpiry,
  ) {}

  limitRead(ip: string) {
    if (readsByIp(`ip:${ip}`)) throw tooMany();
  }

  /** Same 404 for unknown slug, disabled org and link turned off (AC2: never says which). */
  async org(slug: string) {
    const org = isValidSlug(slug)
      ? await this.orgs.findOne({ where: { slug } })
      : null;
    if (!org || !org.enabled || !bookingSettings(org).publicEnabled) {
      throw new NotFoundException('Page not found');
    }
    return org;
  }

  async profile(slug: string) {
    const org = await this.org(slug);
    const b = bookingSettings(org);
    const services = await this.booking.listServices(org.id);
    const dep = depositSettings(org);
    return {
      slug: org.slug,
      name: org.name,
      address: org.address ?? null,
      phone: org.phone ?? null,
      color: b.color,
      logoUrl: b.logoUrl,
      description: b.description,
      timezone: org.timezone,
      cancelMinNoticeH: b.cancelMinNoticeH,
      deposit: canCharge(org)
        ? { policyText: dep.policyText, refundMinNoticeH: dep.refundMinNoticeH }
        : null,
      services: services.map((s) => ({
        id: s.id,
        name: s.name,
        durationMin: s.durationMin,
        price: s.hidePrice ? null : s.price,
        professionals: s.professionals
          .filter(
            (p) =>
              (p.workingHours?.length ?? 0) > 0 && p.onlineVisible !== false,
          )
          .sort((a, z) => a.name.localeCompare(z.name))
          .map((p) => ({ id: p.id, name: p.name })),
      })),
    };
  }

  async days(slug: string, serviceId: string, professionalId: string) {
    const org = await this.org(slug);
    return {
      days: await this.booking.listDays(org.id, serviceId, professionalId),
    };
  }

  async slots(
    slug: string,
    serviceId: string,
    professionalId: string,
    date: string,
  ) {
    const org = await this.org(slug);
    const slots = await this.booking.listSlots(
      org.id,
      serviceId,
      professionalId,
      date,
    );
    return {
      slots: slots.map((s) => ({
        start: s.start.toISOString(),
        professionalId: s.professionalId,
      })),
    };
  }

  async create(slug: string, dto: CreatePublicBookingDto, ip: string) {
    // captcha: plug a third-party challenge here (v1 has none: honeypot + rate limits only).
    if (dto.website?.trim()) throw new BadRequestException('Invalid request');
    const phone = mobileBR(dto.phone);
    if (!phone)
      throw new BadRequestException({
        statusCode: 400,
        code: 'INVALID_PHONE',
        message: 'Invalid mobile phone',
      });
    if (bookingsByIp(`ip:${ip}`) || bookingsByPhone(`phone:${phone}`))
      throw tooMany();

    const org = await this.org(slug);
    const start = new Date(dto.start);
    const services = await this.booking.listServices(org.id);
    const service = services.find((s) => s.id === dto.serviceId);
    if (!service) throw new NotFoundException('Service not found');

    // Resolve "qualquer um" now: the deposit rule depends on the professional.
    const offered = await this.booking.listSlots(
      org.id,
      service.id,
      dto.professionalId,
      localDate(start, org.timezone),
    );
    const slot = offered.find((s) => s.start.getTime() === start.getTime());
    if (!slot)
      throw new PublicError('SLOT_TAKEN', 'This time is no longer available');

    const client = await this.booking.findOrCreateClientByPhone(
      org.id,
      `55${phone}`,
      dto.name,
      {
        source: 'link_publico',
        consent: dto.consent,
        email: dto.email ?? null,
      },
    );
    if (!client) throw new BadRequestException('Name is required');

    const duplicate = await this.appointments.count({
      where: {
        client: { id: client.id },
        startDate: start,
        publicToken: Not(IsNull()),
        status: In(ACTIVE),
      },
    });
    if (duplicate > 0)
      throw new PublicError(
        'DUPLICATE_BOOKING',
        'You already have a booking at this time',
      );

    const professional = await this.professionals.findOneOrFail({
      where: { id: slot.professionalId },
    });
    const cents = canCharge(org)
      ? depositCents({
          org: depositSettings(org),
          service: { price: service.price, deposit: service.deposit },
          professional: { depositMode: professional.depositMode },
          isNewClient: await this.booking.isNewClient(org.id, client.id),
        })
      : 0;

    let appointment: Appointment;
    try {
      appointment = await this.booking.book(org.id, {
        serviceId: service.id,
        professionalId: slot.professionalId,
        start,
        clientId: client.id,
        source: 'link_publico',
        status: cents > 0 ? 'aguardando_sinal' : 'confirmado',
        publicToken: newPublicToken(),
        skipClientEmail: true,
      });
    } catch (err) {
      if (err instanceof SlotTakenError)
        throw new PublicError('SLOT_TAKEN', 'This time is no longer available');
      if (
        err instanceof QueryFailedError &&
        (err.driverError as { constraint?: string })?.constraint ===
          'UQ_appointments_public_client_start'
      ) {
        throw new PublicError(
          'DUPLICATE_BOOKING',
          'You already have a booking at this time',
        );
      }
      throw err;
    }

    let deposit: AppointmentDeposit | null = null;
    if (cents > 0) {
      try {
        deposit = await this.deposits.open(org, appointment, cents);
      } catch (err) {
        // Never leave a held slot without a way to pay: undo the booking.
        await this.appointments.update(appointment.id, { status: 'cancelado' });
        this.logger.error(
          `Deposit open failed for ${appointment.id}: ${String(err)}`,
        );
        throw err;
      }
    }

    void this.notifier.bookingCreated(appointment, deposit);
    void this.booking.notifyReception(
      org.id,
      'Novo agendamento pelo link público',
      [
        `Cliente: ${appointment.client.name}`,
        `Serviço: ${service.name} com ${appointment.professional.name}`,
        `Horário: ${this.when(appointment)}`,
        ...(deposit
          ? [
              `Aguardando sinal de R$ ${(deposit.amountCents / 100).toFixed(2).replace('.', ',')}`,
            ]
          : []),
      ],
    );
    return { token: appointment.publicToken, status: appointment.status };
  }

  // ---- booking page (token) ----

  private async byToken(token: string) {
    if (!/^[A-Za-z0-9_-]{43}$/.test(token))
      throw new NotFoundException('Booking not found');
    if (actionsByToken(`t:${token}`)) throw tooMany();
    const find = () =>
      this.appointments.findOne({
        where: { publicToken: token },
        relations: [
          'client',
          'professional',
          'service',
          'organization',
          'deposit',
        ],
      });
    let a = await find();
    if (!a) throw new NotFoundException('Booking not found');
    // Lazy expiry so the page never shows a hold that already ran out.
    if (a.status === 'aguardando_sinal') {
      await this.expiry.run(a.organization.id);
      a = (await find()) as Appointment;
    }
    return a;
  }

  private canChange(a: Appointment, now = new Date()) {
    const notice = bookingSettings(a.organization).cancelMinNoticeH * HOUR;
    return (
      ACTIVE.includes(a.status) &&
      new Date(a.startDate).getTime() - now.getTime() >= notice
    );
  }

  private when(a: Appointment) {
    const { date, time } = formatWhen(a.startDate, a.organization.timezone);
    return `${date} às ${time}`;
  }

  async view(token: string) {
    const a = await this.byToken(token);
    const b = bookingSettings(a.organization);
    const d = a.deposit;
    // No client data at all: the token holder may have typed someone else's phone.
    return {
      slug: a.organization.slug,
      organization: {
        name: a.organization.name,
        address: a.organization.address ?? null,
        phone: a.organization.phone ?? null,
        color: b.color,
        logoUrl: b.logoUrl,
        timezone: a.organization.timezone,
      },
      status: a.status,
      start: new Date(a.startDate).toISOString(),
      end: new Date(a.endDate).toISOString(),
      service: a.service
        ? {
            id: a.service.id,
            name: a.service.name,
            durationMin: a.service.durationMin,
            price: a.service.hidePrice ? null : a.service.price,
          }
        : null,
      professional: { id: a.professional.id, name: a.professional.name },
      canChange: this.canChange(a),
      cancelMinNoticeH: b.cancelMinNoticeH,
      deposit: d
        ? {
            amountCents: d.amountCents,
            status: d.status,
            deadlineAt: d.deadlineAt.toISOString(),
            reported: !!d.customerReportedAt,
            brCode: d.status === 'aguardando' ? d.brCode : null,
            policyText: d.policyText,
            refundMinNoticeH: d.refundMinNoticeH,
          }
        : null,
    };
  }

  async reportPaid(token: string) {
    const a = await this.byToken(token);
    if (a.status !== 'aguardando_sinal')
      throw new PublicError('DEPOSIT_NOT_PENDING', 'Nothing to pay');
    const { changed } = await this.deposits.reportPaid(a);
    if (changed) {
      void this.booking.notifyReception(
        a.organization.id,
        'Cliente informou o pagamento do sinal',
        [
          `Cliente: ${a.client.name}`,
          `Horário: ${this.when(a)}`,
          'Confira o Pix recebido e confirme o sinal na Agenda.',
        ],
      );
    }
    return this.view(token);
  }

  async cancel(token: string) {
    const a = await this.byToken(token);
    if (!this.canChange(a))
      throw new PublicError(
        'TOO_LATE',
        'This booking can no longer be changed online',
      );
    await this.appointmentsService.updateStatus(
      a.id,
      a.organization.id,
      'cancelado',
      { by: 'customer', actor: CUSTOMER },
    );
    void this.booking.notifyReception(
      a.organization.id,
      'Cliente cancelou pelo link público',
      [`Cliente: ${a.client.name}`, `Horário: ${this.when(a)}`],
    );
    return this.view(token);
  }

  async rescheduleDays(token: string) {
    const a = await this.changeable(token);
    return {
      days: await this.booking.listDays(
        a.organization.id,
        a.service!.id,
        a.professional.id,
        undefined,
        a.id,
      ),
    };
  }

  async rescheduleSlots(token: string, date: string) {
    const a = await this.changeable(token);
    const slots = await this.booking.listSlots(
      a.organization.id,
      a.service!.id,
      a.professional.id,
      date,
      a.id,
    );
    return {
      slots: slots.map((s) => ({
        start: s.start.toISOString(),
        professionalId: s.professionalId,
      })),
    };
  }

  async reschedule(token: string, startIso: string) {
    const a = await this.changeable(token);
    const start = new Date(startIso);
    const offered = await this.booking.listSlots(
      a.organization.id,
      a.service!.id,
      a.professional.id,
      localDate(start, a.organization.timezone),
      a.id,
    );
    if (!offered.some((s) => s.start.getTime() === start.getTime())) {
      throw new PublicError('SLOT_TAKEN', 'This time is no longer available');
    }
    const from = new Date(a.startDate).toISOString();
    try {
      await this.appointmentsService.updateDetails(a.id, a.organization.id, {
        startDate: start.toISOString(),
        endDate: new Date(
          start.getTime() + a.service!.durationMin * MIN,
        ).toISOString(),
      });
    } catch (err) {
      if (err instanceof ConflictException || err instanceof QueryFailedError) {
        throw new PublicError('SLOT_TAKEN', 'This time is no longer available');
      }
      throw err;
    }
    await audit(
      this.appointments.manager,
      a.organization.id,
      CUSTOMER,
      'appointment.rescheduled',
      { type: 'appointment', id: a.id },
      { from, to: start.toISOString() },
    );
    const moved = await this.appointments.findOneOrFail({
      where: { id: a.id },
      relations: ['client', 'organization'],
    });
    void this.booking.notifyReception(
      a.organization.id,
      'Cliente remarcou pelo link público',
      [
        `Cliente: ${a.client.name}`,
        `De: ${this.when(a)}`,
        `Para: ${this.when(moved)}`,
      ],
    );
    return this.view(token);
  }

  private async changeable(token: string) {
    const a = await this.byToken(token);
    if (!this.canChange(a) || !a.service)
      throw new PublicError(
        'TOO_LATE',
        'This booking can no longer be changed online',
      );
    return a;
  }
}
