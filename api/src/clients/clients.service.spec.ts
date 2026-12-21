import { Test, TestingModule } from '@nestjs/testing';
import { ClientsService } from './clients.service';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Client } from './entities/client.entity';
import { Repository } from 'typeorm';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { fakeQb } from './fake-qb';
import { Appointment } from '../appointments/entities/appointment.entity'; // Corrected import path

describe('ClientsService', () => {
  let service: ClientsService;
  let clientRepository: Repository<Client>;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ClientsService,
        {
          provide: getRepositoryToken(Client),
          useValue: {
            create: jest.fn(),
            save: jest.fn(),
            find: jest.fn(),
            findOne: jest.fn(),
            remove: jest.fn(),
            createQueryBuilder: jest.fn(() => fakeQb()),
          },
        },
      ],
    }).compile();

    service = module.get<ClientsService>(ClientsService);
    clientRepository = module.get<Repository<Client>>(
      getRepositoryToken(Client),
    );
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('empty CPF', () => {
    it('stores an empty identifier as null on create', async () => {
      const data = {
        name: 'Ana',
        email: 'a@x.com',
        phone: '1',
        identifier: '',
      };
      await service.create(data, 'org-id');
      expect(clientRepository.create).toHaveBeenCalledWith({
        ...data,
        identifier: null,
        organization: { id: 'org-id' },
      });
    });

    it('clears the identifier on update with an empty string', async () => {
      const existing = { id: '1', identifier: '12345678901' } as Client;
      jest.spyOn(clientRepository, 'findOne').mockResolvedValue(existing);
      await service.update('1', { identifier: '' }, 'org-id');
      expect(clientRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({ identifier: null }),
      );
    });
  });

  describe('create', () => {
    it('should create and save a client', async () => {
      const clientData = {
        name: 'John Doe',
        email: 'john@example.com',
        phone: '1234567890',
        identifier: '12526555452',
      };
      const createdClient = { id: '1', ...clientData };

      jest
        .spyOn(clientRepository, 'create')
        .mockReturnValue(createdClient as Client);
      jest
        .spyOn(clientRepository, 'save')
        .mockResolvedValue(createdClient as Client);

      const result = await service.create(clientData, 'org-id');

      expect(clientRepository.create).toHaveBeenCalledWith({
        ...clientData,
        organization: { id: 'org-id' },
      });
      expect(clientRepository.save).toHaveBeenCalledWith(createdClient);
      expect(result).toEqual(createdClient);
    });
  });

  describe('findAll', () => {
    it('should return all clients for an organization', async () => {
      const organizationId = 'org-id';
      const clients = [
        { id: '1', name: 'John Doe', email: 'john@example.com' },
      ];

      jest
        .spyOn(clientRepository, 'find')
        .mockResolvedValue(clients as Client[]);

      const result = await service.findAll(organizationId);

      expect(clientRepository.find).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { organization: { id: organizationId } },
        }),
      );
      expect(result).toEqual([{ ...clients[0], whatsappConsentByName: null }]);
    });

    it('returns the consenting user as a display name, never the User row', async () => {
      jest.spyOn(clientRepository, 'find').mockResolvedValue([
        {
          id: '1',
          whatsappConsentByUserId: 'u1',
          whatsappConsentBy: { firstName: 'Ana', lastName: 'Lima' },
        },
      ] as unknown as Client[]);
      const [c] = await service.findAll('org-id');
      expect(c).toMatchObject({
        whatsappConsentByUserId: 'u1',
        whatsappConsentByName: 'Ana Lima',
      });
      expect(c).not.toHaveProperty('whatsappConsentBy');
    });
  });

  describe('update', () => {
    it('should update and save a client', async () => {
      const clientData = { name: 'Updated Name' };
      const existingClient = {
        id: '1',
        name: 'John Doe',
        email: 'john@example.com',
      };

      jest
        .spyOn(clientRepository, 'findOne')
        .mockResolvedValue(existingClient as Client);
      jest
        .spyOn(clientRepository, 'save')
        .mockResolvedValue({ ...existingClient, ...clientData } as Client);

      const result = await service.update('1', clientData, 'org-id');

      expect(clientRepository.findOne).toHaveBeenCalledWith({
        where: { id: '1', organization: { id: 'org-id' } },
      });
      expect(clientRepository.save).toHaveBeenCalledWith({
        ...existingClient,
        ...clientData,
      });
      expect(result).toEqual({ ...existingClient, ...clientData });
    });

    it('should throw NotFoundException if client does not exist', async () => {
      jest.spyOn(clientRepository, 'findOne').mockResolvedValue(null);

      await expect(
        service.update('1', { name: 'Updated Name' }, 'org-id'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('remove', () => {
    it('should remove a client', async () => {
      const existingClient = {
        id: '1',
        name: 'John Doe',
        email: 'john@example.com',
      };

      jest
        .spyOn(clientRepository, 'findOne')
        .mockResolvedValue(existingClient as Client);
      jest
        .spyOn(clientRepository, 'remove')
        .mockResolvedValue(existingClient as Client);

      const result = await service.remove('1', 'org-id');

      expect(clientRepository.findOne).toHaveBeenCalledWith({
        where: { id: '1', organization: { id: 'org-id' } },
      });
      expect(clientRepository.remove).toHaveBeenCalledWith(existingClient);
      expect(result).toEqual(existingClient);
    });

    it('should throw NotFoundException if client does not exist', async () => {
      jest.spyOn(clientRepository, 'findOne').mockResolvedValue(null);

      await expect(service.remove('1', 'org-id')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('duplicates (same organization only)', () => {
    const orgQb = (hit: object | null) => {
      const qb = fakeQb(jest.fn().mockResolvedValue(hit));
      jest
        .spyOn(clientRepository, 'createQueryBuilder')
        .mockReturnValue(qb as never);
      return qb;
    };

    it('create: phone in another format -> 409 CLIENT_DUPLICATE with existing', async () => {
      const qb = orgQb({ id: 'c9', name: 'Maria' });
      const err = await service
        .create({ name: 'N', phone: '(11) 99999-0000' }, 'org-1')
        .catch((e: ConflictException) => e);
      expect(err).toBeInstanceOf(ConflictException);
      expect((err as ConflictException).getResponse()).toMatchObject({
        statusCode: 409,
        code: 'CLIENT_DUPLICATE',
        field: 'phone',
        existing: { id: 'c9', name: 'Maria' },
      });
      // scoped to the organization; candidates are normalized digits
      expect(qb.where).toHaveBeenCalledWith(expect.any(String), {
        organizationId: 'org-1',
      });
      expect(qb.andWhere).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          phones: expect.arrayContaining(['11999990000', '5511999990000']),
        }),
      );
      expect(clientRepository.save).not.toHaveBeenCalled();
    });

    it('create: same e-mail (case-insensitive) -> 409 field email', async () => {
      const qb = orgQb({ id: 'c9', name: 'Maria' });
      qb.getOne
        .mockResolvedValueOnce(null) // phone lookup
        .mockResolvedValueOnce({ id: 'c9', name: 'Maria' });
      const err = await service
        .create({ name: 'N', phone: '11999990000', email: 'A@B.com' }, 'org-1')
        .catch((e: ConflictException) => e);
      expect((err as ConflictException).getResponse()).toMatchObject({
        field: 'email',
        existing: { id: 'c9' },
      });
      expect(qb.andWhere).toHaveBeenCalledWith(expect.any(String), {
        email: 'a@b.com',
      });
    });

    it('create: no match in this org (another org has it) -> saved', async () => {
      orgQb(null);
      jest.spyOn(clientRepository, 'create').mockReturnValue({} as Client);
      jest.spyOn(clientRepository, 'save').mockResolvedValue({} as Client);
      await service.create({ name: 'N', phone: '11999990000' }, 'org-2');
      expect(clientRepository.save).toHaveBeenCalled();
    });

    it('update: excludes the client itself, so keeping its own phone is ok', async () => {
      const qb = orgQb(null);
      jest
        .spyOn(clientRepository, 'findOne')
        .mockResolvedValue({ id: 'c1' } as Client);
      jest.spyOn(clientRepository, 'save').mockResolvedValue({} as Client);
      await service.update('c1', { phone: '11999990000' }, 'org-1');
      expect(qb.andWhere).toHaveBeenCalledWith('c.id != :excludeId', {
        excludeId: 'c1',
      });
      expect(clientRepository.save).toHaveBeenCalled();
    });

    it('update: another client with the phone -> 409', async () => {
      orgQb({ id: 'c9', name: 'Maria' });
      jest
        .spyOn(clientRepository, 'findOne')
        .mockResolvedValue({ id: 'c1' } as Client);
      await expect(
        service.update('c1', { phone: '11999990000' }, 'org-1'),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });
});
