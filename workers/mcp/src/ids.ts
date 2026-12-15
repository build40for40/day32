const ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";
const LENGTH = 10;
const UNBIASED_LIMIT = 256 - (256 % ALPHABET.length);
const PREFIX = /^[a-z]{2}$/;

export const ID_PATTERN = /^[a-z]{2}_[a-z0-9]{10}$/;

/** `<prefix>_` and 10 random characters of [a-z0-9]. The prefix is two lowercase letters. */
export function newId(prefix: string): string {
  if (!PREFIX.test(prefix)) throw new Error(`An id prefix is two lowercase letters, not "${prefix}".`);
  let suffix = "";
  while (suffix.length < LENGTH) {
    for (const byte of crypto.getRandomValues(new Uint8Array(LENGTH * 2))) {
      if (byte < UNBIASED_LIMIT && suffix.length < LENGTH) suffix += ALPHABET[byte % ALPHABET.length];
    }
  }
  return `${prefix}_${suffix}`;
}

export const isId = (value: string) => ID_PATTERN.test(value);
