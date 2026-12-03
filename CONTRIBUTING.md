# Contributing to Spec2RTL Studio

Contributions, hardware benchmarks, EDA adapters, and bug fixes are welcome.

## Development Setup

```bash
git clone https://github.com/quanq026/spec2rtl-studio.git
cd spec2rtl-studio

# Link to an existing Cordis/DSH runtime or bootstrap .runtime/dsh automatically
npm run setup

# Run the automated test suite (32 tests)
npm test
```

If you are on Windows and need the open-source EDA toolchain (`verilator`, `iverilog`, `yosys`, `python3`) inside WSL:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\setup-eda-wsl.ps1
```

## Project Layout

- `bin/` — Cross-platform Node.js CLI entrypoint (`spec2rtl-studio.mjs`).
- `config/` — Cordis / DSH bundle overlays (`studio.patch.yml`, `headless.patch.yml`, `strict-lockin.patch.yml`).
- `src/core/` — Framework-agnostic state machine, System-1 Decision Control Plane, cost tracker, VCD analyzer, Quartus generator, and 5-zone schematic graph builder.
- `src/host/` — Cordis host plugin, 11 EDA/RAG/Verification tools, Code Mode (PTC) wrappers, runtime resolver, and model-overlay expander.
- `src/client/` — Live 5-Zone 20-Block Schematic Cockpit UI (`client.js`).
- `src/rag/` — Synthesizable SystemVerilog / Quartus idiom retrieval corpus.
- `skills/` — 7 specialist hardware engineering skills (`rtl-spec-decomposition`, `python-bit-accurate-oracle`, `synthesizable-sv-2017`, `verilog-rtl-verification`, `waveform-root-cause-debug`, `ppa-and-yosys-signoff`, `quartus-cyclone2-13sp1`).
- `benchmarks/` — Reproducible RTL benchmark specifications and evaluation harnesses.
- `patches/` — Minimal upstream runtime patch (`runtime-ui-no-workspace.patch`).
- `tests/` — Automated Node test runner suite (`tests/spec2rtl-studio.test.mjs`).

## Verification Before Opening a Pull Request

1. Ensure `npm test` passes completely (`0` failures).
2. Verify `npm run dump` exits cleanly with `0` errors when changing `config/*.patch.yml` or `src/host/model-patch.mjs`.
3. Never commit API keys, credentials, local `.runtime/` artifacts, `.spec2rtl/` scratch directories, or proprietary tool binaries.
4. Keep commits focused using Conventional Commits (`feat:`, `fix:`, `docs:`, `test:`, `refactor:`).
