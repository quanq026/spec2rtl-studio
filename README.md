<div align="center">

# Spec2RTL Studio

**Multi-Agent SystemVerilog & FPGA Synthesis Studio**  
*5-Stage Spec2RTL+ Pipeline · Code Mode (PTC) · System-1 Decision Control Plane · 3-Gate Open-EDA & Quartus Signoff · Live Schematic Cockpit*

[![License: MIT](https://img.shields.io/badge/License-MIT-111111.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-22%2B-111111.svg)](https://nodejs.org)
[![Tests](https://img.shields.io/badge/Tests-37%2F37%20Passing-1a4be0.svg)](#verification--tests)
[![GHCR](https://img.shields.io/badge/Docker-GHCR-1a4be0.svg)](https://github.com/quanq026/spec2rtl-studio/pkgs/container/spec2rtl-studio)
[![EDA](https://img.shields.io/badge/EDA-Verilator%20%7C%20Icarus%20%7C%20Yosys%20%7C%20Quartus-111111.svg)](docs/ARCHITECTURE.md)

**English** | [Tiếng Việt](README.vi.md)

<br />

![Spec2RTL Studio Live 5-Zone Schematic Cockpit](docs/assets/cockpit-overview.png)

</div>

---

## Overview

**Spec2RTL Studio** is an independent multi-agent hardware engineering studio that turns natural-language or PDF specifications into **zero-latch, cycle-accurate SystemVerilog (IEEE 1800-2017) / Verilog-2001 / C++ HLS** verified by real EDA toolchains (**Verilator**, **Icarus Verilog**, **Yosys**, and optional **Intel Quartus II Cyclone II**).

Instead of relying on a single monolithic chat loop that burns tokens guessing at syntax errors, Spec2RTL Studio enforces a deterministic hardware engineering workflow:

- **5-Stage Spec2RTL+ State Machine**: Spec Ingest → Contract & Acyclic Wave DAG → Python Golden Oracle + Bit-Accurate Vectors → Wave-Ordered RTL Synthesis → Adaptive Reflection & 0-Latch Signoff.
- **Code Mode (Programmatic Tool Calling / PTC)**: Collapses multi-turn read/verify/debug loops into sandboxed JavaScript batches (`run_code`), cutting step count by **47–53%** and output tokens by **up to 54%**.
- **System-1 Decision Control Plane v2**: Dynamically allocates compute tiers (`economy_low` → `economy_medium` → `workhorse_high` → `frontier_xhigh`) per agent role and failure streak, preserves prompt-cache monotonicity, and enforces a Hard Abstention Gate when confidence drops below `0.60`.
- **Independent 3-Gate Hardware Closure**: Every module must clear **Gate 1 (Verilator Lint)**, **Gate 2 (Icarus Verilog Cycle Simulation + Auto-TB against Golden Vectors)**, and **Gate 3 (Yosys Synthesis with 0 Inferred Latches)**, plus optional **Yosys Formal Equivalence (`yosys_equiv`)** and **Quartus II Cyclone II Timing/VWF Signoff**.
- **Live 5-Zone Schematic Cockpit**: Real-time SSE web telemetry displaying active wave modules, parcel transitions, gate pips, per-agent cost breakdown, and a read-only file/VCD inspector.

---

## Architecture

```mermaid
flowchart LR
  S["Spec / PDF / Prompt"] --> Z1["Zone 1: Spec Architect<br/>summaries.md + plan.json<br/>+ info_dictionary.json"]
  Z1 --> Z2["Zone 2: Python Golden Oracle<br/>Reference Model +<br/>*_vectors.json"]
  Z2 --> Z3["Zone 3: Wave-Ordered RTL Workhorse<br/>Wave 0 Leaves -> Wave 1 Top<br/>Code Mode (PTC)"]
  Z3 --> Z4["Zone 4: 3-Gate EDA Closure<br/>Verilator Lint · Icarus Sim<br/>Yosys 0-Latch · Quartus VWF"]
  Z4 -->|Pass| Z5["Zone 5: Signoff & PPA Report<br/>.spec2rtl/ppa_report.json"]
  Z4 -->|Fail >= 2x| RA["Reflection Auditor<br/>VCD Delta + 4-State Compare<br/>Choices 1..4"]
  RA -->|"Choice 1: Contract"| Z1
  RA -->|"Choice 2: Upstream Callee"| Z3
  RA -->|"Choice 3: Local RTL"| Z3
  RA -->|"Choice 4: Hard Abstention"| H["Human Escalation Gate"]

  CP["System-1 Decision Control Plane<br/>4 Compute Tiers · Monotonic Escalation<br/>Economy -> Frontier Cascade"] -.-> Z1
  CP -.-> Z2
  CP -.-> Z3
  CP -.-> RA
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the full state machine, 7 role presets, and 11 native EDA tools, [docs/DECISION_CONTROL_PLANE.md](docs/DECISION_CONTROL_PLANE.md) for the control-plane design, and [docs/HARNESS_EVALUATION.md](docs/HARNESS_EVALUATION.md) for the `v1.1.0`–`v1.3.0` SOTA harness engineering audit, Smart Dynamic Timeout engine, and NIST FIPS evaluation.

---

## Verified Benchmark Results

All benchmarks below were executed end-to-end in headless mode against **real WSL EDA tools** and graded by an **independent external Verilog oracle** (which never reads the agent's own testbench or Python script). Every configuration achieved **100% `EXT_ORACLE_PASS`** and **0 inferred latches**.

### 1. 2×2 Ablation + Control Plane v2 (`t1_nand_johnson + t2_sync_fifo`, Economy Pool)

| Configuration | Wall Time | Time Delta vs `m00` | LLM Steps | Output Tokens | Total Tokens | Total Cost (USD) | Cost Delta vs `m00` | Oracle |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| `m00` (`Code=OFF · Dec=OFF`) | 860.24s | baseline | 85 | 35,963 | 1,109,805 | \$0.06508 | baseline | 2/2 PASS |
| `m01` (`Code=OFF · Dec=ON v1`) | 1,015.97s | +18.10% | 107 | 43,363 | 1,448,075 | \$0.07973 | +22.51% | 2/2 PASS |
| `m10` (`Code=ON · Dec=OFF`) | 670.54s | -22.05% | 40 | 32,075 | 641,147 | \$0.03904 | -40.01% | 2/2 PASS |
| `m11 v1` (`Code=ON · Dec=ON v1`) | 838.76s | -2.50% | 53 | 38,729 | 913,202 | \$0.04990 | -23.33% | 2/2 PASS |
| **`m11 v2` (`Code=ON · Control Plane v2`)** | **394.21s** | **-54.17%** | **45** | **16,686** | **669,527** | **\$0.03792** | **-41.74%** | **2/2 PASS** |

> Turning on **Code Mode + Control Plane v2** runs **54.17% faster** than baseline (`41.21%` faster than Code Mode alone) while cutting cost by **41.74%**.

### 2. Complex 5-Module FIPS-197 AES-128 DAG (`t3_aes128_round`, `Code=ON`)

| Configuration | Wall Time | Delta | LLM Steps | Total Tokens | Total Cost (USD) | Cost Delta | Oracle |
|---|---:|---:|---:|---:|---:|---:|---|
| `Decision=OFF` | 558.19s | baseline | 35 | 612,645 | \$0.04482 | baseline | PASS |
| **`Control Plane v2`** | **361.04s** | **-35.32%** | 44 | 783,433 | **\$0.03848** | **-14.14%** | **PASS** |

- **Combined across all 3 benchmark circuits (`t1 + t2 + t3`, `Code=ON`)**: `755.25s` vs `1,228.73s` (**-38.53% faster**) and `$0.07640` vs `$0.08386` (**-8.90% cheaper**), with **100% independent oracle pass rate**.

### 3. Economy-to-Frontier Multi-Model Cascade (`t2_sync_fifo`)

| Strategy | Model Allocation | Wall Time | Steps | Total Cost (USD) | Savings vs Full Frontier | Oracle |
|---|---|---:|---:|---:|---:|---|
| Full Frontier Baseline (`m00`) | 100% Frontier (`gpt-5.6-terra`) | — | — | \$0.66654 | baseline | PASS |
| **Control Plane v2 Cascade** | **70% Economy (`gpt-6-luna low/med`) + 30% Frontier (`gpt-5.6-terra`)** | **256.99s** | **20** | **\$0.20188** | **-69.71%** | **PASS** |

### 4. Clean 2×2 Ablation on Unseen Benchmark — AXI-Stream Skid + CRC-16 (`t4_axis_pkt_crc16`, Harness `v1.1.0`)

| Configuration | Wall Time | Delta | Steps | KV-Cache Hit | Output Tokens | Total Cost (USD) | Cost Delta | Oracle |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| `m00` (`Code=OFF · Dec=OFF`) | 596.49s | baseline | 40 | 65.67% | 28,873 | \$0.03784 | baseline | PASS (0 latches) |
| `m01` (`Code=OFF · Dec=ON v2`) | **349.94s** | **-41.33%** | 52 | 66.39% | **12,870** | \$0.03448 | -8.89% | PASS (0 latches) |
| `m10` (`Code=ON · Dec=OFF`) | 551.03s | -7.62% | **16** | 54.00% | 28,891 | **\$0.02769** | **-26.83%** | PASS (0 latches) |
| **`m11` (`Code=ON · Dec=ON v2 · v1.1.0`)** | **395.96s** | **-33.62%** | **30** | **71.00%** | **18,134** | **\$0.02809** | **-25.77%** | **PASS (0 latches)** |
| **`m11` (`Code=ON · Dec=ON v2 · v1.2.0`)** | **394.46s** | **-33.87%** | **29** | **73.98%** | **19,414** | **\$0.02656** | **-29.81%** | **PASS (0 latches)** |
| **`m11` (`Code=ON · Dec=ON v2 · v1.3.0`)** | **307.17s** | **-48.50%** | **46** | **75.01%** | **15,677** | **\$0.03119** | **-17.57%** | **PASS (0 latches)** |

### 5. Official NIST FIPS Cryptographic Suite (`v1.1.0` → `v1.3.0`, Economy Model `cx/gpt-6-luna` Only)

End-to-end synthesis from official NIST PDF/text specifications (**FIPS 197 AES-128**, **FIPS 198-1 + 180-4 HMAC-SHA-256**, **FIPS 186-5 DSS-ECDSA**) using **10 general-purpose `v1.2.0` correctness fixes + 4 universal `v1.3.0` speedups + Smart Multi-Scenario Dynamic Timeout** (zero benchmark-specific code):

| Standard | `v1.1.0 m00` (Native Baseline) | `v1.1.0 m11` (Before) | `v1.2.0 m11` (10 Fixes) | `v1.3.0 m11` (Universal Speedups + Dynamic Timeout) |
|---|---|---|---|---|
| **AES-128** (FIPS 197) | PASS · 829.76s · 53 steps · \$0.05179 | FAIL · 948.62s · 86 steps · \$0.08925 | PASS · 796.15s · 48 steps · \$0.05197 | **PASS (`completed`) · 755.48s · 54 steps · \$0.05365** (`0` latch, `5,283` cells) |
| **HMAC-SHA-256** (FIPS 198-1) | PASS · 957.68s · 68 steps · \$0.06546 | FAIL · 1,649.63s · 179 steps · \$0.16789 | PASS · 1,147.18s · 40 steps · \$0.05274 | **PASS (`completed`) · 867.38s (`-24.4%`) · 45 steps · \$0.04642** (`0` latch, `1,911` cells) |
| **DSS-ECDSA** (FIPS 186-5) | FAIL (timeout) · 1,800.05s · 147 steps · \$0.14101 | FAIL · 941.48s · 85 steps · \$0.08741 | PASS (`reflection` 1800s) · 53 steps · \$0.08837 | **PASS (`completed`) · 1,387.34s (`-22.9%`) · 57 steps · \$0.08498** (`0` latch, `971` cells, `84.33%` cache) |
| **3-Standard Total** | **2/3 (66.7%)** · 3,587.49s · \$0.25826 | **0/3 (0.0%)** · 3,539.73s · \$0.34455 | **3/3 (2/3 completed)** · 3,743.38s · \$0.19308 | **3/3 (`100%` completed) · 3,010.20s (`-19.6%` vs v1.2, `-16.1%` vs m00) · \$0.18505 (`-28.3%` vs m00)** |

Full raw JSON data and reproduction commands are documented in [docs/BENCHMARKS.md](docs/BENCHMARKS.md), [docs/HARNESS_EVALUATION.md](docs/HARNESS_EVALUATION.md), and [docs/data/](docs/data/).

---

## Quickstart

### Prerequisites

- **Node.js 22+** (tested on Node.js 24)
- **Open-Source EDA Tools**: `verilator`, `iverilog` (`vvp`), `yosys`, `python3` (natively on Linux/macOS or inside WSL on Windows)
- **LLM Provider Credentials**: Configured via your Cordis / DSH profile (`~/.dsh/`) and optional `OPENROUTER_API_KEY` for hybrid external System-1 escalation.

### 1. Clone & Link Runtime

```bash
git clone https://github.com/quanq026/spec2rtl-studio.git
cd spec2rtl-studio

# Links an existing local Cordis/DSH runtime in <1s,
# or automatically clones, patches, and builds .runtime/dsh on a fresh machine:
npm run setup
```

*(Windows users needing WSL EDA tools can install them in one step with `powershell -ExecutionPolicy Bypass -File .\scripts\setup-eda-wsl.ps1`.)*

### Docker & GitHub Container Registry (`ghcr.io`)

Prebuilt Open-EDA images (`Node 24` + `Verilator` + `Icarus Verilog` + `Yosys` + `pytest`, no Quartus required) are built, tested, and published via GitHub Actions to `ghcr.io/quanq026/spec2rtl-studio`:

```bash
cp .env.example .env
docker compose pull && docker compose up -d
docker compose logs -f spec2rtl-studio   # copy the printed http://127.0.0.1:3080/?token=... URL
```

- Run the full in-container test suite: `docker run --rm ghcr.io/quanq026/spec2rtl-studio:latest test`
- Run headless synthesis on a mounted folder: `docker run --rm -v "$(pwd)/work:/workspaces" -e DEEPSEEK_API_KEY ghcr.io/quanq026/spec2rtl-studio:latest headless "Design an 8-bit synchronous FIFO"`
- Expected RAM: `~200–300 MB` idle, `~0.5–1.5 GB` during 3-Gate EDA verification (`mem_limit: 2g` default in `docker-compose.yml`). For optional Altera Quartus II 13.0sp1 Cyclone II `.vwf` signoff, run natively on a host with Quartus installed.

### 2. Launch Web Cockpit

```bash
# Cross-platform CLI
node bin/spec2rtl-studio.mjs web --port 3080 --workspace ./my-hardware-project --code-mode on --decision-model on
```

Or on Windows PowerShell:

```powershell
.\scripts\run-rtl-studio.ps1 -Mode web -Port 3080 -Workspace C:\path\to\project -CodeMode on -DecisionModel on
```

Open `http://127.0.0.1:3080` to use the Chat + Live 5-Zone Schematic Cockpit.

### 3. Headless & Benchmark Modes

```bash
# Inspect resolved Cordis config & model overlays
npm run dump

# List built-in external-oracle benchmarks
npm run benchmark:list

# Run parallel headless benchmarks with Control Plane v2
node scripts/run-benchmark.mjs --cases t1_nand_johnson,t2_sync_fifo --code-mode on --decision-model on --jobs 2
```

---

## CLI & Environment Flags

| CLI Flag | PowerShell Flag | Environment Variable | Values / Default |
|---|---|---|---|
| `--host <ip\|container>` | — | `SPEC2RTL_HOST` | `127.0.0.1` (`container` inside Docker) |
| `--port <n>` | `-Port <n>` | `SPEC2RTL_PORT` | `3080` |
| `--public-url <url>` | — | `SPEC2RTL_PUBLIC_URL` | Advertised HTTP(S) root URL |
| `--trusted-host <host>` | — | `SPEC2RTL_TRUSTED_HOSTS` | Extra Host authorities for proxy |
| `--workspace <dir>` | `-Workspace <dir>` | `SPEC2RTL_WATCH_CWD` | current working directory |
| `--no-open` | `-NoOpen` | — | Suppress auto-opening browser |
| `--no-workspace` | `-NoWorkspace` | — | Chat-only mode (no file/EDA mutation) |
| `--code-mode <v>` | `-CodeMode <v>` | `SPEC2RTL_CODE_MODE` | `on` \| `off` |
| `--decision-model <v>` | `-DecisionModel <v>` | `SPEC2RTL_DECISION_MODEL` | `on` \| `off` |
| `--decision-driver <v>` | `-DecisionDriver <v>` | `SPEC2RTL_DECISION_DRIVER` | `hybrid` \| `openrouter` \| `calibrated-local` |
| `--strict-lockin` | `-StrictDeepSeek` | `SPEC2RTL_STRICT_DEEPSEEK` | Apply `config/strict-lockin.patch.yml` |
| — | — | `SPEC2RTL_ECONOMY_MODEL` | Optional Economy pool model ID |
| — | — | `SPEC2RTL_FRONTIER_MODEL` | Optional Frontier pool model ID |
| — | — | `SPEC2RTL_RUNTIME_DIR` | Custom Cordis / DSH runtime path |

---

## Verification & Tests

Run the full automated verification suite (state machine, DAG validator, VCD forensic comparator, Control Plane v2 tiering, Hard Abstention Gate, real WSL Verilator/Icarus/Yosys/Quartus flows):

```bash
npm test
```

Expected output: **`37/37 tests passing` (`0` failures)**.

---

## Repository Structure

```text
spec2rtl-studio/
├── Dockerfile                       # Multi-stage Open-EDA container image (Node 24 + Verilator/Icarus/Yosys)
├── docker-compose.yml               # Local / VPS deployment using ghcr.io/quanq026/spec2rtl-studio:latest
├── bin/
│   └── spec2rtl-studio.mjs          # Cross-platform CLI launcher
├── config/
│   ├── studio.patch.yml             # Unified Web + Host Cordis bundle & 7 role presets
│   ├── headless.patch.yml           # Headless CI / benchmark Cordis bundle
│   └── strict-lockin.patch.yml      # Optional strict single-provider overlay
├── src/
│   ├── core/                        # State machine, Decision Control Plane, cost tracker, VCD, Quartus, blueprint graph
│   ├── host/                        # Cordis host plugin, 11 EDA/RAG tools, PTC Code Mode, runtime & model resolvers
│   ├── client/                      # Live 5-Zone 20-Block Schematic Cockpit UI (Light & Dark Mode)
│   └── rag/                         # Synthesizable SystemVerilog & Quartus idiom corpus
├── skills/                          # 7 domain skills (spec, SV-2017, Python oracle, verification, debug, PPA/Yosys, Quartus Cyclone II)
├── benchmarks/                      # Reproducible hardware specs & A/B evaluation harnesses
├── docs/                            # Architecture, Benchmarks, Control Plane docs, assets & raw JSON data
├── patches/                         # Minimal upstream UI no-workspace patch
├── scripts/                         # Runtime setup, benchmark runner, PowerShell & WSL EDA helpers
├── tests/                           # 37-test automated verification suite
└── .github/workflows/
    ├── ci.yml                       # Automated Node 24 syntax, manifest & core smoke CI
    └── docker.yml                   # Automated Open-EDA Docker build, 37-test container gate & GHCR publish
```

---

## License & Attribution

Released under the [MIT License](LICENSE) (`Copyright (c) 2026 quanq026`).

Spec2RTL Studio is an independent project built on top of the open-source MIT-licensed **Cordis / DSH** plugin microkernel and open-source EDA tools. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for full attribution.
