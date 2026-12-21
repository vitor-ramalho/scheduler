import { registerAs } from '@nestjs/config';

// Every value is optional: the app boots without them and WhatsApp stays inactive.
export default registerAs('whatsapp', () => ({
  appId: process.env.META_APP_ID,
  appSecret: process.env.META_APP_SECRET,
  // Facebook Login for Business configuration (WhatsApp Embedded Signup); public.
  signupConfigId: process.env.META_ES_CONFIG_ID,
  verifyToken: process.env.META_WEBHOOK_VERIFY_TOKEN,
  tokenKey: process.env.WHATSAPP_TOKEN_KEY,
  graphVersion: process.env.META_GRAPH_VERSION || 'v21.0',
  graphUrl: process.env.META_GRAPH_URL || 'https://graph.facebook.com',
}));

export interface WhatsappConfig {
  appId?: string;
  appSecret?: string;
  signupConfigId?: string;
  verifyToken?: string;
  tokenKey?: string;
  graphVersion: string;
  graphUrl: string;
}
