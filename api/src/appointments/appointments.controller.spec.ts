import { Test, TestingModule } from '@nestjs/testing';
import { AppointmentsController } from './appointments.controller';
import { AppointmentsService } from './appointments.service';
import { AppointmentDto } from './dto/appointment.dto';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { OrganizationEnabledGuard } from '../common/guards/organization-enabled.guard';

describe('AppointmentsController', () => {
  let controller: AppointmentsController;
  let service: AppointmentsService;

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

  const mockJwtGuard = { canActivate: jest.fn().mockReturnValue(true) };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AppointmentsController],
      providers: [
        {
          provide: AppointmentsService,
          useValue: {
            createAppointment: jest.fn(),
            findAppointments: jest.fn(),
            findAppointmentsByProfessional: jest.fn(),
            updateDetails: jest.fn(),
            updateStatus: jest.fn(),
          },
        },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue(mockJwtGuard)
      .overrideGuard(OrganizationEnabledGuard)
      .useValue(mockJwtGuard)
      .compile();

    controller = module.get<AppointmentsController>(AppointmentsController);
    service = module.get<AppointmentsService>(AppointmentsService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('createAppointment', () => {
    it('should create an appointment', async () => {
      const appointmentDto: AppointmentDto = {
        clientId: 'client-1',
        startDate: new Date(),
        endDate: new Date(),
      };

      jest
        .spyOn(service, 'createAppointment')
        .mockResolvedValue(mockAppointment as any);

      const result = await controller.createAppointment(
        appointmentDto,
        'professional-1',
        'org-1',
      );

      expect(service.createAppointment).toHaveBeenCalledWith(
        appointmentDto,
        'org-1',
        'professional-1',
      );
      expect(result).toEqual(mockAppointment);
    });

    it('should throw NotFoundException when client is not found', async () => {
      const appointmentDto: AppointmentDto = {
        clientId: 'nonexistent',
        startDate: new Date(),
        endDate: new Date(),
      };

      jest
        .spyOn(service, 'createAppointment')
        .mockRejectedValue(new NotFoundException('Client not found'));

      await expect(
        controller.createAppointment(appointmentDto, 'professional-1', 'org-1'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('findAppointments', () => {
    it('should return all appointments for an organization', async () => {
      jest
        .spyOn(service, 'findAppointments')
        .mockResolvedValue([mockAppointment] as any);

      const result = await controller.findAppointments('org-1');

      expect(service.findAppointments).toHaveBeenCalledWith('org-1');
      expect(result).toEqual([mockAppointment]);
    });
  });

  describe('findAppointmentsByProfessional', () => {
    it('should return appointments for a specific professional', async () => {
      jest
        .spyOn(service, 'findAppointmentsByProfessional')
        .mockResolvedValue([mockAppointment] as any);

      const result = await controller.findAppointmentsByProfessional(
        'org-1',
        'professional-1',
      );

      expect(service.findAppointmentsByProfessional).toHaveBeenCalledWith(
        'org-1',
        'professional-1',
      );
      expect(result).toEqual([mockAppointment]);
    });

    it('should throw NotFoundException when appointments are not found', async () => {
      jest
        .spyOn(service, 'findAppointmentsByProfessional')
        .mockRejectedValue(new NotFoundException('Appointments not found'));

      await expect(
        controller.findAppointmentsByProfessional('org-1', 'nonexistent'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('updateStatus', () => {
    it('forbids staff and does not call the service', () => {
      expect(() =>
        controller.updateStatus(
          '1',
          { status: 'cancelado' },
          'org-1',
          'staff',
          'user-1',
        ),
      ).toThrow(ForbiddenException);
      expect(service.updateStatus).not.toHaveBeenCalled();
    });

    it('lets a clinic admin change the status', async () => {
      jest
        .spyOn(service, 'updateStatus')
        .mockResolvedValue(mockAppointment as any);

      await controller.updateStatus(
        '1',
        { status: 'realizado' },
        'org-1',
        'admin',
        'user-1',
      );

      expect(service.updateStatus).toHaveBeenCalledWith(
        '1',
        'org-1',
        'realizado',
        { by: 'staff', actor: { type: 'user', userId: 'user-1' } },
      );
    });
  });

  describe('updateDetails', () => {
    it('delegates with the caller organization', async () => {
      jest
        .spyOn(service, 'updateDetails')
        .mockResolvedValue(mockAppointment as any);

      await controller.updateDetails('1', { notes: 'x' }, 'org-1', 'u1');

      expect(service.updateDetails).toHaveBeenCalledWith(
        '1',
        'org-1',
        { notes: 'x' },
        'u1',
      );
    });
  });
});
