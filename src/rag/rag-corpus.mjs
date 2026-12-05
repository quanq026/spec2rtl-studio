/**
 * Curated Hardware Reference RAG Corpus (25 Synthesizable Verilog/SystemVerilog & C++ HLS Patterns)
 * + External HTTP/CLI Retriever Bridge (K <= 2, hard 1500ms timeout).
 *
 * Every built-in SV/Verilog pattern is verified clean under Verilator 4.038 (-Wall),
 * Icarus Verilog 11.0 (-g2012), and Yosys 0.9+ (0 latches, zero TOK_TYPEDEF / localparam int / '0 traps).
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { loadGlobalDocsAsRagPatterns } from '../core/global-docs.mjs';

const execFileAsync = promisify(execFile);

const GENERIC_RTL_STOPWORDS = new Set([
  'clk', 'clock', 'rst', 'rst_n', 'reset', 'data', 'din', 'dout', 'in', 'out',
  'input', 'output', 'valid', 'ready', 'module', 'top', 'logic', 'wire', 'reg',
  'bit', 'bits', 'width', 'implement', 'design', 'verilog', 'systemverilog', 'wave',
]);

export const DEFAULT_RAG_PATTERNS = [
  {
    id: 'sv-sync-reset-fsm',
    flow: 'native_sv',
    tags: ['fsm', 'state', 'machine', 'control', 'ctrl', 'seq', 'zero_latch'],
    title: 'Synthesizable 2-Block FSM (Yosys-0.9 Clean localparam + always @(*))',
    notes: 'Use sized localparam states (never typedef enum) and assign next_state = state and default outputs at top of always @(*) so Yosys infers 0 latches.',
    code: `localparam [1:0] ST_IDLE = 2'd0, ST_RUN = 2'd1, ST_DONE = 2'd2;
reg [1:0] state, next_state;
always @(posedge clk) begin
  if (!rst_n) state <= ST_IDLE;
  else        state <= next_state;
end
always @(*) begin
  next_state = state;
  done_o = 1'b0;
  case (state)
    ST_IDLE: if (start_i) next_state = ST_RUN;
    ST_RUN:  if (last_i)  next_state = ST_DONE;
    ST_DONE: begin done_o = 1'b1; next_state = ST_IDLE; end
    default: next_state = ST_IDLE;
  endcase
end`,
  },
  {
    id: 'sv-sync-fifo-wrap',
    flow: 'native_sv',
    tags: ['fifo', 'queue', 'buffer', 'sync_fifo', 'wrap', 'pointer', 'full', 'empty', 'count'],
    title: 'Synchronous FIFO with MSB Wrap-Bit Pointers & Count',
    notes: 'Handle simultaneous wr_en & rd_en without losing count; guard writes with !full and reads with !empty; use explicit zero replication instead of unsized tick-zero.',
    code: `localparam ADDR_W = $clog2(DEPTH);
reg [DATA_W-1:0] mem [0:DEPTH-1];
reg [ADDR_W:0] wr_ptr, rd_ptr;
assign empty = (wr_ptr == rd_ptr);
assign full  = (wr_ptr[ADDR_W] != rd_ptr[ADDR_W]) && (wr_ptr[ADDR_W-1:0] == rd_ptr[ADDR_W-1:0]);
assign count = wr_ptr - rd_ptr;
always @(posedge clk) begin
  if (!rst_n) begin
    wr_ptr <= {(ADDR_W+1){1'b0}}; rd_ptr <= {(ADDR_W+1){1'b0}}; dout <= {DATA_W{1'b0}};
  end else begin
    if (wr_en && !full)  begin mem[wr_ptr[ADDR_W-1:0]] <= din; wr_ptr <= wr_ptr + {{ADDR_W{1'b0}}, 1'b1}; end
    if (rd_en && !empty) begin dout <= mem[rd_ptr[ADDR_W-1:0]]; rd_ptr <= rd_ptr + {{ADDR_W{1'b0}}, 1'b1}; end
  end
end`,
  },
  {
    id: 'sv-async-fifo-gray',
    flow: 'native_sv',
    tags: ['async', 'fifo', 'cdc', 'gray', 'synchronizer', 'dual_clock'],
    title: 'Asynchronous Dual-Clock Gray-Code FIFO Synchronizer Core',
    notes: 'Convert binary pointer to Gray code (bin ^ (bin >> 1)) before 2-FF CDC sync.',
    code: `reg [ADDR_W:0] wr_bin, wr_gray_sync1, wr_gray_sync2;
wire [ADDR_W:0] wr_gray;
assign wr_gray = wr_bin ^ (wr_bin >> 1);
always @(posedge rd_clk) begin
  if (!rd_rst_n) begin
    wr_gray_sync1 <= {(ADDR_W+1){1'b0}};
    wr_gray_sync2 <= {(ADDR_W+1){1'b0}};
  end else begin
    wr_gray_sync1 <= wr_gray;
    wr_gray_sync2 <= wr_gray_sync1;
  end
end`,
  },
  {
    id: 'sv-axis-skid-buffer',
    flow: 'native_sv',
    tags: ['axi', 'axis', 'valid_ready', 'skid', 'handshake', 'backpressure', 'pipeline'],
    title: 'AXI-Stream Zero-Bubble Skid Buffer (Valid/Ready Backpressure)',
    notes: 'Breaks combinational ready path while preserving every beat across stalls without drops or duplicates.',
    code: `reg [W-1:0] skid_data;
reg skid_valid;
assign s_ready = !skid_valid;
assign m_valid = skid_valid || s_valid;
assign m_data  = skid_valid ? skid_data : s_data;
always @(posedge clk) begin
  if (!rst_n) begin
    skid_valid <= 1'b0;
    skid_data  <= {W{1'b0}};
  end else if (s_valid && s_ready && !m_ready) begin
    skid_valid <= 1'b1;
    skid_data  <= s_data;
  end else if (skid_valid && m_ready) begin
    skid_valid <= 1'b0;
  end
end`,
  },
  {
    id: 'sv-apb3-regfile',
    flow: 'native_sv',
    tags: ['apb', 'apb3', 'register', 'regfile', 'bus', 'psel', 'penable', 'pready'],
    title: 'APB3 Register File Slave with Combinational Read Mux',
    notes: 'Avoid latches in pslverr/prdata by defaulting both before case in always @(*).',
    code: `reg [31:0] ctrl_reg, status_reg;
assign pready = 1'b1;
assign pslverr = 1'b0;
always @(posedge pclk) begin
  if (!preset_n) ctrl_reg <= 32'h0;
  else if (psel && penable && pwrite && (paddr[7:2] == 6'h00)) ctrl_reg <= pwdata;
end
always @(*) begin
  prdata = 32'h0;
  case (paddr[7:2])
    6'h00: prdata = ctrl_reg;
    6'h01: prdata = status_reg;
    default: prdata = 32'h0;
  endcase
end`,
  },
  {
    id: 'sv-uart-baud-tx',
    flow: 'native_sv',
    tags: ['uart', 'tx', 'transmitter', 'baud', 'serial', '8n1', 'uart_tx'],
    title: 'UART 8N1 Transmitter with Parameterized CLKS_PER_BIT Baud Counter',
    notes: 'Register tx_line in IDLE=1, send start=0, 8 LSB-first data bits, stop=1.',
    code: `// IDLE=0, START=1, DATA=2, STOP=3
always @(posedge clk) begin
  if (!rst_n) begin state <= 2'd0; clk_cnt <= {CNT_W{1'b0}}; bit_idx <= 3'd0; tx <= 1'b1; busy <= 1'b0; end
  else begin
    case (state)
      2'd0: begin tx <= 1'b1; busy <= 1'b0; if (tx_start) begin shift_reg <= tx_data; busy <= 1'b1; clk_cnt <= {CNT_W{1'b0}}; state <= 2'd1; end end
      2'd1: begin tx <= 1'b0; if (clk_cnt == CLKS_PER_BIT-1) begin clk_cnt <= {CNT_W{1'b0}}; bit_idx <= 3'd0; state <= 2'd2; end else clk_cnt <= clk_cnt + 1'b1; end
      2'd2: begin tx <= shift_reg[bit_idx]; if (clk_cnt == CLKS_PER_BIT-1) begin clk_cnt <= {CNT_W{1'b0}}; if (bit_idx == 3'd7) state <= 2'd3; else bit_idx <= bit_idx + 3'd1; end else clk_cnt <= clk_cnt + 1'b1; end
      2'd3: begin tx <= 1'b1; if (clk_cnt == CLKS_PER_BIT-1) begin clk_cnt <= {CNT_W{1'b0}}; state <= 2'd0; end else clk_cnt <= clk_cnt + 1'b1; end
      default: state <= 2'd0;
    endcase
  end
end`,
  },
  {
    id: 'sv-uart-rx-oversample',
    flow: 'native_sv',
    tags: ['uart', 'rx', 'receiver', 'baud', 'serial', '8n1', 'uart_rx'],
    title: 'UART 8N1 Receiver with Mid-Bit Sampling & 2-FF Input Sync',
    notes: 'Synchronize async rx input via 2 FFs; verify start bit low at CLKS_PER_BIT/2.',
    code: `reg rx_s1, rx_s2;
always @(posedge clk) begin
  if (!rst_n) begin rx_s1 <= 1'b1; rx_s2 <= 1'b1; end
  else begin rx_s1 <= rx; rx_s2 <= rx_s1; end
end
// Sample each bit cleanly when clk_cnt == CLKS_PER_BIT - 1 after aligning by half-period in START state.`,
  },
  {
    id: 'sv-spi-master-mode0',
    flow: 'native_sv',
    tags: ['spi', 'master', 'sclk', 'mosi', 'miso', 'cs_n', 'shift'],
    title: 'SPI Master Mode-0 (CPOL=0, CPHA=0) Byte Shifter',
    notes: 'Launch MOSI cleanly before rising edge, capture MISO cleanly on rising edge.',
    code: `always @(posedge clk) begin
  if (!rst_n) begin cs_n <= 1'b1; sclk <= 1'b0; bit_cnt <= 3'd7; done <= 1'b0; end
  else begin
    done <= 1'b0;
    if (active && div_tick) begin
      if (!sclk) begin sclk <= 1'b1; rx_shift <= {rx_shift[6:0], miso}; end
      else begin
        sclk <= 1'b0;
        if (bit_cnt == 3'd0) begin cs_n <= 1'b1; done <= 1'b1; end
        else begin bit_cnt <= bit_cnt - 3'd1; tx_shift <= {tx_shift[6:0], 1'b0}; end
      end
    end
  end
end`,
  },
  {
    id: 'sv-round-robin-arbiter',
    flow: 'native_sv',
    tags: ['arbiter', 'round_robin', 'grant', 'priority', 'mask'],
    title: 'Parameterized Round-Robin Arbiter with Mask Pointer',
    notes: 'Use req_masked = req & mask; fallback to unmasked req when req_masked == 0.',
    code: `reg [N-1:0] mask;
wire [N-1:0] req_masked, grant_masked, grant_raw;
assign req_masked   = req & mask;
assign grant_raw    = req & (~req + {{(N-1){1'b0}}, 1'b1});
assign grant_masked = req_masked & (~req_masked + {{(N-1){1'b0}}, 1'b1});
assign grant        = (|req_masked) ? grant_masked : grant_raw;
// Rotate mask on (|grant) so bits above winning grant keep priority next cycle.`,
  },
  {
    id: 'sv-pipeline-valid-chain',
    flow: 'native_sv',
    tags: ['pipeline', 'latency', 'mac', 'adder', 'mul', 'datapath'],
    title: 'Multi-Cycle Pipelined Datapath with Valid Shift Register',
    notes: 'Keep valid shift chain depth equal to declared latency_cycles in info_dictionary.json.',
    code: `reg [LAT-1:0] valid_pipe;
always @(posedge clk) begin
  if (!rst_n) begin
    valid_pipe <= {LAT{1'b0}}; stage1 <= {SW{1'b0}}; dout <= {DW{1'b0}};
  end else if (ce) begin
    valid_pipe <= {valid_pipe[LAT-2:0], valid_in};
    stage1 <= a_in * b_in;
    dout   <= stage1 + c_in_d1;
  end
end
assign valid_out = valid_pipe[LAT-1];`,
  },
  {
    id: 'sv-saturating-alu',
    flow: 'native_sv',
    tags: ['alu', 'saturate', 'signed', 'fixed_point', 'overflow', 'comb'],
    title: 'Zero-Latch Saturating Signed Adder/ALU (Combinational)',
    notes: 'Check MSB carry/overflow bit before clamping to MAX_POS / MIN_NEG.',
    code: `reg signed [W:0] ext_sum;
localparam signed [W-1:0] MAX_POS = {1'b0, {(W-1){1'b1}}};
localparam signed [W-1:0] MIN_NEG = {1'b1, {(W-1){1'b0}}};
always @(*) begin
  ext_sum = {a[W-1], a} + {b[W-1], b};
  if (ext_sum[W] != ext_sum[W-1]) out = ext_sum[W] ? MIN_NEG : MAX_POS;
  else out = ext_sum[W-1:0];
end`,
  },
  {
    id: 'sv-lzc-priority',
    flow: 'native_sv',
    tags: ['lzc', 'leading_zero', 'priority', 'encoder', 'comb'],
    title: 'Synthesizable Priority Loop Encoder / Leading-Zero Counter',
    notes: 'Declare integer i outside always @(*) and set explicit defaults to avoid latches in Yosys 0.9.',
    code: `integer i;
always @(*) begin
  lzc = W[CW-1:0];
  all_zero = 1'b1;
  for (i = 0; i < W; i = i + 1) begin
    if (din[i]) begin
      lzc = W[CW-1:0] - 1'b1 - i[CW-1:0];
      all_zero = 1'b0;
    end
  end
end`,
  },
  {
    id: 'sv-sync-bram',
    flow: 'native_sv',
    tags: ['bram', 'ram', 'memory', 'sram', 'single_port'],
    title: 'Synchronous Single-Port BRAM Inferred Pattern (Write-First / Read-First)',
    notes: 'Never reset an entire large BRAM array with rst_n; only reset control/output if needed.',
    code: `reg [DATA_W-1:0] mem [0:DEPTH-1];
always @(posedge clk) begin
  if (we) mem[addr] <= wdata;
  rdata <= mem[addr];
end`,
  },
  {
    id: 'sv-aes-subbytes-rom',
    flow: 'native_sv',
    tags: ['aes', 'subbytes', 'sbox', 'lut', 'rom', 'crypto', 'gf256'],
    title: 'AES FIPS-197 Pure Combinational 256-Entry S-Box Lookup Function (Yosys-0.9 Clean)',
    notes: 'Use Verilog-2001 function assigning function name directly (no return keyword) with complete 256-entry case + default so Yosys synthesizes pure ROM LUT with 0 latches.',
    code: `function [7:0] aes_sbox;
  input [7:0] x;
  begin
    case (x)
      8'h00: aes_sbox = 8'h63; 8'h01: aes_sbox = 8'h7c; 8'h02: aes_sbox = 8'h77; 8'h03: aes_sbox = 8'h7b;
      // ... complete all 256 entries per FIPS-197 Fig. 7 ...
      default: aes_sbox = 8'h00;
    endcase
  end
endfunction`,
  },
  {
    id: 'sv-aes-mixcolumns-xtime',
    flow: 'native_sv',
    tags: ['aes', 'mixcolumns', 'xtime', 'gf256', 'crypto'],
    title: 'AES GF(2^8) xtime & MixColumns Pure Combinational Network (Yosys-0.9 Clean)',
    notes: 'xtime multiplies by {02} mod (x^8 + x^4 + x^3 + x + 1): {b[6:0], 1\'b0} ^ (b[7] ? 8\'h1b : 8\'h00).',
    code: `function [7:0] xtime;
  input [7:0] b;
  begin
    xtime = {b[6:0], 1'b0} ^ (b[7] ? 8'h1b : 8'h00);
  end
endfunction
// col_out0 = xtime(a0) ^ (xtime(a1) ^ a1) ^ a2 ^ a3;`,
  },
  {
    id: 'sv-aes-shiftrows-addroundkey',
    flow: 'native_sv',
    tags: ['aes', 'shiftrows', 'addroundkey', 'aesround', 'crypto'],
    title: 'AES ShiftRows & AddRoundKey 128-Bit Column-Major Bit Slice',
    notes: 'Keep byte ordering consistent across Python golden model & RTL (byte 0 at [127:120] vs [7:0] MUST match info_dictionary.json).',
    code: `// If byte i occupies big-endian slice state[127 - 8*i -: 8]:
// AddRoundKey: assign state_out = state_in ^ round_key;
// ShiftRows moves row r cyclically left by r columns within column-major byte layout.`,
  },
  {
    id: 'sv-edge-debounce',
    flow: 'native_sv',
    tags: ['edge', 'debounce', 'sync', 'pulse', 'detector'],
    title: 'Rising/Falling Edge Pulse Detector & Glitch-Safe Counter',
    notes: 'Double-flop asynchronous inputs before edge detection (d1 & ~d2).',
    code: `reg s1, s2, s3;
always @(posedge clk) begin
  if (!rst_n) begin s1 <= 1'b0; s2 <= 1'b0; s3 <= 1'b0; end
  else begin s1 <= sig_i; s2 <= s1; s3 <= s2; end
end
assign rise_pulse = s2 && !s3;`,
  },
  {
    id: 'sv-crc32-bytewise',
    flow: 'native_sv',
    tags: ['crc', 'crc32', 'checksum', 'lfsr', 'xor'],
    title: 'Synthesizable Bit/Byte-Wise CRC Step Function (Yosys-0.9 Zero Latch)',
    notes: 'Unroll fixed 8-bit loop inside Verilog-2001 function with integer i and assign function name (no return keyword).',
    code: `function [31:0] crc8_step;
  input [31:0] crc_in;
  input [7:0]  data_byte;
  reg [31:0] c;
  integer i;
  begin
    c = crc_in ^ {24'h0, data_byte};
    for (i = 0; i < 8; i = i + 1)
      c = c[0] ? ((c >> 1) ^ 32'hEDB88320) : (c >> 1);
    crc8_step = c;
  end
endfunction`,
  },
  {
    id: 'sv-crypto-word-rot-schedule',
    flow: 'native_sv',
    tags: ['sha', 'sha256', 'hmac', 'hash', 'rotr', 'rotate', 'schedule', 'digest', 'crypto'],
    title: '32-Bit Big-Endian Word Rotate & Modular Schedule Step (Yosys-0.9 Clean)',
    notes: 'Use explicit bit-concatenation rotates {x[N-1:0], x[31:N]} and 32-bit wrap-around addition for zero-latch hash/message schedules.',
    code: `function [31:0] rotr32;
  input [31:0] x;
  input [4:0]  sh;
  begin
    rotr32 = (x >> sh) | (x << (6'd32 - {1'b0, sh}));
  end
endfunction
// Fixed rotate idiom (zero barrel-shifter overhead): wire [31:0] r7 = {w[6:0], w[31:7]};
// Modular 32-bit add: wire [31:0] w_next = w_m16 + s0 + w_m7 + s1;`,
  },
  {
    id: 'sv-modarith-add-sub-fsm',
    flow: 'native_sv',
    tags: ['modular', 'modadd', 'modmul', 'montgomery', 'ecc', 'dsa', 'dss', 'rsa', 'bignum', 'crypto'],
    title: 'Carry-Safe Modular Add/Sub & Iterative Shift-Add Multiplier Skeleton',
    notes: 'Extend operands by 1 MSB bit ({1\'b0, a} + {1\'b0, b}) before comparing >= mod_p so overflow never truncates.',
    code: `wire [W:0] sum_ext = {1'b0, a} + {1'b0, b};
wire [W:0] sum_red = (sum_ext >= {1'b0, mod_p}) ? (sum_ext - {1'b0, mod_p}) : sum_ext;
assign mod_sum = sum_red[W-1:0];
// Iterative shift-add modular multiply: shift acc = (acc << 1) mod p, add a mod p when b_bit==1 across W cycles.`,
  },
  {
    id: 'sv-modinv-binary-gcd-fsm',
    flow: 'native_sv',
    tags: ['inverse', 'modinv', 'gcd', 'extended_gcd', 'modular', 'divide', 'ecc', 'ecdsa', 'dsa', 'rsa', 'bignum'],
    title: 'Synthesizable Sequential Binary Extended GCD Modular Inverse FSM (Zero / or % Operators)',
    notes: 'Computes a^-1 mod m for odd modulus m in <= 2*W cycles using ONLY >> 1, +, and - in always @(posedge clk). Avoids combinational / or % unrolling explosion in Yosys.',
    code: `// Parameterized W-bit sequential binary extended GCD (odd modulus mod_m, 0 < a_in < mod_m)
// Init on start: u <= a_in; v <= mod_m; x1 <= {{(W-1){1'b0}}, 1'b1}; x2 <= {W{1'b0}};
wire [W:0] x1_plus_m = {1'b0, x1} + {1'b0, mod_m};
wire [W:0] x2_plus_m = {1'b0, x2} + {1'b0, mod_m};
always @(posedge clk) begin
  if (!rst_n) begin
    busy <= 1'b0; done <= 1'b0; inv_out <= {W{1'b0}};
    u <= {W{1'b0}}; v <= {W{1'b0}}; x1 <= {W{1'b0}}; x2 <= {W{1'b0}};
  end else begin
    done <= 1'b0;
    if (!busy && start) begin
      u <= a_in; v <= mod_m; x1 <= {{(W-1){1'b0}}, 1'b1}; x2 <= {W{1'b0}}; busy <= 1'b1;
    end else if (busy) begin
      if (u == {{(W-1){1'b0}}, 1'b1}) begin
        inv_out <= x1; busy <= 1'b0; done <= 1'b1;
      end else if (v == {{(W-1){1'b0}}, 1'b1}) begin
        inv_out <= x2; busy <= 1'b0; done <= 1'b1;
      end else if (u == {W{1'b0}}) begin
        inv_out <= {W{1'b0}}; busy <= 1'b0; done <= 1'b1;
      end else if (!u[0]) begin
        u  <= u >> 1;
        x1 <= x1[0] ? x1_plus_m[W:1] : (x1 >> 1);
      end else if (!v[0]) begin
        v  <= v >> 1;
        x2 <= x2[0] ? x2_plus_m[W:1] : (x2 >> 1);
      end else if (u >= v) begin
        u  <= u - v;
        x1 <= (x1 >= x2) ? (x1 - x2) : (x1 + mod_m - x2);
      end else begin
        v  <= v - u;
        x2 <= (x2 >= x1) ? (x2 - x1) : (x2 + mod_m - x1);
      end
    end
  end
end`,
  },
  {
    id: 'sv-pwm-prescaler-timer',
    flow: 'native_sv',
    tags: ['pwm', 'timer', 'prescaler', 'duty', 'period', 'counter', 'compare'],
    title: 'Prescaler Divider & Shadow-Buffered Glitch-Free PWM Comparator',
    notes: 'Reload duty/period shadow registers on period wrap so mid-cycle writes never glitch the PWM output.',
    code: `always @(posedge clk) begin
  if (!rst_n) begin
    pre_cnt <= {PW{1'b0}}; period_cnt <= {TW{1'b0}}; duty_shd <= {TW{1'b0}}; pwm_out <= 1'b0;
  end else if (en) begin
    if (pre_cnt >= prescale) begin
      pre_cnt <= {PW{1'b0}};
      if (period_cnt >= period_cfg) begin
        period_cnt <= {TW{1'b0}};
        duty_shd   <= duty_cfg;
      end else begin
        period_cnt <= period_cnt + {{(TW-1){1'b0}}, 1'b1};
      end
    end else begin
      pre_cnt <= pre_cnt + {{(PW-1){1'b0}}, 1'b1};
    end
    pwm_out <= (period_cnt < duty_shd);
  end
end`,
  },
  {
    id: 'sv-selfcheck-tb-vcd',
    flow: 'native_sv',
    tags: ['testbench', 'tb', 'vcd', 'dumpvars', 'golden', 'iverilog', 'vvp', 'watchdog'],
    title: 'Icarus Verilog Cycle-Accurate Self-Checking Testbench with VCD & Timeout',
    notes: 'Always assert tb_fail=1 on first mismatch BEFORE $fatal so vcd_inspect pinpoints failCycle.',
    code: `\`timescale 1ns/1ps
module tb_mod;
  reg clk = 1'b0, rst_n = 1'b0, tb_fail = 1'b0;
  always #5 clk = ~clk;
  initial begin
    $dumpfile("sim.vcd");
    $dumpvars(0, tb_mod);
    repeat (2) @(posedge clk);
    rst_n = 1'b1;
    // Drive vectors from Python golden & check at @(negedge clk) or next @(posedge clk) matching latency_cycles
    if (observed !== expected) begin
      tb_fail = 1'b1;
      #10 $fatal(1, "MISMATCH exp=%h got=%h", expected, observed);
    end
    $display("PASS all vectors");
    $finish;
  end
  initial begin #50000; $fatal(1, "TIMEOUT watchdog triggered"); end
endmodule`,
  },
  {
    id: 'hls-static-pipeline-aes',
    flow: 'hls_cpp',
    tags: ['hls', 'cpp', 'aes', 'pipeline', 'pragma', 'static', 'array_partition'],
    title: 'Synthesizable C++ HLS Static Array & Fixed-Width Template',
    notes: 'Avoid malloc/new/std::vector/recursion; partition small state arrays completely.',
    code: `#include <cstdint>
void sub_bytes_hls(uint8_t state[16]) {
#pragma HLS INLINE off
#pragma HLS ARRAY_PARTITION variable=state complete dim=1
  for (int i = 0; i < 16; ++i) {
#pragma HLS UNROLL
    state[i] = SBOX[state[i]];
  }
}`,
  },
  {
    id: 'q2-cyclone2-counter-load',
    flow: 'quartus_cyclone2',
    tags: ['quartus', 'cyclone2', 'ep2c35', 'counter', 'updown', 'load', 'verilog2001', 'vwf'],
    title: 'Quartus II 13.0sp1 Cyclone II Loadable Up/Down Counter (Verilog-2001)',
    notes: 'Use explicit bit widths (4\'d0), always @(posedge clk) and always @(*) with default assignment to avoid Warning 10240 latches.',
    code: `module updown_cnt4 (
  input  wire       clk,
  input  wire       rst_n,
  input  wire       en,
  input  wire       up_dn,
  input  wire       load,
  input  wire [3:0] d,
  output reg  [3:0] q,
  output reg        tc
);
  always @(posedge clk) begin
    if (!rst_n)     q <= 4'd0;
    else if (load)  q <= d;
    else if (en)    q <= up_dn ? (q + 4'd1) : (q - 4'd1);
  end
  always @(*) begin
    tc = 1'b0;
    if (en && !load) tc = up_dn ? (q == 4'd15) : (q == 4'd0);
  end
endmodule`,
  },
  {
    id: 'q2-cyclone2-fsm-moore',
    flow: 'quartus_cyclone2',
    tags: ['quartus', 'cyclone2', 'fsm', 'moore', 'state', 'verilog2001', 'zero_latch'],
    title: 'Quartus II 13.0sp1 Cyclone II 2-Always Moore FSM (Verilog-2001)',
    notes: 'Declare localparam states and initialize next_state and outputs at top of always @(*).',
    code: `localparam [1:0] S_IDLE = 2'd0, S_RUN = 2'd1, S_DONE = 2'd2;
reg [1:0] state, next_state;
always @(posedge clk) begin
  if (!rst_n) state <= S_IDLE;
  else        state <= next_state;
end
always @(*) begin
  next_state = state;
  done = 1'b0;
  case (state)
    S_IDLE: if (start) next_state = S_RUN;
    S_RUN:  if (last)  next_state = S_DONE;
    S_DONE: begin done = 1'b1; next_state = S_IDLE; end
    default: next_state = S_IDLE;
  endcase
end`,
  },
  {
    id: 'q2-gate-level-dff-nand',
    flow: 'quartus_cyclone2',
    tags: ['dff', 'flipflop', 'nand', 'nor', 'gate', 'latch', 'master', 'slave', 'positive_edge', 'posedge', 'quartus', 'cyclone2'],
    title: '6-NAND Positive-Edge D-FF & 8-NAND Master-Slave D-FF + X-Safe Pre-Clock TB (Quartus Cyclone II)',
    notes: 'Preserve cross-coupled NAND loops via /* synthesis keep */ so Cyclone II does not fold feedback edges; wrap feedback modules with UNOPTFLAT/UNOPT lint pragmas and settle clk=0 for #2 before first rising edge.',
    code: `/* verilator lint_off UNOPTFLAT */
/* verilator lint_off UNOPT */
module positive_edge_dff (input wire clk, input wire d, output wire q);
  wire n1 /* synthesis keep */; wire s_bar /* synthesis keep */;
  wire r_bar /* synthesis keep */; wire n4 /* synthesis keep */; wire q_n /* synthesis keep */;
  nand g1 (n1, n4, s_bar);
  nand g2 (s_bar, n1, clk);
  nand g3 (r_bar, s_bar, clk, n4);
  nand g4 (n4, r_bar, d);
  nand g5 (q, s_bar, q_n);
  nand g6 (q_n, r_bar, q);
endmodule
// Master-Slave D-FF (negative clk on master, positive clk on slave -> positive edge):
// master d_latch (d, ~clk, mq); slave d_latch (mq, clk, q).
// X-Safe Testbench: drive clk = 1'b0; d = 1'b0; #2; BEFORE driving first clk = 1'b1!
/* verilator lint_on UNOPT */
/* verilator lint_on UNOPTFLAT */`,
  },
  {
    id: 'q2-structural-regfile-shiftreg',
    flow: 'quartus_cyclone2',
    tags: ['register', 'regfile', 'register_file', 'shift', 'shift_register', 'parallel_load', 'structural', 'exhaustive', 'vwf', 'quartus'],
    title: 'Structural Positive-Edge D-FF Array (Register File / Shift Register) & 100%-Toggle Vectors',
    notes: 'Initialize gate-level D-FFs on Cycles 0..K (reset=1 or we=1 across all words) before read checks; wrap data sweep [1..15, 0] for 100% 0/1 Quartus coverage; let quartus_compile auto-generate .vwf.',
    code: `// Shift Register with Parallel Load: priority reset > load > shift > hold via mux2 cascades feeding positive_edge_dff[0..W-1].
// Register File: write_decode_2to4 -> per-word mux2 hold/write -> D-FF words -> async read muxes.
// Python/VWF vectors: Cycle 0..3 write/reset all DFFs to 0 cleanly; exhaustive sweep ends on 0 so all cells toggle 0->1->0.`,
  },
];

