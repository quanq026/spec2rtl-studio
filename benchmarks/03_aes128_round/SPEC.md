# Benchmark 03: AES-128 Single Encryption Round (`Spec2RTL-Agent` Paper Core Benchmark)

## Overview
Recreate the core cryptographic hardware benchmark from `Spec2RTL-Agent` (`arXiv:2506.13905`, NIST FIPS 197 Sec. 5.1) using **Wave DAG Parallelism**:
- **Wave 0 (Leaf transforms, parallel-ready):**
  1. `sub_bytes` — 128-bit FIPS-197 S-Box byte substitution
  2. `shift_rows` — Cyclical row byte shift on 4x4 column-major state matrix
  3. `mix_columns` — GF(2^8) column multiplication over modulo polynomial `x^8 + x^4 + x^3 + x + 1` (`0x11b`, `xtime` reduction `0x1b`)
  4. `add_round_key` — Bitwise XOR of 128-bit state and 128-bit round key
- **Wave 1 (Top composition, `calls: ["sub_bytes", "shift_rows", "mix_columns", "add_round_key"]`):**
  5. `aes_round_top` — Registered AES-128 cipher round (`latency_cycles = 1`, `sync_active_low` `rst_n`, `enable` handshake with `valid_in` -> `valid_out`).

## Canonical Bit & Matrix Ordering (Contract Critical!)
- State `128`-bit vector uses FIPS-197 column-major big-endian packing: byte `i` (`0 <= i < 16`) occupies `[127 - 8*i -: 8]`, where matrix element `(row, col)` is `i = 4 * col + row`.
- `sub_bytes`: replaces each of the 16 bytes with NIST FIPS-197 Fig. 7 S-Box (`0x00 -> 0x63`, `0x19 -> 0xd4`, ...).
- `shift_rows`: row `r` shifts left by `r` columns (`r = 0..3`).
- `mix_columns`: multiplies each column `(s0, s1, s2, s3)` by matrix `[02, 03, 01, 01; 01, 02, 03, 01; 01, 01, 02, 03; 03, 01, 01, 02]` in GF(2^8).
- `add_round_key`: XORs `state` with `round_key[127:0]`.
- `aes_round_top`: when `valid_in` is high, computes `AddRoundKey(MixColumns(ShiftRows(SubBytes(state_in))), round_key)` and registers `state_out` + `valid_out` on `posedge clk` (`latency_cycles = 1`).
- Verification must include NIST FIPS-197 Appendix B Round 1 test vector (`state_in = 128'h193de3bea0f4e22b9ac68d2ae9f84808`, `round_key = 128'ha0fafe1788542cb123a339392a6c7605` -> expected `128'ha49c7ff2689f352b6b5bea43026a5049`) plus >= 7 randomized vectors across Python golden, Verilator, Icarus VVP, and Yosys 0-latch synthesis.
