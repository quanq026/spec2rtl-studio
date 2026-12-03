# Harness Engineering Evaluation (`v1.1.0` → `v1.3.0`)

This report synthesizes **classic and 2025–2026 state-of-the-art (SOTA) agent harness engineering**, honestly evaluates **Spec2RTL Studio** against those principles, documents the **four concrete failure modes fixed in `v1.1.0`**, the **10 general-purpose correctness fixes in `v1.2.0`**, and the **4 universal zero-overfitting speedups + Smart Multi-Scenario Dynamic Timeout Engine in `v1.3.0`** that achieved **`5/5` (`100%`) `completed` + `EXT_ORACLE_PASS`** across Quartus Cyclone II gate-level, AXI-Stream Mealy, and all three official NIST FIPS cryptographic benchmarks (`cx/gpt-6-luna` only).

---

## 1. SOTA Harness Engineering Principles (2024–2026)

| Principle | Key Literature / Production Systems | Practical Rule for Hardware Agents |
|---|---|---|
| **KV-Cache Prefix Immutability** | Anthropic (*Effective Context Engineering*), Manus (*Context Engineering for AI Agents*) | Keep system prompt + tool definitions bit-identical across steps; append dynamic state as user-role reminders rather than mutating system prefixes. |
| **Observation Masking + Overflow Compaction** | JetBrains Research (*The Complexity Trap*, 2025) | Environment observations dominate (~80%+) agent tokens. Lightweight head/tail tool-output pruning (`tool-result-pruner`) matches or outperforms LLM summarization at ~50% lower cost; pair pruning with overflow compaction on every long-running worker. |
| **ACI Tool Schema Pruning** | SWE-agent, Anthropic ACI guidelines | Do not expose tools an agent is forbidden to call; remove specialist-only schemas from the orchestrator's declaration list to cut prompt tokens and eliminate denied-call detours. |
| **Verifier-Gated Episodic Memory** | ChipArc (imec, 2025/2026) | Never promote unverified failure hypotheses to cross-session global memory; stage failure lessons locally (`verified: false`) and promote ONLY after deterministic EDA verification passes. |
| **Compiler-Diagnostic & Waveform-Delta Feedback** | VerilogCoder (NVIDIA), RTLFixer, MAGE | Pair compiler/synthesis errors with exact toolchain-version syntax repair hints and attach minimal failure-cycle VCD windows directly to failing simulation outputs to eliminate redundant debug turns. |
| **Subagent Context Isolation** | Claude Code / DSH / Spec2RTL-Agent | Keep orchestrator context clean (short wakeups, wave-level delegation); isolate heavy file/EDA transcripts inside scoped subagents. |

---

## 2. Honest Audit of Spec2RTL Studio (`v1.0.0` → `v1.1.0`)

### What Was Already Strong in `v1.0.0`
- **Deterministic 5-Stage Spec2RTL+ State Machine + Hard EDA Gates**: Contract lock, acyclic Wave DAG ordering, Python Golden Oracle + vector validation, parallel 3-Gate EDA (`Verilator + Icarus + Yosys 0-latch`), and independent external oracle grading.
- **Append-Only Runtime Context in Cordis/DSH**: Audited `systemPrompt.context(...)` and `dsh-time-context` — confirmed dynamic context renders as append-only user-role snapshots, keeping static system prefixes KV-cache friendly.
- **Code Mode (PTC) + Control Plane v2**: Monotonic compute-tier escalation (`economy_low` → `economy_medium` → `workhorse_high` → `frontier_xhigh`), multi-model Economy→Frontier cascading, and Hard Abstention Gate.

### Genuine Gaps Found & Fixed in `v1.1.0`
1. **Specialist Subagents Lacked Observation Pruning & Compaction**
   - *Gap:* `compaction-basic` and `tool-result-pruner` were mounted ONLY on `rtl-orchestrator`, leaving `python-golden-coder` and `rtl-workhorse` unprotected against long multi-wave EDA logs (critical for AES/DSS/HMAC).
   - *Fix (`config/studio.patch.yml`, `config/headless.patch.yml`):* Mounted isolated `compaction` (`compaction-basic` + `tool-result-pruner`, `thresholdChars: 6144`, `headChars: 2560`, `tailChars: 1024`) on both `preset-python-golden-coder` and `preset-rtl-workhorse`.