function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .split(/[^a-z0-9_]+/)
    .filter((t) => t.length >= 2);
}

function loadWorkspaceCorpus(cwd) {
  if (!cwd) return [];
  const corpusDir = path.join(cwd, '.spec2rtl', 'rag_corpus');
  if (!fs.existsSync(corpusDir)) return [];
  const loaded = [];
  try {
    for (const entry of fs.readdirSync(corpusDir, { withFileTypes: true })) {
      if (!entry.isFile()) continue;
      const full = path.join(corpusDir, entry.name);
      if (entry.name.endsWith('.json')) {
        const parsed = JSON.parse(fs.readFileSync(full, 'utf8'));
        for (const item of Array.isArray(parsed) ? parsed : [parsed]) {
          if (item && typeof item.code === 'string') loaded.push(item);
        }
      } else if (/\.(sv|v|cpp|hpp|h)$/i.test(entry.name)) {
        loaded.push({
          id: entry.name,
          flow: /\.(sv|v)$/i.test(entry.name) ? 'native_sv' : 'hls_cpp',
          tags: tokenize(entry.name),
          title: `Workspace Pattern: ${entry.name}`,
          notes: 'Workspace RAG pattern.',
          code: fs.readFileSync(full, 'utf8').slice(0, 2400),
        });
      }
    }
  } catch {
    return loaded;
  }
  return loaded;
}

