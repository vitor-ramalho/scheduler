import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { AdminGuard } from './admin.guard';

const ctx = (user?: { role?: string }) =>
  ({
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  }) as unknown as ExecutionContext;

describe('AdminGuard', () => {
  it('rejects a non-admin with 403', () => {
    expect(() => new AdminGuard().canActivate(ctx({ role: 'user' }))).toThrow(
      ForbiddenException,
    );
  });

  it('rejects an unauthenticated request with 403', () => {
    expect(() => new AdminGuard().canActivate(ctx())).toThrow(
      ForbiddenException,
    );
  });

  it('lets an admin through', () => {
    expect(new AdminGuard().canActivate(ctx({ role: 'admin' }))).toBe(true);
  });
});
