// Public booking URLs are agendador.softv.cloud/agendar/{slug}; app routes must never be shadowed.
export const RESERVED_SLUGS = new Set([
  'admin',
  'api',
  'agendar',
  'app',
  'backoffice',
  'dashboard',
  'organization-disabled',
  'sign-in',
  'sign-up',
  'login',
  'logout',
  'r',
  'softv',
  'static',
  'suporte',
  'support',
  'www',
]);

const SLUG = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;

export const isValidSlug = (s: string) =>
  SLUG.test(s) && !RESERVED_SLUGS.has(s);

/** Best-effort slug from a free name (accents stripped); may still need a suffix for uniqueness. */
export function slugify(name: string): string {
  const base = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');
  return isValidSlug(base) ? base : `${base || 'empresa'}-agenda`.slice(0, 40);
}
