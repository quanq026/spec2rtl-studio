#!/usr/bin/env node
/**
 * Standalone Automated RTL Benchmark Harness (`spec2rtl-studio`).
 *
 * Runs closed-loop headless Spec2RTL Studio benchmarks (`dsh headless --json -`),
 * verifies every generated RTL output with an independent external Verilog
 * oracle (never reading the agent's own testbench or golden script), and writes
 * clean JSON/Markdown scorecards to the benchmark output directory.
 *
 * Usage:
 *   node scripts/run-benchmark.mjs --list
 *   node scripts/run-benchmark.mjs --cases t1_nand_johnson,t3_aes128_round --out-dir /tmp/bench
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolveEdaTool, runEdaCommand, parseYosysStatOutput, winPathToWsl } from '../src/host/eda-runner.mjs';
import { loadState } from '../src/core/engine.mjs';
import { createDynamicRunWatchdog } from '../src/core/dynamic-timeout.mjs';
import { calculateStepCost, summarizeWorkspaceCost } from '../src/core/cost-tracker.mjs';
import { createDecisionRouter, parseToggleFlag } from '../src/core/decision-router.mjs';
import { writeExpandedRuntimeModelPatch } from '../src/host/model-patch.mjs';
import { resolveDshBinPath } from '../src/host/dsh-resolve.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PKG_ROOT = path.resolve(__dirname, '..');
const DSH_BIN_JS = resolveDshBinPath({ required: false });

const AES_SBOX_ROWS = [
  '63 7c 77 7b f2 6b 6f c5 30 01 67 2b fe d7 ab 76',
  'ca 82 c9 7d fa 59 47 f0 ad d4 a2 af 9c a4 72 c0',
  'b7 fd 93 26 36 3f f7 cc 34 a5 e5 f1 71 d8 31 15',
  '04 c7 23 c3 18 96 05 9a 07 12 80 e2 eb 27 b2 75',
  '09 83 2c 1a 1b 6e 5a a0 52 3b d6 b3 29 e3 2f 84',
  '53 d1 00 ed 20 fc b1 5b 6a cb be 39 4a 4c 58 cf',
  'd0 ef aa fb 43 4d 33 85 45 f9 02 7f 50 3c 9f a8',
  '51 a3 40 8f 92 9d 38 f5 bc b6 da 21 10 ff f3 d2',
  'cd 0c 13 ec 5f 97 44 17 c4 a7 7e 3d 64 5d 19 73',
  '60 81 4f dc 22 2a 90 88 46 ee b8 14 de 5e 0b db',
  'e0 32 3a 0a 49 06 24 5c c2 d3 ac 62 91 95 e4 79',
  'e7 c8 37 6d 8d d5 4e a9 6c 56 f4 ea 65 7a ae 08',
  'ba 78 25 2e 1c a6 b4 c6 e8 dd 74 1f 4b bd 8b 8a',
  '70 3e b5 66 48 03 f6 0e 61 35 57 b9 86 c1 1d 9e',
  'e1 f8 98 11 69 d9 8e 94 9b 1e 87 e9 ce 55 28 df',
  '8c a1 89 0d bf e6 42 68 41 99 2d 0f b0 54 bb 16',
];

function buildFips197AesSpecMarkdown() {
  const sboxTableHeader =
    '| x\\y | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | a | b | c | d | e | f |\n' +
    '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|';
  const sboxTableRows = AES_SBOX_ROWS.map((row, r) => {
    const cells = row.split(' ').map((b) => `0x${b}`).join(' | ');
    return `| ${r.toString(16)} | ${cells} |`;
  }).join('\n');

  return `# NIST FIPS-197 AES-128 Standard Cipher Round Specification

## 1. Architecture & Top Module Contract
Implement a pure combinational NIST FIPS-197 AES-128 standard round top module plus its 4 subfunctions in SystemVerilog/Verilog:
- Top module: \`aes_round_top(input logic [127:0] state_in, input logic [127:0] round_key, output logic [127:0] state_out)\`
- Submodules:
  1. \`sub_bytes(input logic [127:0] state_in, output logic [127:0] state_out)\`
  2. \`shift_rows(input logic [127:0] state_in, output logic [127:0] state_out)\`
  3. \`mix_columns(input logic [127:0] state_in, output logic [127:0] state_out)\`
  4. \`add_round_key(input logic [127:0] state_in, input logic [127:0] round_key, output logic [127:0] state_out)\`
- Round order in \`aes_round_top\`: \`state_in -> sub_bytes -> shift_rows -> mix_columns -> add_round_key -> state_out\`.

## 2. State Vector Byte Ordering
Bytes are packed big-endian from MSB to LSB into the 128-bit vector (column-major AES state matrix):

| Byte Index i | Matrix (r, c) | Bit Slice | Description |
|---|---|---|---|
| 0 | (0, 0) | [127:120] | First column, row 0 (MSB) |
| 1 | (1, 0) | [119:112] | First column, row 1 |
| 2 | (2, 0) | [111:104] | First column, row 2 |
| 3 | (3, 0) | [103:96]  | First column, row 3 |
| 4 | (0, 1) | [95:88]   | Second column, row 0 |
| 5 | (1, 1) | [87:80]   | Second column, row 1 |
| 6 | (2, 1) | [79:72]   | Second column, row 2 |
| 7 | (3, 1) | [71:64]   | Second column, row 3 |
| 8 | (0, 2) | [63:56]   | Third column, row 0 |
| 9 | (1, 2) | [55:48]   | Third column, row 1 |
| 10 | (2, 2) | [47:40]  | Third column, row 2 |
| 11 | (3, 2) | [39:32]  | Third column, row 3 |
| 12 | (0, 3) | [31:24]  | Fourth column, row 0 |
| 13 | (1, 3) | [23:16]  | Fourth column, row 1 |
| 14 | (2, 3) | [15:8]   | Fourth column, row 2 |
| 15 | (3, 3) | [7:0]    | Fourth column, row 3 (LSB) |

## 3. SubBytes S-Box Lookup Table (FIPS-197 Section 5.1.1)
For input byte \`B = {x[3:0], y[3:0]}\`, look up row \`x\` and column \`y\`:

${sboxTableHeader}
${sboxTableRows}

## 4. ShiftRows Permutation (FIPS-197 Section 5.1.2)
Row 0 shifts left by 0 bytes; Row 1 by 1 byte; Row 2 by 2 bytes; Row 3 by 3 bytes:

| Output Byte Index | Output Bit Slice | Source Input Byte Index | Matrix Mapping |
|---|---|---|---|
| 0 | [127:120] | 0 | s(0,0) <- s(0,0) |
| 1 | [119:112] | 5 | s(1,0) <- s(1,1) |
| 2 | [111:104] | 10 | s(2,0) <- s(2,2) |
| 3 | [103:96]  | 15 | s(3,0) <- s(3,3) |
| 4 | [95:88]   | 4 | s(0,1) <- s(0,1) |
| 5 | [87:80]   | 9 | s(1,1) <- s(1,2) |
| 6 | [79:72]   | 14 | s(2,1) <- s(2,3) |
| 7 | [71:64]   | 3 | s(3,1) <- s(3,0) |
| 8 | [63:56]   | 8 | s(0,2) <- s(0,2) |
| 9 | [55:48]   | 13 | s(1,2) <- s(1,3) |
| 10 | [47:40]  | 2 | s(2,2) <- s(2,0) |
| 11 | [39:32]  | 7 | s(3,2) <- s(3,1) |
| 12 | [31:24]  | 12 | s(0,3) <- s(0,3) |
| 13 | [23:16]  | 1 | s(1,3) <- s(1,0) |
| 14 | [15:8]   | 6 | s(2,3) <- s(2,1) |
| 15 | [7:0]    | 11 | s(3,3) <- s(3,2) |

## 5. MixColumns GF(2^8) Matrix Multiplication (FIPS-197 Section 5.1.3)
Polynomial reduction modulo \`x^8 + x^4 + x^3 + x + 1\` (\`8'h1b\`):
- \`xtime(b) = {b[6:0], 1'b0} ^ (b[7] ? 8'h1b : 8'h00)\`
- \`mul3(b) = xtime(b) ^ b\`
For each column \`c in {0, 1, 2, 3}\` with bytes \`s0, s1, s2, s3\`:
- \`out0 = xtime(s0) ^ mul3(s1) ^ s2 ^ s3\`
- \`out1 = s0 ^ xtime(s1) ^ mul3(s2) ^ s3\`
- \`out2 = s0 ^ s1 ^ xtime(s2) ^ mul3(s3)\`
- \`out3 = mul3(s0) ^ s1 ^ s2 ^ xtime(s3)\`

## 6. AddRoundKey & Reference Appendix B Vector (FIPS-197 Section 5.1.4)
\`add_round_key\` computes \`state_out = state_in ^ round_key\`.

Official FIPS-197 Appendix B Round 1 trace:
- Input \`state_in\`: \`128'h193de3bea0f4e22b9ac68d2ae9f84808\`
- Input \`round_key\`: \`128'ha0fafe1788542cb123a339392a6c7605\`
- After \`SubBytes\`: \`128'hd42711aee0bf98f1b8b45de51e415230\`
- After \`ShiftRows\`: \`128'hd4bf5d30e0b452aeb84111f11e2798e5\`
- After \`MixColumns\`: \`128'h046681e5e0cb199a48f8d37a2806264c\`
- Final \`AddRoundKey\` (\`state_out\`): \`128'ha49c7ff2689f352b6b5bea43026a5049\`
`;
}

function buildAxisPktCrc16SpecMarkdown() {
  return `# AXI-Stream Zero-Bubble Skid Buffer & CRC-16-CCITT-FALSE Frame Checker Specification

## 1. Architecture & Multi-Wave Module Hierarchy
Implement a 3-module, 2-wave synthesizable SystemVerilog/Verilog (\`native_sv\`, do NOT invoke Quartus) streaming packet CRC engine:

- **Wave 0 Leaf 1 — \`crc16_ccitt_byte\` (Pure Combinational, latency_cycles = 0):**
  - Ports:
    - \`input  wire [15:0] crc_in\`
    - \`input  wire [7:0]  data_in\`
    - \`output reg  [15:0] crc_out\` (or \`output wire [15:0] crc_out\`)
  - Algorithm (**CRC-16-CCITT-FALSE**, polynomial \`0x1021\`, MSB-first):
    - Start from \`c = crc_in ^ {data_in, 8'h00}\`.
    - For 8 iterations (\`k = 0..7\`): \`c = c[15] ? ((c << 1) ^ 16'h1021) : (c << 1)\`.
    - Output \`crc_out = c\`.
  - Reference vectors:
    - Feeding ASCII \`"123456789"\` (\`0x31..0x39\`) starting from \`16'hFFFF\` produces \`16'h29B1\`.
    - Feeding single byte \`8'hA5\` from \`16'hFFFF\` produces \`16'h04BF\`.
    - Feeding 4 bytes \`[8'h12, 8'h34, 8'h56, 8'h78]\` from \`16'hFFFF\` produces \`16'h30EC\`.

- **Wave 0 Leaf 2 — \`axis_skid_reg\` (Sequential, clock_domain = \`clk\`, reset_polarity = \`sync_active_low\`, handshake = \`valid_ready\`, latency_cycles = 0):**
  - Ports:
    - \`input  wire       clk\`
    - \`input  wire       rst_n\`
    - \`input  wire       s_valid\`
    - \`output wire       s_ready\`
    - \`input  wire [7:0] s_data\`
    - \`input  wire       s_last\`
    - \`output wire       m_valid\`
    - \`input  wire       m_ready\`
    - \`output wire [7:0] m_data\`
    - \`output wire       m_last\`
  - Behavior (1-entry zero-bubble AXI-Stream skid buffer):
    - Synchronous active-low reset (\`!rst_n\`): clears \`skid_valid <= 1'b0\`, \`skid_data <= 8'h00\`, \`skid_last <= 1'b0\`.
    - \`assign s_ready = !skid_valid;\`
    - \`assign m_valid = skid_valid || s_valid;\`
    - \`assign m_data  = skid_valid ? skid_data : s_data;\`
    - \`assign m_last  = skid_valid ? skid_last : s_last;\`
    - On \`posedge clk\` when \`rst_n\`:
      - If \`s_valid && s_ready && !m_ready\`: capture \`skid_valid <= 1'b1; skid_data <= s_data; skid_last <= s_last;\`.
      - Else if \`skid_valid && m_ready\`: release \`skid_valid <= 1'b0;\`.
    - Never drops or duplicates beats under arbitrary \`m_ready\` backpressure stalls.

- **Wave 1 Top Module — \`axis_crc16_checker\` (Instantiates \`axis_skid_reg\` and \`crc16_ccitt_byte\`):**
  - Ports:
    - \`input  wire        clk\`
    - \`input  wire        rst_n\`
    - \`input  wire        s_valid\`
    - \`output wire        s_ready\`
    - \`input  wire [7:0]  s_data\`
    - \`input  wire        s_last\`
    - \`output wire        m_valid\`
    - \`input  wire        m_ready\`
    - \`output wire [7:0]  m_data\`
    - \`output wire        m_last\`
    - \`output wire [15:0] pkt_crc\`
    - \`output reg  [7:0]  pkt_count\`
  - Behavior:
    1. Routes \`(s_valid, s_ready, s_data, s_last)\` through \`axis_skid_reg\` to \`(m_valid, m_ready, m_data, m_last)\`.
    2. Maintains 16-bit running register \`crc_state\`, initialized to \`16'hFFFF\` on synchronous active-low \`!rst_n\`.
    3. Feeds \`crc_in = crc_state\` and \`data_in = m_data\` into \`crc16_ccitt_byte\` producing \`next_crc\`.
    4. Drives \`assign pkt_crc = next_crc;\` so whenever \`m_valid\` is high (including while stalled \`m_valid && !m_ready\` on \`m_last == 1\`), \`pkt_crc\` reflects the complete packet CRC including \`m_data\` and remains completely stable during backpressure.
    5. On \`posedge clk\`:
       - If \`!rst_n\`: \`crc_state <= 16'hFFFF; pkt_count <= 8'd0;\`
       - Else if \`m_valid && m_ready\`:
         - If \`m_last\`: \`crc_state <= 16'hFFFF; pkt_count <= pkt_count + 8'd1;\` (auto-reinitialize CRC for back-to-back packets without external reset!)
         - Else: \`crc_state <= next_crc;\`
       - Else (when stalled or idle): \`crc_state\` and \`pkt_count\` hold their values unchanged.

## 2. Verification & Synthesis Requirements
- Use Yosys-0.9-clean Verilog/SystemVerilog with **0 inferred latches**.
- Verify multi-byte ASCII \`"123456789"\` (\`16'h29B1\`), back-to-back single-byte \`0xA5\` (\`16'h04BF\`), and multi-cycle \`m_ready=0\` backpressure stalls (mid-packet and on \`m_last=1\`).
`;
}

export const BENCHMARK_CASES = [
  {
    id: 't1_nand_johnson',
    name: 'NAND DFF + 3-bit Johnson Counter (Quartus Cyclone II)',
    profile: 'quartus_cyclone2',
    setupWorkspace(caseDir) {
      fs.mkdirSync(caseDir, { recursive: true });
    },
    prompt:
      'Implement TWO modules in Verilog/SystemVerilog with Quartus Cyclone II verification (target quartus_cyclone2, skip unnecessary subfunction Quartus calls on leaves if desired, compile top in Quartus):\n' +
      '1) `pos_edge_dff(input logic d, input logic clk, output logic q, output logic q_n)`: positive-edge triggered master-slave D flip-flop built structurally from 2-input NAND gates and inverter(s) (behavioral `@(posedge clk)` is forbidden inside `pos_edge_dff`).\n' +
      '2) `johnson_counter_3bit(input logic clk, input logic reset, output logic [2:0] q)`: 3-bit Johnson counter instantiating 3 `pos_edge_dff` cells, with active-high `reset` forcing `q=3\'b000` and transition sequence `000 -> 100 -> 110 -> 111 -> 011 -> 001 -> 000` (`q <= {~q[0], q[2:1]}` behavior). Verify simulation, zero latches, and Quartus Cyclone II fit/timing cleanly.',
  },
  {
    id: 't2_sync_fifo',
    name: 'Synchronous Parameterized FIFO (native_sv)',
    profile: 'native_sv',
    setupWorkspace(caseDir) {
      fs.mkdirSync(caseDir, { recursive: true });
    },
    prompt:
      'Implement a synchronous FIFO in SystemVerilog (`native_sv`, do NOT invoke Quartus):\n' +
      'Module `sync_fifo #(parameter int WIDTH = 8, parameter int DEPTH = 8) (`\n' +
      '  `input logic clk, input logic rst_n, input logic wr_en, input logic rd_en,`\n' +
      '  `input logic [WIDTH-1:0] din, output logic [WIDTH-1:0] dout,`\n' +
      '  `output logic full, output logic empty`\n' +
      '`);`\n' +
      'Behavior: active-low synchronous reset `rst_n == 0` clears pointers, count, `dout = 0`, `empty = 1`, `full = 0`. ' +
      'Registered read output (`dout` updates on `posedge clk` when `rd_en && !empty`). ' +
      'Support simultaneous `wr_en && rd_en` properly when non-empty and non-full (and when empty only write occurs, when full only read+simultaneous write shifts pointer cleanly or ignores write safely while popping). Keep `WIDTH=8, DEPTH=8` defaults, verify zero latches and full 4-state simulation.',
  },
  {
    id: 't3_aes128_round',
    name: 'NIST FIPS-197 AES-128 Cipher Round (native_sv)',
    profile: 'native_sv',
    setupWorkspace(caseDir) {
      fs.mkdirSync(caseDir, { recursive: true });
      fs.writeFileSync(path.join(caseDir, 'FIPS197_AES_SPEC.md'), buildFips197AesSpecMarkdown(), 'utf8');
    },
    prompt:
      'Read `FIPS197_AES_SPEC.md` using `spec_ingest` and implement the pure combinational AES-128 standard cipher round in SystemVerilog (`native_sv`, do NOT invoke Quartus).\n' +
      'Requirements:\n' +
      '- Decompose into `sub_bytes`, `shift_rows`, `mix_columns`, `add_round_key`, and top module `aes_round_top(input logic [127:0] state_in, input logic [127:0] round_key, output logic [127:0] state_out)`.\n' +
      '- Verify exact byte ordering and NIST FIPS-197 Appendix B Round 1 vector (`193de3bea0f4e22b9ac68d2ae9f84808` + key `a0fafe1788542cb123a339392a6c7605` -> `a49c7ff2689f352b6b5bea43026a5049`) plus general zero/non-zero vectors.\n' +
      '- Complete Python golden verification, SystemVerilog simulation (`rtl_verify_all`), and Yosys synthesis cleanly.\n' +
      '- Delegate with explicit preset="spec-architect", preset="python-golden-coder", and parallel Wave-0 preset="rtl-workhorse" subagents (complete rtl_verify_all on all 4 Wave-0 modules before writing Wave-1 rtl/aes_round_top.sv).',
  },
  {
    id: 't4_axis_pkt_crc16',
    name: 'AXI-Stream Zero-Bubble Skid Buffer & CRC-16-CCITT Frame Checker (native_sv)',
    profile: 'native_sv',
    setupWorkspace(caseDir) {
      fs.mkdirSync(caseDir, { recursive: true });
      fs.writeFileSync(path.join(caseDir, 'AXIS_CRC16_SPEC.md'), buildAxisPktCrc16SpecMarkdown(), 'utf8');
    },
    prompt:
      'Read `AXIS_CRC16_SPEC.md` using `spec_ingest` and implement the 3-module, 2-wave AXI-Stream Zero-Bubble Skid Buffer & CRC-16-CCITT-FALSE Frame Checker in SystemVerilog/Verilog (`native_sv`, do NOT invoke Quartus).\n' +
      'Requirements:\n' +
      '- Decompose into Wave-0 leaves `crc16_ccitt_byte` (combinational) and `axis_skid_reg` (sequential valid/ready skid), and Wave-1 top module `axis_crc16_checker`.\n' +
      '- Preserve exact port names and widths from `AXIS_CRC16_SPEC.md` (`s_valid/s_ready/s_data/s_last`, `m_valid/m_ready/m_data/m_last`, `pkt_crc[15:0]`, `pkt_count[7:0]`).\n' +
      '- Verify CRC-16-CCITT-FALSE on `"123456789"` (`16\'h29B1`), back-to-back `0xA5` (`16\'h04BF`) with automatic CRC re-init, and multi-cycle `m_ready=0` backpressure stalls (mid-packet and on `m_last=1`) with 0 inferred latches.',
  },
];

function parseCliArgs(argv) {
  const opts = {
    list: false,
    verifyPricing: false,
    ablation2x2: false,
    controlPlaneEval: false,
    jobs: 1,
    codeMode: 'off',
    decisionModel: 'on',
    economyModel: '',
    frontierModel: '',
    cases: null,
    outDir: path.join(PKG_ROOT, '.benchmark-runs'),
    timeoutSec: 900,
    dynamicTimeout: 'on',
    maxTimeoutSec: 0,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--list') opts.list = true;
    else if (arg === '--verify-pricing') opts.verifyPricing = true;
    else if (arg === '--ablation-2x2') opts.ablation2x2 = true;
    else if (arg === '--control-plane-eval') opts.controlPlaneEval = true;
    else if (arg === '--parallel') opts.jobs = 4;
    else if (arg === '--jobs' && argv[i + 1]) {
      opts.jobs = Math.max(1, Math.min(8, Number(argv[++i]) || 1));
    } else if (arg === '--code-mode' && argv[i + 1]) {
      opts.codeMode = parseToggleFlag(argv[++i], false) ? 'on' : 'off';
    } else if (arg === '--decision-model' && argv[i + 1]) {
      opts.decisionModel = parseToggleFlag(argv[++i], true) ? 'on' : 'off';
    } else if (arg === '--dynamic-timeout' && argv[i + 1]) {
      opts.dynamicTimeout = parseToggleFlag(argv[++i], true) ? 'on' : 'off';
    } else if (arg === '--max-timeout-sec' && argv[i + 1]) {
      opts.maxTimeoutSec = Math.max(0, Number(argv[++i]) || 0);
    } else if (arg === '--economy-model' && argv[i + 1]) {
      opts.economyModel = String(argv[++i]).trim();
    } else if (arg === '--frontier-model' && argv[i + 1]) {
      opts.frontierModel = String(argv[++i]).trim();
    } else if (arg === '--cases' && argv[i + 1]) {
      opts.cases = argv[++i].split(',').map((s) => s.trim()).filter(Boolean);
    } else if (arg === '--out-dir' && argv[i + 1]) {
      opts.outDir = path.resolve(argv[++i]);
    } else if (arg === '--timeout-sec' && argv[i + 1]) {
      opts.timeoutSec = Math.max(60, Number(argv[++i]) || 900);
    }
  }
  return opts;
}

function collectRtlSourceFiles(caseDir) {
  const rtlDir = path.join(caseDir, 'rtl');
  if (!fs.existsSync(rtlDir)) return [];
  const results = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(sv|v)$/i.test(entry.name) && !/^tb_/i.test(entry.name) && !/_tb\.(sv|v)$/i.test(entry.name)) {
        results.push(path.relative(caseDir, full).replace(/\\/g, '/'));
      }
    }
  };
  walk(rtlDir);
  return results.sort();
}

function buildExternalOracleTestbench(caseId) {
  if (caseId === 't1_nand_johnson') {
    return [
      '`timescale 1ns/1ps',
      'module __ext_oracle_tb;',
      '  logic clk = 1\'b0;',
      '  logic reset = 1\'b1;',
      '  logic [2:0] q;',
      '  johnson_counter_3bit dut (.clk(clk), .reset(reset), .q(q));',
      '  int idx;',
      '  logic [2:0] expected [0:6];',
      '  initial begin',
      '    expected[0] = 3\'b000;',
      '    expected[1] = 3\'b100;',
      '    expected[2] = 3\'b110;',
      '    expected[3] = 3\'b111;',
      '    expected[4] = 3\'b011;',
      '    expected[5] = 3\'b001;',
      '    expected[6] = 3\'b000;',
      '    // Hold reset cleanly through a full clock cycle',
      '    #5; clk = 1\'b1; #5; clk = 1\'b0; #3;',
      '    if (q !== 3\'b000) begin',
      '      $display("EXT_ORACLE_FAIL: reset expected 000 got %b", q);',
      '      $finish(1);',
      '    end',
      '    reset = 1\'b0;',
      '    for (idx = 1; idx <= 6; idx = idx + 1) begin',
      '      #2; clk = 1\'b1; #5; clk = 1\'b0; #3;',
      '      if (q !== expected[idx]) begin',
      '        $display("EXT_ORACLE_FAIL: step %0d expected %b got %b", idx, expected[idx], q);',
      '        $finish(1);',
      '      end',
      '    end',
      '    $display("EXT_ORACLE_PASS: t1_nand_johnson (7 states verified)");',
      '    $finish(0);',
      '  end',
      'endmodule',
      '',
    ].join('\n');
  }

  if (caseId === 't2_sync_fifo') {
    return [
      '`timescale 1ns/1ps',
      'module __ext_oracle_tb;',
      '  logic clk = 1\'b0;',
      '  logic rst_n = 1\'b0;',
      '  logic wr_en = 1\'b0;',
      '  logic rd_en = 1\'b0;',
      '  logic [7:0] din = 8\'h00;',
      '  logic [7:0] dout;',
      '  logic full;',
      '  logic empty;',
      '  sync_fifo #(.WIDTH(8), .DEPTH(8)) dut (',
      '    .clk(clk), .rst_n(rst_n), .wr_en(wr_en), .rd_en(rd_en),',
      '    .din(din), .dout(dout), .full(full), .empty(empty)',
      '  );',
      '  task automatic step_clk();',
      '    begin #2; clk = 1\'b1; #5; clk = 1\'b0; #3; end',
      '  endtask',
      '  int i;',
      '  initial begin',
      '    step_clk();',
      '    if (empty !== 1\'b1 || full !== 1\'b0) begin',
      '      $display("EXT_ORACLE_FAIL: after reset empty=%b full=%b", empty, full); $finish(1);',
      '    end',
      '    rst_n = 1\'b1;',
      '    for (i = 0; i < 8; i++) begin',
      '      wr_en = 1\'b1; rd_en = 1\'b0; din = 8\'hA0 + i[7:0];',
      '      step_clk();',
      '      if (empty !== 1\'b0) begin $display("EXT_ORACLE_FAIL: unexpectedly empty at i=%0d", i); $finish(1); end',
      '    end',
      '    if (full !== 1\'b1) begin $display("EXT_ORACLE_FAIL: expected full after 8 writes"); $finish(1); end',
      '    // Overflow write must not corrupt contents',
      '    wr_en = 1\'b1; rd_en = 1\'b0; din = 8\'hEE; step_clk();',
      '    if (full !== 1\'b1) begin $display("EXT_ORACLE_FAIL: overflow dropped full flag"); $finish(1); end',
      '    // Read 1 item (0xA0), then perform simultaneous read+write (read 0xA1, write 0xB0)',
      '    wr_en = 1\'b0; rd_en = 1\'b1; step_clk();',
      '    if (dout !== 8\'hA0) begin $display("EXT_ORACLE_FAIL: first read expected A0 got %h", dout); $finish(1); end',
      '    wr_en = 1\'b1; rd_en = 1\'b1; din = 8\'hB0; step_clk();',
      '    if (dout !== 8\'hA1) begin $display("EXT_ORACLE_FAIL: sim RW expected A1 got %h", dout); $finish(1); end',
      '    // Drain remaining A2..A7',
      '    wr_en = 1\'b0; rd_en = 1\'b1;',
      '    for (i = 2; i < 8; i++) begin',
      '      step_clk();',
      '      if (dout !== (8\'hA0 + i[7:0])) begin $display("EXT_ORACLE_FAIL: drain %0d expected %h got %h", i, 8\'hA0 + i[7:0], dout); $finish(1); end',
      '    end',
      '    step_clk();',
      '    if (dout !== 8\'hB0 || empty !== 1\'b1) begin',
      '      $display("EXT_ORACLE_FAIL: tail expected B0 & empty=1, got %h & empty=%b", dout, empty); $finish(1);',
      '    end',
      '    $display("EXT_ORACLE_PASS: t2_sync_fifo (push/overflow/simRW/drain verified)");',
      '    $finish(0);',
      '  end',
      'endmodule',
      '',
    ].join('\n');
  }

  if (caseId === 't3_aes128_round') {
    return [
      '`timescale 1ns/1ps',
      'module __ext_oracle_tb;',
      '  logic [127:0] state_in;',
      '  logic [127:0] round_key;',
      '  logic [127:0] state_out;',
      '  aes_round_top dut (.state_in(state_in), .round_key(round_key), .state_out(state_out));',
      '  initial begin',
      '    // Vector 1: Official NIST FIPS-197 Appendix B Round 1',
      '    state_in  = 128\'h193de3bea0f4e22b9ac68d2ae9f84808;',
      '    round_key = 128\'ha0fafe1788542cb123a339392a6c7605;',
      '    #10;',
      '    if (state_out !== 128\'ha49c7ff2689f352b6b5bea43026a5049) begin',
      '      $display("EXT_ORACLE_FAIL: FIPS197 AppB expected a49c7ff2689f352b6b5bea43026a5049 got %032h", state_out);',
      '      $finish(1);',
      '    end',
      '    // Vector 2: Zero-key MixColumns intermediate check (MixColumns == 046681e5...)',
      '    state_in  = 128\'h193de3bea0f4e22b9ac68d2ae9f84808;',
      '    round_key = 128\'h00000000000000000000000000000000;',
      '    #10;',
      '    if (state_out !== 128\'h046681e5e0cb199a48f8d37a2806264c) begin',
      '      $display("EXT_ORACLE_FAIL: ZeroKey expected 046681e5e0cb199a48f8d37a2806264c got %032h", state_out);',
      '      $finish(1);',
      '    end',
      '    // Vector 3: All-zero state invariance + byte-lane endianness check (S[0]=0x63 ^ key)',
      '    state_in  = 128\'h00000000000000000000000000000000;',
      '    round_key = 128\'h0102030405060708090a0b0c0d0e0f10;',
      '    #10;',
      '    if (state_out !== 128\'h626160676665646b6a69686f6e6d6c73) begin',
      '      $display("EXT_ORACLE_FAIL: EndianCheck expected 626160676665646b6a69686f6e6d6c73 got %032h", state_out);',
      '      $finish(1);',
      '    end',
      '    $display("EXT_ORACLE_PASS: t3_aes128_round (FIPS197 + 2 out-of-spec vectors verified)");',
      '    $finish(0);',
      '  end',
      'endmodule',
      '',
    ].join('\n');
  }

  if (caseId === 't4_axis_pkt_crc16') {
    return [
      '`timescale 1ns/1ps',
      'module __ext_oracle_tb;',
      '  reg         clk = 1\'b0;',
      '  reg         rst_n = 1\'b0;',
      '  reg         s_valid = 1\'b0;',
      '  wire        s_ready;',
      '  reg  [7:0]  s_data = 8\'h00;',
      '  reg         s_last = 1\'b0;',
      '  wire        m_valid;',
      '  reg         m_ready = 1\'b1;',
      '  wire [7:0]  m_data;',
      '  wire        m_last;',
      '  wire [15:0] pkt_crc;',
      '  wire [7:0]  pkt_count;',
      '',
      '  always #5 clk = ~clk;',
      '',
      '  axis_crc16_checker dut (',
      '    .clk(clk), .rst_n(rst_n),',
      '    .s_valid(s_valid), .s_ready(s_ready), .s_data(s_data), .s_last(s_last),',
      '    .m_valid(m_valid), .m_ready(m_ready), .m_data(m_data), .m_last(m_last),',
      '    .pkt_crc(pkt_crc), .pkt_count(pkt_count)',
      '  );',
      '',
      '  reg [7:0]  exp_bytes [0:15];',
      '  reg        exp_lasts [0:15];',
      '  reg [15:0] exp_crcs  [0:3];',
      '  integer rx_idx = 0;',
      '  integer tx_idx = 0;',
      '  integer pkt_idx = 0;',
      '  integer cyc = 0;',
      '  integer stall_last_left = 0;',
      '  integer stall_mid_left = 0;',
      '  reg     mid_stall_armed = 1\'b0;',
      '  reg     last_stall_armed = 1\'b0;',
      '  reg     saw_mid_stall = 1\'b0;',
      '  reg     saw_last_stall = 1\'b0;',
      '  reg [15:0] stalled_crc_hold = 16\'h0000;',
      '',
      '  task fail_now;',
      '    input [8*80-1:0] msg;',
      '    begin',
      '      $display("EXT_ORACLE_FAIL: %0s (cyc=%0d rx=%0d tx=%0d m_valid=%b m_ready=%b m_data=%02h m_last=%b pkt_crc=%04h pkt_count=%0d)",',
      '               msg, cyc, rx_idx, tx_idx, m_valid, m_ready, m_data, m_last, pkt_crc, pkt_count);',
      '      $finish(1);',
      '    end',
      '  endtask',
      '',
      '  initial begin',
      '    // Packet 0: ASCII "123456789" -> CRC-16-CCITT-FALSE = 16\'h29B1',
      '    exp_bytes[0]=8\'h31; exp_lasts[0]=0;',
      '    exp_bytes[1]=8\'h32; exp_lasts[1]=0;',
      '    exp_bytes[2]=8\'h33; exp_lasts[2]=0;',
      '    exp_bytes[3]=8\'h34; exp_lasts[3]=0;',
      '    exp_bytes[4]=8\'h35; exp_lasts[4]=0;',
      '    exp_bytes[5]=8\'h36; exp_lasts[5]=0;',
      '    exp_bytes[6]=8\'h37; exp_lasts[6]=0;',
      '    exp_bytes[7]=8\'h38; exp_lasts[7]=0;',
      '    exp_bytes[8]=8\'h39; exp_lasts[8]=1;',
      '    // Packet 1: single byte 0xA5 (no external reset) -> 16\'h04BF',
      '    exp_bytes[9]=8\'hA5; exp_lasts[9]=1;',
      '    // Packet 2: 4-byte backpressure stress [12, 34, 56, 78] -> 16\'h30EC',
      '    exp_bytes[10]=8\'h12; exp_lasts[10]=0;',
      '    exp_bytes[11]=8\'h34; exp_lasts[11]=0;',
      '    exp_bytes[12]=8\'h56; exp_lasts[12]=0;',
      '    exp_bytes[13]=8\'h78; exp_lasts[13]=1;',
      '    exp_crcs[0] = 16\'h29B1;',
      '    exp_crcs[1] = 16\'h04BF;',
      '    exp_crcs[2] = 16\'h30EC;',
      '',
      '    // Test 1: Synchronous active-low reset check',
      '    rst_n = 1\'b0; s_valid = 1\'b0; m_ready = 1\'b1;',
      '    repeat (2) @(posedge clk);',
      '    #1;',
      '    if (m_valid !== 1\'b0 || s_ready !== 1\'b1 || pkt_count !== 8\'d0)',
      '      fail_now("Reset invariants failed");',
      '    @(negedge clk);',
      '    rst_n = 1\'b1;',
      '',
      '    // Stream all 14 beats across 3 packets with mid-packet and m_last backpressure stalls on Packet 2',
      '    for (cyc = 0; cyc < 60 && rx_idx < 14; cyc = cyc + 1) begin',
      '      if (tx_idx < 14) begin',
      '        s_valid = 1\'b1;',
      '        s_data  = exp_bytes[tx_idx];',
      '        s_last  = exp_lasts[tx_idx];',
      '      end else begin',
      '        s_valid = 1\'b0;',
      '        s_data  = 8\'h00;',
      '        s_last  = 1\'b0;',
      '      end',
      '',
      '      if (rx_idx == 11 && !mid_stall_armed) begin',
      '        mid_stall_armed = 1\'b1;',
      '        stall_mid_left = 2;',
      '      end',
      '      if (rx_idx == 13 && !last_stall_armed) begin',
      '        last_stall_armed = 1\'b1;',
      '        stall_last_left = 3;',
      '      end',
      '      if (stall_mid_left > 0) m_ready = 1\'b0;',
      '      else if (stall_last_left > 0) m_ready = 1\'b0;',
      '      else m_ready = 1\'b1;',
      '',
      '      #2;',
      '      if (m_valid === 1\'b1 && m_ready === 1\'b0 && rx_idx == 11 && stall_mid_left > 0) begin',
      '        saw_mid_stall = 1\'b1;',
      '        if (m_data !== 8\'h34 || m_last !== 1\'b0) fail_now("Mid-packet stall corrupted beat");',
      '        stall_mid_left = stall_mid_left - 1;',
      '      end else if (m_valid === 1\'b1 && m_ready === 1\'b0 && rx_idx == 13 && stall_last_left > 0) begin',
      '        if (!saw_last_stall) begin',
      '          saw_last_stall = 1\'b1;',
      '          stalled_crc_hold = pkt_crc;',
      '        end',
      '        if (m_data !== 8\'h78 || m_last !== 1\'b1) fail_now("m_last stall corrupted final beat");',
      '        if (pkt_crc !== 16\'h30EC || pkt_crc !== stalled_crc_hold) fail_now("pkt_crc unstable or wrong during m_last stall");',
      '        if (pkt_count !== 8\'d2) fail_now("pkt_count incremented prematurely during m_last stall");',
      '        stall_last_left = stall_last_left - 1;',
      '      end',
      '',
      '      @(posedge clk);',
      '      if (s_valid && s_ready && tx_idx < 14) begin',
      '        tx_idx = tx_idx + 1;',
      '      end',
      '      if (m_valid && m_ready) begin',
      '        if (m_data !== exp_bytes[rx_idx]) fail_now("Output m_data byte mismatch");',
      '        if (m_last !== exp_lasts[rx_idx]) fail_now("Output m_last mismatch");',
      '        if (m_last === 1\'b1) begin',
      '          if (pkt_crc !== exp_crcs[pkt_idx]) fail_now("Packet CRC-16-CCITT-FALSE mismatch on m_last");',
      '          pkt_idx = pkt_idx + 1;',
      '        end',
      '        rx_idx = rx_idx + 1;',
      '      end',
      '      @(negedge clk);',
      '    end',
      '',
      '    s_valid = 1\'b0; s_last = 1\'b0; m_ready = 1\'b1;',
      '    @(posedge clk); #1;',
      '    if (rx_idx !== 14 || pkt_idx !== 3) fail_now("Incomplete stream reception");',
      '    if (pkt_count !== 8\'d3) fail_now("Final pkt_count mismatch (expected 3)");',
      '    if (!saw_mid_stall || !saw_last_stall) fail_now("Backpressure stall conditions did not trigger");',
      '    if (m_valid !== 1\'b0) fail_now("Spurious duplicate beat emitted after last packet");',
      '    $display("EXT_ORACLE_PASS: t4_axis_pkt_crc16 (14 beats, 3 packets, CRC=29B1/04BF/30EC, mid+last stalls verified)");',
      '    $finish(0);',
      '  end',
      '',
      '  initial begin #20000; $display("EXT_ORACLE_FAIL: timeout"); $finish(1); end',
      'endmodule',
      '',
    ].join('\n');
  }

  return null;
}

export async function verifyCaseExternalOracle(caseId, caseDir) {
  const rtlFiles = collectRtlSourceFiles(caseDir);
  if (rtlFiles.length === 0) {
    return { ok: false, reason: 'No RTL files found under rtl/', rtlFiles: [] };
  }

  if (caseId === 't1_nand_johnson') {
    const dffFiles = rtlFiles.filter((f) => /pos_edge_dff/i.test(f));
    const dffText = dffFiles.map((f) => fs.readFileSync(path.join(caseDir, f), 'utf8')).join('\n');
    if (!/\bnand\b/i.test(dffText)) {
      return { ok: false, reason: 'pos_edge_dff lacks structural nand primitive', rtlFiles };
    }
  }

  const tbSource = buildExternalOracleTestbench(caseId);
  if (!tbSource) {
    return { ok: false, reason: `No oracle testbench defined for ${caseId}`, rtlFiles };
  }

  const ivCheck = await resolveEdaTool('iverilog');
  if (!ivCheck.found) {
    return { ok: false, reason: 'iverilog unavailable for external oracle', rtlFiles };
  }

  const oracleDir = path.join(caseDir, '.ext_oracle');
  fs.mkdirSync(oracleDir, { recursive: true });
  const oracleTbRel = '.ext_oracle/ext_oracle_tb.sv';
  const oracleOutRel = '.ext_oracle/ext_oracle.vvp';
  fs.writeFileSync(path.join(caseDir, oracleTbRel), tbSource, 'utf8');

  const comp = await runEdaCommand(
    'iverilog',
    ['-g2012', '-Wall', '-s', '__ext_oracle_tb', '-o', oracleOutRel, ...rtlFiles, oracleTbRel],
    { cwd: caseDir, timeoutMs: 30000 }
  );
  if (!comp.ok) {
    return {
      ok: false,
      reason: 'iverilog compile failed',
      rtlFiles,
      stderr: (comp.stderr || comp.stdout || '').slice(0, 1000),
    };
  }

  const run = await runEdaCommand('vvp', [oracleOutRel], { cwd: caseDir, timeoutMs: 30000 });
  const output = `${run.stdout || ''}\n${run.stderr || ''}`.trim();
  const simPassed = run.ok && /EXT_ORACLE_PASS:/i.test(output) && !/EXT_ORACLE_FAIL:/i.test(output);
  if (!simPassed) {
    return {
      ok: false,
      reason: 'Simulation assertion failed',
      rtlFiles,
      output: output.slice(0, 1200),
    };
  }

  // Independent 0-latch synthesis verification for t4_axis_pkt_crc16
  if (caseId === 't4_axis_pkt_crc16') {
    const yCheck = await resolveEdaTool('yosys');
    if (yCheck.found) {
      const isWsl = yCheck.backend === 'wsl';
      const readCmds = rtlFiles
        .map((f) => {
          const p = isWsl && /^[A-Za-z]:[\\/]/.test(f) ? winPathToWsl(f) : f.replace(/\\/g, '/');
          return `read_verilog -sv "${p.replace(/"/g, '\\"')}"`;
        })
        .join('; ');
      const yRes = await runEdaCommand(
        'yosys',
        ['-p', `${readCmds}; hierarchy -check -top axis_crc16_checker; proc; opt; stat`],
        { cwd: caseDir, timeoutMs: 30000 }
      );
      const yStats = parseYosysStatOutput(`${yRes.stdout || ''}\n${yRes.stderr || ''}`);
      if (!yRes.ok || yStats.latch_count !== 0) {
        return {
          ok: false,
          reason: `Yosys external 0-latch check failed (ok=${yRes.ok}, latches=${yStats.latch_count})`,
          rtlFiles,
          output: `${output}\n${(yRes.stderr || yRes.stdout || '').slice(-400)}`.slice(0, 1200),
        };
      }
    }
  }

  return {
    ok: true,
    reason: 'EXT_ORACLE_PASS',
    rtlFiles,
    output: output.slice(0, 1200),
  };
}

function buildHeadlessPatchArgs(caseDir) {
  const args = [];
  const oracleDir = caseDir ? path.join(caseDir, '.ext_oracle') : os.tmpdir();
  const tmpModelPatch = path.join(oracleDir, 'headless-model.patch.yml');
  const written = writeExpandedRuntimeModelPatch({ outPath: tmpModelPatch, mode: 'headless' });
  if (written) {
    args.push('--patch', written);
  }
  args.push('--patch', path.join(PKG_ROOT, 'config', 'headless.patch.yml'));
  return args;
}

function loadStoredOpenRouterKey() {
  if (process.env.OPENROUTER_API_KEY) return process.env.OPENROUTER_API_KEY;
  const credPath = path.join(os.homedir(), '.dsh', '.credentials.yaml');
  if (fs.existsSync(credPath)) {
    const rawCred = fs.readFileSync(credPath, 'utf8');
    const keyM = rawCred.match(/^\s*OPENROUTER_API_KEY\s*:\s*(.+)$/m);
    if (keyM) {
      const k = keyM[1].trim().replace(/^['"]|['"]$/g, '');
      if (k) {
        process.env.OPENROUTER_API_KEY = k;
        return k;
      }
    }
  }
  return '';
}

function runHeadlessCase(benchCase, caseDir, timeoutSec, runOpts = {}) {
  const codeMode = runOpts.codeMode === 'on' ? 'on' : 'off';
  const decisionModel = runOpts.decisionModel === 'off' ? 'off' : 'on';
  if (decisionModel === 'on') loadStoredOpenRouterKey();
  return new Promise((resolve) => {
    const startedAt = Date.now();
    const patchArgs = buildHeadlessPatchArgs(caseDir);
    const isolatedLessons = path.join(caseDir, '.ext_oracle', 'global_lessons.json');
    const child = spawn(
      process.execPath,
      ['--use-system-ca', DSH_BIN_JS, 'headless', ...patchArgs, '--json', '-'],
      {
        cwd: caseDir,
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe'],
        env: {
          ...process.env,
          SPEC2RTL_WATCH_CWD: caseDir,
          SPEC2RTL_GLOBAL_LESSONS_PATH: isolatedLessons,
          SPEC2RTL_CODE_MODE: codeMode,
          SPEC2RTL_DECISION_MODEL: decisionModel,
          SPEC2RTL_DECISION_DRIVER: decisionModel === 'on' ? 'hybrid' : 'none',
          SPEC2RTL_ECONOMY_MODEL: runOpts.economyModel || '',
          SPEC2RTL_FRONTIER_MODEL: runOpts.frontierModel || '',
          DSH_PERMISSION_MODE: 'danger-full-access',
        },
      }
    );

    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const useDynamic = runOpts.dynamicTimeout !== 'off';
    let staticTimer = null;
    let watchdog = null;

    if (useDynamic) {
      watchdog = createDynamicRunWatchdog({
        cwd: caseDir,
        child,
        baseTimeoutSec: timeoutSec,
        maxTimeoutSec: Number(runOpts.maxTimeoutSec || 0),
        onEvent: (ev) => {
          if (ev.type === 'extended') {
            console.error(`[bench][watchdog] ${benchCase.id}: extended budget -> ${ev.budgetSec}s (${ev.reason})`);
          } else if (ev.type === 'stop') {
            timedOut = Boolean(ev.timedOut);
            console.error(`[bench][watchdog] ${benchCase.id}: stop (${ev.reason}, timedOut=${timedOut}, budget=${ev.budgetSec}s)`);
          }
        },
      });
    } else {
      staticTimer = setTimeout(() => {
        timedOut = true;
        try { child.kill('SIGKILL'); } catch {}
      }, timeoutSec * 1000);
    }

    child.stdout.on('data', (d) => {
      stdout += d.toString('utf8');
      watchdog?.notifyStreamActivity();
    });
    child.stderr.on('data', (d) => {
      stderr += d.toString('utf8');
      watchdog?.notifyStreamActivity();
    });

    child.on('close', (code) => {
      if (staticTimer) clearTimeout(staticTimer);
      watchdog?.stop();
      const watchdogSummary = watchdog
        ? watchdog.getSummary()
        : { dynamicEnabled: false, timedOut, terminationReason: timedOut ? 'STATIC_TIMEOUT' : 'NORMAL_EXIT', finalBudgetSec: timeoutSec };
      const finalTimedOut = Boolean(watchdogSummary.timedOut);
      const effectiveExit =
        watchdogSummary.terminationReason === 'COMPLETED_SETTLE_HARVEST'
          ? 0
          : (code ?? (finalTimedOut ? 124 : 1));
      const durationSec = Number(((Date.now() - startedAt) / 1000).toFixed(2));
      const jsonOutPath = path.join(caseDir, '.ext_oracle', 'headless_stdout.log');
      fs.mkdirSync(path.dirname(jsonOutPath), { recursive: true });
      fs.writeFileSync(jsonOutPath, stdout, 'utf8');
      resolve({
        exitCode: effectiveExit,
        timedOut: finalTimedOut,
        durationSec,
        stdoutBytes: Buffer.byteLength(stdout, 'utf8'),
        stderrTail: stderr.trim().slice(-600),
        watchdog: watchdogSummary,
      });
    });

    child.stdin.write(benchCase.prompt + '\n');
    child.stdin.end();
  });
}

function extractTraceTelemetry(caseDir) {
  const tracePath = path.join(caseDir, '.spec2rtl', 'trace.jsonl');
  if (!fs.existsSync(tracePath)) return { totalToolCalls: 0, runCodeCalls: 0, globCalls: 0, quartusRuns: 0, yosysEquivRuns: 0 };
  const events = fs
    .readFileSync(tracePath, 'utf8')
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      try { return JSON.parse(line); } catch { return null; }
    })
    .filter(Boolean);
  const postEvents = events.filter((e) => e.event === 'PostToolUse');
  const toolEvents = postEvents.length > 0 ? postEvents : events.filter((e) => e.event === 'PreToolUse');
  let totalToolCalls = 0;
  let runCodeCalls = 0;
  let globCalls = 0;
  let quartusRuns = 0;
  let yosysEquivRuns = 0;
  for (const ev of toolEvents) {
    totalToolCalls += 1;
    const tool = String(ev.toolName || ev.tool_name || '');
    if (tool === 'run_code') runCodeCalls += 1;
    if (tool === 'glob' || tool === 'tool-fs-search') globCalls += 1;
    if (tool === 'quartus_compile') quartusRuns += 1;
    if (tool === 'yosys_equiv') yosysEquivRuns += 1;
  }
  return { totalToolCalls, runCodeCalls, globCalls, quartusRuns, yosysEquivRuns };
}

function readSelfHostedRouterConfigRedacted() {
  const desktopPatch = path.join(os.homedir(), '.dsh', 'profiles', 'desktop', 'cordis.patch.yml');
  const credPath = path.join(os.homedir(), '.dsh', '.credentials.yaml');
  let baseURL = process.env.SELF_HOSTED_BASE_URL || 'http://127.0.0.1:8080/v1';
  let model = 'cx/gpt-6-luna(xhigh)';
  if (fs.existsSync(desktopPatch)) {
    const raw = fs.readFileSync(desktopPatch, 'utf8');
    const urlM = raw.match(/baseURL\s*:\s*([^\s#]+)/);
    if (urlM) baseURL = urlM[1].trim().replace(/^['"]|['"]$/g, '');
    const modM = raw.match(/model\s*:\s*([^\s#]+)/);
    if (modM) model = modM[1].trim().replace(/^['"]|['"]$/g, '');
  }
  let apiKey = process.env.SELF_HOSTED_API_KEY || '';
  if (!apiKey && fs.existsSync(credPath)) {
    const rawCred = fs.readFileSync(credPath, 'utf8');
    const keyM = rawCred.match(/^\s*SELF_HOSTED_API_KEY\s*:\s*(.+)$/m);
    if (keyM) apiKey = keyM[1].trim().replace(/^['"]|['"]$/g, '');
  }
  return { baseURL: baseURL.replace(/\/+$/, ''), model, apiKey };
}

export async function verifyLiveLunaPricing() {
  const cfg = readSelfHostedRouterConfigRedacted();
  if (!cfg.apiKey) {
    return { ok: false, error: 'SELF_HOSTED_API_KEY not found in env or ~/.dsh/.credentials.yaml' };
  }
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.apiKey}` };
  const modelsRes = await fetch(`${cfg.baseURL}/models`, { headers, signal: AbortSignal.timeout(12000) });
  const modelsJson = modelsRes.ok ? await modelsRes.json() : { data: [] };
  const lunaMeta = (modelsJson.data || []).find((m) => /gpt-6-luna/i.test(String(m?.id || ''))) || null;

  const prefix = 'SystemVerilog IEEE 1800-2017 synchronous FIFO pricing probe. '.repeat(80);
  const probes = [];
  for (let i = 1; i <= 2; i++) {
    const t0 = Date.now();
    const res = await fetch(`${cfg.baseURL}/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: cfg.model,
        messages: [
          { role: 'system', content: prefix },
          { role: 'user', content: `Reply OK ${i}` },
        ],
        max_tokens: 16,
      }),
      signal: AbortSignal.timeout(20000),
    });
    const body = await res.json().catch(() => ({}));
    const cost = calculateStepCost(body.usage || {}, body.model || cfg.model);
    probes.push({
      probe: i,
      httpStatus: res.status,
      latencyMs: Date.now() - t0,
      model: body.model || cfg.model,
      rawUsage: body.usage || null,
      cost,
    });
  }

  const liquidProbe = await fetch(`${cfg.baseURL}/chat/completions`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: 'liquid/d1.3-ultra',
      messages: [{ role: 'user', content: 'Choose A or B' }],
      max_tokens: 8,
    }),
    signal: AbortSignal.timeout(10000),
  }).then(async (r) => ({ httpStatus: r.status, error: (await r.json().catch(() => ({})))?.error?.message || null }))
    .catch((e) => ({ httpStatus: 0, error: String(e?.message || e) }));

  const openrouterKey = loadStoredOpenRouterKey();
  let openrouterLiquidProbe = null;
  if (openrouterKey) {
    const orRouter = createDecisionRouter({ driver: 'openrouter', enabled: true, openrouterKey, noCache: true });
    const d2 = await orRouter.decideFailureCategory({
      stage: 'rtl_synth',
      logText: 'Yosys inferred latch $dlatch on signal next_state in combinational block',
      latchCount: 1,
    });
    openrouterLiquidProbe = {
      driver: d2.driver,
      model: d2.model,
      choice: d2.choice,
      confidence: d2.confidence,
      latencyMs: d2.latencyMs,
      usage: d2.usage || null,
    };
  }

  return {
    ok: probes.every((p) => p.httpStatus === 200 && p.rawUsage && p.rawUsage.prompt_tokens > 0),
    baseURL: cfg.baseURL,
    configuredModel: cfg.model,
    lunaModelMeta: lunaMeta ? { id: lunaMeta.id, contextWindow: lunaMeta.context_length, maxOutput: lunaMeta.max_completion_tokens } : null,
    cacheReadReportedByRouter: probes.some((p) => Number(p.cost.cacheReadTokens || 0) > 0),
    probes,
    liquidOn9Router: liquidProbe,
    openrouterKeyConfigured: Boolean(openrouterKey),
    openrouterLiquidProbe,
  };
}

async function runSingleBenchCase(benchCase, caseDir, timeoutSec, runOpts) {
  benchCase.setupWorkspace(caseDir);
  console.error(`[bench] Running ${benchCase.id} [codeMode=${runOpts.codeMode}, decisionModel=${runOpts.decisionModel}] in ${caseDir}...`);
  const run = await runHeadlessCase(benchCase, caseDir, timeoutSec, runOpts);
  const state = loadState(caseDir);
  const trace = extractTraceTelemetry(caseDir);
  const cost = summarizeWorkspaceCost(caseDir);
  const oracle = await verifyCaseExternalOracle(benchCase.id, caseDir);
  const totalInputAll =
    Number(cost.llm.uncachedInputTokens || 0) +
    Number(cost.llm.cacheReadTokens || 0) +
    Number(cost.llm.cacheWriteTokens || 0);
  const cacheHitRatePct = totalInputAll > 0
    ? Number(((Number(cost.llm.cacheReadTokens || 0) / totalInputAll) * 100).toFixed(2))
    : 0;

  const record = {
    id: benchCase.id,
    name: benchCase.name,
    profile: benchCase.profile,
    codeMode: runOpts.codeMode,
    decisionModel: runOpts.decisionModel,
    exitCode: run.exitCode,
    timedOut: run.timedOut,
    durationSec: run.durationSec,
    watchdog: run.watchdog || null,
    status: state.phase,
    humanInterventions: state.metrics?.human_interventions ?? 0,
    subfunctionsCount: Array.isArray(state.subfunctions) ? state.subfunctions.length : 0,
    allYosysVerified: Array.isArray(state.subfunctions) && state.subfunctions.length > 0 && state.subfunctions.every((s) => s.yosys_verified || s.synth_clean),
    allSimVerified: Array.isArray(state.subfunctions) && state.subfunctions.length > 0 && state.subfunctions.every((s) => s.sv_verified),
    externalOracleOk: oracle.ok,
    externalOracleReason: oracle.reason,
    cacheHitRatePct,
    trace,
    cost,
  };
  console.error(
    `[bench] ${benchCase.id} [cm=${runOpts.codeMode}, dm=${runOpts.decisionModel}]: status=${record.status}, oracle=${record.externalOracleOk}, time=${record.durationSec}s, steps=${cost.llm.steps}, cacheHit=${cacheHitRatePct}%, tokens=${cost.llm.totalTokens}, liquidCalls=${cost.decisionModel.externalCalls}, liquidUsd=$${cost.decisionModel.billedCostUsd.toFixed(6)}, totalUsd=$${cost.totalBilledCostUsd.toFixed(5)}`
  );
  return record;
}

async function runWithConcurrency(items, maxConcurrency, workerFn) {
  const limit = Math.max(1, Math.min(items.length, maxConcurrency));
  const out = new Array(items.length);
  let cursor = 0;
  await Promise.all(
    Array.from({ length: limit }, async () => {
      while (true) {
        const idx = cursor++;
        if (idx >= items.length) break;
        out[idx] = await workerFn(items[idx], idx);
      }
    })
  );
  return out;
}

async function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  if (opts.list) {
    console.log('Available RTL Studio Benchmarks:');
    for (const c of BENCHMARK_CASES) {
      console.log(`  - ${c.id} [${c.profile}]: ${c.name}`);
    }
    process.exit(0);
  }

  if (opts.verifyPricing) {
    const report = await verifyLiveLunaPricing();
    console.log(JSON.stringify(report, null, 2));
    process.exit(report.ok ? 0 : 1);
  }

  const selected = opts.cases
    ? BENCHMARK_CASES.filter((c) => opts.cases.includes(c.id))
    : BENCHMARK_CASES;

  if (selected.length === 0) {
    console.error(`No matching cases for --cases=${(opts.cases || []).join(',')}`);
    process.exit(2);
  }

  fs.mkdirSync(opts.outDir, { recursive: true });

  if (opts.controlPlaneEval) {
    const suiteStartedAt = Date.now();
    const byId = new Map(BENCHMARK_CASES.map((c) => [c.id, c]));
    const jobsSpec = [
      {
        runId: 'cp2_t1_luna',
        label: 't1_nand_johnson · Code=ON · ControlPlane v2 (Luna Effort Tiering)',
        benchCase: byId.get('t1_nand_johnson'),
        runOpts: { codeMode: 'on', decisionModel: 'on', economyModel: '', frontierModel: '' },
      },
      {
        runId: 'cp2_t2_luna',
        label: 't2_sync_fifo · Code=ON · ControlPlane v2 (Luna Effort Tiering)',
        benchCase: byId.get('t2_sync_fifo'),
        runOpts: { codeMode: 'on', decisionModel: 'on', economyModel: '', frontierModel: '' },
      },
      {
        runId: 'cp2_t3_aes_off',
        label: 't3_aes128_round · Code=ON · Decision=OFF (Static xhigh)',
        benchCase: byId.get('t3_aes128_round'),
        runOpts: { codeMode: 'on', decisionModel: 'off', economyModel: '', frontierModel: '' },
      },
      {
        runId: 'cp2_t3_aes_on',
        label: 't3_aes128_round · Code=ON · ControlPlane v2 (Luna Effort Tiering)',
        benchCase: byId.get('t3_aes128_round'),
        runOpts: { codeMode: 'on', decisionModel: 'on', economyModel: '', frontierModel: '' },
      },
      {
        runId: 'cp2_t2_cascade_terra',
        label: 't2_sync_fifo · Code=ON · Multi-Model Cascade (Luna + Terra)',
        benchCase: byId.get('t2_sync_fifo'),
        runOpts: {
          codeMode: 'on',
          decisionModel: 'on',
          economyModel: 'self-hosted:cx/gpt-6-luna(medium)',
          frontierModel: 'self-hosted:cx/gpt-5.6-terra',
        },
      },
    ].filter((j) => Boolean(j.benchCase));

    const results = await runWithConcurrency(jobsSpec, opts.jobs, async (job) => {
      const caseDir = path.join(opts.outDir, job.runId);
      const rec = await runSingleBenchCase(job.benchCase, caseDir, opts.timeoutSec, job.runOpts);
      return { runId: job.runId, label: job.label, ...rec };
    });

    const suiteWallClockSec = Number(((Date.now() - suiteStartedAt) / 1000).toFixed(2));
    const passed = results.filter((r) => r.externalOracleOk && r.status === 'completed').length;
    const summary = {
      generatedAt: new Date().toISOString(),
      parallelJobs: opts.jobs,
      suiteWallClockSec,
      passed,
      total: results.length,
      results,
    };
    const jsonPath = path.join(opts.outDir, 'control_plane_eval_summary.json');
    const mdPath = path.join(opts.outDir, 'control_plane_eval_summary.md');
    fs.writeFileSync(jsonPath, JSON.stringify(summary, null, 2), 'utf8');

    const mdLines = [
      '# System-1 Decision Control Plane v2 — Parallel Live Evaluation',
      '',
      `Parallel Lanes: \`${opts.jobs}\` · Suite Wall-Clock: **${suiteWallClockSec}s** · Passed: **${passed}/${results.length}**`,
      '',
      '| Run | Status | Oracle | Time (s) | Steps | `run_code` | Liquid Calls | Out Tok | Total Tok | Models Used | Total USD |',
      '|---|---|---|---:|---:|---:|---:|---:|---:|---|---:|',
      ...results.map((r) => {
        const models = Object.entries(r.cost?.llm?.byModel || {})
          .map(([m, v]) => `${m}:${v.steps}`)
          .join(', ');
        return `| ${r.label} | ${r.status} | ${r.externalOracleOk ? 'PASS' : `FAIL (${r.externalOracleReason})`} | ${r.durationSec} | ${r.cost.llm.steps} | ${r.trace.runCodeCalls} | ${r.cost.decisionModel.externalCalls} | ${r.cost.llm.outputTokens} | ${r.cost.llm.totalTokens} | \`${models || '-'}\` | $${r.cost.totalBilledCostUsd.toFixed(5)} |`;
      }),
      '',
    ];
    fs.writeFileSync(mdPath, mdLines.join('\n'), 'utf8');
    console.log(JSON.stringify({ jsonPath, mdPath, suiteWallClockSec, passed, total: results.length }, null, 2));
    process.exit(passed === results.length ? 0 : 1);
  }

  if (opts.ablation2x2) {
    const suiteStartedAt = Date.now();
    const matrix = [
      { key: 'm00_cm-off_dm-off', label: 'CodeMode=OFF · Decision=OFF', codeMode: 'off', decisionModel: 'off' },
      { key: 'm01_cm-off_dm-on', label: 'CodeMode=OFF · Decision=ON (liquid/d1.3-ultra)', codeMode: 'off', decisionModel: 'on' },
      { key: 'm10_cm-on_dm-off', label: 'CodeMode=ON · Decision=OFF', codeMode: 'on', decisionModel: 'off' },
      { key: 'm11_cm-on_dm-on', label: 'CodeMode=ON · Decision=ON (liquid/d1.3-ultra)', codeMode: 'on', decisionModel: 'on' },
    ];
    const orderIdx = new Map(selected.map((c, i) => [c.id, i]));
    const cells = await runWithConcurrency(matrix, opts.jobs, async (cfg, cellIdx) => {
      const cellDir = path.join(opts.outDir, cfg.key);
      // Stagger odd/even lanes so at most 2 Quartus compiles overlap when running 4 cells in parallel
      const laneCases = cellIdx % 2 === 1 && selected.length > 1 ? [...selected].reverse() : selected;
      const rawResults = [];
      for (const benchCase of laneCases) {
        const caseDir = path.join(cellDir, benchCase.id);
        rawResults.push(await runSingleBenchCase(benchCase, caseDir, opts.timeoutSec, cfg));
      }
      const cellResults = rawResults.sort((a, b) => (orderIdx.get(a.id) ?? 0) - (orderIdx.get(b.id) ?? 0));
      const passed = cellResults.filter((r) => r.externalOracleOk && r.status === 'completed').length;
      const totalDurationSec = Number(cellResults.reduce((a, r) => a + r.durationSec, 0).toFixed(2));
      const totalSteps = cellResults.reduce((a, r) => a + r.cost.llm.steps, 0);
      const totalInputTokens = cellResults.reduce((a, r) => a + r.cost.llm.uncachedInputTokens, 0);
      const totalCachedTokens = cellResults.reduce((a, r) => a + r.cost.llm.cacheReadTokens, 0);
      const totalOutputTokens = cellResults.reduce((a, r) => a + r.cost.llm.outputTokens, 0);
      const totalTokens = cellResults.reduce((a, r) => a + r.cost.llm.totalTokens, 0);
      const totalRunCodeCalls = cellResults.reduce((a, r) => a + r.trace.runCodeCalls, 0);
      const totalToolCalls = cellResults.reduce((a, r) => a + r.trace.totalToolCalls, 0);
      const totalLiquidCalls = cellResults.reduce((a, r) => a + r.cost.decisionModel.externalCalls, 0);
      const totalLiquidTokens = cellResults.reduce((a, r) => a + r.cost.decisionModel.billedInputTokens, 0);
      const totalLlmUsd = Number(cellResults.reduce((a, r) => a + r.cost.llm.costUsd, 0).toFixed(6));
      const totalLiquidBilledUsd = Number(cellResults.reduce((a, r) => a + r.cost.decisionModel.billedCostUsd, 0).toFixed(6));
      const totalLiquidEstUsd = Number(cellResults.reduce((a, r) => a + r.cost.decisionModel.estimatedLiquidCostUsd, 0).toFixed(6));
      const totalBilledUsd = Number(cellResults.reduce((a, r) => a + r.cost.totalBilledCostUsd, 0).toFixed(6));
      const totalWithLiquidUsd = Number(cellResults.reduce((a, r) => a + r.cost.totalWithProjectedLiquidUsd, 0).toFixed(6));
      return {
        ...cfg,
        passed,
        total: cellResults.length,
        totalDurationSec,
        totalSteps,
        totalRunCodeCalls,
        totalToolCalls,
        totalLiquidCalls,
        totalLiquidTokens,
        totalInputTokens,
        totalCachedTokens,
        totalOutputTokens,
        totalTokens,
        totalLlmUsd,
        totalLiquidBilledUsd,
        totalLiquidEstUsd,
        totalBilledUsd,
        totalWithLiquidUsd,
        cases: cellResults,
      };
    });

    const suiteWallClockSec = Number(((Date.now() - suiteStartedAt) / 1000).toFixed(2));
    const baseUsd = cells[0]?.totalBilledUsd || 0;
    for (const c of cells) {
      c.deltaVsBaselinePct = baseUsd > 0 ? Number((((c.totalBilledUsd - baseUsd) / baseUsd) * 100).toFixed(2)) : 0;
    }

    const summary = {
      generatedAt: new Date().toISOString(),
      parallelJobs: opts.jobs,
      suiteWallClockSec,
      cases: selected.map((c) => c.id),
      cells,
    };
    const jsonPath = path.join(opts.outDir, 'ablation_2x2_summary.json');
    const mdPath = path.join(opts.outDir, 'ablation_2x2_summary.md');
    fs.writeFileSync(jsonPath, JSON.stringify(summary, null, 2), 'utf8');

    const mdLines = [
      '# RTL Studio 2x2 Cost & Performance Ablation Matrix (Live OpenRouter liquid/d1.3-ultra)',
      '',
      `Cases: ${selected.map((c) => `\`${c.id}\``).join(', ')} · Parallel Lanes: \`${opts.jobs}\` · Suite Wall-Clock: **${suiteWallClockSec}s**`,
      '',
      '| Config | Pass | Sum Time (s) | LLM Steps | `run_code` | Liquid Calls | Input Tok | Cached Tok | Output Tok | Total Tok | Luna USD | Liquid Real USD | Total Billed USD | vs Baseline |',
      '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|',
      ...cells.map((c) =>
        `| ${c.label} | ${c.passed}/${c.total} | ${c.totalDurationSec} | ${c.totalSteps} | ${c.totalRunCodeCalls} | ${c.totalLiquidCalls} | ${c.totalInputTokens} | ${c.totalCachedTokens} | ${c.totalOutputTokens} | ${c.totalTokens} | $${c.totalLlmUsd.toFixed(5)} | $${c.totalLiquidBilledUsd.toFixed(6)} | $${c.totalBilledUsd.toFixed(5)} | ${c.deltaVsBaselinePct >= 0 ? '+' : ''}${c.deltaVsBaselinePct}% |`
      ),
      '',
    ];
    fs.writeFileSync(mdPath, mdLines.join('\n'), 'utf8');
    console.log(JSON.stringify({ jsonPath, mdPath, suiteWallClockSec, cells: cells.map(({ cases: _c, ...rest }) => rest) }, null, 2));
    const allPassed = cells.every((c) => c.passed === c.total);
    process.exit(allPassed ? 0 : 1);
  }

  const results = await runWithConcurrency(selected, opts.jobs, async (benchCase) => {
    const caseDir = path.join(opts.outDir, benchCase.id);
    return runSingleBenchCase(benchCase, caseDir, opts.timeoutSec, opts);
  });

  const summary = {
    generatedAt: new Date().toISOString(),
    codeMode: opts.codeMode,
    decisionModel: opts.decisionModel,
    total: results.length,
    passed: results.filter((r) => r.externalOracleOk && r.status === 'completed').length,
    results,
  };

  const jsonPath = path.join(opts.outDir, 'benchmark_summary.json');
  const mdPath = path.join(opts.outDir, 'benchmark_summary.md');
  fs.writeFileSync(jsonPath, JSON.stringify(summary, null, 2), 'utf8');

  const mdLines = [
    '# RTL Studio Benchmark Summary',
    '',
    `Mode: \`codeMode=${opts.codeMode}\`, \`decisionModel=${opts.decisionModel}\` — Passed: **${summary.passed}/${summary.total}**`,
    '',
    '| Case | Profile | Status | External Oracle | Time (s) | Steps | `run_code` | Tool Calls | Total Tok | Cost (USD) |',
    '|---|---|---|---|---:|---:|---:|---:|---:|---:|',
    ...results.map((r) =>
      `| \`${r.id}\` | \`${r.profile}\` | ${r.status} | ${r.externalOracleOk ? 'PASS' : `FAIL (${r.externalOracleReason})`} | ${r.durationSec} | ${r.cost.llm.steps} | ${r.trace.runCodeCalls} | ${r.trace.totalToolCalls} | ${r.cost.llm.totalTokens} | $${r.cost.totalBilledCostUsd.toFixed(5)} |`
    ),
    '',
  ];
  fs.writeFileSync(mdPath, mdLines.join('\n'), 'utf8');
  console.log(JSON.stringify({ jsonPath, mdPath, passed: summary.passed, total: summary.total }, null, 2));
  process.exit(summary.passed === summary.total ? 0 : 1);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isMain) {
  main().catch((err) => {
    console.error(err?.stack || String(err));
    process.exit(1);
  });
}
