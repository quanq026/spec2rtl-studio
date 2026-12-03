# Spec2RTL Studio Architecture

Spec2RTL Studio is a standalone multi-agent hardware synthesis & verification studio built as a clean plugin package on top of the MIT-licensed Cordis / DSH agent microkernel.

## 1. Layered Codebase Architecture

| Layer | Directory | Responsibility |
|---|---|---|
| **Core Engine** | `src/core/` | Framework-agnostic Spec2RTL+ state machine (`engine.mjs`), System-1 Decision Control Plane (`decision-router.mjs`), token/USD accounting (`cost-tracker.mjs`), 4-state VCD cycle comparator (`vcd-and-cycles.mjs`), Quartus II Cyclone II generator (`quartus-project.mjs`), and 5-zone schematic blueprint builder (`kitchen-graph.mjs`). |
| **Host Runtime Adapter** | `src/host/` | Cordis host plugin (`index.mjs`), 11 hardware/EDA tools (`tools.mjs`), dynamic role & Code Mode prompt injector (`role-preset.mjs`), WSL/native EDA subprocess runner (`eda-runner.mjs`), runtime dependency resolver (`dsh-resolve.mjs`), and non-mutating model overlay expander (`model-patch.mjs`). |
| **Web Cockpit UI** | `src/client/` | Real-time 5-Zone, 20-Block precision schematic cockpit (`client.js`) consuming live SSE telemetry from `/api/rtl-studio/stream`. |
| **Hardware RAG** | `src/rag/` | Curated synthesizable SystemVerilog, gate-level structural, and Quartus Cyclone II idiom retrieval (`rag-corpus.mjs`). |
| **Domain Skills** | `skills/` | 7 specialist reference guides (`rtl-spec-decomposition`, `python-bit-accurate-oracle`, `synthesizable-sv-2017`, `verilog-rtl-verification`, `waveform-root-cause-debug`, `ppa-and-yosys-signoff`, `quartus-cyclone2-13sp1`). |
| **Configuration Overlays** | `config/` | Cordis bundle patches for Web (`studio.patch.yml`), Headless CI/Benchmarks (`headless.patch.yml`), and strict provider lock-in (`strict-lockin.patch.yml`). |

---

## 2. Five-Stage Spec2RTL+ State Machine

1. **Stage 0 — Spec Ingestion (`spec_ingest`)**
   - Extracts natural-language, Markdown, or PDF specification tables into `.spec2rtl/ingested_spec.md` and classifies the target hardware flow (`rtl_only`, `dual_mode`, `quartus_cyclone2`).
2. **Stage 1 — Contract & Wave DAG Lock (`spec_verify(target="contract")`)**
   - `spec-architect` produces `.spec2rtl/summaries.md`, acyclic `.spec2rtl/plan.json` (with explicit `calls` edges and `top_module`), and `.spec2rtl/info_dictionary.json` (exact port names/widths, bare clock identifier, reset polarity, cycle latency).
   - Validated deterministically for cycles, unknown callees, TBD/TODO placeholders, duplicate ports, and combinational latency invariants.
3. **Stage 2 — Wave-Ordered Coding (`python_golden_test` → `rtl_verify_all`)**
   - **Stage 2.1–2.2 (`python-golden-coder`)**: Authors `.spec2rtl/pseudocode/<fn>.md`, builds a bit-accurate Python reference oracle, and exports `.spec2rtl/golden/<fn>_vectors.json` (1 vector = 1 rising clock cycle; exhaustive 2^B coverage when required).
   - **Stage 2.3 (`rtl-workhorse`)**: Implements synthesizable IEEE 1800-2017 SystemVerilog (or Verilog-2001 for `quartus_cyclone2`) strictly in topological wave order (`Wave 0` leaves first, then `Wave 1+` callers). Editing a Wave 1 module before Wave 0 passes is rejected by the Wave DAG guard.
4. **Stage 3 — Adaptive Reflection (`vcd_inspect`, `rtl_compare_cycles`)**
   - Triggered automatically on persistent failures (`>= 2` consecutive errors). `reflection-auditor` inspects VCD deltas and 4-state (`0/1/X/Z`) cycle mismatches to pick one of 4 structured actions:
     - **Choice 1**: Fix Stage 1 contract / `info_dictionary.json`.
     - **Choice 2**: Fix an upstream Wave 0 callee (transitively invalidating downstream callers).
     - **Choice 3**: Fix the current module's RTL locally.
     - **Choice 4**: Escalate to human operator (Hard Abstention Gate).
5. **Stage 4 — 0-Latch & PPA Signoff (`yosys_synth`, `yosys_equiv`, `quartus_compile`)**
   - Records cell counts, flip-flops, LUTs/LEs, and inferred latch count (`must be 0`) into `.spec2rtl/ppa_report.json` and transitions state to `COMPLETED`.

---

## 3. Seven Specialist Role Presets

| Preset ID | Role | Write Access | Primary Tools |
|---|---|---|---|
| `rtl-orchestrator` | Wave coordinator & state-machine driver | No implementation writes | `spec_ingest`, `subagent`, `rtl_status` |
| `spec-architect` | Contract & DAG designer | `.spec2rtl/` contract files | `spec_ingest`, `spec_verify` |
| `spec-verifier` | Independent contract/pseudocode auditor | Read-only | `spec_verify` |
| `pseudo-coder` | Cycle-accurate hardware pseudocode author | `.spec2rtl/pseudocode/` | `spec_verify` |
| `python-golden-coder` | Bit-accurate golden model & vector generator | `python/`, `.spec2rtl/golden/` | `spec_verify`, `python_golden_test` |
| `rtl-workhorse` | Synthesizable SV/Verilog/HLS implementer | `rtl/`, `tb/` | `rtl_rag_query`, `rtl_verify_all`, `rtl_lint`, `rtl_sim`, `yosys_synth`, `quartus_compile` |
| `reflection-auditor` | Root-cause waveform diagnostician | Read-only | `vcd_inspect`, `rtl_compare_cycles`, `yosys_equiv` |

---

## 4. Code Mode (Programmatic Tool Calling / PTC)

When `SPEC2RTL_CODE_MODE=on`:
- Hardware tools are registered into the sandboxed Node PTC runtime (`run_code`).
- Specialists execute chained verification pipelines inside a single LLM turn (for example: write golden script → run `python_golden_test` → inspect failing cycles → patch), eliminating redundant multi-turn context round-trips while keeping every Wave DAG and Gate invariant enforced at the host boundary.

---

## 5. Standalone Runtime Resolution

Spec2RTL Studio does not fork or vendor the entire agent runtime repository. Instead, `src/host/dsh-resolve.mjs` resolves the MIT-licensed Cordis / DSH runtime in strict priority order:

1. `process.env.SPEC2RTL_RUNTIME_DIR`
2. Active CLI entrypoint (`process.argv[1]`)
3. Local bootstrapped `.runtime/dsh` (created by `npm run setup:bootstrap`)
4. Sibling `../deepseek-harness` directory

On Windows, drive letters are canonicalized (`C:\...`) to preserve ESM singleton identity across dynamic plugin boundaries.
