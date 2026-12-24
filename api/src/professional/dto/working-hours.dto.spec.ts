import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { UpdateProfessionalDto } from './professional.dto';

const pipe = new ValidationPipe({ whitelist: true });
const validate = (workingHours: unknown) =>
  pipe.transform(
    { workingHours },
    { type: 'body', metatype: UpdateProfessionalDto },
  );

describe('workingHours validation', () => {
  it('accepts valid ranges, including two on the same day', async () => {
    const hours = [
      { weekday: 1, start: '08:00', end: '12:00' },
      { weekday: 1, start: '13:00', end: '18:00' },
      { weekday: 2, start: '08:00', end: '12:00' },
    ];
    await expect(validate(hours)).resolves.toMatchObject({
      workingHours: hours,
    });
  });

  it('accepts touching ranges (12:00-13:00 then 13:00-14:00)', async () => {
    await expect(
      validate([
        { weekday: 1, start: '12:00', end: '13:00' },
        { weekday: 1, start: '13:00', end: '14:00' },
      ]),
    ).resolves.toBeDefined();
  });

  it.each([
    [
      'overlap',
      [
        { weekday: 1, start: '08:00', end: '12:00' },
        { weekday: 1, start: '11:00', end: '14:00' },
      ],
    ],
    ['start >= end', [{ weekday: 1, start: '12:00', end: '12:00' }]],
    ['start after end', [{ weekday: 1, start: '14:00', end: '12:00' }]],
    ['bad weekday', [{ weekday: 7, start: '08:00', end: '12:00' }]],
    ['bad time', [{ weekday: 1, start: '8:00', end: '12:00' }]],
  ])('rejects %s with 400', async (_name, hours) => {
    await expect(validate(hours)).rejects.toThrow(BadRequestException);
  });

  it('allows the same hours on different weekdays', async () => {
    await expect(
      validate([
        { weekday: 1, start: '08:00', end: '12:00' },
        { weekday: 2, start: '08:00', end: '12:00' },
      ]),
    ).resolves.toBeDefined();
  });
});

describe('optional contacts', () => {
  const validateBody = (body: object) =>
    pipe.transform(body, { type: 'body', metatype: UpdateProfessionalDto });

  it("accepts '' phone and email from an empty optional form field", async () => {
    await expect(
      validateBody({ name: 'Rafael', phone: '', email: '' }),
    ).resolves.toMatchObject({ phone: '', email: '' });
  });

  it('still rejects an invalid e-mail', async () => {
    await expect(validateBody({ email: 'not-an-email' })).rejects.toThrow(
      BadRequestException,
    );
  });
});
