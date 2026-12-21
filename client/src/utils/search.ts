export const norm = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
export const digits = (s: string) => s.replace(/\D/g, "");

interface Searchable { name: string; phone?: string; identifier?: string | null }

/** Accent/case-insensitive on name; digits-only on phone and CPF. Shared by the palette and the clients page. */
export function clientMatches(c: Searchable, query: string): boolean {
  const q = norm(query.trim());
  const qd = digits(query);
  return (
    norm(c.name).includes(q) ||
    (qd !== "" && (digits(c.phone ?? "").includes(qd) || digits(c.identifier ?? "").includes(qd))) ||
    norm(c.identifier ?? "").includes(q)
  );
}

export const initialsOf = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
