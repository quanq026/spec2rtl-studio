# Third-Party Notices

Spec2RTL Studio is an independent open-source project released under the [MIT License](LICENSE).
It integrates with and builds on top of the following third-party open-source projects and tools:

## Runtime Engine

- **DeepSeek Harness / Cordis Plugin Microkernel**
  - Repository: https://github.com/deepseek-ai/deepseek-harness
  - License: MIT License
  - Usage: Spec2RTL Studio runs as an independent plugin package on top of the open-source Cordis / DSH agent runtime (linked locally or bootstrapped into `.runtime/dsh` via `npm run setup`). Spec2RTL Studio is not affiliated with or endorsed by DeepSeek.

## Open-Source EDA Toolchain (External Binaries)

Spec2RTL Studio invokes locally installed (or WSL-installed) EDA tools via subprocesses and does not redistribute their binaries:

- **Verilator** — Fast SystemVerilog lint and simulator (LGPL-3.0 / Artistic-2.0) — https://verilator.org
- **Icarus Verilog (`iverilog` / `vvp`)** — IEEE 1364 / SystemVerilog simulator (GPL-2.0) — https://steveicarus.github.io/iverilog/
- **Yosys** — Open-source RTL synthesis suite (ISC License) — https://yosyshq.net/yosys/
- **Intel / Altera Quartus II (Optional)** — External FPGA synthesis and timing toolchain invoked only when the user explicitly selects the `quartus_cyclone2` target flow.

## Research Inspiration

- **Spec2RTL-Agent** — Multi-stage Spec-to-RTL decomposition, golden Python modeling, and adaptive reflection concepts.
- **System-1 / System-2 Agent Routing** — Fast sub-second decision routing paired with monotonic compute escalation and hard abstention gates.
