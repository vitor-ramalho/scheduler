import { ForbiddenException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UpdateReminderSettingsDto } from './dto/update-reminder-settings.dto';
import { RemindersController } from './reminders.controller';

const errors = (body: object) =>
  validate(plainToInstance(UpdateReminderSettingsDto, body));

describe('RemindersController', () => {
  it('PATCH settings by a non-admin is 403', () => {
    const service = { updateSettings: jest.fn() };
    const c = new RemindersController(service as any);
    expect(() => c.updateSettings({}, 'org1', 'member')).toThrow(
      ForbiddenException,
    );
    expect(service.updateSettings).not.toHaveBeenCalled();
    c.updateSettings({ email: false }, 'org1', 'admin');
    expect(service.updateSettings).toHaveBeenCalledWith('org1', {
      email: false,
    });
  });

  it.each([
    [{ leadHours: [] }],
    [{ leadHours: [1, 2, 3, 4] }],
    [{ leadHours: [24, 24] }],
    [{ leadHours: [0] }],
    [{ leadHours: [73] }],
    [{ leadHours: [1.5] }],
    [{ email: 'yes' }],
  ])('invalid %j is rejected (400 by the ValidationPipe)', async (body) => {
    expect((await errors(body)).length).toBeGreaterThan(0);
  });

  it('valid settings pass', async () => {
    expect(
      await errors({ email: true, whatsapp: false, leadHours: [24, 2, 72] }),
    ).toHaveLength(0);
  });
});
