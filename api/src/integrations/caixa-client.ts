import axios from 'axios';
import { decryptToken } from '../whatsapp/token-crypto';
import { OrganizationIntegration } from './entities/organization-integration.entity';
import { classifyStatus, signRequest } from './os-delivery.logic';
import { BLOCKED_ERROR, guardedAgents, validateTarget } from './ssrf-guard';

const TIMEOUT_MS = 10_000;

export type CaixaResult =
  | { kind: 'delivered'; status: number; data: unknown }
  | {
      kind: 'permanent' | 'retry';
      status?: number;
      data?: unknown;
      error: string;
    };

// Signed POST to the Caixa inbound API (Bearer key + X-Softv-Timestamp/Signature). Never throws.
export async function postToCaixa(
  integration: OrganizationIntegration,
  tokenKey: string,
  path: string,
  payload: unknown,
): Promise<CaixaResult> {
  let key: string;
  try {
    key = decryptToken(integration.keyEncrypted, tokenKey);
  } catch {
    return { kind: 'permanent', error: 'Stored key cannot be decrypted' };
  }
  const body = JSON.stringify(payload);
  const ts = Math.floor(Date.now() / 1000);
  try {
    // Re-check at send time: config may predate the guard or the allowlist.
    if (await validateTarget(integration.caixaBaseUrl)) {
      return { kind: 'permanent', error: BLOCKED_ERROR };
    }
    const res = await axios.post<unknown>(
      `${integration.caixaBaseUrl}${path}`,
      body,
      {
        timeout: TIMEOUT_MS,
        maxRedirects: 0,
        ...guardedAgents(),
        validateStatus: () => true,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${key}`,
          'X-Softv-Timestamp': String(ts),
          'X-Softv-Signature': signRequest(key, ts, body),
        },
      },
    );
    const kind = classifyStatus(res.status);
    if (kind === 'delivered') {
      return { kind, status: res.status, data: res.data };
    }
    return {
      kind,
      status: res.status,
      data: res.data,
      error: `HTTP ${res.status}`,
    };
  } catch (err) {
    // Generic classes only: raw messages would leak internal host:port info.
    const e = err as { code?: string; message?: string };
    if (e.message === BLOCKED_ERROR) {
      return { kind: 'permanent', error: BLOCKED_ERROR };
    }
    return {
      kind: 'retry',
      error:
        e.code === 'ECONNABORTED' || e.code === 'ETIMEDOUT'
          ? 'Timeout'
          : 'Falha de rede',
    };
  }
}
