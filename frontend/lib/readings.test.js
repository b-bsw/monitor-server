import { expect, test } from "bun:test";
import { passkeyNameError } from "./auth";

test("passkey names use the server's trimmed 100 code point limit", () => {
  expect(passkeyNameError("   ")).toBeTruthy();
  expect(passkeyNameError("  " + "🔑".repeat(100) + "  ")).toBe("");
  expect(passkeyNameError("鍵".repeat(101))).toBeTruthy();
  expect(passkeyNameError("خادم 🗝️ เครื่องหลัก")).toBe("");
});
