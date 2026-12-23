import { ConflictException, NotFoundException } from '@nestjs/common';
import { BookingService, SlotTakenError } from './booking.service';

// A far-future Monday so the lead time never interferes. Sao Paulo = UTC-3.
const MONDAY = '2031-05-05';
const at = (hhmm: string) => new Date(`${MONDAY}T${hhmm}:00Z`); // UTC time

const hours = [{ weekday: 1, start: '08:00', end: '12:00' }];
const pro = (id: string, name: string, workingHours: any = hours) => ({
  id,
  name,
  workingHours,
});

function setup() {
  const services: any = { find: jest.fn(), findOne: jest.fn() };
  const appointments: any = {
    find: jest.fn().mockResolvedValue([]),
    findOne: jest.fn(),
    findOneOrFail: jest.fn(),
  };
  const qb: any = {
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    getOne: jest.fn().mockResolvedValue(null),
  };
  const clients: any = {
    findOne: jest.fn().mockResolvedValue(null),
    createQueryBuilder: jest.fn(() => qb),
    create: jest.fn((x) => x),
    save: jest.fn((x) => Promise.resolve({ id: 'new', ...x })),
  };
  const organizations: any = {
    findOne: jest.fn().mockResolvedValue({
      id: 'org',
      timezone: 'America/Sao_Paulo',
      email: 'recepcao@clinic.com',
    }),
  };
  const appointmentsService: any = {
    createAppointment: jest.fn().mockResolvedValue({ id: 'ap1' }),
    updateStatus: jest.fn().mockResolvedValue({}),
  };
  const email: any = {
    sendReceptionNotice: jest.fn().mockResolvedValue(undefined),
  };
  const deposits: any = { expireDue: jest.fn().mockResolvedValue([]) };
  const service = new BookingService(
    services,
    appointments,
    clients,
    organizations,
    appointmentsService,
    email,
    deposits,
  );
  return {
    deposits,
    service,
    services,
    appointments,
    clients,
    qb,
    organizations,
    appointmentsService,
    email,
  };
}

const withService = (s: ReturnType<typeof setup>, professionals: any[]) =>
  s.services.findOne.mockResolvedValue({
    id: 'svc',
    durationMin: 30,
    professionals,
  });

