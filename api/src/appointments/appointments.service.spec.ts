import { Test, TestingModule } from '@nestjs/testing';
import { AppointmentsService } from './appointments.service';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Appointment } from './entities/appointment.entity';
import { Client } from '../clients/entities/client.entity';
import { Repository } from 'typeorm';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Professional } from '../professional/entities/professional.entity';
import { Service } from '../services/entities/service.entity';
import { AppointmentDto } from './dto/appointment.dto';
import { EmailService } from '../notification/email.service';
import { OsOutboxService } from '../integrations/os-outbox.service';
import { LoyaltyOutboxService } from '../integrations/loyalty-outbox.service';
import { DepositService } from '../deposits/deposit.service';

jest.mock('../common/audit/audit', () => ({
  ...jest.requireActual('../common/audit/audit'),
  audit: jest.fn(),
}));
let repoSave: (x: unknown) => unknown;
import { CommissionLedgerService } from '../commissions/commission-ledger.service';

describe('AppointmentsService', () => {
  let service: AppointmentsService;
  let appointmentRepository: Repository<Appointment>;
  let clientRepository: Repository<Client>;
  let professionalRepository: Repository<Professional>;
  let emailService: EmailService;
  let osOutbox: { enqueueOnRealizado: jest.Mock };
  let loyaltyOutbox: { enqueue: jest.Mock };
  let commissions: { reconcile: jest.Mock };
  let serviceRepository: { findOne: jest.Mock };

  const mockAppointment = {
    id: '1',
    startDate: new Date(),
    endDate: new Date(),
    client: {
      id: 'client-1',
      name: 'John Doe',
      email: 'john@example.com',
    },
    professional: { id: 'professional-1' },
    organization: { id: 'org-1' },
  };

  const mockClient = {
    id: 'client-1',
    name: 'John Doe',
    email: 'john@example.com',
    organization: { id: 'org-1' },
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AppointmentsService,
        {
          provide: getRepositoryToken(Appointment),
          useValue: {
            create: jest.fn(),
            save: jest.fn(),
            find: jest.fn(),
            findOne: jest.fn(),
            // the transaction's manager delegates to the same mocked save
            manager: {
              transaction: jest.fn((fn: (em: unknown) => unknown) =>
                fn({ save: (x: unknown) => repoSave(x) }),
              ),
            },
          },
        },
        {
          provide: DepositService,
          useValue: { onAppointmentStatus: jest.fn() },
        },
        {
          provide: getRepositoryToken(Client),
          useValue: {
            findOne: jest.fn(),
          },
        },
        {
          provide: getRepositoryToken(Professional),
          useValue: { findOne: jest.fn() },
        },
        {
          provide: getRepositoryToken(Service),
          useValue: { findOne: jest.fn() },
        },
        {
          provide: OsOutboxService,
          useValue: { enqueueOnRealizado: jest.fn() },
        },
        {
          provide: LoyaltyOutboxService,
          useValue: { enqueue: jest.fn() },
        },
        {
          provide: CommissionLedgerService,
          useValue: { reconcile: jest.fn() },
        },
        {
          provide: EmailService,
          useValue: {
            sendAppointmentConfirmation: jest.fn(),
            sendAppointmentRescheduled: jest.fn().mockResolvedValue(undefined),
          },
        },
      ],
    }).compile();

    service = module.get<AppointmentsService>(AppointmentsService);
    appointmentRepository = module.get<Repository<Appointment>>(
      getRepositoryToken(Appointment),
    );
    repoSave = (x) => appointmentRepository.save(x as Appointment);
    clientRepository = module.get<Repository<Client>>(
      getRepositoryToken(Client),
    );
    professionalRepository = module.get(getRepositoryToken(Professional));
    emailService = module.get(EmailService);
    osOutbox = module.get(OsOutboxService);
    loyaltyOutbox = module.get(LoyaltyOutboxService);
    commissions = module.get(CommissionLedgerService);
    serviceRepository = module.get(getRepositoryToken(Service));
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('createAppointment', () => {
    it('should create an appointment', async () => {
      const appointmentDto: AppointmentDto = {
        clientId: 'client-1',
        startDate: new Date(),
        endDate: new Date(),
      };

      jest
        .spyOn(clientRepository, 'findOne')
        .mockResolvedValue(mockClient as Client);
      jest
        .spyOn(professionalRepository, 'findOne')
        .mockResolvedValue({ id: 'professional-1' } as Professional);
      jest
        .spyOn(appointmentRepository, 'create')
        .mockReturnValue(mockAppointment as Appointment);
      jest
        .spyOn(appointmentRepository, 'save')
        .mockResolvedValue(mockAppointment as Appointment);

      const result = await service.createAppointment(
        appointmentDto,
        'org-1',
        'professional-1',
      );

      expect(clientRepository.findOne).toHaveBeenCalledWith({
        where: {
          id: appointmentDto.clientId,
          organization: { id: 'org-1' },
        },
      });
      expect(appointmentRepository.create).toHaveBeenCalledWith({
        ...appointmentDto,
        service: null,
        client: mockClient,
        organization: { id: 'org-1' },
        professional: { id: 'professional-1' },
      });
      expect(professionalRepository.findOne).toHaveBeenCalledWith({
        where: { id: 'professional-1', organization: { id: 'org-1' } },
      });
      expect(result).toEqual(mockAppointment);
    });

    it('rejects a professional from another clinic (IDOR) and saves nothing', async () => {
      jest
        .spyOn(clientRepository, 'findOne')
        .mockResolvedValue(mockClient as Client);
      jest.spyOn(professionalRepository, 'findOne').mockResolvedValue(null);

      await expect(
        service.createAppointment(
          { clientId: 'client-1', startDate: new Date(), endDate: new Date() },
          'org-1',
          'professional-of-org-2',
        ),
      ).rejects.toThrow(NotFoundException);
      expect(appointmentRepository.save).not.toHaveBeenCalled();
    });

    it('should throw NotFoundException when client is not found', async () => {
      const appointmentDto: AppointmentDto = {
        clientId: 'nonexistent',
        startDate: new Date(),
        endDate: new Date(),
      };

      jest.spyOn(clientRepository, 'findOne').mockResolvedValue(null);

      await expect(
        service.createAppointment(appointmentDto, 'org-1', 'professional-1'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('findAppointments', () => {
    it('should return all appointments for an organization', async () => {
      const appointments = [mockAppointment];
      jest
        .spyOn(appointmentRepository, 'find')
        .mockResolvedValue(appointments as Appointment[]);

      const result = await service.findAppointments('org-1');

      expect(appointmentRepository.find).toHaveBeenCalledWith({
        where: { organization: { id: 'org-1' } },
        relations: ['client', 'professional', 'service', 'deposit'],
      });
      expect(result).toEqual(
        appointments.map((appointment) => ({
          ...appointment,
          clientName: appointment.client.name,
          clientEmail: appointment.client.email,
          professionalName: 'Profissional não encontrado',
        })),
      );
    });
  });

  describe('findAppointmentsByProfessional', () => {
    it('should return appointments for a specific professional', async () => {
      const appointments = [mockAppointment];
      jest
        .spyOn(appointmentRepository, 'find')
        .mockResolvedValue(appointments as Appointment[]);

      const result = await service.findAppointmentsByProfessional(
        'org-1',
        'professional-1',
      );

      expect(appointmentRepository.find).toHaveBeenCalledWith({
        where: {
          organization: { id: 'org-1' },
          professional: { id: 'professional-1' },
        },
        relations: ['client', 'professional', 'service', 'deposit'],
      });
      expect(result).toEqual(appointments);
    });

    it('should return an empty list when no appointments are found', async () => {
      jest.spyOn(appointmentRepository, 'find').mockResolvedValue([]);

      await expect(
        service.findAppointmentsByProfessional('org-1', 'nonexistent'),
      ).resolves.toEqual([]);
    });
  });

  describe('conflict rule on create', () => {
    const dto = {
      clientId: 'client-1',
      startDate: new Date('2030-01-01T10:00:00Z'),
      endDate: new Date('2030-01-01T10:30:00Z'),
    };

    beforeEach(() => {
      jest
        .spyOn(professionalRepository, 'findOne')
        .mockResolvedValue({ id: 'professional-1' } as Professional);
      jest
        .spyOn(clientRepository, 'findOne')
        .mockResolvedValue(mockClient as Client);
    });

    it('throws 409 APPOINTMENT_CONFLICT with conflictStart', async () => {
      jest.spyOn(appointmentRepository, 'findOne').mockResolvedValue({
        startDate: new Date('2030-01-01T10:15:00Z'),
      } as Appointment);

      const err = await service
        .createAppointment(dto, 'org-1', 'professional-1')
        .catch((e) => e);

      expect(err).toBeInstanceOf(ConflictException);
      expect(err.getResponse()).toMatchObject({
        statusCode: 409,
        code: 'APPOINTMENT_CONFLICT',
        conflictStart: '2030-01-01T10:15:00.000Z',
      });
      expect(appointmentRepository.save).not.toHaveBeenCalled();
    });

    it('queries overlap strictly, ignoring cancelled (touching does not collide)', async () => {
      jest.spyOn(appointmentRepository, 'findOne').mockResolvedValue(null);
      jest
        .spyOn(appointmentRepository, 'create')
        .mockReturnValue(mockAppointment as Appointment);
      jest
        .spyOn(appointmentRepository, 'save')
        .mockResolvedValue(mockAppointment as Appointment);

      await service.createAppointment(dto, 'org-1', 'professional-1');

      const where = (appointmentRepository.findOne as jest.Mock).mock
        .calls[0][0].where;
      // other.start < end  AND  other.end > start  (strict => touching is fine)
      expect(where.startDate.type).toBe('lessThan');
      expect(where.startDate.value).toEqual(dto.endDate);
      expect(where.endDate.type).toBe('moreThan');
      expect(where.endDate.value).toEqual(dto.startDate);
      expect(where.status.value).toBe('cancelado');
      expect(where.status.type).toBe('not');
      expect(where.professional).toEqual({ id: 'professional-1' });
    });
  });

  describe('updateDetails', () => {
    const existing = () =>
      ({
        id: 'a1',
        startDate: new Date('2030-01-01T10:00:00Z'),
        endDate: new Date('2030-01-01T10:30:00Z'),
        status: 'agendado',
        notes: null,
        client: { id: 'c', name: 'Ana', email: 'ana@x.com' },
        professional: { id: 'p1', name: 'Dr P' },
        organization: { id: 'org-1', name: 'Clinic' },
      }) as unknown as Appointment;

    // 1st findOne = load by id, 2nd = conflict query
    const mockLoad = (a: Appointment, conflict: any = null) =>
      jest
        .spyOn(appointmentRepository, 'findOne')
        .mockResolvedValueOnce(a)
        .mockResolvedValueOnce(conflict);

    beforeEach(() => {
      (appointmentRepository.save as jest.Mock).mockImplementation(
        async (a) => a,
      );
    });

    it('edits notes, returns list shape, sends no email when time unchanged', async () => {
      mockLoad(existing());

      const result = await service.updateDetails('a1', 'org-1', {
        notes: 'retorno',
      });

      expect(result).toMatchObject({
        notes: 'retorno',
        status: 'agendado',
        clientName: 'Ana',
        professionalName: 'Dr P',
      });
      expect(emailService.sendAppointmentRescheduled).not.toHaveBeenCalled();
    });

    it('scopes lookup by organization and 404s on another org id', async () => {
      jest.spyOn(appointmentRepository, 'findOne').mockResolvedValue(null);

      await expect(
        service.updateDetails('a1', 'other-org', { notes: 'x' }),
      ).rejects.toThrow(NotFoundException);
      expect(appointmentRepository.findOne).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'a1', organization: { id: 'other-org' } },
        }),
      );
      expect(appointmentRepository.save).not.toHaveBeenCalled();
    });

    it('reschedules, excludes itself from the conflict query and emails the client', async () => {
      mockLoad(existing());

      await service.updateDetails('a1', 'org-1', {
        startDate: '2030-01-01T10:30:00Z',
        endDate: '2030-01-01T11:00:00Z',
      });

      const where = (appointmentRepository.findOne as jest.Mock).mock
        .calls[1][0].where;
      expect(where.id.type).toBe('not');
      expect(where.id.value).toBe('a1');
      expect(emailService.sendAppointmentRescheduled).toHaveBeenCalledTimes(1);
    });

    it('does not email when the client has no email', async () => {
      const a = existing();
      a.client.email = '';
      mockLoad(a);

      await service.updateDetails('a1', 'org-1', {
        startDate: '2030-01-01T12:00:00Z',
        endDate: '2030-01-01T12:30:00Z',
      });

      expect(emailService.sendAppointmentRescheduled).not.toHaveBeenCalled();
    });

    it('throws 409 on conflict and does not save', async () => {
      mockLoad(existing(), { startDate: new Date('2030-01-01T11:00:00Z') });

      await expect(
        service.updateDetails('a1', 'org-1', {
          startDate: '2030-01-01T10:45:00Z',
          endDate: '2030-01-01T11:15:00Z',
        }),
      ).rejects.toThrow(ConflictException);
      expect(appointmentRepository.save).not.toHaveBeenCalled();
    });

    it('400 when end is not after start', async () => {
      mockLoad(existing());

      await expect(
        service.updateDetails('a1', 'org-1', {
          endDate: '2030-01-01T09:00:00Z',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('404 when the new professional is not in the organization', async () => {
      mockLoad(existing());
      jest.spyOn(professionalRepository, 'findOne').mockResolvedValue(null);

      await expect(
        service.updateDetails('a1', 'org-1', { professionalId: 'foreign' }),
      ).rejects.toThrow(NotFoundException);
      expect(professionalRepository.findOne).toHaveBeenCalledWith({
        where: { id: 'foreign', organization: { id: 'org-1' } },
      });
    });

    it('emails when only the professional changes', async () => {
      mockLoad(existing());
      jest
        .spyOn(professionalRepository, 'findOne')
        .mockResolvedValue({ id: 'p2', name: 'Dra Q' } as Professional);

      await service.updateDetails('a1', 'org-1', { professionalId: 'p2' });

      expect(emailService.sendAppointmentRescheduled).toHaveBeenCalledTimes(1);
    });

    it('reconciles commissions only when the professional changes (AC12)', async () => {
      mockLoad(existing());
      await service.updateDetails('a1', 'org-1', { notes: 'x' });
      expect(commissions.reconcile).not.toHaveBeenCalled();

      mockLoad(existing());
      jest
        .spyOn(professionalRepository, 'findOne')
        .mockResolvedValue({ id: 'p2', name: 'Dra Q' } as Professional);
      await service.updateDetails(
        'a1',
        'org-1',
        { professionalId: 'p2' },
        'u1',
      );
      expect(commissions.reconcile).toHaveBeenCalledWith('org-1', 'a1', 'u1');
    });
  });

  describe('service, endDate and timezone', () => {
    const start = new Date('2030-01-01T13:00:00Z');

    beforeEach(() => {
      jest
        .spyOn(professionalRepository, 'findOne')
        .mockResolvedValue({ id: 'professional-1' } as Professional);
      jest
        .spyOn(clientRepository, 'findOne')
        .mockResolvedValue(mockClient as Client);
      (appointmentRepository.create as jest.Mock).mockImplementation((a) => a);
      (appointmentRepository.save as jest.Mock).mockImplementation(
        async (a) => ({ ...a, id: 'new' }),
      );
    });

    it('computes endDate = start + durationMin when a service is given', async () => {
      serviceRepository.findOne.mockResolvedValue({
        id: 's1',
        durationMin: 90,
      });
      // conflict query -> none, then the reload for the emails
      (appointmentRepository.findOne as jest.Mock).mockResolvedValue(null);

      await service.createAppointment(
        { clientId: 'client-1', serviceId: 's1', startDate: start },
        'org-1',
        'professional-1',
      );

      expect(serviceRepository.findOne).toHaveBeenCalledWith({
        where: { id: 's1', organization: { id: 'org-1' } },
      });
      expect(appointmentRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          endDate: new Date('2030-01-01T14:30:00Z'),
          service: { id: 's1', durationMin: 90 },
        }),
      );
    });

    it('404s for a service of another organization', async () => {
      serviceRepository.findOne.mockResolvedValue(null);
      await expect(
        service.createAppointment(
          { clientId: 'client-1', serviceId: 'other', startDate: start },
          'org-1',
          'professional-1',
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('400s without endDate and without a service', async () => {
      await expect(
        service.createAppointment(
          { clientId: 'client-1', startDate: start },
          'org-1',
          'professional-1',
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('formats the email time in the organization timezone (13:00Z -> 10:00)', async () => {
      (appointmentRepository.findOne as jest.Mock)
        .mockResolvedValueOnce(null) // conflict query
        .mockResolvedValueOnce({
          startDate: start,
          client: { name: 'Ana', email: 'ana@x.com' },
          professional: { name: 'Dr P' },
          organization: { name: 'Clinic', timezone: 'America/Sao_Paulo' },
        });
      (emailService.sendAppointmentConfirmation as jest.Mock).mockResolvedValue(
        undefined,
      );

      await service.createAppointment(
        {
          clientId: 'client-1',
          startDate: start,
          endDate: new Date('2030-01-01T14:00:00Z'),
        },
        'org-1',
        'professional-1',
      );
      await new Promise(process.nextTick); // emails are fire-and-forget

      expect(emailService.sendAppointmentConfirmation).toHaveBeenCalledWith(
        expect.objectContaining({ time: '10:00' }),
      );
    });
  });

  describe('updateStatus', () => {
    it('sets the status of an appointment in the org', async () => {
      jest
        .spyOn(appointmentRepository, 'findOne')
        .mockResolvedValue({ id: 'a1', status: 'agendado' } as Appointment);
      (appointmentRepository.save as jest.Mock).mockImplementation(
        async (a) => a,
      );

      const result = await service.updateStatus('a1', 'org-1', 'cancelado');

      expect(result.status).toBe('cancelado');
    });

    it('enqueues an OS delivery only on the transition into realizado', async () => {
      (appointmentRepository.save as jest.Mock).mockImplementation(
        async (a) => a,
      );
      const findOne = jest.spyOn(appointmentRepository, 'findOne');
      findOne.mockResolvedValueOnce({
        id: 'a1',
        status: 'confirmado',
      } as Appointment);
      await service.updateStatus('a1', 'org-1', 'realizado');
      expect(osOutbox.enqueueOnRealizado).toHaveBeenCalledTimes(1);

      findOne.mockResolvedValueOnce({
        id: 'a1',
        status: 'realizado',
      } as Appointment);
      await service.updateStatus('a1', 'org-1', 'realizado');
      findOne.mockResolvedValueOnce({
        id: 'a1',
        status: 'agendado',
      } as Appointment);
      await service.updateStatus('a1', 'org-1', 'cancelado');
      expect(osOutbox.enqueueOnRealizado).toHaveBeenCalledTimes(1);
    });

    it('enqueues a loyalty credit entering realizado and a reversal leaving it, nothing otherwise', async () => {
      (appointmentRepository.save as jest.Mock).mockImplementation(
        async (a) => a,
      );
      const findOne = jest.spyOn(appointmentRepository, 'findOne');
      const step = async (from: string, to: Appointment['status']) => {
        findOne.mockResolvedValueOnce({
          id: 'a1',
          status: from,
        } as Appointment);
        await service.updateStatus('a1', 'org-1', to);
      };
      await step('agendado', 'faltou');
      await step('agendado', 'cancelado');
      expect(loyaltyOutbox.enqueue).not.toHaveBeenCalled();
      await step('confirmado', 'realizado');
      await step('realizado', 'realizado');
      await step('realizado', 'confirmado');
      expect(loyaltyOutbox.enqueue.mock.calls.map((c) => c[1])).toEqual([
        'credit',
        'reversal',
      ]);
    });

    it('404s for another org id and saves nothing', async () => {
      jest.spyOn(appointmentRepository, 'findOne').mockResolvedValue(null);

      await expect(
        service.updateStatus('a1', 'other-org', 'faltou'),
      ).rejects.toThrow(NotFoundException);
      expect(appointmentRepository.save).not.toHaveBeenCalled();
      expect(commissions.reconcile).not.toHaveBeenCalled();
    });

    it('reconciles the commission ledger after every status save, with the actor', async () => {
      jest
        .spyOn(appointmentRepository, 'findOne')
        .mockResolvedValue({ id: 'a1', status: 'agendado' } as Appointment);
      (appointmentRepository.save as jest.Mock).mockImplementation(
        async (a) => a,
      );
      await service.updateStatus('a1', 'org-1', 'realizado', {
        by: 'staff',
        actor: { type: 'user', userId: 'u1' },
      });
      await service.updateStatus('a1', 'org-1', 'cancelado');
      expect(commissions.reconcile).toHaveBeenNthCalledWith(
        1,
        'org-1',
        'a1',
        'u1',
      );
      expect(commissions.reconcile).toHaveBeenNthCalledWith(
        2,
        'org-1',
        'a1',
        undefined,
      );
    });

    it('fails the request when the ledger write fails', async () => {
      jest
        .spyOn(appointmentRepository, 'findOne')
        .mockResolvedValue({ id: 'a1', status: 'agendado' } as Appointment);
      (appointmentRepository.save as jest.Mock).mockImplementation(
        async (a) => a,
      );
      commissions.reconcile.mockRejectedValueOnce(new Error('db down'));
      await expect(
        service.updateStatus('a1', 'org-1', 'realizado'),
      ).rejects.toThrow('db down');
    });
  });
});
