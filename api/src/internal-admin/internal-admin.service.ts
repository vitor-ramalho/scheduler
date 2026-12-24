import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { isUUID } from 'class-validator';
import { DataSource, Repository, SelectQueryBuilder } from 'typeorm';
import { BackofficeService } from '../backoffice/backoffice.service';
import { audit } from '../common/audit/audit';
import { Organization } from '../organizations/entities/organization.entity';
import { WhatsappConnectionService } from '../whatsapp/connection.service';
import { ConnectWhatsappDto } from '../whatsapp/dto/connect-whatsapp.dto';
import { adminError } from './admin-error';
import { ListTenantsQuery } from './dto';
import {
  STATUS_SQL,
  TENANT_STATUSES,
  TRANSITIONS,
  TenantAction,
  TenantStatus,
  tenantStatus,
} from './tenant-status';

export interface TenantSummary {
  id: string;
  name: string;
  document: string | null;
  slug: string | null;
  status: TenantStatus;
  createdAt: string;
  plan: { code: string; name: string } | null;
  ownerEmail: string | null;
}
export interface TenantUser {
  id: string;
  name: string;
  email: string;
  role: string;
  active: boolean;
}
export interface TenantDetail extends TenantSummary {
  users: TenantUser[];
  extra: Record<string, string | number | boolean | null>;
}

// Internal = owns the platform admin users, not a clinic: never listed or counted. Platform `role` 'admin'
// (what AdminGuard checks), not the clinic `orgRole`; prod's org is slug 'admin', so the role is the robust test.
const SYSTEM_SLUG = 'system-admin';
// Clinic admin first, then the oldest user: the person who signed the clinic up.
const OWNER_EMAIL_SQL = `(SELECT u.email FROM users u WHERE u."organizationId" = o.id
  ORDER BY (u."orgRole" = 'admin') DESC, u."createdAt" ASC LIMIT 1)`;
const digits = (s: string | null | undefined) =>
  s ? s.replace(/\D/g, '') || null : null;
const likeEscape = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

interface SummaryRow {
  id: string;
  name: string;
  identifier: string | null;
  slug: string;
  enabled: boolean;
  approvedAt: Date | null;
  createdAt: Date;
  ownerEmail: string | null;
}

@Injectable()
export class InternalAdminService {
  private readonly logger = new Logger('InternalAdmin');

  constructor(
    @InjectRepository(Organization)
    private readonly orgs: Repository<Organization>,
    @InjectDataSource() private readonly ds: DataSource,
    private readonly backoffice: BackofficeService,
    private readonly whatsapp: WhatsappConnectionService,
  ) {}

  health() {
    return {
      ok: true,
      product: 'agendador',
      version: process.env.npm_package_version || '1.0.0',
    };
  }

  async stats() {
    const row = await this.tenants()
      .select(
        TENANT_STATUSES.map(
          (s) => `COUNT(*) FILTER (WHERE ${STATUS_SQL[s]})::int AS "${s}"`,
        ).join(', '),
      )
      .getRawOne<Record<TenantStatus, number>>();
    return {
      tenants: {
        pending: row?.pending ?? 0,
        active: row?.active ?? 0,
        suspended: row?.suspended ?? 0,
      },
    };
  }

  async list(query: ListTenantsQuery) {
    const qb = this.tenants();
    if (query.status) qb.andWhere(STATUS_SQL[query.status]);
    if (query.q) {
      const q = `%${likeEscape(query.q)}%`;
      const d = digits(query.q);
      qb.andWhere(
        `(o.name ILIKE :q OR o.email ILIKE :q OR EXISTS (SELECT 1 FROM users u WHERE u."organizationId" = o.id AND u.email ILIKE :q)` +
          (d
            ? ` OR regexp_replace(COALESCE(o.identifier, ''), '\\D', '', 'g') LIKE :d`
            : '') +
          `)`,
        { q, d: d ? `%${d}%` : undefined },
      );
    }
    const total = await qb.getCount();
    const rows = await this.selectSummary(qb)
      .orderBy('o."createdAt"', 'DESC')
      .addOrderBy('o.id')
      .offset((query.page - 1) * query.pageSize)
      .limit(query.pageSize)
      .getRawMany<SummaryRow>();
    return { items: rows.map((r) => this.toSummary(r)), total };
  }

