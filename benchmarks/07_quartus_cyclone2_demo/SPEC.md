# Benchmark 07: `updown_cnt4` — 4-Bit Loadable Up/Down Counter (Quartus II 13.0sp1 · Cyclone II)

## Target Flow & Device
- **Flow:** `quartus_cyclone2` (Spec2RTL+ Progressive Verification + Altera Quartus II 13.0sp1 Web Edition)
- **FPGA Family:** `Cyclone II`
- **Device:** `EP2C35F672C6` (Altera DE2 Board)
- **Top Entity:** `updown_cnt4`

## Interface Contract
| Signal | Direction | Width | Description |
| :--- | :--- | :---: | :--- |
| `clk` | `input` | 1 | System clock (rising-edge triggered) |
| `rst_n` | `input` | 1 | Synchronous active-low reset (`q <= 4'd0` when `rst_n == 0`) |
| `en` | `input` | 1 | Count enable (`1` = advance counter when `load == 0`) |
| `up_dn` | `input` | 1 | Count direction (`1` = count up `+1`, `0` = count down `-1`) |
| `load` | `input` | 1 | Synchronous parallel load (`1` = load `d` into `q`, overrides `en`) |
| `d` | `input` | 4 | 4-bit parallel load input `[3:0]` |
| `q` | `output` | 4 | 4-bit registered counter output `[3:0]` |
| `tc` | `output` | 1 | Combinational terminal count (`1` when `en && !load && ((up_dn && q==4'd15) || (!up_dn && q==4'd0))`) |

## Functional Requirements
1. Zero inferred latches across Yosys 0.9+ and Quartus II 13.0sp1 (`Warning (10240)` forbidden).
2. Clean Verilog-2001 syntax compatible with both Quartus II 13.0sp1 (`quartus_map`, `quartus_sim`) and Verilator/Icarus/Yosys.
3. Deliverables: `.qpf`, `.qsf`, `.bsf` block symbol, `.vwf` (`VERSION = 1`), `.spec2rtl/quartus_report.json`, and `.spec2rtl/ppa_report.json`.
