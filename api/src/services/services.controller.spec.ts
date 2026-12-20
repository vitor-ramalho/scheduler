import { Test, TestingModule } from '@nestjs/testing';
import { ServicesController } from './services.controller';
import { ServicesService } from './services.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { OrganizationEnabledGuard } from '../common/guards/organization-enabled.guard';

describe('ServicesController', () => {
  let controller: ServicesController;
  const svc = {
    create: jest.fn().mockResolvedValue({ id: 's1' }),
    findAll: jest.fn().mockResolvedValue([]),
    update: jest.fn().mockResolvedValue({ id: 's1' }),
    remove: jest.fn().mockResolvedValue({}),
  };
  const guard = { canActivate: jest.fn().mockReturnValue(true) };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [ServicesController],
      providers: [{ provide: ServicesService, useValue: svc }],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue(guard)
      .overrideGuard(OrganizationEnabledGuard)
      .useValue(guard)
      .compile();
    controller = module.get(ServicesController);
  });

  it('passes the organizationId from the token to every operation', async () => {
    const dto = { name: 'Consulta', durationMin: 30 };
    await controller.create(dto, 'org-1');
    await controller.findAll('org-1');
    await controller.update('s1', { name: 'x' }, 'org-1');
    await controller.remove('s1', 'org-1');

    expect(svc.create).toHaveBeenCalledWith(dto, 'org-1');
    expect(svc.findAll).toHaveBeenCalledWith('org-1');
    expect(svc.update).toHaveBeenCalledWith('s1', { name: 'x' }, 'org-1');
    expect(svc.remove).toHaveBeenCalledWith('s1', 'org-1');
  });
});
