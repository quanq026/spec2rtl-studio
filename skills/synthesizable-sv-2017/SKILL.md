---
name: synthesizable-sv-2017
description: Write Verilator 4+, Icarus 11+ (-g2012), and Yosys 0.9+ clean synthesizable SystemVerilog with 0 inferred latches and strict port/cycle alignment.
---

# Stage 2.3: Synthesizable SystemVerilog Rules (Zero-Latch + Open-EDA Clean)

1. **Follow Pinned Contract Exactly**: Port names, bit widths, clock, reset polarity, and `latency_cycles` MUST match `<spec2rtl_pinned_contract>`.
2. **Prevent Inferred Latches (`latch_count === 0`)**:
   - In every `always_comb` block, assign default values to **every** assigned signal at the top of the block AND include `default:` in every `case`.
   - Never mix blocking (`=`) inside `always_ff` or non-blocking (`<=`) inside `always_comb`.
3. **Tool Compatibility (Verilator 4.038 + Icarus 11 + Yosys 0.9)**:
   - Use Yosys-0.9-clean constructs: `localparam [W-1:0]` instead of `typedef enum` or `localparam int`, explicit `{W{1'b0}}` instead of unsized `'0`, Verilog-2001 `function [W-1:0] f; input ...; begin f = ...; end endfunction` without `return`, and `integer i;` declared outside `for (i = 0; i < N; i = i + 1)`.
   - Avoid nested `interface` modports or dynamic unpacked struct arrays in leaf blocks that Yosys 0.9 `read_verilog -sv` rejects.
   - Avoid unused signals or signed/unsigned width mismatches (`Verilator --lint-only -Wall` fails on `WIDTH` / `UNUSED` warnings).
4. **3-Gate Verification Required**:
   - `rtl_lint` (Verilator clean)
   - `rtl_sim` (Icarus `iverilog -g2012` + `vvp` against Python golden vectors + `$dumpfile("sim.vcd")` + `tb_fail` flag)
   - `yosys_synth` (`latch_count === 0` proven)
