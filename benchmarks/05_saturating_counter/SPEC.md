# Playground Circuit: 4-Bit Saturating Up/Down Counter (`05_saturating_counter`)

## 1. Architecture Overview (2-Wave DAG)

Design a clean, zero-latch 4-bit saturating up/down counter decomposed into two waves:

- **Wave 0 (`step_calc`, combinational leaf, `calls: []`):**
  - `clock_domain`: `"combinational"`, `reset_polarity`: `"none"`, `latency_cycles`: `0`, `handshake`: `"none"`
  - **Inputs:** `count_cur` (`[3:0]`), `up` (`1`), `down` (`1`)
  - **Outputs:** `count_next` (`[3:0]`)
  - **Function:**
    - If `up == 1'b1 && down == 1'b0`: `count_next = (count_cur == 4'd15) ? 4'd15 : (count_cur + 4'd1)` (saturates at `15`, never wraps to `0`).
    - Else if `up == 1'b0 && down == 1'b1`: `count_next = (count_cur == 4'd0) ? 4'd0 : (count_cur - 4'd1)` (saturates at `0`, never wraps to `15`).
    - Else (`up == down`, i.e. `00` or `11`): `count_next = count_cur` (hold).

- **Wave 1 (`sat_counter_top`, sequential top module, `calls: ["step_calc"]`):**
  - `clock_domain`: `"clk"`, `reset_polarity`: `"sync_active_low"`, `latency_cycles`: `1`, `handshake`: `"enable"`
  - **Inputs:** `clk` (`1`), `rst_n` (`1`), `en` (`1`), `up` (`1`), `down` (`1`)
  - **Outputs:**
    - `count` (`[3:0]`, registered on `posedge clk`): on `!rst_n` resets synchronously to `4'd0`; else when `en == 1'b1` updates `count <= count_next` from `step_calc`; else holds `count`.
    - `at_min` (`1`, combinational): `1'b1` iff `count == 4'd0`.
    - `at_max` (`1`, combinational): `1'b1` iff `count == 4'd15`.

## 2. Mandatory Verification Sequence (Must Match Cycle-for-Cycle)

All Python golden tests and SystemVerilog testbenches (`tb_sat_counter_top.sv` with `sim.vcd`) must verify these exact transitions sampled after each `posedge clk`:

| Cycle | Inputs (`rst_n`, `en`, `up`, `down`) | Scenario | Expected Outputs (`count`, `at_min`, `at_max`) |
| :---: | :---: | :--- | :---: |
| `0` | `rst_n=0, en=0, up=0, down=0` | Synchronous reset | `count=0`, `at_min=1`, `at_max=0` |
| `1` | `rst_n=1, en=1, up=0, down=1` | Underflow clamp at `0` | `count=0`, `at_min=1`, `at_max=0` |
| `2` | `rst_n=1, en=1, up=1, down=0` | Count up (`0 -> 1`) | `count=1`, `at_min=0`, `at_max=0` |
| `3` | `rst_n=1, en=1, up=1, down=0` | Count up (`1 -> 2`) | `count=2`, `at_min=0`, `at_max=0` |
| `4` | `rst_n=1, en=1, up=1, down=1` | Simultaneous `up & down` hold | `count=2`, `at_min=0`, `at_max=0` |
| `5` | `rst_n=1, en=0, up=1, down=0` | Disabled hold (`en=0`) | `count=2`, `at_min=0`, `at_max=0` |
| `6..18` | `13` clocks `rst_n=1, en=1, up=1, down=0` | Ramp `3..15` (`13` steps) | Cycle 18: `count=15`, `at_min=0`, `at_max=1` |
| `19` | `rst_n=1, en=1, up=1, down=0` | Overflow clamp at `15` | `count=15`, `at_min=0`, `at_max=1` |
| `20` | `rst_n=1, en=1, up=0, down=1` | Step down from max (`15 -> 14`) | `count=14`, `at_min=0`, `at_max=0` |

## 3. EDA Constraints

- Target flow: `native_sv` compatible with **Verilator (`-Wall`)**, **Icarus Verilog 11 (`-g2012 -Wall`)**, and **Yosys 0.9** (`0` inferred latches, no `typedef enum`).
