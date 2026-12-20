import { NotFoundException } from '@nestjs/common';
import { RemindersAdminService } from './reminders-admin.service';

const org = {
  id: 'org1',
  name: 'Clínica X',
  timezone: 'America/Sao_Paulo',
  settings: {
    reminders: { email: true, whatsapp: false, leadHours: [24] },
    whatsappBooking: false,
  },
};
const appt = {
  id: 'a1',
  startDate: new Date('2031-05-06T01:30:00Z'), // 22:30 on the 5th in São Paulo
  organization: org,
  client: { name: 'Maria' },
  professional: { name: 'Dr. João' },
  service: { name: 'Limpeza' },
};

function setup(found: object | null = appt) {
  const d = {
    orgs: { findOne: jest.fn().mockResolvedValue(org), update: jest.fn() },
    appointments: { findOne: jest.fn().mockResolvedValue(found) },
    logs: { findAndCount: jest.fn().mockResolvedValue([[], 0]) },
  };
  return {
    d,
    s: new RemindersAdminService(
      d.orgs as any,
      d.appointments as any,
      d.logs as any,
    ),
  };
}

describe('RemindersAdminService', () => {
  it('L-AC6: preview shows real names and the clinic-timezone time', async () => {
    const { s } = setup();
    const p = await s.preview('org1', 'a1');
    expect(p.sample).toBe(false);
    expect(p.whatsapp.body).toContain('Maria');
    expect(p.whatsapp.body).toContain('Limpeza');
    expect(p.whatsapp.body).toContain('Dr. João');
    expect(p.whatsapp.body).toContain('às 22:30');
    expect(p.whatsapp.body).not.toMatch(/\{\{/);
    expect(p.email.subject).toBe('Lembrete de Consulta - Clínica X');
    expect(p.email.text).toContain('22:30');
    expect(p.appointment).toEqual({
      id: 'a1',
      clientName: 'Maria',
      startDate: appt.startDate,
    });
  });

  it('preview without appointments falls back to sample data', async () => {
    const { s } = setup(null);
    const p = await s.preview('org1');
    expect(p.sample).toBe(true);
    expect(p.appointment).toBeNull();
  });

  it('preview of an appointment of another org is 404', async () => {
    const { s, d } = setup(null);
    await expect(s.preview('org1', 'other')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(d.appointments.findOne.mock.calls[0][0].where.organization).toEqual({
      id: 'org1',
    });
  });

  it('history is always scoped to the organization', async () => {
    const { s, d } = setup();
    await s.history('org1', 'a-of-another-org');
    expect(d.logs.findAndCount.mock.calls[0][0].where).toEqual({
      organizationId: 'org1',
      appointmentId: 'a-of-another-org',
    });
    d.logs.findAndCount.mockResolvedValueOnce([[], 45]);
    expect(await s.history('org1', undefined, 3, 'whatsapp')).toEqual({
      items: [],
      total: 45,
      pageSize: 20,
    });
    expect(d.logs.findAndCount.mock.calls[1][0]).toMatchObject({
      take: 20,
      skip: 40,
      where: { organizationId: 'org1', channel: 'whatsapp' },
    });
  });

  it('settings are returned flat and merged on update', async () => {
    const { s, d } = setup();
    expect(await s.getSettings('org1')).toEqual({
      email: true,
      whatsapp: false,
      leadHours: [24],
      whatsappBooking: false,
    });
    await s.updateSettings('org1', { whatsapp: true, leadHours: [24, 2] });
    expect(d.orgs.update).toHaveBeenCalledWith('org1', {
      settings: {
        reminders: { email: true, whatsapp: true, leadHours: [24, 2] },
        whatsappBooking: false,
      },
    });
  });
});
