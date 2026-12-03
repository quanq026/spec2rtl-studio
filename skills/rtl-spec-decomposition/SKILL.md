---
name: rtl-spec-decomposition
description: Decompose hardware specifications into an acyclic DAG (plan.json) and bit-accurate Hardware Information Dictionary (info_dictionary.json) before locking contract.
---

# Stage 0-1: RTL Specification Understanding & Contract Lock

1. **Stage 0 (`spec_ingest`)**: Run `spec_ingest` on the target `.md`/`.txt`/`.pdf` specification first to extract port bit-widths, clock/reset polarity, and register tables.
2. **Summarize (`.spec2rtl/summaries.md`)**: Write concise protocol, reset behavior, latency, and byte/bit ordering rules.
3. **Acyclic DAG Plan (`.spec2rtl/plan.json`)**:
   - Declare `target_flow` (`"native_sv"` unless HLS/dual requested), `top_module`, and `subfunctions` with exact `calls` dependencies and `complexity` (`simple` | `complex` | `parameterized`).
   - Leaf helpers go in Wave 0 (`calls: []`); top composition goes in final Wave.
   - No cycles, no undefined callees.
4. **Hardware Information Dictionary (`.spec2rtl/info_dictionary.json`)**:
   - Every planned module MUST specify:
     - `name`
     - `inputs`: `[{ "name": "clk", "width": 1, "desc": "..." }, ...]`
     - `outputs`: `[{ "name": "dout", "width": 8, "desc": "..." }, ...]`
     - `clock_domain`: `"clk"` (or `"combinational"`)
     - `reset_polarity`: `"sync_active_low" | "async_active_low" | "sync_active_high" | "async_active_high" | "none"`
     - `latency_cycles`: integer (`0` for combinational, `>= 1` for sequential/pipelined)
     - `handshake`: `"none" | "valid_ready" | "req_ack" | "enable"`
     - `functionality`, `steps`, `reference`: concrete values (NEVER `TBD` / `TODO` / `...`).
5. **Cross-Verify (`spec_verify`)**: Pass `spec_verify(target="contract")` right after writing `info_dictionary.json` to freeze `<spec2rtl_pinned_contract>` before returning.
6. **Coarse Meaningful Module Granularity ("No Trivial Glue Split") & Gate-Level Fidelity**:
   - Do **NOT** split trivial `<10`-line combinational glue logic (`nand2_gate`, `inv_gate`, `mux2`, `write_decode_2to4`) into standalone DAG modules unless explicitly requested as standalone deliverables; express simple combinational glue inside the owning module or inline basic `nand`/`nor` gates so a 3-question exam stays cleanly at `3–6` meaningful modules (saving 3–5× subagent overhead without sacrificing modularity).
   - Whenever the user asks for basic logic gates (`NAND`/`NOR`) for latches or flip-flops, explicitly state in `summaries.md` and `info_dictionary.json` `functionality` that they **must** be implemented structurally with gate primitives (never behavioral `always @(posedge clk)`).
   - List independent deliverable module names in `plan.json` `"standalone_designs"` when an exam/spec defines multiple top-level questions.
