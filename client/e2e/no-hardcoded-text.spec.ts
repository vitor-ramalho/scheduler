import { test, expect } from "@playwright/test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

// Source-level guard: logged-in area must use next-intl, not literal UI text.
const ROOTS = ["src/app/dashboard", "src/components/ui", "src/components/modals", "src/components/dashboard", "src/components/command-palette.tsx", "src/components/AdminGuard.tsx"];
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
