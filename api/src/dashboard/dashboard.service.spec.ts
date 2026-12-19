import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DashboardService } from './dashboard.service';
import { Appointment } from '../appointments/entities/appointment.entity';
import { Client } from '../clients/entities/client.entity';
import { Professional } from '../professional/entities/professional.entity';

describe('DashboardService.getDashboardStats', () => {
  const count = () => ({ count: jest.fn().mockResolvedValue(3) });
  let appointments: { count: jest.Mock };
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
});
