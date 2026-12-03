---
name: waveform-root-cause-debug
description: Diagnose RTL simulation mismatches, off-by-one latency bugs, X-propagation, and handshake stalls using vcd_inspect, rtl_compare_cycles, and Adaptive Reflection.
---

# Stage 3: Adaptive Reflection & Waveform Root-Cause Debugging

When verification fails twice consecutively (`phase = reflection`):
1. **Never paste raw `.vcd` text**: Call `vcd_inspect` to extract the compact `[T_fail - 5 .. T_fail + 2]` cycle delta table, and use `rtl_compare_cycles` to pinpoint the first `0/1/X/Z` divergence cycle.
2. **Classify Failure Mode Before Editing**:
   - **Off-by-one latency**: RTL registered output arrives 1 cycle after/before Python expectation -> check `always_ff` vs `assign` output timing against `latency_cycles`.
   - **Inferred latch**: Missing `else`/`default` in `always_comb`.
   - **Reset / X-propagation**: Register uninitialized inside `if (!rst_n)` block -> shows `x` at cycle 0-1.
   - **Bitwidth truncation / Signedness**: Narrow LHS or missing `{1'b0, ...}` carry extension.
3. **Apply the 4 Reflection Choices Deliberately**:
   - **Choice 1**: Interface contract or polarity wrong -> update `.spec2rtl/info_dictionary.json`.
   - **Choice 2**: Upstream Wave callee output wrong -> fix callee; engine automatically invalidates downstream callers.
   - **Choice 3**: Current module/testbench bug -> apply targeted patch.
   - **Choice 4**: Conflicting spec or router abstention (`confidence < 0.60`) -> escalate clearly to the engineer.
