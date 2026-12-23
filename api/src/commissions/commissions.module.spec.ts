import { DynamicModule } from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import { CommissionsModule } from './commissions.module';
import { CommissionClosing } from './entities/commission-closing.entity';
import { CommissionEntry } from './entities/commission-entry.entity';
import { CommissionRule } from './entities/commission-rule.entity';
import { CommissionServiceRate } from './entities/commission-service-rate.entity';
import { CommissionSettings } from './entities/commission-settings.entity';

// With autoLoadEntities, an entity not registered via forFeature has no metadata at runtime ("No metadata for …").
it('registers every commission entity with TypeORM', () => {
  const imports = Reflect.getMetadata(
    'imports',
    CommissionsModule,
  ) as DynamicModule[];
  const tokens = imports
    .flatMap((m) => m.providers ?? [])
    .map((p) => (typeof p === 'object' && 'provide' in p ? p.provide : p));
  for (const e of [
    CommissionSettings,
    CommissionRule,
    CommissionServiceRate,
    CommissionEntry,
    CommissionClosing,
  ]) {
    expect(tokens).toContain(getRepositoryToken(e));
  }
});
