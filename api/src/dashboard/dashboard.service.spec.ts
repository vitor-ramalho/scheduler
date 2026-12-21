import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DashboardService } from './dashboard.service';
import { Appointment } from '../appointments/entities/appointment.entity';
import { Client } from '../clients/entities/client.entity';
import { Professional } from '../professional/entities/professional.entity';

describe('DashboardService.getDashboardStats', () => {
  const count = () => ({
    count: jest.fn().mockResolvedValue(3),
    find: jest.fn().mockResolvedValue([]),
  });
  let appointments: { count: jest.Mock; find: jest.Mock };
  let service: DashboardService;

  beforeEach(async () => {
    appointments = count();
    const module = await Test.createTestingModule({
      providers: [
        DashboardService,
        { provide: getRepositoryToken(Appointment), useValue: appointments },
        { provide: getRepositoryToken(Client), useValue: count() },
        { provide: getRepositoryToken(Professional), useValue: count() },
      ],
    }).compile();
    service = module.get(DashboardService);
  });

  it('excludes cancelled from today/total and counts no-shows this month', async () => {
    const stats = await service.getDashboardStats('org-1');

    const [today, total, noShows] = appointments.count.mock.calls.map(
      (c) => c[0].where,
    );
    // typeorm FindOperator(not, 'cancelado')
    expect(today.status.type).toBe('not');
    expect(today.status.value).toBe('cancelado');
    expect(total.status.value).toBe('cancelado');
    expect(noShows.status).toBe('faltou');
    expect(noShows.organization).toEqual({ id: 'org-1' });
    expect(stats.noShowsThisMonth).toBe(3);
  });

  it('upcoming carries each appointment status', async () => {
    appointments.find.mockResolvedValue([
      {
        id: 'a1',
        status: 'confirmado',
        startDate: new Date(),
        endDate: new Date(),
        client: { name: 'Ana' },
        professional: { name: 'Bia' },
      },
    ]);
    const [a] = await service.getUpcomingAppointments('org-1');
    expect(a).toMatchObject({ clientName: 'Ana', status: 'confirmado' });
  });

  describe('at Sunday 20/12 22:00 BRT (already Monday in UTC)', () => {
    const now = new Date('2026-12-21T01:00:00Z');
    // [from, to) of an And(MoreThanOrEqual, LessThan) operator
    const range = (op: { value: { value: Date }[] }) =>
      op.value.map((o) => o.value.toISOString());

    beforeEach(() => jest.useFakeTimers({ now }));
    afterEach(() => jest.useRealTimers());

    it('"today" is the clinic Sunday, not the UTC Monday', async () => {
      await service.getDashboardStats('org-1');
      const today = appointments.count.mock.calls[0][0].where;
      expect(range(today.startDate)).toEqual([
        '2026-12-20T03:00:00.000Z',
        '2026-12-21T03:00:00.000Z',
      ]);
    });

    it('upcoming: started in the clinic day and not yet ended (in-progress stays, ended drops)', async () => {
      await service.getUpcomingAppointments('org-1');
      const where = appointments.find.mock.calls[0][0].where;
      expect(range(where.startDate)).toEqual([
        '2026-12-20T03:00:00.000Z',
        '2026-12-21T03:00:00.000Z',
      ]);
      expect(where.endDate.type).toBe('moreThan');
      expect(where.endDate.value.toISOString()).toBe(now.toISOString());
      expect(where.status.value).toBe('cancelado');
    });

    it('monthly atendimentos: 6 clinic months, current one only up to now, no cancelled/no-shows', async () => {
      const months = await service.getMonthlyStats('org-1');
      expect(months).toHaveLength(6);
      expect(months[5].month).toMatch(/dez/);
      const wheres = appointments.count.mock.calls.map((c) => c[0].where);
      expect(range(wheres[0].startDate)).toEqual([
        '2026-07-01T03:00:00.000Z',
        '2026-08-01T03:00:00.000Z',
      ]);
      expect(range(wheres[5].startDate)).toEqual([
        '2026-12-01T03:00:00.000Z',
        now.toISOString(),
      ]);
      expect(wheres[5].status.type).toBe('not');
      expect(wheres[5].status.value).toEqual(['cancelado', 'faltou']);
    });
  });
});
