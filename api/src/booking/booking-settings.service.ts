import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Not, Repository } from 'typeorm';
import { isValidSlug } from '../common/slug';
import { DepositService } from '../deposits/deposit.service';
import { normalizePixKey } from '../deposits/pix/pix-key';
import { normalizePixText } from '../deposits/pix/pix-brcode';
import {
  BookingSettings,
  bookingSettings,
  DepositSettings,
  depositSettings,
  Organization,
} from '../organizations/entities/organization.entity';
import { addDays, zonedToUtc } from './availability';
import { UpdateBookingSettingsDto } from './dto/booking-settings.dto';

// DTO instances carry every declared field (undefined when absent): never let those overwrite.
const defined = <T extends object>(o: T) =>
  Object.fromEntries(
    Object.entries(o).filter(([, v]) => v !== undefined),
  ) as Partial<T>;

const bad = (code: string, message: string) =>
  new BadRequestException({ statusCode: 400, code, message });

@Injectable()
export class BookingSettingsService {
  constructor(
    @InjectRepository(Organization)
    private readonly orgs: Repository<Organization>,
    @InjectDataSource() private readonly ds: DataSource,
    private readonly deposits: DepositService,
    private readonly config: ConfigService,
  ) {}

  private async org(id: string) {
    const org = await this.orgs.findOne({ where: { id } });
    if (!org) throw new NotFoundException('Organization not found');
    return org;
  }

  private view(org: Organization) {
    const base =
      this.config.get<string>('app.publicAppUrl') ??
      'https://agendador.softv.cloud';
    return {
      slug: org.slug,
      slugValid: isValidSlug(org.slug),
      link: `${base}/agendar/${org.slug}`,
      booking: bookingSettings(org),
      deposit: depositSettings(org),
      pix: org.pixKey
        ? {
            keyType: org.pixKeyType,
            key: org.pixKey,
            merchantName: org.pixMerchantName,
            city: org.pixCity,
          }
        : null,
    };
  }

  async get(organizationId: string) {
    return this.view(await this.org(organizationId));
  }

  async update(organizationId: string, dto: UpdateBookingSettingsDto) {
    const org = await this.org(organizationId);

    if (dto.slug !== undefined && dto.slug !== org.slug) {
      if (!isValidSlug(dto.slug))
        throw bad('INVALID_SLUG', 'Invalid or reserved slug');
      const taken = await this.orgs.findOne({
        where: { slug: dto.slug, id: Not(org.id) },
      });
      if (taken)
        throw new ConflictException({
          statusCode: 409,
          code: 'SLUG_TAKEN',
          message: 'Slug already in use',
        });
      org.slug = dto.slug;
    }

    if (dto.pix) {
      const key = normalizePixKey(dto.pix.keyType, dto.pix.key);
      const name = normalizePixText(dto.pix.merchantName, 25);
      const city = normalizePixText(dto.pix.city, 15);
      if (!key) throw bad('INVALID_PIX_KEY', 'Invalid Pix key for its type');
      if (!name || !city)
        throw bad(
          'INVALID_PIX_MERCHANT',
          'Receiver name and city are required',
        );
      Object.assign(org, {
        pixKeyType: dto.pix.keyType,
        pixKey: key,
        pixMerchantName: name,
        pixCity: city,
      });
    }

    const { slug: _s, pix: _p, deposit, ...bookingFields } = dto;
    void _s;
    void _p;
    const booking: BookingSettings = {
      ...bookingSettings(org),
      ...defined(bookingFields),
    };
    const dep: DepositSettings = {
      ...depositSettings(org),
      ...defined(deposit ?? {}),
    };

    if (booking.publicEnabled && !isValidSlug(org.slug)) {
      throw bad(
        'INVALID_SLUG',
        'Fix the slug before turning the public link on',
      );
    }
    if (dep.enabled) {
      if (!org.pixKey)
        throw bad(
          'DEPOSIT_NEEDS_PIX',
          'Set the Pix key before turning the deposit on',
        );
      if (dep.kind === 'percent' && (dep.value < 1 || dep.value > 100)) {
        throw bad('INVALID_DEPOSIT_VALUE', 'Percent must be 1-100');
      }
      if (dep.value < 1)
        throw bad('INVALID_DEPOSIT_VALUE', 'Deposit value is required');
    }
    // keep the other keys of the same jsonb (reminders, whatsappBooking)
    org.settings = { ...org.settings, booking, deposit: dep };
    try {
      await this.orgs.save(org);
    } catch (err) {
      if (
        (err as { driverError?: { code?: string } }).driverError?.code ===
        '23505'
      ) {
        throw new ConflictException({
          statusCode: 409,
          code: 'SLUG_TAKEN',
          message: 'Slug already in use',
        });
      }
      throw err;
    }
    return this.view(org);
  }

