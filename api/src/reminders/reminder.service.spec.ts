import { ReminderService } from './reminder.service';

const NOW = new Date('2031-05-05T12:00:00Z');
const H = 3_600_000;

// In-memory stand-in for the reminder_log repository (UNIQUE + conditional update).
function fakeLogs() {
  const rows: Record<string, any>[] = [];
  const same = (r: any, k: any) =>
    r.appointmentId === k.appointmentId &&
    r.channel === k.channel &&
    r.kind === k.kind &&
    +r.appointmentStart === +k.appointmentStart;
  return {
    rows,
    query: jest.fn(async (sql: string, p: any[]) => {
      if (sql.trimStart().startsWith('UPDATE')) {
        const stale = (r: any) =>
          r.status === 'enviando' && Date.now() - r.updatedAt > 10 * 60_000;
        const hit = rows.find(
          (r) =>
            r.id === p[0] &&
            r.attempts < p[1] &&
            (r.status === 'falhou' || stale(r)),
        );
        if (!hit) return [];
        Object.assign(hit, {
          status: 'enviando',
          attempts: hit.attempts + 1,
          updatedAt: Date.now(),
        });
        return [{ id: hit.id }];
      }
      const row = {
        id: `log${rows.length + 1}`,
        appointmentId: p[0],
        organizationId: p[1],
        channel: p[2],
        kind: p[3],
        appointmentStart: p[4],
        status: p[5],
        attempts: 1,
        response: p[6],
        error: null,
        updatedAt: Date.now(),
      };
      if (rows.some((r) => same(r, row))) return [];
      rows.push(row);
      return [{ id: row.id }];
    }),
    findOne: jest.fn(async ({ where }: any) =>
      rows.find((r) => same(r, where)),
    ),
    update: jest.fn(async (crit: any, patch: any) => {
      const hit = rows.filter((r) =>
        typeof crit === 'string'
          ? r.id === crit
          : r.id === crit.id &&
            r.status === crit.status &&
            r.attempts < crit.attempts.value,
      );
      hit.forEach((r) => {
        const { attempts, ...rest } = patch;
        Object.assign(r, rest);
        if (attempts) r.attempts += 1;
      });
      return { affected: hit.length };
    }),
  };
}

function setup(
  over: { consent?: boolean; optOut?: boolean; approved?: boolean } = {},
) {
  const org = {
    id: 'org1',
    name: 'Clínica X',
    timezone: 'America/Sao_Paulo',
    enabled: true,
    settings: { reminders: { email: true, whatsapp: true, leadHours: [24] } },
  };
  const appt = (id: string, extra: object = {}) => ({
    id,
    status: 'agendado',
    source: 'agenda',
    startDate: new Date(NOW.getTime() + 20 * H),
    createdAt: new Date(NOW.getTime() - 48 * H),
    organization: org,
    professional: { name: 'Dr. João' },
    service: { name: 'Limpeza' },
    client: {
      name: 'Maria',
      email: 'm@x.com',
      phone: '(11) 98765-4321',
      waId: null,
      whatsappConsentAt: over.consent === false ? null : new Date(),
      whatsappOptOutAt: over.optOut ? new Date() : null,
    },
    ...extra,
  });
  const logs = fakeLogs();
  const data = { due: [] as any[], created: [] as any[] };
  const deps = {
    orgs: { find: jest.fn().mockResolvedValue([org]) },
    appointments: {
      find: jest.fn(async ({ where }: any) =>
        where.source ? data.created : data.due,
      ),
    },
    connections: {
      refreshTemplates: jest.fn(),
      resolveByOrganizationId: jest
        .fn()
        .mockResolvedValue({ phoneNumberId: 'pn', accessToken: 'tok' }),
      isTemplateApproved: jest.fn().mockResolvedValue(over.approved !== false),
    },
    api: { sendTemplate: jest.fn().mockResolvedValue('wamid.1') },
    email: { sendAppointmentReminder: jest.fn().mockResolvedValue('<mid>') },
  };
  const service = new ReminderService(
    logs as any,
    deps.appointments as any,
    deps.orgs as any,
    deps.connections as any,
    deps.api as any,
    deps.email as any,
  );
  return { service, logs, data, deps, appt, org };
}