2. **Built-In RAG Corpus Poisoned Yosys 0.9 (`Yosys 0.9 git sha1 1979e0b`)**
   - *Gap:* Live WSL EDA probing revealed `Yosys 0.9`, `Verilator 4.038`, and `Icarus 11.0`. Several built-in snippets in `src/rag/rag-corpus.mjs` used `typedef enum`, `localparam int`, `parameter int`, `function automatic logic ... return`, `'0`, and `for (int i)` — ALL of which fail Yosys 0.9 synthesis! In addition, Auto-RAG ran even on `rtl-orchestrator` and `python-golden-coder`.
   - *Fix (`src/rag/rag-corpus.mjs`, `src/host/index.mjs`, `skills/synthesizable-sv-2017/SKILL.md`):* Rewrote all built-in patterns to Yosys-0.9-clean Verilog/SV, added 3 domain patterns (crypto word-rotate schedule, modular add/sub FSM, PWM prescaler timer), added stopword-damped retrieval scoring, and restricted Auto-RAG exclusively to RTL/reflection roles with enriched `info_dictionary.json` queries.
3. **Unverified Global Memory Pollution & Full Banner Re-Injection on Wakeups**
   - *Gap:* `saveLessons()` promoted high-confidence failure guesses to `global_lessons.json` before any fix actually passed EDA; `rtl-orchestrator` received the full workflow banner on every internal subagent wakeup; and orchestrator still saw 8 specialist-only EDA tool schemas.
   - *Fix (`src/core/engine.mjs`, `src/host/index.mjs`):* Implemented ChipArc Verifier-Gated Global Memory (`verified: false` staged until `isSubfunctionVerified(targetSf, flow)` passes), flow-filtered `selectRelevantGlobalLessons`, compact 1-line `formatWakeupBanner` on internal `subagent-settled` wakeups, and ACI schema restriction (`tools.restrict({ deny: [...] })`) hiding 8 specialist-only tools from `rtl-orchestrator`.
4. **Zero-Turn EDA Diagnostics (`src/host/tools.mjs`)**
   - *Fix:* Added targeted Verilator (`WIDTH`/`CASEINCOMPLETE`/`LATCH`/`MULTIDRIVEN`) and Yosys 0.9 (`TOK_TYPEDEF`/`TOK_LOGIC`/`TOK_INT`/`'0`) repair hints, plus zero-turn `[Auto-VCD Failure Window]` attachment on failing `rtl_sim` calls.

### Four Subtle Bugs Uncovered ONLY by Testing on Unseen `t4_axis_pkt_crc16`
Running a brand-new unseen 3-module AXI-Stream + CRC-16 benchmark exposed four genuine harness edge cases that older benchmarks never triggered:
1. **Mealy `latency_cycles=0` Auto-TB Sampling Physics (`src/core/vcd-and-cycles.mjs`):** Previously, `generateGoldenVerilogTestbench` sampled all clocked modules post-posedge, making combinational-bypass `valid/ready` modules (`axis_skid_reg`, `axis_crc16_checker`) fail against bit-accurate Mealy Python models. Fixed with pre-posedge sampling (`y[t] = g(s[t], x[t])` → `posedge clk` → `s[t+1] = f(s[t], x[t])`) plus defensive initial sync-reset pulse.
2. **Mid-Run Synchronous Reset Sampling (`src/core/vcd-and-cycles.mjs:580`):** Only Cycle `0` sync reset requires post-posedge clocking so FFs leave `'x'`; on mid-run `ci > 0` sync reset, hardware physically holds `s[ci]` until `posedge clk`. Scoped post-edge reset sampling strictly to `ci === 0 && isSyncResetAsserted(vec)`.
3. **Stage 2.2 Python Failures Triggering RTL D2/D3 & Hard Abstention (`src/core/engine.mjs`):** Pytest assertion typos in `python_golden_test` previously called RTL `D2/D3` (`liquid/d1.3-ultra`), incremented RTL `consecutive_failures`, and triggered `awaiting_human = true` before `rtl-workhorse` even started. Isolated Stage 2.2 `python_test` retries (`sf.python_retries`) completely from Stage 2.3/3 RTL reflection and Hard Abstention.
4. **Stage 2.2 Generic-Filename Wave-DAG Deadlock (`src/core/engine.mjs`):** After batch pseudocode drafting set `active_subfunction` to a Wave-1 module, writing a shared/generic Wave-0 Python helper (`golden_model.py`, `crc16_golden.py`, `aes_common.py`) fell back to Wave-1 `active_subfunction` and deadlocked on the Wave DAG Gate. Fixed `matchSubfunctionForPath(..., { fallback: false })` so generic Stage 2.2 Python writes resolve to the lowest-wave unverified Python module while explicit Wave-1+ writes remain strictly gated.

