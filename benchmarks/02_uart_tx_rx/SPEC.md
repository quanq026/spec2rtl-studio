# Benchmark 02: UART 8N1 Transmitter & Receiver (`uart_tx`, `uart_rx`, `uart_top`)

## Overview
Design a two-wave UART 8N1 serial transceiver system:
- **Wave 0:** `uart_tx` and `uart_rx` (independent leaf modules)
- **Wave 1:** `uart_top` (loopback or dual-channel top integrating `uart_tx` and `uart_rx`)

## Shared Protocol Parameters
- **Format:** 8 data bits (LSB first), No parity, 1 Stop bit (10 bits total per frame)
- **Baud timing:** Parameter `CLKS_PER_BIT = 8` (for fast simulation; integer >= 4)
- **Clock / Reset:** `clk`, synchronous active-low `rst_n`
- **Idle line level:** `1'b1` (`tx = 1'b1` in IDLE)

## Sub-module 1: `uart_tx`
- Inputs: `clk(1)`, `rst_n(1)`, `tx_start(1)`, `tx_data(8)`
- Outputs: `tx(1)`, `tx_busy(1)`, `tx_done(1)`
- Behavior: On `tx_start && !tx_busy`, latch `tx_data`, assert `tx_busy`, transmit START (`0`), 8 bits LSB-first (`[0..7]`), STOP (`1`), pulse `tx_done` for 1 cycle when STOP completes.

## Sub-module 2: `uart_rx`
- Inputs: `clk(1)`, `rst_n(1)`, `rx(1)`
- Outputs: `rx_data(8)`, `rx_valid(1)`
- Behavior: Double-flop synchronize `rx`, detect START falling edge (`0`), verify START mid-bit at `CLKS_PER_BIT/2`, sample 8 bits every `CLKS_PER_BIT` cycles, check STOP bit `== 1`, emit `rx_data` + 1-cycle `rx_valid` pulse.

## Wave 1: `uart_top`
- Instantiates `uart_tx` and `uart_rx`, routes serial wire (or external loopback mode), verifies >= 8 random byte frames + back-to-back bytes cleanly under `verilator`, `iverilog` + `vvp`, and `yosys` (0 latches).