describe('BookingService', () => {
  beforeEach(() =>
    // within the 14-day booking window of MONDAY
    jest.useFakeTimers({ now: new Date('2031-05-01T00:00:00Z') }),
  );
  afterEach(() => jest.useRealTimers());

  it('hides services without an active professional with working hours', async () => {
    const s = setup();
    s.services.find.mockResolvedValue([
      { id: 'ok', professionals: [pro('p1', 'A')] },
      { id: 'no-hours', professionals: [pro('p2', 'B', [])] },
      { id: 'no-pro', professionals: [] },
    ]);
    expect((await s.service.listServices('org')).map((x) => x.id)).toEqual([
      'ok',
    ]);
    expect(s.services.find.mock.calls[0][0].where.active).toBe(true);
  });

  it('lists only the service professionals that have working hours', async () => {
    const s = setup();
    withService(s, [pro('p2', 'Zed'), pro('p3', 'Off', []), pro('p1', 'Ana')]);
    expect(
      (await s.service.listProfessionals('org', 'svc')).map((p) => p.id),
    ).toEqual(['p1', 'p2']);
  });

  it("'any' unions professionals, one per start, first by name", async () => {
    const s = setup();
    withService(s, [pro('pb', 'Bia'), pro('pa', 'Ana')]);
    // Ana is busy 08:00-09:00 local (11:00-12:00Z); Bia is free
    s.appointments.find.mockImplementation(({ where }: any) =>
      Promise.resolve(
        where.professional.id === 'pa'
          ? [{ startDate: at('11:00'), endDate: at('12:00') }]
          : [],
      ),
    );
    const slots = await s.service.listSlots('org', 'svc', 'any', MONDAY);
    const starts = slots.map((x) => x.start.toISOString().slice(11, 16));
    expect(new Set(starts).size).toBe(starts.length);
    expect(slots[0]).toEqual({ start: at('11:00'), professionalId: 'pb' });
    expect(
      slots.find((x) => x.start.getTime() === at('12:00').getTime())
        ?.professionalId,
    ).toBe('pa');
  });

  it('an Agenda appointment (not cancelled) removes the slot', async () => {
    const s = setup();
    withService(s, [pro('p1', 'Ana')]);
    const before = await s.service.listSlots('org', 'svc', 'p1', MONDAY);
    s.appointments.find.mockResolvedValue([
      { startDate: at('11:00'), endDate: at('11:30') },
    ]);
    const after = await s.service.listSlots('org', 'svc', 'p1', MONDAY);
    expect(before.map((x) => +x.start)).toContain(+at('11:00'));
    expect(after.map((x) => +x.start)).not.toContain(+at('11:00'));
    expect(after.map((x) => +x.start)).toContain(+at('11:30'));
    const where = s.appointments.find.mock.calls.at(-1)[0].where;
    expect(where.status.value).toBe('cancelado'); // Not('cancelado')
  });

  it('book() sees an appointment that starts after the start instant but inside the duration', async () => {
    const s = setup();
    withService(s, [pro('p1', 'Ana')]); // 30 min service
    await s.service
      .book('org', {
        serviceId: 'svc',
        professionalId: 'p1',
        start: at('11:00'),
        clientId: 'c1',
      })
      .catch(() => undefined);
    // the busy query must reach past start + 1ms up to start + duration
    const where = s.appointments.find.mock.calls[0][0].where;
    expect(+where.startDate.value).toBeGreaterThanOrEqual(+at('11:30'));
  });

  it('listDays returns only local days with a free slot', async () => {
    const s = setup();
    withService(s, [pro('p1', 'Ana')]);
    jest.setSystemTime(new Date('2031-05-04T12:00:00Z')); // Sunday
    expect(await s.service.listDays('org', 'svc', 'p1', 9)).toEqual([
      MONDAY,
      '2031-05-12',
    ]);
  });

  it('book on a taken slot throws SlotTakenError', async () => {
    const s = setup();
    withService(s, [pro('p1', 'Ana')]);
    s.appointments.find.mockResolvedValue([
      { startDate: at('11:00'), endDate: at('11:30') },
    ]);
    await expect(
      s.service.book('org', {
        serviceId: 'svc',
        professionalId: 'p1',
        start: at('11:00'),
        clientId: 'c',
      }),
    ).rejects.toBeInstanceOf(SlotTakenError);
    expect(s.appointmentsService.createAppointment).not.toHaveBeenCalled();
  });

  it("book sets source='whatsapp' and maps a race conflict to SlotTakenError", async () => {
    const s = setup();
    withService(s, [pro('p1', 'Ana')]);
    s.appointments.findOneOrFail.mockResolvedValue({ id: 'ap1' });
    const input = {
      serviceId: 'svc',
      professionalId: 'any',
      start: at('11:00'),
      clientId: 'c',
    };

    await s.service.book('org', input);
    expect(s.appointmentsService.createAppointment).toHaveBeenCalledWith(
      expect.objectContaining({ clientId: 'c', serviceId: 'svc' }),
      'org',
      'p1',
      { source: 'whatsapp' },
    );

    s.appointmentsService.createAppointment.mockRejectedValue(
      new ConflictException(),
    );
    await expect(s.service.book('org', input)).rejects.toBeInstanceOf(
      SlotTakenError,
    );
  });

  describe('findOrCreateClientByPhone', () => {
    it('matches an existing client by phone (stored without the 9) and saves waId', async () => {
      const s = setup();
      const existing: any = { id: 'c1', phone: '(11) 8765-4321', waId: null };
      s.qb.getOne.mockResolvedValue(existing);
      const found = await s.service.findOrCreateClientByPhone(
        'org',
        '5511987654321',
      );
      expect(found).toBe(existing);
      expect(s.qb.andWhere.mock.calls[0][1].candidates).toContain('1187654321');
      expect(s.clients.save).toHaveBeenCalledWith(
        expect.objectContaining({ waId: '5511987654321' }),
      );
    });

    it('creates a new client with whatsapp consent and no email', async () => {
      const s = setup();
      const created: any = await s.service.findOrCreateClientByPhone(
        'org',
        '5511987654321',
        ' Ana ',
      );
      expect(created).toMatchObject({
        name: 'Ana',
        phone: '11987654321',
        email: null,
        waId: '5511987654321',
        whatsappConsentSource: 'whatsapp',
        organization: { id: 'org' },
      });
      expect(created.whatsappConsentAt).toBeInstanceOf(Date);
    });

    it('returns null when unknown and no name was given', async () => {
      const s = setup();
      expect(
        await s.service.findOrCreateClientByPhone('org', '5511987654321'),
      ).toBeNull();
      expect(s.clients.save).not.toHaveBeenCalled();
    });
  });

  describe('cancel', () => {
    const future = {
      id: 'ap1',
      status: 'agendado',
      startDate: at('13:00'),
      client: { name: 'Ana', phone: '119' },
      professional: { name: 'Dr' },
      organization: { timezone: 'America/Sao_Paulo' },
    };

    it("is NotFound for another client's appointment (scoped query)", async () => {
      const s = setup();
      s.appointments.findOne.mockResolvedValue(null);
      await expect(
        s.service.cancel('org', 'other', 'ap1'),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(s.appointments.findOne.mock.calls[0][0].where).toMatchObject({
        client: { id: 'other' },
        organization: { id: 'org' },
      });
      expect(s.appointmentsService.updateStatus).not.toHaveBeenCalled();
    });

    it('is NotFound for a past appointment', async () => {
      const s = setup();
      s.appointments.findOne.mockResolvedValue({
        ...future,
        startDate: new Date('2030-01-01'),
      });
      await expect(s.service.cancel('org', 'c', 'ap1')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('cancels and notifies reception', async () => {
      const s = setup();
      s.appointments.findOne.mockResolvedValue(future);
      await s.service.cancel('org', 'c', 'ap1');
      expect(s.appointmentsService.updateStatus).toHaveBeenCalledWith(
        'ap1',
        'org',
        'cancelado',
        { by: 'customer', actor: { type: 'customer' } },
      );
      expect(s.email.sendReceptionNotice).toHaveBeenCalledWith(
        expect.objectContaining({ to: 'recepcao@clinic.com' }),
      );
    });

    it('still cancels when the email fails', async () => {
      const s = setup();
      s.appointments.findOne.mockResolvedValue(future);
      s.email.sendReceptionNotice.mockRejectedValue(new Error('smtp down'));
      await expect(s.service.cancel('org', 'c', 'ap1')).resolves.toMatchObject({
        status: 'cancelado',
      });
    });

    it('skips the notice when the org has no email', async () => {
      const s = setup();
      s.organizations.findOne.mockResolvedValue({ id: 'org', timezone: 'UTC' });
      await s.service.notifyReception('org', 'x', []);
      expect(s.email.sendReceptionNotice).not.toHaveBeenCalled();
    });
  });

  describe('self-service rules (public link + bot share them)', () => {
    const withRules = (s: ReturnType<typeof setup>, booking: object) =>
      s.organizations.findOne.mockResolvedValue({
        id: 'org',
        timezone: 'America/Sao_Paulo',
        settings: { booking },
      });

    it('hides services and professionals that are not visible online', async () => {
      const s = setup();
      s.services.find.mockResolvedValue([
        { id: 'ok', professionals: [pro('p1', 'A')] },
        {
          id: 'hidden-pro',
          professionals: [{ ...pro('p2', 'B'), onlineVisible: false }],
        },
      ]);
      expect((await s.service.listServices('org')).map((x) => x.id)).toEqual([
        'ok',
      ]);
      expect(s.services.find.mock.calls[0][0].where.onlineVisible).toBe(true);
      withService(s, [
        pro('p1', 'Ana'),
        { ...pro('p3', 'Off'), onlineVisible: false },
      ]);
      expect(
        (await s.service.listProfessionals('org', 'svc')).map((p) => p.id),
      ).toEqual(['p1']);
    });

    it('applies the org buffer and minimum notice', async () => {
      const s = setup();
      withService(s, [pro('p1', 'Ana')]);
      withRules(s, { bufferMin: 15 });
      // busy 09:00-09:30 local
      s.appointments.find.mockResolvedValue([
        { startDate: at('12:00'), endDate: at('12:30') },
      ]);
      const starts = (
        await s.service.listSlots('org', 'svc', 'p1', MONDAY)
      ).map((x) => +x.start);
      expect(starts).not.toContain(+at('11:30')); // 08:30 ends 09:00: inside the buffer
      expect(starts).toContain(+at('11:15'));
      expect(starts).not.toContain(+at('12:30'));
      expect(starts).toContain(+at('12:45'));
    });

    it('offers nothing beyond the maximum window', async () => {
      const s = setup();
      withService(s, [pro('p1', 'Ana')]);
      withRules(s, { maxDays: 3 }); // now = 2031-05-01: May 5 is out
      expect(await s.service.listSlots('org', 'svc', 'p1', MONDAY)).toEqual([]);
      withRules(s, { maxDays: 14 });
      expect(
        (await s.service.listSlots('org', 'svc', 'p1', MONDAY)).length,
      ).toBeGreaterThan(0);
    });

    it('releases expired deposits before computing slots', async () => {
      const s = setup();
      withService(s, [pro('p1', 'Ana')]);
      await s.service.listSlots('org', 'svc', 'p1', MONDAY);
      expect(s.deposits.expireDue).toHaveBeenCalledWith(
        expect.any(Date),
        'org',
      );
    });

    it('link client: no waId, consent only when ticked, existing name kept', async () => {
      const s = setup();
      const created: any = await s.service.findOrCreateClientByPhone(
        'org',
        '5511987654321',
        'Ana',
        { source: 'link_publico', consent: false, email: 'A@x.com' },
      );
      expect(created.waId).toBeNull();
      expect(created.whatsappConsentAt).toBeNull();
      expect(created.email).toBe('a@x.com');
      expect(s.clients.findOne).not.toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ waId: expect.anything() }),
        }),
      );

      const existing: any = { id: 'c1', name: 'Old', phone: '11987654321' };
      s.qb.getOne.mockResolvedValue(existing);
      const found: any = await s.service.findOrCreateClientByPhone(
        'org',
        '5511987654321',
        'New name',
        { source: 'link_publico', consent: true },
      );
      expect(found.name).toBe('Old');
      expect(found.whatsappConsentSource).toBe('link_publico');
    });
  });
});
