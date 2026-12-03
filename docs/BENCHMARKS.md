# Benchmarks & Empirical Evaluation

Spec2RTL Studio ships with an automated closed-loop benchmark harness (`scripts/run-benchmark.mjs`) that evaluates full Spec-to-RTL runs against **real EDA toolchains** and an **independent external Verilog oracle**.

## Evaluation Protocol

1. **Zero Oracle Leakage**: Each benchmark case runs in an isolated temporary workspace with a fresh `.spec2rtl/` directory and isolated global lessons file.
2. **Independent External Oracle**: After the agent finishes, `scripts/run-benchmark.mjs` compiles only the agent's generated `rtl/*.sv` / `rtl/*.v` files against a hidden reference Verilog testbench (`tb_ext_oracle.sv`) using `iverilog` + `vvp` and checks Yosys synthesis for **0 inferred latches**. It never trusts the agent's self-generated testbench.
3. **Real Token & USD Accounting**: Every LLM step and every Control Plane call is recorded in `.spec2rtl/cost_log.jsonl` using verified rate cards (`src/core/cost-tracker.mjs`), separating execution-agent spend from `control-plane` overhead.

---

## Benchmark Suite (`npm run benchmark:list`)

| Case ID | Circuit | Modules / Waves | Key Challenges |
|---|---|---|---|
| `t1_nand_johnson` | Structural 6-NAND DFF + 3-bit Johnson Counter | 2 modules (Wave 0 → Wave 1) | Gate-level `nand` structural primitives, Cyclone II compatibility, async reset & wrap sequence |
| `t2_sync_fifo` | Parameterized 8-bit × 16 Synchronous FIFO | 1 sequential module | Pointer wrap-around, full/empty edge flags, simultaneous read+write bypass |
| `t3_aes128_round` | NIST FIPS-197 AES-128 Standard Cipher Round | 5 modules (4 Wave 0 leaves → Wave 1 top) | 128-bit column-major state matrix, S-Box LUT, ShiftRows, GF(2⁸) MixColumns, AddRoundKey |
| `t4_axis_pkt_crc16` | AXI-Stream Zero-Bubble Skid Buffer & CRC-16-CCITT Frame Checker | 3 modules (2 Wave 0 leaves → Wave 1 top) | Combinational-bypass `valid/ready` backpressure (Mealy `latency_cycles=0`), mid-packet & `m_last` multi-cycle stalls, running CRC-16 (`0x1021`) |

---

## Empirical Results

### 1. 2×2 Feature Ablation + Control Plane v2 (`t1_nand_johnson + t2_sync_fifo`)

Raw telemetry: [docs/data/ablation_2x2_summary.json](data/ablation_2x2_summary.json) and [docs/data/control_plane_eval_summary.json](data/control_plane_eval_summary.json).

| Matrix Cell | Code Mode | Decision | Wall Time | Delta vs `m00` | Steps | Output Tokens | Total Tokens | Cost (USD) | Cost Delta vs `m00` | Oracle |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---|
| `m00` | OFF | OFF | 860.24s | 0.00% | 85 | 35,963 | 1,109,805 | \$0.06508 | 0.00% | 2/2 PASS |
| `m01` | OFF | ON (v1) | 1,015.97s | +18.10% | 107 | 43,363 | 1,448,075 | \$0.07973 | +22.51% | 2/2 PASS |
| `m10` | ON | OFF | 670.54s | -22.05% | 40 | 32,075 | 641,147 | \$0.03904 | -40.01% | 2/2 PASS |
| `m11 v1` | ON | ON (v1) | 838.76s | -2.50% | 53 | 38,729 | 913,202 | \$0.04990 | -23.33% | 2/2 PASS |
| **`m11 v2`** | **ON** | **Control Plane v2** | **394.21s** | **-54.17%** | **45** | **16,686** | **669,527** | **\$0.03792** | **-41.74%** | **2/2 PASS** |

### 2. Five-Module AES-128 DAG (`t3_aes128_round`, `Code=ON`)

