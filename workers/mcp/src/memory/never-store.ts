import { NEVER_STORE } from "@day32/instructions";
import { brainError, type BrainError } from "../contract";

type Detector = { kind: string; find: (text: string) => boolean };

const pattern = (kind: string, ...res: RegExp[]): Detector => ({ kind, find: (text) => res.some((re) => re.test(text)) });

function luhn(digits: string): boolean {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) d = d * 2 > 9 ? d * 2 - 9 : d * 2;
    sum += d;
  }
  return sum % 10 === 0;
}

const cardNumber: Detector = {
  kind: "card number",
  find: (text) =>
    [...text.matchAll(/(?<![\d-])(?:\d[ -]?){14,15}\d(?![\d-])/g)].some((m) => {
      const digits = m[0].replace(/\D/g, "");
      return !/isbn[\s:-]*$/i.test(text.slice(Math.max(0, m.index - 8), m.index)) && luhn(digits);
    }),
};

const DETECTORS: Detector[] = [
  cardNumber,
  pattern(
    "bank account",
    /\bsort code\b\D{0,12}\d{2}[ -]?\d{2}[ -]?\d{2}\b/i,
    /\baccount (?:number|no\.?)?\s*(?:is|was|:)?\s*\d{8}\b/i,
    /\b[A-Z]{2}\d{2} ?[A-Z]{4}(?: ?\d{4}){3}(?: ?\d{1,4})?\b/,
  ),
  pattern("password", /\b(?:password|passcode|passphrase)\b\s*(?:is|was|:|=)\s*\S{4,}/i),
  pattern("PIN", /\bPIN\b[^.\n\d]{0,20}\d{4,8}\b/, /\bpin (?:number|code)\b[^.\n\d]{0,20}\d{4,8}\b/i),
  pattern(
    "security or one-time code",
    /\b(?:verification|security|one[- ]time|login|sign[- ]in|2fa|two[- ]factor|authentication|auth|otp|sms|access|backup|recovery)\s+codes?\b[^.\n\d]{0,25}\d{4,8}\b/i,
    /\b(?:OTP|CVV|CVC|CV2)\b[^.\n\d]{0,20}\d{3,8}\b/,
  ),
  pattern(
    "API key",
    /\b(?:sk|pk|rk)[-_](?=[A-Za-z0-9_-]*\d)[A-Za-z0-9_-]{20,}/,
    /\bAKIA[0-9A-Z]{16}\b/,
    /\bgh[pousr]_[A-Za-z0-9]{30,}/,
    /\bxox[abpr]-[A-Za-z0-9-]{10,}/,
    /\bAIza[0-9A-Za-z_-]{30,}/,
    /\b(?:api[ _-]?key|secret key|access token|bearer token|auth token)\b\s*(?:is|was|:|=)\s*\S{12,}/i,
  ),
  pattern(
    "ID number",
    /\b[A-Z]{2} ?\d{2} ?\d{2} ?\d{2} ?[A-D]\b/,
    /\bpassport (?:number|no\.?)?\s*(?:is|was|:)?\s*(?=[A-Z0-9]*\d)[A-Z0-9]{8,9}\b/i,
    /\b[A-Z9]{5}\d{6}[A-Z9]{2}\d[A-Z]{2}\b/,
  ),
];

const withoutLinks = (text: string) => text.replace(/\bhttps?:\/\/\S+/g, " ");

/** The kind of secret the text holds, if it holds one Pearl never stores. */
export function neverStoreKind(text: string): string | null {
  const plain = withoutLinks(text);
  return DETECTORS.find((d) => d.find(plain))?.kind ?? null;
}

function strings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(strings);
  if (value && typeof value === "object") return Object.values(value).flatMap(strings);
  return [];
}

/** Refuses a write whose text holds a secret, without repeating the secret back. */
export function neverStoreError(input: unknown): BrainError | null {
  for (const text of strings(input)) {
    const kind = neverStoreKind(text);
    if (kind) return brainError("never_store", `That looks like a ${kind}, and Pearl never stores ${NEVER_STORE}. Nothing was saved. Leave it out and save the rest.`);
  }
  return null;
}
