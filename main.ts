// Fastest bulk IBAN checksum validator (Node 22, standard library only).
//
// One pass over the input bytes. A 256-entry table classifies each byte:
//   0..9   digit (value)
//   10..35 letter A-Z / a-z (upper-cased value, A=10 .. Z=35)
//   -1     anything else (punctuation, control, non-ASCII lead/continuation)
//   -2     space (skipped wherever it appears)
//   -3     LF (end of line)
// A second table gives the decimal multiplier a character contributes to the
// running number: 10 for a digit, 100 for a letter (two decimal digits).
//
// The checksum moves the first four characters to the end. Instead of
// reordering, accumulate only the tail (characters from position 4 on) in
// `acc`, and keep the head apart: the head CC + check digits is always six
// decimal digits, so the rearranged number is tail * 10^6 + head, and
// 10^6 mod 97 = 27. Valid iff ((acc mod 97) * 27 + head) mod 97 === 1.
// `acc` is reduced mod 97 only once it grows past 9e13; before a step it is
// at most 9e13, after multiplying by at most 100 it stays below 2^53, so
// every intermediate value is an exact integer and the % is exact. The same
// invariant (acc <= 9e13 at end of line) makes the final check a single
// (acc * 27 + head) % 97, still exact.
//
// A line is decided early, and the rest of it skipped with a bare scan for
// LF, as soon as it cannot be valid: a non-letter in the first two
// characters, a letter among the check digits, any other character, or a
// 35th character. The country code is already known by then whenever the
// first two characters were letters; otherwise the answer is XX INVALID.
// Non-ASCII letters are multi-byte in UTF-8: their first byte is "anything
// else", which is exactly the verdict the brief gives them (never a leading
// ASCII letter, never part of the pattern), and the skip scan passes over
// the remaining bytes. Positions counted before that byte are all ASCII or
// spaces, so the country-code decision is unaffected.
//
// Answers are written as bytes into a preallocated buffer, grown if a test
// of mostly empty/short lines ever needs more room than the estimate.

import { readFileSync, writeFileSync, readdirSync } from 'node:fs';

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

const names = readdirSync(inDir);
let name = names[0];
for (let k = 0; k < names.length; k++) {
  if (names[k].endsWith('.in')) { name = names[k]; break; }
}
const buf = readFileSync(inDir + '/' + name);
const n = buf.length;

const VAL = new Int8Array(256).fill(-1);
const MULT = new Uint8Array(256);
for (let c = 0; c < 10; c++) { VAL[48 + c] = c; MULT[48 + c] = 10; }
for (let c = 0; c < 26; c++) {
  VAL[65 + c] = 10 + c; MULT[65 + c] = 100;
  VAL[97 + c] = 10 + c; MULT[97 + c] = 100;
}
VAL[32] = -2; // space
VAL[10] = -3; // LF

let cap = n + (n >> 1) + 1024;
let out = Buffer.allocUnsafe(cap);
let o = 0;

let i = 0;
while (i < n) {
  let pos = 0;   // non-space characters seen on this line
  let acc = 0;   // tail (from character 4) as a number, reduced mod 97 lazily
  let c0 = 0;    // first letter value 10..35
  let c1 = 0;    // second letter value 10..35
  let chk = 0;   // check digits 0..99
  let bad = false;

  while (i < n) {
    const b = buf[i++];
    const v = VAL[b];
    if (v >= 0) {
      if (pos >= 4) {
        acc = acc * MULT[b] + v;
        if (acc > 9e13) acc %= 97;
        if (++pos > 34) { bad = true; break; }
      } else if (pos === 0) {
        if (v < 10) { bad = true; break; }
        c0 = v; pos = 1;
      } else if (pos === 1) {
        if (v < 10) { bad = true; break; }
        c1 = v; pos = 2;
      } else if (pos === 2) {
        if (v > 9) { bad = true; break; }
        chk = v; pos = 3;
      } else {
        if (v > 9) { bad = true; break; }
        chk = chk * 10 + v; pos = 4;
      }
    } else if (v === -2) {
      // space: removed, wherever it appears
    } else if (v === -3) {
      break; // LF: line complete
    } else {
      bad = true; break; // punctuation / non-ASCII / control character
    }
  }

  if (bad) {
    // The verdict is INVALID; skip the rest of the line.
    while (i < n && buf[i] !== 10) i++;
    if (i < n) i++; // consume the LF
  }

  if (o + 11 > cap) {
    const bigger = Buffer.allocUnsafe(cap * 2);
    out.copy(bigger, 0, 0, o);
    out = bigger;
    cap *= 2;
  }

  if (pos >= 2) {
    out[o] = c0 + 55; // value 10..35 -> 'A'..'Z'
    out[o + 1] = c1 + 55;
  } else {
    out[o] = 88; // 'X'
    out[o + 1] = 88;
  }
  out[o + 2] = 32; // ' '

  // Valid: pattern held all the way (not bad), length 15..34, and
  // (tail * 27 + head) mod 97 === 1, head = CC letters then check digits.
  if (!bad && pos >= 15 &&
      (acc * 27 + (c0 * 100 + c1) * 100 + chk) % 97 === 1) {
    out[o + 3] = 86; out[o + 4] = 65; out[o + 5] = 76;
    out[o + 6] = 73; out[o + 7] = 68; out[o + 8] = 10; // "VALID\n"
    o += 9;
  } else {
    out[o + 3] = 73; out[o + 4] = 78; out[o + 5] = 86; out[o + 6] = 65;
    out[o + 7] = 76; out[o + 8] = 73; out[o + 9] = 68; out[o + 10] = 10;
    o += 11; // "INVALID\n"
  }
}

const outName = name.endsWith('.in') ? name.slice(0, -3) + '.out' : name + '.out';
writeFileSync(outDir + '/' + outName, out.subarray(0, o));