  async detail(id: string): Promise<TenantDetail> {
    const summary = await this.summary(id);
    const org = await this.orgs.findOne({
      where: { id },
      relations: { users: true },
      order: { users: { createdAt: 'ASC' } },
    });
    if (!org) throw this.notFound();
    const wa = await this.whatsapp.getPublic(id);
    return {
      ...summary,
      users: org.users.map((u) => ({
        id: u.id,
        name: `${u.firstName} ${u.lastName}`.trim(),
        email: u.email,
        role: u.orgRole,
        active: u.isActive,
      })),
      extra: {
        contactEmail: org.email ?? null,
        contactPhone: org.phone ?? null,
        timezone: org.timezone,
        approvedAt: org.approvedAt?.toISOString() ?? null,
        whatsappConnected: wa.connected,
        whatsappDisplayPhone: wa.connected ? (wa.displayPhone ?? null) : null,
      },
    };
  }

  async transition(
    id: string,
    action: TenantAction,
    actor: string,
    reason?: string,
  ): Promise<TenantSummary> {
    const current = await this.summary(id);
    const { from } = TRANSITIONS[action];
    if (current.status !== from) {
      throw adminError(
        409,
        'INVALID_TRANSITION',
        `Não é possível ${ACTION_PT[action]} uma empresa com status ${current.status}.`,
      );
    }
    // Delegated: the same code paths the old backoffice uses.
    if (action === 'suspend') await this.backoffice.disableOrganization(id);
    else await this.backoffice.enableOrganization(id);
    const data: Record<string, string> = reason ? { actor, reason } : { actor };
    await this.record(id, `tenant.${action}`, data);
    return this.summary(id);
  }

  async connectWhatsapp(id: string, dto: ConnectWhatsappDto, actor: string) {
    await this.summary(id);
    const result = await this.whatsapp.connect(id, dto);
    // Never the access token: only who and which number.
    await this.record(id, 'tenant.whatsapp.connect', {
      actor,
      displayPhone: dto.displayPhone,
    });
    return result;
  }

  async disconnectWhatsapp(id: string, actor: string) {
    await this.summary(id);
    await this.whatsapp.disconnect(id);
    await this.record(id, 'tenant.whatsapp.disconnect', { actor });
  }

  private async record(
    id: string,
    action: string,
    data: Record<string, string>,
  ) {
    await audit(
      this.ds.manager,
      id,
      { type: 'admin' },
      action,
      { type: 'organization', id },
      data,
    );
    this.logger.log(
      JSON.stringify({ event: action, tenantId: id, actor: data.actor }),
    );
  }

  private tenants() {
    return this.orgs
      .createQueryBuilder('o')
      .where('o.slug <> :sys', { sys: SYSTEM_SLUG })
      .andWhere(
        `NOT EXISTS (SELECT 1 FROM users pa WHERE pa."organizationId" = o.id AND upper(pa.role) = 'ADMIN')`,
      );
  }

  private selectSummary(qb: SelectQueryBuilder<Organization>) {
    return qb
      .select('o.id', 'id')
      .addSelect('o.name', 'name')
      .addSelect('o.identifier', 'identifier')
      .addSelect('o.slug', 'slug')
      .addSelect('o.enabled', 'enabled')
      .addSelect('o."approvedAt"', 'approvedAt')
      .addSelect('o."createdAt"', 'createdAt')
      .addSelect(OWNER_EMAIL_SQL, 'ownerEmail');
  }

  private async summary(id: string): Promise<TenantSummary> {
    if (!isUUID(id)) throw this.notFound();
    const row = await this.selectSummary(
      this.tenants().andWhere('o.id = :id', { id }),
    ).getRawOne<SummaryRow>();
    if (!row) throw this.notFound();
    return this.toSummary(row);
  }

  private toSummary(r: SummaryRow): TenantSummary {
    return {
      id: r.id,
      name: r.name,
      document: digits(r.identifier),
      slug: r.slug,
      status: tenantStatus(r),
      createdAt: r.createdAt.toISOString(),
      plan: null, // the Agendador has no plans yet
      ownerEmail: r.ownerEmail,
    };
  }

  private notFound() {
    return adminError(404, 'TENANT_NOT_FOUND', 'Empresa não encontrada.');
  }
}

const ACTION_PT: Record<TenantAction, string> = {
  approve: 'aprovar',
  suspend: 'suspender',
  reactivate: 'reativar',
};
