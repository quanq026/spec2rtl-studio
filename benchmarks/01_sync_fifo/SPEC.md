# Benchmark 01: Synchronous Parameterized FIFO (`SyncFifo`)

## Overview
Design a synthesizable, zero-latch 8-bit wide, 16-entry synchronous FIFO module named `sync_fifo` in SystemVerilog (IEEE 1800-2017) with a verified bit-accurate Python golden oracle and cycle-accurate self-checking testbench.

## Hardware Interface Contract
- **Top module name:** `sync_fifo`
- **Clock domain:** `clk` (rising edge)
- **Reset polarity:** `sync_active_low` (`rst_n`)
- **Latency:** `1` cycle registered read data (`dout`), combinational `full` / `empty` / `count` status flags
- **Handshake:** `enable` (`wr_en` / `rd_en`)

| Port | Direction | Width | Reset Value | Description |
| --- | --- | --- | --- | --- |
| `clk` | `input` | `1` | - | System clock |
| `rst_n` | `input` | `1` | - | Synchronous active-low reset |
| `wr_en` | `input` | `1` | - | Write enable (ignored when `full && !rd_en` or when `full`) |
| `din` | `input` | `8` | - | 8-bit input data |
| `rd_en` | `input` | `1` | - | Read enable (ignored when `empty`) |
| `dout` | `output` | `8` | `8'h00` | Registered 8-bit read data output |
| `full` | `output` | `1` | `1'b0` | High when FIFO holds 16 entries |
| `empty` | `output` | `1` | `1'b1` | High when FIFO holds 0 entries |
| `count` | `output` | `5` | `5'd0` | Current occupancy (`0..16`) |

## Functional Behavior
1. On synchronous reset (`!rst_n` at `posedge clk`), `wr_ptr <= 0`, `rd_ptr <= 0`, `dout <= 8'h00`.
2. Write accepted when `wr_en && !full`: stores `din` into `mem[wr_ptr[3:0]]` and increments `wr_ptr`.
3. Read accepted when `rd_en && !empty`: registers `dout <= mem[rd_ptr[3:0]]` and increments `rd_ptr`.
4. Simultaneous accepted write and read (`wr_en && !full && rd_en && !empty`) updates both pointers and preserves `count`.
5. Pointer wrap-around at depth 16 uses the MSB wrap bit `ptr[4]` for exact `full`/`empty` discrimination.
6. Must pass `verilator --lint-only -Wall`, `iverilog` + `vvp` against Python golden vectors (with VCD dump), and `yosys` synthesis with **0 inferred latches**.
