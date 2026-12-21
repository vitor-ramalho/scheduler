# WhatsApp: clinic self-service connect (Meta Embedded Signup)

Stakeholder ask (2026-12-21): clinics connect their own WhatsApp from the UI, no support script.

## What was built
- `Lembretes → WhatsApp` card: clinic **admins** get "Conectar WhatsApp" (and "Reconectar ou trocar número"
  when connected); staff see "Peça a um administrador…". Hidden when the platform has no signup config.
- States: idle · in Meta popup · saving · error (with Meta's reason) · cancel → back to idle.
- API: `GET /whatsapp/connection/signup-config` (public ids), `POST /whatsapp/connection/embedded-signup`
  (`@Roles('admin')`): exchange code → business token, read display number, register the number
  (skipped for WhatsApp Business app / coexistence numbers), then the existing `connect()`
  (encrypt token, subscribe app to WABA, create templates).
- Registration PIN = HMAC(WHATSAPP_TOKEN_KEY, phoneNumberId) → 6 digits: recoverable, not stored.

## Platform config (env)
`META_APP_ID`, `META_APP_SECRET`, `WHATSAPP_TOKEN_KEY`, `META_ES_CONFIG_ID` (Facebook Login for Business
configuration, WhatsApp Embedded Signup variation). The JS SDK needs the client domain in the app's
allowed domains.

## Before real clinics (not done)
- Meta business verification of softV + Tech Provider + App Review (advanced access to
  whatsapp_business_messaging / whatsapp_business_management); until then only app admins/devs can
  run the flow.
- Each clinic adds a payment method in WhatsApp Manager.
- Coexistence (keep using the WhatsApp Business app) is not requested explicitly
  (`featureType: 'whatsapp_business_app_onboarding'`); default flow only.

## Resume point
Code shipped; next: create the Embedded Signup configuration in the Meta app, set META_ES_CONFIG_ID on the
VPS, test with the demo clinic.
