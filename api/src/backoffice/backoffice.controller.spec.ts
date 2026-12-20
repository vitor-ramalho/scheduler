import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { AdminGuard } from '../common/guards/admin.guard';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { BackofficeController } from './backoffice.controller';

describe('BackofficeController (whatsapp routes)', () => {
  it('is behind JwtAuthGuard + AdminGuard', () => {
    expect(Reflect.getMetadata('__guards__', BackofficeController)).toEqual([
      JwtAuthGuard,
      AdminGuard,
    ]);
  });

  it('the guard rejects a non-admin with 403', () => {
    const ctx = {
      switchToHttp: () => ({
        getRequest: () => ({ user: { role: 'user' } }),
      }),
    } as unknown as ExecutionContext;
    expect(() => new AdminGuard().canActivate(ctx)).toThrow(ForbiddenException);
  });
});
