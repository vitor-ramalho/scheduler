import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ServicesService } from './services.service';
import { Service } from './entities/service.entity';
import { Professional } from '../professional/entities/professional.entity';

describe('ServicesService', () => {
  let service: ServicesService;
  const serviceRepo = {
    create: jest.fn((x) => x),
    save: jest.fn(async (x) => x),
    find: jest.fn(),
    findOne: jest.fn(),
    remove: jest.fn(async (x) => x),
  };
  const professionalRepo = { find: jest.fn() };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ServicesService,
        { provide: getRepositoryToken(Service), useValue: serviceRepo },
        {
          provide: getRepositoryToken(Professional),
          useValue: professionalRepo,
        },
      ],
    }).compile();
    service = module.get(ServicesService);
  });

  it('creates scoped to the organization with the validated professionals', async () => {
    professionalRepo.find.mockResolvedValue([{ id: 'p1' }]);

    await service.create(
      { name: 'Consulta', durationMin: 30, professionalIds: ['p1', 'p1'] },
      'org-1',
    );

    const where = professionalRepo.find.mock.calls[0][0].where;
    expect(where.organization).toEqual({ id: 'org-1' });
    expect(serviceRepo.create).toHaveBeenCalledWith({
      name: 'Consulta',
      durationMin: 30,
      professionals: [{ id: 'p1' }],
      organization: { id: 'org-1' },
    });
  });

  it('400s when a professionalId belongs to another organization', async () => {
    professionalRepo.find.mockResolvedValue([]); // org scope filtered it out

    await expect(
      service.create(
        { name: 'Consulta', durationMin: 30, professionalIds: ['other'] },
        'org-1',
      ),
    ).rejects.toThrow(BadRequestException);
    expect(serviceRepo.save).not.toHaveBeenCalled();
  });

  it('lists only the organization services', async () => {
    serviceRepo.find.mockResolvedValue([]);
    await service.findAll('org-1');
    expect(serviceRepo.find).toHaveBeenCalledWith({
      where: { organization: { id: 'org-1' } },
      relations: ['professionals'],
    });
  });

  it('404s on update/remove of an id from another organization', async () => {
    serviceRepo.findOne.mockResolvedValue(null);

    await expect(service.update('s1', { name: 'x' }, 'org-1')).rejects.toThrow(
      NotFoundException,
    );
    await expect(service.remove('s1', 'org-1')).rejects.toThrow(
      NotFoundException,
    );
    expect(serviceRepo.findOne).toHaveBeenCalledWith({
      where: { id: 's1', organization: { id: 'org-1' } },
      relations: ['professionals'],
    });
    expect(serviceRepo.save).not.toHaveBeenCalled();
    expect(serviceRepo.remove).not.toHaveBeenCalled();
  });

  it('update replaces professionals only when professionalIds is sent', async () => {
    const existing = () => ({
      id: 's1',
      name: 'a',
      professionals: [{ id: 'old' }],
    });
    serviceRepo.findOne.mockResolvedValueOnce(existing());
    await service.update('s1', { name: 'b' }, 'org-1');
    expect(serviceRepo.save).toHaveBeenLastCalledWith({
      id: 's1',
      name: 'b',
      professionals: [{ id: 'old' }],
    });

    serviceRepo.findOne.mockResolvedValueOnce(existing());
    professionalRepo.find.mockResolvedValue([{ id: 'p2' }]);
    await service.update('s1', { professionalIds: ['p2'] }, 'org-1');
    expect(serviceRepo.save).toHaveBeenLastCalledWith(
      expect.objectContaining({ professionals: [{ id: 'p2' }] }),
    );
  });
});
