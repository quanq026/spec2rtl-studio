---
name: ppa-and-yosys-signoff
description: Final Stage 4 hardware synthesis signoff via Yosys (0 latches, FF/LUT count, port contract match) and emission of .spec2rtl/ppa_report.json.
---

# Stage 4: Hardware Optimization, Synthesis Signoff & PPA Report

1. Confirm every Wave module passes `pseudocode_verified`, `python_verified`, `lint_clean`, `sv_verified`, and `synth_clean` (`latch_count === 0`).
2. Run `yosys_synth` on the project's `top_module` across all `.sv` source files (excluding testbench `_tb.sv` files!).
3. Confirm in output:
   - `latch_count === 0`
   - Zero Yosys hierarchy/port-width warnings
   - Review `cells_total` and `dff_count` reasonableness vs architecture (e.g. `SyncFifo` registers match expected pointer + memory bits).
4. Engine emits `.spec2rtl/ppa_report.json` and advances pipeline to `COMPLETED`.
