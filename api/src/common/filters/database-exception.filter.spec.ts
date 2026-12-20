import { ArgumentsHost, Logger } from '@nestjs/common';
import { QueryFailedError } from 'typeorm';
import { DatabaseExceptionFilter } from './database-exception.filter';

function run(driverError: Record<string, unknown>) {
  const json = jest.fn();
  const status = jest.fn().mockReturnValue({ json });
  const host = {
    switchToHttp: () => ({
      getResponse: () => ({ status }),
      getRequest: () => ({ url: '/x' }),
    }),
  } as unknown as ArgumentsHost;
  const error = new QueryFailedError('q', [], driverError as unknown as Error);
  new DatabaseExceptionFilter().catch(error, host);
  return { status: status.mock.calls[0][0], body: json.mock.calls[0][0] };
}

describe('DatabaseExceptionFilter', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  it.each([
    ['UQ_clients_org_phone', 'CLIENT_DUPLICATE', 'phone'],
    ['UQ_clients_org_email', 'CLIENT_DUPLICATE', 'email'],
    ['UQ_professionals_org_phone', 'PROFESSIONAL_DUPLICATE', 'phone'],
  ])('maps unique violation %s to 409 %s', (constraint, code, field) => {
    const { status, body } = run({ code: '23505', constraint });
    expect(status).toBe(409);
    expect(body).toMatchObject({ code, field });
  });

  it('keeps the generic 409 for other unique violations', () => {
    const { status, body } = run({ code: '23505', constraint: 'UQ_other' });
    expect(status).toBe(409);
    expect(body.code).toBeUndefined();
  });

  it('maps exclusion violation 23P01 to APPOINTMENT_CONFLICT', () => {
    const { status, body } = run({ code: '23P01' });
    expect(status).toBe(409);
    expect(body.code).toBe('APPOINTMENT_CONFLICT');
  });
});
