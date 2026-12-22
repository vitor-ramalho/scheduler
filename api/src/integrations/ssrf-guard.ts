import { lookup as dnsLookup, LookupAddress } from 'dns';
import { Agent as HttpAgent } from 'http';
import { Agent as HttpsAgent } from 'https';
import { BlockList, isIP } from 'net';

const blocked = new BlockList();
for (const [net, bits] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10], // CGNAT
  ['127.0.0.0', 8],
  ['169.254.0.0', 16], // link-local + cloud metadata
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['224.0.0.0', 4], // multicast
  ['240.0.0.0', 4], // reserved + broadcast
] as const) {
  blocked.addSubnet(net, bits, 'ipv4');
}
blocked.addAddress('::', 'ipv6');
blocked.addAddress('::1', 'ipv6');
blocked.addSubnet('fc00::', 7, 'ipv6'); // unique-local
blocked.addSubnet('fe80::', 10, 'ipv6'); // link-local
blocked.addSubnet('ff00::', 8, 'ipv6'); // multicast

export const BLOCKED_ERROR = 'Destino bloqueado';

export const isProduction = () => process.env.NODE_ENV === 'production';

// Node's BlockList also matches IPv4-mapped IPv6 (::ffff:a.b.c.d) against v4 rules.
export function isBlockedAddress(ip: string): boolean {
  const family = isIP(ip);
  if (family === 0) return true; // not an IP: refuse
  return blocked.check(ip, family === 4 ? 'ipv4' : 'ipv6');
}

function allowedHosts(): string[] | null {
  const list = (process.env.OS_CAIXA_ALLOWED_HOSTS ?? '')
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
  return list.length ? list : null;
}

// Checked at connect time on every resolution, which defeats DNS rebinding.
export function guardedLookup(
  hostname: string,
  options: { all?: boolean; family?: number } | number,
  cb: (...args: unknown[]) => void,
): void {
  const opts = typeof options === 'number' ? { family: options } : options;
  dnsLookup(hostname, { ...opts, all: true }, (err, addrs: LookupAddress[]) => {
    if (err) return cb(err);
    if (addrs.some((a) => isBlockedAddress(a.address))) {
      return cb(new Error(BLOCKED_ERROR));
    }
    if (opts.all) return cb(null, addrs);
    return cb(null, addrs[0].address, addrs[0].family);
  });
}

// Agents only guard in production; dev/demo may target localhost.
export function guardedAgents() {
  if (!isProduction()) return {};
  return {
    httpAgent: new HttpAgent({ lookup: guardedLookup as never }),
    httpsAgent: new HttpsAgent({ lookup: guardedLookup as never }),
  };
}

// Save-time validation; returns an error message or null.
export async function validateTarget(rawUrl: string): Promise<string | null> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return 'caixaBaseUrl is invalid';
  }
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  const allow = allowedHosts();
  if (allow && !allow.includes(host)) return 'caixaBaseUrl host not allowed';
  if (!isProduction()) return null;
  if (url.protocol !== 'https:') return 'caixaBaseUrl must use https';
  if (url.username || url.password)
    return 'caixaBaseUrl must not embed credentials';
  const addrs = isIP(host)
    ? [{ address: host }]
    : await new Promise<{ address: string }[]>((res) =>
        dnsLookup(host, { all: true }, (e, a) => res(e ? [] : a)),
      );
  if (!addrs.length || addrs.some((a) => isBlockedAddress(a.address))) {
    return 'caixaBaseUrl target is not allowed';
  }
  return null;
}