  private period(org: Organization, from: string, to: string) {
    if (from > to) throw bad('INVALID_PERIOD', 'from must be before to');
    return {
      start: zonedToUtc(from, '00:00', org.timezone),
      end: zonedToUtc(addDays(to, 1), '00:00', org.timezone),
    };
  }

  async report(organizationId: string, from: string, to: string) {
    const org = await this.org(organizationId);
    const { start, end } = this.period(org, from, to);
    return this.deposits.report(org.id, start, end);
  }

  /** Product metrics (PRD AC34): bookings by origin, no-show rate with/without deposit, time to pay. */
  async metrics(organizationId: string, from: string, to: string) {
    const org = await this.org(organizationId);
    const { start, end } = this.period(org, from, to);
    const bySource = await this.ds.query<{ source: string; count: number }[]>(
      `SELECT "source", COUNT(*)::int AS "count" FROM "appointments"
        WHERE "organizationId" = $1 AND "createdAt" >= $2 AND "createdAt" < $3 GROUP BY "source"`,
      [org.id, start, end],
    );
    const [noShow] = await this.ds.query<
      {
        withDeposit: number;
        withDepositNoShow: number;
        withoutDeposit: number;
        withoutDepositNoShow: number;
      }[]
    >(
      `SELECT
         COUNT(*) FILTER (WHERE d."confirmedAt" IS NOT NULL)::int AS "withDeposit",
         COUNT(*) FILTER (WHERE d."confirmedAt" IS NOT NULL AND a."status" = 'faltou')::int AS "withDepositNoShow",
         COUNT(*) FILTER (WHERE d."confirmedAt" IS NULL)::int AS "withoutDeposit",
         COUNT(*) FILTER (WHERE d."confirmedAt" IS NULL AND a."status" = 'faltou')::int AS "withoutDepositNoShow"
       FROM "appointments" a LEFT JOIN "appointment_deposits" d ON d."appointmentId" = a."id"
       WHERE a."organizationId" = $1 AND a."startDate" >= $2 AND a."startDate" < $3
         AND a."status" IN ('realizado', 'faltou')`,
      [org.id, start, end],
    );
    const [pay] = await this.ds.query<{ medianMinutes: number | null }[]>(
      `SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM ("confirmedAt" - "createdAt")) / 60)::float AS "medianMinutes"
         FROM "appointment_deposits"
        WHERE "organizationId" = $1 AND "confirmedAt" >= $2 AND "confirmedAt" < $3`,
      [org.id, start, end],
    );
    const rate = (n: number, total: number) => (total ? n / total : null);
    const counts = { agenda: 0, link_publico: 0, whatsapp: 0 } as Record<
      string,
      number
    >;
    for (const r of bySource) counts[r.source] = r.count;
    return {
      bySource: counts,
      noShow: {
        ...noShow,
        withDepositRate: rate(noShow.withDepositNoShow, noShow.withDeposit),
        withoutDepositRate: rate(
          noShow.withoutDepositNoShow,
          noShow.withoutDeposit,
        ),
      },
      medianMinutesToPay:
        pay.medianMinutes === null ? null : Math.round(pay.medianMinutes),
    };
  }

  /** "Já paguei" not yet checked by the panel: shown prominently so a real payer is not left waiting. */
  async pendingDeposits(organizationId: string) {
    return this.ds.query<
      {
        appointmentId: string;
        startDate: Date;
        clientName: string;
        professionalName: string;
        serviceName: string | null;
        amountCents: number;
        customerReportedAt: Date;
        deadlineAt: Date;
      }[]
    >(
      `SELECT a."id" AS "appointmentId", a."startDate", c."name" AS "clientName", p."name" AS "professionalName",
              s."name" AS "serviceName", d."amountCents", d."customerReportedAt", d."deadlineAt"
         FROM "appointment_deposits" d
         JOIN "appointments" a ON a."id" = d."appointmentId"
         JOIN "clients" c ON c."id" = a."clientId"
         JOIN "professionals" p ON p."id" = a."professionalId"
         LEFT JOIN "services" s ON s."id" = a."serviceId"
        WHERE d."organizationId" = $1 AND d."status" = 'aguardando' AND d."customerReportedAt" IS NOT NULL
        ORDER BY d."customerReportedAt" ASC`,
      [organizationId],
    );
  }
}