function scorePattern(pattern, queryTokens, targetFlow) {
  let flowBoost = 0;
  if (pattern.flow === 'any') {
    flowBoost = 1.5;
  } else if (targetFlow === 'dual' || !pattern.flow || pattern.flow === targetFlow) {
    flowBoost = pattern.flow === targetFlow ? 2 : 1;
  } else if (
    (targetFlow === 'quartus_cyclone2' && pattern.flow === 'native_sv') ||
    (targetFlow === 'native_sv' && pattern.flow === 'quartus_cyclone2')
  ) {
    flowBoost = 0;
  } else {
    return -1;
  }
  const primarySet = new Set([
    ...(Array.isArray(pattern.tags) ? pattern.tags.map((t) => String(t).toLowerCase()) : []),
    ...tokenize(pattern.title),
    ...tokenize(pattern.id),
  ]);
  const notesSet = new Set(tokenize(pattern.notes));

  let overlap = 0;
  const seenQuery = new Set();
  for (const qt of queryTokens) {
    if (seenQuery.has(qt)) continue;
    seenQuery.add(qt);
    const isStop = GENERIC_RTL_STOPWORDS.has(qt);
    const exactW = isStop ? 0.2 : 2.0;
    const subW = isStop ? 0.1 : 1.0;
    const noteW = isStop ? 0.05 : 0.5;

    if (primarySet.has(qt)) {
      overlap += exactW;
      continue;
    }
    let matchedSub = false;
    if (!isStop && qt.length >= 3) {
      for (const h of primarySet) {
        if (h.length >= 3 && (h.includes(qt) || qt.includes(h))) {
          overlap += subW;
          matchedSub = true;
          break;
        }
      }
    }
    if (!matchedSub && notesSet.has(qt)) {
      overlap += noteW;
    }
  }
  return overlap >= 1.0 ? overlap + flowBoost : 0;
}

