---
name: quartus-cyclone2-13sp1
description: Author, synthesize, and functionally verify Verilog-2001 / SV-2005 / BDF designs targeting Altera Quartus II 13.0sp1 (64-bit) Web Edition & Cyclone II (EP2C35F672C6).
---

# Quartus II 13.0sp1 (Cyclone II) Rules

## 1. Supported HDL Subset (Quartus II 13.0sp1)
- Prefer clean **Verilog-2001 (`.v`)** or conservative **SystemVerilog-2005** for files compiled in Quartus II 13.0sp1:
  - Use explicit bit-width literals (`4'd0`, `{W{1'b0}}`) — **never** unsized `'0` / `'1`.
  - Use standard `always @(posedge clk or negedge rst_n)` (or `always @(posedge clk)`) for registers and `always @(*)` with top-of-block default assignments for combinational logic (preventing Warning 10240 inferred latches).
  - Declare `integer i;` outside loops (`for (int i = 0; ...)` fails under Verilog-2001 mode); avoid `unique case` / `always_comb` unless `.qsf` sets `SYSTEMVERILOG_FILE` + `SYSTEMVERILOG_2005` cleanly.
- Keep `target_flow: "quartus_cyclone2"` in `.spec2rtl/plan.json` and target device **`Cyclone II`** / **`EP2C35F672C6`** unless specified otherwise.

## 2. Project, Symbol & Waveform Deliverables
- Run **`quartus_compile(top="<mod>", files=[...])`** (after passing `python_golden_test` and Yosys/Icarus checks):
  - Produces `<top>.qpf` (`QUARTUS_VERSION = "13.0"`), `<top>.qsf` (with quoted paths + `EDA_SIMULATION_TOOL "ModelSim-Altera (Verilog)"` + `EDA_GENERATE_FUNCTIONAL_NETLIST ON`), `<top>.bsf` symbol, and `<top>.vwf` (`VERSION = 1`) from `.spec2rtl/golden/<top>_vectors.json`.
  - Runs `quartus_map --write_settings_files=off`, checks `latch_count === 0` (`Warning (10240)` forbidden), generates functional netlist (`--generate_functional_sim_netlist`), runs `quartus_sim --mode=functional --vector_source=<top>.vwf`, runs `quartus_eda --functional=on --simulation=on --tool=modelsim_oem --format=verilog`, and writes `.spec2rtl/quartus_report.json`.
- **Legacy Simulation Waveform Editor (`qwedt.exe`) Rules:**
  - Every `.vwf` `HEADER` MUST include **both** `SIMULATION_TIME = <T>;` and `DATA_DURATION = <T>;` — missing `DATA_DURATION` causes `qsim_script_modified.tcl` to abort after ModelSim so no output waveform window opens!
  - Always open `<top>.qpf` via **`File -> Open Project...`** in Quartus II before double-clicking `<top>.vwf` and running **Run Functional Simulation** (opening a `.vwf` inside another project leaves the wrong top-level entity active).
- **Gate-Level Primitive Exercises (`nand`/`nor` flip-flops/latches):**
  - Never substitute behavioral `always @(posedge clk)` when basic `nand`/`nor` gates are specified.
  - For a 6-NAND SN7474 positive-edge D-FF, annotate internal feedback nodes with `/* synthesis keep */` (`wire n1, s_bar, r_bar, n4, q_n /* synthesis keep */;`) so Cyclone II LUT folding never breaks cross-coupled feedback, and wrap intentional feedback modules with `/* verilator lint_off UNOPTFLAT */` and `/* verilator lint_off UNOPT */` (`/* verilator lint_on ... */` at EOF).
  - **X-Safe Testbench Initialization:** Always hold `clk = 1'b0;` with initial inputs for `#2;` **before** driving the first rising clock edge so cross-coupled NAND/NOR latches settle cleanly out of `X`.
- **Exhaustive Input Simulation ("mô phỏng tất cả các giá trị có thể của input"):**
  - When bit-widths/sizes are unspecified and exhaustive input simulation is requested, choose compact textbook dimensions so every input combination fits cleanly in one `.vwf` (e.g., `2x2-bit` Register File -> 5 non-clock input bits = `32` combinations; `3-bit` or `4-bit` Shift Register with Parallel Load -> `32` or `64` combinations).
  - Place write-enable or reset initialization cycles first (`Cycle 0..K`) and sweep data sequences in `[1..max, 0]` wrap order so every bit toggles `0->1->0` (`~100%` toggle coverage) and gate-level storage cells initialize deterministically from `X`.
  - Pass `regenerate_vwf: true` to `quartus_compile` instead of writing temporary `.py`/`.mjs` VWF generator scripts.
- **Multi-Question Lab/Exam Deliverables:**
  - When an exam/spec has multiple independent hardware questions, run `quartus_compile` on each question's top module as well as the overall top wrapper so every question has its own ready-to-open `<mod>.qpf`, `<mod>.qsf`, `<mod>.bsf`, and `<mod>.vwf`.
- For `.bdf` schematic workflows, also audit physical wire connections with `bdf_geometry.py audit` and remember never to query Qt4 GUI automation trees on legacy `quartus.exe`.
