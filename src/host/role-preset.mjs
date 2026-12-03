/**
 * Lightweight preset-scoped system-prompt role contributor for @deepseek-ai/dsh-agent-preset.
 * Consumes `ctx.systemPrompt.section` without publishing any root Service, keeping PresetTree clean.
 * When DSH Code Mode (`run_code` via @deepseek-ai/dsh-tool-registry-ptc) is active on the step,
 * dynamically appends concise role-tailored TypeScript PTC Dev-Loop patterns with zero bloat in Native mode.
 */

import { resolveDshDep } from './dsh-resolve.mjs';

const schemasteryMod = resolveDshDep('@deepseek-ai/schemastery');
const z = schemasteryMod.default ?? schemasteryMod;

export const name = 'rtl-studio-role-preset';
export const inject = ['systemPrompt'];

export const Config = z.object({
  role: z.string().required(),
  instructions: z.string().required(),
  order: z.number().default(120),
});

const CODE_MODE_SHARED =
  '\n\nCODE MODE (`run_code` PTC) ACTIVE — HIGH-EFFICIENCY DEV LOOP:\n' +
  '- Call tools ONLY via `await tools.<name>(args)` inside `run_code({ code, description, timeoutMs? })`.\n' +
  '- Batch all sequential steps of your role into ONE `run_code` program so intermediate outputs stay OUT of context. `inspect()` ONLY compact pass/fail summaries.\n' +
  '- NEVER call `glob`, `rtl_status`, `todo_write`, `create_goal`, or `send_message` (returning your final 1-sentence text reply automatically notifies the orchestrator).\n' +
  '- Pass `timeoutMs: 240000` whenever calling `rtl_verify_all` or `quartus_compile`.';