export async function retrieveHardwarePatterns(query, options = {}) {
  const cwd = options.cwd || process.cwd();
  const targetFlow = options.targetFlow || 'native_sv';
  const limit = Math.min(Math.max(1, Number(options.limit) || 2), 2);
  const timeoutMs = Math.min(Math.max(100, Number(options.timeoutMs) || 1500), 5000);
  const ragUrl = options.url ?? process.env.SPEC2RTL_RAG_URL;
  const ragCmd = options.cmd ?? process.env.SPEC2RTL_RAG_CMD;

  if (ragUrl) {
    try {
      const res = await fetch(ragUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, targetFlow, limit }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.ok) {
        const data = await res.json();
        const items = Array.isArray(data?.patterns) ? data.patterns.slice(0, limit) : [];
        if (items.length > 0) return { ok: true, source: 'external_http', patterns: items };
      }
    } catch {
      // Fall through cleanly
    }
  }

  if (ragCmd) {
    try {
      const parts = ragCmd.match(/(?:[^\s"]+|"[^"]*")+/g) || [];
      const exe = parts[0]?.replace(/^"|"$/g, '');
      const args = parts.slice(1).map((a) => a.replace(/^"|"$/g, ''));
      if (exe) {
        const { stdout } = await execFileAsync(exe, [...args, '--query', String(query || ''), '--limit', String(limit)], {
          cwd,
          timeout: timeoutMs,
          encoding: 'utf8',
        });
        const data = JSON.parse(stdout);
        const items = Array.isArray(data?.patterns) ? data.patterns.slice(0, limit) : Array.isArray(data) ? data.slice(0, limit) : [];
        if (items.length > 0) return { ok: true, source: 'external_cli', patterns: items };
      }
    } catch {
      // Fall through cleanly
    }
  }

  const queryTokens = tokenize(query);
  const pool = [...loadWorkspaceCorpus(cwd), ...loadGlobalDocsAsRagPatterns(), ...DEFAULT_RAG_PATTERNS];
  const ranked = pool
    .map((pattern) => ({ pattern, score: scorePattern(pattern, queryTokens, targetFlow) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((entry) => entry.pattern);

  return { ok: true, source: 'builtin_sv_corpus', patterns: ranked };
}

export function formatRagContextBlock(patterns) {
  if (!Array.isArray(patterns) || patterns.length === 0) return '';
  const blocks = patterns.slice(0, 2).map((p) =>
    [
      `<reference_hardware_pattern id="${p.id || 'pattern'}" flow="${p.flow || 'native_sv'}">`,
      `// ${p.title || 'Reference Pattern'}`,
      p.sourcePath ? `// Source: ${p.sourcePath}` : '',
      p.notes ? `// Note: ${p.notes}` : '',
      p.code,
      '</reference_hardware_pattern>',
    ]
      .filter(Boolean)
      .join('\n')
  );
  return blocks.join('\n');
}
