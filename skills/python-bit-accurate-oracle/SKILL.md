---
name: python-bit-accurate-oracle
description: Author bit-accurate Python golden models and export deterministic cycle/stimulus vectors (.spec2rtl/golden/<Module>_vectors.json) for RTL self-checking testbenches.
---

# Stage 2.2: Python Bit-Accurate Oracle & Golden Vector Bridge

1. **Pseudocode Gate First**: Never write Python code until `.spec2rtl/pseudocode/<Module>.md` exists and passes `spec_verify(target="pseudocode", subfunction_name="<Module>")`.
2. **Bit-Accurate Arithmetic**:
   - Mask every arithmetic result explicitly (`& ((1 << WIDTH) - 1)`).
   - Match the exact byte/bit endianness and `latency_cycles` declared in `.spec2rtl/info_dictionary.json`.
   - Model reset behavior (`cycle 0` with reset asserted) and edge cases (`full`+simultaneous `wr_en`/`rd_en`, wrap-around, saturation, backpressure).
3. **Mandatory Vector Export (`.spec2rtl/golden/<Module>_vectors.json`)**:
   - Every Python golden test suite MUST write `.spec2rtl/golden/<Module>_vectors.json` containing at least 4 structured cycle vectors:
     ```json
     {
       "module": "SyncFifo",
       "latency_cycles": 1,
       "vectors": [
         { "cycle": 0, "inputs": { "rst_n": 0, "wr_en": 0, "rd_en": 0, "din": 0 }, "expected_outputs": { "empty": 1, "full": 0, "count": 0, "dout": 0 } }
       ]
     }
     ```
   - Also emit hex/mem stimulus files if convenient for SystemVerilog `$readmemh` testbenches.
4. **Verify via `python_golden_test`**: Only `python_golden_test` with passing exit code AND valid `<Module>_vectors.json` unlocks Stage 2.3 SystemVerilog coding.
