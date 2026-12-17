# iban-bulk-validator

[![make.fun bounty](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)
[![rank](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/WaterRainCat/iban-bulk-validator/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)
[![reward](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/WaterRainCat/iban-bulk-validator/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)

Fastest bulk IBAN checksum validator in Node.js 22 (standard library only).

`main.ts` reads the single test file in `/input` (or `$MAKEFUN_INPUT_DIR`),
answers every line with `CC VALID`, `CC INVALID` or `XX INVALID`, and writes
the answers to the matching `.out` file in `/output` (or
`$MAKEFUN_OUTPUT_DIR`). Spaces are removed and letters upper-cased before
checking: length 15–34, pattern `^[A-Z]{2}\d{2}[A-Z0-9]+$`, and the
rearranged number (first four characters moved to the end, A=10 … Z=35)
congruent to 1 mod 97.

## How it is fast

- One pass over the input `Buffer`; a 256-entry table classifies each byte
  (digit / letter value / space / LF / other) and a second table gives the
  decimal multiplier (10 for a digit, 100 for a letter). No regex, no
  splitting, no per-line strings.
- The first four characters are never physically moved: only the tail is
  accumulated, and since the head (country code + check digits) is always
  six decimal digits, the rearranged value is `tail * 10^6 + head`, with
  `10^6 mod 97 = 27`.
- The running value is reduced mod 97 only after passing 9e13, keeping every
  intermediate an exact integer below 2^53; the final check is a single
  `(acc * 27 + head) % 97 === 1`.
- A line that cannot be valid (non-letter country code, letter in the check
  digits, punctuation or non-ASCII character, 35th character) is decided
  immediately and the rest of the line is skipped with a bare scan for LF.
- Answers are written as bytes into a preallocated buffer.

## Run

```sh
node main.ts   # reads /input/<id>.in, writes /output/<id>.out
```

Locally, point `MAKEFUN_INPUT_DIR` / `MAKEFUN_OUTPUT_DIR` at directories
holding a `<id>.in` file.

## License

MIT — see [LICENSE](LICENSE).
