import { registerAs } from '@nestjs/config';

export default registerAs('app', () => ({
  env: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT || '3000'),
  // Base of the links sent to end customers (public booking page).
  publicAppUrl: (
    process.env.PUBLIC_APP_URL || 'https://agendador.softv.cloud'
  ).replace(/\/+$/, ''),
  jwt: {
    secret: process.env.JWT_SECRET || 'super-secret-key',
    expiresIn: process.env.JWT_EXPIRES_IN || '30d',
  },
}));