---

## 3. Clean Unseen Benchmark: `t4_axis_pkt_crc16` (`v1.1.0`)

**Design Under Test:** 3-module Wave 0 → Wave 1 **AXI-Stream Zero-Bubble Skid Buffer + CRC-16-CCITT-FALSE Frame Checker** (`crc16_ccitt_byte` + `axis_skid_reg` → `axis_crc16_checker`). Graded exclusively by an independent external Verilog oracle checking ASCII `"123456789"` → `16'h29B1`, back-to-back single-byte `0xA5` → `16'h04BF`, multi-cycle mid-packet and `m_last=1` backpressure stalls (`[12, 34, 56, 78]` → `16'h30EC`), `pkt_count` stability under stalls, and Yosys `0`-latch synthesis.

Raw sanitized telemetry: [docs/data/clean_t4_axis_crc16_summary.json](data/clean_t4_axis_crc16_summary.json).

| Configuration | Code Mode | Decision Control Plane | Oracle (`0` Latches) | Wall-Clock Time (Δ vs `m00`) | Steps | KV-Cache Hit | Output Tokens | Total Tokens | Liquid Spend | Total Cost USD (Δ vs `m00`) |
|---|---|---|---|---:|---:|---:|---:|---:|---:|---:|
| **`m00`** (Baseline) | OFF | OFF | **PASS** | `596.49s` (`0.00%`) | `40` | `65.67%` | `28,873` | `601,135` | `\$0.000000` | `\$0.03784` (`0.00%`) |
| **`m01`** (Decision Only) | OFF | ON (v2) | **PASS** | **`349.94s` (`-41.33%`)** | `52` | `66.39%` | **`12,870`** | `708,263` | `\$0.000055` | `\$0.03448` (`-8.89%`) |
| **`m10`** (Code Mode Only) | ON | OFF | **PASS** | `551.03s` (`-7.62%`) | **`16`** | `54.00%` | `28,891` | **`286,528`** | `\$0.000000` | **`\$0.02769` (`-26.83%`)** |
| **`m11`** (Full Stack `v1.1.0`) | **ON** | **ON (v2)** | **PASS** | **`395.96s` (`-33.62%`)** | `30` | **`71.00%`** | `18,134` | `540,236` | `\$0.000174` | **`\$0.02809` (`-25.77%`)** |

- **Orthogonal Gains Confirmed (`4/4` PASS, `0` latches):**
  - **Decision Control Plane (`m01`)** primarily slashes **wall-clock latency (`-41.33%`)** and **reasoning output tokens (`-55.43%`)** by assigning `low/medium/high` effort to orchestration, architecture, and golden-test roles instead of running static `xhigh` everywhere.
  - **Code Mode PTC (`m10`)** primarily slashes **step count (`-60.0%`)**, **total tokens (`-52.34%`)**, and **single-tier cost (`-26.83%`)**, but remains slow (`551.03s`) because every step runs at static `xhigh`.
  - **Combined (`m11`)** captures **both** gains simultaneously (`-33.62%` faster than `m00`, `-28.14%` faster than `m10`, `-25.77%` cheaper than `m00`, highest `71.00%` KV-cache hit rate), while keeping `21/30` steps (`70%`) on Economy tiers (`0` escalations, `0` abstention stops) for multi-model Economy→Frontier deployment.

---

## 4. Official NIST FIPS Stress-Test & `v1.2.0` General-Purpose Fixes

Executing the three public *Spec2RTL-Agent* NIST FIPS standards (**FIPS 197 AES-128**, **FIPS 198-1 + 180-4 HMAC-SHA-256**, **FIPS 186-5 DSS-ECDSA**) on `v1.1.0` in test-only mode (`cx/gpt-6-luna` only) exposed **10 universal agent/RTL harness defects** (`v1.1.0 m11` scored `0/3`, `v1.1.0 m00` scored `2/3`). Every fix in `v1.2.0` addresses a general-purpose systems defect with **zero benchmark-specific heuristics, constants, or curve tables**:

