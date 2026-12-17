# Idea

Validate ~100k IBAN-like lines per test as fast as possible in Node 22,
standard library only, one answer line per input line.

## Approach

Single pass over the input bytes (`readFileSync` into a `Buffer`), driven by
two 256-entry tables built at startup:

- `VAL[b]`: 0–9 for digits, 10–35 for letters (both cases, so upper-casing
  is free), −2 for space, −3 for LF, −1 for everything else.
- `MULT[b]`: 10 for a digit, 100 for a letter (a letter is two decimal
  digits in the checksum number).

Per line, state is just position (non-space characters seen), the first two
letter values, the check digits, and `acc`, the numeric value of the tail
(characters from position 4 on).

### Checksum without reordering

The brief moves the first four characters to the end. The head (country
code + check digits) is always exactly six decimal digits, so the
rearranged number is `tail * 10^6 + head`. Since `10^6 mod 97 = 27`, the
line passes iff `(tail * 27 + head) mod 97 === 1`, where
`head = (c0 * 100 + c1) * 100 + checkDigits`. No string is ever built or
rotated, and the head characters need no accumulation at all.

### Lazy modular reduction

`acc` is reduced mod 97 only when it exceeds 9e13. Before a step
`acc <= 9e13`; a step multiplies by at most 100 and adds at most 35, staying
below 2^53, so every intermediate is an exact integer and `% 97` is exact.
The end-of-line invariant `acc <= 9e13` also makes the final check a single
exact `(acc * 27 + head) % 97 === 1`. Reducing at every character measured
~40% slower; a 1e7 threshold (the reference's) measured ~9% slower than
9e13 in-process.

### Early decision + skip

The verdict is known, and the rest of the line is skipped with a bare
scan-for-LF loop, as soon as a line cannot be valid:

- first or second character not an ASCII letter → `XX INVALID`;
- letter among the check digits, or any punctuation / control / non-ASCII
  byte → `CC INVALID` (country code already known);
- a 35th character → `CC INVALID` (this makes the long-lines test cheap:
  characters past 34 are never accumulated).

This is sound because the country code is decided by the first two
non-space characters, and every later defect only flips VALID to INVALID.

### Output

Answers are written as individual bytes into a preallocated
`Buffer.allocUnsafe(1.5 * inputBytes + 1024)`, doubled if a test of mostly
empty/short lines ever outgrows it (50k empty lines exercised this path in
testing). Building an array of precomputed answer strings and joining
measured slower, as did converting the input to a latin1 string.

## Edge cases, as the rules pin them down

- Empty lines and spaces-only lines answer `XX INVALID`; the final LF
  starts no extra line. A missing final LF is also handled (EOF ends the
  line), and an empty file produces an empty output.
- The only whitespace in tests is the space character; there are no tabs
  or CRs, so no CR stripping is done — a CR byte would be "anything else"
  and invalidate its line, which matches the brief literally (only spaces
  are removed). Answer comparison forgives a CR before LF in *our output*;
  we emit plain LF.
- Non-ASCII letters (accented Latin, Greek, Cyrillic) are multi-byte UTF-8.
  Their first byte classifies as "anything else": never a leading ASCII
  letter, never part of the pattern — exactly the brief's verdict. The
  skip scan passes over the continuation bytes, and positions counted
  before that byte are all ASCII or spaces, so the country-code decision
  is unaffected. (The rules guarantee such letters upper-case to a single
  non-A–Z letter, so byte-wise handling agrees with `toUpperCase`.)
- `[`, `` ` ``, `{`, `@` sit just outside the A–Z / a–z ranges; the table
  classifies them as invalid rather than as letters (a listed wrong-program
  bug).
- Check digits 00, 01, 97, 98, 99 are accepted whenever the checksum
  passes; no country list or per-country length is checked, so `XX …` can
  be `XX VALID`. Lengths 15 and 34 pass, 14 and 35 fail, even when the
  checksum passes.
- The brief's example `DE89 3704 0044 0532 0130 01` is `DE INVALID` (the
  real check digits for that account end in `00`, which is `DE VALID`) —
  confirmed against the kit's edge examples.
- Input/output directories come from `MAKEFUN_INPUT_DIR` /
  `MAKEFUN_OUTPUT_DIR`, falling back to `/input` and `/output`, per the
  kit's grade-local instructions. The output name replaces `.in` with
  `.out`.

## Measured

On this machine (noisy shared VM, Node 24 locally; grader pins Node 22):

- All three public examples byte-identical to the kit references,
  including the 95,189-line practice test.
- 12,224 generated lines (valid IBANs of lengths 13–70, every check-digit
  value 00–99 on several bodies, mutations, punctuation, non-ASCII in
  every position class, junk, empty/short lines) match a slow reference
  implementation (regex + BigInt) exactly.
- Core loop in-process: ~21 ms per practice test (95k lines, 2.7 MB).
  Whole process including Node startup: min ~168 ms vs ~114 ms for a
  do-nothing program on the same machine — far inside the 1.9 s cap.
- Variants measured and rejected: mod at every character, 1e7/1e11
  thresholds, branch instead of multiplier table, latin1 string input,
  string-array output, head/tail phase split, two-character pairing,
  digit-counter reduction, sentinel LF copy.