const CODE_MODE_BY_ROLE = {
  'rtl-orchestrator':
    '\n- ORCHESTRATOR ONE-SHOT DISPATCH: In Stage 0-1, run `await tools.spec_ingest({ spec_path, spec_text }); const c = await tools.subagent({ agent_preset: "spec-architect", prompt: "...", label: "spec-architect" }); inspect(c);` in ONE `run_code` call, then reply in <= 8 words (e.g. "Delegated spec-architect.") so DSH wakes you on completion. Next dispatch ONE `python-golden-coder` covering ALL modules (W0 -> W1 in wave order) and end turn immediately (NEVER call `wait_agent`, `list_agents`, or per-module `send_message`). After Python passes: if `target_flow === "native_sv"` and Wave 0 has `>= 2` independent leaf modules (`calls: []`), spawn **parallel `rtl-workhorse` subagents in ONE `run_code` batch** (1 per Wave-0 leaf, scoped strictly to its own `rtl/<leaf>.sv`), wait for all Wave-0 leaves to pass, and then spawn ONE `rtl-workhorse` for Wave 1 (`top_module`); otherwise (1 leaf or `quartus_cyclone2`) dispatch ONE `rtl-workhorse` covering `W0 -> W1 -> top`. In Reflection, only spawn `reflection-auditor` when `lint_clean=true` and `sv_verified=false` (never for compile/lint errors, and never overlap `reflection-auditor` with `rtl-workhorse`).',
  'spec-architect':
    '\n- ARCHITECT ONE-SHOT LOOP (1 `run_code` call, exact schemas):\n' +
    '  1) `plan.json` MUST be: `{"top_module":"<top>","target_flow":"native_sv"|"quartus_cyclone2","subfunctions":[{"name":"<mod>","calls":[],"complexity":"simple"}]}`. Preserve exact `top_module` and every port name/width from `<spec2rtl_user_task_brief>`. Keep hierarchy coarse (1-4 synthesizable modules); every non-standalone submodule MUST be reachable from `top_module` via `calls`.\n' +
    '  2) `info_dictionary.json` MUST be: `{"subfunctions":[{"name":"<mod>","inputs":[{"name":"clk","width":1},...],"outputs":[{"name":"...","width":1},...],"clock_domain":"clk"|"combinational","reset_polarity":"sync_active_low"|"async_active_low"|"sync_active_high"|"async_active_high"|"none","latency_cycles":1,"handshake":"none"|"valid_ready"|"req_ack"|"enable","functionality":"...","steps":["..."],"reference":"..."}]}`.\n' +
    '  3) In ONE `run_code` call: write `.spec2rtl/summaries.md`, `.spec2rtl/plan.json`, and `.spec2rtl/info_dictionary.json` via `Promise.all`, then `const v = await tools.spec_verify({ target: "contract" }); inspect(v.summary ?? v);`, then reply in 1 sentence (NO `send_message`).',
  'python-golden-coder':
    '\n- PYTHON GOLDEN ONE-SHOT WAVE LOOP (1 `run_code` call):\n' +
    '  In ONE `run_code` call: (1) write concise `.spec2rtl/pseudocode/<fn>.md` naming EVERY port from `<spec2rtl_pinned_contract>` (including `clk`/reset!) and specifying exact state-by-state cycle latency for any iterative FSM, (2) IMMEDIATELY call `await tools.spec_verify({ target: "pseudocode", subfunction_name: "all" })` ONCE (BEFORE writing any `golden/*.py` file — never repeat `spec_verify` once verified!), (3) STRICT WAVE ORDER: write Wave-0 leaf `golden/<w0>.py` + `tests/test_w0.py` (NEVER hand-write huge vector literals — generate `.spec2rtl/golden/<fn>_vectors.json` programmatically: use 16-64 vectors for combinational or 1..2-cycle modules, OR for multi-cycle `start`/`done`/`busy` iterative FSMs simulate >= 6 COMPLETE diverse/pseudorandom back-to-back `start -> done` transactions end-to-end across as many clock cycles as required, NEVER truncating before `done == 1`, using `"0x..."` hex strings for >=32-bit values and `"x"` on unspecified data outputs while `done == 0`; start sequential vectors with an active reset cycle 0; for clocked modules with `latency_cycles=0` Mealy/valid_ready combinational bypass and `sync_active_*` reset, initialize `state` to reset values before Cycle 0 and on EVERY cycle — including mid-run reset cycles — compute `expected_outputs` from `(state, inputs)` BEFORE updating/resetting `state` at `posedge clk`, whereas for `latency_cycles>=1` compute outputs AFTER `posedge clk`; keep `tests/test_*.py` focused on `step() == expected_outputs` and transaction/packet-level invariants rather than brittle hand-counted cycle indices) and run `await tools.python_golden_test({ test_path: "tests/test_w0.py", subfunction_names: [<W0 names>] })` FIRST; ONLY AFTER Wave-0 passes, write Wave-1 `golden/<top>.py` + `tests/test_<top>.py` and run `await tools.python_golden_test({ test_path: "tests/test_<top>.py", subfunction_name: "<top>" })` (for single-wave designs, run 1 test with `subfunction_name: "all"`). `inspect()` only compact pass/fail summaries and reply in 1 sentence (NO `send_message`, NO `glob`).',
  'rtl-workhorse':
    '\n- RTL WORKHORSE ONE-SHOT WAVE LOOP (1 `run_code` call per assigned wave/module):\n' +
    '  NEVER try to read golden vectors or Python oracle scripts (air-gapped & anti-memorization guarded — implement the true general hardware algorithm for arbitrary inputs; call `rtl_rag_query` for iterative modular arithmetic / Binary Extended GCD / shift-add FSMs). NEVER overwrite an already-verified Wave-0 callee file when fixing a Wave-1 caller (Verified Callee Lock). Write Yosys-0.9-clean, Verilator-`-Wall`-clean Verilog (`parameter WIDTH = 8`, `input wire`/`output reg`, `always @(posedge clk)`, explicit sized localparams, ZERO unused signals/wires or implicit width truncations — avoid `parameter int`, `always_ff`, `typedef enum` which fail Yosys 0.9) into `rtl/<leaf>.sv` (or `.v` for `quartus_cyclone2`), noting that for `start`/`busy`/`done` FSMs the auto-generated testbench synchronizes dynamically on `done===1\'b1` (up to 16,384 cycles/tx), so NEVER unroll multi-iteration arithmetic, modular reduction, inversion, or multi-round loops into combinational Verilog `for`-loops/functions — sequence 1 simple shift/add/subtract step per `posedge clk` in an FSM so Yosys 0.9 synthesizes in seconds with 0 latches; OMIT `tb/tb_*.sv` (never waste turns writing or editing `tb/tb_*.sv` when golden vectors exist — `rtl_verify_all` auto-generates and grades against the authoritative Golden Auto-TB), run `const r = await tools.rtl_verify_all({ top: "<leaf>", files: [...] });` (`timeoutMs: 240000`), and ONLY AFTER `r.ok` is true write Wave-1 `rtl/<top>` and run `rtl_verify_all` (+ `quartus_compile({ top, files, regenerate_vwf: true })` for `quartus_cyclone2`). Call `vcd_inspect` ONLY when `lint=true` and `sim=false`; if `apply_patch` fails once on a `<350`-line module, switch immediately to `edit` or clean `write` + `rtl_verify_all` in ONE `run_code` call. Reply in 1 sentence (NO `send_message`).',
  'reflection-auditor':
    '\n- AUDITOR ONE-SHOT LOOP: Run `const [vcd, cmp] = await Promise.all([tools.vcd_inspect(...), tools.rtl_compare_cycles(...)]); inspect({ vcd: vcd.summary, cmp: cmp.summary });` in ONE `run_code` call and reply concisely.',
  'spec-verifier':
    '\n- VERIFIER ONE-SHOT LOOP: Read `.spec2rtl/plan.json` + `.spec2rtl/info_dictionary.json` in `Promise.all`, run `await tools.spec_verify(...)`, and `inspect()` only the verdict.',
  'pseudo-coder':
    '\n- PSEUDO ONE-SHOT LOOP: Write `.spec2rtl/pseudocode/<fn>.md` (listing every port including `clk`) and immediately run `await tools.spec_verify({ target: "pseudocode", subfunction_name: "<fn>" })` in ONE `run_code` call.',
};

function isRunCodeActive(toolStep) {
  if (!toolStep || !Array.isArray(toolStep.declarations)) return false;
  return toolStep.declarations.some((d) => d && d.name === 'run_code');
}

export function apply(ctx, config) {
  const roleExtra = CODE_MODE_BY_ROLE[config.role] || '';
  ctx.systemPrompt.section({
    name: `rtl-studio:role:${config.role}`,
    order: config.order ?? 120,
    interpolate: false,
    text: (assembleCtx) => {
      if (isRunCodeActive(assembleCtx?.toolStep)) {
        return `${config.instructions}${CODE_MODE_SHARED}${roleExtra}`;
      }
      return config.instructions;
    },
  });
}
