import { randomInt } from "node:crypto";

// Crockford-style alphabet without look-alikes (0/O, 1/I/L, U) — readable when
// typed from a printed sticker.
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTVWXYZ";

/** Random, non-derivable verification code, e.g. "K7Q2-M9TX-4P" (10 symbols). */
export function newVerificationCode(): string {
  let s = "";
  for (let i = 0; i < 10; i++) s += ALPHABET[randomInt(ALPHABET.length)];
  return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8)}`;
}

/** Normalise user input: upper-case, drop spaces, re-insert dashes if missing. */
export function normaliseVerificationCode(input: string): string {
  const raw = input.toUpperCase().replace(/[^0-9A-Z]/g, "");
  if (raw.length !== 10) return input.trim().toUpperCase();
  return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8)}`;
}
