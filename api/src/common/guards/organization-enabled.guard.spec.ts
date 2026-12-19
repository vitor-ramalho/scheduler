import { ExecutionContext } from '@nestjs/common';
import { OrganizationEnabledGuard } from './organization-enabled.guard';

describe('OrganizationEnabledGuard', () => {
  const ctx = (user: object) =>
    ({
      switchToHttp: () => ({ getRequest: () => ({ user }) }),
    }) as unknown as ExecutionContext;
  const guardFor = (org: object | null) =>
    new OrganizationEnabledGuard({
      findOne: jest.fn().mockResolvedValue(org),
    } as any);

  it('rejects a disabled organization with code ORGANIZATION_INACTIVE', async () => {
    await expect(
      guardFor({ enabled: false }).canActivate(
        ctx({ role: 'user', organizationId: 'o' }),
      ),
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        statusCode: 403,
        code: 'ORGANIZATION_INACTIVE',
      }),
    });
  });

  it('allows an enabled organization', async () => {
    await expect(
      guardFor({ enabled: true }).canActivate(
        ctx({ role: 'user', organizationId: 'o' }),
      ),
    ).resolves.toBe(true);
  });
});