describe('ReminderService', () => {
  it('L-AC1: two runs (also concurrent) send one email and one WhatsApp', async () => {
    const { service, data, deps, appt, logs } = setup();
    data.due = [appt('a1')];
    await service.runOnce(NOW);
    await Promise.all([service.runOnce(NOW), service.runOnce(NOW)]);
    expect(deps.email.sendAppointmentReminder).toHaveBeenCalledTimes(1);
    expect(deps.api.sendTemplate).toHaveBeenCalledTimes(1);
    expect(logs.rows.map((r) => r.status)).toEqual(['enviado', 'enviado']);
    expect(logs.rows[1].providerMessageId).toBe('wamid.1');
  });

  it('sends the template with params in order, clinic tz, and the 55 phone', async () => {
    const { service, data, deps, appt } = setup();
    data.due = [appt('a1', { startDate: new Date('2031-05-06T01:30:00Z') })];
    await service.runOnce(NOW);
    expect(deps.api.sendTemplate).toHaveBeenCalledWith(
      { phoneNumberId: 'pn', accessToken: 'tok' },
      '5511987654321',
      'lembrete_consulta',
      'pt_BR',
      [
        'Maria',
        'Limpeza',
        'Dr. João',
        expect.stringContaining('5 de maio'),
        '22:30',
        'Clínica X',
      ],
    );
  });

  it('L-AC4: no consent or opted out gets email only', async () => {
    for (const over of [{ consent: false }, { optOut: true }]) {
      const { service, data, deps, appt } = setup(over);
      data.due = [appt('a1')];
      await service.runOnce(NOW);
      expect(deps.email.sendAppointmentReminder).toHaveBeenCalledTimes(1);
      expect(deps.api.sendTemplate).not.toHaveBeenCalled();
    }
  });

  it('template not approved: email only', async () => {
    const { service, data, deps, appt } = setup({ approved: false });
    data.due = [appt('a1')];
    await service.runOnce(NOW);
    expect(deps.email.sendAppointmentReminder).toHaveBeenCalledTimes(1);
    expect(deps.api.sendTemplate).not.toHaveBeenCalled();
  });

  it('skips an appointment created inside the window', async () => {
    const { service, data, deps, appt } = setup();
    data.due = [appt('a1', { createdAt: new Date(NOW.getTime() - 2 * H) })];
    await service.runOnce(NOW);
    expect(deps.email.sendAppointmentReminder).not.toHaveBeenCalled();
    expect(deps.api.sendTemplate).not.toHaveBeenCalled();
  });

  it('L-AC5: failure is logged with the reason, retried up to 3 attempts, never throws', async () => {
    const { service, data, deps, appt, logs } = setup();
    data.due = [appt('a1')];
    deps.api.sendTemplate.mockRejectedValue(new Error('(#131030) not allowed'));
    for (let i = 0; i < 5; i++) await service.runOnce(NOW);
    const wa = logs.rows.find((r) => r.channel === 'whatsapp')!;
    expect(wa).toMatchObject({
      status: 'falhou',
      attempts: 3,
      error: '(#131030) not allowed',
    });
    expect(deps.api.sendTemplate).toHaveBeenCalledTimes(3);
    expect(deps.email.sendAppointmentReminder).toHaveBeenCalledTimes(1);
  });

  it('a failing email is logged too and does not stop WhatsApp', async () => {
    const { service, data, deps, appt, logs } = setup();
    data.due = [appt('a1')];
    deps.email.sendAppointmentReminder.mockRejectedValue(
      new Error('smtp down'),
    );
    await service.runOnce(NOW);
    expect(deps.api.sendTemplate).toHaveBeenCalledTimes(1);
    expect(logs.rows.find((r) => r.channel === 'email')).toMatchObject({
      status: 'falhou',
      error: 'smtp down',
    });
  });

  it('whatsapp setting off: email only, no connection lookup', async () => {
    const { service, data, deps, appt, org } = setup();
    org.settings.reminders.whatsapp = false;
    data.due = [appt('a1')];
    await service.runOnce(NOW);
    expect(deps.connections.resolveByOrganizationId).not.toHaveBeenCalled();
    expect(deps.api.sendTemplate).not.toHaveBeenCalled();
    expect(deps.email.sendAppointmentReminder).toHaveBeenCalledTimes(1);
  });

  describe('confirmacao (task 13)', () => {
    it('sends the confirmation template once, WhatsApp only', async () => {
      const { service, data, deps, appt, logs } = setup();
      data.created = [
        appt('a2', { createdAt: new Date(NOW.getTime() - 5 * 60_000) }),
      ];
      await service.runOnce(NOW);
      await service.runOnce(NOW);
      expect(deps.api.sendTemplate).toHaveBeenCalledTimes(1);
      expect(deps.api.sendTemplate.mock.calls[0][2]).toBe(
        'confirmacao_agendamento',
      );
      expect(deps.email.sendAppointmentReminder).not.toHaveBeenCalled();
      expect(logs.rows[0].kind).toBe('confirmacao');
    });

    it('without consent: nothing', async () => {
      const { service, data, deps, appt } = setup({ consent: false });
      data.created = [appt('a2')];
      await service.runOnce(NOW);
      expect(deps.api.sendTemplate).not.toHaveBeenCalled();
    });

    it('queries only agenda appointments created in the last hour', async () => {
      const { service, deps } = setup();
      await service.runOnce(NOW);
      const where = deps.appointments.find.mock.calls
        .map((c) => c[0].where)
        .find((w) => w.source);
      expect(where.source).toBe('agenda');
      expect(where.createdAt.value).toEqual(new Date(NOW.getTime() - H));
    });
  });
});