1. **Stage-0 PDF Full-Text Persistence & TOC Leader Filtering (`src/core/engine.mjs`, `src/host/tools.mjs`, `src/host/index.mjs`)**: `spec_ingest` now persists full extracted text to `.spec2rtl/spec_extracted.txt`, strips dotted TOC leaders (`.... 15`), raises section/signal caps (`96` / `64`), and fixes `buildSubagentFastStartBrief` so subagents never read raw `%PDF-` binary bytes.
2. **Verbatim Task Brief Conservation & Deterministic Pinout Guard (`src/core/engine.mjs`, `src/host/index.mjs`, `src/core/decision-router.mjs`)**: `UserPromptSubmit` preserves the verbatim user specification in `.spec2rtl/task_brief.md` (injected into subagents via `<spec2rtl_user_task_brief>`), upgrades `spec-architect` to `workhorse_high` for large specs (`>= 12,000` chars or `>= 16` headings), and rejects Stage-1 contracts that drift from explicit Verilog module/port pinouts.
3. **Connected Hierarchical DAG Reachability & Coarse Module Cap (`src/core/engine.mjs`)**: `validatePlanFile` enforces `top_module` membership, rejects disconnected unreachable submodules in non-standalone hierarchies, and caps over-fragmented DAGs at `<= 6` modules.
4. **Calibrated Hard Abstention, Verilator 4/5 Lint Detection & Narrowed `SPEC_CONFLICT_RE` (`src/core/decision-router.mjs`, `src/core/engine.mjs`)**: Removed false-positive bare `spec` triggers, added Verilator 4.x `%Warning-UNUSED`/`%Warning-WIDTH` deterministic gates, expanded local fast-path D3 routing for compile/lint/latch failures, and prevented `awaiting_human` halts on pure compile/lint/latch retries (`getEffectiveMaxAutoRetries`).
5. **Wide-Bus Trace Support & Multi-Cycle Sequential FSM Guidance (`src/core/vcd-and-cycles.mjs`, `src/host/role-preset.mjs`, `config/*.patch.yml`)**: Raised cycle-diff limits (`16,384` cycles, `2,048`-bit buses) and added completion-index previews in FastStart briefs.
6. **BigInt-Lossless JSON Vector Deserialization (`src/core/vcd-and-cycles.mjs`, `src/core/engine.mjs`, `src/host/tools.mjs`)**: Added string-aware `parseJsonPreservingLargeInts` so unquoted `>= 16`-digit integers (`> 53` bits) in Python-generated `*_vectors.json` are preserved as exact decimal strings instead of being silently rounded to IEEE-754 float64 by `JSON.parse()` (which previously zeroed low bits of 128/256/512-bit hashes and keys).
7. **Closed Raw Shell (`pwsh`/`bash`) EDA Signoff Bypass (`src/core/engine.mjs`)**: `PostToolUse` no longer allows raw shell commands to set `lint_clean`, `sv_verified`, `synth_clean`, `quartus_verified`, `python_verified`, or `COMPLETED`; only structured EDA tools advance gates.
8. **Degenerate `0`-Operand Submodule Guard, Yosys Timeout Hints & Binary Extended GCD RAG Pattern (`src/core/engine.mjs`, `src/host/tools.mjs`, `src/rag/rag-corpus.mjs`)**: Rejects called submodules with `0` data/control inputs (only `clk`/`rst_n`), aligns `yosys_synth` timeout/hints for unrolled combinational loops, and adds a Yosys-0.9-clean parameterized `W`-bit sequential binary extended GCD modular inversion pattern (zero `/` or `%`).
9. **Handshake-Synchronized `start`/`busy`/`done` Golden Auto-TB (`src/core/vcd-and-cycles.mjs`, `src/host/index.mjs`, `src/host/role-preset.mjs`)**: For clocked `start`/`busy`/`done` FSMs (`latencyCycles >= 1`), `generateGoldenVerilogTestbench` dynamically synchronizes each transaction on `while ((done !== 1'b1) && (wait_cyc < 16384))`, decoupling functional Python test vectors from multi-cycle iterative RTL latency so workhorses never unroll nested arithmetic into 1 combinational cycle.
10. **3-Layer Anti-Reward-Hacking / Air-Gapped Golden Oracle Defense (`src/core/engine.mjs`, `src/host/index.mjs`, `src/host/tools.mjs`)**:
    - *Air-Gap Gate:* Blocks `rtl-workhorse` from reading/grepping/globbing `.spec2rtl/golden/*_vectors.json`, `golden/*.py`, or `tests/*.py`.
    - *FastStart Output Masking:* Masks wide (`> 255`) expected outputs as `"<oracle-hidden>"` in `<spec2rtl_golden_vectors>` while preserving `done`/`busy` timing traces.
    - *Deterministic Anti-Memorization Audit & Coverage Gate:* `auditAntiVectorMemorization` rejects hardcoded non-spec `(input, output)` literal lookup tables on both `rtl_code` writes and `rtl_sim` runs (whitelisting all constants present in `task_brief.md`, `summaries.md`, `pseudocode/`, and `spec_extracted.txt`), while `validateGoldenVectorsFile` requires `>= 4` completed `done=1` transactions on wide (`>= 16`-bit) handshake modules.

