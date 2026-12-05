# Spec2RTL Studio — Workflow v2 Architecture & 2025–2026 SOTA Upgrades

This document records the durable design decisions for **Spec2RTL Studio Workflow v2**, combining DeepSeek Harness (`@deepseek-ai/dsh-workflow-ptc`, `@deepseek-ai/dsh-client-ui-primitives`) with 2025–2026 RTL verification and agent observability breakthroughs.

---

## 1. Three-Mode Workflow UI + 3-Tier Semantic Zoom (`kitchen-graph.mjs`, `client.js`)

The Workflow tab upgrades from a single static 20-block architecture poster to a DSH-native `<SegmentedControl>` view switcher:

| View | Purpose | Data Source |
|---|---|---|
| **Module DAG** | Dynamic Wave-column hardware submodule DAG (`Wave 0 · Leaf` → `Wave 1..N · Composite` → `Target Signoff`) showing real circuit hierarchy, 4-gate progress (`Pseudo`, `Golden`, `3-Gate`, `Formal`), `LE`/`cells`/`LTP depth`, and retry badges. | `.spec2rtl/plan.json`, `.spec2rtl/info_dictionary.json`, `state.json`, `ppa_report.json`, `quartus_report.json` |
| **Pipeline** | Fixed 5-Zone, 20-Block Spec2RTL+ system diagram showing DSH guards, System-1 D1–D4 router, and Choice C1–C4 feedback corridors. | `buildKitchenWorkflow()` invariant topology |
| **Timeline** | Scrollable Temporal / LangSmith-style chronological execution waterfall across subagents, DSH `workflow/*` phases, System-1 decisions, and tool calls — zero pan/zoom required. | `kitchen_activity.json`, `decisions.jsonl`, `trace.jsonl`, `workflow/*` events |

### 3-Tier Semantic Zoom (`data-rtl-lod`)
- **`macro` (`zoom < 62%`):** Hides secondary subtitles and metrics; enlarges node titles and status rings for high-level topology scanning.
- **`std` (`62% – 132%`):** Compact architectural card with 4-gate status chips.
- **`xray` (`zoom > 132%`):** Reveals inline X-Ray telemetry right on the node surface (port summary, latest EDA command/duration, `LTP` logic depth, `LE`/cell counts, or COI/VCD failure hints) while staying 100% vector-crisp (no `will-change: transform` bitmap upscaling).

---

## 2. Native DSH `workflow/*` Orchestration Integration (`index.mjs`, `engine.mjs`, `headless.patch.yml`)

DeepSeek Harness already provides `@deepseek-ai/dsh-workflow-ptc` (`ctx.workflowEngine`) and `@deepseek-ai/dsh-tool-workflow` (`phase()`, `parallel()`, `pipeline()`, `agent()`, `log()`).

- `applyRtlHost` subscribes safely to `workflow/start`, `workflow/phase`, `workflow/log`, `workflow/agent-start`, `workflow/agent-end`, and `workflow/end` events, projecting live Wave phase runs into `kitchen_activity.json`, SSE `/api/rtl-studio/stream`, and the **Timeline** waterfall.
- `evaluatePreToolGateSync` permits `workflow` for `rtl-orchestrator` once Stage 1 Contract (`plan.json` + `info_dictionary.json`) is verified, while preserving `Stage 2 Order Gate` (`python_verified` before RTL coding), `Golden Oracle Air-Gap`, `Verified Callee Lock`, and `Hard Abstention Gate`.
- Depth-1 child subagents have `workflow` and `ralph` pruned from their tool schema (`CHILD_DELEGATION_DENY`) to prevent recursive orchestration and save prompt tokens.

---

## 3. SOTA 2025–2026 RTL Verification, Fault Localization & Candidate Ranking (`eda-runner.mjs`, `tools.mjs`)

All four verification upgrades run **zero-install** on standard WSL `Yosys 0.9` + `Verilator` + `Icarus Verilog`:

1. **Critical-Path Logic Depth (`ltp -noff`) & Combinational Loop Check (`scc -expect 0`):**
   - Embedded directly in `yosys_synth` (zero extra process launch). Exposes `stats.logic_depth` (combinational critical-path depth proxy between flip-flops) and `stats.comb_loops` (failing synthesis immediately on combinational loops).
2. **Yosys Cone-of-Influence (COI) Structural Fault Localization (*ChipCraftBrain*, DAC/ICCAD 2026):**
   - `extractYosysCoiSlice` runs `select -list w:<failed_port> %ci*` when `rtl_sim` / Golden Oracle detects an output mismatch, appending `[COI Fault Cone -> "<port>"]` listing the exact upstream driving wires/registers/submodules so debugging agents focus only on the failing logic cone.
3. **Zero-Install Formal Bounded Model Checking (`rtl_formal_check` — *SpecLoop* / *VeriThoughts* 2025–2026):**
   - Generates a non-invasive temporary wrapper in `os.tmpdir()` (preserving Verilog-2001 purity of `rtl/*.sv` for Quartus II 13.0sp1) and invokes Yosys built-in EzSAT (`read_verilog -sv -formal; prep -top; async2sync; sat -verify-no-timeout -timeout 10 -seq <depth> -prove-asserts -set-assumes -set-init-zero -show-ports -show-regs -dump_vcd`).
   - Proves safety invariants in tens of milliseconds (`formal_verified = true`), or saves a minimal counterexample waveform to `.spec2rtl/formal_cex_<top>.vcd` summarized via `inspectVcdDelta`.
4. **MAGE Best-of-$k$ Candidate Tournament (`rtl_rank_candidates`):**
   - Evaluates 2–4 candidate RTL files against `rtl_lint`, `rtl_sim` (Golden Oracle), `yosys_synth` (0-latch, `logic_depth`, `cells_total`), and optional `rtl_formal_check` assertions. Ranks deterministically (`passAll > latchFree > simOk > lintOk > lowest logic_depth > lowest cells_total`) and atomically promotes the winner when `promote_to` is provided.
