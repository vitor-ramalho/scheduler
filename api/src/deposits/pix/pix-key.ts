// Ported from stock-control-financeiro (cobranca/pix-key.ts + fiscal-config/utils/cnpj.util.ts).
import { PixKeyType } from '../../organizations/entities/organization.entity';

function isValidCpf(digits: string): boolean {
  if (!/^\d{11}$/.test(digits) || /^(\d)\1+$/.test(digits)) return false;
  const dv = (len: number) => {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(digits[i]) * (len + 1 - i);
    return ((sum * 10) % 11) % 10;
  };
  return dv(9) === Number(digits[9]) && dv(10) === Number(digits[10]);
}

function isValidCnpj(value: string): boolean {
  const cnpj = value.replace(/\D/g, '');
  if (cnpj.length !== 14 || /^(\d)\1+$/.test(cnpj)) return false;
  const digits = cnpj.split('').map(Number);
  const calc = (base: number[], factors: number[]) => {
    const mod = base.reduce((acc, d, i) => acc + d * factors[i], 0) % 11;
    return mod < 2 ? 0 : 11 - mod;
  };
  const f1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const f2 = [6, ...f1];
  return (
    calc(digits.slice(0, 12), f1) === digits[12] &&
    calc(digits.slice(0, 13), f2) === digits[13]
  );
}

/** Returns the normalized key to store, or null when invalid for the type. */
export function normalizePixKey(type: PixKeyType, raw: string): string | null {
  const v = raw.trim();
  switch (type) {
    case 'cpf': {
      const d = v.replace(/\D/g, '');
      return isValidCpf(d) ? d : null;
    }
    case 'cnpj':
      return isValidCnpj(v) ? v.replace(/\D/g, '') : null;
    case 'email': {
      const e = v.toLowerCase();
      return e.length <= 77 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : null;
    }
    case 'telefone':
      return /^\+55\d{10,11}$/.test(v) ? v : null;
    case 'evp': {
      const u = v.toLowerCase();
      return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(
        u,
      )
        ? u
        : null;
    }
    default:
      return null;
  }
}
