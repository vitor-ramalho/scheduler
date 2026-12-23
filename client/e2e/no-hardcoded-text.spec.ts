import { test, expect } from "@playwright/test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

// Source-level guard: logged-in area must use next-intl, not literal UI text.
const ROOTS = ["src/app/dashboard", "src/components/ui", "src/components/modals", "src/components/dashboard", "src/components/command-palette.tsx", "src/components/AdminGuard.tsx",
  // public pages (ui-publico)
  "src/app/page.tsx", "src/app/sign-in", "src/app/sign-up", "src/app/organization-disabled", "src/app/backoffice", "src/components/public", "src/components/LandingPageGuard.tsx",
  // public booking link (agendamento online)
  "src/app/agendar", "src/components/booking"];
const PUBLIC = ROOTS.filter((r) => /app\/(page|sign-|organization|backoffice|agendar)|public|booking|LandingPageGuard/.test(r));
const walk = (p: string): string[] =>
  statSync(p).isDirectory() ? readdirSync(p).flatMap((f) => walk(join(p, f))) : /\.tsx$/.test(p) ? [p] : [];

// literal attr text, or JSX text that is a capitalised word run (kbd keys allowed)
const ATTR = /\b(?:aria-label|placeholder|title|alt)="[A-Za-zÀ-ú][^"{]*"/;
const JSX_TEXT = />\s*[A-ZÀ-Ú][a-zà-ú]+(?:\s+[A-Za-zÀ-ú]+)*\s*</;
const ALLOW = /<kbd|>\s*(?:Esc|Enter)\s*</;

test("no hard-coded user-visible text in the logged-in source", () => {
  const hits = ROOTS.flatMap(walk).flatMap((f) =>
    readFileSync(f, "utf8").split("\n").flatMap((l, i) =>
      (ATTR.test(l) || JSX_TEXT.test(l)) && !ALLOW.test(l) && !/^\s*(\/\/|\*)/.test(l) ? [`${f}:${i + 1}: ${l.trim().slice(0, 100)}`] : [],
    ),
  );
  expect(hits).toEqual([]);
});

test("no leftover legacy palette classes on the public pages", () => {
  const hits = PUBLIC.flatMap(walk).flatMap((f) =>
    readFileSync(f, "utf8").split("\n").flatMap((l, i) => (/\b(?:teal|gray|red|green|blue|yellow|purple)-\d{2,3}\b/.test(l) ? [`${f}:${i + 1}: ${l.trim().slice(0, 100)}`] : [])),
  );
  expect(hits).toEqual([]);
});

test("pt-BR and en-US have exactly the same message keys", () => {
  const flat = (o: Record<string, unknown>, p = ""): string[] =>
    Object.entries(o).flatMap(([k, v]) => (typeof v === "object" && v ? flat(v as Record<string, unknown>, `${p}${k}.`) : [`${p}${k}`]));
  const load = (l: string) => flat(JSON.parse(readFileSync(`locales/${l}.json`, "utf8"))).sort();
  expect(load("en-US")).toEqual(load("pt-BR"));
});
