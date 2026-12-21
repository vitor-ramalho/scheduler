import { test, expect } from "@playwright/test";
import { compactName } from "../src/utils/search";

// pure unit test: no page, runs under the e2e runner (the client has no unit-test runner)
test("compactName ignores parenthesised suffixes and falls back to the first name", () => {
  expect(compactName("Júlia Rocha (demo)")).toBe("Júlia R.");
  expect(compactName("Bruna Costa")).toBe("Bruna C.");
  expect(compactName("Pedro")).toBe("Pedro");
  expect(compactName("Ana (VIP)")).toBe("Ana");
  expect(compactName("maria da silva")).toBe("maria s.");
  expect(compactName("  Júlia   Rocha  ")).toBe("Júlia R.");
  expect(compactName("(demo)")).toBe("(demo)");
});
