import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Service } from './entities/service.entity';
import { Professional } from '../professional/entities/professional.entity';
import { ServiceDto, UpdateServiceDto } from './dto/service.dto';

@Injectable()
export class ServicesService {
  constructor(
    @InjectRepository(Service)
    private readonly serviceRepository: Repository<Service>,
    @InjectRepository(Professional)
    private readonly professionalRepository: Repository<Professional>,
  ) {}

  private async loadProfessionals(ids: string[], organizationId: string) {
    const unique = [...new Set(ids)];
    if (unique.length === 0) return [];
    const found = await this.professionalRepository.find({
      where: { id: In(unique), organization: { id: organizationId } },
    });
    if (found.length !== unique.length) {
      throw new BadRequestException(
        'professionalIds must belong to this organization',
      );
    }
    return found;
  }

  async create(data: ServiceDto, organizationId: string) {
    const { professionalIds = [], ...fields } = data;
    const professionals = await this.loadProfessionals(
      professionalIds,
      organizationId,
    );
    const service = this.serviceRepository.create({
      ...fields,
      professionals,
      organization: { id: organizationId },
    });
    return this.serviceRepository.save(service);
  }

  findAll(organizationId: string) {
    return this.serviceRepository.find({
      where: { organization: { id: organizationId } },
      relations: ['professionals'],
    });
  }

  async findOne(id: string, organizationId: string) {
    const service = await this.serviceRepository.findOne({
      where: { id, organization: { id: organizationId } },
      relations: ['professionals'],
    });
    if (!service) throw new NotFoundException('Service not found');
    return service;
  }

  async update(id: string, data: UpdateServiceDto, organizationId: string) {
    const service = await this.findOne(id, organizationId);
    const { professionalIds, ...fields } = data;
    if (professionalIds) {
      service.professionals = await this.loadProfessionals(
        professionalIds,
        organizationId,
      );
    }
    Object.assign(service, fields);
    return this.serviceRepository.save(service);
  }

  async remove(id: string, organizationId: string) {
    const service = await this.findOne(id, organizationId);
    return this.serviceRepository.remove(service);
  }
}