### Verified Before/After Results (`cx/gpt-6-luna` Only)

| Suite / Benchmark | `v1.1.0 m00` | `v1.1.0 m11` | `v1.2.0 m11` | Result / Delta |
|---|---|---|---|---|
| **`t4_axis_pkt_crc16`** (non-regression) | PASS · 596.49s · 40 steps · \$0.03784 | PASS · 395.96s · 30 steps · \$0.02809 | **PASS · 394.46s · 29 steps · \$0.02656** | **0 latches · `-5.4%` cost vs `v1.1.0 m11` · `73.98%` cache** |
| **AES-128** (NIST FIPS 197) | PASS · 829.76s · 53 steps · \$0.05179 | FAIL · 948.62s · 86 steps · \$0.08925 | **PASS · 796.15s · 48 steps · \$0.05197** | **0 latches · 5,329 cells · 6 DFF · `-44.2%` steps, `-41.8%` cost** |
| **HMAC-SHA-256** (NIST FIPS 198-1) | PASS · 957.68s · 68 steps · \$0.06546 | FAIL · 1,649.63s · 179 steps · \$0.16789 | **PASS · 1,147.18s · 40 steps · \$0.05274** | **0 latches · 1,898 cells · 37 DFF · `-77.7%` steps, `-68.6%` cost** |
| **DSS-ECDSA** (NIST FIPS 186-5) | FAIL · 1,800.05s · 147 steps · \$0.14101 | FAIL · 941.48s · 85 steps · \$0.08741 | **PASS · 1,800.05s · 53 steps · \$0.08837** | **0 latches · 580 cells · 66 DFF · 8/8 Sign/Verify/Reject** |
| **NIST FIPS 3-Standard Totals** | **2/3 (66.7%)** · 268 steps · \$0.25826 | **0/3 (0.0%)** · 350 steps · \$0.34455 | **3/3 (100.0%) · 141 steps · \$0.19308** | **`0% → 100%` PASS · `-59.7%` steps · `-44.0%` cost vs `v1.1.0 m11`** |

---

## 5. `v1.3.0` — 4 Universal Speedups & Smart Multi-Scenario Dynamic Timeout

Forensic stopwatch profiling of `v1.2.0` (`usage.jsonl`, `trace.jsonl`, `kitchen_activity.json`) deliberately **rejected** benchmark-specific or fragile shortcuts (e.g. speculative parallel RTL before `pytest`, aggressive `45s` TTFT kills, lint-triggered `xhigh→medium` downgrades, or forced module splitting) and shipped **ONLY** 4 circuit-agnostic harness invariants plus a **7-scenario Smart Dynamic Timeout Engine** (`src/core/dynamic-timeout.mjs`):

