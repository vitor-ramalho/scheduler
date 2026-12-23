import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { clinicDateRange } from '../common/time/clinic-time';
import { Professional } from '../professional/entities/professional.entity';
import { aggregatePerformance, PerformanceRow } from './performance';

@Injectable()
export class PerformanceService {
  constructor(private readonly dataSource: DataSource) {}

  /** Inclusive clinic calendar dates; reads appointments only (price snapshot), never the commission ledger. */
  async report(organizationId: string, from: string, to: string) {
    const [start, end] = clinicDateRange(from, to);
    const [professionals, rows] = await Promise.all([
      this.dataSource.manager.find(Professional, {
        where: { organization: { id: organizationId } },
        order: { name: 'ASC' },
      }),
      this.dataSource.query<PerformanceRow[]>(
        `SELECT a."id" AS "appointmentId", a."professionalId", a."startDate", a."status", a."priceCents",
                s."name" AS "serviceName", c."name" AS "clientName"
           FROM "appointments" a
           LEFT JOIN "services" s ON s."id" = a."serviceId"
           LEFT JOIN "clients" c ON c."id" = a."clientId"
          WHERE a."organizationId" = $1 AND a."startDate" >= $2 AND a."startDate" < $3
            AND a."status" IN ('realizado', 'faltou', 'cancelado')
          ORDER BY a."startDate"`,
        [organizationId, start, end],
      ),
    ]);
    return {
      from,
      to,
      ...aggregatePerformance(
        professionals.map((p) => ({ id: p.id, name: p.name })),
        rows,
      ),
    };
  }
}
