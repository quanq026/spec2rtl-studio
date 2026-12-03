# System-1 Decision Control Plane v2

## Why Decision v1 Regressed

In v1, the System-1 Decision model acted purely as an **advisory text injector**:
- Every Stage 1 contract lock and every single failure injected long `<spec2rtl_decision_hint>` prose into the prompt, causing input/output token bloat (`+22.51%` cost in `m01`, `+18.10%` slower).
- The orchestrator and simple subagents remained pinned to maximum reasoning effort (`xhigh`) even for routine delegation or single-file lint retries.
- An abstention (`confidence < 0.60`) only emitted a warning rather than halting runaway retry loops.

---

## Control Plane v2 Architecture

Control Plane v2 turns the System-1 Decision layer from a noisy advisor into a **silent compute-allocation and safety controller** (`src/core/decision-router.mjs`, `src/host/index.mjs`, `src/host/model-patch.mjs`):

### 1. Four Compute Tiers

| Tier | Reasoning Effort | Model Pool | Assigned Workloads |
|---|---|---|---|
| `economy_low` | `low` | Economy | `rtl-orchestrator` (always capped at `economy_low`/`economy_medium`), `spec-verifier`, `pseudo-coder` |
| `economy_medium` | `medium` | Economy | `spec-architect`, `python-golden-coder`, simple leaf `rtl-workhorse` (0 failures) |
| `workhorse_high` | `high` | Economy / Workhorse | Complex datapaths (`>= 64-bit` or `>= 4` modules, e.g., AES-128), `rtl-workhorse` on 1st failure |
| `frontier_xhigh` | `xhigh` | Frontier | Exclusively reserved for `rtl-workhorse` & `reflection-auditor` on persistent failures (`>= 2`) or escalated ambiguity |

### 2. Monotonic Upward Escalation (Prompt-Cache Safe)

Within a single agent's lifetime, Control Plane v2 **never downgrades** a running agent mid-session — it starts each role at the lowest sufficient tier and escalates **monotonically upward** (`economy_low → economy_medium → workhorse_high → frontier_xhigh`) only when real EDA failure streaks or reflection audits justify it. This keeps KV/prompt cache hit rates high (`75–85%`).

### 3. Silent Control Plane on Routine Turns

- Stage 1 `D1` flow routing and 1st localized EDA errors are logged to `.spec2rtl/trace.jsonl` and update tier state **silently** without injecting redundant prose banners into the model context.
- Context guidance is injected only when actionable reflection (`>= 2` failures) or Choice 1/2/4 routing occurs.

### 4. Non-Mutating Runtime Model Overlay

`src/host/model-patch.mjs` reads `~/.dsh/profiles/desktop/cordis.patch.yml` (never modifying the user's file) and generates a temporary runtime overlay expanding reasoning-effort siblings (`(low)`, `(medium)`, `(high)`, `(xhigh)`) and optional frontier models so the host plugin can switch concrete models seamlessly across both `9router` and standard reasoning-effort providers.

### 5. Hard Abstention Gate

When the Decision Router returns `choice_4_human` (non-Python-only) with low confidence (`< 0.60`) or hits `max_auto_retries`, the engine sets `awaiting_human = true`. Both child tool execution and orchestrator `subagent` spawns are **hard-blocked** at the Cordis host layer until a human operator inspects and unblocks the run.

### 6. Isolated Control-Plane Accounting

Every Control Plane call is tagged `driver: 'control-plane'` in `.spec2rtl/cost_log.jsonl`, reporting exact overhead independently (typically `< $0.00025` per full multi-module circuit).
