---
name: verilog-rtl-verification
description: Core synthesizable Verilog/SystemVerilog hygiene, Verilator/Icarus/Yosys zero-latch rules, structural gate-level vs behavioral fidelity, and exhaustive test vector generation.
---

# Verilog / SystemVerilog RTL & Verification Rules

## 1. Assignment & Block Discipline (Never Mix)
- **Sequential logic (`always @(posedge clk ...)` / `always_ff`):** ALWAYS use **non-blocking `<=`** assignments.
- **Combinational logic (`always @(*)` / `always_comb`):** ALWAYS use **blocking `=`** assignments and assign **safe default values at the top** of the block (plus `default:` in every `case`) so Yosys/Quartus infers **`0` latches**.
- Never drive the same register/signal from two separate `always` blocks or mix blocking and non-blocking inside the same block.
- Keep bit widths explicitly sized (`4'd0`, `{W{1'b0}}`) on arithmetic, comparisons, and constants to avoid `%Warning-WIDTHTRUNC` / `WIDTHEXPAND`.
- Never place `#delay` inside synthesizable `rtl/*` modules (`%Error-STMTDLY`).

## 2. Lint Scope Hygiene
- Pass **ONLY** synthesizable design files (`rtl/*.v`, `rtl/*.sv`) to `rtl_lint` — **NEVER** pass `tb/tb_*.sv` into `rtl_lint` (Verilator synthesis lint rejects `#delay`, `$dumpfile`, `$fatal`, and `TIMESCALEMOD` in testbenches).
- Run `tb/tb_*.sv` together with `rtl/*.v` in `rtl_sim` (`iverilog -g2012` + `vvp`).

## 3. Structural Gate-Level Modules (`NAND`/`NOR`)
- Whenever a spec asks for basic logic gates (`NAND`/`NOR` latches or flip-flops), you **MUST** write pure structural gate instantiations (`wire` + `nand`/`nor`/`not` gates) — behavioral `always @(posedge clk)` or `reg` declarations are rejected by the **Gate-Level Structural Guard**.
- Wrap intentional cross-coupled latch/FF feedback loops with `/* verilator lint_off UNOPTFLAT */` and `/* verilator lint_off UNOPT */` (`/* verilator lint_on ... */` at EOF), and annotate Cyclone II internal feedback wires with `/* synthesis keep */`.

## 4. X-Safe Testbenches & Exhaustive Input Coverage
- In testbenches for gate-level flip-flops/latches without async reset, initialize `clk = 1'b0;` with initial data inputs and wait `#2;` **before** driving the first rising clock edge so cross-coupled feedback leaves `X` deterministically.
- Whenever the prompt requests *"mô phỏng tất cả các giá trị có thể của input"* ("all possible input values"), export **every** $2^B$ non-clock binary input tuple in `.spec2rtl/golden/<mod>_vectors.json` directly from Python (starting with `reset=1` or `we=1` write-init cycles and wrapping data `[1..max, 0]` for 100% toggle coverage). Partial sample vectors are rejected by the **Exhaustive Input Gate**.
