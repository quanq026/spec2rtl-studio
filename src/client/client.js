/**
 * Spec2RTL Studio — Precision Schematic Workflow UI (`spec2rtl-studio/client`).
 *
 * Crafted after Leonxlnx/taste-skill engineering & visual principles:
 *   - 90-95% neutral near-black ink palette + single cobalt accent (#1a4be0) for live pulse/selection
 *   - Compact 216x92 schematic node cards with tabular-nums metrics & monochrome gate pips
 *   - Orthogonal rounded-elbow bus wires (pElbow) + non-overlapping asymmetric runway parcel pills
 *   - 3.4s staggered SVG gradient comet ripple, destination .is-hit ring, and 32px .loop-pause toggle
 *   - Unified architectural top strip, flat-row 2-level Inspector drawer, and ResizeObserver auto-fit
 */

window.__ModuleLoader__.load({
  id: 'spec2rtl-studio',
  meta() {
    return {
      stylesheets: {
        'rtl-studio.css': {
          text: () => `
            .rtl-nav-jump {
              display: inline-flex; align-items: center; gap: 6px;
              height: 28px; padding: 0 10px;
              border-radius: var(--dsw-radius-sm, 6px);
              border: 1px solid var(--dsw-alias-border-l2, color-mix(in oklab, var(--dsw-alias-label-primary, #141413) 12%, transparent));
              background: var(--dsw-alias-bg-layer-1, var(--dsw-alias-bg-base, #fff));
              color: var(--dsw-alias-label-primary, #141413);
              font: inherit; font-size: 12px; font-weight: 500; line-height: 1.3;
              cursor: pointer; white-space: nowrap;
              transition: background-color 150ms cubic-bezier(.2, .8, .2, 1), transform 90ms cubic-bezier(.2, .8, .2, 1);
            }
            .rtl-nav-jump:hover { background: var(--dsw-alias-interactive-bg-hover); }
            .rtl-nav-jump:active { transform: scale(0.985); }

            .rtl-wf-page {
              --u-bg: var(--dsw-alias-bg-base, #ffffff);
              --u-ground: var(--dsw-alias-bg-layer-1, #f5f5f4);
              --u-ink: var(--dsw-alias-label-primary, #141413);
              --u-muted: var(--dsw-alias-label-secondary, #6b6b68);
              --u-soft: var(--dsw-alias-label-tertiary, #94948f);
              --u-accent: #1a4be0;
              --u-accent-ink: #ffffff;
              --u-danger: #d92d20;
              --u-line: color-mix(in oklab, var(--u-ink) 9%, transparent);
              --u-border: color-mix(in oklab, var(--u-ink) 12%, transparent);
              --u-border-strong: color-mix(in oklab, var(--u-ink) 22%, transparent);
              --u-wire: color-mix(in oklab, var(--u-ink) 18%, transparent);
              --u-wire-faint: color-mix(in oklab, var(--u-ink) 10%, transparent);
              --u-dot: color-mix(in oklab, var(--u-ink) 15%, transparent);
              --u-fill: color-mix(in oklab, var(--u-ink) 3.5%, var(--u-bg));
              --u-fill-2: color-mix(in oklab, var(--u-ink) 7%, var(--u-bg));
              --u-tint: color-mix(in oklab, var(--u-accent) 11%, var(--u-bg));
              --u-shadow: 0 1px 2px rgb(0 0 0 / .05), 0 8px 18px -12px rgb(0 0 0 / .20);
              --u-ease: cubic-bezier(.2, .8, .2, 1);
              --u-mono: var(--ds-font-family-code, ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace);

              display: flex; flex-direction: column; height: 100%; width: 100%; min-width: 0;
              background: var(--u-bg); color: var(--u-ink);
              font-family: var(--dsh-font-family-text, "Inter", "Segoe UI", system-ui, -apple-system, sans-serif);
              font-feature-settings: "tnum" 1, "cv11" 1;
              -webkit-font-smoothing: antialiased;
              letter-spacing: -0.005em;
              overflow: hidden;
            }
            body[data-ds-dark-theme] .rtl-wf-page {
              color-scheme: dark;
              --u-bg: var(--dsw-alias-bg-layer-1, #232324);
              --u-ground: var(--dsw-alias-bg-base, #151517);
              --u-accent: #6ea8fe;
              --u-danger: var(--dsw-alias-state-error-primary, #f25a5a);
              --u-line: rgba(255, 255, 255, 0.08);
              --u-border: rgba(255, 255, 255, 0.14);
              --u-border-strong: rgba(255, 255, 255, 0.26);
              --u-wire: rgba(255, 255, 255, 0.24);
              --u-wire-faint: rgba(255, 255, 255, 0.12);
              --u-dot: rgba(255, 255, 255, 0.16);
              --u-shadow: 0 1px 2px rgb(0 0 0 / 0.45), 0 10px 24px -12px rgb(0 0 0 / 0.65);
            }
            .rtl-wf-page *, .rtl-wf-page *::before, .rtl-wf-page *::after { box-sizing: border-box; }

            /* Two-band architectural header + connected 5-stage rail */
            .rtl-wf-topbar {
              flex: none; height: 42px; padding: 0 16px;
              display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: nowrap;
              background: var(--u-bg);
              border-bottom: 1px solid var(--u-line);
            }
            .rtl-wf-bar-left { display: flex; align-items: center; gap: 10px; flex: none; min-width: 0; }
            .rtl-wf-title { margin: 0; font-size: 14px; font-weight: 600; line-height: 1.25; color: var(--u-ink); white-space: nowrap; }
            .rtl-wf-select {
              height: 28px; padding: 0 8px; max-width: 196px;
              border-radius: 6px; border: 1px solid var(--u-border);
              background: var(--u-bg); color: var(--u-ink);
              font: inherit; font-size: 12px; line-height: 1.2; outline: none; cursor: pointer;
              transition: background-color 150ms var(--u-ease), border-color 150ms var(--u-ease);
            }
            .rtl-wf-select:hover { background: var(--u-fill); border-color: var(--u-border-strong); }

            /* 5-Stage connected pipeline rail */
            .rtl-stage-strip {
              flex: none; min-height: 34px; padding: 5px 16px;
              display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: nowrap;
              background: var(--u-bg);
              border-bottom: 1px solid var(--u-line);
            }
            .rtl-stage-pills {
              flex: 1 1 auto; min-width: 0; display: flex; align-items: center; gap: 3px; flex-wrap: wrap;
            }
            .rtl-stage-link { width: 8px; height: 1px; background: var(--u-wire); flex: none; }
            .rtl-stage-pill {
              display: inline-flex; align-items: center; gap: 5px;
              height: 24px; padding: 0 8px 0 5px; border-radius: 999px;
              border: 1px solid var(--u-border); background: var(--u-bg); color: var(--u-muted);
              font: inherit; font-size: 11px; font-weight: 500; line-height: 1;
              cursor: pointer; white-space: nowrap; flex: none;
              transition: background-color 150ms var(--u-ease), border-color 150ms var(--u-ease), color 150ms var(--u-ease), transform 90ms var(--u-ease);
            }
            .rtl-stage-pill:hover { background: var(--u-fill); border-color: var(--u-border-strong); color: var(--u-ink); transform: translateY(-0.5px); }
            .rtl-stage-pill:active { transform: translateY(0.5px) scale(0.985); }
            .rtl-stage-pill.done { color: var(--u-ink); background: var(--u-fill); }
            .rtl-stage-pill.running { border-color: color-mix(in oklab, var(--u-accent) 45%, var(--u-border)); color: var(--u-ink); background: var(--u-tint); }
            .rtl-stage-pill.error { border-color: color-mix(in oklab, var(--u-danger) 48%, var(--u-border)); color: var(--u-danger); }
            .rtl-stage-pill.standby { color: var(--u-soft); }
            .rtl-stage-pill.is-sel { border-color: var(--u-ink); box-shadow: 0 0 0 1px var(--u-ink); }

            .rtl-st-ring {
              position: relative; width: 13px; height: 13px; border-radius: 50%; flex: none;
              display: grid; place-items: center;
              box-shadow: inset 0 0 0 1.25px color-mix(in oklab, var(--u-ink) 26%, transparent);
              color: var(--u-bg);
            }
            .rtl-st-ring.done { background: var(--u-ink); box-shadow: none; }
            .rtl-st-ring.running {
              box-shadow: none;
              border: 1.5px solid color-mix(in oklab, var(--u-accent) 26%, transparent);
              border-top-color: var(--u-accent);
              animation: rtl-spin 800ms linear infinite;
            }
            .rtl-st-ring.error { background: var(--u-danger); box-shadow: none; color: #fff; }
            .rtl-st-ring.standby { box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--u-ink) 18%, transparent); }

            .rtl-overall-bar-wrap {
              display: inline-flex; align-items: center; gap: 6px; flex: none; margin-left: auto;
            }
            .rtl-overall-track { width: 56px; height: 4px; border-radius: 999px; background: var(--u-fill-2); overflow: hidden; }
            .rtl-overall-fill { height: 100%; border-radius: 999px; background: var(--u-ink); transition: width 240ms var(--u-ease); }
            .rtl-overall-fill.running { background: var(--u-accent); }
            .rtl-overall-pct {
              font-family: var(--u-mono); font-size: 11.5px; font-weight: 600;
              color: var(--u-ink); min-width: 32px; text-align: right;
            }

            .rtl-wf-controls { display: flex; align-items: center; gap: 6px; flex: none; flex-wrap: nowrap; }
            .rtl-btn {
              display: inline-flex; align-items: center; justify-content: center; gap: 5px;
              height: 28px; padding: 0 10px; border-radius: 6px;
              border: 1px solid var(--u-border); background: var(--u-bg); color: var(--u-ink);
              font: inherit; font-size: 12px; font-weight: 500; line-height: 1; cursor: pointer; white-space: nowrap;
              transition: background-color 150ms var(--u-ease), border-color 150ms var(--u-ease), color 150ms var(--u-ease), transform 90ms var(--u-ease);
            }
            .rtl-btn:hover { background: var(--u-fill-2); border-color: var(--u-border-strong); transform: translateY(-0.5px); }
            .rtl-btn:active { transform: translateY(0.5px) scale(0.985); background: var(--u-fill-2); }
            .rtl-btn.is-active {
              background: var(--u-tint); color: var(--u-accent);
              border-color: color-mix(in oklab, var(--u-accent) 38%, var(--u-border));
            }
            .rtl-btn:focus-visible, .rtl-stage-pill:focus-visible, .rtl-wf-edge-pill:focus-visible, .rtl-wf-node:focus-visible {
              outline: 2px solid var(--u-accent); outline-offset: 2px;
            }

            .rtl-wf-zoom-pill {
              display: inline-flex; align-items: center; height: 28px;
              border-radius: 6px; border: 1px solid var(--u-border); overflow: hidden; background: var(--u-bg);
            }
            .rtl-wf-zoom-btn {
              height: 100%; min-width: 26px; padding: 0 7px; border: none; background: transparent;
              color: var(--u-ink); font: inherit; font-size: 12px; line-height: 1; cursor: pointer;
              transition: background-color 140ms var(--u-ease);
            }
            .rtl-wf-zoom-btn:hover { background: var(--u-fill-2); }
            .rtl-wf-zoom-val {
              padding: 0 6px; font-family: var(--u-mono); font-size: 11px; color: var(--u-muted);
              min-width: 36px; text-align: center; border-inline: 1px solid var(--u-line); line-height: 26px;
            }

            /* Main split + Drawing-board diagram surface */
            .rtl-wf-body { flex: 1; min-height: 0; display: flex; overflow: hidden; position: relative; }
            .rtl-wf-canvas {
              flex: 1; min-width: 0; position: relative; overflow: hidden;
              background: var(--u-ground);
              cursor: grab; user-select: none; touch-action: none;
            }
            .rtl-wf-canvas::before {
              content: ""; position: absolute; inset: 0; pointer-events: none; z-index: 0;
              background-image: radial-gradient(circle, var(--u-dot) 0.9px, transparent 1.25px);
              background-size: 16px 16px; background-position: center;
              -webkit-mask-image: radial-gradient(ellipse 68% 68% at 50% 50%, #000 32%, transparent 100%);
              mask-image: radial-gradient(ellipse 68% 68% at 50% 50%, #000 32%, transparent 100%);
            }
            .rtl-wf-canvas::after {
              content: ""; position: absolute; inset: 0; pointer-events: none; z-index: 0;
              background: radial-gradient(ellipse 46% 58% at 50% 48%, color-mix(in oklab, var(--u-accent) 4.5%, transparent), transparent 100%);
            }
            .rtl-wf-canvas.panning { cursor: grabbing; }

            .rtl-wf-world { position: absolute; left: 0; top: 0; transform-origin: 0 0; z-index: 1; }
            .rtl-wf-edges-svg { position: absolute; left: 0; top: 0; overflow: visible; pointer-events: none; z-index: 1; }

            .dg-line { fill: none; stroke: var(--u-wire); stroke-width: 1.35px; stroke-linecap: round; stroke-linejoin: round; transition: stroke 200ms var(--u-ease), opacity 200ms var(--u-ease); }
            .dg-line.is-standby { stroke: var(--u-wire-faint); stroke-dasharray: 2.5 4.5; }
            .dg-line.is-feedback { stroke-dasharray: 4 3.5; }
            .dg-line.is-error { stroke: color-mix(in oklab, var(--u-danger) 55%, var(--u-wire)); stroke-dasharray: 4 3.5; }
            .dg-lit { fill: none; stroke: var(--u-accent); stroke-width: 1.6px; stroke-linecap: round; stroke-linejoin: round; stroke-opacity: 0; transition: stroke-opacity 180ms ease; }
            .dg-glow { fill: none; stroke: var(--u-accent); stroke-width: 8px; stroke-linecap: round; stroke-linejoin: round; opacity: 0; }
            .dg-comet { fill: none; stroke-width: 2.4px; stroke-linecap: round; stroke-linejoin: round; opacity: 0; }
            .dg-spark { fill: var(--u-accent); opacity: 0; }
            .dg-spark-halo { fill: var(--u-accent); fill-opacity: 0.22; opacity: 0; }
            .dg-c0 { stop-color: var(--u-accent); stop-opacity: 0; }
            .dg-c1 { stop-color: var(--u-accent); stop-opacity: 0.55; }
            .dg-c2 { stop-color: var(--u-accent); stop-opacity: 1; }
            .dg-e.is-run > .dg-glow { opacity: 0.20; }
            .dg-e.is-run > .dg-comet { opacity: 1; }
            .dg-port { fill: var(--u-bg); stroke: color-mix(in oklab, var(--u-ink) 28%, transparent); stroke-width: 1.15px; }

            /* Focus dimming on node/edge hover */
            .rtl-wf-world.is-focus .rtl-wf-node:not(.is-focus) { opacity: 0.45; }
            .rtl-wf-world.is-focus .dg-e:not(.is-focus) { opacity: 0.22; }
            .rtl-wf-world.is-focus .rtl-wf-edge-pill:not(.is-focus) { opacity: 0.25; }
            .rtl-wf-world.is-focus .dg-e.is-focus .dg-line { stroke: color-mix(in oklab, var(--u-accent) 70%, transparent); }

            /* Parcel runway pills */
            .rtl-wf-edge-pill {
              position: absolute; transform: translate(-50%, -50%); z-index: 4;
              display: inline-flex; align-items: center; gap: 4px;
              height: 19px; max-width: 64px; padding: 0 6px; border-radius: 999px;
              background: var(--u-bg); border: 1px solid var(--u-border); color: var(--u-muted);
              font-family: var(--u-mono); font-size: 10px; line-height: 1;
              white-space: nowrap; overflow: hidden; cursor: pointer;
              box-shadow: 0 1px 2px rgb(0 0 0 / .04);
              transition: border-color 160ms var(--u-ease), color 160ms var(--u-ease), opacity 200ms var(--u-ease), box-shadow 160ms var(--u-ease);
            }
            .rtl-wf-edge-pill:hover, .rtl-wf-edge-pill.is-focus { border-color: var(--u-border-strong); color: var(--u-ink); }
            .rtl-wf-edge-pill.in-transit {
              border-color: color-mix(in oklab, var(--u-accent) 65%, transparent);
              color: var(--u-accent); font-weight: 600;
              box-shadow: 0 0 0 2px color-mix(in oklab, var(--u-accent) 12%, transparent);
            }
            .rtl-wf-edge-pill.standby { color: var(--u-soft); }
            .rtl-wf-edge-pill > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

            /* 5 Architectural Zone Containers (Spec2RTL+ 4-Layer Enforcement + System 1) */
            .rtl-wf-zone {
              position: absolute; z-index: 0; border-radius: 12px; pointer-events: none;
              background: color-mix(in oklab, var(--u-bg) 56%, var(--u-ground));
              border: 1px dashed color-mix(in oklab, var(--u-ink) 18%, transparent);
            }
            .rtl-wf-zone.is-coding { border-style: solid; border-color: color-mix(in oklab, var(--u-ink) 15%, transparent); }
            .rtl-wf-zone.is-reflection { border-color: color-mix(in oklab, var(--u-danger) 28%, var(--u-border)); }
            .rtl-wf-zone.is-signoff { border-style: solid; border-color: color-mix(in oklab, var(--u-ink) 22%, transparent); }
            .rtl-wf-zone-head {
              position: absolute; left: 10px; right: 10px; top: 8px;
              display: flex; align-items: center; justify-content: space-between; gap: 6px; min-width: 0;
            }
            .rtl-wf-zone-title {
              font-size: 10.5px; font-weight: 700; letter-spacing: 0.03em; text-transform: uppercase;
              color: var(--u-ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
            }
            .rtl-wf-zone-tag {
              flex: none; padding: 2px 6px; border-radius: 999px;
              background: var(--u-bg); border: 1px solid var(--u-line);
              font-family: var(--u-mono); font-size: 9.5px; color: var(--u-muted);
              white-space: nowrap;
            }

            /* Compact 180x74 Architectural Node Card (56px for Choice 1..4) */
            .rtl-wf-node {
              position: absolute; box-sizing: border-box; z-index: 2;
              width: 180px; height: 74px; padding: 8px 10px 7px;
              border-radius: 9px; background: var(--u-bg); border: 1px solid var(--u-border);
              box-shadow: var(--u-shadow);
              display: flex; flex-direction: column; justify-content: space-between;
              cursor: pointer; text-align: left; overflow: hidden;
              transition: opacity 200ms var(--u-ease), border-color 700ms var(--u-ease), box-shadow 700ms var(--u-ease);
            }
            .rtl-wf-node.is-choice { padding: 7px 10px 6px; }
            .rtl-wf-node.is-guard { border-style: dashed; border-color: color-mix(in oklab, var(--u-accent) 32%, var(--u-border)); }
            .rtl-wf-node:hover { border-color: var(--u-border-strong); transition-duration: 150ms; }
            .rtl-wf-node.selected {
              border-color: var(--u-accent);
              box-shadow: 0 0 0 2px color-mix(in oklab, var(--u-accent) 22%, transparent), var(--u-shadow);
              transition-duration: 150ms;
            }
            .rtl-wf-node.is-hit {
              border-color: color-mix(in oklab, var(--u-accent) 62%, var(--u-border));
              box-shadow: 0 0 0 3px color-mix(in oklab, var(--u-accent) 15%, transparent), var(--u-shadow);
              transition-duration: 140ms;
            }
            .rtl-wf-node.running { border-color: color-mix(in oklab, var(--u-accent) 55%, var(--u-border)); }
            .rtl-wf-node.error { border-color: color-mix(in oklab, var(--u-danger) 65%, var(--u-border)); }
            .rtl-wf-node.warning { border-color: color-mix(in oklab, var(--u-danger) 50%, var(--u-border)); }
            .rtl-wf-node.standby { background: color-mix(in oklab, var(--u-bg) 84%, var(--u-ground)); opacity: 0.9; }

            .rtl-node-top { display: flex; align-items: center; gap: 7px; min-width: 0; }
            .dg-logo {
              display: grid; place-items: center; flex: none; width: 25px; height: 25px;
              border-radius: 6px; background: var(--u-fill); color: var(--u-ink);
              box-shadow: inset 0 0 0 1px var(--u-line);
            }
            .dg-logo.is-ink { background: var(--u-ink); color: var(--u-bg); box-shadow: none; }
            .dg-logo.is-accent { background: var(--u-tint); color: var(--u-accent); box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--u-accent) 24%, transparent); }
            .dg-txt { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
            .rtl-wf-node-title {
              font-size: 12px; font-weight: 600; line-height: 15px; color: var(--u-ink);
              white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
            }
            .rtl-wf-node-sub {
              font-size: 10px; line-height: 13px; color: var(--u-muted);
              white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
            }

            .rtl-wf-node-progress {
              display: flex; align-items: center; justify-content: space-between; gap: 6px;
              padding-top: 5px; border-top: 1px solid var(--u-line); min-width: 0;
            }
            .rtl-wf-node.is-choice .rtl-wf-node-progress { display: none; }
            .rtl-wf-node-foot {
              flex: 1; min-width: 0; font-family: var(--u-mono); font-size: 10px; line-height: 12px;
              color: var(--u-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
            }
            .dg-pips { display: inline-flex; align-items: center; gap: 3px; flex: none; }
            .dg-pip {
              width: 6px; height: 6px; border-radius: 1.5px;
              background: color-mix(in oklab, var(--u-ink) 14%, transparent);
            }
            .dg-pip.ok { background: var(--u-ink); }
            .dg-pip.running { background: var(--u-accent); }
            .dg-pip.error { background: var(--u-danger); }

            .rtl-wf-node-meter { position: absolute; left: 0; right: 0; bottom: 0; height: 2px; background: transparent; }
            .rtl-wf-node-meter-fill { height: 100%; background: var(--u-ink); opacity: 0.25; transition: width 220ms var(--u-ease); }
            .rtl-wf-node-meter-fill.running { background: var(--u-accent); opacity: 1; }
            .rtl-wf-node-meter-fill.error { background: var(--u-danger); opacity: 0.9; }
            .rtl-wf-node-meter-fill.standby { opacity: 0; }

            /* taste-skill 32x32 pause disc */
            button.loop-pause {
              position: absolute; right: 14px; bottom: 14px; z-index: 6;
              display: grid; place-items: center; width: 32px; height: 32px; padding: 0; margin: 0;
              border-radius: 50%; cursor: pointer;
              border: 1px solid color-mix(in oklab, var(--u-ink) 16%, transparent);
              background: var(--u-bg); color: var(--u-ink);
              box-shadow: 0 1px 2px rgb(0 0 0 / .10), 0 4px 12px -4px rgb(0 0 0 / .22);
              transition: border-color 150ms var(--u-ease), transform 90ms var(--u-ease);
            }
            button.loop-pause:hover { border-color: color-mix(in oklab, var(--u-ink) 32%, transparent); }
            button.loop-pause:active { transform: scale(0.95); }
            button.loop-pause svg { width: 13px; height: 13px; fill: currentColor; display: block; }
            button.loop-pause.is-paused svg { margin-left: 1px; }

            /* Flat-Row 2-Level Inspector (Docked >= 860px so canvas auto-scales instead of occluding stations) */
            .rtl-wf-inspector {
              width: 348px; max-width: 40%; flex: none;
              border-left: 1px solid var(--u-line); background: var(--u-bg);
              display: flex; flex-direction: column; overflow: hidden;
            }
            @media (max-width: 860px) {
              .rtl-wf-inspector {
                position: absolute; right: 12px; top: 12px; bottom: 12px;
                width: min(348px, calc(100% - 24px)); max-width: calc(100% - 24px); z-index: 15;
                border: 1px solid var(--u-border-strong); border-radius: 12px;
                box-shadow: 0 12px 32px -8px rgb(0 0 0 / .18);
              }
            }
            .rtl-insp-tabs {
              flex: none; display: flex; gap: 4px; padding: 6px 14px;
              border-bottom: 1px solid var(--u-line); background: var(--u-fill);
            }
            .rtl-insp-tab {
              flex: 1; height: 26px; border-radius: 6px; border: 1px solid transparent;
              background: transparent; color: var(--u-muted);
              font: inherit; font-size: 11.5px; font-weight: 500; cursor: pointer;
              transition: background-color 140ms var(--u-ease), color 140ms var(--u-ease), border-color 140ms var(--u-ease);
            }
            .rtl-insp-tab:hover { color: var(--u-ink); background: var(--u-fill-2); }
            .rtl-insp-tab.active {
              background: var(--u-bg); color: var(--u-ink); font-weight: 600;
              border-color: var(--u-border); box-shadow: 0 1px 2px rgb(0 0 0 / .04);
            }
            .rtl-subagent-banner {
              display: flex; align-items: center; justify-content: space-between; gap: 8px;
              padding: 7px 9px; border-radius: 7px;
              background: var(--u-tint); border: 1px solid color-mix(in oklab, var(--u-accent) 26%, var(--u-border));
              font-size: 11.5px;
            }
            .rtl-subagent-banner.is-guard,
            .rtl-subagent-banner.is-scheduler,
            .rtl-subagent-banner.is-router,
            .rtl-subagent-banner.is-choice {
              background: var(--u-fill); border-color: var(--u-border-strong);
            }
            .rtl-subagent-id { font-family: var(--u-mono); font-weight: 600; color: var(--u-accent); }
            .rtl-subagent-banner.is-guard .rtl-subagent-id,
            .rtl-subagent-banner.is-scheduler .rtl-subagent-id,
            .rtl-subagent-banner.is-router .rtl-subagent-id,
            .rtl-subagent-banner.is-choice .rtl-subagent-id { color: var(--u-ink); }
            .rtl-subagent-role { color: var(--u-ink); font-weight: 500; }
            .rtl-mini-btn {
              display: inline-flex; align-items: center; justify-content: center;
              height: 20px; padding: 0 7px; border-radius: 5px;
              border: 1px solid var(--u-border); background: var(--u-bg); color: var(--u-muted);
              font: inherit; font-size: 10.5px; font-weight: 500; cursor: pointer; flex: none;
            }
            .rtl-mini-btn:hover { background: var(--u-fill-2); color: var(--u-ink); border-color: var(--u-border-strong); }
            .rtl-file-btn {
              width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 8px;
              padding: 6px 2px; border: none; border-bottom: 1px solid var(--u-line); background: transparent;
              text-align: left; font: inherit; font-size: 12px; line-height: 1.4; color: var(--u-ink); cursor: pointer;
              border-radius: 4px;
            }
            .rtl-file-btn:hover { background: var(--u-fill); }
            .rtl-file-btn:last-child { border-bottom: none; padding-bottom: 2px; }
            .rtl-file-btn-txt { min-width: 0; overflow-wrap: anywhere; flex: 1; }
            .rtl-file-tag {
              flex: none; font-family: var(--u-mono); font-size: 10px; font-weight: 600;
              padding: 1px 6px; border-radius: 4px; border: 1px solid var(--u-border);
              background: var(--u-fill); color: var(--u-muted);
            }
            .rtl-file-btn.active .rtl-file-tag {
              color: var(--u-accent); border-color: color-mix(in oklab, var(--u-accent) 40%, var(--u-border)); background: var(--u-tint);
            }
            .rtl-file-preview {
              margin-top: 6px; padding: 8px; border-radius: 8px;
              border: 1px solid var(--u-border-strong); background: var(--u-fill);
              display: flex; flex-direction: column; gap: 6px;
            }
            .rtl-file-preview-head {
              display: flex; align-items: center; justify-content: space-between; gap: 8px;
              font-family: var(--u-mono); font-size: 11px; color: var(--u-ink);
            }
            .rtl-note-wrap { display: flex; flex-direction: column; gap: 4px; }
            .rtl-note-bar { display: flex; justify-content: flex-end; }
            .rtl-kv-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
            .rtl-kv-card {
              padding: 6px 8px; border-radius: 6px; background: var(--u-fill); border: 1px solid var(--u-line);
              display: flex; flex-direction: column; gap: 2px; min-width: 0;
            }
            .rtl-kv-k { font-size: 10px; color: var(--u-soft); text-transform: uppercase; letter-spacing: 0.03em; }
            .rtl-kv-v { font-family: var(--u-mono); font-size: 11.5px; font-weight: 600; color: var(--u-ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
            .rtl-tbl { width: 100%; border-collapse: collapse; font-family: var(--u-mono); font-size: 10.5px; }
            .rtl-tbl th, .rtl-tbl td { text-align: left; padding: 4px 5px; border-bottom: 1px solid var(--u-line); }
            .rtl-tbl th { color: var(--u-soft); font-weight: 600; }
            .rtl-wf-insp-head {
              flex: none; padding: 11px 14px; border-bottom: 1px solid var(--u-line);
              display: flex; align-items: center; gap: 10px; min-width: 0;
            }
            .rtl-wf-insp-body { flex: 1; min-height: 0; overflow-y: auto; }
            .rtl-insp-sec { padding: 11px 14px; border-bottom: 1px solid var(--u-line); display: flex; flex-direction: column; gap: 6px; }
            .rtl-insp-sec:last-child { border-bottom: none; }
            .rtl-insp-h {
              display: flex; align-items: center; justify-content: space-between; gap: 8px;
              font-size: 12px; font-weight: 500; color: var(--u-muted); line-height: 1.35;
            }
            .rtl-insp-meta { font-family: var(--u-mono); font-size: 11px; color: var(--u-soft); }
            .rtl-insp-rows { display: flex; flex-direction: column; }
            .rtl-insp-row {
              padding: 6px 0; border-bottom: 1px solid var(--u-line);
              font-size: 12px; line-height: 1.4; color: var(--u-ink); word-break: break-word;
            }
            .rtl-insp-row:last-child { border-bottom: none; padding-bottom: 0; }
            .rtl-insp-row.muted { color: var(--u-soft); }

            .rtl-insp-gates { display: flex; flex-wrap: wrap; gap: 5px; }
            .rtl-gate-chip {
              display: inline-flex; align-items: center; gap: 5px;
              padding: 2px 7px; border-radius: 5px; background: var(--u-fill);
              border: 1px solid var(--u-line); font-size: 11px; color: var(--u-muted);
            }
            .rtl-gate-chip.ok { color: var(--u-ink); }
            .rtl-gate-chip.running { color: var(--u-accent); border-color: color-mix(in oklab, var(--u-accent) 30%, transparent); background: var(--u-tint); }
            .rtl-gate-chip.error { color: var(--u-danger); border-color: color-mix(in oklab, var(--u-danger) 35%, transparent); }

            .rtl-insp-mods { display: flex; flex-wrap: wrap; gap: 4px; }
            .rtl-mod-chip {
              display: inline-flex; align-items: center; gap: 4px;
              height: 22px; padding: 0 7px; border-radius: 5px;
              border: 1px solid var(--u-border); background: var(--u-bg); color: var(--u-muted);
              font-family: var(--u-mono); font-size: 10.5px; cursor: pointer;
              transition: background-color 140ms var(--u-ease), border-color 140ms var(--u-ease), color 140ms var(--u-ease);
            }
            .rtl-mod-chip:hover { background: var(--u-fill); border-color: var(--u-border-strong); color: var(--u-ink); }
            .rtl-mod-chip.active { background: var(--u-tint); border-color: color-mix(in oklab, var(--u-accent) 45%, var(--u-border)); color: var(--u-accent); font-weight: 600; }
            .rtl-mod-chip.error { color: var(--u-danger); border-color: color-mix(in oklab, var(--u-danger) 35%, transparent); }

            .rtl-wf-thinking {
              font-family: var(--u-mono); font-size: 11px; line-height: 1.5;
              white-space: pre-wrap; word-break: break-word; color: var(--u-ink);
              background: var(--u-fill); border-radius: 8px; padding: 8px 10px;
              margin: 0; max-height: 148px; overflow-y: auto;
            }
            .rtl-wf-thinking.is-expanded { max-height: 380px; }
            .rtl-pipe-step {
              display: flex; flex-direction: column; gap: 2px;
              padding: 6px 0; border-bottom: 1px solid var(--u-line);
            }
            .rtl-pipe-step:last-child { border-bottom: none; }
            .rtl-pipe-step-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 12px; font-weight: 500; color: var(--u-ink); }
            .rtl-pipe-step-left { display: inline-flex; align-items: center; gap: 7px; min-width: 0; }
            .rtl-pipe-step-meta { font-family: var(--u-mono); font-size: 11px; color: var(--u-soft); word-break: break-all; padding-left: 20px; }
            .rtl-pipe-step-res { font-size: 11.5px; color: var(--u-muted); padding-left: 20px; }

            .rtl-insp-links { display: flex; flex-wrap: wrap; gap: 5px; padding-top: 2px; }
            .rtl-wf-close-btn {
              width: 26px; height: 26px; border-radius: 6px; border: none; background: transparent;
              color: var(--u-muted); display: inline-flex; align-items: center; justify-content: center; cursor: pointer; flex: none;
            }
            .rtl-wf-close-btn:hover { background: var(--u-fill-2); color: var(--u-ink); }

            /* Quiet Monochrome Single-Line Telemetry Footer */
            .rtl-wf-status-bar {
              flex: none; height: 28px; padding: 0 16px;
              display: flex; align-items: center; justify-content: space-between; gap: 12px;
              flex-wrap: nowrap; overflow: hidden;
              background: var(--u-bg); border-top: 1px solid var(--u-line);
              font-size: 11.5px; line-height: 1; color: var(--u-muted);
            }
            .rtl-wf-status-left {
              flex: 1; min-width: 0; display: flex; align-items: center; gap: 7px;
              flex-wrap: nowrap; overflow: hidden;
            }
            .rtl-status-msg { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
            .rtl-sse-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--u-ink); flex: none; }
            .rtl-sse-dot.off { background: var(--u-danger); }
            .rtl-wf-status-right {
              flex: none; font-family: var(--u-mono); font-size: 11px; color: var(--u-muted);
              white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
            }

            @keyframes rtl-spin { to { transform: rotate(360deg); } }
            @media (prefers-reduced-motion: reduce) {
              .rtl-wf-page *, .rtl-wf-page *::before, .rtl-wf-page *::after { transition-duration: 0ms !important; animation: none !important; }
              button.loop-pause { display: none; }
            }

            /* Synchronized Spec2RTL Studio switches & Decision Model Settings (DSH semantic tokens) */
            .rtl-conn-dot {
              box-sizing: border-box;
              display: inline-block;
              flex: none;
              width: 8px;
              height: 8px;
              border-radius: 50%;
            }
            .rtl-conn-dot.is-ok {
              background: var(--dsw-alias-state-success-primary, #12b76a);
            }
            .rtl-conn-dot.is-err {
              background: var(--dsw-alias-state-error-primary, #f04438);
            }

            /* Composer Model Popover inline switch rows (single <button role="switch">) */
            .rtl-composer-opt {
              box-sizing: border-box;
              display: flex;
              align-items: center;
              justify-content: space-between;
              gap: 10px;
              width: 100%;
              height: 34px;
              padding: 0 8px;
              border: 0;
              border-radius: var(--dsw-radius-md, 8px);
              background: transparent;
              color: var(--dsw-alias-label-primary, #141413);
              font: inherit;
              font-size: 13px;
              font-weight: 400;
              line-height: 20px;
              text-align: start;
              cursor: pointer;
            }
            .rtl-composer-opt:disabled {
              opacity: 0.5;
              cursor: default;
            }
            .rtl-composer-opt:focus-visible {
              outline: none;
              background: var(--dsw-alias-interactive-bg-hover, rgba(0, 0, 0, 0.05));
            }
            @media (hover: hover) {
              .rtl-composer-opt:not(:disabled):hover {
                background: var(--dsw-alias-interactive-bg-hover, rgba(0, 0, 0, 0.05));
              }
            }
            .rtl-composer-opt-left {
              display: inline-flex;
              align-items: center;
              gap: 6px;
              min-width: 0;
              flex: 1;
            }
            .rtl-composer-opt-label {
              overflow: hidden;
              white-space: nowrap;
              text-overflow: ellipsis;
            }
            .rtl-composer-opt-right {
              display: inline-flex;
              align-items: center;
              gap: 8px;
              flex: none;
            }
            .rtl-mini-switch {
              position: relative;
              display: inline-flex;
              align-items: center;
              width: 30px;
              height: 18px;
              padding: 2px;
              border-radius: 999px;
              background: var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.18));
              transition: background-color 150ms ease;
              flex: none;
            }
            .rtl-mini-switch.is-on {
              background: var(--dsw-alias-label-primary, #141413);
            }
            .rtl-mini-switch-thumb {
              width: 14px;
              height: 14px;
              border-radius: 50%;
              background: var(--dsw-alias-bg-base, #ffffff);
              box-shadow: 0 1px 2px rgb(0 0 0 / 0.18);
              transform: translateX(0);
              transition: transform 150ms ease;
            }
            .rtl-mini-switch.is-on .rtl-mini-switch-thumb {
              transform: translateX(12px);
            }

            /* Settings -> General rows */
            .rtl-gen-row {
              display: flex;
              align-items: center;
              justify-content: space-between;
              gap: 24px;
              padding: 14px 0;
              border-bottom: 0.5px solid var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.1));
            }
            .rtl-gen-row:last-child {
              border-bottom: none;
            }
            .rtl-gen-copy {
              min-width: 0;
              flex: 1;
            }
            .rtl-gen-title {
              display: inline-flex;
              align-items: center;
              gap: 7px;
              font-size: 14px;
              line-height: 20px;
              color: var(--dsw-alias-label-primary, #141413);
            }
            .rtl-gen-desc {
              margin-top: 4px;
              color: var(--dsw-alias-label-secondary, #6b6b68);
              font-size: 12px;
              line-height: 18px;
            }
            .rtl-gen-ctrl {
              display: inline-flex;
              align-items: center;
              gap: 10px;
              flex: none;
            }

            /* Settings -> Models dedicated Decision Model section */
            .rtl-dec-section {
              display: flex;
              flex-direction: column;
              gap: 12px;
              padding-top: 20px;
              border-top: 0.5px solid var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.1));
              color: var(--dsw-alias-label-primary, #141413);
            }
            body[data-ds-dark-theme] .rtl-dec-section {
              color-scheme: dark;
            }
            .rtl-dec-heading {
              margin: 0;
              font-size: 16px;
              line-height: 24px;
              font-weight: 500;
              color: var(--dsw-alias-label-primary, #141413);
            }
            .rtl-dec-intro {
              margin: -6px 0 2px;
              font-size: 14px;
              line-height: 22px;
              color: var(--dsw-alias-label-tertiary, #7a7a75);
            }
            .rtl-dec-card {
              border: 0.5px solid var(--dsw-alias-settings-card-stroke, rgba(0, 0, 0, 0.12));
              background: var(--dsw-alias-settings-card-fill, var(--dsw-alias-bg-base, #ffffff));
              border-radius: var(--dsw-radius-xl, 16px);
              padding: 12px 14px;
              display: flex;
              flex-direction: column;
              gap: 14px;
            }
            .rtl-dec-card.is-open {
              border-color: transparent;
              background: var(--dsw-alias-bg-module-platform, var(--dsw-alias-bg-layer-1, #f5f5f4));
              padding: 14px 16px;
            }
            .rtl-dec-head {
              display: flex;
              align-items: center;
              gap: 10px;
              min-height: 28px;
              flex-wrap: wrap;
            }
            .rtl-dec-identity {
              display: inline-flex;
              flex-wrap: wrap;
              align-items: center;
              gap: 4px 8px;
              min-width: 0;
            }
            .rtl-dec-name {
              font-size: 14px;
              line-height: 22px;
              font-weight: 500;
              color: var(--dsw-alias-label-primary, #141413);
            }
            .rtl-dec-tag {
              flex: none;
              padding: 1px 6px;
              border: 0.5px solid var(--dsw-alias-border-l3, rgba(0, 0, 0, 0.16));
              border-radius: var(--dsw-radius-xs, 4px);
              font-size: 11px;
              line-height: 16px;
              color: var(--dsw-alias-label-secondary, #6b6b68);
            }
            .rtl-dec-status {
              display: inline-flex;
              align-items: center;
              gap: 6px;
              font-size: 12px;
              line-height: 18px;
            }
            .rtl-dec-status.is-ok {
              color: var(--dsw-alias-state-success-primary, #12b76a);
            }
            .rtl-dec-status.is-err {
              color: var(--dsw-alias-state-error-primary, #f04438);
            }
            .rtl-dec-actions {
              display: inline-flex;
              align-items: center;
              gap: 10px;
              margin-left: auto;
            }
            .rtl-dec-submeta {
              font-size: 12px;
              line-height: 18px;
              color: var(--dsw-alias-label-secondary, #6b6b68);
              margin-top: -8px;
            }
            .rtl-dec-form {
              display: flex;
              flex-direction: column;
              gap: 12px;
            }
            .rtl-dec-field {
              display: flex;
              flex-direction: column;
              gap: 6px;
            }
            .rtl-dec-label {
              font-size: 12px;
              line-height: 18px;
              font-weight: 500;
              color: var(--dsw-alias-label-secondary, #6b6b68);
            }
            .rtl-dec-input,
            .rtl-dec-select {
              box-sizing: border-box;
              width: 100%;
              height: 36px;
              padding: 0 10px;
              border-radius: var(--dsw-radius-md, 8px);
              border: 0.5px solid var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.16));
              background: var(--dsw-alias-bg-base, #ffffff);
              color: var(--dsw-alias-label-primary, #141413);
              font: inherit;
              font-size: 13px;
              line-height: 20px;
              outline: none;
            }
            .rtl-dec-input:focus,
            .rtl-dec-select:focus {
              border-color: var(--dsw-alias-label-primary, #141413);
            }
            .rtl-dec-key-row {
              display: flex;
              align-items: center;
              gap: 8px;
            }
            .rtl-dec-key-row .rtl-dec-input {
              flex: 1;
              min-width: 0;
            }
            .rtl-dec-footer {
              display: flex;
              align-items: center;
              justify-content: space-between;
              gap: 10px;
              flex-wrap: wrap;
              padding-top: 4px;
            }
            .rtl-dec-footer-right {
              display: inline-flex;
              align-items: center;
              gap: 8px;
              margin-left: auto;
            }
            .rtl-dec-btn {
              box-sizing: border-box;
              display: inline-flex;
              align-items: center;
              justify-content: center;
              gap: 6px;
              height: 32px;
              padding: 0 12px;
              border-radius: var(--dsw-radius-md, 8px);
              border: 0.5px solid var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.16));
              background: var(--dsw-alias-bg-base, #ffffff);
              color: var(--dsw-alias-label-primary, #141413);
              font: inherit;
              font-size: 13px;
              line-height: 18px;
              cursor: pointer;
            }
            .rtl-dec-btn:disabled {
              opacity: 0.5;
              cursor: default;
            }
            .rtl-dec-btn.is-primary {
              border-color: transparent;
              background: var(--dsw-alias-button-primary-fill, #141413);
              color: var(--dsw-alias-label-primary-foreground, #ffffff);
            }
            .rtl-dec-banner {
              display: inline-flex;
              align-items: center;
              gap: 7px;
              font-size: 12px;
              line-height: 18px;
            }
            .rtl-dec-banner.is-ok {
              color: var(--dsw-alias-state-success-primary, #12b76a);
            }
            .rtl-dec-banner.is-err {
              color: var(--dsw-alias-state-error-primary, #f04438);
            }
          `,
        },
      },
    };
  },

  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const Primitives = require('@deepseek-ai/dsh-client-ui-primitives/client');
    const {
      StateDot,
      Switch,
      IconBranchOutlineRegular,
      IconCloseOutlineRegular,
    } = Primitives;

    const PANEL_ID = 'rtl-workflow';
    const CYCLE_SEC = 3.4;

    function mapDotState(status) {
      if (status === 'running') return 'ongoing';
      if (status === 'done') return 'done';
      if (status === 'error') return 'error';
      if (status === 'warning' || status === 'partial') return 'warning';
      return 'idle';
    }

    function statusLabelVi(status) {
      if (status === 'running') return 'Running';
      if (status === 'done') return 'Done';
      if (status === 'error') return 'Error';
      if (status === 'warning' || status === 'partial') return 'Check';
      if (status === 'standby') return 'Standby';
      return 'Idle';
    }

    function wsShortName(p) {
      return String(p || '').split(/[\\/]/).filter(Boolean).pop() || p || '-';
    }

    function cleanNoteText(text) {
      return String(text || '')
        .replace(/^#{1,4}\s+/gm, '')
        .replace(/\r\n/g, '\n')
        .trim();
    }

    const WORKSPACE_FILE_RE = /(?:^|[\s:(\[])((?:\.?[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*)\.(?:md|json|jsonl|sv|v|vh|svh|py|cpp|cc|hpp|h|qpf|qsf|vwf|bsf|bdf|sdc|tcl|rpt|vcd|txt|log))(?=$|[\s:),\]])/i;
    function extractWorkspaceFilePath(itemText) {
      const s = String(itemText || '').trim();
      if (!s || s.includes('*')) return null;
      const m = s.match(WORKSPACE_FILE_RE);
      if (!m || !m[1]) return null;
      const candidate = m[1].replace(/^\.\//, '');
      return /[A-Za-z0-9]/.test(candidate.replace(/\.[^.]+$/, '')) ? candidate : null;
    }

    function normalizeDictionaryEntries(dict) {
      if (Array.isArray(dict)) return dict;
      if (Array.isArray(dict?.subfunctions)) return dict.subfunctions;
      if (dict && typeof dict === 'object') {
        return Object.entries(dict)
          .filter(([, v]) => v && typeof v === 'object' && (Array.isArray(v.inputs) || Array.isArray(v.outputs)))
          .map(([k, v]) => ({ name: v.name || k, ...v }));
      }
      return [];
    }

    function formatCompactPorts(ports) {
      if (!Array.isArray(ports) || ports.length === 0) return '-';
      return ports.map((p) => (typeof p === 'string' ? p : `${p.name}[${p.width}]`)).join(', ');
    }

    function executorDisplayMeta(node) {
      const kind = node?.executorKind || 'subagent';
      const badge = node?.executorBadge || node?.chefPreset || 'rtl-orchestrator';
      if (kind === 'guard') {
        return { secTitle: '2. DSH Runtime Guard & Locks', bannerPrefix: 'DSH Guard', badgeLabel: badge, bannerCls: 'is-guard', kind };
      }
      if (kind === 'scheduler') {
        return { secTitle: '2. Engine Scheduler & Events', bannerPrefix: 'Engine', badgeLabel: badge, bannerCls: 'is-scheduler', kind };
      }
      if (kind === 'router' || kind === 'choice') {
        return { secTitle: '2. System-1 Routing & Decisions', bannerPrefix: 'System-1', badgeLabel: badge, bannerCls: kind === 'choice' ? 'is-choice' : 'is-router', kind };
      }
      return { secTitle: '2. Sub-Agent & Tool Calls', bannerPrefix: 'Sub-Agent', badgeLabel: badge, bannerCls: '', kind: 'subagent' };
    }

    // Ported from taste-skill/assets/diagrams/diagram.js (pElbow orthogonal rounded bus routing)
    function pLine(a, b) {
      return `M ${Math.round(a[0])} ${Math.round(a[1])} L ${Math.round(b[0])} ${Math.round(b[1])}`;
    }

    function pElbow(a, b, ax = 'x', r = 12, bus = null) {
      if (ax === 'y') {
        const flip = (q) => [q[1], q[0]];
        return pElbow(flip(a), flip(b), 'x', r, bus).replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, x, y) => `${y} ${x}`);
      }
      const dy = b[1] - a[1];
      if (Math.abs(dy) < 0.75) return pLine(a, b);
      const bx = bus == null ? (a[0] + b[0]) / 2 : bus;
      const sg = Math.sign(dy);
      const sx = Math.sign(b[0] - a[0]) || 1;
      const rr = Math.max(0, Math.min(r, Math.abs(dy) / 2, Math.abs(bx - a[0]), Math.abs(b[0] - bx)));
      const r1 = (n) => Math.round(n * 10) / 10;
      return (
        `M ${r1(a[0])} ${r1(a[1])} L ${r1(bx - sx * rr)} ${r1(a[1])} ` +
        `Q ${r1(bx)} ${r1(a[1])} ${r1(bx)} ${r1(a[1] + sg * rr)} ` +
        `L ${r1(bx)} ${r1(b[1] - sg * rr)} ` +
        `Q ${r1(bx)} ${r1(b[1])} ${r1(bx + sx * rr)} ${r1(b[1])} ` +
        `L ${r1(b[0])} ${r1(b[1])}`
      );
    }

    function pPolyline(pts, r = 10) {
      if (!Array.isArray(pts) || pts.length < 2) return '';
      if (pts.length === 2) return pLine(pts[0], pts[1]);
      const r1 = (n) => Math.round(n * 10) / 10;
      const out = [`M ${r1(pts[0][0])} ${r1(pts[0][1])}`];
      for (let i = 1; i < pts.length - 1; i++) {
        const a = pts[i - 1];
        const b = pts[i];
        const c = pts[i + 1];
        const v1 = [b[0] - a[0], b[1] - a[1]];
        const v2 = [c[0] - b[0], c[1] - b[1]];
        const l1 = Math.hypot(v1[0], v1[1]);
        const l2 = Math.hypot(v2[0], v2[1]);
        if (l1 < 1 || l2 < 1) {
          out.push(`L ${r1(b[0])} ${r1(b[1])}`);
          continue;
        }
        const rr = Math.min(r, l1 / 2, l2 / 2);
        const pIn = [b[0] - (v1[0] / l1) * rr, b[1] - (v1[1] / l1) * rr];
        const pOut = [b[0] + (v2[0] / l2) * rr, b[1] + (v2[1] / l2) * rr];
        out.push(`L ${r1(pIn[0])} ${r1(pIn[1])} Q ${r1(b[0])} ${r1(b[1])} ${r1(pOut[0])} ${r1(pOut[1])}`);
      }
      const last = pts[pts.length - 1];
      out.push(`L ${r1(last[0])} ${r1(last[1])}`);
      return out.join(' ');
    }

    function routeEdgePath(edge) {
      const isFb = edge.kind === 'feedback' || edge.kind === 'feedback_return';
      if (Array.isArray(edge.pts) && edge.pts.length >= 2) {
        return pPolyline(edge.pts, isFb ? 9 : 11);
      }
      const ax = edge.axis || (isFb ? 'y' : 'x');
      return pElbow(
        [edge.fromX, edge.fromY],
        [edge.toX, edge.toY],
        ax,
        isFb ? 10 : 12,
        edge.busX
      );
    }

    function renderStationIcon(node) {
      const id = node.id || '';
      const common = { width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' };
      if (id === 'block_ingest') {
        return h('svg', common, h('path', { d: 'M4 2.5h5.5L12.5 5.5v8a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1v-10a1 1 0 0 1 1-1z' }), h('path', { d: 'M9 2.5v3h3M5.5 8h5M5.5 10.5h3.5' }));
      }
      if (id === 'block_decompose' || id === 'block_wave_sched') {
        return h('svg', common, h('rect', { x: 2.5, y: 3, width: 4.5, height: 4, rx: 1 }), h('rect', { x: 9, y: 9, width: 4.5, height: 4, rx: 1 }), h('path', { d: 'M7 5h2a2 2 0 0 1 2 2v2M9 11H7a2 2 0 0 1-2-2V7' }));
      }
      if (id === 'block_contract_lock' || id === 'block_freeze_guard' || id === 'block_turn_guard') {
        return h('svg', common, h('rect', { x: 3.5, y: 7, width: 9, height: 6.5, rx: 1.5 }), h('path', { d: 'M5.5 7V5a2.5 2.5 0 0 1 5 0v2' }));
      }
      if (id === 'block_dict' || id === 'block_pseudo') {
        return h('svg', common, h('path', { d: 'M3 4h6M3 8h10M3 12h7' }), h('circle', { cx: 12, cy: 4, r: 1.3 }), h('circle', { cx: 12, cy: 12, r: 1.3 }));
      }
      if (id === 'block_python') {
        return h('svg', common, h('rect', { x: 3, y: 3, width: 10, height: 10, rx: 2 }), h('path', { d: 'M6 6.5h4M6 9.5h4M8 5v6' }));
      }
      if (id.startsWith('block_vcd') || id.startsWith('block_d3') || id.startsWith('block_choice') || id === 'block_prompt_opt') {
        return h('svg', common, h('path', { d: 'M3 8a5 5 0 0 1 8.6-3.4M13 8a5 5 0 0 1-8.6 3.4' }), h('path', { d: 'M11.8 2.6v2.2H9.6M4.2 13.4v-2.2h2.2' }));
      }
      if (id === 'block_signoff' || id === 'block_top_synth') {
        return h('svg', common, h('path', { d: 'M8 2.2 13 4.3v3.8c0 3-2.1 5.1-5 6.1-2.9-1-5-3.1-5-6.1V4.3L8 2.2z' }), h('path', { d: 'm5.8 8.2 1.6 1.6 3-3.1' }));
      }
      return h('svg', common, h('rect', { x: 4, y: 4, width: 8, height: 8, rx: 1.5 }), h('path', { d: 'M6 2v2M10 2v2M6 12v2M10 12v2M2 6h2M2 10h2M12 6h2M12 10h2' }));
    }

    function StatusRing({ status }) {
      const isDone = status === 'done';
      const isRun = status === 'running';
      const isErr = status === 'error';
      const cls = isDone ? 'done' : isRun ? 'running' : isErr ? 'error' : status === 'standby' ? 'standby' : '';
      return h(
        'span',
        { className: `rtl-st-ring ${cls}` },
        isDone
          ? h('svg', { width: 8, height: 8, viewBox: '0 0 12 12', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' }, h('path', { d: 'm2.5 6.2 2.4 2.4 4.6-4.8' }))
          : isErr
            ? h('svg', { width: 8, height: 8, viewBox: '0 0 12 12', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' }, h('path', { d: 'M6 3v3.5M6 9h.01' }))
            : null
      );
    }

    function easeTravel(u) {
      const x = Math.max(0, Math.min(1, u));
      return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
    }

    function DecisionConnDot({ conn, title }) {
      const ok = Boolean(conn?.connected);
      const tip = title || (ok
        ? `Connected (${conn?.providerLabel || 'OpenRouter'}${conn?.latencyMs ? ` · ${conn.latencyMs}ms` : ''})`
        : `Not connected (${conn?.message || 'API key missing'})`);
      return h('span', {
        className: `rtl-conn-dot ${ok ? 'is-ok' : 'is-err'}`,
        'data-rtl-decision-dot': ok ? 'connected' : 'disconnected',
        title: tip,
        'aria-hidden': 'true',
      });
    }

    function StudioSwitch({ checked, disabled, label, onChange, title }) {
      if (typeof Switch === 'function') {
        return h(Switch, { checked: Boolean(checked), disabled: Boolean(disabled), label, onChange, title });
      }
      return h(
        'button',
        {
          type: 'button',
          role: 'switch',
          'aria-checked': Boolean(checked),
          'aria-label': label,
          disabled: Boolean(disabled),
          title,
          className: `rtl-mini-switch ${checked ? 'is-on' : ''}`,
          onClick: () => onChange(!checked),
        },
        h('span', { className: 'rtl-mini-switch-thumb' })
      );
    }

    return {
      inject: ['slots', 'layout'],
      apply(ctx) {
        let currentSnap = null;
        let cachedFeatureFlags = null;
        let configSavingGlobal = false;
        let connected = false;
        let selectedCwd = '';
        let sessionCwd = '';
        const listeners = new Set();
        const notify = () => { for (const fn of listeners) fn(); };
        const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

        const resolveEffectiveFeatureFlags = () => {
          const ff = currentSnap?.featureFlags || cachedFeatureFlags;
          if (ff) return ff;
          return {
            codeMode: Boolean(currentSnap?.lockIn?.codeMode),
            decisionModel: currentSnap?.lockIn?.decisionModel !== false,
            decisionModelId: currentSnap?.lockIn?.decisionModelId || 'liquid/d1.3-ultra',
            activeDecisionDriver: currentSnap?.lockIn?.decisionDriver || 'hybrid',
            decisionConfig: {
              providerPreset: 'openrouter',
              driver: 'hybrid',
              modelId: currentSnap?.lockIn?.decisionModelId || 'liquid/d1.3-ultra',
              apiUrl: 'https://openrouter.ai/api/alpha/decisions',
              hasApiKey: false,
              apiKeyHint: '',
              connection: { connected: false, status: 'unchecked', providerLabel: 'OpenRouter', message: 'Checking...' },
            },
          };
        };

        const getStoreState = () => ({
          snap: currentSnap,
          featureFlags: resolveEffectiveFeatureFlags(),
          configSaving: configSavingGlobal,
          connected,
          selectedCwd,
        });

        let eventSource = null;
        let fallbackTimer = null;

        function readActiveSidebarCwd() {
          try {
            const sessionsSvc = ctx.get?.('sessions');
            const snap = sessionsSvc?.list?.getSnapshot?.();
            if (!snap || !snap.byId) return '';
            const activeRow = Object.values(snap.byId).find((row) => (row?.retainedBy?.mainView ?? 0) > 0);
            if (!activeRow) return '';
            const proj = snap.projectionsBySession?.[activeRow.id]?.values?.workingDirectory;
            return proj || activeRow.projectionValues?.workingDirectory || activeRow.cwd || '';
          } catch {
            return '';
          }
        }

        function buildQuery() {
          const eff = selectedCwd || sessionCwd;
          return eff ? `?cwd=${encodeURIComponent(eff)}` : '';
        }

        async function fetchConfigOnce() {
          try {
            const res = await fetch('/api/rtl-studio/config', { cache: 'no-store' });
            if (res.ok) {
              const data = await res.json();
              if (data?.featureFlags) {
                cachedFeatureFlags = data.featureFlags;
                if (currentSnap) currentSnap = { ...currentSnap, featureFlags: data.featureFlags };
                notify();
              }
            }
          } catch {
            // ignore transient startup miss
          }
        }

        async function updateStudioConfig(patch) {
          if (configSavingGlobal) return null;
          configSavingGlobal = true;
          notify();
          try {
            const res = await fetch('/api/rtl-studio/config', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(patch),
            });
            const data = await res.json().catch(() => null);
            if (res.ok && data?.featureFlags) {
              cachedFeatureFlags = data.featureFlags;
              if (currentSnap) currentSnap = { ...currentSnap, featureFlags: data.featureFlags };
              notify();
              void fetchSnapshotOnce();
              return data;
            }
            return { ok: false, error: data?.error || `HTTP ${res.status}` };
          } catch (err) {
            return { ok: false, error: err?.message || 'Network error' };
          } finally {
            configSavingGlobal = false;
            notify();
          }
        }

        async function testDecisionEndpoint(draft) {
          try {
            const res = await fetch('/api/rtl-studio/decision-test', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(draft || {}),
            });
            const data = await res.json().catch(() => null);
            if (res.ok && data?.featureFlags) {
              cachedFeatureFlags = data.featureFlags;
              if (currentSnap) currentSnap = { ...currentSnap, featureFlags: data.featureFlags };
              notify();
            }
            return data || { ok: false, error: `HTTP ${res.status}` };
          } catch (err) {
            return { ok: false, error: err?.message || 'Network error' };
          }
        }

        async function fetchSnapshotOnce() {
          try {
            const res = await fetch(`/api/rtl-studio/snapshot${buildQuery()}`, { cache: 'no-store' });
            if (res.ok) {
              currentSnap = await res.json();
              if (currentSnap?.featureFlags) cachedFeatureFlags = currentSnap.featureFlags;
              notify();
            }
          } catch {
            // ignore transient poll error while restarting
          }
        }

        function connectSse() {
          if (typeof EventSource === 'undefined') return;
          if (eventSource) {
            eventSource.close();
            eventSource = null;
          }
          try {
            eventSource = new EventSource(`/api/rtl-studio/stream${buildQuery()}`);
            eventSource.onopen = () => { connected = true; notify(); };
            eventSource.addEventListener('snapshot', (ev) => {
              try {
                currentSnap = JSON.parse(ev.data);
                if (currentSnap?.featureFlags) cachedFeatureFlags = currentSnap.featureFlags;
                connected = true;
                notify();
              } catch {
                // ignore malformed chunk
              }
            });
            eventSource.onerror = () => { connected = false; notify(); };
          } catch {
            connected = false;
          }
        }

        function selectWorkspace(nextCwd) {
          selectedCwd = nextCwd || '';
          notify();
          void fetchSnapshotOnce();
          connectSse();
        }

        ctx.effect(() => {
          sessionCwd = readActiveSidebarCwd();
          void fetchConfigOnce();
          void fetchSnapshotOnce();
          connectSse();
          let unsubSessions = null;
          try {
            const sessionsSvc = ctx.get?.('sessions');
            if (typeof sessionsSvc?.list?.subscribe === 'function') {
              unsubSessions = sessionsSvc.list.subscribe(() => {
                const next = readActiveSidebarCwd();
                if (next && next !== sessionCwd) {
                  sessionCwd = next;
                  if (!selectedCwd) {
                    void fetchSnapshotOnce();
                    connectSse();
                  }
                }
              });
            }
          } catch {
            // sessions store optional
          }
          fallbackTimer = setInterval(() => {
            if (!connected) void fetchSnapshotOnce();
          }, 4000);
          return () => {
            if (typeof unsubSessions === 'function') unsubSessions();
            if (eventSource) eventSource.close();
            if (fallbackTimer) clearInterval(fallbackTimer);
          };
        });

        function useRtlStore() {
          const [, setTick] = React.useState(0);
          React.useEffect(() => subscribe(() => setTick((t) => t + 1)), []);
          return getStoreState();
        }

        // 1. Sidebar entry directly matching DSH native list
        ctx.slots.inject('sidebar.panellist', () =>
          ctx.slots.register(
            { name: 'sidebar.panellist', id: PANEL_ID, order: 15, label: 'Workflow' },
            ({ size = 16 }) => h(IconBranchOutlineRegular, { size })
          )
        );

        ctx.slots.inject('sidebar.panellist.trailing', () =>
          ctx.slots.register(
            { name: 'sidebar.panellist.trailing', id: PANEL_ID },
            ({ wide }) => {
              const { snap } = useRtlStore();
              const summary = snap?.kitchen?.summary;
              const isRunning = snap?.kitchen?.nodes?.some((n) => n.status === 'running');
              if (isRunning) return h(StateDot, { state: 'ongoing' });
              if (!wide || !summary || summary.totalModules === 0) return null;
              return h('span', null, `${summary.doneModules}/${summary.totalModules}`);
            }
          )
        );

        // 2. Single lightweight native DSH jump pill in chat header
        ctx.slots.inject('conversation.session.header.actions', () =>
          ctx.slots.register(
            { name: 'conversation.session.header.actions', id: 'rtl-workflow-jump', order: 50 },
            () => {
              const { snap } = useRtlStore();
              const summary = snap?.kitchen?.summary;
              const isRunning = snap?.kitchen?.nodes?.some((n) => n.status === 'running');
              const dotState = isRunning ? 'ongoing' : summary && summary.doneModules > 0 && summary.doneModules === summary.totalModules ? 'done' : 'idle';
              const text = summary && summary.totalModules > 0 ? `Workflow · ${summary.doneModules}/${summary.totalModules}` : 'Workflow';
              return h(
                'button',
                {
                  type: 'button',
                  className: 'rtl-nav-jump',
                  'data-rtl-workflow-jump': '1',
                  onClick: () => ctx.layout.selectPanel(PANEL_ID),
                  title: 'Mở sơ đồ Workflow RTL',
                },
                h(StateDot, { state: dotState }),
                h(IconBranchOutlineRegular, { size: 14 }),
                h('span', null, text)
              );
            }
          )
        );

        // 2b. Composer Model Popover toggles (`conversation.input.model.options`): Code Mode + Decision Mode (with green/red dot)
        function isChildSubagentSlot(props) {
          try {
            const addressedChild = props?.useSession?.((snapshot) => snapshot?.subagent !== null);
            const listedChild = props?.useSessions?.((st) => st?.byId?.[props.sessionId]?.origin === 'subagent');
            return Boolean(addressedChild || listedChild);
          } catch {
            return false;
          }
        }

        function ComposerCodeModeRow(props) {
          if (isChildSubagentSlot(props)) return null;
          const { featureFlags, configSaving } = useRtlStore();
          const checked = Boolean(featureFlags?.codeMode);
          return h(
            'button',
            {
              type: 'button',
              role: 'switch',
              'aria-checked': checked,
              className: 'rtl-composer-opt',
              'data-rtl-composer-codemode': '1',
              disabled: Boolean(props?.locked || configSaving),
              title: 'Toggle Code Mode (Programmatic Tool Calling via run_code)',
              onClick: () => void updateStudioConfig({ codeMode: !checked }),
            },
            h('span', { className: 'rtl-composer-opt-left' }, h('span', { className: 'rtl-composer-opt-label' }, 'Code Mode')),
            h(
              'span',
              { className: 'rtl-composer-opt-right' },
              h('span', { className: `rtl-mini-switch ${checked ? 'is-on' : ''}`, 'aria-hidden': 'true' }, h('span', { className: 'rtl-mini-switch-thumb' }))
            )
          );
        }

        function ComposerDecisionModeRow(props) {
          if (isChildSubagentSlot(props)) return null;
          const { featureFlags, configSaving } = useRtlStore();
          const checked = Boolean(featureFlags?.decisionModel);
          const conn = featureFlags?.decisionConfig?.connection;
          return h(
            'button',
            {
              type: 'button',
              role: 'switch',
              'aria-checked': checked,
              className: 'rtl-composer-opt',
              'data-rtl-composer-decision': '1',
              disabled: Boolean(props?.locked || configSaving),
              title: conn?.connected
                ? `Decision Mode (${conn.providerLabel || 'OpenRouter'} connected · ${featureFlags?.decisionModelId || 'liquid/d1.3-ultra'})`
                : `Decision Mode (${conn?.message || 'API key missing'})`,
              onClick: () => void updateStudioConfig({ decisionModel: !checked }),
            },
            h(
              'span',
              { className: 'rtl-composer-opt-left' },
              h('span', { className: 'rtl-composer-opt-label' }, 'Decision Mode'),
              h(DecisionConnDot, { conn })
            ),
            h(
              'span',
              { className: 'rtl-composer-opt-right' },
              h('span', { className: `rtl-mini-switch ${checked ? 'is-on' : ''}`, 'aria-hidden': 'true' }, h('span', { className: 'rtl-mini-switch-thumb' }))
            )
          );
        }

        ctx.slots.inject('conversation.input.model.options', () => {
          const offCode = ctx.slots.register(
            { name: 'conversation.input.model.options', id: 'rtl-code-mode', order: 10 },
            ComposerCodeModeRow
          );
          const offDecision = ctx.slots.register(
            { name: 'conversation.input.model.options', id: 'rtl-decision-mode', order: 20 },
            ComposerDecisionModeRow
          );
          return () => {
            offCode();
            offDecision();
          };
        });

        // 2c. Settings -> General group (`settings.general.group`): Enable Code Mode & Enable Decision Mode (with live dot)
        function Spec2RtlGeneralSettingsGroup() {
          const { featureFlags, configSaving } = useRtlStore();
          const codeMode = Boolean(featureFlags?.codeMode);
          const decisionMode = Boolean(featureFlags?.decisionModel);
          const decCfg = featureFlags?.decisionConfig || {};
          const conn = decCfg.connection || {};
          const connText = conn.connected
            ? `Connected · ${conn.providerLabel || 'OpenRouter'} (${decCfg.modelId || featureFlags?.decisionModelId || 'liquid/d1.3-ultra'})`
            : `${conn.message || 'API key missing'} — configure under Settings -> Models`;

          return h(
            'div',
            { 'data-rtl-general-group': '1' },
            h(
              'div',
              { className: 'rtl-gen-row', 'data-rtl-general-codemode': '1' },
              h(
                'div',
                { className: 'rtl-gen-copy' },
                h('div', { className: 'rtl-gen-title' }, 'Enable Code Mode'),
                h('div', { className: 'rtl-gen-desc' }, 'Run sandboxed TypeScript/JS batches (run_code) to cut LLM round trips and token usage.')
              ),
              h(
                'div',
                { className: 'rtl-gen-ctrl' },
                h(StudioSwitch, {
                  checked: codeMode,
                  disabled: configSaving,
                  label: 'Enable Code Mode',
                  onChange: (next) => void updateStudioConfig({ codeMode: next }),
                })
              )
            ),
            h(
              'div',
              { className: 'rtl-gen-row', 'data-rtl-general-decision': '1' },
              h(
                'div',
                { className: 'rtl-gen-copy' },
                h(
                  'div',
                  { className: 'rtl-gen-title' },
                  h('span', null, 'Enable Decision Mode'),
                  h(DecisionConnDot, { conn }),
                  h('span', { className: `rtl-dec-status ${conn.connected ? 'is-ok' : 'is-err'}` }, conn.connected ? 'Connected' : (conn.status === 'local_only' ? 'Local only' : 'Disconnected'))
                ),
                h('div', { className: 'rtl-gen-desc' }, `System-1 routing & compute tiering (${connText}).`)
              ),
              h(
                'div',
                { className: 'rtl-gen-ctrl' },
                h(DecisionConnDot, { conn }),
                h(StudioSwitch, {
                  checked: decisionMode,
                  disabled: configSaving,
                  label: 'Enable Decision Mode',
                  onChange: (next) => void updateStudioConfig({ decisionModel: next }),
                })
              )
            )
          );
        }

        ctx.slots.inject('settings.general.group', () =>
          ctx.slots.register(
            { name: 'settings.general.group', id: 'spec2rtl-studio', order: 5, label: 'Spec2RTL Studio' },
            Spec2RtlGeneralSettingsGroup
          )
        );

        // 2d. Settings -> Models dedicated Decision Model section (`settings.models.footer`)
        function Spec2RtlDecisionModelSettings() {
          const { featureFlags, configSaving } = useRtlStore();
          const decisionMode = Boolean(featureFlags?.decisionModel);
          const decCfg = featureFlags?.decisionConfig || {};
          const conn = decCfg.connection || {};

          const [editing, setEditing] = React.useState(false);
          const [providerChoice, setProviderChoice] = React.useState('openrouter_decisions');
          const [apiKeyDraft, setApiKeyDraft] = React.useState('');
          const [clearKeyFlag, setClearKeyFlag] = React.useState(false);
          const [modelDraft, setModelDraft] = React.useState(decCfg.modelId || 'liquid/d1.3-ultra');
          const [urlDraft, setUrlDraft] = React.useState(decCfg.apiUrl || 'https://openrouter.ai/api/alpha/decisions');
          const [testing, setTesting] = React.useState(false);
          const [testResult, setTestResult] = React.useState(null);
          const [saveError, setSaveError] = React.useState('');

          const openEditor = () => {
            const curUrl = decCfg.apiUrl || 'https://openrouter.ai/api/alpha/decisions';
            const curDriver = decCfg.driver || 'hybrid';
            if (curDriver === 'calibrated-local') {
              setProviderChoice('local');
            } else if (/openrouter\.ai\/api\/v1\/chat\/completions/i.test(curUrl)) {
              setProviderChoice('openrouter_chat');
            } else if (/openrouter\.ai/i.test(curUrl)) {
              setProviderChoice('openrouter_decisions');
            } else {
              setProviderChoice('custom');
            }
            setModelDraft(decCfg.modelId || 'liquid/d1.3-ultra');
            setUrlDraft(curUrl);
            setApiKeyDraft('');
            setClearKeyFlag(false);
            setTestResult(null);
            setSaveError('');
            setEditing(true);
          };

          const onProviderSelect = (nextChoice) => {
            setProviderChoice(nextChoice);
            setTestResult(null);
            if (nextChoice === 'openrouter_decisions') {
              setUrlDraft('https://openrouter.ai/api/alpha/decisions');
              if (!modelDraft || modelDraft === 'local-heuristic') setModelDraft('liquid/d1.3-ultra');
            } else if (nextChoice === 'openrouter_chat') {
              setUrlDraft('https://openrouter.ai/api/v1/chat/completions');
              if (!modelDraft || modelDraft === 'local-heuristic') setModelDraft('liquid/lfm-2.5-1.2b-instruct:free');
            }
          };

          const resolvedDriver = providerChoice === 'local' ? 'calibrated-local' : 'hybrid';
          const providerDisplayName =
            decCfg.providerPreset === 'local'
              ? 'Local Heuristic'
              : decCfg.providerPreset === 'custom'
                ? 'Custom Decision API'
                : 'OpenRouter';

          const onTest = async () => {
            setTesting(true);
            setSaveError('');
            try {
              const res = await testDecisionEndpoint({
                driver: resolvedDriver,
                apiUrl: urlDraft.trim(),
                modelId: modelDraft.trim(),
                ...(apiKeyDraft.trim() ? { apiKey: apiKeyDraft.trim() } : {}),
                ...(clearKeyFlag ? { clearApiKey: true } : {}),
              });
              setTestResult(res?.connection || { connected: false, message: res?.error || 'Test failed' });
            } finally {
              setTesting(false);
            }
          };

          const onSave = async () => {
            setSaveError('');
            const patch = {
              decisionDriver: resolvedDriver,
              decisionModelId: modelDraft.trim() || 'liquid/d1.3-ultra',
              decisionApiUrl: urlDraft.trim() || 'https://openrouter.ai/api/alpha/decisions',
              testConnection: true,
            };
            if (clearKeyFlag) {
              patch.clearDecisionApiKey = true;
            } else if (apiKeyDraft.trim()) {
              patch.decisionApiKey = apiKeyDraft.trim();
            }
            const res = await updateStudioConfig(patch);
            if (res?.ok) {
              setEditing(false);
              setApiKeyDraft('');
              setClearKeyFlag(false);
              setTestResult(null);
            } else {
              setSaveError(res?.error || 'Failed to save Decision Model settings.');
            }
          };

          const statusOk = Boolean(conn.connected);
          const statusLabel = statusOk
            ? `Connected${conn.latencyMs ? ` (${conn.latencyMs}ms)` : ''}`
            : (conn.message || 'API key missing');

          return h(
            'section',
            { className: 'rtl-dec-section', 'data-rtl-decision-settings': '1' },
            h('h2', { className: 'rtl-dec-heading' }, 'Decision Model'),
            h('p', { className: 'rtl-dec-intro' }, 'Dedicated System-1 routing model (e.g. OpenRouter) used when Decision Mode is enabled.'),
            h(
              'div',
              { className: `rtl-dec-card ${editing ? 'is-open' : ''}` },
              h(
                'div',
                { className: 'rtl-dec-head' },
                h(
                  'div',
                  { className: 'rtl-dec-identity' },
                  h('span', { className: 'rtl-dec-name' }, providerDisplayName),
                  h('span', { className: 'rtl-dec-tag' }, 'Decision'),
                  h(
                    'span',
                    { className: `rtl-dec-status ${statusOk ? 'is-ok' : 'is-err'}`, 'data-rtl-decision-status': statusOk ? 'connected' : 'disconnected' },
                    h(DecisionConnDot, { conn }),
                    h('span', null, statusLabel)
                  )
                ),
                h(
                  'div',
                  { className: 'rtl-dec-actions' },
                  h(StudioSwitch, {
                    checked: decisionMode,
                    disabled: configSaving,
                    label: 'Enable Decision Mode',
                    title: statusOk ? 'Decision Model connected' : `Decision Model not connected (${statusLabel})`,
                    onChange: (next) => void updateStudioConfig({ decisionModel: next }),
                  }),
                  !editing
                    ? h(
                        'button',
                        {
                          type: 'button',
                          className: 'rtl-dec-btn',
                          'data-rtl-decision-edit': '1',
                          onClick: openEditor,
                        },
                        'Edit'
                      )
                    : null
                )
              ),
              !editing
                ? h(
                    'div',
                    { className: 'rtl-dec-submeta' },
                    `Model: ${decCfg.modelId || 'liquid/d1.3-ultra'} · Endpoint: ${decCfg.apiUrl || 'https://openrouter.ai/api/alpha/decisions'}${decCfg.hasApiKey && decCfg.apiKeyHint ? ` · Key: ${decCfg.apiKeyHint}` : ''}`
                  )
                : h(
                    'div',
                    { className: 'rtl-dec-form', 'data-rtl-decision-editor': '1' },
                    h(
                      'label',
                      { className: 'rtl-dec-field' },
                      h('span', { className: 'rtl-dec-label' }, 'Provider'),
                      h(
                        'select',
                        {
                          className: 'rtl-dec-select',
                          'data-rtl-decision-provider': '1',
                          value: providerChoice,
                          onChange: (e) => onProviderSelect(e.target.value),
                        },
                        h('option', { value: 'openrouter_decisions' }, 'OpenRouter Decisions API (Recommended)'),
                        h('option', { value: 'openrouter_chat' }, 'OpenRouter Chat Completions API'),
                        h('option', { value: 'custom' }, 'Custom OpenAI-Compatible / Decisions Endpoint'),
                        h('option', { value: 'local' }, 'Local Heuristic Only (Offline)')
                      )
                    ),
                    providerChoice !== 'local'
                      ? h(
                          React.Fragment,
                          null,
                          h(
                            'label',
                            { className: 'rtl-dec-field' },
                            h('span', { className: 'rtl-dec-label' }, 'API Key'),
                            h(
                              'div',
                              { className: 'rtl-dec-key-row' },
                              h('input', {
                                type: 'password',
                                className: 'rtl-dec-input',
                                'data-rtl-decision-apikey': '1',
                                autoComplete: 'off',
                                value: apiKeyDraft,
                                placeholder: clearKeyFlag
                                  ? 'Key will be cleared on Save'
                                  : (decCfg.hasApiKey ? `Saved (${decCfg.apiKeyHint || '••••'}) — enter new key to replace` : 'sk-or-v1-...'),
                                onChange: (e) => {
                                  setApiKeyDraft(e.target.value);
                                  if (e.target.value) setClearKeyFlag(false);
                                },
                              }),
                              decCfg.hasApiKey && !clearKeyFlag
                                ? h(
                                    'button',
                                    {
                                      type: 'button',
                                      className: 'rtl-dec-btn',
                                      onClick: () => {
                                        setApiKeyDraft('');
                                        setClearKeyFlag(true);
                                      },
                                    },
                                    'Clear'
                                  )
                                : null
                            )
                          ),
                          h(
                            'label',
                            { className: 'rtl-dec-field' },
                            h('span', { className: 'rtl-dec-label' }, 'Decision Model ID'),
                            h('input', {
                              type: 'text',
                              className: 'rtl-dec-input',
                              'data-rtl-decision-model': '1',
                              value: modelDraft,
                              placeholder: 'liquid/d1.3-ultra',
                              onChange: (e) => setModelDraft(e.target.value),
                            })
                          ),
                          h(
                            'label',
                            { className: 'rtl-dec-field' },
                            h('span', { className: 'rtl-dec-label' }, 'Endpoint URL'),
                            h('input', {
                              type: 'text',
                              className: 'rtl-dec-input',
                              'data-rtl-decision-url': '1',
                              value: urlDraft,
                              placeholder: 'https://openrouter.ai/api/alpha/decisions',
                              onChange: (e) => setUrlDraft(e.target.value),
                            })
                          )
                        )
                      : null,
                    testResult
                      ? h(
                          'div',
                          { className: `rtl-dec-banner ${testResult.connected ? 'is-ok' : 'is-err'}`, 'data-rtl-decision-test-result': '1' },
                          h(DecisionConnDot, { conn: testResult }),
                          h(
                            'span',
                            null,
                            testResult.connected
                              ? `Connection verified (${testResult.providerLabel || 'API'}${testResult.latencyMs ? ` · ${testResult.latencyMs}ms` : ''})`
                              : `Connection failed: ${testResult.message || 'Unreachable'}`
                          )
                        )
                      : null,
                    saveError
                      ? h('div', { className: 'rtl-dec-banner is-err' }, saveError)
                      : null,
                    h(
                      'div',
                      { className: 'rtl-dec-footer' },
                      h(
                        'button',
                        {
                          type: 'button',
                          className: 'rtl-dec-btn',
                          'data-rtl-decision-test-btn': '1',
                          disabled: testing || configSaving,
                          onClick: () => void onTest(),
                        },
                        testing ? 'Testing...' : 'Test connection'
                      ),
                      h(
                        'div',
                        { className: 'rtl-dec-footer-right' },
                        h(
                          'button',
                          {
                            type: 'button',
                            className: 'rtl-dec-btn',
                            disabled: configSaving,
                            onClick: () => {
                              setEditing(false);
                              setTestResult(null);
                              setSaveError('');
                            },
                          },
                          'Cancel'
                        ),
                        h(
                          'button',
                          {
                            type: 'button',
                            className: 'rtl-dec-btn is-primary',
                            'data-rtl-decision-save-btn': '1',
                            disabled: configSaving || testing,
                            onClick: () => void onSave(),
                          },
                          configSaving ? 'Saving...' : 'Save'
                        )
                      )
                    )
                  )
            )
          );
        }

        ctx.slots.inject('settings.models.footer', () =>
          ctx.slots.register(
            { name: 'settings.models.footer', id: 'spec2rtl-decision-model', order: 10 },
            Spec2RtlDecisionModelSettings
          )
        );

        // 3. Taste-Skill Schematic Canvas + Asymmetric pElbow Bus + Gradient Comet Ripple
        ctx.slots.inject('main', () =>
          ctx.slots.register(
            { name: 'main', key: PANEL_ID },
            function RtlWorkflowPage() {
              const { snap, featureFlags, configSaving, connected: isLive, selectedCwd: curSelectedCwd } = useRtlStore();
              const kitchen = snap?.kitchen || {
                zones: [],
                nodes: [],
                edges: [],
                bounds: { width: 1424, height: 548 },
                summary: {},
                pipeline: { percent: 0, activeAction: 'Đang kết nối...', stages: [] },
              };
              const zones = kitchen.zones || [];
              const nodes = kitchen.nodes || [];
              const edges = kitchen.edges || [];
              const pipeline = kitchen.pipeline || { percent: 0, activeAction: '', stages: [] };
              const sum = kitchen.summary || {};

              const [selectedNodeId, setSelectedNodeId] = React.useState(null);
              const [selectedModuleFilter, setSelectedModuleFilter] = React.useState('all');
              const [inspectorOpen, setInspectorOpen] = React.useState(false);
              const [inspectorTab, setInspectorTab] = React.useState('detail');
              const [expandedNotes, setExpandedNotes] = React.useState(() => Object.create(null));
              const [previewFile, setPreviewFile] = React.useState(null);
              const [view, setView] = React.useState({ x: 24, y: 24, zoom: 0.9 });
              const [panning, setPanning] = React.useState(false);
              const [hoveredNodeId, setHoveredNodeId] = React.useState(null);
              const [hoveredEdgeId, setHoveredEdgeId] = React.useState(null);
              const [paused, setPaused] = React.useState(() =>
                typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
              );
              const [replayActive, setReplayActive] = React.useState(false);

              const viewportRef = React.useRef(null);
              const panOriginRef = React.useRef(null);
              const manualCameraRef = React.useRef(false);
              const didInitFitRef = React.useRef(false);
              const lastPacketSeqRef = React.useRef(null);
              const lastSeqWsRef = React.useRef('');
              const autoStartedWsRef = React.useRef(null);
              const replayEndTimerRef = React.useRef(null);

              // Direct DOM refs for silky 60fps gradient-comet rendering without React churn
              const clockOriginRef = React.useRef(typeof performance !== 'undefined' ? performance.now() : 0);
              const edgeDomRefs = React.useRef(Object.create(null));
              const nodeDomRefs = React.useRef(Object.create(null));
              const pillDomRefs = React.useRef(Object.create(null));

              const fitToViewport = React.useCallback((resetManual = true) => {
                if (resetManual) manualCameraRef.current = false;
                const el = viewportRef.current;
                const bounds = kitchen.bounds || { width: 1424, height: 548 };
                if (!el) return;
                const rect = el.getBoundingClientRect();
                if (rect.width <= 40 || rect.height <= 40) return;
                const z = Math.min(
                  1,
                  Math.max(0.28, Math.min((rect.width - 24) / bounds.width, (rect.height - 28) / bounds.height))
                );
                const zoom = Math.floor(z * 100) / 100;
                const x = Math.max(12, Math.round((rect.width - bounds.width * zoom) / 2));
                const y = Math.max(12, Math.round((rect.height - bounds.height * zoom) / 2));
                setView({ x, y, zoom });
              }, [kitchen.bounds?.width, kitchen.bounds?.height]);

              const triggerCascadeReplay = React.useCallback(() => {
                setPaused(false);
                setReplayActive(true);
                clockOriginRef.current = typeof performance !== 'undefined' ? performance.now() : 0;
                if (replayEndTimerRef.current) clearTimeout(replayEndTimerRef.current);
                replayEndTimerRef.current = setTimeout(() => setReplayActive(false), Math.round(CYCLE_SEC * 1000));
              }, []);

              React.useEffect(() => () => {
                if (replayEndTimerRef.current) clearTimeout(replayEndTimerRef.current);
              }, []);

              // Keep camera fixed when switching workspaces; only auto-fit on first mount & container resize
              React.useLayoutEffect(() => {
                const el = viewportRef.current;
                if (!el) return undefined;
                if (!didInitFitRef.current) {
                  didInitFitRef.current = true;
                  fitToViewport(true);
                }
                if (typeof ResizeObserver === 'undefined') return undefined;
                const obs = new ResizeObserver(() => {
                  if (!manualCameraRef.current) fitToViewport(false);
                });
                obs.observe(el);
                return () => obs.disconnect();
              }, [fitToViewport]);

              React.useEffect(() => {
                setSelectedModuleFilter('all');
                setPreviewFile(null);
              }, [selectedNodeId, snap?.workspace]);

              const toggleExpandedNote = React.useCallback((noteKey) => {
                setExpandedNotes((prev) => ({ ...prev, [noteKey]: !prev[noteKey] }));
              }, []);

              const openFilePreview = React.useCallback(async (relPath, section = 'handoff') => {
                if (!relPath) return;
                if (previewFile && previewFile.path === relPath && !previewFile.loading) {
                  setPreviewFile(null);
                  return;
                }
                const effCwd = curSelectedCwd || snap?.workspace || '';
                setPreviewFile({ path: relPath, section, loading: true, content: '', size: 0, truncated: false, error: null });
                try {
                  const qs = new URLSearchParams();
                  if (effCwd) qs.set('cwd', effCwd);
                  qs.set('path', relPath);
                  const res = await fetch(`/api/rtl-studio/file?${qs.toString()}`, { cache: 'no-store' });
                  const data = await res.json();
                  if (!res.ok || !data?.ok) {
                    setPreviewFile({ path: relPath, section, loading: false, content: '', size: 0, truncated: false, error: data?.error || `HTTP ${res.status}` });
                    return;
                  }
                  setPreviewFile({
                    path: data.path || relPath,
                    section,
                    loading: false,
                    content: data.content || '',
                    size: data.size || 0,
                    truncated: Boolean(data.truncated),
                    error: null,
                  });
                } catch (err) {
                  setPreviewFile({ path: relPath, section, loading: false, content: '', size: 0, truncated: false, error: err?.message || 'Fetch error' });
                }
              }, [previewFile, curSelectedCwd, snap?.workspace]);

              React.useEffect(() => {
                const wsKey = `${snap?.workspace || ''}`;
                if (snap?.workspace && nodes.some((n) => n.status === 'running') && autoStartedWsRef.current !== wsKey) {
                  autoStartedWsRef.current = wsKey;
                  triggerCascadeReplay();
                }
              }, [snap?.workspace, nodes, triggerCascadeReplay]);

              React.useEffect(() => {
                const wsKey = `${snap?.workspace || ''}`;
                const seq = Number(kitchen.lastPacketEvent?.seq || 0);
                if (!wsKey) return;
                if (lastSeqWsRef.current !== wsKey) {
                  lastSeqWsRef.current = wsKey;
                  lastPacketSeqRef.current = seq;
                  return;
                }
                if (lastPacketSeqRef.current == null) {
                  lastPacketSeqRef.current = seq;
                  return;
                }
                if (seq > lastPacketSeqRef.current) {
                  lastPacketSeqRef.current = seq;
                  triggerCascadeReplay();
                }
              }, [snap?.workspace, kitchen.lastPacketEvent?.seq, triggerCascadeReplay]);

              React.useEffect(() => {
                if (!nodes.length) return;
                if (!selectedNodeId || !nodes.some((n) => n.id === selectedNodeId)) {
                  setSelectedNodeId(kitchen.activeStationId || nodes[0].id);
                }
              }, [nodes, selectedNodeId, kitchen.activeStationId]);

              // Staggered 3.4s gradient-comet rAF engine (adapted cleanly from taste-skill/assets/diagrams/diagram.js)
              React.useEffect(() => {
                const activeEdges = edges.filter((e) => e.packet?.status !== 'standby');
                const maxHop = Math.max(1, ...activeEdges.map((e) => Number(e.hopOrder ?? 0)));
                const hopDur = 0.56;
                const hopStep = Math.min(0.42, (CYCLE_SEC - 1.0 - hopDur) / Math.max(1, maxHop));

                const renderAt = (lt) => {
                  const hitSet = new Set();
                  edges.forEach((edge) => {
                    const dom = edgeDomRefs.current[edge.id];
                    if (!dom || !dom.line) return;
                    const pill = pillDomRefs.current[edge.id];
                    const isStandby = edge.packet?.status === 'standby';
                    if (isStandby) {
                      if (dom.group) dom.group.classList.remove('is-run');
                      if (dom.lit) dom.lit.style.strokeOpacity = '0';
                      if (dom.spark) dom.spark.style.opacity = '0';
                      if (dom.halo) dom.halo.style.opacity = '0';
                      if (pill) pill.classList.remove('in-transit');
                      return;
                    }
                    let len = 0;
                    try {
                      if (typeof dom.line.getTotalLength === 'function') len = dom.line.getTotalLength();
                    } catch {
                      len = 0;
                    }
                    if (!len || !Number.isFinite(len)) return;

                    const t0 = Number(edge.hopOrder ?? 0) * hopStep;
                    const dt = lt - t0;
                    const inLiveTransit = edge.packet?.status === 'in_transit';

                    if (dt >= 0 && dt <= hopDur) {
                      const u = dt / hopDur;
                      const p = easeTravel(u) * len;
                      const tailLen = Math.min(68, Math.max(26, len * 0.36));
                      const trailStart = Math.max(0, p - tailLen);
                      const segLen = Math.max(2, p - trailStart);

                      try {
                        const hd = dom.line.getPointAtLength(Math.max(0, Math.min(len, p)));
                        const td = dom.line.getPointAtLength(Math.max(0, Math.min(len, trailStart)));
                        if (dom.grad && Math.hypot(hd.x - td.x, hd.y - td.y) > 0.5) {
                          dom.grad.setAttribute('x1', td.x.toFixed(1));
                          dom.grad.setAttribute('y1', td.y.toFixed(1));
                          dom.grad.setAttribute('x2', hd.x.toFixed(1));
                          dom.grad.setAttribute('y2', hd.y.toFixed(1));
                        }
                        if (dom.spark && dom.halo) {
                          const sa = Math.min(1, p / 10) * Math.min(1, (1 - u) * 5);
                          dom.spark.setAttribute('cx', hd.x.toFixed(1));
                          dom.spark.setAttribute('cy', hd.y.toFixed(1));
                          dom.halo.setAttribute('cx', hd.x.toFixed(1));
                          dom.halo.setAttribute('cy', hd.y.toFixed(1));
                          dom.spark.style.opacity = String(sa);
                          dom.halo.style.opacity = String(sa);
                        }
                      } catch {
                        // safe fallback if detached mid-render
                      }
                      if (dom.comet && dom.glow) {
                        const dash = `${segLen.toFixed(1)} ${(len + 20).toFixed(1)}`;
                        const off = `${(-trailStart).toFixed(1)}`;
                        dom.comet.setAttribute('stroke-dasharray', dash);
                        dom.comet.setAttribute('stroke-dashoffset', off);
                        dom.glow.setAttribute('stroke-dasharray', dash);
                        dom.glow.setAttribute('stroke-dashoffset', off);
                      }
                      if (dom.lit) dom.lit.style.strokeOpacity = String(Math.min(0.45, u * 0.8));
                      if (dom.group) dom.group.classList.add('is-run');
                      if (pill) pill.classList.add('in-transit');
                      if (u > 0.62) hitSet.add(edge.to);
                    } else {
                      if (dom.group) dom.group.classList.remove('is-run');
                      if (dom.spark) dom.spark.style.opacity = '0';
                      if (dom.halo) dom.halo.style.opacity = '0';
                      if (pill) pill.classList.toggle('in-transit', inLiveTransit);
                      let litOp = inLiveTransit ? 0.55 : 0;
                      if (dt > hopDur && lt < CYCLE_SEC - 0.35) {
                        const after = dt - hopDur;
                        litOp = Math.max(litOp, after < 0.45 ? 0.45 : Math.max(0, 0.45 * (1 - (after - 0.45) / 0.7)));
                        if (after < 0.7) hitSet.add(edge.to);
                      }
                      if (dom.lit) dom.lit.style.strokeOpacity = String(litOp.toFixed(2));
                    }
                  });
                  nodes.forEach((n) => {
                    const nd = nodeDomRefs.current[n.id];
                    if (nd) nd.classList.toggle('is-hit', hitSet.has(n.id));
                  });
                };

                const anyNodeRunning = nodes.some((n) => n.status === 'running');
                if (paused || (!anyNodeRunning && !replayActive)) {
                  renderAt(paused && anyNodeRunning ? CYCLE_SEC * 0.46 : -10);
                  return undefined;
                }
                let rafId = 0;
                const step = (now) => {
                  const elapsed = Math.max(0, (now - clockOriginRef.current) / 1000);
                  renderAt(elapsed % CYCLE_SEC);
                  rafId = requestAnimationFrame(step);
                };
                rafId = requestAnimationFrame(step);
                return () => cancelAnimationFrame(rafId);
              }, [edges, nodes, paused, replayActive]);

              const selectedNode = nodes.find((n) => n.id === selectedNodeId) || nodes[0] || null;
              const edaTools = snap?.edaTools || {};
              const costSummary = snap?.costSummary || null;
              const toggleFeatureFlag = (patch) => updateStudioConfig(patch);

              // Hover focus set (connected edges + endpoint nodes)
              const hasHover = Boolean(hoveredNodeId || hoveredEdgeId);
              const focusNodeIds = new Set();
              const focusEdgeIds = new Set();
              if (hoveredEdgeId) {
                const he = edges.find((e) => e.id === hoveredEdgeId);
                if (he) {
                  focusEdgeIds.add(he.id);
                  focusNodeIds.add(he.from);
                  focusNodeIds.add(he.to);
                }
              } else if (hoveredNodeId) {
                focusNodeIds.add(hoveredNodeId);
                edges.forEach((e) => {
                  if (e.from === hoveredNodeId || e.to === hoveredNodeId) {
                    focusEdgeIds.add(e.id);
                    focusNodeIds.add(e.from);
                    focusNodeIds.add(e.to);
                  }
                });
              }

              const onCanvasPointerDown = (ev) => {
                if (ev.button !== 0 && ev.button !== 1) return;
                if (ev.target.closest?.('[data-rtl-node], [data-rtl-edge-pill], button, select')) return;
                ev.currentTarget.setPointerCapture?.(ev.pointerId);
                panOriginRef.current = { pointerId: ev.pointerId, startX: ev.clientX, startY: ev.clientY, baseX: view.x, baseY: view.y };
                manualCameraRef.current = true;
                setPanning(true);
              };

              const onCanvasPointerMove = (ev) => {
                const p = panOriginRef.current;
                if (!p || p.pointerId !== ev.pointerId) return;
                setView((prev) => ({
                  ...prev,
                  x: p.baseX + (ev.clientX - p.startX),
                  y: p.baseY + (ev.clientY - p.startY),
                }));
              };

              const endPan = (ev) => {
                const p = panOriginRef.current;
                if (!p || (ev && p.pointerId !== ev.pointerId)) return;
                panOriginRef.current = null;
                setPanning(false);
              };

              const onCanvasWheel = (ev) => {
                manualCameraRef.current = true;
                if (ev.ctrlKey || ev.metaKey) {
                  ev.preventDefault();
                  const delta = ev.deltaY < 0 ? 0.08 : -0.08;
                  setView((prev) => ({ ...prev, zoom: Math.min(1.6, Math.max(0.28, Math.round((prev.zoom + delta) * 100) / 100)) }));
                  return;
                }
                setView((prev) => ({ ...prev, x: prev.x - ev.deltaX, y: prev.y - ev.deltaY }));
              };

              const upstreamEdges = selectedNode ? edges.filter((e) => e.to === selectedNode.id) : [];
              const downstreamEdges = selectedNode ? edges.filter((e) => e.from === selectedNode.id) : [];
              const moduleItems = selectedNode?.moduleItems || [];
              const activeModItem = moduleItems.find((m) => m.name === selectedModuleFilter) || null;
              const displayedNote = activeModItem
                ? cleanNoteText(`${activeModItem.summary}\n${activeModItem.thinkingNote || ''}`)
                : cleanNoteText(selectedNode?.thinkingNote);
              const displayedCalls = activeModItem
                ? (activeModItem.toolCalls || [])
                : (selectedNode?.toolCalls || []);
              const execMeta = executorDisplayMeta(selectedNode);

              const renderExpandableNote = (noteKey, rawText, fallbackText = '') => {
                const body = cleanNoteText(rawText) || fallbackText;
                if (!body) return null;
                const isLong = body.length > 170 || body.split('\n').length > 5;
                const isExpanded = Boolean(expandedNotes[noteKey]);
                return h(
                  'div',
                  { className: 'rtl-note-wrap' },
                  h('pre', { className: `rtl-wf-thinking ${isExpanded ? 'is-expanded' : ''}`, 'data-rtl-note': noteKey }, body),
                  isLong
                    ? h(
                        'div',
                        { className: 'rtl-note-bar' },
                        h(
                          'button',
                          {
                            type: 'button',
                            className: 'rtl-mini-btn',
                            'data-rtl-expand-note': noteKey,
                            onClick: () => toggleExpandedNote(noteKey),
                          },
                          isExpanded ? 'Collapse' : 'Expand'
                        )
                      )
                    : null
                );
              };

              const renderArtifactRow = (item, keyVal, section) => {
                const relFile = extractWorkspaceFilePath(item);
                if (!relFile) {
                  return h('div', { key: keyVal, className: 'rtl-insp-row' }, item);
                }
                const isOpen = previewFile?.path === relFile;
                return h(
                  'button',
                  {
                    key: keyVal,
                    type: 'button',
                    className: `rtl-file-btn ${isOpen ? 'active' : ''}`,
                    'data-rtl-file-btn': relFile,
                    onClick: () => void openFilePreview(relFile, section),
                    title: `Preview ${relFile}`,
                  },
                  h('span', { className: 'rtl-file-btn-txt' }, item),
                  h('span', { className: 'rtl-file-tag' }, isOpen ? 'Hide' : 'View')
                );
              };

              const renderFilePreviewCard = (section) => {
                if (!previewFile || previewFile.section !== section) return null;
                return h(
                  'div',
                  { className: 'rtl-file-preview', 'data-rtl-file-preview': previewFile.path },
                  h(
                    'div',
                    { className: 'rtl-file-preview-head' },
                    h(
                      'span',
                      { style: { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } },
                      `${previewFile.path}${previewFile.size ? ` (${previewFile.size} B${previewFile.truncated ? ', 24KB max' : ''})` : ''}`
                    ),
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'rtl-mini-btn',
                        'data-rtl-file-close': '1',
                        onClick: () => setPreviewFile(null),
                      },
                      'Close'
                    )
                  ),
                  previewFile.loading
                    ? h('div', { className: 'rtl-insp-row muted' }, 'Loading file...')
                    : previewFile.error
                      ? h('div', { className: 'rtl-insp-row', style: { color: 'var(--u-danger)' } }, previewFile.error)
                      : h('pre', { className: 'rtl-wf-thinking is-expanded', 'data-rtl-file-content': '1' }, previewFile.content || '(empty file)')
                );
              };

              return h(
                'section',
                { className: 'rtl-wf-page', 'data-rtl-workflow-page': '1' },

                // Band 1: Clean architectural toolbar (title + ws left, controls right)
                h(
                  'header',
                  { className: 'rtl-wf-topbar' },
                  h(
                    'div',
                    { className: 'rtl-wf-bar-left' },
                    h('h1', { className: 'rtl-wf-title' }, 'RTL Workflow'),
                    h(
                      'select',
                      {
                        className: 'rtl-wf-select',
                        'data-rtl-ws-select': '1',
                        'aria-label': 'Chọn workspace',
                        value: curSelectedCwd,
                        onFocus: () => void fetchSnapshotOnce(),
                        onChange: (e) => selectWorkspace(e.target.value),
                      },
                      h('option', { value: '' }, `Auto (${snap?.isNoWorkspace ? 'Not work in workspace' : wsShortName(snap?.workspace)})`),
                      (snap?.availableWorkspaces || []).map((w) =>
                        h('option', { key: w.path, value: w.path }, w.title || wsShortName(w.path))
                      )
                    )
                  ),

                  h(
                    'div',
                    { className: 'rtl-wf-controls' },
                    h(
                      'button',
                      {
                        type: 'button',
                        className: `rtl-btn ${featureFlags.codeMode ? 'is-active' : ''}`,
                        'data-rtl-toggle-codemode': '1',
                        disabled: configSaving,
                        title: 'Toggle Cloudflare/Claude-style Code Mode (TypeScript PTC run_code)',
                        onClick: () => void toggleFeatureFlag({ codeMode: !featureFlags.codeMode }),
                      },
                      `Code Mode: ${featureFlags.codeMode ? 'ON' : 'OFF'}`
                    ),
                    h(
                      'button',
                      {
                        type: 'button',
                        className: `rtl-btn ${featureFlags.decisionModel ? 'is-active' : ''}`,
                        'data-rtl-toggle-decision': '1',
                        disabled: configSaving,
                        title: featureFlags.decisionConfig?.connection?.connected
                          ? `Decision Model connected (${featureFlags.decisionConfig.connection.providerLabel || 'OpenRouter'} · ${featureFlags.decisionModelId || 'liquid/d1.3-ultra'})`
                          : `Decision Model not connected (${featureFlags.decisionConfig?.connection?.message || 'API key missing'})`,
                        onClick: () => void toggleFeatureFlag({ decisionModel: !featureFlags.decisionModel }),
                      },
                      h(DecisionConnDot, { conn: featureFlags.decisionConfig?.connection }),
                      h('span', null, `Decision: ${featureFlags.decisionModel ? 'ON' : 'OFF'}`)
                    ),
                    h(
                      'button',
                      {
                        type: 'button',
                        className: `rtl-btn ${replayActive ? 'is-active' : ''}`,
                        'data-rtl-replay-btn': '1',
                        onClick: triggerCascadeReplay,
                      },
                      replayActive ? 'Replaying...' : 'Replay Flow'
                    ),
                    h(
                      'div',
                      { className: 'rtl-wf-zoom-pill' },
                      h(
                        'button',
                        {
                          type: 'button',
                          className: 'rtl-wf-zoom-btn',
                          'aria-label': 'Zoom out',
                          onClick: () => {
                            manualCameraRef.current = true;
                            setView((v) => ({ ...v, zoom: Math.max(0.28, Math.round((v.zoom - 0.1) * 100) / 100) }));
                          },
                        },
                        '−'
                      ),
                      h('span', { className: 'rtl-wf-zoom-val' }, `${Math.round(view.zoom * 100)}%`),
                      h(
                        'button',
                        {
                          type: 'button',
                          className: 'rtl-wf-zoom-btn',
                          'aria-label': 'Zoom in',
                          onClick: () => {
                            manualCameraRef.current = true;
                            setView((v) => ({ ...v, zoom: Math.min(1.6, Math.round((v.zoom + 0.1) * 100) / 100) }));
                          },
                        },
                        '+'
                      ),
                      h(
                        'button',
                        {
                          type: 'button',
                          className: 'rtl-wf-zoom-btn',
                          'data-rtl-fit-btn': '1',
                          onClick: () => fitToViewport(true),
                        },
                        'Fit'
                      )
                    ),
                    h(
                      'button',
                      {
                        type: 'button',
                        className: `rtl-btn ${inspectorOpen && inspectorTab === 'telemetry' ? 'is-active' : ''}`,
                        'data-rtl-telemetry-btn': '1',
                        onClick: () => {
                          setInspectorTab('telemetry');
                          setInspectorOpen(true);
                        },
                      },
                      'Telemetry'
                    ),
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'rtl-btn',
                        'data-rtl-toggle-inspector': '1',
                        onClick: () => setInspectorOpen((v) => !v),
                      },
                      inspectorOpen ? 'Hide Inspector' : 'Inspector'
                    ),
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'rtl-btn',
                        onClick: () => ctx.layout.selectPanel(null),
                      },
                      'Chat'
                    )
                  )
                ),

                // Band 2: Status Bar 1 (5-stage connected pipeline rail)
                h(
                  'div',
                  { className: 'rtl-stage-strip', 'data-rtl-stage-strip': '1' },
                  h(
                    'div',
                    { className: 'rtl-stage-pills' },
                    (pipeline.stages || []).map((st, idx) =>
                      h(
                        React.Fragment,
                        { key: st.id },
                        idx > 0 ? h('span', { className: 'rtl-stage-link' }) : null,
                        h(
                          'button',
                          {
                            type: 'button',
                            className: `rtl-stage-pill ${st.status} ${selectedNode?.id === st.targetNodeId && inspectorOpen ? 'is-sel' : ''}`,
                            onClick: () => {
                              if (st.targetNodeId) {
                                setSelectedNodeId(st.targetNodeId);
                                setInspectorOpen(true);
                              }
                            },
                          },
                          h(StatusRing, { status: st.status }),
                          h('span', null, st.label)
                        )
                      )
                    )
                  ),
                  h(
                    'div',
                    { className: 'rtl-overall-bar-wrap' },
                    h(
                      'div',
                      { className: 'rtl-overall-track' },
                      h('div', {
                        className: `rtl-overall-fill ${pipeline.percent < 100 && pipeline.percent > 0 ? 'running' : ''}`,
                        style: { width: `${Math.min(100, Math.max(0, Number(pipeline.percent ?? 0)))}%` },
                      })
                    ),
                    h('span', { className: 'rtl-overall-pct' }, `${pipeline.percent ?? 0}%`)
                  )
                ),

                // Main Split: Fixed Schematic Canvas + Flat Inspector Drawer
                h(
                  'div',
                  { className: 'rtl-wf-body' },
                  h(
                    'div',
                    {
                      ref: viewportRef,
                      className: `rtl-wf-canvas ${panning ? 'panning' : ''}`,
                      'data-rtl-canvas-viewport': '1',
                      'data-pan-x': Math.round(view.x),
                      'data-pan-y': Math.round(view.y),
                      'data-zoom': view.zoom,
                      onPointerDown: onCanvasPointerDown,
                      onPointerMove: onCanvasPointerMove,
                      onPointerUp: endPan,
                      onPointerCancel: endPan,
                      onWheel: onCanvasWheel,
                    },
                    h(
                      'div',
                      {
                        className: `rtl-wf-world ${hasHover ? 'is-focus' : ''}`,
                        'data-rtl-canvas-world': '1',
                        style: {
                          width: `${kitchen.bounds?.width || 1424}px`,
                          height: `${kitchen.bounds?.height || 548}px`,
                          transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`,
                        },
                      },
                      // 5 Architectural Zones
                      zones.map((z) =>
                        h(
                          'div',
                          {
                            key: z.id,
                            className: `rtl-wf-zone is-${z.tone || 'stage'}`,
                            'data-rtl-zone': z.id,
                            style: { left: `${z.x}px`, top: `${z.y}px`, width: `${z.width}px`, height: `${z.height}px` },
                          },
                          h(
                            'div',
                            { className: 'rtl-wf-zone-head' },
                            h('span', { className: 'rtl-wf-zone-title' }, `${z.code}. ${z.title}`),
                            z.layerTag ? h('span', { className: 'rtl-wf-zone-tag', title: z.layerTag }, z.layerTag) : null
                          )
                        )
                      ),
                      h(
                        'svg',
                        {
                          className: 'rtl-wf-edges-svg',
                          width: kitchen.bounds?.width || 1424,
                          height: kitchen.bounds?.height || 548,
                        },
                        h(
                          'defs',
                          null,
                          edges.map((edge, idx) => {
                            const gradId = `rtl-comet-${idx}-${edge.id.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
                            return h(
                              'linearGradient',
                              {
                                key: gradId,
                                id: gradId,
                                gradientUnits: 'userSpaceOnUse',
                                ref: (el) => {
                                  const slot = (edgeDomRefs.current[edge.id] ||= {});
                                  slot.grad = el;
                                },
                              },
                              h('stop', { offset: '0%', className: 'dg-c0' }),
                              h('stop', { offset: '55%', className: 'dg-c1' }),
                              h('stop', { offset: '100%', className: 'dg-c2' })
                            );
                          })
                        ),
                        edges.map((edge, idx) => {
                          const pathD = routeEdgePath(edge);
                          const gradId = `rtl-comet-${idx}-${edge.id.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
                          const isFb = edge.kind === 'feedback' || edge.kind === 'feedback_return';
                          const isStandby = edge.packet?.status === 'standby';
                          const lineCls = `dg-line ${isStandby ? 'is-standby' : ''} ${isFb ? (edge.active ? 'is-error' : 'is-feedback') : ''}`;
                          const isFocused = focusEdgeIds.has(edge.id);
                          const hasFlyer = !isStandby;
                          return h(
                            'g',
                            {
                              key: edge.id,
                              className: `dg-e ${isFocused ? 'is-focus' : ''}`,
                              ref: (el) => {
                                const slot = (edgeDomRefs.current[edge.id] ||= {});
                                slot.group = el;
                              },
                            },
                            h('path', {
                              className: lineCls,
                              d: pathD,
                              ref: (el) => {
                                const slot = (edgeDomRefs.current[edge.id] ||= {});
                                slot.line = el;
                              },
                            }),
                            h('path', {
                              className: 'dg-lit',
                              d: pathD,
                              ref: (el) => {
                                const slot = (edgeDomRefs.current[edge.id] ||= {});
                                slot.lit = el;
                              },
                            }),
                            hasFlyer
                              ? h(
                                  'g',
                                  { className: 'rtl-wf-packet-flyer', 'data-rtl-packet-flyer': edge.id },
                                  h('path', {
                                    className: 'dg-glow',
                                    d: pathD,
                                    ref: (el) => {
                                      const slot = (edgeDomRefs.current[edge.id] ||= {});
                                      slot.glow = el;
                                    },
                                  }),
                                  h('path', {
                                    className: 'dg-comet',
                                    d: pathD,
                                    stroke: `url(#${gradId})`,
                                    ref: (el) => {
                                      const slot = (edgeDomRefs.current[edge.id] ||= {});
                                      slot.comet = el;
                                    },
                                  }),
                                  h('circle', {
                                    className: 'dg-spark-halo',
                                    r: 6.5,
                                    cx: -50,
                                    cy: -50,
                                    ref: (el) => {
                                      const slot = (edgeDomRefs.current[edge.id] ||= {});
                                      slot.halo = el;
                                    },
                                  }),
                                  h('circle', {
                                    className: 'dg-spark',
                                    r: 2.6,
                                    cx: -50,
                                    cy: -50,
                                    ref: (el) => {
                                      const slot = (edgeDomRefs.current[edge.id] ||= {});
                                      slot.spark = el;
                                    },
                                  })
                                )
                              : null
                          );
                        }),
                        edges.map((edge) =>
                          h(
                            React.Fragment,
                            { key: `${edge.id}:ports` },
                            h('circle', { className: 'dg-port', cx: edge.fromX, cy: edge.fromY, r: 2.2 }),
                            h('circle', { className: 'dg-port', cx: edge.toX, cy: edge.toY, r: 2.2 })
                          )
                        )
                      ),

                      // Edge parcel runway chips
                      edges.map((edge) => {
                        const text = edge.packet?.shortBadge || edge.packet?.badge || edge.label;
                        const pillX = edge.pillX ?? Math.round((edge.fromX + edge.toX) / 2);
                        const pillY = edge.pillY ?? Math.round((edge.fromY + edge.toY) / 2);
                        const isStandby = edge.packet?.status === 'standby';
                        const isFocused = focusEdgeIds.has(edge.id);
                        return text
                          ? h(
                              'button',
                              {
                                key: `${edge.id}:lbl`,
                                type: 'button',
                                ref: (el) => {
                                  if (el) pillDomRefs.current[edge.id] = el;
                                  else delete pillDomRefs.current[edge.id];
                                },
                                className: `rtl-wf-edge-pill ${isStandby ? 'standby' : ''} ${isFocused ? 'is-focus' : ''}`,
                                'data-rtl-edge-pill': edge.id,
                                style: { left: `${pillX}px`, top: `${pillY}px` },
                                onMouseEnter: () => setHoveredEdgeId(edge.id),
                                onMouseLeave: () => setHoveredEdgeId(null),
                                onClick: (ev) => {
                                  ev.stopPropagation();
                                  setSelectedNodeId(edge.to);
                                  setInspectorOpen(true);
                                },
                                title: `${edge.packet?.badge || edge.label}\n${(edge.packet?.items || []).join('\n')}`,
                              },
                              h('span', null, text)
                            )
                          : null;
                      }),

                      // Fixed 180x74 / 180x56 Architectural Node Cards
                      nodes.map((node) => {
                        const isSelected = selectedNode?.id === node.id && inspectorOpen;
                        const statusCls = ['running', 'done', 'error', 'warning', 'standby'].includes(node.status) ? node.status : '';
                        const kindCls = node.kind === 'choice' ? 'is-choice' : node.kind === 'guard' ? 'is-guard' : '';
                        const logoTone = node.id === 'block_signoff' && node.status === 'done'
                          ? 'is-ink'
                          : node.status === 'running'
                            ? 'is-accent'
                            : '';
                        const isFocused = focusNodeIds.has(node.id);
                        return h(
                          'div',
                          {
                            key: node.id,
                            role: 'button',
                            tabIndex: 0,
                            ref: (el) => {
                              if (el) nodeDomRefs.current[node.id] = el;
                              else delete nodeDomRefs.current[node.id];
                            },
                            'data-rtl-node': node.id,
                            'data-fixed-x': node.x,
                            'data-fixed-y': node.y,
                            className: `rtl-wf-node ${statusCls} ${kindCls} ${isSelected ? 'selected' : ''} ${isFocused ? 'is-focus' : ''}`,
                            style: { left: `${node.x}px`, top: `${node.y}px`, width: `${node.width || 176}px`, height: `${node.height || 74}px` },
                            onMouseEnter: () => setHoveredNodeId(node.id),
                            onMouseLeave: () => setHoveredNodeId(null),
                            onClick: (e) => {
                              e.stopPropagation();
                              setSelectedNodeId(node.id);
                              setInspectorTab('detail');
                              setInspectorOpen(true);
                            },
                            onKeyDown: (e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                setSelectedNodeId(node.id);
                                setInspectorOpen(true);
                              }
                            },
                          },
                          h(
                            'div',
                            { className: 'rtl-node-top' },
                            h('div', { className: `dg-logo ${logoTone}` }, renderStationIcon(node)),
                            h(
                              'div',
                              { className: 'dg-txt' },
                              h('div', { className: 'rtl-wf-node-title' }, node.title),
                              h('div', { className: 'rtl-wf-node-sub' }, node.subtitle)
                            ),
                            h(StatusRing, { status: node.status })
                          ),
                          // Status Bar 2: Per-Block Metric & Architectural Gate Pips
                          h(
                            'div',
                            { className: 'rtl-wf-node-progress', 'data-rtl-node-progress': node.id },
                            h('span', { className: 'rtl-wf-node-foot' }, node.metricText || '-'),
                            node.checkpoints?.length
                              ? h(
                                  'div',
                                  { className: 'dg-pips' },
                                  node.checkpoints.slice(0, 4).map((cp) => {
                                    const pipCls = cp.ok ? 'ok' : cp.state === 'running' ? 'running' : cp.state === 'error' ? 'error' : '';
                                    return h('span', {
                                      key: cp.label,
                                      className: `dg-pip ${pipCls}`,
                                      title: `${cp.label}: ${cp.ok ? 'Đạt' : cp.state}`,
                                    });
                                  })
                                )
                              : null
                          ),
                          h(
                            'div',
                            { className: 'rtl-wf-node-meter' },
                            h('div', {
                              className: `rtl-wf-node-meter-fill ${node.status === 'standby' ? 'standby' : node.status === 'error' ? 'error' : node.status === 'running' ? 'running' : ''}`,
                              style: { width: `${node.progressPct != null ? node.progressPct : 0}%` },
                            })
                          )
                        );
                      })
                    ),

                    // taste-skill 32x32 loop-pause toggle (House Rule 5)
                    h(
                      'button',
                      {
                        type: 'button',
                        className: `loop-pause ${paused ? 'is-paused' : ''}`,
                        'data-rtl-pause-btn': '1',
                        'aria-pressed': paused ? 'true' : 'false',
                        'aria-label': paused ? 'Tiếp tục chuyển động' : 'Tạm dừng chuyển động',
                        title: paused ? 'Tiếp tục luồng gói' : 'Tạm dừng luồng gói',
                        onClick: (e) => {
                          e.stopPropagation();
                          setPaused((p) => !p);
                        },
                      },
                      paused
                        ? h('svg', { viewBox: '0 0 12 12' }, h('path', { d: 'M3 2.2 10 6 3 9.8V2.2z' }))
                        : h('svg', { viewBox: '0 0 12 12' }, h('rect', { x: 2.5, y: 2.2, width: 2.4, height: 7.6, rx: 0.7 }), h('rect', { x: 7.1, y: 2.2, width: 2.4, height: 7.6, rx: 0.7 }))
                    )
                  ),

                  // Upgraded 2-Tab Inspector: Block Detail (Sub-Agent, Tool Calls, Deep Context) + System Telemetry
                  inspectorOpen && selectedNode
                    ? h(
                        'aside',
                        { className: 'rtl-wf-inspector', 'data-rtl-inspector': '1' },
                        h(
                          'div',
                          { className: 'rtl-wf-insp-head' },
                          h('div', { className: `dg-logo ${selectedNode.id === 'block_signoff' && selectedNode.status === 'done' ? 'is-ink' : ''}` }, renderStationIcon(selectedNode)),
                          h(
                            'div',
                            { style: { flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '2px' } },
                            h('div', { style: { fontSize: '14px', fontWeight: 600, lineHeight: '18px', color: 'var(--u-ink)', wordBreak: 'break-word' } }, inspectorTab === 'telemetry' ? 'System Telemetry' : selectedNode.title),
                            h(
                              'div',
                              { style: { fontSize: '12px', lineHeight: '16px', color: 'var(--u-muted)' } },
                              inspectorTab === 'telemetry'
                                ? `${wsShortName(snap?.workspace)} · ${snap?.lockIn?.decisionDriver || 'hybrid'}`
                                : `${selectedNode.stepLabel} · ${statusLabelVi(selectedNode.status)}${selectedNode.progressPct != null ? ` (${selectedNode.progressPct}%)` : ''}`
                            )
                          ),
                          h(
                            'button',
                            {
                              type: 'button',
                              className: 'rtl-wf-close-btn',
                              'aria-label': 'Close inspector',
                              onClick: () => setInspectorOpen(false),
                            },
                            IconCloseOutlineRegular ? h(IconCloseOutlineRegular, { size: 15 }) : '×'
                          )
                        ),

                        h(
                          'div',
                          { className: 'rtl-insp-tabs', 'data-rtl-insp-tabs': '1' },
                          h(
                            'button',
                            {
                              type: 'button',
                              'data-rtl-insp-tab': 'detail',
                              className: `rtl-insp-tab ${inspectorTab === 'detail' ? 'active' : ''}`,
                              onClick: () => setInspectorTab('detail'),
                            },
                            'Block Detail'
                          ),
                          h(
                            'button',
                            {
                              type: 'button',
                              'data-rtl-insp-tab': 'telemetry',
                              className: `rtl-insp-tab ${inspectorTab === 'telemetry' ? 'active' : ''}`,
                              onClick: () => setInspectorTab('telemetry'),
                            },
                            'System Telemetry'
                          )
                        ),

                        inspectorTab === 'telemetry'
                          ? (() => {
                              const st = snap?.state || {};
                              const lock = snap?.lockIn || {};
                              const decs = snap?.decisionsTail || [];
                              const traces = snap?.traceTail || [];
                              const subs = st.subfunctions || [];
                              const vcd = st.latest_vcd || null;
                              const ppa = snap?.ppaReport || null;
                              return h(
                                'div',
                                { className: 'rtl-wf-insp-body', 'data-rtl-telemetry-body': '1' },
                                // 1. DSH Lock-In & 4 Hard Layers
                                h(
                                  'div',
                                  { className: 'rtl-insp-sec' },
                                  h(
                                    'div',
                                    { className: 'rtl-insp-h' },
                                    h('span', null, '1. DSH Hard Enforcement & Lock-In'),
                                    h('span', { className: 'rtl-insp-meta' }, st.phase || '-')
                                  ),
                                  h(
                                    'div',
                                    { className: 'rtl-kv-grid' },
                                    h('div', { className: 'rtl-kv-card' }, h('span', { className: 'rtl-kv-k' }, 'Code Mode (PTC)'), h('span', { className: 'rtl-kv-v' }, featureFlags.codeMode ? 'ON (run_code)' : 'OFF (native)')),
                                    h('div', { className: 'rtl-kv-card' }, h('span', { className: 'rtl-kv-k' }, 'Decision Model'), h('span', { className: 'rtl-kv-v' }, featureFlags.decisionModel ? `${featureFlags.decisionModelId || 'liquid/d1.3-ultra'} (${featureFlags.activeDecisionDriver || 'hybrid'})` : 'OFF (none)')),
                                    h('div', { className: 'rtl-kv-card' }, h('span', { className: 'rtl-kv-k' }, 'Contract Lock'), h('span', { className: 'rtl-kv-v' }, st.contract_locked ? 'Pinned' : 'Unlocked')),
                                    h('div', { className: 'rtl-kv-card' }, h('span', { className: 'rtl-kv-k' }, 'Turn-Stop Blocks'), h('span', { className: 'rtl-kv-v' }, `${st.reflection?.stop_block_count ?? 0} / ${st.reflection?.max_stop_blocks ?? 4}`))
                                  )
                                ),

                                // 1b. Live Token & USD Cost Telemetry
                                h(
                                  'div',
                                  { className: 'rtl-insp-sec', 'data-rtl-cost-card': '1' },
                                  h(
                                    'div',
                                    { className: 'rtl-insp-h' },
                                    h('span', null, '1b. API Cost & Token Usage'),
                                    h('span', { className: 'rtl-insp-meta' }, `$${Number(costSummary?.totalBilledCostUsd || 0).toFixed(5)}`)
                                  ),
                                  h(
                                    'div',
                                    { className: 'rtl-kv-grid' },
                                    h('div', { className: 'rtl-kv-card' }, h('span', { className: 'rtl-kv-k' }, 'LLM Steps'), h('span', { className: 'rtl-kv-v' }, `${costSummary?.llm?.steps ?? 0} (${costSummary?.llm?.parentSteps ?? 0}P / ${costSummary?.llm?.subagentSteps ?? 0}S)`)),
                                    h('div', { className: 'rtl-kv-card' }, h('span', { className: 'rtl-kv-k' }, 'Input / Output Tok'), h('span', { className: 'rtl-kv-v' }, `${(costSummary?.llm?.uncachedInputTokens ?? 0).toLocaleString()} / ${(costSummary?.llm?.outputTokens ?? 0).toLocaleString()}`)),
                                    h('div', { className: 'rtl-kv-card' }, h('span', { className: 'rtl-kv-k' }, 'Luna / Main USD'), h('span', { className: 'rtl-kv-v' }, `$${Number(costSummary?.llm?.costUsd || 0).toFixed(5)}`)),
                                    h('div', { className: 'rtl-kv-card' }, h('span', { className: 'rtl-kv-k' }, 'Liquid d1.3 Est.'), h('span', { className: 'rtl-kv-v' }, `$${Number(costSummary?.decisionModel?.estimatedLiquidCostUsd || 0).toFixed(6)}`))
                                  )
                                ),

                                // 2. System 1 Decision Router (D1-D4)
                                h(
                                  'div',
                                  { className: 'rtl-insp-sec' },
                                  h(
                                    'div',
                                    { className: 'rtl-insp-h' },
                                    h('span', null, '2. System 1 Decisions (D1–D4)'),
                                    h('span', { className: 'rtl-insp-meta' }, `${decs.length} recent`)
                                  ),
                                  decs.length > 0
                                    ? h(
                                        'div',
                                        { className: 'rtl-insp-rows' },
                                        decs.slice(-6).reverse().map((d, idx) =>
                                          h(
                                            'div',
                                            { key: d.decisionId || idx, className: 'rtl-pipe-step' },
                                            h(
                                              'div',
                                              { className: 'rtl-pipe-step-top' },
                                              h('span', null, `${d.kind.replace(/_/g, ' ')} → ${d.choice || '-'}`),
                                              h('span', { className: 'rtl-insp-meta' }, `${Math.round((d.confidence || 0) * 100)}% · ${d.latencyMs ?? 0}ms`)
                                            ),
                                            h('div', { className: 'rtl-pipe-step-meta' }, `driver=${d.driver}${d.fastPath ? ' · fastPath' : ''}${d.abstained ? ' · ABSTAINED' : ''}`)
                                          )
                                        )
                                      )
                                    : h('div', { className: 'rtl-insp-row muted' }, 'No System-1 routing decisions logged yet.')
                                ),

                                // 3. PPA & Module Matrix
                                h(
                                  'div',
                                  { className: 'rtl-insp-sec' },
                                  h(
                                    'div',
                                    { className: 'rtl-insp-h' },
                                    h('span', null, '3. PPA & Wave Module Matrix'),
                                    h('span', { className: 'rtl-insp-meta' }, ppa?.top_stats ? `${ppa.top_stats.cells_total}c / 0L` : `${subs.length} mod`)
                                  ),
                                  subs.length > 0
                                    ? h(
                                        'table',
                                        { className: 'rtl-tbl' },
                                        h('thead', null, h('tr', null, h('th', null, 'Module'), h('th', null, 'W'), h('th', null, 'Cells'), h('th', null, 'DFF'), h('th', null, 'L'))),
                                        h(
                                          'tbody',
                                          null,
                                          subs.map((sf) =>
                                            h(
                                              'tr',
                                              { key: sf.name },
                                              h('td', null, sf.name),
                                              h('td', null, `W${sf.wave ?? 0}`),
                                              h('td', null, sf.cells_total ?? '-'),
                                              h('td', null, sf.dff_count ?? '-'),
                                              h('td', null, sf.latch_count ?? '-')
                                            )
                                          )
                                        )
                                      )
                                    : h('div', { className: 'rtl-insp-row muted' }, 'No submodules decomposed yet.')
                                ),

                                // 3b. Quartus II 13.0sp1 (Cyclone II) Compilation & VWF Card
                                snap?.quartusReport
                                  ? h(
                                      'div',
                                      { className: 'rtl-insp-sec', 'data-rtl-quartus-card': '1' },
                                      h(
                                        'div',
                                        { className: 'rtl-insp-h' },
                                        h('span', null, '3b. Quartus II 13.0sp1 · Cyclone II'),
                                        h('span', { className: 'rtl-insp-meta' }, snap.quartusReport.device || 'EP2C35F672C6')
                                      ),
                                      h(
                                        'div',
                                        { className: 'rtl-kv-grid' },
                                        h('div', { className: 'rtl-kv-card' }, h('span', { className: 'rtl-kv-k' }, 'Logic Elements'), h('span', { className: 'rtl-kv-v' }, `${snap.quartusReport.stats?.total_logic_elements ?? 0} LE`)),
                                        h('div', { className: 'rtl-kv-card' }, h('span', { className: 'rtl-kv-k' }, 'Registers / Latch'), h('span', { className: 'rtl-kv-v' }, `${snap.quartusReport.stats?.total_registers ?? 0} Reg / ${snap.quartusReport.stats?.latch_count ?? 0} L`)),
                                        h('div', { className: 'rtl-kv-card' }, h('span', { className: 'rtl-kv-k' }, 'VWF Functional Sim'), h('span', { className: 'rtl-kv-v' }, snap.quartusReport.sim_ok ? 'PASS' : 'FAIL')),
                                        h('div', { className: 'rtl-kv-card' }, h('span', { className: 'rtl-kv-k' }, 'Pins'), h('span', { className: 'rtl-kv-v' }, `${snap.quartusReport.stats?.total_pins ?? 0}`))
                                      ),
                                      h(
                                        'div',
                                        { className: 'rtl-insp-rows' },
                                        [snap.quartusReport.artifacts?.qpf, snap.quartusReport.artifacts?.qsf, snap.quartusReport.artifacts?.bsf, snap.quartusReport.artifacts?.vwf]
                                          .filter(Boolean)
                                          .map((f) => renderArtifactRow(f, f, 'telemetry'))
                                      ),
                                      renderFilePreviewCard('telemetry')
                                    )
                                  : null,

                                // 4. VCD Waveform Slice
                                vcd
                                  ? h(
                                      'div',
                                      { className: 'rtl-insp-sec' },
                                      h(
                                        'div',
                                        { className: 'rtl-insp-h' },
                                        h('span', null, '4. VCD Waveform Slice'),
                                        h('span', { className: 'rtl-insp-meta' }, vcd.failureDetected ? `FAIL @ cycle ${vcd.failCycle}` : 'Clean')
                                      ),
                                      renderExpandableNote('telemetry_vcd', vcd.markdown, 'VCD inspected cleanly.')
                                    )
                                  : null,

                                // 5. Live Trace Feed
                                h(
                                  'div',
                                  { className: 'rtl-insp-sec' },
                                  h(
                                    'div',
                                    { className: 'rtl-insp-h' },
                                    h('span', null, '5. Execution Trace Feed'),
                                    h('span', { className: 'rtl-insp-meta' }, `${traces.length} events`)
                                  ),
                                  traces.length > 0
                                    ? h(
                                        'div',
                                        { className: 'rtl-insp-rows' },
                                        traces.slice(-8).reverse().map((tr, i) =>
                                          h(
                                            'div',
                                            { key: i, className: 'rtl-insp-row' },
                                            `${tr.event || 'hook'} · ${tr.toolName || tr.phase || '-'}${tr.active ? ` (${tr.active})` : ''}`
                                          )
                                        )
                                      )
                                    : h('div', { className: 'rtl-insp-row muted' }, 'No hook trace events yet.')
                                )
                              );
                            })()
                          : h(
                              'div',
                              { className: 'rtl-wf-insp-body' },
                              h(
                                'div',
                                { className: 'rtl-insp-sec', 'data-rtl-sec': 'inputs' },
                                h(
                                  'div',
                                  { className: 'rtl-insp-h' },
                                  h('span', null, '1. Inputs & Context'),
                                  h('span', { className: 'rtl-insp-meta' }, `${(selectedNode.ingredients || []).length} items`)
                                ),
                                h(
                                  'div',
                                  { className: 'rtl-insp-rows' },
                                  (selectedNode.ingredients || []).map((item, idx) =>
                                    renderArtifactRow(item, idx, 'inputs')
                                  )
                                ),
                                renderFilePreviewCard('inputs')
                              ),

                              h(
                                'div',
                                { className: 'rtl-insp-sec', 'data-rtl-sec': 'process' },
                                h(
                                  'div',
                                  { className: 'rtl-insp-h' },
                                  h('span', null, execMeta.secTitle),
                                  h('span', { className: 'rtl-insp-meta' }, statusLabelVi(selectedNode.status))
                                ),
                                h(
                                  'div',
                                  {
                                    className: `rtl-subagent-banner ${execMeta.bannerCls}`,
                                    'data-rtl-subagent-banner': '1',
                                    'data-rtl-executor-kind': execMeta.kind,
                                  },
                                  h('span', { className: 'rtl-subagent-role' }, `${execMeta.bannerPrefix} · ${selectedNode.chefLabel || 'Worker'}`),
                                  h('span', { className: 'rtl-subagent-id' }, execMeta.badgeLabel)
                                ),
                                selectedNode.checkpoints?.length
                                  ? h(
                                      'div',
                                      { className: 'rtl-insp-gates' },
                                      selectedNode.checkpoints.map((cp) => {
                                        const gCls = cp.ok ? 'ok' : cp.state === 'running' ? 'running' : cp.state === 'error' ? 'error' : '';
                                        const gMark = cp.ok ? '✓' : cp.state === 'running' ? '●' : cp.state === 'error' ? '!' : '○';
                                        return h('span', { key: cp.label, className: `rtl-gate-chip ${gCls}` }, `${gMark} ${cp.label}`);
                                      })
                                    )
                                  : null,
                                moduleItems.length > 0
                                  ? h(
                                      'div',
                                      { className: 'rtl-insp-mods', 'data-rtl-insp-modules': '1' },
                                      h(
                                        'button',
                                        {
                                          type: 'button',
                                          'data-rtl-mod-chip': 'all',
                                          className: `rtl-mod-chip ${selectedModuleFilter === 'all' ? 'active' : ''}`,
                                          onClick: () => setSelectedModuleFilter('all'),
                                        },
                                        `All (${moduleItems.length})`
                                      ),
                                      moduleItems.map((m) => {
                                        const mMark = m.status === 'done' ? '✓' : m.status === 'running' ? '●' : m.status === 'error' ? '!' : '○';
                                        return h(
                                          'button',
                                          {
                                            key: m.name,
                                            type: 'button',
                                            'data-rtl-mod-chip': m.name,
                                            className: `rtl-mod-chip ${selectedModuleFilter === m.name ? 'active' : ''} ${m.status === 'error' ? 'error' : ''}`,
                                            onClick: () => setSelectedModuleFilter(m.name),
                                            title: m.summary,
                                          },
                                          `${mMark} W${m.wave} · ${m.name}`
                                        );
                                      })
                                    )
                                  : null,
                                renderExpandableNote(`process_${selectedNode.id}_${selectedModuleFilter}`, displayedNote, 'No execution note recorded yet.'),
                                displayedCalls.length > 0
                                  ? h(
                                      'div',
                                      { className: 'rtl-insp-rows', 'data-rtl-tool-calls': '1' },
                                      displayedCalls.slice(-10).reverse().map((tc, i) =>
                                        h(
                                          'div',
                                          { key: tc.callId || i, className: 'rtl-pipe-step' },
                                          h(
                                            'div',
                                            { className: 'rtl-pipe-step-top' },
                                            h(
                                              'span',
                                              { className: 'rtl-pipe-step-left' },
                                              h(StatusRing, { status: tc.status }),
                                              h('span', null, tc.label || tc.tool)
                                            ),
                                            h('span', { className: 'rtl-insp-meta' }, tc.durationMs != null ? `${tc.tool} · ${tc.durationMs}ms` : tc.tool)
                                          ),
                                          tc.argsSummary ? h('div', { className: 'rtl-pipe-step-meta' }, tc.argsSummary) : null,
                                          tc.resultSummary ? h('div', { className: 'rtl-pipe-step-res' }, tc.resultSummary) : null
                                        )
                                      )
                                    )
                                  : h(
                                      'div',
                                      { className: 'rtl-insp-row muted', 'data-rtl-tool-empty': '1' },
                                      execMeta.kind === 'choice'
                                        ? 'Standby branch — chỉ kích hoạt khi D3 định tuyến vào nhánh này.'
                                        : 'Chưa ghi nhận Tool Call / Event ở bước này.'
                                    )
                              ),

                              h(
                                'div',
                                { className: 'rtl-insp-sec', 'data-rtl-sec': 'handoff' },
                                h(
                                  'div',
                                  { className: 'rtl-insp-h' },
                                  h('span', null, '3. Handoff & Artifacts'),
                                  h('span', { className: 'rtl-insp-meta' }, `${(selectedNode.handoff || []).length} items`)
                                ),
                                h(
                                  'div',
                                  { className: 'rtl-insp-rows' },
                                  (selectedNode.handoff || []).map((item, idx) =>
                                    renderArtifactRow(item, idx, 'handoff')
                                  )
                                ),
                                renderFilePreviewCard('handoff'),
                                selectedNode.handoffNote
                                  ? renderExpandableNote(`handoff_${selectedNode.id}`, selectedNode.handoffNote)
                                  : null,
                                upstreamEdges.length > 0 || downstreamEdges.length > 0
                                  ? h(
                                      'div',
                                      { className: 'rtl-insp-links' },
                                      upstreamEdges.map((e) => {
                                        const target = nodes.find((n) => n.id === e.from);
                                        return target
                                          ? h(
                                              'button',
                                              {
                                                key: `up-${e.id}`,
                                                type: 'button',
                                                className: 'rtl-btn',
                                                onClick: () => setSelectedNodeId(target.id),
                                              },
                                              `← ${target.title}`
                                            )
                                          : null;
                                      }),
                                      downstreamEdges.map((e) => {
                                        const target = nodes.find((n) => n.id === e.to);
                                        return target
                                          ? h(
                                              'button',
                                              {
                                                key: `dn-${e.id}`,
                                                type: 'button',
                                                className: 'rtl-btn',
                                                onClick: () => setSelectedNodeId(target.id),
                                              },
                                              `${target.title} →`
                                            )
                                          : null;
                                      })
                                    )
                                  : null
                              ),

                              // 4. Contextual Deep Inspection (Pinout / VCD / PPA / Quartus II / System 1 Decisions)
                              (() => {
                                const vcd = snap?.state?.latest_vcd;
                                const ppa = snap?.ppaReport;
                                const q2 = snap?.quartusReport;
                                const decs = snap?.decisionsTail || [];
                                const allDict = normalizeDictionaryEntries(snap?.dictionary);
                                const shownDict = selectedModuleFilter !== 'all'
                                  ? allDict.filter((d) => d.name === selectedModuleFilter)
                                  : allDict;
                                if ((selectedNode.id === 'block_dict' || selectedNode.id === 'block_contract_lock') && shownDict.length > 0) {
                                  return h(
                                    'div',
                                    { className: 'rtl-insp-sec', 'data-rtl-sec': 'pinout' },
                                    h(
                                      'div',
                                      { className: 'rtl-insp-h' },
                                      h('span', null, '4. Pinout Contract'),
                                      h('span', { className: 'rtl-insp-meta' }, `${shownDict.length} mod`)
                                    ),
                                    h(
                                      'table',
                                      { className: 'rtl-tbl' },
                                      h('thead', null, h('tr', null, h('th', null, 'Module'), h('th', null, 'In'), h('th', null, 'Out'), h('th', null, 'Clk/Lat'))),
                                      h(
                                        'tbody',
                                        null,
                                        shownDict.map((de) =>
                                          h(
                                            'tr',
                                            { key: de.name },
                                            h('td', null, de.name),
                                            h('td', null, formatCompactPorts(de.inputs)),
                                            h('td', null, formatCompactPorts(de.outputs)),
                                            h('td', null, `${de.clock_domain || 'comb'} · ${de.latency_cycles ?? 0}c`)
                                          )
                                        )
                                      )
                                    )
                                  );
                                }
                                if ((selectedNode.id === 'block_vcd_d2' || selectedNode.id === 'block_d3_router') && vcd) {
                                  return h(
                                    'div',
                                    { className: 'rtl-insp-sec', 'data-rtl-sec': 'deep' },
                                    h('div', { className: 'rtl-insp-h' }, h('span', null, '4. VCD Waveform Slice'), h('span', { className: 'rtl-insp-meta' }, vcd.failureDetected ? `Cycle ${vcd.failCycle}` : 'Clean')),
                                    renderExpandableNote(`deep_vcd_${selectedNode.id}`, vcd.markdown, 'VCD inspected cleanly.')
                                  );
                                }
                                if ((selectedNode.id === 'block_top_synth' || selectedNode.id === 'block_signoff') && (q2 || ppa?.subfunctions?.length)) {
                                  return h(
                                    React.Fragment,
                                    null,
                                    q2
                                      ? h(
                                          'div',
                                          { className: 'rtl-insp-sec', 'data-rtl-sec': 'quartus', 'data-rtl-quartus-detail': '1' },
                                          h('div', { className: 'rtl-insp-h' }, h('span', null, '4. Quartus II 13.0sp1 · Cyclone II'), h('span', { className: 'rtl-insp-meta' }, q2.device || 'EP2C35F672C6')),
                                          h(
                                            'div',
                                            { className: 'rtl-kv-grid' },
                                            h('div', { className: 'rtl-kv-card' }, h('span', { className: 'rtl-kv-k' }, 'Logic Elements'), h('span', { className: 'rtl-kv-v' }, `${q2.stats?.total_logic_elements ?? 0} LE`)),
                                            h('div', { className: 'rtl-kv-card' }, h('span', { className: 'rtl-kv-k' }, 'Reg / Latch'), h('span', { className: 'rtl-kv-v' }, `${q2.stats?.total_registers ?? 0} / ${q2.stats?.latch_count ?? 0}`)),
                                            h('div', { className: 'rtl-kv-card' }, h('span', { className: 'rtl-kv-k' }, 'VWF Sim'), h('span', { className: 'rtl-kv-v' }, q2.sim_ok ? 'PASS' : 'FAIL')),
                                            h('div', { className: 'rtl-kv-card' }, h('span', { className: 'rtl-kv-k' }, 'Pins'), h('span', { className: 'rtl-kv-v' }, `${q2.stats?.total_pins ?? 0}`))
                                          )
                                        )
                                      : null,
                                    ppa?.subfunctions?.length
                                      ? h(
                                          'div',
                                          { className: 'rtl-insp-sec', 'data-rtl-sec': 'deep' },
                                          h('div', { className: 'rtl-insp-h' }, h('span', null, q2 ? '5. PPA Breakdown' : '4. PPA Breakdown'), h('span', { className: 'rtl-insp-meta' }, `${ppa.top_stats?.cells_total ?? 0} cells`)),
                                          h(
                                            'table',
                                            { className: 'rtl-tbl' },
                                            h('thead', null, h('tr', null, h('th', null, 'Module'), h('th', null, 'Cells'), h('th', null, 'DFF'), h('th', null, 'Latch'))),
                                            h('tbody', null, ppa.subfunctions.map((sf) => h('tr', { key: sf.name }, h('td', null, sf.name), h('td', null, sf.cells_total ?? '-'), h('td', null, sf.dff_count ?? '-'), h('td', null, sf.latch_count ?? '-'))))
                                          )
                                        )
                                      : null
                                  );
                                }
                                if ((selectedNode.id === 'block_decompose' || selectedNode.id === 'block_d3_router') && decs.length > 0) {
                                  return h(
                                    'div',
                                    { className: 'rtl-insp-sec', 'data-rtl-sec': 'deep' },
                                    h('div', { className: 'rtl-insp-h' }, h('span', null, '4. System 1 Decisions'), h('span', { className: 'rtl-insp-meta' }, snap?.lockIn?.decisionDriver || 'hybrid')),
                                    h(
                                      'div',
                                      { className: 'rtl-insp-rows' },
                                      decs.slice(-4).reverse().map((d, i) =>
                                        h('div', { key: d.decisionId || i, className: 'rtl-insp-row' }, `${d.kind}: ${d.choice} (${Math.round((d.confidence || 0) * 100)}%, ${d.driver})`)
                                      )
                                    )
                                  );
                                }
                                return null;
                              })()
                            )
                      )
                    : null
                ),

                // Status Bar 3: Quiet Monochrome Telemetry Bar
                h(
                  'footer',
                  { className: 'rtl-wf-status-bar', 'data-rtl-status-bar': '1' },
                  h(
                    'div',
                    { className: 'rtl-wf-status-left' },
                    h('span', { className: `rtl-sse-dot ${isLive ? '' : 'off'}` }),
                    h('span', { style: { fontWeight: 500, color: 'var(--u-ink)', flex: 'none', whiteSpace: 'nowrap' } }, isLive ? 'SSE Live' : 'Reconnecting'),
                    h('span', { className: 'rtl-status-msg' }, `· ${pipeline.activeAction || '-'} (${snap?.isNoWorkspace ? 'Not work in workspace' : wsShortName(snap?.workspace)})`)
                  ),
                  h(
                    'div',
                    { className: 'rtl-wf-status-right' },
                    `${sum.cellsTotal != null ? `${sum.cellsTotal} cells · ${sum.dffCount ?? 0} DFF · 0 latch  ·  ` : ''}${['verilator', 'iverilog', 'yosys'].map((t) => `${t}:${edaTools[t]?.available ? 'ok' : 'off'}`).join('/')}${edaTools.quartus_map?.available ? ' · quartus:ok' : ''}  ·  ${snap?.lockIn?.decisionDriver || 'hybrid'}`
                  )
                )
              );
            }
          )
        );
      },
    };
  },
});
