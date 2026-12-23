import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { CommissionsController } from '../commissions.controller';
import {
  CreateAdjustmentDto,
  CreateClosingDto,
  PeriodQueryDto,
  UpdateCommissionRuleDto,
} from './commission.dto';

const errors = async <T extends object>(cls: new () => T, body: object) =>
  (await validate(plainToInstance(cls, body))).map((e) => e.property);

const uuid = '550e8400-e29b-41d4-a716-446655440000';

describe('commission DTOs', () => {
  it('accepts 0–100 with up to 2 decimals and rejects the rest (AC1)', async () => {
    const rule = (defaultPercent: unknown, percent: unknown = 10) => ({
      enabled: true,
      defaultPercent,
      overrides: [{ serviceId: uuid, percent }],
    });
    expect(await errors(UpdateCommissionRuleDto, rule(0))).toEqual([]);
    expect(await errors(UpdateCommissionRuleDto, rule(100))).toEqual([]);
    expect(await errors(UpdateCommissionRuleDto, rule(33.33))).toEqual([]);
    expect(await errors(UpdateCommissionRuleDto, rule(100.01))).toEqual([
      'defaultPercent',
    ]);
    expect(await errors(UpdateCommissionRuleDto, rule(-1))).toEqual([
      'defaultPercent',
    ]);
    expect(await errors(UpdateCommissionRuleDto, rule(10.555))).toEqual([
      'defaultPercent',
    ]);
    expect(await errors(UpdateCommissionRuleDto, rule('40'))).toEqual([
      'defaultPercent',
    ]);
    expect(await errors(UpdateCommissionRuleDto, rule(10, 101))).toEqual([
      'overrides',
    ]);
    expect(
      await errors(UpdateCommissionRuleDto, {
        enabled: true,
        defaultPercent: 10,
        overrides: [
          { serviceId: uuid, percent: 1 },
          { serviceId: uuid, percent: 2 },
        ],
      }),
    ).toEqual(['overrides']);
  });

  it('requires a non-zero amount and a reason of 3+ chars (AC15)', async () => {
    const adj = (amountCents: unknown, reason: unknown) => ({
      professionalId: uuid,
      amountCents,
      reason,
    });
    expect(await errors(CreateAdjustmentDto, adj(-500, 'Desconto'))).toEqual(
      [],
    );
    expect(await errors(CreateAdjustmentDto, adj(0, 'Desconto'))).toEqual([
      'amountCents',
    ]);
    expect(await errors(CreateAdjustmentDto, adj(1.5, 'Desconto'))).toEqual([
      'amountCents',
    ]);
    expect(await errors(CreateAdjustmentDto, adj(100, '  ab  '))).toEqual([
      'reason',
    ]);
    expect(await errors(CreateAdjustmentDto, adj(100, undefined))).toEqual([
      'reason',
    ]);
  });

  it('validates real calendar dates and payment methods', async () => {
    expect(
      await errors(PeriodQueryDto, { from: '2026-02-01', to: '2026-02-28' }),
    ).toEqual([]);
    expect(
      await errors(PeriodQueryDto, { from: '2026-02-30', to: '2026-13-01' }),
    ).toEqual(['from', 'to']);
    expect(
      await errors(PeriodQueryDto, { from: '01/02/2026', to: '' }),
    ).toEqual(['from', 'to']);
    const closing = {
      professionalId: uuid,
      from: '2026-12-01',
      to: '2026-12-31',
      paidAt: '2026-12-31',
    };
    expect(
      await errors(CreateClosingDto, { ...closing, paymentMethod: 'pix' }),
    ).toEqual([]);
    expect(
      await errors(CreateClosingDto, { ...closing, paymentMethod: 'cheque' }),
    ).toEqual(['paymentMethod']);
  });
});

describe('CommissionsController access (AC3)', () => {
  it('requires the clinic admin role on every route', () => {
    expect(Reflect.getMetadata(ROLES_KEY, CommissionsController)).toEqual([
      'admin',
    ]);
    expect(
      Reflect.getMetadata(GUARDS_METADATA, CommissionsController),
    ).toContain(RolesGuard);
  });
});