| Mode | Wall Time | Delta | Steps | Live Control-Plane Calls | Total Tokens | Cost (USD) | Cost Delta | Oracle |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| `Decision=OFF` | 558.19s | 0.00% | 35 | 0 | 612,645 | \$0.04482 | 0.00% | PASS |
| **`Control Plane v2`** | **361.04s** | **-35.32%** | 44 | 6 (\$0.000209) | 783,433 | **\$0.03848** | **-14.14%** | **PASS** |

### 3. Combined 3-Circuit Totals (`t1 + t2 + t3`, `Code=ON`)

- **Wall-Clock Time**: `755.25s` vs `1,228.73s` (**-38.53% faster**)
- **Total Spend**: `$0.07640` vs `$0.08386` (**-8.90% cheaper**)
- **Accuracy**: **3/3 (100%)** independent external Verilog oracle pass + **0 inferred latches**.

### 4. Multi-Model Economy-to-Frontier Cascade (`t2_sync_fifo`)

Pairing an Economy pool (`cx/gpt-6-luna(low|medium)`) for orchestration and routine scaffolding with a Frontier pool (`cx/gpt-5.6-terra`) strictly for RTL synthesis & reflection:

- **Step Mix**: `9` steps `luna(low)` + `5` steps `luna(medium)` + `6` steps `gpt-5.6-terra` (**70% Economy / 30% Frontier**, `0%` Frontier on orchestrator)
- **Wall Time**: `256.99s` (`20` steps)
- **Total Cost**: `$0.20188` vs `$0.66654` full Frontier baseline (**-69.71% cost reduction**)
- **Result**: `EXT_ORACLE_PASS` (0 latches)

### 5. Complete Clean 2×2 Ablation on Unseen Benchmark (`t4_axis_pkt_crc16`, Harness `v1.1.0`)

Fresh apples-to-apples 4-case matrix on the unseen 3-module **AXI-Stream Zero-Bubble Skid Buffer + CRC-16-CCITT Frame Checker** (zero reused prior numbers). Raw telemetry: [docs/data/clean_t4_axis_crc16_summary.json](data/clean_t4_axis_crc16_summary.json); full analysis: [docs/HARNESS_EVALUATION.md](HARNESS_EVALUATION.md).

| Configuration | Code Mode | Decision | Wall Time | Time Delta | Steps | KV-Cache Hit | Output Tokens | Total Tokens | Liquid Spend | Total Cost (USD) | Cost Delta | Oracle |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| `m00` (Baseline) | OFF | OFF | 596.49s | baseline | 40 | 65.67% | 28,873 | 601,135 | \$0.000000 | \$0.03784 | baseline | **PASS (0 latches)** |
| `m01` (Decision Only) | OFF | ON (v2) | **349.94s** | **-41.33%** | 52 | 66.39% | **12,870** | 708,263 | \$0.000055 | \$0.03448 | -8.89% | **PASS (0 latches)** |
| `m10` (Code Mode Only) | ON | OFF | 551.03s | -7.62% | **16** | 54.00% | 28,891 | **286,528** | \$0.000000 | **\$0.02769** | **-26.83%** | **PASS (0 latches)** |
| **`m11` (Full Stack `v1.1.0`)** | **ON** | **ON (v2)** | **395.96s** | **-33.62%** | **30** | **71.00%** | **18,134** | **540,236** | **\$0.000174** | **\$0.02809** | **-25.77%** | **PASS (0 latches)** |

---

## Reproducing Benchmarks

```bash
# 1. Run parallel ablation on t1 & t2
node scripts/run-benchmark.mjs --cases t1_nand_johnson,t2_sync_fifo --code-mode on --decision-model on --jobs 2

# 2. Run 5-module AES-128 DAG
node scripts/run-benchmark.mjs --cases t3_aes128_round --code-mode on --decision-model on

# 3. Run unseen 3-module AXI-Stream Skid + CRC-16 benchmark (Harness v1.1.0)
node scripts/run-benchmark.mjs --cases t4_axis_pkt_crc16 --code-mode on --decision-model on

# 4. Run Multi-Model Cascade evaluation
node scripts/run-benchmark.mjs --cases t2_sync_fifo --code-mode on --decision-model on \
  --economy-model "cx/gpt-6-luna(low)" --frontier-model "cx/gpt-5.6-terra"
```
