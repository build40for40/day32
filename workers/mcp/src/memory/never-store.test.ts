import { describe, expect, it } from "vitest";
import { neverStoreError, neverStoreKind } from "./never-store";

const join = (...parts: string[]) => parts.join("");

describe("neverStoreKind", () => {
  it.each([
    ["card number", `Fake card ${join("4111 ", "1111 ", "1111 ", "1111")}, expiry 12/29`],
    ["bank account", `Fake bank: sort code ${join("20-", "00-", "00")}, account ${join("3141", "5926")}`],
    ["password", `my password is ${join("Fake", "Hunter", "2!")}`],
    ["PIN", `the PIN for it is ${join("48", "21")}`],
    ["security or one-time code", `the verification code they texted is ${join("730", "291")}`],
    ["API key", `my key is ${join("sk-", "ant-", "api03-")}${"Fake".repeat(6)}Key`],
    ["ID number", `my National Insurance number is ${join("QQ ", "12 ", "34 ", "56 ", "C")}`],
  ])("spots a %s", (kind, text) => {
    expect(neverStoreKind(text)).toBe(kind);
  });

  it.each([
    "Practised for 45 minutes on 2026-12-15, up to page 212 of the fake book.",
    "Studies best at 07:30 for 30 minutes, three times a week.",
    `Fake book, ISBN ${join("978-0-", "306-", "40615-", "7")}`,
    "Pinned the fake fabric before cutting, then sewed a 1234 mm hem.",
    "Read about risk-assessment-frameworks-for-small-teams-2026 in the fake notes.",
    `Watch https://example.com/fake/${join("4111", "1111", "1111", "1111")} before the session.`,
  ])("leaves ordinary learning notes alone: %s", (text) => {
    expect(neverStoreKind(text)).toBeNull();
  });
});

describe("neverStoreError", () => {
  it("finds a secret anywhere in the input and never repeats it", () => {
    const pin = join("48", "21");
    const error = neverStoreError({ course_id: "co_fake000001", steps: [{ title: "Fake", detail: `the PIN for it is ${pin}` }] });
    expect(error).toMatchObject({ error: "never_store" });
    expect(error!.message).not.toContain(pin);
  });

  it("lets clean input through", () => {
    expect(neverStoreError({ fact: "Fake: studies best in the morning", minutes: 30 })).toBeNull();
  });
});
