# Harness Engineering Evaluation & v1.1.0 Upgrades

This report synthesizes **classic and 2025–2026 state-of-the-art (SOTA) agent harness engineering**, honestly evaluates **Spec2RTL Studio** against those principles, documents the **four concrete failure modes uncovered and fixed in `v1.1.0`**, presents a **100% fresh clean benchmark** on an unseen 3-module RTL design (`t4_axis_pkt_crc16`), and outlines readiness for the three open NIST FIPS benchmarks from the *Spec2RTL-Agent* paper (`arXiv:2506.13905`).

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

| Metric | `m00` (`Code=OFF · Dec=OFF`) | `m11` (`Code=ON · Control Plane v2 · v1.1.0`) | Delta (`m11` vs `m00`) |
|---|---:|---:|---:|
| **External Oracle (`EXT_ORACLE_PASS`)** | **PASS (`1/1`)** | **PASS (`1/1`)** | **100% Parity (`0` latches)** |
| **Wall-Clock Time** | `596.49s` (`9.94m`) | **`395.96s` (`6.60m`)** | **`-33.62%` (`1.51×` faster)** |
| **LLM Steps** | `40` | **`30`** | **`-25.00%`** |
| **KV-Cache Hit Rate** | `65.67%` | **`71.00%`** | **`+5.33 pts`** |
| **Output Tokens** | `28,873` | **`18,134`** | **`-37.19%`** |
| **Total Tokens** | `601,135` | **`540,236`** | **`-10.13%`** |
| **Liquid (`d1.3-ultra`) Calls / Spend** | `0` / `\$0.000000` | `5` / `\$0.000174` | `0.62%` of total spend |
| **Total Billed Cost (Single-Tier Luna)** | `\$0.03784` | **`\$0.02809`** | **`-25.77%` cheaper** |

- **Control Plane Tier Distribution (`m11`):** `21/30` steps (`70%`, `338,358` tokens) stayed on Economy tiers (`economy_low` / `economy_medium` / `workhorse_high`); only `9/30` steps (`rtl-workhorse`) ran on `frontier_xhigh`, with `0` escalations and `0` abstention stops.

---

## 4. Readiness for the 3 Open *Spec2RTL-Agent* Paper Benchmarks

Per the *Spec2RTL-Agent* paper (`arXiv:2506.13905`), the three public NIST FIPS hardware benchmarks to evaluate next (intentionally **not** executed or fitted here to keep evaluation clean) are:

1. **AES (NIST FIPS 197)** — Multi-wave cipher/key-expansion datapath (128-bit state, S-Box, ShiftRows, MixColumns, AddRoundKey, Rcon schedule).
   - *Ready in v1.1.0:* Hex string vector support (`>=32-bit`), Yosys-0.9-clean crypto rotate/schedule RAG idiom, Wave-safe shared Python helper files, specialist compaction.
2. **DSS (NIST FIPS 186-5)** — Wide modular arithmetic, multi-cycle control FSMs, and SHA/signature sequencing.
   - *Ready in v1.1.0:* Modular add/sub FSM RAG idiom, `compaction + tool-result-pruner` on `python-golden-coder` & `rtl-workhorse`, Stage 2.2 Python retry isolation, Auto-VCD failure window.
   - *Watch-item when running:* Wide multi-word modular arithmetic (`>=256-bit`) in Yosys 0.9 may need iterative word-sliced datapath decomposition in Stage 1 (`plan.json`) rather than single-cycle wide multipliers.
3. **HMAC (NIST FIPS 198-1)** — Streaming hash/MAC control (ipad/opad, SHA-256 compression rounds, `valid/ready` streaming).
   - *Ready in v1.1.0:* Mealy `latency_cycles=0` + mid-run sync-reset Auto-TB physics verified on `t4_axis_pkt_crc16`, crypto rotate/schedule RAG pattern, verifier-gated memory.