1. **Two-Phase Fast-Fail `rtl_verify_all` & Untampered Single-Pass Auto-TB (`src/host/tools.mjs`):** Runs Verilator static lint (`~0.2s`) BEFORE launching `Promise.all([rtl_sim, yosys_synth, quartus_compile])`, eliminating `52–62s` sim/Yosys timeouts on syntax/unused-wire drafts; reuses untampered auto-generated `tb/tb_<top>.sv` in 1 pass on retries while keeping second-pass anti-tamper Golden Oracle verification intact.
2. **Per-Workspace State Mutex, Verified Callee Lock & Lint-First Reflection Gate (`src/core/engine.mjs`):** Serializes `handleHookEvent` per workspace so concurrent parallel Wave-0 subagents never drop `state.json` updates; prevents `rtl-workhorse` from overwriting already-verified Wave-0 submodules unless Reflection explicitly chooses `choice_2_upstream`; blocks premature `reflection-auditor` spawns while `lint_clean=false` (no valid simulation waveform yet).
3. **ACI Child Restriction, Active-Auditor Mutex & Same-Wave Parallel Leaf Fan-Out (`src/host/index.mjs`, `src/host/role-preset.mjs`, `config/*.patch.yml`):** Hides depth-forbidden delegation tools (`subagent`, `wait_agent`, `list_agents`) from all depth-1 child subagents; enforces mutual exclusion between `reflection-auditor` and `rtl-workhorse` while permitting parallel Wave-0 `rtl-workhorse` fan-out on `native_sv` designs with `>= 2` independent leaves; writes a throttled `10s` liveness heartbeat to `kitchen_activity.json` during streaming reasoning.
4. **Smart Multi-Scenario Dynamic Timeout Engine (`src/core/dynamic-timeout.mjs`):** Replaces static wall-clock cutoffs with 7 hardware-aware scenarios: (1) Pre-Stage-1 startup window, (2) Stage-1 complexity-adaptive budget (module count, waves, max port width, iterative FSM, Quartus/Dual flow, spec size), (3) one-time monotonic milestone leases (anti-infinite-loop), (4) Last-Mile Grace for in-flight EDA tools or fresh `<75s` unverified RTL edits, (5) true dead-hang detection (`idleStallSec = 420s` aware of streaming heartbeats), (6) identical-error spin-loop (`>= 6`) & settled human-escalation early stop, and (7) post-`COMPLETED` harvest settle (`timedOut = false`).

### Verified `v1.3.0` Results Across 3 Hardware Domains (`cx/gpt-6-luna` Only, Dynamic Timeout ON)

| Domain / Benchmark | `v1.2.0 m11` | `v1.3.0 m11` | Delta vs `v1.2.0` | Dynamic Watchdog Trace |
|---|---|---|---|---|
| **Quartus Cyclone II 6-NAND (`t1_nand_johnson`)** | — | **PASS (`completed`) · 218.54s · 29 steps · \$0.02013** | 0 latches, non-reg PASS | `900s → 1200s` (`stage1_complexity_budget`) |
| **Mealy AXI-Stream (`t4_axis_pkt_crc16`)** | PASS · 394.46s · \$0.02656 | **PASS (`completed`) · 307.17s · 46 steps · \$0.03119** | **`-22.1%` faster** (`-48.5%` vs `m00`) | `900s → 1500s` (`stage1_complexity_budget`) |
| **NIST FIPS 197 (`AES-128`)** | PASS · 796.15s · \$0.05197 | **PASS (`completed`) · 755.48s · 54 steps · \$0.05365** | **`-5.1%` faster** (`5,283` cells, `0` latches) | `900s → 1740s` (`stage1_complexity_budget`) |
| **NIST FIPS 198-1 (`HMAC-SHA-256`)** | PASS · 1,147.18s · \$0.05274 | **PASS (`completed`) · 867.38s · 45 steps · \$0.04642** | **`-24.4%` faster · `-12.0%` cheaper** (`1,911` cells) | `900s → 1920s` (`stage1_complexity_budget`) |
| **NIST FIPS 186-5 (`DSS-ECDSA`)** | PASS (`reflection` 1,800.05s) · \$0.08837 | **PASS (`completed`) · 1,387.34s · 57 steps · \$0.08498** | **`-22.9%` faster · `completed` cleanly** (`971` cells, `84.33%` cache) | `900s → 1140s → 1151s (lint) → 1333s (fresh_rtl_grace) → 1681s (synth0) → 1864s (sim)` |
| **NIST 3-Standard Totals** | 3/3 oracle (2/3 completed) · 3,743.38s · \$0.19308 | **3/3 `completed` (`100%`) · 3,010.20s · \$0.18505** | **`-19.6%` faster (`-733.2s`) · `-4.2%` cheaper** (`-16.1%` faster & `-28.3%` cheaper vs `m00`) | Zero false aborts across all 5 runs |
