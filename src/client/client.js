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
              border: none;
              border-radius: var(--dsw-radius-sm, 8px);
              box-shadow: inset 0 0 0 var(--dsh-hairline-width, 0.5px) var(--dsw-alias-border-l3, color-mix(in oklab, var(--dsw-alias-label-primary, #141413) 14%, transparent));
              background: transparent;
              color: var(--dsw-alias-label-primary, #141413);
              font: inherit; font-size: 12px; font-weight: 500; line-height: 18px;
              cursor: pointer; white-space: nowrap;
              transition: background-color 140ms ease, box-shadow 140ms ease, color 140ms ease;
            }
            .rtl-nav-jump:hover { background: var(--dsw-alias-interactive-bg-hover); }
            .rtl-nav-jump:active { background: var(--dsw-alias-interactive-bg-active, var(--dsw-alias-interactive-bg-hover)); }
            .rtl-nav-jump.is-pass {
              box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--dsw-alias-state-success-primary, #12b76a) 42%, transparent);
              background: color-mix(in oklab, var(--dsw-alias-state-success-primary, #12b76a) 8%, transparent);
            }
            .rtl-nav-jump.is-fail {
              color: var(--dsw-alias-state-error-primary, #f04438);
              box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--dsw-alias-state-error-primary, #f04438) 48%, transparent);
              background: color-mix(in oklab, var(--dsw-alias-state-error-primary, #f04438) 10%, transparent);
            }
            .rtl-nav-jump.is-running {
              box-shadow: inset 0 0 0 1px color-mix(in oklab, #1a4be0 44%, transparent);
              background: color-mix(in oklab, #1a4be0 8%, transparent);
            }
            .rtl-nav-jump.is-warning {
              box-shadow: inset 0 0 0 1px color-mix(in oklab, #f59e0b 44%, transparent);
              background: color-mix(in oklab, #f59e0b 8%, transparent);
            }

            /* Sidebar & Session Selector HoverCard content (matches DSH native sidebar hover card) */
            .rtl-hover-card {
              display: flex; flex-direction: column; gap: 5px;
              min-width: 220px; max-width: 340px;
              font-size: 12px; line-height: 17px;
              color: var(--dsw-alias-label-primary, #141413);
            }
            .rtl-hover-title {
              font-size: 12.5px; font-weight: 600; line-height: 17px;
              color: var(--dsw-alias-label-primary, #141413);
              word-break: break-word;
            }
            .rtl-hover-path {
              font-family: var(--ds-font-family-code, ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace);
              font-size: 11px; line-height: 15px;
              color: var(--dsw-alias-label-secondary, #6b6b68);
              word-break: break-all;
            }
            .rtl-hover-meta {
              font-size: 11px; color: var(--dsw-alias-label-tertiary, #94948f);
            }
            .rtl-hover-status {
              display: inline-flex; align-items: center; gap: 6px;
              font-size: 11.5px; font-weight: 500; padding-top: 2px;
              color: var(--dsw-alias-label-primary, #141413);
            }
            .rtl-hover-status.is-pass { color: var(--dsw-alias-state-success-primary, #12b76a); }
            .rtl-hover-status.is-fail { color: var(--dsw-alias-state-error-primary, #f04438); }
            .rtl-hover-status.is-warning { color: #d97706; }
            .rtl-hover-reason {
              font-size: 11px; line-height: 15px;
              color: var(--dsw-alias-state-error-primary, #f04438);
              word-break: break-word;
            }
            .rtl-sidebar-hover-verdict {
              display: inline-flex; align-items: center; gap: 6px;
              font-size: 11.5px; font-weight: 500;
              margin-top: 2px;
            }
            .rtl-sidebar-hover-verdict.is-pass { color: var(--dsw-alias-state-success-primary, #12b76a); }
            .rtl-sidebar-hover-verdict.is-fail { color: var(--dsw-alias-state-error-primary, #f04438); }
            .rtl-sidebar-hover-verdict.is-warning { color: #d97706; }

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
              overscroll-behavior: none;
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

            /* Native DSH architectural header + calm borderless controls */
            .rtl-wf-topbar {
              flex: none; min-height: 44px; padding: 6px 16px;
              display: flex; align-items: center; justify-content: space-between; gap: 8px 12px; flex-wrap: wrap;
              background: var(--dsw-alias-bg-base, var(--u-bg));
              border-bottom: 0.5px solid var(--dsw-alias-border-l3, var(--u-line));
              user-select: none; -webkit-user-select: none;
            }
            .rtl-wf-bar-left { display: flex; align-items: center; gap: 6px; flex: 0 1 auto; min-width: 0; }
            .rtl-wf-brand-icon { display: inline-flex; align-items: center; color: var(--dsw-alias-label-tertiary, var(--u-muted)); flex: none; }
            .rtl-wf-title { margin: 0; font-size: 14px; font-weight: 600; line-height: 20px; color: var(--dsw-alias-label-primary, var(--u-ink)); white-space: nowrap; }
            .rtl-wf-crumb-sep { color: var(--dsw-alias-label-caption, var(--u-soft)); font-size: 14px; line-height: 20px; padding: 0 1px; flex: none; }
            .rtl-ws-trigger {
              max-width: 240px; gap: 5px !important; padding: 0 6px 0 8px !important;
              color: var(--dsw-alias-label-secondary, var(--u-muted)) !important;
              font-weight: 500;
            }
            .rtl-ws-trigger:hover, .rtl-ws-trigger[aria-expanded='true'] {
              color: var(--dsw-alias-label-primary, var(--u-ink)) !important;
            }
            .rtl-ws-trigger[aria-expanded='true'] { background: var(--dsw-alias-interactive-bg-hover); }
            .rtl-ws-trigger-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
            .rtl-ws-trigger-cap { color: var(--dsw-alias-label-caption, var(--u-soft)); font-weight: 400; font-size: 11.5px; flex: none; }
            .rtl-ws-chev { flex: none; color: var(--dsw-alias-label-caption, var(--u-soft)); transition: transform 120ms ease; }
            .rtl-ws-chev.is-open { transform: rotate(180deg); }
            .rtl-ws-menu-row { display: inline-flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; min-width: 0; }
            .rtl-ws-menu-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
            .rtl-ws-menu-cap { color: var(--dsw-alias-label-tertiary, var(--u-soft)); font-size: 11px; flex: none; }
            .rtl-tip-wrap { display: inline-flex; align-items: center; }
            .rtl-wf-vsep { width: 1px; height: 14px; background: var(--dsw-alias-border-l2, var(--u-line)); margin: 0 4px; flex: none; }
            .rtl-ghost-on { background: var(--dsw-alias-interactive-bg-hover) !important; color: var(--dsw-alias-label-primary, var(--u-ink)) !important; }
            .rtl-wf-pill-icon { display: inline-flex; align-items: center; color: inherit; opacity: 0.85; }

            /* 5-Stage connected pipeline rail */
            .rtl-stage-strip {
              flex: none; min-height: 36px; padding: 6px 16px;
              display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
              background: var(--dsw-alias-bg-base, var(--u-bg));
              border-bottom: 0.5px solid var(--dsw-alias-border-l3, var(--u-line));
              user-select: none; -webkit-user-select: none;
            }
            .rtl-stage-pills {
              flex: 1 1 auto; min-width: 0; display: flex; align-items: center; gap: 4px; flex-wrap: wrap;
            }
            .rtl-stage-link { width: 8px; height: 1px; background: var(--dsw-alias-border-l2, var(--u-wire)); flex: none; }
            .rtl-stage-pill {
              display: inline-flex; align-items: center; gap: 5px;
              height: 24px; padding: 0 9px 0 6px; border-radius: 999px;
              border: none; background: var(--dsw-alias-bg-layer-2, var(--u-fill));
              color: var(--dsw-alias-label-secondary, var(--u-muted));
              font: inherit; font-size: 11.5px; font-weight: 500; line-height: 1;
              cursor: pointer; white-space: nowrap; flex: none;
              transition: background-color 140ms ease, color 140ms ease, box-shadow 140ms ease;
            }
            .rtl-stage-pill:hover { background: var(--dsw-alias-interactive-bg-hover, var(--u-fill-2)); color: var(--dsw-alias-label-primary, var(--u-ink)); }
            .rtl-stage-pill.done { color: var(--dsw-alias-label-primary, var(--u-ink)); background: var(--dsw-alias-bg-layer-2, var(--u-fill)); }
            .rtl-stage-pill.running {
              color: var(--dsw-alias-label-primary, var(--u-ink));
              background: var(--dsw-alias-button-ghost-active-fill, var(--u-tint));
              box-shadow: inset 0 0 0 1px var(--dsw-alias-button-ghost-active-border, color-mix(in oklab, var(--u-accent) 40%, transparent));
            }
            .rtl-stage-pill.error {
              color: var(--dsw-alias-state-error-primary, var(--u-danger));
              background: color-mix(in oklab, var(--u-danger) 9%, var(--u-bg));
              box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--u-danger) 42%, transparent);
            }
            .rtl-stage-pill.warning, .rtl-stage-pill.partial {
              color: #d97706;
              background: color-mix(in oklab, #f59e0b 10%, var(--u-bg));
              box-shadow: inset 0 0 0 1px color-mix(in oklab, #f59e0b 40%, transparent);
            }
            .rtl-stage-pill.standby { color: var(--dsw-alias-label-tertiary, var(--u-soft)); }
            .rtl-stage-pill.is-sel {
              color: var(--dsw-alias-label-primary, var(--u-ink));
              background: var(--dsw-alias-button-ghost-active-fill, var(--u-fill-2));
              box-shadow: inset 0 0 0 1px var(--dsw-alias-button-ghost-active-border, var(--u-border-strong));
            }

            .rtl-st-ring {
              position: relative; width: 13px; height: 13px; border-radius: 50%; flex: none;
              display: grid; place-items: center;
              box-shadow: inset 0 0 0 1.25px color-mix(in oklab, var(--u-ink) 26%, transparent);
              color: var(--u-bg);
            }
            .rtl-st-ring.done { background: var(--dsw-alias-state-success-primary, #12b76a); box-shadow: none; color: #fff; }
            .rtl-st-ring.running {
              box-shadow: none;
              border: 1.5px solid color-mix(in oklab, var(--u-accent) 26%, transparent);
              border-top-color: var(--u-accent);
              animation: rtl-spin 800ms linear infinite;
            }
            .rtl-st-ring.error { background: var(--u-danger); box-shadow: none; color: #fff; }
            .rtl-st-ring.warning, .rtl-st-ring.partial { background: #f59e0b; box-shadow: none; color: #fff; }
            .rtl-st-ring.standby { box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--u-ink) 22%, transparent); }

            /* Session Selector Dropdown + Identity & Verdict Banner + LED Status Legend */
            .rtl-sess-select-wrap { position: relative; display: inline-flex; align-items: center; min-width: 0; }
            .rtl-sess-trigger {
              display: inline-flex; align-items: center; gap: 7px;
              height: 30px; max-width: 340px; padding: 0 9px;
              border-radius: var(--dsw-radius-sm, 8px);
              border: 0.5px solid var(--dsw-alias-border-l3, var(--u-border));
              background: var(--u-fill);
              color: var(--dsw-alias-label-primary, var(--u-ink));
              font: inherit; font-size: 12.5px; font-weight: 500;
              cursor: pointer; min-width: 0;
              transition: background-color 140ms ease, border-color 140ms ease;
            }
            .rtl-sess-trigger:hover, .rtl-sess-trigger[aria-expanded='true'] {
              background: var(--dsw-alias-interactive-bg-hover, var(--u-fill-2));
              border-color: var(--u-border-strong);
            }
            .rtl-sess-trigger-title {
              min-width: 0; max-width: 170px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
            }
            .rtl-sess-trigger-ws {
              flex: none; max-width: 96px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
              font-size: 11px; color: var(--u-soft);
              padding: 1px 6px; border-radius: 4px; background: var(--u-fill-2);
            }
            .rtl-sess-popover {
              position: absolute; top: calc(100% + 6px); left: 0; z-index: 80;
              width: min(440px, 90vw); max-height: min(68vh, 480px);
              display: flex; flex-direction: column; overflow: hidden;
              border-radius: var(--dsw-radius-lg, 12px);
              border: 0.5px solid var(--dsw-alias-border-l2, var(--u-border-strong));
              background: var(--dsw-alias-bg-layer-1, var(--u-bg));
              box-shadow: var(--dsw-elevation-prominent, 0 12px 32px rgba(0, 0, 0, 0.28));
            }
            .rtl-sess-pop-head {
              flex: none; padding: 10px 10px 8px; display: flex; flex-direction: column; gap: 7px;
              border-bottom: 0.5px solid var(--u-line);
            }
            .rtl-sess-search {
              width: 100%; height: 32px; padding: 0 10px;
              border-radius: var(--dsw-radius-sm, 8px);
              border: 0.5px solid var(--u-border);
              background: var(--u-bg); color: var(--u-ink);
              font: inherit; font-size: 12.5px; outline: none;
            }
            .rtl-sess-search:focus { border-color: var(--u-accent); }
            .rtl-sess-filters { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }
            .rtl-sess-filter-btn {
              height: 22px; padding: 0 8px; border-radius: 999px;
              border: 0.5px solid var(--u-border); background: transparent;
              color: var(--u-muted); font: inherit; font-size: 11px; font-weight: 500;
              cursor: pointer;
            }
            .rtl-sess-filter-btn:hover { background: var(--u-fill-2); color: var(--u-ink); }
            .rtl-sess-filter-btn.is-active {
              background: var(--u-ink); color: var(--u-bg); border-color: var(--u-ink);
            }
            .rtl-sess-list {
              flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain;
              padding: 4px;
            }
            .rtl-sess-row {
              width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 10px;
              padding: 7px 9px; border: none; border-radius: 8px;
              background: transparent; color: var(--u-ink);
              text-align: left; font: inherit; cursor: pointer;
              transition: background-color 110ms ease;
            }
            .rtl-sess-row:hover { background: var(--dsw-alias-interactive-bg-hover, var(--u-fill-2)); }
            .rtl-sess-row.is-active {
              background: var(--u-tint);
              box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--u-accent) 34%, transparent);
            }
            .rtl-sess-row-main {
              flex: 1; min-width: 0; display: flex; align-items: flex-start; gap: 8px;
            }
            .rtl-sess-row-copy { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
            .rtl-sess-row-title {
              font-size: 12.5px; font-weight: 500; line-height: 17px; color: var(--u-ink);
              overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
            }
            .rtl-sess-row-meta {
              font-size: 11px; line-height: 15px; color: var(--u-soft);
              overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
            }
            .rtl-verdict-chip {
              flex: none; display: inline-flex; align-items: center; gap: 4px;
              height: 20px; padding: 0 7px; border-radius: 999px;
              font-family: var(--u-mono, ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace); font-size: 10.5px; font-weight: 600;
              border: 0.5px solid var(--u-border, var(--dsw-alias-border-l3, rgba(128, 128, 128, 0.28)));
              background: var(--u-fill, var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.08)));
              color: var(--u-muted, var(--dsw-alias-label-secondary, #6b6b68));
              white-space: nowrap;
            }
            .rtl-verdict-chip.is-pass {
              color: var(--dsw-alias-state-success-primary, #12b76a);
              background: color-mix(in oklab, var(--dsw-alias-state-success-primary, #12b76a) 12%, transparent);
              border-color: color-mix(in oklab, var(--dsw-alias-state-success-primary, #12b76a) 38%, transparent);
            }
            .rtl-verdict-chip.is-fail {
              color: var(--dsw-alias-state-error-primary, #f04438);
              background: color-mix(in oklab, var(--dsw-alias-state-error-primary, #f04438) 12%, transparent);
              border-color: color-mix(in oklab, var(--dsw-alias-state-error-primary, #f04438) 42%, transparent);
            }
            .rtl-verdict-chip.is-running {
              color: var(--u-accent, #3b82f6);
              background: color-mix(in oklab, var(--u-accent, #3b82f6) 12%, transparent);
              border-color: color-mix(in oklab, var(--u-accent, #3b82f6) 42%, transparent);
            }
            .rtl-verdict-chip.is-warning {
              color: #d97706;
              background: color-mix(in oklab, #f59e0b 12%, transparent);
              border-color: color-mix(in oklab, #f59e0b 40%, transparent);
            }

            /* Session Identity & Verdict Context Strip */
            .rtl-session-identity {
              flex: none; padding: 6px 16px;
              display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
              background: var(--u-fill);
              border-bottom: 0.5px solid var(--dsw-alias-border-l3, var(--u-line));
              font-size: 12px; line-height: 18px;
            }
            .rtl-id-left { display: flex; align-items: center; gap: 8px; min-width: 0; flex: 1 1 320px; flex-wrap: wrap; }
            .rtl-id-label { color: var(--u-soft); font-size: 11px; flex: none; }
            .rtl-id-title {
              font-weight: 600; color: var(--u-ink);
              max-width: 340px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
            }
            .rtl-id-chip {
              display: inline-flex; align-items: center; gap: 4px;
              height: 20px; padding: 0 7px; border-radius: 5px;
              font-family: var(--u-mono); font-size: 11px; color: var(--u-muted);
              background: var(--u-bg); border: 0.5px solid var(--u-border);
              max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
            }
            .rtl-verdict-pill {
              display: inline-flex; align-items: center; gap: 6px; flex: none;
              height: 24px; padding: 0 10px; border-radius: 999px;
              font-size: 11.5px; font-weight: 600; white-space: nowrap;
              border: 0.5px solid var(--u-border); background: var(--u-bg); color: var(--u-muted);
            }
            .rtl-verdict-pill.is-pass {
              color: var(--dsw-alias-state-success-primary, #12b76a);
              background: color-mix(in oklab, var(--dsw-alias-state-success-primary, #12b76a) 13%, var(--u-bg));
              border-color: color-mix(in oklab, var(--dsw-alias-state-success-primary, #12b76a) 44%, transparent);
            }
            .rtl-verdict-pill.is-fail {
              color: var(--dsw-alias-state-error-primary, #f04438);
              background: color-mix(in oklab, var(--dsw-alias-state-error-primary, #f04438) 13%, var(--u-bg));
              border-color: color-mix(in oklab, var(--dsw-alias-state-error-primary, #f04438) 48%, transparent);
            }
            .rtl-verdict-pill.is-running {
              color: var(--u-accent);
              background: var(--u-tint);
              border-color: color-mix(in oklab, var(--u-accent) 44%, transparent);
            }
            .rtl-verdict-pill.is-warning {
              color: #d97706;
              background: color-mix(in oklab, #f59e0b 13%, var(--u-bg));
              border-color: color-mix(in oklab, #f59e0b 44%, transparent);
            }
            .rtl-identity-callout {
              flex: none; padding: 7px 16px;
              display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
              font-size: 12px; line-height: 17px;
              border-bottom: 0.5px solid var(--u-line);
            }
            .rtl-identity-callout.is-fail {
              background: color-mix(in oklab, var(--u-danger) 10%, var(--u-bg));
              color: var(--u-danger);
            }
            .rtl-identity-callout.is-shared {
              background: color-mix(in oklab, #f59e0b 11%, var(--u-bg));
              color: var(--u-ink);
            }
            .rtl-identity-callout-actions { display: inline-flex; align-items: center; gap: 6px; flex: none; }

            /* Stage Strip LED Status Legend */
            .rtl-stage-right { display: inline-flex; align-items: center; gap: 8px; flex: none; margin-left: auto; }
            .rtl-legend-pill {
              display: inline-flex; align-items: center; gap: 7px;
              height: 24px; padding: 0 9px; border-radius: 999px;
              border: 0.5px solid var(--u-border); background: var(--u-fill);
              color: var(--u-muted); font-size: 11px; cursor: help; white-space: nowrap;
            }
            .rtl-legend-dot { width: 7px; height: 7px; border-radius: 50%; display: inline-block; flex: none; }
            .rtl-legend-dot.is-pass { background: var(--dsw-alias-state-success-primary, #12b76a); }
            .rtl-legend-dot.is-fail { background: var(--dsw-alias-state-error-primary, #f04438); }
            .rtl-legend-dot.is-run { background: var(--u-accent, #3b82f6); }
            .rtl-legend-dot.is-warn { background: #f59e0b; }
            .rtl-legend-dot.is-idle { background: var(--dsw-alias-label-tertiary, #8e8e93); }
            .rtl-legend-grid { display: flex; flex-direction: column; gap: 6px; }
            .rtl-legend-item { display: flex; align-items: flex-start; gap: 7px; font-size: 11.5px; line-height: 16px; }
            .rtl-legend-item .rtl-legend-dot { margin-top: 4px; }

            .rtl-overall-bar-btn {
              display: inline-flex; align-items: center; gap: 6px; flex: none; margin-left: auto;
              height: 24px; padding: 0 8px; border: none; border-radius: var(--dsw-radius-sm, 6px);
              background: transparent; color: var(--dsw-alias-label-secondary, var(--u-muted));
              font: inherit; cursor: pointer; transition: background-color 140ms ease, color 140ms ease;
            }
            .rtl-overall-bar-btn:hover, .rtl-overall-bar-btn.is-active {
              background: var(--dsw-alias-interactive-bg-hover, var(--u-fill-2));
              color: var(--dsw-alias-label-primary, var(--u-ink));
            }
            .rtl-overall-track { width: 54px; height: 4px; border-radius: 999px; background: var(--dsw-alias-border-l2, var(--u-fill-2)); overflow: hidden; }
            .rtl-overall-fill { height: 100%; border-radius: 999px; background: var(--dsw-alias-label-primary, var(--u-ink)); transition: width 240ms var(--u-ease); }
            .rtl-overall-fill.running { background: var(--u-accent); }
            .rtl-overall-pct {
              font-family: var(--u-mono); font-size: 11.5px; font-weight: 600;
              color: var(--dsw-alias-label-primary, var(--u-ink)); min-width: 32px; text-align: right;
            }

            .rtl-wf-controls { display: flex; align-items: center; gap: 4px; flex: 0 1 auto; flex-wrap: wrap; }
            .rtl-wf-readonly-pill {
              display: inline-flex; align-items: center; gap: 6px;
              height: 26px; padding: 0 9px; border-radius: 999px;
              border: 0.5px solid var(--dsw-alias-border-l3, var(--u-border));
              background: var(--u-fill); color: var(--u-muted);
              font-size: 12px; font-weight: 500; line-height: 16px; white-space: nowrap;
              cursor: default; user-select: none; -webkit-user-select: none;
            }
            .rtl-wf-readonly-pill.is-on { color: var(--u-ink); }
            .rtl-btn {
              display: inline-flex; align-items: center; justify-content: center; gap: 5px;
              height: 28px; padding: 0 10px; border-radius: var(--dsw-radius-sm, 8px);
              border: none;
              box-shadow: inset 0 0 0 var(--dsh-hairline-width, 0.5px) var(--dsw-alias-border-l3, var(--u-border));
              background: transparent; color: var(--dsw-alias-label-primary, var(--u-ink));
              font: inherit; font-size: 12px; font-weight: 500; line-height: 18px; cursor: pointer; white-space: nowrap;
              transition: background-color 140ms ease;
            }
            .rtl-btn:hover { background: var(--dsw-alias-interactive-bg-hover, var(--u-fill-2)); }
            .rtl-btn:active { background: var(--dsw-alias-interactive-bg-active, var(--u-fill-2)); }
            .rtl-btn.is-active { background: var(--dsw-alias-interactive-bg-hover, var(--u-tint)); }
            .rtl-btn:focus-visible, .rtl-stage-pill:focus-visible, .rtl-wf-edge-pill:focus-visible, .rtl-wf-node:focus-visible, .rtl-overall-bar-btn:focus-visible {
              outline: 2px solid var(--dsw-focus-ring-color, var(--u-accent)); outline-offset: 2px;
            }

            /* Unified floating canvas control dock modeled after DSH ZoomControls */
            .rtl-canvas-dock {
              position: absolute; right: 16px; bottom: 16px; z-index: 6;
              display: inline-flex; align-items: center; gap: 2px;
              box-sizing: border-box; padding: 4px 6px;
              border: 0.5px solid var(--dsw-alias-border-l3, var(--u-border));
              border-radius: var(--dsw-radius-lg, 12px);
              color: var(--dsw-alias-label-primary, var(--u-ink));
              background: var(--dsw-alias-bg-layer-1, var(--u-bg));
              box-shadow: var(--dsw-elevation-prominent, 0 8px 24px rgba(0, 0, 0, 0.24), 0 2px 5px rgba(0, 0, 0, 0.12));
              font-size: 12px; line-height: 18px;
            }
            .rtl-dock-icon-btn { width: 28px !important; min-width: 28px !important; padding: 0 !important; flex: none; }
            .rtl-dock-pct {
              display: inline-flex !important; align-items: center; justify-content: center; gap: 2px !important;
              min-width: 56px; padding-inline: 6px !important;
              font-family: var(--u-mono); font-size: 12px !important; font-variant-numeric: tabular-nums;
            }
            .rtl-dock-zoom-menu { min-width: 136px; }
            .rtl-dec-menu-wrap { display: flex; width: 100%; }
            .rtl-dec-select-btn {
              width: 100%; justify-content: space-between !important;
              height: 34px !important; padding: 0 10px !important;
              font-size: 13px !important; font-weight: 400;
            }

            /* Main split + Drawing-board diagram surface */
            .rtl-wf-body { flex: 1; min-height: 0; display: flex; overflow: hidden; position: relative; }
            .rtl-wf-canvas {
              flex: 1; min-width: 0; position: relative; overflow: hidden;
              background: var(--u-ground);
              cursor: grab; user-select: none; -webkit-user-select: none; touch-action: none; overscroll-behavior: none;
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
            .rtl-wf-canvas.space-grab,
            .rtl-wf-canvas.space-grab * { cursor: grab !important; }
            .rtl-wf-canvas.panning,
            .rtl-wf-canvas.panning * { cursor: grabbing !important; }

            /* No will-change: transform here so Blink re-rasterizes vector text/SVG sharply at up to 250% zoom */
            .rtl-wf-world { position: absolute; left: 0; top: 0; transform-origin: 0 0; z-index: 1; }
            .rtl-wf-world.is-animating { transition: transform 180ms cubic-bezier(.2, .8, .2, 1); }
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
              height: 19px; max-width: 80px; padding: 0 6px; border-radius: 999px;
              background: var(--u-bg); border: 1px solid var(--u-border); color: var(--u-muted);
              font-family: var(--u-mono); font-size: 10px; line-height: 1;
              white-space: nowrap; overflow: hidden; cursor: pointer;
              box-shadow: 0 1px 2px rgb(0 0 0 / .04);
              transition: border-color 160ms var(--u-ease), color 160ms var(--u-ease), opacity 200ms var(--u-ease), box-shadow 160ms var(--u-ease), max-width 180ms var(--u-ease);
            }
            .rtl-wf-edge-pill:hover, .rtl-wf-edge-pill.is-focus { border-color: var(--u-border-strong); color: var(--u-ink); max-width: 220px; z-index: 8; }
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
            .rtl-wf-node.standby { background: color-mix(in oklab, var(--u-bg) 78%, var(--u-ground)); color: var(--u-soft); }
            .rtl-wf-node.standby .rtl-wf-node-title { color: var(--u-muted); }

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

            /* Workflow v2: 3-Mode Switcher, Dynamic Module DAG Cards, 3-Tier Semantic Zoom & Timeline Waterfall */
            .rtl-wf-view-seg { flex: none; }
            .rtl-wf-node.is-module { padding: 8px 10px 7px; }
            .rtl-mod-top-tag {
              flex: none; padding: 0 4px; height: 14px; line-height: 14px; border-radius: 3px;
              font-family: var(--u-mono); font-size: 8.5px; font-weight: 700; letter-spacing: 0.03em;
              background: var(--u-tint); color: var(--u-accent);
              border: 0.5px solid color-mix(in oklab, var(--u-accent) 32%, transparent);
            }
            .rtl-mod-gates {
              display: flex; align-items: center; gap: 3px; flex-wrap: nowrap;
              padding-top: 2px;
            }
            .rtl-mod-gate {
              display: inline-flex; align-items: center; gap: 3px;
              height: 16px; padding: 0 5px; border-radius: 4px;
              font-family: var(--u-mono); font-size: 9px; font-weight: 500; line-height: 1;
              border: 0.5px solid var(--u-line); background: var(--u-fill); color: var(--u-soft);
              white-space: nowrap;
            }
            .rtl-mod-gate.ok { color: var(--u-ink); border-color: var(--u-border-strong); background: var(--u-fill-2); }
            .rtl-mod-gate.running { color: var(--u-accent); border-color: color-mix(in oklab, var(--u-accent) 45%, transparent); background: var(--u-tint); }
            .rtl-mod-gate.error { color: var(--u-danger); border-color: color-mix(in oklab, var(--u-danger) 45%, transparent); }
            .rtl-dock-lod {
              font-family: var(--u-mono); font-size: 10.5px; font-weight: 500;
              color: var(--dsw-alias-label-tertiary, var(--u-soft));
              padding: 0 5px; user-select: none; white-space: nowrap;
            }

            /* 3-Tier Semantic Zoom (macro < 62%, std 62%-132%, xray > 132%) — 100% vector crisp, no bitmap caching */
            .rtl-node-xray { display: none; }
            .rtl-wf-world.lod-macro .rtl-wf-node-sub,
            .rtl-wf-world.lod-macro .rtl-wf-node-progress,
            .rtl-wf-world.lod-macro .rtl-mod-gates,
            .rtl-wf-world.lod-macro .rtl-wf-zone-tag,
            .rtl-wf-world.lod-macro .rtl-wf-edge-pill { display: none; }
            .rtl-wf-world.lod-macro .rtl-wf-node { justify-content: center; }
            .rtl-wf-world.lod-macro .rtl-wf-node-title { font-size: 13.5px; line-height: 17px; }
            .rtl-wf-world.lod-macro .rtl-wf-zone-title { font-size: 11.5px; }

            .rtl-wf-world.lod-xray .rtl-wf-node { padding: 6px 9px 5px; }
            .rtl-wf-world.lod-xray .rtl-wf-node:not(.is-module) .rtl-wf-node-sub { display: none; }
            .rtl-wf-world.lod-xray .rtl-node-xray {
              display: flex; flex-direction: column; gap: 1px;
              padding-top: 2px; border-top: 0.5px solid var(--u-line);
              font-family: var(--u-mono); font-size: 8.5px; line-height: 11px; color: var(--u-muted);
              min-width: 0;
            }
            .rtl-node-xray-line { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
            .rtl-wf-world.lod-xray .rtl-wf-node:not(.is-module) .rtl-node-xray-line:nth-child(n+2) { display: none; }
            .rtl-wf-world.lod-xray .rtl-wf-node.is-choice .rtl-node-xray { display: none; }

            /* Empty Module DAG calm notice */
            .rtl-mod-empty {
              position: absolute; inset: 0; z-index: 3;
              display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px;
              padding: 24px; text-align: center; color: var(--u-muted);
            }
            .rtl-mod-empty-card {
              max-width: 420px; padding: 18px 20px; border-radius: var(--dsw-radius-lg, 12px);
              background: var(--dsw-alias-bg-base, var(--u-bg));
              border: 0.5px solid var(--dsw-alias-border-l3, var(--u-border));
              box-shadow: var(--u-shadow);
              display: flex; flex-direction: column; align-items: center; gap: 8px;
            }
            .rtl-mod-empty-title { font-size: 14px; font-weight: 600; color: var(--u-ink); }
            .rtl-mod-empty-desc { font-size: 12.5px; line-height: 18px; color: var(--u-muted); }

            /* Redesigned Stage-Grouped Step-by-Step Execution Log Timeline */
            .rtl-tl-view {
              flex: 1; min-width: 0; min-height: 0; overflow: hidden;
              background: var(--u-ground); padding: 14px 18px;
              display: flex; flex-direction: column; gap: 10px;
            }
            .rtl-tl-head {
              flex: none;
              display: flex; align-items: stretch; justify-content: space-between; gap: 10px; flex-wrap: wrap;
            }
            .rtl-tl-kpis {
              display: grid; grid-template-columns: repeat(5, minmax(105px, 1fr)); gap: 8px; flex: 1 1 540px;
            }
            .rtl-tl-kpi {
              padding: 8px 11px; border-radius: var(--dsw-radius-md, 10px);
              background: var(--dsw-alias-bg-base, var(--u-bg));
              border: 0.5px solid var(--dsw-alias-border-l3, var(--u-border));
              display: flex; flex-direction: column; gap: 2px;
            }
            .rtl-tl-kpi.is-alert {
              border-color: color-mix(in oklab, var(--u-danger) 42%, transparent);
              background: color-mix(in oklab, var(--u-danger) 6%, var(--u-bg));
            }
            .rtl-tl-kpi-k { font-size: 10px; color: var(--u-soft); text-transform: uppercase; letter-spacing: 0.03em; }
            .rtl-tl-kpi-v { font-family: var(--u-mono); font-size: 14.5px; font-weight: 600; color: var(--u-ink); }
            .rtl-tl-kpi.is-alert .rtl-tl-kpi-v { color: var(--u-danger); }
            .rtl-tl-toolbar {
              flex: none; display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
            }
            .rtl-tl-explainer {
              font-size: 11.5px; color: var(--u-muted); line-height: 16px;
            }
            .rtl-tl-tools-right { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
            .rtl-tl-search {
              height: 28px; width: 220px; max-width: 100%; padding: 0 9px;
              border-radius: var(--dsw-radius-sm, 8px);
              border: 0.5px solid var(--u-border);
              background: var(--u-bg); color: var(--u-ink);
              font: inherit; font-size: 12px; outline: none;
            }
            .rtl-tl-search:focus { border-color: var(--u-accent); }
            .rtl-tl-list {
              flex: 1; min-height: 0; display: flex; flex-direction: column;
              border-radius: var(--dsw-radius-lg, 12px);
              background: var(--dsw-alias-bg-base, var(--u-bg));
              border: 0.5px solid var(--dsw-alias-border-l3, var(--u-border));
              overflow: hidden;
            }
            .rtl-tl-rows {
              flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain;
            }
            .rtl-tl-stage-hdr {
              position: sticky; top: 0; z-index: 2;
              display: flex; align-items: center; justify-content: space-between; gap: 8px;
              padding: 6px 14px;
              background: var(--u-fill);
              border-top: 0.5px solid var(--u-line);
              border-bottom: 0.5px solid var(--u-line);
              font-size: 11px; font-weight: 600; color: var(--u-ink);
              letter-spacing: 0.01em;
            }
            .rtl-tl-stage-hdr:first-child { border-top: none; }
            .rtl-tl-stage-cnt { font-family: var(--u-mono); font-size: 10.5px; font-weight: 500; color: var(--u-soft); }
            .rtl-tl-colhead, .rtl-tl-row {
              display: grid; grid-template-columns: 92px 146px minmax(220px, 1.8fr) minmax(136px, 0.9fr) 62px;
              align-items: center; gap: 10px; padding: 8px 14px;
            }
            .rtl-tl-colhead {
              flex: none;
              font-size: 10.5px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.03em;
              color: var(--u-soft); border-bottom: 0.5px solid var(--u-line); background: var(--u-fill);
            }
            .rtl-tl-row {
              width: 100%; border: none; border-bottom: 0.5px solid var(--u-line); background: transparent;
              text-align: left; font: inherit; color: var(--u-ink); cursor: pointer;
              transition: background-color 120ms ease;
            }
            .rtl-tl-row:last-child { border-bottom: none; }
            .rtl-tl-row:hover { background: var(--dsw-alias-interactive-bg-hover, var(--u-fill)); }
            .rtl-tl-row.is-selected { background: var(--u-tint); }
            .rtl-tl-ts { font-family: var(--u-mono); font-size: 11px; color: var(--u-soft); white-space: nowrap; }
            .rtl-tl-step-num { font-weight: 600; color: var(--u-ink); margin-right: 4px; }
            .rtl-tl-badge {
              display: inline-flex; align-items: center; justify-content: flex-start; gap: 4px;
              height: 21px; padding: 0 8px; border-radius: 5px;
              font-size: 11px; font-weight: 500;
              background: var(--u-fill); border: 0.5px solid var(--u-border); color: var(--u-ink);
              white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%;
            }
            .rtl-tl-badge.is-workflow { color: var(--u-accent); background: var(--u-tint); border-color: color-mix(in oklab, var(--u-accent) 32%, transparent); }
            .rtl-tl-badge.is-decision { color: var(--u-ink); background: var(--u-fill-2); }
            .rtl-tl-badge.is-error { color: var(--u-danger); border-color: color-mix(in oklab, var(--u-danger) 40%, transparent); background: color-mix(in oklab, var(--u-danger) 8%, transparent); }
            .rtl-tl-copy { min-width: 0; display: flex; flex-direction: column; gap: 2px; }
            .rtl-tl-title-row { display: flex; align-items: center; gap: 6px; min-width: 0; }
            .rtl-tl-title { font-size: 12.5px; font-weight: 500; color: var(--u-ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
            .rtl-tl-file-chips {
              display: inline-flex; align-items: center; gap: 4px; flex: none; min-width: 0; max-width: 100%;
            }
            .rtl-tl-file-chip {
              display: inline-flex; align-items: center; flex: none; max-width: 210px;
              overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
              font-family: var(--u-mono, var(--dsw-font-family-mono, ui-monospace, monospace));
              font-size: 10.5px; color: var(--u-accent, var(--dsw-alias-brand-primary, #3b82f6));
              padding: 0 6px; height: 18px; line-height: 18px; border-radius: 4px;
              background: var(--u-tint, rgba(59, 130, 246, 0.12));
              border: 0.5px solid color-mix(in oklab, var(--u-accent, var(--dsw-alias-brand-primary, #3b82f6)) 28%, transparent);
              cursor: default; transition: border-color 120ms ease, background 120ms ease;
            }
            .rtl-tl-file-chip:hover { border-color: var(--u-accent); }
            .rtl-tl-file-chip.is-create {
              color: var(--dsw-alias-state-success-primary, #12b76a);
              background: color-mix(in oklab, var(--dsw-alias-state-success-primary, #12b76a) 11%, transparent);
              border-color: color-mix(in oklab, var(--dsw-alias-state-success-primary, #12b76a) 34%, transparent);
            }
            .rtl-tl-file-chip.is-update {
              color: #f59e0b;
              background: color-mix(in oklab, #f59e0b 11%, transparent);
              border-color: color-mix(in oklab, #f59e0b 36%, transparent);
            }
            .rtl-tl-file-chip.is-delete {
              color: var(--dsw-alias-state-error-primary, #ef4444);
              background: color-mix(in oklab, var(--dsw-alias-state-error-primary, #ef4444) 11%, transparent);
              border-color: color-mix(in oklab, var(--dsw-alias-state-error-primary, #ef4444) 36%, transparent);
            }
            .rtl-tl-file-more {
              flex: none; font-family: var(--u-mono); font-size: 10px; color: var(--u-muted);
              padding: 0 5px; height: 18px; line-height: 18px; border-radius: 4px;
              background: var(--u-fill-2); border: 0.5px solid var(--u-border);
            }
            .rtl-file-hover-head {
              display: flex; align-items: center; gap: 6px; min-width: 0;
            }
            .rtl-file-hover-op {
              flex: none; font-family: var(--dsw-font-family-mono, ui-monospace, monospace);
              font-size: 9.5px; font-weight: 700; letter-spacing: 0.04em;
              padding: 1px 5px; border-radius: 4px;
              color: var(--dsw-alias-brand-primary, #3b82f6);
              background: rgba(59, 130, 246, 0.14);
              border: 0.5px solid rgba(59, 130, 246, 0.35);
            }
            .rtl-file-hover-op.is-create { color: #12b76a; background: rgba(18, 183, 106, 0.14); border-color: rgba(18, 183, 106, 0.36); }
            .rtl-file-hover-op.is-update { color: #f59e0b; background: rgba(245, 158, 11, 0.14); border-color: rgba(245, 158, 11, 0.38); }
            .rtl-file-hover-op.is-delete { color: #ef4444; background: rgba(239, 68, 68, 0.14); border-color: rgba(239, 68, 68, 0.38); }
            .rtl-file-hover-path {
              font-family: var(--dsw-font-family-mono, ui-monospace, monospace);
              font-size: 11px; line-height: 1.45;
              color: var(--dsw-alias-text-secondary, #a3a3a3);
              word-break: break-all; user-select: text;
            }
            .rtl-tl-detail { font-size: 11.5px; color: var(--u-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
            .rtl-tl-dur-cell { display: flex; align-items: center; gap: 8px; min-width: 0; }
            .rtl-tl-track {
              flex: 1; position: relative; height: 7px; border-radius: 999px;
              background: var(--u-fill-2); overflow: hidden;
            }
            .rtl-tl-bar {
              position: absolute; left: 0; top: 0; bottom: 0; border-radius: 999px;
              background: var(--u-accent); opacity: 0.85;
            }
            .rtl-tl-bar.is-fast { background: var(--u-ink); opacity: 0.45; }
            .rtl-tl-bar.is-error { background: var(--u-danger); opacity: 0.95; }
            .rtl-tl-bar.is-warning { background: #f59e0b; opacity: 0.95; }
            .rtl-tl-dur { font-family: var(--u-mono); font-size: 11px; color: var(--u-muted); min-width: 48px; text-align: right; white-space: nowrap; }
            .rtl-tl-outcome {
              justify-self: end; display: inline-flex; align-items: center; justify-content: center;
              height: 19px; min-width: 44px; padding: 0 6px; border-radius: 999px;
              font-family: var(--u-mono); font-size: 10px; font-weight: 600;
              border: 0.5px solid var(--u-border); background: var(--u-fill); color: var(--u-muted);
            }
            .rtl-tl-outcome.is-pass {
              color: var(--dsw-alias-state-success-primary, #12b76a);
              background: color-mix(in oklab, var(--dsw-alias-state-success-primary, #12b76a) 12%, transparent);
              border-color: color-mix(in oklab, var(--dsw-alias-state-success-primary, #12b76a) 38%, transparent);
            }
            .rtl-tl-outcome.is-fail {
              color: var(--u-danger);
              background: color-mix(in oklab, var(--u-danger) 12%, transparent);
              border-color: color-mix(in oklab, var(--u-danger) 42%, transparent);
            }
            .rtl-tl-outcome.is-warn {
              color: #d97706;
              background: color-mix(in oklab, #f59e0b 12%, transparent);
              border-color: color-mix(in oklab, #f59e0b 40%, transparent);
            }
            @media (max-width: 860px) {
              .rtl-tl-kpis { grid-template-columns: repeat(2, minmax(110px, 1fr)); }
              .rtl-tl-colhead, .rtl-tl-row { grid-template-columns: 76px 110px minmax(140px, 1fr) 54px; }
              .rtl-tl-dur-cell, .rtl-tl-col-dur { display: none; }
            }

            /* Flat-Row 2-Level Inspector (Docked >= 860px so canvas auto-scales instead of occluding stations) */
            .rtl-wf-inspector {
              width: 348px; max-width: 40%; flex: none;
              border-left: 0.5px solid var(--dsw-alias-border-l3, var(--u-line)); background: var(--dsw-alias-bg-base, var(--u-bg));
              display: flex; flex-direction: column; overflow: hidden;
            }
            @media (max-width: 860px) {
              .rtl-wf-inspector {
                position: absolute; right: 12px; top: 12px; bottom: 12px;
                width: min(348px, calc(100% - 24px)); max-width: calc(100% - 24px); z-index: 15;
                border: 0.5px solid var(--dsw-alias-border-l3, var(--u-border-strong)); border-radius: var(--dsw-radius-lg, 12px);
                box-shadow: var(--dsw-elevation-prominent, 0 12px 32px -8px rgb(0 0 0 / .24));
              }
            }
            .rtl-insp-tabs {
              flex: none; padding: 8px 14px;
              border-bottom: 0.5px solid var(--dsw-alias-border-l2, var(--u-line));
            }
            .rtl-insp-seg { width: 100%; }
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
            .rtl-wf-insp-body { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; }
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
              margin: 0; max-height: 148px; overflow-y: auto; overscroll-behavior: contain;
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

            /* Settings -> Dedicated Global Docs Tab (Drive + NotebookLM Mini) */
            .rtl-gdocs-tab {
              display: flex;
              flex-direction: column;
              gap: 14px;
              min-height: 0;
              color: var(--dsw-alias-label-primary, #e5e5e5);
            }
            .rtl-gdocs-header {
              display: flex;
              align-items: flex-start;
              justify-content: space-between;
              gap: 14px;
              flex-wrap: wrap;
            }
            .rtl-gdocs-h-title {
              margin: 0;
              font-size: 18px;
              font-weight: 600;
              line-height: 24px;
              color: var(--dsw-alias-label-primary, #e5e5e5);
              display: inline-flex;
              align-items: center;
              gap: 8px;
            }
            .rtl-gdocs-toolbar {
              display: flex;
              align-items: center;
              justify-content: space-between;
              gap: 10px;
              flex-wrap: wrap;
            }
            .rtl-gdocs-search {
              flex: 1;
              min-width: 170px;
              height: 30px;
              padding: 0 10px;
              border-radius: 7px;
              border: 0.5px solid var(--dsw-alias-border-l2, rgba(127, 127, 127, 0.28));
              background: var(--dsw-alias-bg-layer, rgba(127, 127, 127, 0.08));
              color: var(--dsw-alias-label-primary, #e5e5e5);
              font-size: 12px;
              outline: none;
            }
            .rtl-gdocs-search:focus { border-color: var(--dsw-alias-brand-primary, #3b82f6); }
            .rtl-gdocs-filters {
              display: inline-flex;
              align-items: center;
              gap: 4px;
              flex-wrap: wrap;
            }
            .rtl-gdocs-filter-btn {
              height: 26px;
              padding: 0 9px;
              border-radius: 6px;
              font-size: 11.5px;
              border: 0.5px solid var(--dsw-alias-border-l2, rgba(127, 127, 127, 0.24));
              background: transparent;
              color: var(--dsw-alias-label-secondary, #8e8e93);
              cursor: pointer;
            }
            .rtl-gdocs-filter-btn.is-active {
              color: var(--dsw-alias-label-primary, #ffffff);
              background: var(--dsw-alias-bg-layer, rgba(127, 127, 127, 0.18));
              border-color: var(--dsw-alias-brand-primary, #3b82f6);
            }
            .rtl-gdocs-meta-row {
              display: flex;
              align-items: center;
              gap: 8px;
              flex-wrap: wrap;
            }
            .rtl-gdocs-pill {
              display: inline-flex;
              align-items: center;
              gap: 5px;
              height: 21px;
              padding: 0 8px;
              border-radius: 999px;
              font-size: 11px;
              font-family: var(--dsw-font-family-mono, ui-monospace, monospace);
              color: var(--dsw-alias-label-secondary, #8e8e93);
              background: var(--dsw-alias-bg-layer, rgba(127, 127, 127, 0.08));
              border: 0.5px solid var(--dsw-alias-border-l2, rgba(127, 127, 127, 0.22));
            }
            .rtl-gdocs-pill.is-ok {
              color: #12b76a;
              background: rgba(18, 183, 106, 0.10);
              border-color: rgba(18, 183, 106, 0.34);
            }
            .rtl-gdocs-pill.is-err {
              color: #ef4444;
              background: rgba(239, 68, 68, 0.10);
              border-color: rgba(239, 68, 68, 0.34);
            }
            .rtl-gdocs-pill.is-accent {
              color: #3b82f6;
              background: rgba(59, 130, 246, 0.11);
              border-color: rgba(59, 130, 246, 0.34);
            }
            .rtl-gdocs-dropzone {
              display: flex;
              align-items: center;
              justify-content: space-between;
              gap: 12px;
              padding: 11px 14px;
              border-radius: 10px;
              border: 1px dashed var(--dsw-alias-border-l2, rgba(127, 127, 127, 0.32));
              background: var(--dsw-alias-bg-layer, rgba(127, 127, 127, 0.05));
              transition: border-color 140ms ease, background 140ms ease;
            }
            .rtl-gdocs-dropzone.is-drag {
              border-color: var(--dsw-alias-brand-primary, #3b82f6);
              background: rgba(59, 130, 246, 0.08);
            }
            .rtl-gdocs-drop-copy {
              font-size: 12px;
              line-height: 18px;
              color: var(--dsw-alias-label-secondary, #8e8e93);
            }
            .rtl-gdocs-banner {
              padding: 8px 11px;
              border-radius: 8px;
              font-size: 12px;
              line-height: 17px;
              background: rgba(59, 130, 246, 0.09);
              border: 0.5px solid rgba(59, 130, 246, 0.3);
              color: var(--dsw-alias-label-primary, #e5e5e5);
            }
            .rtl-gdocs-banner.is-err {
              background: rgba(239, 68, 68, 0.09);
              border-color: rgba(239, 68, 68, 0.34);
              color: #ef4444;
            }
            .rtl-gdocs-list {
              display: flex;
              flex-direction: column;
              border: 0.5px solid var(--dsw-alias-border-l2, rgba(127, 127, 127, 0.2));
              border-radius: 10px;
              overflow: hidden;
            }
            .rtl-gdocs-item {
              display: flex;
              flex-direction: column;
              gap: 8px;
              padding: 10px 12px;
              border-bottom: 0.5px solid var(--dsw-alias-border-l2, rgba(127, 127, 127, 0.16));
              transition: opacity 140ms ease;
            }
            .rtl-gdocs-item.is-disabled { opacity: 0.56; }
            .rtl-gdocs-item:last-child { border-bottom: none; }
            .rtl-gdocs-row {
              display: flex;
              align-items: center;
              justify-content: space-between;
              gap: 10px;
              flex-wrap: wrap;
            }
            .rtl-gdocs-row-left {
              display: flex;
              align-items: center;
              gap: 8px;
              min-width: 0;
              flex: 1;
              flex-wrap: wrap;
            }
            .rtl-ext-badge {
              display: inline-flex;
              align-items: center;
              justify-content: center;
              flex: none;
              min-width: 28px;
              height: 18px;
              padding: 0 5px;
              border-radius: 4px;
              font-family: var(--dsw-font-family-mono, ui-monospace, monospace);
              font-size: 9.5px;
              font-weight: 700;
              letter-spacing: 0.03em;
              border: 0.5px solid transparent;
            }
            .rtl-ext-badge.tone-pdf { color: #ef4444; background: rgba(239, 68, 68, 0.13); border-color: rgba(239, 68, 68, 0.34); }
            .rtl-ext-badge.tone-doc { color: #3b82f6; background: rgba(59, 130, 246, 0.13); border-color: rgba(59, 130, 246, 0.34); }
            .rtl-ext-badge.tone-xls { color: #12b76a; background: rgba(18, 183, 106, 0.13); border-color: rgba(18, 183, 106, 0.34); }
            .rtl-ext-badge.tone-ppt { color: #f59e0b; background: rgba(245, 158, 11, 0.13); border-color: rgba(245, 158, 11, 0.34); }
            .rtl-ext-badge.tone-rtl { color: #a855f7; background: rgba(168, 85, 247, 0.13); border-color: rgba(168, 85, 247, 0.34); }
            .rtl-ext-badge.tone-wav { color: #06b6d4; background: rgba(6, 182, 212, 0.13); border-color: rgba(6, 182, 212, 0.34); }
            .rtl-ext-badge.tone-json { color: #eab308; background: rgba(234, 179, 8, 0.13); border-color: rgba(234, 179, 8, 0.34); }
            .rtl-ext-badge.tone-py { color: #0ea5e9; background: rgba(14, 165, 233, 0.13); border-color: rgba(14, 165, 233, 0.34); }
            .rtl-ext-badge.tone-txt { color: #94a3b8; background: rgba(148, 163, 184, 0.13); border-color: rgba(148, 163, 184, 0.32); }
            .rtl-gdocs-stats {
              font-size: 11px;
              color: var(--dsw-alias-label-secondary, #8e8e93);
              font-family: var(--dsw-font-family-mono, ui-monospace, monospace);
            }
            .rtl-gdocs-actions {
              display: inline-flex;
              align-items: center;
              gap: 5px;
              flex: none;
            }
            .rtl-gdocs-preview {
              margin: 0;
              padding: 10px 12px;
              max-height: 230px;
              overflow: auto;
              border-radius: 8px;
              font-family: var(--dsw-font-family-mono, ui-monospace, monospace);
              font-size: 11px;
              line-height: 1.5;
              white-space: pre-wrap;
              word-break: break-word;
              color: var(--dsw-alias-label-primary, #e5e5e5);
              background: var(--dsw-alias-bg-layer, rgba(0, 0, 0, 0.18));
              border: 0.5px solid var(--dsw-alias-border-l2, rgba(127, 127, 127, 0.22));
            }
            .rtl-gdocs-empty {
              padding: 18px 12px;
              font-size: 12px;
              color: var(--dsw-alias-label-secondary, #8e8e93);
              text-align: center;
            }

            /* Right-Side Session Panel: Outputs & Artifacts */
            .rtl-sp-list {
              display: flex;
              flex-direction: column;
              gap: 2px;
            }
            .rtl-sp-item {
              display: flex;
              flex-direction: column;
              gap: 4px;
            }
            .rtl-sp-row {
              display: flex;
              align-items: center;
              justify-content: space-between;
              gap: 8px;
              width: 100%;
              padding: 5px 7px;
              border: none;
              border-radius: 7px;
              background: transparent;
              color: var(--dsw-alias-label-primary, #e5e5e5);
              font-size: 12px;
              line-height: 17px;
              text-align: left;
              cursor: pointer;
              transition: background 110ms ease;
            }
            .rtl-sp-row:hover,
            .rtl-sp-row.is-open {
              background: var(--dsw-alias-bg-layer, rgba(127, 127, 127, 0.14));
            }
            .rtl-sp-row-left {
              display: flex;
              align-items: center;
              gap: 7px;
              min-width: 0;
              flex: 1;
            }
            .rtl-sp-name {
              min-width: 0;
              overflow: hidden;
              text-overflow: ellipsis;
              white-space: nowrap;
              font-family: var(--dsw-font-family-mono, ui-monospace, monospace);
              font-size: 11.5px;
            }
            .rtl-sp-meta {
              flex: none;
              font-family: var(--dsw-font-family-mono, ui-monospace, monospace);
              font-size: 10px;
              color: var(--dsw-alias-label-secondary, #8e8e93);
            }
            .rtl-sp-meta.is-pass {
              color: #12b76a;
              font-weight: 600;
            }
            .rtl-sp-fold {
              align-self: flex-start;
              margin-top: 2px;
              padding: 3px 7px;
              border: none;
              border-radius: 6px;
              background: transparent;
              color: var(--dsw-alias-label-secondary, #8e8e93);
              font-size: 11.5px;
              cursor: pointer;
            }
            .rtl-sp-fold:hover {
              color: var(--dsw-alias-label-primary, #e5e5e5);
              background: var(--dsw-alias-bg-layer, rgba(127, 127, 127, 0.12));
            }
            .rtl-sp-preview-box {
              margin: 2px 0 4px;
              padding: 8px 9px;
              max-height: 200px;
              overflow: auto;
              border-radius: 7px;
              font-family: var(--dsw-font-family-mono, ui-monospace, monospace);
              font-size: 10.5px;
              line-height: 1.45;
              white-space: pre-wrap;
              word-break: break-word;
              color: var(--dsw-alias-label-primary, #e5e5e5);
              background: var(--dsw-alias-bg-layer, rgba(0, 0, 0, 0.24));
              border: 0.5px solid var(--dsw-alias-border-l2, rgba(127, 127, 127, 0.24));
            }
            .rtl-sp-count {
              font-family: var(--dsw-font-family-mono, ui-monospace, monospace);
              font-size: 11px;
              color: var(--dsw-alias-label-secondary, #8e8e93);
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

            /* Settings -> Models dedicated ChatGPT OAuth card (9router / Cockpit Tools inspired) */
            .rtl-cgpt-status-idle {
              color: var(--dsw-alias-label-secondary, #6b6b68);
            }
            .rtl-conn-dot.is-idle {
              background: var(--dsw-alias-label-tertiary, #94948f);
            }
            .rtl-conn-dot.is-warn {
              background: #f59e0b;
            }
            .rtl-cgpt-actions-row {
              display: inline-flex;
              align-items: center;
              gap: 8px;
              flex-wrap: wrap;
              margin-left: auto;
            }
            .rtl-cgpt-btn-sm {
              height: 28px;
              padding: 0 10px;
              font-size: 12px;
            }
            .rtl-cgpt-btn-danger {
              color: var(--dsw-alias-state-error-primary, #f04438);
              border-color: color-mix(in oklab, var(--dsw-alias-state-error-primary, #f04438) 32%, transparent);
            }
            .rtl-cgpt-plan {
              flex: none;
              padding: 1px 6px;
              border-radius: var(--dsw-radius-xs, 4px);
              font-size: 10.5px;
              font-weight: 600;
              line-height: 16px;
              letter-spacing: 0.03em;
              text-transform: uppercase;
              border: 0.5px solid var(--dsw-alias-border-l3, rgba(0, 0, 0, 0.16));
              color: var(--dsw-alias-label-secondary, #6b6b68);
              background: var(--dsw-alias-bg-layer-1, rgba(0, 0, 0, 0.04));
            }
            .rtl-cgpt-plan.is-plus {
              color: #10a37f;
              border-color: color-mix(in oklab, #10a37f 40%, transparent);
              background: color-mix(in oklab, #10a37f 10%, transparent);
            }
            .rtl-cgpt-plan.is-pro {
              color: #7c3aed;
              border-color: color-mix(in oklab, #7c3aed 40%, transparent);
              background: color-mix(in oklab, #7c3aed 10%, transparent);
            }
            .rtl-cgpt-plan.is-team,
            .rtl-cgpt-plan.is-enterprise {
              color: #2563eb;
              border-color: color-mix(in oklab, #2563eb 40%, transparent);
              background: color-mix(in oklab, #2563eb 10%, transparent);
            }
            .rtl-cgpt-drawer {
              display: flex;
              flex-direction: column;
              gap: 10px;
              padding: 12px 14px;
              border-radius: var(--dsw-radius-lg, 12px);
              border: 0.5px solid var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.12));
              background: var(--dsw-alias-bg-module-platform, var(--dsw-alias-bg-layer-1, #f5f5f4));
            }
            .rtl-cgpt-drawer-head {
              display: flex;
              align-items: center;
              justify-content: space-between;
              gap: 8px;
              flex-wrap: wrap;
              font-size: 13px;
              font-weight: 500;
              color: var(--dsw-alias-label-primary, #141413);
            }
            .rtl-cgpt-drawer-hint {
              font-size: 12px;
              line-height: 18px;
              color: var(--dsw-alias-label-secondary, #6b6b68);
            }
            .rtl-cgpt-device-box {
              display: flex;
              align-items: center;
              justify-content: space-between;
              gap: 10px;
              flex-wrap: wrap;
              padding: 10px 12px;
              border-radius: var(--dsw-radius-md, 8px);
              border: 0.5px solid var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.14));
              background: var(--dsw-alias-bg-base, #ffffff);
            }
            .rtl-cgpt-device-code {
              font-family: var(--ds-font-family-code, ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace);
              font-size: 20px;
              font-weight: 700;
              letter-spacing: 0.14em;
              color: var(--dsw-alias-label-primary, #141413);
              user-select: all;
            }
            .rtl-cgpt-textarea {
              box-sizing: border-box;
              width: 100%;
              min-height: 84px;
              padding: 8px 10px;
              border-radius: var(--dsw-radius-md, 8px);
              border: 0.5px solid var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.16));
              background: var(--dsw-alias-bg-base, #ffffff);
              color: var(--dsw-alias-label-primary, #141413);
              font-family: var(--ds-font-family-code, ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace);
              font-size: 12px;
              line-height: 1.45;
              resize: vertical;
              outline: none;
            }
            .rtl-cgpt-textarea:focus {
              border-color: var(--dsw-alias-label-primary, #141413);
            }
            .rtl-cgpt-accounts {
              display: flex;
              flex-direction: column;
              gap: 10px;
            }
            .rtl-cgpt-acct {
              display: flex;
              flex-direction: column;
              gap: 8px;
              padding: 10px 12px;
              border-radius: var(--dsw-radius-lg, 12px);
              border: 0.5px solid var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.12));
              background: var(--dsw-alias-bg-module-platform, var(--dsw-alias-bg-layer-1, #f5f5f4));
            }
            .rtl-cgpt-acct.is-active {
              border-color: color-mix(in oklab, var(--dsw-alias-state-success-primary, #12b76a) 45%, var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.14)));
            }
            .rtl-cgpt-acct-top {
              display: flex;
              align-items: center;
              justify-content: space-between;
              gap: 8px;
              flex-wrap: wrap;
            }
            .rtl-cgpt-acct-id {
              display: inline-flex;
              align-items: center;
              gap: 7px;
              flex-wrap: wrap;
              min-width: 0;
            }
            .rtl-cgpt-acct-email {
              font-size: 13px;
              font-weight: 500;
              color: var(--dsw-alias-label-primary, #141413);
              word-break: break-all;
            }
            .rtl-cgpt-quota-grid {
              display: grid;
              grid-template-columns: repeat(2, minmax(0, 1fr));
              gap: 10px;
            }
            @media (max-width: 560px) {
              .rtl-cgpt-quota-grid {
                grid-template-columns: 1fr;
              }
            }
            .rtl-cgpt-qitem {
              display: flex;
              flex-direction: column;
              gap: 4px;
            }
            .rtl-cgpt-qmeta {
              display: flex;
              align-items: center;
              justify-content: space-between;
              gap: 6px;
              font-size: 11.5px;
              color: var(--dsw-alias-label-secondary, #6b6b68);
            }
            .rtl-cgpt-qpct {
              font-family: var(--ds-font-family-code, ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace);
              font-weight: 600;
              color: var(--dsw-alias-label-primary, #141413);
            }
            .rtl-cgpt-qbar {
              width: 100%;
              height: 5px;
              border-radius: 999px;
              background: var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.12));
              overflow: hidden;
            }
            .rtl-cgpt-qfill {
              height: 100%;
              border-radius: 999px;
              background: var(--dsw-alias-state-success-primary, #12b76a);
              transition: width 220ms ease;
            }
            .rtl-cgpt-qfill.is-warn {
              background: #f59e0b;
            }
            .rtl-cgpt-qfill.is-crit {
              background: var(--dsw-alias-state-error-primary, #f04438);
            }
            .rtl-cgpt-models-note {
              font-size: 12px;
              line-height: 18px;
              color: var(--dsw-alias-label-secondary, #6b6b68);
            }
            .rtl-cgpt-models-note code {
              font-family: var(--ds-font-family-code, ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace);
              font-size: 11.5px;
            }
          `,
        },
      },
    };
  },

  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const Primitives = require('@deepseek-ai/dsh-client-ui-primitives/client') || {};
    const {
      Button,
      Pill,
      SegmentedControl,
      Menu,
      Tooltip,
      HoverCard,
      HoverCardGroup,
      StateDot,
      Switch,
      relativeTime,
      IconBranchOutlineRegular,
      IconCloseOutlineRegular,
      IconFolderCloseRegular,
      IconEyeOffOutlineRegular,
      IconSparkleRegular,
      IconChevronDownOutlineRegular,
      IconChevronLeftOutlineRegular,
      IconCodeOutlineRegular,
      IconRefreshOutlineRegular,
      IconCompareSplitOutlineRegular,
      IconGaugeOutlineRegular,
      IconPlusOutlineRegular,
      IconFullscreenOutlineRegular,
      IconPlayOutlineRegular,
      IconPauseOutlineRegular,
      IconInfoOutlineRegular,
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
      if (id === 'block_signoff' || id === 'block_top_synth' || id === 'mod_signoff') {
        return h('svg', common, h('path', { d: 'M8 2.2 13 4.3v3.8c0 3-2.1 5.1-5 6.1-2.9-1-5-3.1-5-6.1V4.3L8 2.2z' }), h('path', { d: 'm5.8 8.2 1.6 1.6 3-3.1' }));
      }
      return h('svg', common, h('rect', { x: 4, y: 4, width: 8, height: 8, rx: 1.5 }), h('path', { d: 'M6 2v2M10 2v2M6 12v2M10 12v2M2 6h2M2 10h2M12 6h2M12 10h2' }));
    }

    function StatusRing({ status }) {
      const isDone = status === 'done';
      const isRun = status === 'running';
      const isErr = status === 'error';
      const isWarn = status === 'warning' || status === 'partial';
      const cls = isDone ? 'done' : isRun ? 'running' : isErr ? 'error' : isWarn ? 'warning' : status === 'standby' ? 'standby' : '';
      return h(
        'span',
        { className: `rtl-st-ring ${cls}` },
        isDone
          ? h('svg', { width: 8, height: 8, viewBox: '0 0 12 12', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' }, h('path', { d: 'm2.5 6.2 2.4 2.4 4.6-4.8' }))
          : isErr || isWarn
            ? h('svg', { width: 8, height: 8, viewBox: '0 0 12 12', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' }, h('path', { d: 'M6 3v3.5M6 9h.01' }))
            : null
      );
    }

    function verdictToneCls(verdict) {
      if (verdict === 'pass') return 'is-pass';
      if (verdict === 'fail') return 'is-fail';
      if (verdict === 'running') return 'is-running';
      if (verdict === 'incomplete') return 'is-warning';
      return 'is-idle';
    }

    function formatDurationShort(ms) {
      const n = Number(ms || 0);
      if (!(n > 0)) return '—';
      if (n < 1000) return `${Math.round(n)}ms`;
      if (n < 60_000) return `${(n / 1000).toFixed(2)}s`;
      const m = Math.floor(n / 60_000);
      const s = Math.round((n % 60_000) / 1000);
      return `${m}m ${s}s`;
    }

    function formatRelTimeFallback(tsMs) {
      const n = Number(tsMs || 0);
      if (!(n > 0)) return '';
      if (typeof relativeTime === 'function') {
        try {
          const out = relativeTime(n, Date.now());
          if (typeof out === 'string' && out) return out;
        } catch {}
      }
      const diffSec = Math.max(0, Math.round((Date.now() - n) / 1000));
      if (diffSec < 60) return 'just now';
      if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
      if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
      return `${Math.floor(diffSec / 86400)}d ago`;
    }

    function formatExactTime(tsMs) {
      const n = Number(tsMs || 0);
      if (!(n > 0)) return '';
      try {
        return new Date(n).toLocaleString();
      } catch {
        return '';
      }
    }

    function renderSessionHoverBody(item, verdictInfo) {
      const v = verdictInfo || { verdict: 'idle', dotState: 'idle', shortBadge: 'No RTL', labelVi: 'No RTL run yet', reason: '' };
      const tone = verdictToneCls(v.verdict);
      const rel = formatRelTimeFallback(item.updatedAt);
      const exact = formatExactTime(item.updatedAt);
      return h(
        'div',
        { className: 'rtl-hover-card', 'data-rtl-session-hovercard': item.id || 'session' },
        h('div', { className: 'rtl-hover-title' }, item.title),
        h(
          'div',
          { className: 'rtl-hover-path' },
          item.isNoWorkspace
            ? 'No workspace (::no-workspace)'
            : `${item.groupLabel && item.groupLabel !== item.folderName ? `[${item.groupLabel}] ` : ''}${item.cwd}`
        ),
        rel || exact
          ? h('div', { className: 'rtl-hover-meta' }, rel && exact ? `Updated: ${rel} · ${exact}` : (rel || exact))
          : null,
        h(
          'div',
          { className: `rtl-hover-status ${tone}` },
          typeof StateDot === 'function' ? h(StateDot, { state: v.dotState || 'idle' }) : null,
          h('span', null, v.labelVi || v.shortBadge || 'No RTL run yet')
        ),
        v.topModule ? h('div', { className: 'rtl-hover-meta' }, `Top module: ${v.topModule}`) : null,
        v.reason ? h('div', { className: 'rtl-hover-reason' }, v.reason) : null
      );
    }

    function wrapWithHoverCard(anchor, content, opts = {}) {
      if (typeof HoverCard === 'function' && content) {
        return h(HoverCard, {
          ...(opts.key != null ? { key: opts.key } : {}),
          anchor,
          content,
          openDelayMs: opts.openDelayMs ?? 280,
          grouped: Boolean(opts.grouped),
          disabled: Boolean(opts.disabled),
          ...(opts.copyText
            ? {
                copyText: opts.copyText,
                copyLabel: opts.copyLabel || 'Copy session title',
                copiedLabel: opts.copiedLabel || 'Copied',
              }
            : {}),
        });
      }
      return anchor;
    }

    function crudOpBadgeMeta(op) {
      const k = String(op || '').toLowerCase();
      if (k === 'create') return { cls: 'is-create', label: 'WRITE' };
      if (k === 'update') return { cls: 'is-update', label: 'EDIT' };
      if (k === 'delete') return { cls: 'is-delete', label: 'DELETE' };
      if (k === 'read') return { cls: 'is-read', label: 'READ' };
      return { cls: 'is-read', label: 'FILE' };
    }

    function renderCrudFileChips(targets, fallbackName = '', fallbackFullPath = '', fallbackOp = '') {
      const list = Array.isArray(targets) && targets.length > 0
        ? targets
        : (fallbackName
            ? [{ name: fallbackName, fullPath: fallbackFullPath || fallbackName, crudOp: fallbackOp }]
            : []);
      if (list.length === 0) return null;
      const shown = list.slice(0, 3);
      const extra = list.length - shown.length;
      return h(
        'span',
        { className: 'rtl-tl-file-chips' },
        shown.map((t, idx) => {
          const name = String(t?.name || '').trim();
          if (!name) return null;
          const fullPath = String(t?.fullPath || name).trim();
          const op = t?.crudOp || fallbackOp || '';
          const opMeta = crudOpBadgeMeta(op);
          const chipEl = h(
            'span',
            {
              key: `${name}-${idx}`,
              className: `rtl-tl-file-chip ${opMeta.cls}`,
              'data-rtl-file-chip': name,
              'data-rtl-file-fullpath': fullPath,
              'data-rtl-file-op': op || 'read',
              title: fullPath,
            },
            name
          );
          const hoverBody = h(
            'div',
            { className: 'rtl-hover-card', 'data-rtl-file-hovercard': name },
            h(
              'div',
              { className: 'rtl-file-hover-head' },
              h('span', { className: `rtl-file-hover-op ${opMeta.cls}` }, opMeta.label),
              h('span', { className: 'rtl-hover-title' }, name)
            ),
            h('div', { className: 'rtl-file-hover-path' }, fullPath)
          );
          return wrapWithHoverCard(chipEl, hoverBody, {
            key: `${name}-${idx}`,
            openDelayMs: 180,
            copyText: fullPath,
            copyLabel: 'Copy full path',
            copiedLabel: 'Copied',
          });
        }),
        extra > 0 ? h('span', { className: 'rtl-tl-file-more', title: list.slice(3).map((x) => x.fullPath || x.name).join('\n') }, `+${extra}`) : null
      );
    }

    function easeTravel(u) {
      const x = Math.max(0, Math.min(1, u));
      return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
    }

    // Pure Workflow Canvas Camera & Gesture Helpers (exposed for unit verification)
    const MIN_WF_ZOOM = 0.25;
    const MAX_WF_ZOOM = 2.5;

    function clampWorkflowView(view, vpWidth, vpHeight, worldWidth = 1424, worldHeight = 548) {
      const rawZ = Number.isFinite(view?.zoom) ? view.zoom : 0.9;
      const zoom = Math.round(Math.min(MAX_WF_ZOOM, Math.max(MIN_WF_ZOOM, rawZ)) * 10000) / 10000;
      let x = Number.isFinite(view?.x) ? view.x : 0;
      let y = Number.isFinite(view?.y) ? view.y : 0;
      if (vpWidth > 40 && vpHeight > 40) {
        const scaledW = worldWidth * zoom;
        const scaledH = worldHeight * zoom;
        const effMarginX = Math.min(140, Math.round(vpWidth * 0.28), Math.max(40, Math.round(scaledW * 0.6)));
        const effMarginY = Math.min(140, Math.round(vpHeight * 0.28), Math.max(40, Math.round(scaledH * 0.6)));
        const loX = Math.min(effMarginX - scaledW, vpWidth - effMarginX);
        const hiX = Math.max(effMarginX - scaledW, vpWidth - effMarginX);
        const loY = Math.min(effMarginY - scaledH, vpHeight - effMarginY);
        const hiY = Math.max(effMarginY - scaledH, vpHeight - effMarginY);
        x = Math.min(hiX, Math.max(loX, x));
        y = Math.min(hiY, Math.max(loY, y));
      }
      return {
        x: Math.round(x * 100) / 100,
        y: Math.round(y * 100) / 100,
        zoom,
      };
    }

    function zoomWorkflowAroundPoint(view, nextZoomRaw, focalX, focalY, vpWidth, vpHeight, worldWidth = 1424, worldHeight = 548) {
      const prevZoom = Math.min(MAX_WF_ZOOM, Math.max(MIN_WF_ZOOM, Number.isFinite(view?.zoom) ? view.zoom : 0.9));
      const nextZoom = Math.round(Math.min(MAX_WF_ZOOM, Math.max(MIN_WF_ZOOM, Number.isFinite(nextZoomRaw) ? nextZoomRaw : prevZoom)) * 10000) / 10000;
      const fx = Number.isFinite(focalX) ? focalX : (vpWidth > 0 ? vpWidth / 2 : 0);
      const fy = Number.isFinite(focalY) ? focalY : (vpHeight > 0 ? vpHeight / 2 : 0);
      const wx = (fx - (Number.isFinite(view?.x) ? view.x : 0)) / prevZoom;
      const wy = (fy - (Number.isFinite(view?.y) ? view.y : 0)) / prevZoom;
      const nx = fx - wx * nextZoom;
      const ny = fy - wy * nextZoom;
      return clampWorkflowView({ x: nx, y: ny, zoom: nextZoom }, vpWidth, vpHeight, worldWidth, worldHeight);
    }

    function computeFitWorkflowView(vpWidth, vpHeight, worldWidth = 1424, worldHeight = 548) {
      if (!(vpWidth > 40 && vpHeight > 40)) return { x: 24, y: 24, zoom: 0.9 };
      const rawZ = Math.min(1.05, Math.max(MIN_WF_ZOOM, Math.min((vpWidth - 28) / worldWidth, (vpHeight - 32) / worldHeight)));
      const zoom = Math.max(MIN_WF_ZOOM, Math.floor(rawZ * 100) / 100);
      const x = Math.round((vpWidth - worldWidth * zoom) / 2);
      const y = Math.round((vpHeight - worldHeight * zoom) / 2);
      return clampWorkflowView({ x, y, zoom }, vpWidth, vpHeight, worldWidth, worldHeight);
    }

    function panNodeIntoComfortZone(view, node, vpWidth, vpHeight, worldWidth = 1424, worldHeight = 548) {
      if (!node || !(vpWidth > 40 && vpHeight > 40)) {
        return clampWorkflowView(view, vpWidth, vpHeight, worldWidth, worldHeight);
      }
      const z = Math.min(MAX_WF_ZOOM, Math.max(MIN_WF_ZOOM, Number.isFinite(view?.zoom) ? view.zoom : 0.9));
      const nw = (node.width || 176) * z;
      const nh = (node.height || 74) * z;
      const pad = Math.min(28, Math.max(12, Math.round(Math.min(vpWidth, vpHeight) * 0.06)));
      let nx = Number.isFinite(view?.x) ? view.x : 0;
      let ny = Number.isFinite(view?.y) ? view.y : 0;
      const left = nx + (node.x || 0) * z;
      const right = left + nw;
      const top = ny + (node.y || 0) * z;
      const bottom = top + nh;
      if (nw + pad * 2 >= vpWidth) {
        nx = (vpWidth - nw) / 2 - (node.x || 0) * z;
      } else if (left < pad) {
        nx += (pad - left);
      } else if (right > vpWidth - pad) {
        nx -= (right - (vpWidth - pad));
      }
      if (nh + pad * 2 >= vpHeight) {
        ny = (vpHeight - nh) / 2 - (node.y || 0) * z;
      } else if (top < pad) {
        ny += (pad - top);
      } else if (bottom > vpHeight - pad) {
        ny -= (bottom - (vpHeight - pad));
      }
      return clampWorkflowView({ x: nx, y: ny, zoom: z }, vpWidth, vpHeight, worldWidth, worldHeight);
    }

    function classifyWheelGesture(ev, lastTouchpadPanAt = 0, now = Date.now()) {
      const dxRaw = Number(ev?.deltaX || 0);
      const dyRaw = Number(ev?.deltaY || 0);
      const deltaMode = Number(ev?.deltaMode || 0);
      if (ev?.ctrlKey || ev?.metaKey) {
        return { kind: 'pinch_zoom', isTouchpad: false };
      }
      if (ev?.altKey) {
        return { kind: 'wheel_zoom', isTouchpad: false };
      }
      if (ev?.shiftKey) {
        const panDelta = Math.abs(dxRaw) > Math.abs(dyRaw) ? dxRaw : dyRaw;
        return { kind: 'pan', dx: -panDelta, dy: 0, isTouchpad: false };
      }
      const hasDeltaX = Math.abs(dxRaw) > 0;
      const hasWheelDeltaY = typeof ev?.wheelDeltaY === 'number' && ev.wheelDeltaY !== 0;
      const isWheelNotch = hasWheelDeltaY && Math.abs(ev.wheelDeltaY) >= 120 && ev.wheelDeltaY % 120 === 0 && !hasDeltaX;
      const nonNotchWheelDelta = hasWheelDeltaY && ev.wheelDeltaY % 120 !== 0;
      const recentTouchpad = (now - lastTouchpadPanAt) < 340 && deltaMode === 0 && !isWheelNotch;
      const smallPixelGlide = deltaMode === 0 && Math.abs(dyRaw) > 0 && Math.abs(dyRaw) < 40 && !isWheelNotch;
      if (hasDeltaX || nonNotchWheelDelta || recentTouchpad || smallPixelGlide) {
        return { kind: 'pan', dx: -dxRaw, dy: -dyRaw, isTouchpad: true };
      }
      return { kind: 'wheel_zoom', isTouchpad: false };
    }

    if (typeof window !== 'undefined') {
      window.__SPEC2RTL_WF_CAMERA__ = {
        MIN_WF_ZOOM,
        MAX_WF_ZOOM,
        clampWorkflowView,
        zoomWorkflowAroundPoint,
        computeFitWorkflowView,
        panNodeIntoComfortZone,
        classifyWheelGesture,
      };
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
        let selectedSessionId = '';
        let sessionCwd = '';
        let activeSessionId = '';
        let verdictsBySessionId = Object.create(null);
        let verdictsByCwd = Object.create(null);
        let sessionsCatalog = [];
        let verdictsDebounceTimer = null;
        const NO_WORKSPACE_SENTINEL = '::no-workspace';
        const listeners = new Set();
        const notify = () => { for (const fn of listeners) fn(); };
        const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

        function normCwdClient(p) {
          return String(p || '').trim().replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
        }

        function isNoWorkspacePathClient(p) {
          return !p || p === NO_WORKSPACE_SENTINEL || /[\\/]\.dsh[\\/]no-workspace(?:[\\/]|$)/i.test(String(p));
        }

        function doesSnapMatchSessionCwd(snapObj, targetCwd) {
          if (!snapObj) return false;
          if (!targetCwd) return true;
          if (targetCwd === NO_WORKSPACE_SENTINEL) return Boolean(snapObj.isNoWorkspace);
          return normCwdClient(snapObj.workspace) === normCwdClient(targetCwd);
        }

        function buildSessionsCatalog() {
          try {
            const sessionsSvc = ctx.get?.('sessions');
            const workspacesSvc = ctx.get?.('workspaces');
            const sessSnap = sessionsSvc?.list?.getSnapshot?.();
            const wsSnap = workspacesSvc?.list?.getSnapshot?.();
            if (!sessSnap?.byId) return [];
            const wsItems = Array.isArray(wsSnap?.items) ? wsSnap.items : [];
            const archivedSet = new Set(Array.isArray(wsSnap?.archivedSessionIds) ? wsSnap.archivedSessionIds : []);
            const wsBySessionId = new Map();
            for (const ws of wsItems) {
              for (const sid of ws?.sessionIds || []) {
                wsBySessionId.set(String(sid), ws);
              }
            }
            const currSid = activeSessionId || readActiveSidebarSession().sessionId;
            const out = [];
            const allRows = Object.values(sessSnap.byId);
            for (const row of allRows) {
              if (!row || !row.id) continue;
              const sid = String(row.id);
              if (row.origin === 'subagent' || row.origin === 'side') continue;
              if (archivedSet.has(sid)) continue;
              if (row.blank && sid !== currSid && sid !== selectedSessionId) continue;
              const ws = wsBySessionId.get(sid) || null;
              const projVals = sessSnap?.projectionsBySession?.[sid]?.values || row.projectionValues || {};
              const rawCwd = String(projVals.workingDirectory || row.cwd || ws?.path || '').trim();
              const isNoWs = isNoWorkspacePathClient(rawCwd);
              const rawTitle = String(row.displayTitle || row.title || projVals.title || '').trim();
              const title = rawTitle || (row.blank ? 'New Session' : 'Untitled session');
              const folderName = isNoWs ? 'No workspace' : wsShortName(rawCwd);
              const groupLabel = ws?.title || (isNoWs ? 'No workspace' : 'Ungrouped');
              out.push({
                id: sid,
                title,
                rawTitle,
                blank: Boolean(row.blank),
                cwd: isNoWs ? '' : rawCwd,
                isNoWorkspace: isNoWs,
                workspaceId: ws?.workspaceId ? String(ws.workspaceId) : '',
                groupLabel,
                folderName,
                updatedAt: Number(row.updatedAt || 0),
                createdAt: Number(row.createdAt || row.updatedAt || 0),
              });
            }
            out.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0) || (a.id < b.id ? -1 : 1));
            return out;
          } catch {
            return [];
          }
        }

        async function fetchVerdictsNow() {
          try {
            const cat = buildSessionsCatalog();
            sessionsCatalog = cat;
            const payload = {
              sessions: cat.slice(0, 220).map((s) => ({
                id: s.id,
                cwd: s.cwd,
                blank: s.blank,
                createdAt: s.createdAt,
                updatedAt: s.updatedAt,
              })),
            };
            const res = await fetch('/api/rtl-studio/verdicts', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              cache: 'no-store',
              body: JSON.stringify(payload),
            });
            if (!res.ok) return;
            const data = await res.json().catch(() => null);
            if (!data?.ok) return;
            if (data.bySessionId && typeof data.bySessionId === 'object') {
              verdictsBySessionId = data.bySessionId;
            }
            if (data.byCwd && typeof data.byCwd === 'object') {
              const normMap = Object.create(null);
              for (const [k, v] of Object.entries(data.byCwd)) {
                normMap[normCwdClient(k)] = v;
              }
              verdictsByCwd = normMap;
            }
            notify();
          } catch {
            // Non-fatal while restarting
          }
        }

        function scheduleFetchVerdicts(delayMs = 100) {
          sessionsCatalog = buildSessionsCatalog();
          if (verdictsDebounceTimer) clearTimeout(verdictsDebounceTimer);
          verdictsDebounceTimer = setTimeout(() => {
            verdictsDebounceTimer = null;
            void fetchVerdictsNow();
          }, delayMs);
        }

        function resolveVerdictForSession(sid, cwd, fallbackSnap = null) {
          const idKey = sid ? String(sid) : '';
          if (idKey && verdictsBySessionId[idKey]) return verdictsBySessionId[idKey];
          if (cwd && !isNoWorkspacePathClient(cwd)) {
            const byDir = verdictsByCwd[normCwdClient(cwd)];
            if (byDir) return byDir;
          }
          if (fallbackSnap?.kitchen?.verdict && doesSnapMatchSessionCwd(fallbackSnap, cwd || NO_WORKSPACE_SENTINEL)) {
            return fallbackSnap.kitchen.verdict;
          }
          return null;
        }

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
          selectedSessionId,
          activeSessionId,
          sessionsCatalog,
          verdictsBySessionId,
          verdictsByCwd,
        });

        let eventSource = null;
        let fallbackTimer = null;

        function readActiveSidebarSession() {
          try {
            const sessionsSvc = ctx.get?.('sessions');
            const snap = sessionsSvc?.list?.getSnapshot?.();
            const uiCurrId = ctx.get?.('uiSession')?.adapter?.current?.getSnapshot?.()?.key;
            let sid = uiCurrId ? String(uiCurrId) : '';
            let row = sid && snap?.byId ? snap.byId[sid] : null;
            if (!sid && snap?.byId) {
              row = Object.values(snap.byId).find((cand) => {
                if (!cand) return false;
                const rInfo = typeof sessionsSvc?.retainInfo === 'function'
                  ? sessionsSvc.retainInfo(cand.id)?.getSnapshot?.()
                  : null;
                return ((rInfo?.retainedBy?.mainView ?? cand?.retainedBy?.mainView ?? 0) > 0);
              }) || null;
              sid = row ? String(row.id || '') : '';
            }
            if (!sid) return { hasActiveSession: false, sessionId: '', cwd: '' };
            const proj = snap?.projectionsBySession?.[sid]?.values?.workingDirectory;
            const cwd = proj || row?.projectionValues?.workingDirectory || row?.cwd || '';
            return { hasActiveSession: true, sessionId: sid, cwd: String(cwd || '') };
          } catch {
            return { hasActiveSession: false, sessionId: '', cwd: '' };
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

        async function callChatGptOAuthApi(subpath, method = 'POST', body = null) {
          try {
            const init = {
              method,
              cache: 'no-store',
              ...(method !== 'GET' ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) } : {}),
            };
            const res = await fetch(`/api/rtl-studio/chatgpt-oauth/${subpath}`, init);
            const data = await res.json().catch(() => null);
            if (data?.chatgptOAuth) {
              const baseFf = resolveEffectiveFeatureFlags();
              cachedFeatureFlags = { ...baseFf, chatgptOAuth: data.chatgptOAuth };
              if (currentSnap) {
                currentSnap = { ...currentSnap, featureFlags: { ...(currentSnap.featureFlags || baseFf), chatgptOAuth: data.chatgptOAuth } };
              }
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
                scheduleFetchVerdicts(260);
              } catch {
                // ignore malformed chunk
              }
            });
            eventSource.onerror = () => { connected = false; notify(); };
          } catch {
            connected = false;
          }
        }

        function selectWorkspace(nextCwd, nextSessionId = '') {
          selectedCwd = nextCwd || '';
          selectedSessionId = nextSessionId || '';
          notify();
          void fetchSnapshotOnce();
          connectSse();
        }

        function selectWorkflowSession(sessionItem) {
          if (!sessionItem) {
            selectedSessionId = '';
            selectedCwd = '';
          } else {
            selectedSessionId = sessionItem.id || '';
            selectedCwd = sessionItem.isNoWorkspace ? NO_WORKSPACE_SENTINEL : (sessionItem.cwd || NO_WORKSPACE_SENTINEL);
          }
          notify();
          void fetchSnapshotOnce();
          void fetchVerdictsNow();
          connectSse();
        }

        function openWorkflowForSession(targetSessionCwd, targetSessionId = '') {
          const eff = targetSessionCwd || NO_WORKSPACE_SENTINEL;
          const needRefresh = Boolean(selectedCwd) || sessionCwd !== eff || !doesSnapMatchSessionCwd(currentSnap, eff);
          selectedCwd = '';
          selectedSessionId = targetSessionId || activeSessionId || '';
          sessionCwd = eff;
          if (needRefresh) {
            notify();
            void fetchSnapshotOnce();
            connectSse();
          } else {
            notify();
          }
          scheduleFetchVerdicts(40);
          ctx.layout.selectPanel(PANEL_ID);
        }

        function syncFromActiveSession(isInitial = false) {
          const active = readActiveSidebarSession();
          const nextCwd = active.hasActiveSession ? (active.cwd || NO_WORKSPACE_SENTINEL) : '';
          const sessionChanged = !isInitial && active.sessionId !== activeSessionId;
          sessionsCatalog = buildSessionsCatalog();
          if (active.sessionId !== activeSessionId) {
            activeSessionId = active.sessionId;
            if (!selectedCwd) selectedSessionId = active.sessionId;
          }
          if (sessionChanged && selectedCwd) {
            selectedCwd = '';
            selectedSessionId = active.sessionId;
            sessionCwd = nextCwd;
            notify();
            void fetchSnapshotOnce();
            connectSse();
            scheduleFetchVerdicts(80);
            return;
          }
          if (nextCwd !== sessionCwd) {
            sessionCwd = nextCwd;
            if (!selectedCwd && !isInitial) {
              notify();
              void fetchSnapshotOnce();
              connectSse();
            }
          }
          if (!isInitial) {
            notify();
            scheduleFetchVerdicts(140);
          }
        }

        ctx.effect(() => {
          syncFromActiveSession(true);
          void fetchConfigOnce();
          void fetchSnapshotOnce();
          scheduleFetchVerdicts(60);
          connectSse();
          let unsubSessions = null;
          let unsubWorkspaces = null;
          let unsubUiSession = null;
          try {
            const sessionsSvc = ctx.get?.('sessions');
            if (typeof sessionsSvc?.list?.subscribe === 'function') {
              unsubSessions = sessionsSvc.list.subscribe(() => syncFromActiveSession(false));
            }
          } catch {
            // sessions store optional
          }
          try {
            const workspacesSvc = ctx.get?.('workspaces');
            if (typeof workspacesSvc?.list?.subscribe === 'function') {
              unsubWorkspaces = workspacesSvc.list.subscribe(() => {
                sessionsCatalog = buildSessionsCatalog();
                notify();
                scheduleFetchVerdicts(140);
              });
            }
          } catch {
            // workspaces store optional
          }
          try {
            const uiCurr = ctx.get?.('uiSession')?.adapter?.current;
            if (typeof uiCurr?.subscribe === 'function') {
              unsubUiSession = uiCurr.subscribe(() => syncFromActiveSession(false));
            }
          } catch {
            // uiSession store optional
          }
          fallbackTimer = setInterval(() => {
            if (!connected) void fetchSnapshotOnce();
          }, 4000);
          return () => {
            if (verdictsDebounceTimer) clearTimeout(verdictsDebounceTimer);
            if (typeof unsubSessions === 'function') unsubSessions();
            if (typeof unsubWorkspaces === 'function') unsubWorkspaces();
            if (typeof unsubUiSession === 'function') unsubUiSession();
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
              const { snap, selectedSessionId: selSid, activeSessionId: actSid, selectedCwd: selCwd } = useRtlStore();
              const targetSid = selSid || actSid;
              const targetCwd = selCwd || sessionCwd || snap?.workspace;
              const v = resolveVerdictForSession(targetSid, targetCwd, snap) || snap?.kitchen?.verdict;
              if (v?.verdict === 'running') return h(StateDot, { state: 'ongoing' });
              if (!wide || !v || v.verdict === 'idle' || v.verdict === 'other_session') return null;
              return h('span', { className: `rtl-verdict-chip ${verdictToneCls(v.verdict)}`, style: { height: '18px', fontSize: '10px', padding: '0 6px' } }, v.shortBadge);
            }
          )
        );

        // 1b. Ambient RTL Verdict inside DSH Left Sidebar HoverCard (`sidebar.session.row.hover`)
        try {
          ctx.slots.inject('sidebar.session.row.hover', () =>
            ctx.slots.register(
              { name: 'sidebar.session.row.hover', id: 'rtl-studio-hover-verdict', order: 20 },
              (props) => {
                const { verdictsBySessionId: vMap, sessionsCatalog: catalog, snap } = useRtlStore();
                const sid = String(props?.sessionId || props?.owner?.sessionId || '');
                React.useEffect(() => {
                  if (sid && !vMap[sid]) scheduleFetchVerdicts(10);
                }, [sid]);
                const catItem = sid ? catalog.find((s) => s.id === sid) : null;
                const v = sid ? (vMap[sid] || resolveVerdictForSession(sid, catItem?.cwd || '', snap)) : null;
                if (!v || v.verdict === 'idle' || v.verdict === 'other_session') return null;
                return h(
                  'div',
                  { className: `rtl-sidebar-hover-verdict ${verdictToneCls(v.verdict)}`, 'data-rtl-sidebar-verdict': v.verdict },
                  typeof StateDot === 'function' ? h(StateDot, { state: v.dotState || 'idle' }) : null,
                  h('span', null, `RTL Workflow: ${v.shortBadge}`)
                );
              }
            )
          );
        } catch {
          // Optional slot in lightweight hosts
        }

        // 2. Native DSH jump pill in chat header with immediate per-session PASS/FAIL/RUNNING/IDLE verdict + HoverCard
        ctx.slots.inject('conversation.session.header.actions', () =>
          ctx.slots.register(
            { name: 'conversation.session.header.actions', id: 'rtl-workflow-jump', order: 50 },
            (props) => {
              const { snap, sessionsCatalog: catalog } = useRtlStore();
              let scopedCwd = '';
              let scopedSid = '';
              let hasScopedSession = false;
              try {
                const sid = props?.sessionId;
                if (sid && typeof props?.useSessions === 'function') {
                  hasScopedSession = true;
                  scopedSid = String(sid);
                  scopedCwd = props.useSessions((st) =>
                    st?.projectionsBySession?.[sid]?.values?.workingDirectory ||
                    st?.byId?.[sid]?.projectionValues?.workingDirectory ||
                    st?.byId?.[sid]?.cwd ||
                    ''
                  ) || '';
                }
              } catch {
                // fallback to sidebar session lookup
              }
              const activeFallback = !hasScopedSession ? readActiveSidebarSession() : null;
              const thisSid = hasScopedSession ? scopedSid : (activeFallback?.sessionId || '');
              const thisTargetCwd = hasScopedSession
                ? (scopedCwd || NO_WORKSPACE_SENTINEL)
                : (activeFallback?.hasActiveSession ? (activeFallback.cwd || NO_WORKSPACE_SENTINEL) : '');
              React.useEffect(() => {
                if (!thisSid || thisSid === activeSessionId) return;
                activeSessionId = thisSid;
                if (!selectedCwd) {
                  selectedSessionId = thisSid;
                  if (thisTargetCwd && thisTargetCwd !== sessionCwd) {
                    sessionCwd = thisTargetCwd;
                  }
                }
                notify();
              }, [thisSid, thisTargetCwd]);
              const verdictInfo = resolveVerdictForSession(thisSid, thisTargetCwd, snap) || {
                verdict: 'idle',
                dotState: 'idle',
                shortBadge: isNoWorkspacePathClient(thisTargetCwd) ? 'Chat only' : 'No RTL',
                labelVi: 'No RTL run yet',
                reason: '',
              };
              const tone = verdictToneCls(verdictInfo.verdict);
              const pillText = `Workflow · ${verdictInfo.shortBadge || 'No RTL'}`;
              const sessEntry = (thisSid && catalog.find((s) => s.id === thisSid)) || {
                id: thisSid || 'current',
                title: 'Current session',
                cwd: thisTargetCwd === NO_WORKSPACE_SENTINEL ? '' : thisTargetCwd,
                isNoWorkspace: isNoWorkspacePathClient(thisTargetCwd),
                groupLabel: '',
                folderName: wsShortName(thisTargetCwd),
                updatedAt: 0,
              };
              const btn = h(
                'button',
                {
                  type: 'button',
                  className: `rtl-nav-jump ${tone}`,
                  'data-rtl-workflow-jump': '1',
                  'data-rtl-jump-verdict': verdictInfo.verdict,
                  onClick: () => openWorkflowForSession(thisTargetCwd, thisSid),
                },
                typeof StateDot === 'function' ? h(StateDot, { state: verdictInfo.dotState || 'idle' }) : null,
                h(IconBranchOutlineRegular, { size: 14 }),
                h('span', null, pillText)
              );
              return wrapWithHoverCard(btn, renderSessionHoverBody(sessEntry, verdictInfo), { openDelayMs: 320 });
            }
          )
        );

        // Code Mode & Decision Mode toggles are intentionally locked to Settings -> General & Settings -> Models only.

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

        // 2c-ii. Dedicated Settings Tab -> Global Docs (Google Drive + NotebookLM Mini)
        function fileExtBadgeMeta(extOrName = '') {
          const s = String(extOrName || '').toLowerCase();
          const ext = s.includes('.') ? s.slice(s.lastIndexOf('.')) : `.${s}`;
          if (ext === '.pdf') return { label: 'PDF', tone: 'tone-pdf' };
          if (ext === '.docx' || ext === '.doc' || ext === '.rtf') return { label: 'DOC', tone: 'tone-doc' };
          if (ext === '.xlsx' || ext === '.xls' || ext === '.csv') return { label: 'XLS', tone: 'tone-xls' };
          if (ext === '.pptx' || ext === '.ppt') return { label: 'PPT', tone: 'tone-ppt' };
          if (ext === '.sv' || ext === '.svh') return { label: 'SV', tone: 'tone-rtl' };
          if (ext === '.v' || ext === '.vh' || ext === '.vhd' || ext === '.vhdl') return { label: 'RTL', tone: 'tone-rtl' };
          if (ext === '.vcd' || ext === '.vwf') return { label: ext === '.vwf' ? 'VWF' : 'VCD', tone: 'tone-wav' };
          if (ext === '.qpf' || ext === '.qsf' || ext === '.bsf') return { label: 'Q2', tone: 'tone-wav' };
          if (ext === '.json') return { label: 'JSON', tone: 'tone-json' };
          if (ext === '.py') return { label: 'PY', tone: 'tone-py' };
          if (ext === '.md' || ext === '.markdown') return { label: 'MD', tone: 'tone-txt' };
          return { label: ext.replace(/^\./, '').slice(0, 4).toUpperCase() || 'FILE', tone: 'tone-txt' };
        }

        function formatBytesCompact(n) {
          const b = Number(n || 0);
          if (b >= 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(1)} MB`;
          if (b >= 1024) return `${Math.round(b / 1024)} KB`;
          return `${b} B`;
        }

        function GlobalDocsNavIcon({ size = 16 }) {
          return h(
            'svg',
            { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.35, strokeLinecap: 'round', strokeLinejoin: 'round' },
            h('path', { d: 'M2.2 4.2A1.2 1.2 0 0 1 3.4 3h2.9l1.3 1.4h5a1.2 1.2 0 0 1 1.2 1.2v6.2a1.2 1.2 0 0 1-1.2 1.2H3.4a1.2 1.2 0 0 1-1.2-1.2V4.2Z' }),
            h('path', { d: 'M5.4 8.2h5.2M5.4 10.4h3.4' })
          );
        }

        function Spec2RtlGlobalDocsTab() {
          const [docs, setDocs] = React.useState([]);
          const [docsDir, setDocsDir] = React.useState('');
          const [markitdown, setMarkitdown] = React.useState({ available: false, command: '' });
          const [loading, setLoading] = React.useState(true);
          const [busyMsg, setBusyMsg] = React.useState('');
          const [errMsg, setErrMsg] = React.useState('');
          const [dragOver, setDragOver] = React.useState(false);
          const [query, setQuery] = React.useState('');
          const [filter, setFilter] = React.useState('all');
          const [previewById, setPreviewById] = React.useState({});
          const [openPreviewId, setOpenPreviewId] = React.useState('');
          const fileInputRef = React.useRef(null);

          const loadDocs = React.useCallback(async () => {
            try {
              const res = await fetch('/api/rtl-studio/global-docs', { cache: 'no-store' });
              const data = await res.json().catch(() => null);
              if (res.ok && data?.ok) {
                setDocs(Array.isArray(data.docs) ? data.docs : []);
                setDocsDir(String(data.dir || ''));
                if (data.markitdown) setMarkitdown(data.markitdown);
              }
            } catch {
              // ignore transient startup miss
            } finally {
              setLoading(false);
            }
          }, []);

          React.useEffect(() => {
            void loadDocs();
          }, [loadDocs]);

          const readFileAsBase64 = (file) =>
            new Promise((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => {
                const res = String(reader.result || '');
                const comma = res.indexOf(',');
                resolve(comma >= 0 ? res.slice(comma + 1) : res);
              };
              reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
              reader.readAsDataURL(file);
            });

          const uploadFiles = async (fileList) => {
            const arr = Array.from(fileList || []).filter(Boolean);
            if (arr.length === 0) return;
            setErrMsg('');
            const errs = [];
            for (let i = 0; i < arr.length; i++) {
              const f = arr[i];
              setBusyMsg(`Uploading & processing (${i + 1}/${arr.length}): ${f.name}...`);
              try {
                const contentBase64 = await readFileAsBase64(f);
                const res = await fetch('/api/rtl-studio/global-docs/upload', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ filename: f.name, contentBase64 }),
                });
                const data = await res.json().catch(() => null);
                if (!res.ok || !data?.ok) {
                  errs.push(`${f.name}: ${data?.error || `HTTP ${res.status}`}`);
                } else {
                  setDocs(Array.isArray(data.docs) ? data.docs : []);
                  if (data.dir) setDocsDir(String(data.dir));
                  if (data.markitdown) setMarkitdown(data.markitdown);
                  if (data.doc?.status === 'error') {
                    errs.push(`${f.name}: ${data.doc.error || 'Parse failed'}`);
                  }
                }
              } catch (err) {
                errs.push(`${f.name}: ${err?.message || 'Upload failed'}`);
              }
            }
            setBusyMsg('');
            if (errs.length > 0) setErrMsg(errs.join(' · '));
          };

          const handleToggleDoc = async (doc, nextEnabled) => {
            setErrMsg('');
            try {
              const res = await fetch('/api/rtl-studio/global-docs/toggle', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id: doc.id, enabled: nextEnabled }),
              });
              const data = await res.json().catch(() => null);
              if (res.ok && data?.ok) {
                setDocs(Array.isArray(data.docs) ? data.docs : []);
              } else {
                setErrMsg(data?.error || 'Toggle failed');
              }
            } catch (err) {
              setErrMsg(err?.message || 'Toggle failed');
            }
          };

          const handleToggleAll = async (nextEnabled) => {
            setErrMsg('');
            try {
              const res = await fetch('/api/rtl-studio/global-docs/toggle', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ all: true, enabled: nextEnabled }),
              });
              const data = await res.json().catch(() => null);
              if (res.ok && data?.ok) {
                setDocs(Array.isArray(data.docs) ? data.docs : []);
              }
            } catch (err) {
              setErrMsg(err?.message || 'Toggle all failed');
            }
          };

          const handleReparse = async (doc) => {
            setErrMsg('');
            setBusyMsg(`Re-processing ${doc.filename}...`);
            try {
              const res = await fetch('/api/rtl-studio/global-docs/reparse', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id: doc.id }),
              });
              const data = await res.json().catch(() => null);
              if (res.ok && data?.ok) {
                setDocs(Array.isArray(data.docs) ? data.docs : []);
                if (data.markitdown) setMarkitdown(data.markitdown);
                if (data.doc?.status === 'error') setErrMsg(data.doc.error || 'Re-process failed');
                if (openPreviewId === doc.id) setOpenPreviewId('');
                setPreviewById((prev) => {
                  const next = { ...prev };
                  delete next[doc.id];
                  return next;
                });
              } else {
                setErrMsg(data?.error || 'Re-process failed');
              }
            } catch (err) {
              setErrMsg(err?.message || 'Re-process failed');
            } finally {
              setBusyMsg('');
            }
          };

          const handleDelete = async (doc) => {
            setErrMsg('');
            setBusyMsg(`Removing ${doc.filename}...`);
            try {
              const res = await fetch('/api/rtl-studio/global-docs/delete', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id: doc.id }),
              });
              const data = await res.json().catch(() => null);
              if (res.ok && data?.ok) {
                setDocs(Array.isArray(data.docs) ? data.docs : []);
                if (openPreviewId === doc.id) setOpenPreviewId('');
              } else {
                setErrMsg(data?.error || 'Delete failed');
              }
            } catch (err) {
              setErrMsg(err?.message || 'Delete failed');
            } finally {
              setBusyMsg('');
            }
          };

          const handleTogglePreview = async (doc) => {
            if (openPreviewId === doc.id) {
              setOpenPreviewId('');
              return;
            }
            setOpenPreviewId(doc.id);
            if (previewById[doc.id]) return;
            try {
              const res = await fetch(`/api/rtl-studio/global-docs/preview?id=${encodeURIComponent(doc.id)}`, { cache: 'no-store' });
              const data = await res.json().catch(() => null);
              if (res.ok && data?.ok) {
                setPreviewById((prev) => ({ ...prev, [doc.id]: data.markdown || '(empty)' }));
              } else {
                setPreviewById((prev) => ({ ...prev, [doc.id]: `Error: ${data?.error || 'Unable to load preview'}` }));
              }
            } catch (err) {
              setPreviewById((prev) => ({ ...prev, [doc.id]: `Error: ${err?.message || 'Network error'}` }));
            }
          };

          const activeCount = docs.filter((d) => d.status === 'indexed' && d.enabled !== false).length;
          const allEnabled = docs.length > 0 && docs.every((d) => d.enabled !== false);
          const normQ = query.trim().toLowerCase();
          const visibleDocs = docs.filter((d) => {
            if (filter === 'active' && (d.enabled === false || d.status !== 'indexed')) return false;
            if (filter === 'processed' && d.status !== 'indexed') return false;
            if (filter === 'unprocessed' && d.status === 'indexed') return false;
            if (!normQ) return true;
            return `${d.filename || ''} ${d.engine || ''} ${d.ext || ''} ${d.summary || ''}`.toLowerCase().includes(normQ);
          });

          return h(
            'div',
            { className: 'rtl-gdocs-tab', 'data-rtl-global-docs': '1', 'data-rtl-global-docs-tab': '1' },
            h(
              'div',
              { className: 'rtl-gdocs-header' },
              h(
                'div',
                { className: 'rtl-gen-copy' },
                h(
                  'h2',
                  { className: 'rtl-gdocs-h-title' },
                  h('span', null, 'Global Docs'),
                  h('span', { className: 'rtl-gdocs-pill is-accent', 'data-rtl-gdocs-active-count': '1' }, `${activeCount} active / ${docs.length} total`)
                ),
                h(
                  'div',
                  { className: 'rtl-gen-desc' },
                  'Drive-style global document library (NotebookLM mini). Upload original datasheets or specs, monitor processing status, and toggle individual sources ON/OFF for all workspaces.'
                )
              ),
              h(
                'div',
                { className: 'rtl-gdocs-actions' },
                docs.length > 0
                  ? h(
                      Button || 'button',
                      {
                        ...(Button ? { variant: 'ghost', size: 'sm' } : { type: 'button' }),
                        'data-rtl-gdocs-toggle-all': '1',
                        onClick: () => void handleToggleAll(!allEnabled),
                      },
                      allEnabled ? 'Disable All' : 'Enable All'
                    )
                  : null,
                h(
                  Button || 'button',
                  {
                    ...(Button ? { variant: 'outline', size: 'sm' } : { type: 'button' }),
                    disabled: Boolean(busyMsg),
                    'data-rtl-gdocs-upload-btn': '1',
                    onClick: () => fileInputRef.current?.click(),
                  },
                  busyMsg ? 'Processing...' : '+ Upload Files'
                )
              )
            ),
            h(
              'div',
              { className: 'rtl-gdocs-meta-row' },
              h('span', { className: 'rtl-gdocs-pill is-ok' }, 'PDF / Text / RTL: Ready'),
              h(
                'span',
                {
                  className: `rtl-gdocs-pill ${markitdown.available ? 'is-ok' : ''}`,
                  title: markitdown.available
                    ? `MarkItDown ready via ${markitdown.command}`
                    : 'Office (.docx/.xlsx/.pptx) supported out-of-the-box in Docker or with pip install "markitdown[docx,xlsx,pptx]"',
                },
                markitdown.available ? 'MarkItDown (Office): Ready' : 'Office Docs: Docker / markitdown'
              ),
              docsDir
                ? wrapWithHoverCard(
                    h('span', { className: 'rtl-gdocs-pill', title: docsDir }, `Storage: ${wsShortName(docsDir)}`),
                    h(
                      'div',
                      { className: 'rtl-hover-card' },
                      h('div', { className: 'rtl-hover-title' }, 'Global Docs Storage'),
                      h('div', { className: 'rtl-file-hover-path' }, docsDir)
                    ),
                    { openDelayMs: 200, copyText: docsDir, copyLabel: 'Copy directory path', copiedLabel: 'Copied' }
                  )
                : null
            ),
            h(
              'div',
              {
                className: `rtl-gdocs-dropzone ${dragOver ? 'is-drag' : ''}`,
                'data-rtl-gdocs-dropzone': '1',
                onDragOver: (ev) => {
                  ev.preventDefault();
                  setDragOver(true);
                },
                onDragLeave: () => setDragOver(false),
                onDrop: (ev) => {
                  ev.preventDefault();
                  setDragOver(false);
                  void uploadFiles(ev.dataTransfer?.files);
                },
              },
              h(
                'div',
                { className: 'rtl-gdocs-drop-copy' },
                'Drop .pdf, .docx, .xlsx, .pptx, .html, .md, .txt, or .sv/.v files here (up to 25 MB each) to store & auto-process.'
              ),
              h('input', {
                ref: fileInputRef,
                type: 'file',
                multiple: true,
                'data-rtl-gdocs-input': '1',
                accept: '.pdf,.md,.markdown,.txt,.docx,.xlsx,.xls,.pptx,.html,.htm,.csv,.json,.sv,.svh,.v,.vh,.cpp,.h,.py',
                style: { display: 'none' },
                onChange: (ev) => {
                  const files = ev.target.files;
                  void uploadFiles(files);
                  ev.target.value = '';
                },
              })
            ),
            h(
              'div',
              { className: 'rtl-gdocs-toolbar' },
              h('input', {
                type: 'text',
                className: 'rtl-gdocs-search',
                'data-rtl-gdocs-search': '1',
                placeholder: 'Search files by name, format, or summary...',
                value: query,
                onChange: (ev) => setQuery(ev.target.value),
              }),
              h(
                'div',
                { className: 'rtl-gdocs-filters' },
                [
                  { id: 'all', label: `All (${docs.length})` },
                  { id: 'active', label: `Active (${activeCount})` },
                  { id: 'processed', label: 'Processed' },
                  { id: 'unprocessed', label: 'Unprocessed' },
                ].map((f) =>
                  h(
                    'button',
                    {
                      key: f.id,
                      type: 'button',
                      className: `rtl-gdocs-filter-btn ${filter === f.id ? 'is-active' : ''}`,
                      'data-rtl-gdocs-filter': f.id,
                      onClick: () => setFilter(f.id),
                    },
                    f.label
                  )
                )
              )
            ),
            busyMsg ? h('div', { className: 'rtl-gdocs-banner', 'data-rtl-gdocs-busy': '1' }, busyMsg) : null,
            errMsg ? h('div', { className: 'rtl-gdocs-banner is-err', 'data-rtl-gdocs-error': '1' }, errMsg) : null,
            h(
              'div',
              { className: 'rtl-gdocs-list', 'data-rtl-global-docs-list': '1' },
              loading
                ? h('div', { className: 'rtl-gdocs-empty' }, 'Loading global documents...')
                : visibleDocs.length === 0
                  ? h('div', { className: 'rtl-gdocs-empty' }, docs.length === 0 ? 'No global documents uploaded yet. Upload files above to build your shared knowledge base.' : 'No files match this filter.')
                  : visibleDocs.map((doc) => {
                      const isEnabled = doc.enabled !== false;
                      const isProcessed = doc.status === 'indexed';
                      const extMeta = fileExtBadgeMeta(doc.ext || doc.filename);
                      return h(
                        'div',
                        { key: doc.id, className: `rtl-gdocs-item ${isEnabled ? '' : 'is-disabled'}`, 'data-rtl-gdoc-item': doc.id, 'data-rtl-gdoc-enabled': isEnabled ? '1' : '0' },
                        h(
                          'div',
                          { className: 'rtl-gdocs-row' },
                          h(
                            'div',
                            { className: 'rtl-gdocs-row-left' },
                            h(
                              'span',
                              { 'data-rtl-gdoc-toggle': doc.id, title: isEnabled ? 'Active in agent RAG (click to disable)' : 'Disabled (click to enable)' },
                              h(StudioSwitch, {
                                checked: isEnabled,
                                disabled: Boolean(busyMsg),
                                label: `Toggle ${doc.filename}`,
                                onChange: (next) => void handleToggleDoc(doc, next),
                              })
                            ),
                            h('span', { className: `rtl-ext-badge ${extMeta.tone}` }, extMeta.label),
                            renderCrudFileChips([{ name: doc.filename, fullPath: doc.sourcePath, crudOp: 'read' }]),
                            h(
                              'span',
                              { className: `rtl-gdocs-pill ${isProcessed ? 'is-ok' : 'is-err'}`, 'data-rtl-gdoc-status': isProcessed ? 'processed' : 'unprocessed' },
                              isProcessed ? `Processed · ${doc.engine || 'text'}` : 'Unprocessed · Error'
                            ),
                            h(
                              'span',
                              { className: 'rtl-gdocs-stats' },
                              isProcessed
                                ? `${doc.sectionCount || 0} sec · ${doc.tableCount || 0} tbl · ${doc.chunkCount || 0} chunks · ${formatBytesCompact(doc.sizeBytes)}`
                                : formatBytesCompact(doc.sizeBytes)
                            )
                          ),
                          h(
                            'div',
                            { className: 'rtl-gdocs-actions' },
                            isProcessed
                              ? h(
                                  Button || 'button',
                                  {
                                    ...(Button ? { variant: 'ghost', size: 'sm' } : { type: 'button' }),
                                    'data-rtl-gdoc-preview-btn': doc.id,
                                    onClick: () => void handleTogglePreview(doc),
                                  },
                                  openPreviewId === doc.id ? 'Hide' : 'Preview'
                                )
                              : null,
                            h(
                              Button || 'button',
                              {
                                ...(Button ? { variant: 'ghost', size: 'sm' } : { type: 'button' }),
                                disabled: Boolean(busyMsg),
                                'data-rtl-gdoc-reparse-btn': doc.id,
                                onClick: () => void handleReparse(doc),
                              },
                              'Re-parse'
                            ),
                            h(
                              Button || 'button',
                              {
                                ...(Button ? { variant: 'ghost', size: 'sm' } : { type: 'button' }),
                                disabled: Boolean(busyMsg),
                                'data-rtl-gdoc-delete-btn': doc.id,
                                onClick: () => void handleDelete(doc),
                              },
                              'Delete'
                            )
                          )
                        ),
                        !isProcessed && doc.error
                          ? h('div', { className: 'rtl-gdocs-banner is-err' }, doc.error)
                          : null,
                        openPreviewId === doc.id
                          ? h(
                              'pre',
                              { className: 'rtl-gdocs-preview', 'data-rtl-gdoc-preview': doc.id },
                              previewById[doc.id] || 'Loading parsed Markdown...'
                            )
                          : null
                      );
                    })
            )
          );
        }

        ctx.slots.inject('settings.section', () =>
          ctx.slots.register(
            { name: 'settings.section', id: 'global-docs', order: 25, label: 'Global Docs' },
            Spec2RtlGlobalDocsTab
          )
        );
        try {
          ctx.slots.inject('settings.section.icon', () =>
            ctx.slots.register(
              { name: 'settings.section.icon', id: 'global-docs' },
              GlobalDocsNavIcon
            )
          );
        } catch {
          // Optional icon slot in lightweight hosts
        }

        // 2c-iii. Right-Side Session Panel: Outputs & Artifacts (`conversation.session.panel.section`)
        const sessionFilesByKey = new Map();
        const sessionFilesPending = new Set();
        const sessionFilesListeners = new Set();
        const notifySessionFiles = () => {
          for (const fn of sessionFilesListeners) {
            try { fn(); } catch {}
          }
        };
        let lastSessionFilesSnapTs = 0;

        async function fetchSessionFilesForCwd(targetCwd, force = false) {
          const norm = normCwdClient(targetCwd);
          if (!targetCwd || isNoWorkspacePathClient(targetCwd)) {
            return { cwd: '', outputs: [], artifacts: [] };
          }
          const existing = sessionFilesByKey.get(norm);
          if (!force && existing && Date.now() - existing.ts < 3000) return existing.data;
          if (sessionFilesPending.has(norm)) return existing?.data || { cwd: targetCwd, outputs: [], artifacts: [] };
          sessionFilesPending.add(norm);
          try {
            const res = await fetch(`/api/rtl-studio/session-files?cwd=${encodeURIComponent(targetCwd)}`, { cache: 'no-store' });
            const data = await res.json().catch(() => null);
            if (res.ok && data?.ok) {
              const payload = {
                cwd: data.cwd || targetCwd,
                outputs: Array.isArray(data.outputs) ? data.outputs : [],
                artifacts: Array.isArray(data.artifacts) ? data.artifacts : [],
              };
              sessionFilesByKey.set(norm, { ts: Date.now(), data: payload });
              notifySessionFiles();
              return payload;
            }
          } catch {
            // ignore transient restart miss
          } finally {
            sessionFilesPending.delete(norm);
          }
          return existing?.data || { cwd: targetCwd, outputs: [], artifacts: [] };
        }

        function resolveSessionPanelCwd(props) {
          const sid = props?.sessionId ? String(props.sessionId) : '';
          if (sid) {
            try {
              const sessSnap = ctx.get?.('sessions')?.list?.getSnapshot?.();
              const projCwd = sessSnap?.projectionsBySession?.[sid]?.values?.workingDirectory || sessSnap?.byId?.[sid]?.projectionValues?.workingDirectory || sessSnap?.byId?.[sid]?.cwd || '';
              if (projCwd) return String(projCwd);
            } catch {}
            const found = sessionsCatalog.find((s) => s.id === sid);
            if (found) return found.isNoWorkspace ? NO_WORKSPACE_SENTINEL : (found.cwd || NO_WORKSPACE_SENTINEL);
          }
          const active = readActiveSidebarSession();
          if (active?.hasActiveSession) return active.cwd || NO_WORKSPACE_SENTINEL;
          return sessionCwd || '';
        }

        function useSessionFilesForPanel(props) {
          const { snap } = useRtlStore();
          const [, setVer] = React.useState(0);
          React.useEffect(() => {
            const cb = () => setVer((v) => v + 1);
            sessionFilesListeners.add(cb);
            return () => { sessionFilesListeners.delete(cb); };
          }, []);
          const cwd = resolveSessionPanelCwd(props);
          const isNoWs = !cwd || isNoWorkspacePathClient(cwd);
          const snapTs = Number(snap?.generatedAt ? Date.parse(snap.generatedAt) : 0) || 0;
          React.useEffect(() => {
            if (isNoWs) return;
            const force = snapTs > 0 && snapTs !== lastSessionFilesSnapTs;
            if (force) lastSessionFilesSnapTs = snapTs;
            void fetchSessionFilesForCwd(cwd, force);
          }, [cwd, isNoWs, snapTs]);
          if (isNoWs) return { cwd: '', outputs: [], artifacts: [] };
          const cached = sessionFilesByKey.get(normCwdClient(cwd));
          return cached?.data || { cwd, outputs: [], artifacts: [] };
        }

        function SessionPanelFilesList({ kind, items, cwd }) {
          const [expanded, setExpanded] = React.useState(false);
          const [openRel, setOpenRel] = React.useState('');
          const [previewMap, setPreviewMap] = React.useState({});

          if (!Array.isArray(items) || items.length === 0) return null;
          const shouldFold = items.length > 6;
          const visible = !shouldFold || expanded ? items : items.slice(0, 5);
          const hiddenCount = items.length - visible.length;

          const togglePreview = async (item) => {
            if (openRel === item.relPath) {
              setOpenRel('');
              return;
            }
            setOpenRel(item.relPath);
            if (previewMap[item.relPath]) return;
            try {
              const res = await fetch(`/api/rtl-studio/file?cwd=${encodeURIComponent(cwd)}&path=${encodeURIComponent(item.relPath)}`, { cache: 'no-store' });
              const data = await res.json().catch(() => null);
              if (res.ok && data?.ok) {
                setPreviewMap((prev) => ({ ...prev, [item.relPath]: data.content || '(empty)' }));
              } else {
                setPreviewMap((prev) => ({ ...prev, [item.relPath]: `Error: ${data?.error || 'Unable to preview file'}` }));
              }
            } catch (err) {
              setPreviewMap((prev) => ({ ...prev, [item.relPath]: `Error: ${err?.message || 'Network error'}` }));
            }
          };

          return h(
            'div',
            { className: 'rtl-sp-list', [`data-rtl-sp-${kind}-list`]: '1' },
            visible.map((item) => {
              const extMeta = fileExtBadgeMeta(item.ext || item.name);
              const isOpen = openRel === item.relPath;
              const isPass = item.statusBadge === 'PASS' || item.statusBadge === 'SIM OK';
              const rowBtn = h(
                'button',
                {
                  type: 'button',
                  className: `rtl-sp-row ${isOpen ? 'is-open' : ''}`,
                  [`data-rtl-sp-${kind}`]: item.name,
                  'data-rtl-file-fullpath': item.fullPath,
                  title: item.fullPath,
                  onClick: () => void togglePreview(item),
                },
                h(
                  'span',
                  { className: 'rtl-sp-row-left' },
                  h('span', { className: `rtl-ext-badge ${extMeta.tone}` }, extMeta.label),
                  h('span', { className: 'rtl-sp-name' }, item.name)
                ),
                h(
                  'span',
                  { className: `rtl-sp-meta ${isPass ? 'is-pass' : ''}` },
                  item.statusBadge || formatBytesCompact(item.sizeBytes)
                )
              );
              const hoverBody = h(
                'div',
                { className: 'rtl-hover-card', 'data-rtl-file-hovercard': item.name },
                h(
                  'div',
                  { className: 'rtl-file-hover-head' },
                  h('span', { className: `rtl-file-hover-op ${kind === 'output' ? 'is-create' : 'is-read'}` }, kind === 'output' ? 'OUTPUT' : 'ARTIFACT'),
                  h('span', { className: 'rtl-hover-title' }, item.name)
                ),
                item.label && item.label !== item.name ? h('div', { className: 'rtl-hover-meta' }, item.label) : null,
                h('div', { className: 'rtl-file-hover-path' }, item.fullPath)
              );
              return h(
                'div',
                { key: item.id, className: 'rtl-sp-item' },
                wrapWithHoverCard(rowBtn, hoverBody, {
                  openDelayMs: 220,
                  copyText: item.fullPath,
                  copyLabel: 'Copy full path',
                  copiedLabel: 'Copied',
                }),
                isOpen
                  ? h(
                      'pre',
                      { className: 'rtl-sp-preview-box', 'data-rtl-sp-preview': item.name },
                      previewMap[item.relPath] || 'Loading file preview...'
                    )
                  : null
              );
            }),
            shouldFold
              ? h(
                  'button',
                  {
                    type: 'button',
                    className: 'rtl-sp-fold',
                    'data-rtl-sp-fold': kind,
                    onClick: () => setExpanded((v) => !v),
                  },
                  expanded ? 'Show less' : `Show ${hiddenCount} more`
                )
              : null
          );
        }

        function SessionPanelOutputsSection(props) {
          const { cwd, outputs } = useSessionFilesForPanel(props);
          return h(SessionPanelFilesList, { kind: 'output', items: outputs, cwd });
        }

        function SessionPanelOutputsCount(props) {
          const { outputs } = useSessionFilesForPanel(props);
          if (!outputs || outputs.length === 0) return null;
          return h('span', { className: 'rtl-sp-count', 'data-rtl-sp-outputs-count': String(outputs.length) }, String(outputs.length));
        }

        function SessionPanelArtifactsSection(props) {
          const { cwd, artifacts } = useSessionFilesForPanel(props);
          return h(SessionPanelFilesList, { kind: 'artifact', items: artifacts, cwd });
        }

        function SessionPanelArtifactsCount(props) {
          const { artifacts } = useSessionFilesForPanel(props);
          if (!artifacts || artifacts.length === 0) return null;
          return h('span', { className: 'rtl-sp-count', 'data-rtl-sp-artifacts-count': String(artifacts.length) }, String(artifacts.length));
        }

        try {
          ctx.slots.inject('conversation.session.panel.section', function* () {
            yield ctx.slots.register(
              { name: 'conversation.session.panel.section', id: 'rtl-outputs', order: 150, label: 'Outputs' },
              SessionPanelOutputsSection
            );
            yield ctx.slots.register(
              { name: 'conversation.session.panel.section.actions', key: 'rtl-outputs' },
              SessionPanelOutputsCount
            );
            yield ctx.slots.register(
              { name: 'conversation.session.panel.section', id: 'rtl-artifacts', order: 260, label: 'Artifacts' },
              SessionPanelArtifactsSection
            );
            yield ctx.slots.register(
              { name: 'conversation.session.panel.section.actions', key: 'rtl-artifacts' },
              SessionPanelArtifactsCount
            );
          });
        } catch {
          // Optional session panel slot in lightweight hosts
        }

        // 2d. Settings -> Models dedicated Decision Model section (`settings.models.footer`)
        function Spec2RtlDecisionModelSettings() {
          const { featureFlags, configSaving } = useRtlStore();
          const decisionMode = Boolean(featureFlags?.decisionModel);
          const decCfg = featureFlags?.decisionConfig || {};
          const conn = decCfg.connection || {};

          const [editing, setEditing] = React.useState(false);
          const [providerChoice, setProviderChoice] = React.useState('openrouter_decisions');
          const [provMenuOpen, setProvMenuOpen] = React.useState(false);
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
                      'div',
                      { className: 'rtl-dec-field' },
                      h('span', { className: 'rtl-dec-label' }, 'Provider'),
                      (() => {
                        const providerItems = [
                          { id: 'openrouter_decisions', label: 'OpenRouter Decisions API (Recommended)' },
                          { id: 'openrouter_chat', label: 'OpenRouter Chat Completions API' },
                          { id: 'custom', label: 'Custom OpenAI-Compatible / Decisions Endpoint' },
                          { id: 'local', label: 'Local Heuristic Only (Offline)' },
                        ];
                        const curProviderLabel = providerItems.find((it) => it.id === providerChoice)?.label || providerItems[0].label;
                        const triggerBtn = h(
                          Button || 'button',
                          {
                            ...(Button ? { variant: 'outline', size: 'sm' } : { type: 'button' }),
                            className: 'rtl-dec-select-btn',
                            'data-rtl-decision-provider': '1',
                            'aria-expanded': provMenuOpen,
                            onClick: () => setProvMenuOpen((v) => !v),
                          },
                          h('span', { className: 'rtl-ws-trigger-name' }, curProviderLabel),
                          IconChevronDownOutlineRegular
                            ? h(IconChevronDownOutlineRegular, { size: 12, className: `rtl-ws-chev ${provMenuOpen ? 'is-open' : ''}` })
                            : null
                        );
                        if (typeof Menu === 'function') {
                          return h(Menu, {
                            open: provMenuOpen,
                            side: 'bottom',
                            align: 'start',
                            portal: true,
                            minWidthFromAnchor: true,
                            className: 'rtl-dec-menu-wrap',
                            selectedId: providerChoice,
                            items: providerItems,
                            onClose: () => setProvMenuOpen(false),
                            onSelect: (id) => {
                              setProvMenuOpen(false);
                              onProviderSelect(id);
                            },
                            anchor: triggerBtn,
                          });
                        }
                        return triggerBtn;
                      })()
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

        function formatResetCountdown(resetAtMs) {
          if (!resetAtMs || !Number.isFinite(Number(resetAtMs))) return '';
          const diffSec = Math.max(0, Math.round((Number(resetAtMs) - Date.now()) / 1000));
          if (diffSec <= 0) return 'resets soon';
          if (diffSec < 3600) return `resets in ${Math.max(1, Math.round(diffSec / 60))}m`;
          if (diffSec < 86400) return `resets in ${Math.floor(diffSec / 3600)}h ${Math.floor((diffSec % 3600) / 60)}m`;
          return `resets in ${Math.floor(diffSec / 86400)}d ${Math.floor((diffSec % 86400) / 3600)}h`;
        }

        function copyTextSafe(text, setLabel) {
          if (!text) return;
          try {
            if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
              void navigator.clipboard.writeText(String(text)).then(() => {
                if (setLabel) {
                  setLabel('Copied');
                  setTimeout(() => setLabel(''), 1800);
                }
              });
            }
          } catch {
            // Clipboard unavailable in headless/non-secure contexts
          }
        }

        // 2e. Settings -> Models dedicated ChatGPT OAuth section (`settings.models.footer`, order 5)
        function Spec2RtlChatGptOAuthSettings() {
          const { featureFlags } = useRtlStore();
          const oauth = featureFlags?.chatgptOAuth || {
            providerId: 'openai-codex',
            connected: false,
            accountCount: 0,
            activeAccountId: null,
            codexCliDetected: false,
            unlockedModels: ['gpt-6-luna', 'gpt-6-sol', 'gpt-6.1-sol', 'gpt-6-astra', 'gpt-5.6-terra', 'gpt-5.6-sol'],
            accounts: [],
            pendingFlow: null,
          };

          const [busyAction, setBusyAction] = React.useState('');
          const [callbackDraft, setCallbackDraft] = React.useState('');
          const [importOpen, setImportOpen] = React.useState(false);
          const [importJsonDraft, setImportJsonDraft] = React.useState('');
          const [errorMsg, setErrorMsg] = React.useState('');
          const [noticeMsg, setNoticeMsg] = React.useState('');
          const [copiedTag, setCopiedTag] = React.useState('');

          React.useEffect(() => {
            void callChatGptOAuthApi('status', 'GET');
          }, []);

          const pending = oauth.pendingFlow || null;
          React.useEffect(() => {
            if (!pending || pending.status !== 'waiting') return undefined;
            const timer = setInterval(() => {
              void callChatGptOAuthApi('status', 'GET');
            }, 1500);
            return () => clearInterval(timer);
          }, [pending?.mode, pending?.startedAt, pending?.status]);

          const accounts = Array.isArray(oauth.accounts) ? oauth.accounts : [];
          const activeAcc = accounts.find((a) => a.isActive) || accounts[0] || null;
          const isBusy = Boolean(busyAction);

          const startBrowser = async () => {
            setErrorMsg('');
            setNoticeMsg('');
            setBusyAction('browser');
            try {
              const res = await callChatGptOAuthApi('start', 'POST', { mode: 'browser' });
              if (!res?.ok) {
                setErrorMsg(res?.error || 'Could not start ChatGPT Browser OAuth.');
                return;
              }
              if (res.flow?.authUrl) {
                try { window.open(res.flow.authUrl, '_blank', 'noopener,noreferrer'); } catch {}
              }
            } finally {
              setBusyAction('');
            }
          };

          const startDevice = async () => {
            setErrorMsg('');
            setNoticeMsg('');
            setBusyAction('device');
            try {
              const res = await callChatGptOAuthApi('start', 'POST', { mode: 'device' });
              if (!res?.ok) {
                setErrorMsg(res?.error || 'Could not start OpenAI Device Code flow.');
              }
            } finally {
              setBusyAction('');
            }
          };

          const completeManual = async () => {
            if (!callbackDraft.trim()) {
              setErrorMsg('Paste the full callback URL or authorization code first.');
              return;
            }
            setErrorMsg('');
            setNoticeMsg('');
            setBusyAction('complete');
            try {
              const res = await callChatGptOAuthApi('complete', 'POST', { callbackInput: callbackDraft.trim() });
              if (!res?.ok) {
                setErrorMsg(res?.error || 'Could not complete ChatGPT sign-in.');
                return;
              }
              setCallbackDraft('');
              setNoticeMsg(`Connected ${res.account?.email || res.account?.accountHint || 'ChatGPT account'}.`);
            } finally {
              setBusyAction('');
            }
          };

          const cancelFlow = async () => {
            setErrorMsg('');
            setBusyAction('cancel');
            try {
              await callChatGptOAuthApi('cancel', 'POST', {});
            } finally {
              setBusyAction('');
            }
          };

          const runImport = async (source) => {
            setErrorMsg('');
            setNoticeMsg('');
            if (source === 'json' && !importJsonDraft.trim()) {
              setErrorMsg('Paste the contents of ~/.codex/auth.json first.');
              return;
            }
            setBusyAction(`import:${source}`);
            try {
              const res = await callChatGptOAuthApi('import', 'POST', {
                source,
                ...(source === 'json' ? { rawJson: importJsonDraft.trim() } : {}),
              });
              if (!res?.ok) {
                setErrorMsg(res?.error || 'Import failed.');
                return;
              }
              setImportJsonDraft('');
              setImportOpen(false);
              setNoticeMsg(`Imported ${res.account?.email || res.account?.accountHint || 'ChatGPT account'}.`);
            } finally {
              setBusyAction('');
            }
          };

          const runAccountAction = async (action, accountId) => {
            setErrorMsg('');
            setNoticeMsg('');
            setBusyAction(`${action}:${accountId}`);
            try {
              const res = await callChatGptOAuthApi('accounts', 'POST', { action, accountId });
              if (!res?.ok) {
                setErrorMsg(res?.error || `Action "${action}" failed.`);
              } else if (action === 'quota') {
                setNoticeMsg('Usage quota refreshed.');
              } else if (action === 'refresh') {
                setNoticeMsg('Access token refreshed.');
              }
            } finally {
              setBusyAction('');
            }
          };

          const renderQuotaBar = (label, pct, resetAt) => {
            const hasVal = typeof pct === 'number' && Number.isFinite(pct);
            const clamped = hasVal ? Math.max(0, Math.min(100, pct)) : 0;
            const fillCls = clamped >= 90 ? 'is-crit' : (clamped >= 70 ? 'is-warn' : '');
            const resetTxt = formatResetCountdown(resetAt);
            return h(
              'div',
              { className: 'rtl-cgpt-qitem' },
              h(
                'div',
                { className: 'rtl-cgpt-qmeta' },
                h('span', null, `${label}${resetTxt ? ` · ${resetTxt}` : ''}`),
                h('span', { className: 'rtl-cgpt-qpct' }, hasVal ? `${clamped}%` : '—')
              ),
              h(
                'div',
                { className: 'rtl-cgpt-qbar' },
                h('div', { className: `rtl-cgpt-qfill ${fillCls}`, style: { width: `${clamped}%` } })
              )
            );
          };

          const activePlanLabel = activeAcc?.planType && activeAcc.planType !== 'unknown'
            ? activeAcc.planType.toUpperCase()
            : '';
          const headerStatusText = oauth.connected
            ? (accounts.length > 1
              ? `Signed in · ${accounts.length} accounts${activePlanLabel ? ` (${activePlanLabel})` : ''}`
              : `Signed in${activePlanLabel ? ` · ${activePlanLabel}` : ''}`)
            : 'Not signed in';

          return h(
            'section',
            { className: 'rtl-dec-section', 'data-rtl-chatgpt-oauth': '1' },
            h('h2', { className: 'rtl-dec-heading' }, 'ChatGPT OAuth'),
            h(
              'p',
              { className: 'rtl-dec-intro' },
              'Sign in with your ChatGPT Plus / Pro / Team subscription (Browser PKCE, Device Code, or ~/.codex/auth.json) to unlock native ChatGPT Codex models directly in Spec2RTL Studio.'
            ),
            h(
              'div',
              { className: `rtl-dec-card ${pending || importOpen ? 'is-open' : ''}` },
              h(
                'div',
                { className: 'rtl-dec-head' },
                h(
                  'div',
                  { className: 'rtl-dec-identity' },
                  h('span', { className: 'rtl-dec-name' }, 'ChatGPT'),
                  h('span', { className: 'rtl-dec-tag' }, 'OAuth · Subscription'),
                  h(
                    'span',
                    {
                      className: `rtl-dec-status ${oauth.connected ? 'is-ok' : 'rtl-cgpt-status-idle'}`,
                      'data-rtl-cgpt-status': oauth.connected ? 'connected' : 'disconnected',
                    },
                    h('span', { className: `rtl-conn-dot ${oauth.connected ? 'is-ok' : 'is-idle'}`, 'aria-hidden': 'true' }),
                    h('span', null, headerStatusText)
                  )
                ),
                h(
                  'div',
                  { className: 'rtl-cgpt-actions-row' },
                  h(
                    'button',
                    {
                      type: 'button',
                      className: `rtl-dec-btn ${oauth.connected ? '' : 'is-primary'}`,
                      'data-rtl-cgpt-browser-btn': '1',
                      disabled: isBusy,
                      onClick: () => void startBrowser(),
                    },
                    busyAction === 'browser' ? 'Starting...' : (oauth.connected ? '+ Browser' : 'Sign in with Browser')
                  ),
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'rtl-dec-btn',
                      'data-rtl-cgpt-device-btn': '1',
                      disabled: isBusy,
                      title: 'Recommended for Docker, SSH, or remote servers',
                      onClick: () => void startDevice(),
                    },
                    busyAction === 'device' ? 'Starting...' : 'Device Code'
                  ),
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'rtl-dec-btn',
                      'data-rtl-cgpt-import-toggle': '1',
                      disabled: isBusy,
                      onClick: () => {
                        setErrorMsg('');
                        setImportOpen((prev) => !prev);
                      },
                    },
                    oauth.codexCliDetected
                      ? h(
                          React.Fragment,
                          null,
                          h('span', { className: 'rtl-conn-dot is-ok', 'aria-hidden': 'true' }),
                          h('span', null, 'Import auth.json')
                        )
                      : 'Import auth.json'
                  )
                )
              ),

              pending && pending.mode === 'browser'
                ? h(
                    'div',
                    { className: 'rtl-cgpt-drawer', 'data-rtl-cgpt-browser-drawer': '1' },
                    h(
                      'div',
                      { className: 'rtl-cgpt-drawer-head' },
                      h('span', null, 'Browser PKCE Sign-in in Progress'),
                      h(
                        'div',
                        { className: 'rtl-cgpt-actions-row' },
                        pending.authUrl
                          ? h(
                              'a',
                              {
                                href: pending.authUrl,
                                target: '_blank',
                                rel: 'noopener noreferrer',
                                className: 'rtl-dec-btn rtl-cgpt-btn-sm is-primary',
                                style: { textDecoration: 'none' },
                              },
                              'Open OpenAI Login'
                            )
                          : null,
                        pending.authUrl
                          ? h(
                              'button',
                              {
                                type: 'button',
                                className: 'rtl-dec-btn rtl-cgpt-btn-sm',
                                onClick: () => copyTextSafe(pending.authUrl, setCopiedTag),
                              },
                              copiedTag || 'Copy URL'
                            )
                          : null,
                        h(
                          'button',
                          {
                            type: 'button',
                            className: 'rtl-dec-btn rtl-cgpt-btn-sm',
                            disabled: isBusy,
                            onClick: () => void cancelFlow(),
                          },
                          'Cancel'
                        )
                      )
                    ),
                    h(
                      'div',
                      { className: 'rtl-cgpt-drawer-hint' },
                      pending.portBound
                        ? `Listening locally on ${pending.redirectUri} — finish login in the opened tab, or paste the final redirect URL below if the browser could not reach localhost.`
                        : `Container / remote mode: sign in via the link above, then copy the final redirected URL (${pending.redirectUri}?code=...&state=...) from your browser address bar and paste it below.`
                    ),
                    h(
                      'div',
                      { className: 'rtl-dec-key-row' },
                      h('input', {
                        type: 'text',
                        className: 'rtl-dec-input',
                        'data-rtl-cgpt-callback-input': '1',
                        autoComplete: 'off',
                        value: callbackDraft,
                        placeholder: 'http://localhost:1455/auth/callback?code=...&state=...',
                        onChange: (e) => setCallbackDraft(e.target.value),
                      }),
                      h(
                        'button',
                        {
                          type: 'button',
                          className: 'rtl-dec-btn is-primary',
                          'data-rtl-cgpt-complete-btn': '1',
                          disabled: isBusy,
                          onClick: () => void completeManual(),
                        },
                        busyAction === 'complete' ? 'Completing...' : 'Complete'
                      )
                    ),
                    pending.error ? h('div', { className: 'rtl-dec-banner is-err' }, pending.error) : null
                  )
                : null,

              pending && pending.mode === 'device'
                ? h(
                    'div',
                    { className: 'rtl-cgpt-drawer', 'data-rtl-cgpt-device-drawer': '1' },
                    h(
                      'div',
                      { className: 'rtl-cgpt-drawer-head' },
                      h('span', null, 'OpenAI Device Code Sign-in'),
                      h(
                        'button',
                        {
                          type: 'button',
                          className: 'rtl-dec-btn rtl-cgpt-btn-sm',
                          disabled: isBusy,
                          onClick: () => void cancelFlow(),
                        },
                        'Cancel'
                      )
                    ),
                    h(
                      'div',
                      { className: 'rtl-cgpt-drawer-hint' },
                      'Open the OpenAI device verification page and enter this one-time code. Spec2RTL Studio detects approval automatically.'
                    ),
                    h(
                      'div',
                      { className: 'rtl-cgpt-device-box' },
                      h('span', { className: 'rtl-cgpt-device-code', 'data-rtl-cgpt-device-code': '1' }, pending.userCode || '--------'),
                      h(
                        'div',
                        { className: 'rtl-cgpt-actions-row' },
                        h(
                          'button',
                          {
                            type: 'button',
                            className: 'rtl-dec-btn rtl-cgpt-btn-sm',
                            onClick: () => copyTextSafe(pending.userCode, setCopiedTag),
                          },
                          copiedTag || 'Copy Code'
                        ),
                        h(
                          'a',
                          {
                            href: pending.verificationUrl || 'https://auth.openai.com/codex/device',
                            target: '_blank',
                            rel: 'noopener noreferrer',
                            className: 'rtl-dec-btn rtl-cgpt-btn-sm is-primary',
                            style: { textDecoration: 'none' },
                          },
                          'Open auth.openai.com/codex/device'
                        )
                      )
                    ),
                    h(
                      'div',
                      { className: 'rtl-cgpt-drawer-hint' },
                      pending.status === 'error'
                        ? (pending.error || 'Device sign-in failed.')
                        : 'Waiting for approval on OpenAI...'
                    )
                  )
                : null,

              importOpen
                ? h(
                    'div',
                    { className: 'rtl-cgpt-drawer', 'data-rtl-cgpt-import-drawer': '1' },
                    h(
                      'div',
                      { className: 'rtl-cgpt-drawer-head' },
                      h('span', null, 'Import ChatGPT OAuth auth.json'),
                      h(
                        'button',
                        {
                          type: 'button',
                          className: 'rtl-dec-btn rtl-cgpt-btn-sm',
                          onClick: () => setImportOpen(false),
                        },
                        'Close'
                      )
                    ),
                    oauth.codexCliDetected
                      ? h(
                          'div',
                          { className: 'rtl-dec-footer' },
                          h('span', { className: 'rtl-cgpt-drawer-hint' }, 'Detected local Codex CLI session at ~/.codex/auth.json'),
                          h(
                            'button',
                            {
                              type: 'button',
                              className: 'rtl-dec-btn rtl-cgpt-btn-sm is-primary',
                              'data-rtl-cgpt-import-cli': '1',
                              disabled: isBusy,
                              onClick: () => void runImport('codex-cli'),
                            },
                            busyAction === 'import:codex-cli' ? 'Importing...' : 'Import detected ~/.codex/auth.json'
                          )
                        )
                      : null,
                    h(
                      'div',
                      { className: 'rtl-dec-field' },
                      h('span', { className: 'rtl-dec-label' }, 'Or paste ~/.codex/auth.json contents'),
                      h('textarea', {
                        className: 'rtl-cgpt-textarea',
                        'data-rtl-cgpt-import-json': '1',
                        value: importJsonDraft,
                        placeholder: '{"tokens": {"access_token": "...", "refresh_token": "...", "id_token": "...", "account_id": "..."}}',
                        onChange: (e) => setImportJsonDraft(e.target.value),
                      })
                    ),
                    h(
                      'div',
                      { className: 'rtl-dec-footer' },
                      h(
                        'div',
                        { className: 'rtl-dec-footer-right' },
                        h(
                          'button',
                          {
                            type: 'button',
                            className: 'rtl-dec-btn is-primary',
                            'data-rtl-cgpt-import-json-btn': '1',
                            disabled: isBusy,
                            onClick: () => void runImport('json'),
                          },
                          busyAction === 'import:json' ? 'Importing...' : 'Import JSON'
                        )
                      )
                    )
                  )
                : null,

              accounts.length > 0
                ? h(
                    'div',
                    { className: 'rtl-cgpt-accounts', 'data-rtl-cgpt-accounts': '1' },
                    accounts.map((acc) => {
                      const plan = acc.planType && acc.planType !== 'unknown' ? acc.planType : '';
                      const dotCls = acc.status === 'error' || acc.status === 'expired'
                        ? 'is-err'
                        : (acc.status === 'cooldown' ? 'is-warn' : (acc.isActive ? 'is-ok' : 'is-idle'));
                      const q = acc.quota || null;
                      return h(
                        'div',
                        {
                          key: acc.id,
                          className: `rtl-cgpt-acct ${acc.isActive ? 'is-active' : ''}`,
                          'data-rtl-cgpt-account': acc.id,
                        },
                        h(
                          'div',
                          { className: 'rtl-cgpt-acct-top' },
                          h(
                            'div',
                            { className: 'rtl-cgpt-acct-id' },
                            h('span', { className: `rtl-conn-dot ${dotCls}`, 'aria-hidden': 'true' }),
                            h('span', { className: 'rtl-cgpt-acct-email' }, acc.email || acc.accountHint || acc.id),
                            plan ? h('span', { className: `rtl-cgpt-plan is-${plan}` }, plan) : null,
                            acc.isActive ? h('span', { className: 'rtl-dec-tag' }, 'Active') : null,
                            acc.status === 'cooldown' ? h('span', { className: 'rtl-dec-tag' }, 'Cooldown') : null,
                            acc.status === 'expired' ? h('span', { className: 'rtl-dec-tag' }, 'Expired') : null
                          ),
                          h(
                            'div',
                            { className: 'rtl-cgpt-actions-row' },
                            !acc.isActive
                              ? h(
                                  'button',
                                  {
                                    type: 'button',
                                    className: 'rtl-dec-btn rtl-cgpt-btn-sm is-primary',
                                    disabled: isBusy,
                                    onClick: () => void runAccountAction('activate', acc.id),
                                  },
                                  busyAction === `activate:${acc.id}` ? 'Switching...' : 'Use'
                                )
                              : null,
                            h(
                              'button',
                              {
                                type: 'button',
                                className: 'rtl-dec-btn rtl-cgpt-btn-sm',
                                'data-rtl-cgpt-refresh-btn': acc.id,
                                disabled: isBusy,
                                title: 'Refresh OAuth access token now',
                                onClick: () => void runAccountAction('refresh', acc.id),
                              },
                              busyAction === `refresh:${acc.id}` ? 'Refreshing...' : 'Refresh'
                            ),
                            h(
                              'button',
                              {
                                type: 'button',
                                className: 'rtl-dec-btn rtl-cgpt-btn-sm',
                                disabled: isBusy,
                                onClick: () => void runAccountAction('quota', acc.id),
                              },
                              busyAction === `quota:${acc.id}` ? 'Loading...' : 'Quota'
                            ),
                            h(
                              'button',
                              {
                                type: 'button',
                                className: 'rtl-dec-btn rtl-cgpt-btn-sm rtl-cgpt-btn-danger',
                                disabled: isBusy,
                                onClick: () => void runAccountAction('remove', acc.id),
                              },
                              busyAction === `remove:${acc.id}` ? 'Removing...' : 'Remove'
                            )
                          )
                        ),
                        q
                          ? (() => {
                              const winSec = Number(q.sessionWindowSeconds || 0);
                              const primaryLabel = winSec >= 2419200 ? '30d Monthly'
                                : (winSec >= 604800 ? '7d Quota' : (winSec >= 86400 ? '24h Quota' : '5h Session'));
                              const hasWeekly = q.weeklyUsedPercent != null || Boolean(q.weeklyWindowSeconds);
                              return h(
                                'div',
                                { className: 'rtl-cgpt-quota-grid', style: hasWeekly ? undefined : { gridTemplateColumns: '1fr' } },
                                renderQuotaBar(primaryLabel, q.sessionUsedPercent, q.sessionResetAt),
                                hasWeekly ? renderQuotaBar('7d Weekly', q.weeklyUsedPercent, q.weeklyResetAt) : null
                              );
                            })()
                          : h('div', { className: 'rtl-cgpt-drawer-hint' }, 'Click Quota to load live usage limits.'),
                        acc.lastError
                          ? h('div', { className: 'rtl-dec-banner is-err' }, acc.lastError)
                          : null
                      );
                    })
                  )
                : h(
                    'div',
                    { className: 'rtl-dec-submeta' },
                    'No ChatGPT account connected yet. Sign in via Browser PKCE, Device Code (Docker/SSH), or import ~/.codex/auth.json — no external proxy required.'
                  ),

              errorMsg ? h('div', { className: 'rtl-dec-banner is-err' }, errorMsg) : null,
              noticeMsg ? h('div', { className: 'rtl-dec-banner is-ok' }, noticeMsg) : null,

              oauth.connected
                ? h(
                    'div',
                    { className: 'rtl-cgpt-models-note' },
                    'Unlocked in Model Picker under ',
                    h('strong', null, 'ChatGPT (OAuth)'),
                    ': ',
                    h('code', null, (oauth.unlockedModels || []).join(', ')),
                    accounts.length >= 2 ? ` · Automatic HTTP 429 pool failover enabled across ${accounts.length} accounts.` : '.'
                  )
                : null
            )
          );
        }

        ctx.slots.inject('settings.models.footer', () => {
          const offChatGpt = ctx.slots.register(
            { name: 'settings.models.footer', id: 'spec2rtl-chatgpt-oauth', order: 5 },
            Spec2RtlChatGptOAuthSettings
          );
          const offDecision = ctx.slots.register(
            { name: 'settings.models.footer', id: 'spec2rtl-decision-model', order: 10 },
            Spec2RtlDecisionModelSettings
          );
          return () => {
            offChatGpt();
            offDecision();
          };
        });

        // 3. Taste-Skill Schematic Canvas + Asymmetric pElbow Bus + Gradient Comet Ripple
        ctx.slots.inject('main', () =>
          ctx.slots.register(
            { name: 'main', key: PANEL_ID },
            function RtlWorkflowPage() {
              const {
                snap,
                featureFlags,
                connected: isLive,
                selectedCwd: curSelectedCwd,
                selectedSessionId: curSelectedSessionId,
                activeSessionId: curActiveSessionId,
                sessionsCatalog: liveSessionsCatalog,
                verdictsBySessionId: vBySid,
                verdictsByCwd: vByCwd,
              } = useRtlStore();
              const kitchen = snap?.kitchen || {
                zones: [],
                nodes: [],
                edges: [],
                bounds: { width: 1424, height: 548 },
                summary: {},
                verdict: null,
                pipeline: { percent: 0, activeAction: 'Connecting...', stages: [] },
                moduleDag: { available: false, bounds: { width: 920, height: 320 }, zones: [], nodes: [], edges: [] },
                timeline: { entries: [], summary: {} },
              };
              const moduleDag = kitchen.moduleDag || { available: false, bounds: { width: 920, height: 320 }, zones: [], nodes: [], edges: [] };
              const timelineData = kitchen.timeline || { entries: [], summary: {} };
              const hasModuleDag = Boolean(moduleDag.available && (moduleDag.nodes || []).length > 0);
              const [wfMode, setWfMode] = React.useState('auto');
              const [tlFilter, setTlFilter] = React.useState('all');
              const [tlSearch, setTlSearch] = React.useState('');
              const [sessFilter, setSessFilter] = React.useState('all');
              const normalizedWfMode = wfMode === 'pipeline' ? 'blueprint' : wfMode;
              const effectiveMode = normalizedWfMode === 'auto' ? (hasModuleDag ? 'modules' : 'blueprint') : normalizedWfMode;
              const activeGraph = effectiveMode === 'modules' && hasModuleDag ? moduleDag : kitchen;
              const zones = activeGraph.zones || [];
              const nodes = activeGraph.nodes || [];
              const edges = activeGraph.edges || [];
              const activeBounds = activeGraph.bounds || { width: 1424, height: 548 };
              const allNodes = React.useMemo(
                () => [...(moduleDag.nodes || []), ...(kitchen.nodes || [])],
                [moduleDag.nodes, kitchen.nodes]
              );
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
              const [spaceGrab, setSpaceGrab] = React.useState(false);
              const [animating, setAnimating] = React.useState(false);
              const [wsMenuOpen, setWsMenuOpen] = React.useState(false);
              const [wsQuery, setWsQuery] = React.useState('');
              const [zoomMenuOpen, setZoomMenuOpen] = React.useState(false);
              const sessSelectRef = React.useRef(null);
              if (!wsMenuOpen && wsQuery !== '') setWsQuery('');
              React.useEffect(() => {
                void fetchVerdictsNow();
              }, []);
              React.useEffect(() => {
                if (!wsMenuOpen) return undefined;
                const onOutside = (ev) => {
                  if (sessSelectRef.current && !sessSelectRef.current.contains(ev.target)) {
                    setWsMenuOpen(false);
                  }
                };
                const onEsc = (ev) => {
                  if (ev.key === 'Escape') setWsMenuOpen(false);
                };
                document.addEventListener('mousedown', onOutside, true);
                document.addEventListener('keydown', onEsc, true);
                return () => {
                  document.removeEventListener('mousedown', onOutside, true);
                  document.removeEventListener('keydown', onEsc, true);
                };
              }, [wsMenuOpen]);
              const [hoveredNodeId, setHoveredNodeId] = React.useState(null);
              const [hoveredEdgeId, setHoveredEdgeId] = React.useState(null);
              const [paused, setPaused] = React.useState(() =>
                typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
              );
              const [replayActive, setReplayActive] = React.useState(false);

              const pageRef = React.useRef(null);
              const viewportRef = React.useRef(null);
              const inspBodyRef = React.useRef(null);
              const viewRef = React.useRef(view);
              viewRef.current = view;
              const boundsRef = React.useRef({ width: 1424, height: 548 });
              boundsRef.current = activeBounds;
              const nodesRef = React.useRef(nodes);
              nodesRef.current = nodes;
              const inspectorOpenRef = React.useRef(inspectorOpen);
              inspectorOpenRef.current = inspectorOpen;
              const previewFileRef = React.useRef(previewFile);
              previewFileRef.current = previewFile;

              const activePointersRef = React.useRef(new Map());
              const dragGestureRef = React.useRef(null);
              const pinchStateRef = React.useRef(null);
              const safariGestureBaseZoomRef = React.useRef(null);
              const suppressClickUntilRef = React.useRef(0);
              const lastTouchpadPanAtRef = React.useRef(0);
              const spaceHeldRef = React.useRef(false);
              const animTimerRef = React.useRef(null);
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

              const triggerSmoothAnim = React.useCallback(() => {
                setAnimating(true);
                if (animTimerRef.current) clearTimeout(animTimerRef.current);
                animTimerRef.current = setTimeout(() => {
                  animTimerRef.current = null;
                  setAnimating(false);
                }, 195);
              }, []);

              const cancelSmoothAnim = React.useCallback(() => {
                if (animTimerRef.current) {
                  clearTimeout(animTimerRef.current);
                  animTimerRef.current = null;
                }
                setAnimating(false);
              }, []);

              const commitView = React.useCallback((updater, { smooth = false } = {}) => {
                if (smooth) triggerSmoothAnim();
                else cancelSmoothAnim();
                setView((prev) => {
                  const next = typeof updater === 'function' ? updater(prev) : updater;
                  viewRef.current = next;
                  return next;
                });
              }, [triggerSmoothAnim, cancelSmoothAnim]);

              const fitToViewport = React.useCallback((resetManual = true, smooth = false) => {
                if (resetManual) manualCameraRef.current = false;
                const el = viewportRef.current;
                const bounds = boundsRef.current || { width: 1424, height: 548 };
                if (!el) return;
                const rect = el.getBoundingClientRect();
                if (rect.width <= 40 || rect.height <= 40) return;
                const next = computeFitWorkflowView(rect.width, rect.height, bounds.width, bounds.height);
                commitView(next, { smooth });
              }, [commitView]);

              const zoomBy = React.useCallback((nextZoomOrFn, focalPt = null, { smooth = false } = {}) => {
                const el = viewportRef.current;
                if (!el) return;
                const rect = el.getBoundingClientRect();
                const bounds = boundsRef.current || { width: 1424, height: 548 };
                const fx = focalPt && Number.isFinite(focalPt.x) ? focalPt.x : rect.width / 2;
                const fy = focalPt && Number.isFinite(focalPt.y) ? focalPt.y : rect.height / 2;
                manualCameraRef.current = true;
                commitView((prev) => {
                  const targetZ = typeof nextZoomOrFn === 'function' ? nextZoomOrFn(prev.zoom) : nextZoomOrFn;
                  return zoomWorkflowAroundPoint(prev, targetZ, fx, fy, rect.width, rect.height, bounds.width, bounds.height);
                }, { smooth });
              }, [commitView]);

              const panBy = React.useCallback((dx, dy, { smooth = false } = {}) => {
                const el = viewportRef.current;
                if (!el) return;
                const rect = el.getBoundingClientRect();
                const bounds = boundsRef.current || { width: 1424, height: 548 };
                manualCameraRef.current = true;
                commitView((prev) => (
                  clampWorkflowView({ x: prev.x + dx, y: prev.y + dy, zoom: prev.zoom }, rect.width, rect.height, bounds.width, bounds.height)
                ), { smooth });
              }, [commitView]);

              const focusNodeAndOpen = React.useCallback((nodeId, { openInspector = true } = {}) => {
                if (!nodeId) return;
                const wasOpen = inspectorOpenRef.current;
                setSelectedNodeId(nodeId);
                setInspectorTab('detail');
                if (openInspector) setInspectorOpen(true);
                const node = nodesRef.current.find((n) => n.id === nodeId);
                const el = viewportRef.current;
                if (!node || !el) return;
                const rect = el.getBoundingClientRect();
                if (rect.width <= 40 || rect.height <= 40) return;
                const bounds = boundsRef.current || { width: 1424, height: 548 };
                const openingDocked = openInspector && !wasOpen && (typeof window === 'undefined' || window.innerWidth > 860);
                if (openingDocked && !manualCameraRef.current) return;
                const targetVpW = openingDocked ? Math.max(240, rect.width - 348) : rect.width;
                const cur = viewRef.current;
                const next = panNodeIntoComfortZone(cur, node, targetVpW, rect.height, bounds.width, bounds.height);
                if (Math.abs(next.x - cur.x) > 1 || Math.abs(next.y - cur.y) > 1) {
                  commitView(next, { smooth: true });
                }
              }, [commitView]);

              const triggerCascadeReplay = React.useCallback(() => {
                setPaused(false);
                setReplayActive(true);
                clockOriginRef.current = typeof performance !== 'undefined' ? performance.now() : 0;
                if (replayEndTimerRef.current) clearTimeout(replayEndTimerRef.current);
                replayEndTimerRef.current = setTimeout(() => setReplayActive(false), Math.round(CYCLE_SEC * 1000));
              }, []);

              React.useEffect(() => () => {
                if (replayEndTimerRef.current) clearTimeout(replayEndTimerRef.current);
                if (animTimerRef.current) clearTimeout(animTimerRef.current);
              }, []);

              // Keep camera fixed within a view; auto-fit on mount, view-mode switch, bounds change & container resize
              React.useLayoutEffect(() => {
                if (effectiveMode === 'timeline') return undefined;
                const el = viewportRef.current;
                if (!el) return undefined;
                if (!didInitFitRef.current) {
                  didInitFitRef.current = true;
                  fitToViewport(true, false);
                }
                if (typeof ResizeObserver === 'undefined') return undefined;
                const obs = new ResizeObserver(() => {
                  if (!manualCameraRef.current) {
                    fitToViewport(false, false);
                  } else {
                    const rect = el.getBoundingClientRect();
                    const bounds = boundsRef.current || { width: 1424, height: 548 };
                    if (rect.width > 40 && rect.height > 40) {
                      setView((prev) => {
                        const clamped = clampWorkflowView(prev, rect.width, rect.height, bounds.width, bounds.height);
                        viewRef.current = clamped;
                        return clamped;
                      });
                    }
                  }
                });
                obs.observe(el);
                return () => obs.disconnect();
              }, [fitToViewport, effectiveMode]);

              React.useEffect(() => {
                if (effectiveMode === 'timeline') return undefined;
                const raf = requestAnimationFrame(() => fitToViewport(true, false));
                return () => cancelAnimationFrame(raf);
              }, [effectiveMode, activeBounds.width, activeBounds.height, snap?.workspace, fitToViewport]);

              // Reset Inspector scroll position when switching node or tab
              React.useEffect(() => {
                if (inspBodyRef.current) inspBodyRef.current.scrollTop = 0;
              }, [selectedNodeId, inspectorTab, inspectorOpen]);

              // Native { passive: false } wheel + Safari gesture listeners so browser NEVER whole-page zooms
              React.useEffect(() => {
                const vpEl = viewportRef.current;
                const pgEl = pageRef.current;
                if (!vpEl || !pgEl) return undefined;

                const onViewportWheel = (ev) => {
                  ev.preventDefault();
                  ev.stopPropagation();
                  const rect = vpEl.getBoundingClientRect();
                  const focal = { x: ev.clientX - rect.left, y: ev.clientY - rect.top };
                  const now = Date.now();
                  const gesture = classifyWheelGesture(ev, lastTouchpadPanAtRef.current, now);
                  if (gesture.kind === 'pinch_zoom') {
                    const rawDy = Number(ev.deltaY || 0);
                    const isDiscreteNotch = ev.deltaMode !== 0 || (Math.abs(rawDy) >= 50 && (!ev.wheelDeltaY || ev.wheelDeltaY % 120 === 0));
                    if (isDiscreteNotch) {
                      const step = Math.exp(-Math.sign(rawDy || 1) * 0.14);
                      zoomBy((z) => z * step, focal, { smooth: false });
                    } else {
                      const clampedDy = Math.max(-24, Math.min(24, rawDy));
                      zoomBy((z) => z * Math.exp(-clampedDy * 0.01), focal, { smooth: false });
                    }
                    return;
                  }
                  if (gesture.kind === 'wheel_zoom') {
                    const rawDy = Number(ev.deltaY || 0);
                    const step = Math.exp(-Math.sign(rawDy || 1) * 0.12);
                    zoomBy((z) => z * step, focal, { smooth: false });
                    return;
                  }
                  if (gesture.isTouchpad) lastTouchpadPanAtRef.current = now;
                  panBy(gesture.dx, gesture.dy, { smooth: false });
                };

                const onPageWheel = (ev) => {
                  if (ev.ctrlKey || ev.metaKey) {
                    ev.preventDefault();
                    const rawDy = Number(ev.deltaY || 0);
                    const isDiscreteNotch = ev.deltaMode !== 0 || (Math.abs(rawDy) >= 50 && (!ev.wheelDeltaY || ev.wheelDeltaY % 120 === 0));
                    const factor = isDiscreteNotch
                      ? Math.exp(-Math.sign(rawDy || 1) * 0.14)
                      : Math.exp(-Math.max(-24, Math.min(24, rawDy)) * 0.01);
                    zoomBy((z) => z * factor, null, { smooth: false });
                  }
                };

                const onGestureStart = (ev) => {
                  ev.preventDefault();
                  safariGestureBaseZoomRef.current = viewRef.current.zoom;
                };
                const onGestureChange = (ev) => {
                  ev.preventDefault();
                  const baseZ = safariGestureBaseZoomRef.current ?? viewRef.current.zoom;
                  const scale = Number(ev.scale || 1);
                  const rect = vpEl.getBoundingClientRect();
                  const focal = Number.isFinite(ev.clientX) && Number.isFinite(ev.clientY)
                    ? { x: ev.clientX - rect.left, y: ev.clientY - rect.top }
                    : null;
                  zoomBy(baseZ * scale, focal, { smooth: false });
                };
                const onGestureEnd = (ev) => {
                  ev.preventDefault();
                  safariGestureBaseZoomRef.current = null;
                };

                vpEl.addEventListener('wheel', onViewportWheel, { passive: false });
                pgEl.addEventListener('wheel', onPageWheel, { passive: false });
                pgEl.addEventListener('gesturestart', onGestureStart, { passive: false });
                pgEl.addEventListener('gesturechange', onGestureChange, { passive: false });
                pgEl.addEventListener('gestureend', onGestureEnd, { passive: false });
                return () => {
                  vpEl.removeEventListener('wheel', onViewportWheel);
                  pgEl.removeEventListener('wheel', onPageWheel);
                  pgEl.removeEventListener('gesturestart', onGestureStart);
                  pgEl.removeEventListener('gesturechange', onGestureChange);
                  pgEl.removeEventListener('gestureend', onGestureEnd);
                };
              }, [zoomBy, panBy, effectiveMode]);

              // Keyboard zoom/pan/fit shortcuts + Space hold-to-pan + window blur cleanup
              React.useEffect(() => {
                const isPageVisible = () => {
                  const el = pageRef.current;
                  if (!el || !el.isConnected) return false;
                  const r = el.getBoundingClientRect();
                  return r.width > 40 && r.height > 40;
                };
                const isEditable = (target) => {
                  if (!target || typeof target !== 'object') return false;
                  const tag = String(target.tagName || '').toUpperCase();
                  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(target.isContentEditable);
                };
                const clearInteractions = () => {
                  activePointersRef.current.clear();
                  dragGestureRef.current = null;
                  pinchStateRef.current = null;
                  spaceHeldRef.current = false;
                  setSpaceGrab(false);
                  setPanning(false);
                };

                const onKeyDown = (ev) => {
                  if (!isPageVisible()) return;
                  const key = ev.key;
                  const code = ev.code;
                  const mod = ev.ctrlKey || ev.metaKey;

                  // Always intercept Ctrl/Cmd + +/-/0/1 inside Workflow so browser never page-zooms
                  if (mod && !ev.altKey) {
                    if (key === '+' || key === '=' || code === 'Equal' || code === 'NumpadAdd') {
                      ev.preventDefault();
                      zoomBy((z) => z * 1.15, null, { smooth: true });
                      return;
                    }
                    if (key === '-' || key === '_' || code === 'Minus' || code === 'NumpadSubtract') {
                      ev.preventDefault();
                      zoomBy((z) => z / 1.15, null, { smooth: true });
                      return;
                    }
                    if (key === '0' || code === 'Digit0' || code === 'Numpad0') {
                      ev.preventDefault();
                      fitToViewport(true, true);
                      return;
                    }
                    if (key === '1' || code === 'Digit1' || code === 'Numpad1') {
                      ev.preventDefault();
                      zoomBy(1.0, null, { smooth: true });
                      return;
                    }
                    return;
                  }

                  if (key === 'Escape') {
                    const tag = String(ev.target?.tagName || '').toUpperCase();
                    if (tag === 'SELECT') return;
                    if (previewFileRef.current) {
                      ev.preventDefault();
                      setPreviewFile(null);
                    } else if (inspectorOpenRef.current) {
                      ev.preventDefault();
                      setInspectorOpen(false);
                    }
                    return;
                  }

                  if (isEditable(ev.target) || ev.altKey) return;

                  if (key === '+' || key === '=' || code === 'NumpadAdd') {
                    ev.preventDefault();
                    zoomBy((z) => z * 1.15, null, { smooth: true });
                    return;
                  }
                  if (key === '-' || key === '_' || code === 'NumpadSubtract') {
                    ev.preventDefault();
                    zoomBy((z) => z / 1.15, null, { smooth: true });
                    return;
                  }
                  if (key === '0' || key === 'f' || key === 'F') {
                    ev.preventDefault();
                    fitToViewport(true, true);
                    return;
                  }
                  if (key === '1') {
                    ev.preventDefault();
                    zoomBy(1.0, null, { smooth: true });
                    return;
                  }
                  if (key === 'ArrowLeft' || key === 'ArrowRight' || key === 'ArrowUp' || key === 'ArrowDown') {
                    ev.preventDefault();
                    const step = ev.shiftKey ? 160 : 64;
                    if (key === 'ArrowLeft') panBy(step, 0, { smooth: true });
                    else if (key === 'ArrowRight') panBy(-step, 0, { smooth: true });
                    else if (key === 'ArrowUp') panBy(0, step, { smooth: true });
                    else if (key === 'ArrowDown') panBy(0, -step, { smooth: true });
                    return;
                  }
                  if (code === 'Space' || key === ' ') {
                    if (ev.target?.closest?.('button, a, [role="button"], select')) return;
                    ev.preventDefault();
                    if (!spaceHeldRef.current) {
                      spaceHeldRef.current = true;
                      setSpaceGrab(true);
                    }
                  }
                };

                const onKeyUp = (ev) => {
                  if (ev.code === 'Space' || ev.key === ' ') {
                    spaceHeldRef.current = false;
                    setSpaceGrab(false);
                  }
                };

                const onGlobalPointerUp = (ev) => {
                  activePointersRef.current.delete(ev.pointerId);
                  if (activePointersRef.current.size < 2) pinchStateRef.current = null;
                  if (dragGestureRef.current && dragGestureRef.current.pointerId === ev.pointerId) {
                    if (dragGestureRef.current.active) {
                      suppressClickUntilRef.current = Date.now() + 250;
                    }
                    dragGestureRef.current = null;
                    setPanning(false);
                  }
                };

                window.addEventListener('keydown', onKeyDown, { passive: false });
                window.addEventListener('keyup', onKeyUp);
                window.addEventListener('blur', clearInteractions);
                window.addEventListener('pointerup', onGlobalPointerUp);
                window.addEventListener('pointercancel', onGlobalPointerUp);
                return () => {
                  window.removeEventListener('keydown', onKeyDown);
                  window.removeEventListener('keyup', onKeyUp);
                  window.removeEventListener('blur', clearInteractions);
                  window.removeEventListener('pointerup', onGlobalPointerUp);
                  window.removeEventListener('pointercancel', onGlobalPointerUp);
                };
              }, [zoomBy, panBy, fitToViewport]);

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
                if (!allNodes.length) return;
                if (!selectedNodeId || !allNodes.some((n) => n.id === selectedNodeId)) {
                  const fallbackId = effectiveMode === 'modules' && hasModuleDag
                    ? (moduleDag.nodes[0]?.id || kitchen.activeStationId)
                    : (kitchen.activeStationId || allNodes[0].id);
                  setSelectedNodeId(fallbackId);
                }
              }, [allNodes, selectedNodeId, kitchen.activeStationId, effectiveMode, hasModuleDag, moduleDag.nodes]);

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

              const selectedNode = allNodes.find((n) => n.id === selectedNodeId) || nodes[0] || allNodes[0] || null;
              const edaTools = snap?.edaTools || {};
              const costSummary = snap?.costSummary || null;

              // Hover focus set (connected edges + endpoint nodes), suppressed during drag/pinch
              const hasHover = !panning && Boolean(hoveredNodeId || hoveredEdgeId);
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
                if (ev.pointerType !== 'touch' && ev.button !== 0 && ev.button !== 1) return;
                if (ev.target.closest?.('[data-rtl-canvas-dock], input, select, textarea')) return;

                activePointersRef.current.set(ev.pointerId, { x: ev.clientX, y: ev.clientY, pointerType: ev.pointerType });

                if (activePointersRef.current.size === 2) {
                  const pts = Array.from(activePointersRef.current.values());
                  const rect = ev.currentTarget.getBoundingClientRect();
                  const startDist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
                  const startMidX = (pts[0].x + pts[1].x) / 2 - rect.left;
                  const startMidY = (pts[0].y + pts[1].y) / 2 - rect.top;
                  dragGestureRef.current = null;
                  pinchStateRef.current = { startDist, startMidX, startMidY, startView: { ...viewRef.current } };
                  manualCameraRef.current = true;
                  cancelSmoothAnim();
                  setPanning(true);
                  setHoveredNodeId(null);
                  setHoveredEdgeId(null);
                  ev.currentTarget.setPointerCapture?.(ev.pointerId);
                  return;
                }

                const immediate = ev.button === 1 || spaceHeldRef.current;
                if (immediate) {
                  ev.preventDefault();
                  ev.currentTarget.setPointerCapture?.(ev.pointerId);
                  manualCameraRef.current = true;
                  cancelSmoothAnim();
                  setPanning(true);
                  setHoveredNodeId(null);
                  setHoveredEdgeId(null);
                }
                dragGestureRef.current = {
                  pointerId: ev.pointerId,
                  startX: ev.clientX,
                  startY: ev.clientY,
                  baseX: viewRef.current.x,
                  baseY: viewRef.current.y,
                  active: immediate,
                };
              };

              const onCanvasPointerMove = (ev) => {
                if (activePointersRef.current.has(ev.pointerId)) {
                  activePointersRef.current.set(ev.pointerId, { x: ev.clientX, y: ev.clientY, pointerType: ev.pointerType });
                }

                const pinch = pinchStateRef.current;
                if (pinch && activePointersRef.current.size >= 2) {
                  const pts = Array.from(activePointersRef.current.values());
                  const rect = ev.currentTarget.getBoundingClientRect();
                  const bounds = boundsRef.current || { width: 1424, height: 548 };
                  const curDist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
                  const curMidX = (pts[0].x + pts[1].x) / 2 - rect.left;
                  const curMidY = (pts[0].y + pts[1].y) / 2 - rect.top;
                  const nextZoom = Math.round(Math.min(MAX_WF_ZOOM, Math.max(MIN_WF_ZOOM, pinch.startView.zoom * (curDist / pinch.startDist))) * 10000) / 10000;
                  const wx = (pinch.startMidX - pinch.startView.x) / pinch.startView.zoom;
                  const wy = (pinch.startMidY - pinch.startView.y) / pinch.startView.zoom;
                  const nx = curMidX - wx * nextZoom;
                  const ny = curMidY - wy * nextZoom;
                  commitView(clampWorkflowView({ x: nx, y: ny, zoom: nextZoom }, rect.width, rect.height, bounds.width, bounds.height), { smooth: false });
                  return;
                }

                const drag = dragGestureRef.current;
                if (!drag || drag.pointerId !== ev.pointerId) return;
                const dx = ev.clientX - drag.startX;
                const dy = ev.clientY - drag.startY;
                if (!drag.active) {
                  if (Math.hypot(dx, dy) < 5) return;
                  drag.active = true;
                  manualCameraRef.current = true;
                  cancelSmoothAnim();
                  setPanning(true);
                  setHoveredNodeId(null);
                  setHoveredEdgeId(null);
                  try { ev.currentTarget.setPointerCapture?.(ev.pointerId); } catch {}
                }
                const rect = ev.currentTarget.getBoundingClientRect();
                const bounds = boundsRef.current || { width: 1424, height: 548 };
                commitView(
                  clampWorkflowView({ x: drag.baseX + dx, y: drag.baseY + dy, zoom: viewRef.current.zoom }, rect.width, rect.height, bounds.width, bounds.height),
                  { smooth: false }
                );
              };

              const endPan = (ev) => {
                if (ev) activePointersRef.current.delete(ev.pointerId);
                if (pinchStateRef.current && activePointersRef.current.size < 2) {
                  pinchStateRef.current = null;
                  suppressClickUntilRef.current = Date.now() + 250;
                  setPanning(false);
                }
                const drag = dragGestureRef.current;
                if (drag && (!ev || drag.pointerId === ev.pointerId)) {
                  if (drag.active) {
                    suppressClickUntilRef.current = Date.now() + 250;
                  }
                  dragGestureRef.current = null;
                  setPanning(false);
                }
              };

              const onCanvasClickCapture = (ev) => {
                if (Date.now() < suppressClickUntilRef.current) {
                  ev.preventDefault();
                  ev.stopPropagation();
                }
              };

              const onCanvasClick = (ev) => {
                if (ev.target.closest?.('[data-rtl-node], [data-rtl-edge-pill], [data-rtl-canvas-dock], button, select')) return;
                if (inspectorOpen && typeof window !== 'undefined' && window.innerWidth <= 860) {
                  setInspectorOpen(false);
                }
              };

              const onCanvasDoubleClick = (ev) => {
                if (ev.target.closest?.('[data-rtl-node], [data-rtl-edge-pill], [data-rtl-canvas-dock], button, select')) return;
                fitToViewport(true, true);
              };

              const edgeSource = selectedNode?.id?.startsWith('mod_') ? (moduleDag.edges || []) : (kitchen.edges || []);
              const upstreamEdges = selectedNode ? edgeSource.filter((e) => e.to === selectedNode.id) : [];
              const downstreamEdges = selectedNode ? edgeSource.filter((e) => e.from === selectedNode.id) : [];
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

              const wrapTip = (label, node, extraProps = {}) =>
                typeof Tooltip === 'function'
                  ? h(Tooltip, { label, ...extraProps }, h('span', { className: 'rtl-tip-wrap' }, node))
                  : node;

              const availableWsList = snap?.availableWorkspaces || [];
              const fallbackCatalog = availableWsList.map((w) => ({
                id: `ws:${w.path}`,
                title: w.title || wsShortName(w.path),
                rawTitle: w.title || wsShortName(w.path),
                blank: false,
                cwd: w.path,
                isNoWorkspace: false,
                workspaceId: '',
                groupLabel: w.title || wsShortName(w.path),
                folderName: wsShortName(w.path),
                updatedAt: 0,
                createdAt: 0,
                isWorkspaceFallback: true,
              }));
              const sessionItemsAll = liveSessionsCatalog.length > 0 ? liveSessionsCatalog : fallbackCatalog;
              const effectiveSessionId = curSelectedSessionId || curActiveSessionId || '';
              const currentSessionItem =
                (effectiveSessionId && sessionItemsAll.find((s) => s.id === effectiveSessionId)) ||
                (snap?.workspace && !snap?.isNoWorkspace && sessionItemsAll.find((s) => !s.isNoWorkspace && normCwdClient(s.cwd) === normCwdClient(snap.workspace))) ||
                {
                  id: effectiveSessionId || '',
                  title: snap?.isNoWorkspace ? 'No-workspace session' : wsShortName(snap?.workspace),
                  rawTitle: '',
                  blank: false,
                  cwd: snap?.isNoWorkspace ? '' : (snap?.workspace || ''),
                  isNoWorkspace: Boolean(snap?.isNoWorkspace),
                  groupLabel: snap?.isNoWorkspace ? 'No workspace' : wsShortName(snap?.workspace),
                  folderName: snap?.isNoWorkspace ? 'No workspace' : wsShortName(snap?.workspace),
                  updatedAt: 0,
                  createdAt: 0,
                };

              const getItemVerdict = (item) => {
                if (!item) return null;
                if (item.id && !item.isWorkspaceFallback && vBySid[item.id]) return vBySid[item.id];
                if (item.cwd && !item.isNoWorkspace && vByCwd[normCwdClient(item.cwd)]) return vByCwd[normCwdClient(item.cwd)];
                if (doesSnapMatchSessionCwd(snap, item.isNoWorkspace ? NO_WORKSPACE_SENTINEL : item.cwd) && kitchen.verdict) {
                  return kitchen.verdict;
                }
                return {
                  verdict: 'idle',
                  dotState: 'idle',
                  shortBadge: item.isNoWorkspace ? 'Chat only' : 'No RTL',
                  labelVi: item.isNoWorkspace ? 'Chat only · No RTL run' : 'No RTL run yet',
                  reason: '',
                  doneModules: 0,
                  totalModules: 0,
                  topModule: null,
                  pipelineStarted: false,
                  sharedFromOtherSession: false,
                };
              };

              const activeSessionVerdict = (() => {
                const fromSession = getItemVerdict(currentSessionItem);
                if (fromSession?.sharedFromOtherSession) return fromSession;
                if (kitchen.verdict && doesSnapMatchSessionCwd(snap, currentSessionItem.isNoWorkspace ? NO_WORKSPACE_SENTINEL : currentSessionItem.cwd)) {
                  return { ...fromSession, ...kitchen.verdict, sharedFromOtherSession: false };
                }
                return fromSession || kitchen.verdict || {
                  verdict: 'idle',
                  dotState: 'idle',
                  shortBadge: 'No RTL',
                  labelVi: 'No RTL run yet',
                  reason: '',
                  doneModules: 0,
                  totalModules: 0,
                  topModule: null,
                  pipelineStarted: false,
                  sharedFromOtherSession: false,
                };
              })();

              const wsNormQ = wsQuery.trim().toLowerCase();
              const filteredSessions = sessionItemsAll.filter((item) => {
                const v = getItemVerdict(item);
                if (sessFilter === 'rtl' && (!v || v.verdict === 'idle' || v.verdict === 'other_session')) return false;
                if (sessFilter === 'pass' && v?.verdict !== 'pass') return false;
                if (sessFilter === 'fail' && v?.verdict !== 'fail' && v?.verdict !== 'incomplete') return false;
                if (!wsNormQ) return true;
                const hay = `${item.title} ${item.groupLabel} ${item.folderName} ${item.cwd} ${v?.topModule || ''} ${v?.shortBadge || ''}`.toLowerCase();
                return hay.includes(wsNormQ);
              });

              const openSelectedSessionInChat = () => {
                const sid = currentSessionItem?.id && !currentSessionItem.isWorkspaceFallback ? currentSessionItem.id : effectiveSessionId;
                if (sid) {
                  try { ctx.get?.('uiWorkspace')?.openSession?.(sid); } catch {}
                }
                ctx.layout.selectPanel(null);
              };

              const sessTriggerBtnRaw = h(
                'button',
                {
                  type: 'button',
                  className: 'rtl-sess-trigger',
                  'data-rtl-session-select': '1',
                  'data-rtl-ws-select': '1',
                  'aria-label': 'Select session',
                  'aria-expanded': wsMenuOpen,
                  onClick: () => {
                    if (!wsMenuOpen) {
                      void fetchVerdictsNow();
                      void fetchSnapshotOnce();
                    }
                    setWsMenuOpen((v) => !v);
                  },
                },
                typeof StateDot === 'function' ? h(StateDot, { state: activeSessionVerdict.dotState || 'idle' }) : null,
                h('span', { className: 'rtl-sess-trigger-title' }, currentSessionItem.title),
                h('span', { className: 'rtl-sess-trigger-ws' }, currentSessionItem.folderName),
                h('span', { className: `rtl-verdict-chip ${verdictToneCls(activeSessionVerdict.verdict)}` }, activeSessionVerdict.shortBadge),
                IconChevronDownOutlineRegular
                  ? h(IconChevronDownOutlineRegular, { size: 12, className: `rtl-ws-chev ${wsMenuOpen ? 'is-open' : ''}` })
                  : null
              );
              const sessTriggerWithHover = wrapWithHoverCard(
                sessTriggerBtnRaw,
                renderSessionHoverBody(currentSessionItem, activeSessionVerdict),
                { openDelayMs: 280, disabled: wsMenuOpen, copyText: currentSessionItem.title }
              );

              const renderSessionRowsList = () => {
                const rows = filteredSessions.map((item) => {
                  const v = getItemVerdict(item);
                  const isAct = currentSessionItem.id ? item.id === currentSessionItem.id : (normCwdClient(item.cwd) === normCwdClient(snap?.workspace));
                  const rel = formatRelTimeFallback(item.updatedAt);
                  const metaParts = [
                    item.isNoWorkspace ? 'No workspace' : (item.groupLabel && item.groupLabel !== item.folderName ? `${item.groupLabel} · ${item.folderName}` : item.folderName),
                    v?.topModule ? `top:${v.topModule}` : '',
                    rel,
                  ].filter(Boolean).join(' · ');
                  const rowBtn = h(
                    'button',
                    {
                      key: item.id,
                      type: 'button',
                      className: `rtl-sess-row ${isAct ? 'is-active' : ''}`,
                      'data-rtl-session-option': item.id,
                      'data-rtl-session-verdict': v?.verdict || 'idle',
                      onClick: () => {
                        setWsMenuOpen(false);
                        if (item.isWorkspaceFallback) {
                          selectWorkspace(item.cwd, '');
                        } else {
                          selectWorkflowSession(item);
                        }
                      },
                    },
                    h(
                      'div',
                      { className: 'rtl-sess-row-main' },
                      h('span', { style: { marginTop: '4px', flex: 'none', display: 'inline-flex' } }, typeof StateDot === 'function' ? h(StateDot, { state: v?.dotState || 'idle' }) : null),
                      h(
                        'div',
                        { className: 'rtl-sess-row-copy' },
                        h('span', { className: 'rtl-sess-row-title' }, item.title),
                        h('span', { className: 'rtl-sess-row-meta' }, metaParts)
                      )
                    ),
                    h('span', { className: `rtl-verdict-chip ${verdictToneCls(v?.verdict)}` }, v?.shortBadge || 'No RTL')
                  );
                  return wrapWithHoverCard(rowBtn, renderSessionHoverBody(item, v), {
                    openDelayMs: 260,
                    grouped: true,
                    copyText: item.title,
                  });
                });
                if (typeof HoverCardGroup === 'function') {
                  return h(HoverCardGroup, null, rows);
                }
                return rows;
              };

              const decConn = featureFlags.decisionConfig?.connection || {};
              const decProviderShort = !featureFlags.decisionModel
                ? 'OFF'
                : decConn.status === 'local_only' || featureFlags.activeDecisionDriver === 'calibrated-local'
                  ? 'ON · Local'
                  : decConn.connected
                    ? `ON · ${decConn.providerLabel || 'OpenRouter'}`
                    : 'ON · Disconnected';
              const decisionHoverContent = h(
                'div',
                { className: 'rtl-hover-card' },
                h('div', { className: 'rtl-hover-title' }, `Decision Model: ${decProviderShort}`),
                h('div', { className: 'rtl-hover-meta' }, decConn.connected
                  ? `Connected (${decConn.providerLabel || 'OpenRouter'} · ${featureFlags.decisionModelId || 'liquid/d1.3-ultra'})`
                  : (decConn.message || 'Running local heuristic or API key not configured')),
                h('div', { className: 'rtl-hover-meta' }, 'Read-only here — configure in Settings → General / Models.')
              );
              const codeModeHoverContent = h(
                'div',
                { className: 'rtl-hover-card' },
                h('div', { className: 'rtl-hover-title' }, `Code Mode: ${featureFlags.codeMode ? 'ON' : 'OFF'}`),
                h('div', { className: 'rtl-hover-meta' }, 'Batches sandboxed TypeScript tool calls (run_code) to cut LLM round trips.'),
                h('div', { className: 'rtl-hover-meta' }, 'Read-only here — configure in Settings → General.')
              );

              const legendHoverContent = h(
                'div',
                { className: 'rtl-hover-card', 'data-rtl-legend-card': '1' },
                h('div', { className: 'rtl-hover-title' }, 'Status Indicator (LED) Legend'),
                h(
                  'div',
                  { className: 'rtl-legend-grid' },
                  h('div', { className: 'rtl-legend-item' }, h('span', { className: 'rtl-legend-dot is-pass' }), h('span', null, h('strong', null, 'Green (PASS): '), 'Completed and passed all 3 gates (Lint / Sim / Yosys 0-Latch).')),
                  h('div', { className: 'rtl-legend-item' }, h('span', { className: 'rtl-legend-dot is-fail' }), h('span', null, h('strong', null, 'Red (FAIL): '), 'Stopped due to verification error, inferred latch, or manual review required.')),
                  h('div', { className: 'rtl-legend-item' }, h('span', { className: 'rtl-legend-dot is-run' }), h('span', null, h('strong', null, 'Blue (Running): '), 'Agent is actively executing right now.')),
                  h('div', { className: 'rtl-legend-item' }, h('span', { className: 'rtl-legend-dot is-warn' }), h('span', null, h('strong', null, 'Amber (Stopped): '), 'Pipeline stopped mid-run with no hard error recorded.')),
                  h('div', { className: 'rtl-legend-item' }, h('span', { className: 'rtl-legend-dot is-idle' }), h('span', null, h('strong', null, 'Grey (Standby / No RTL): '), 'No RTL run yet, or an optional standby branch that did not need to trigger (e.g., Zone 3 Reflection stays grey on a 0-error first-pass PASS).'))
                )
              );

              const zoomPresets = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5];
              const zoomMenuItems = [
                { id: 'fit', label: 'Fit to viewport (F)' },
                { type: 'separator', id: 'zoom-sep' },
                ...zoomPresets.map((z) => ({ id: String(z), label: `${Math.round(z * 100)}%` })),
              ];
              const selectedZoomPreset = !manualCameraRef.current
                ? 'fit'
                : (zoomPresets.find((z) => Math.abs(z - view.zoom) < 0.006)?.toString() ?? undefined);

              const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
              const renderTx = Math.round(view.x * dpr) / dpr;
              const renderTy = Math.round(view.y * dpr) / dpr;
              const lod = view.zoom < 0.62 ? 'macro' : view.zoom > 1.32 ? 'xray' : 'std';
              const lodLabel = lod === 'macro' ? 'Macro' : lod === 'xray' ? 'X-Ray' : 'Std';

              const tlEntriesAll = Array.isArray(timelineData.entries) ? timelineData.entries : [];
              const tlSearchNorm = tlSearch.trim().toLowerCase();
              const tlEntries = tlEntriesAll.filter((e) => {
                if (tlFilter === 'tool' && e.kind !== 'tool' && e.kind !== 'workflow') return false;
                if (tlFilter === 'decision' && e.kind !== 'decision') return false;
                if (tlFilter === 'error' && e.status !== 'error' && e.status !== 'warning') return false;
                if (!tlSearchNorm) return true;
                const fileHay = Array.isArray(e.fileTargets)
                  ? e.fileTargets.map((f) => `${f.name || ''} ${f.fullPath || ''} ${f.crudOp || ''}`).join(' ')
                  : '';
                const hay = `${e.title || ''} ${e.actorLabel || ''} ${e.cleanSubtitle || ''} ${e.fileChip || ''} ${e.fileFullPath || ''} ${e.crudOp || ''} ${fileHay} ${e.badge || ''}`.toLowerCase();
                return hay.includes(tlSearchNorm);
              });
              const tlSum = timelineData.summary || {};
              const tlGroupedSections = (() => {
                const sections = [];
                for (const ev of tlEntries) {
                  const key = ev.stageGroup || 'stage2';
                  const title = ev.stageTitle || 'Execution Stage';
                  const last = sections[sections.length - 1];
                  if (last && last.key === key) {
                    last.items.push(ev);
                  } else {
                    sections.push({ key, title, items: [ev] });
                  }
                }
                return sections;
              })();
              const formatTlOffset = (ms, ts) => {
                const n = Number(ms || 0);
                if (n > 0) {
                  return n < 1000 ? `+${Math.round(n)}ms` : `+${(n / 1000).toFixed(1)}s`;
                }
                if (ts) {
                  try {
                    const d = new Date(ts);
                    if (!Number.isNaN(d.getTime())) {
                      return d.toTimeString().slice(0, 8);
                    }
                  } catch {}
                }
                return '+0.0s';
              };

              const focusFailingTarget = () => {
                const failingNode = nodes.find((n) => n.status === 'error') || allNodes.find((n) => n.status === 'error') || allNodes.find((n) => n.id === 'block_eda_gates');
                if (failingNode) {
                  focusNodeAndOpen(failingNode.id, { openInspector: true });
                } else {
                  setInspectorOpen(true);
                }
              };

              return h(
                'section',
                { ref: pageRef, tabIndex: -1, className: 'rtl-wf-page', 'data-rtl-workflow-page': '1', 'data-rtl-view-mode': effectiveMode },

                // Band 1: Architectural Header with Session-Centric Picker + 3-Mode Switcher + Read-Only Mode Pills
                h(
                  'header',
                  { className: 'rtl-wf-topbar' },
                  h(
                    'div',
                    { className: 'rtl-wf-bar-left' },
                    IconBranchOutlineRegular
                      ? h('span', { className: 'rtl-wf-brand-icon', 'aria-hidden': 'true' }, h(IconBranchOutlineRegular, { size: 15 }))
                      : null,
                    h('h1', { className: 'rtl-wf-title' }, 'RTL Workflow'),
                    h('span', { className: 'rtl-wf-crumb-sep', 'aria-hidden': 'true' }, '/'),
                    h(
                      'div',
                      { ref: sessSelectRef, className: 'rtl-sess-select-wrap' },
                      sessTriggerWithHover,
                      wsMenuOpen
                        ? h(
                            'div',
                            { className: 'rtl-sess-popover', 'data-rtl-session-popover': '1', role: 'dialog', 'aria-label': 'Select session' },
                            h(
                              'div',
                              { className: 'rtl-sess-pop-head' },
                              h('input', {
                                type: 'text',
                                className: 'rtl-sess-search',
                                'data-rtl-session-search': '1',
                                placeholder: 'Search sessions, workspaces, or modules...',
                                value: wsQuery,
                                autoFocus: true,
                                onChange: (ev) => setWsQuery(ev.target.value),
                              }),
                              h(
                                'div',
                                { className: 'rtl-sess-filters' },
                                [
                                  { id: 'all', label: `All (${sessionItemsAll.length})` },
                                  { id: 'rtl', label: 'Has RTL' },
                                  { id: 'pass', label: 'PASS' },
                                  { id: 'fail', label: 'FAIL / Stopped' },
                                ].map((f) =>
                                  h(
                                    'button',
                                    {
                                      key: f.id,
                                      type: 'button',
                                      className: `rtl-sess-filter-btn ${sessFilter === f.id ? 'is-active' : ''}`,
                                      'data-rtl-session-filter': f.id,
                                      onClick: () => setSessFilter(f.id),
                                    },
                                    f.label
                                  )
                                )
                              )
                            ),
                            h(
                              'div',
                              { className: 'rtl-sess-list', 'data-rtl-session-list': '1' },
                              filteredSessions.length === 0
                                ? h('div', { className: 'rtl-insp-sec' }, h('div', { className: 'rtl-insp-row muted' }, 'No matching sessions.'))
                                : renderSessionRowsList()
                            )
                          )
                        : null
                    ),
                    h('span', { className: 'rtl-wf-vsep', 'aria-hidden': 'true' }),
                    typeof SegmentedControl === 'function'
                      ? h(SegmentedControl, {
                          id: 'rtl-wf-view-mode',
                          label: 'Workflow view mode',
                          className: 'rtl-wf-view-seg',
                          value: effectiveMode,
                          onChange: (nextMode) => setWfMode(nextMode),
                          options: [
                            { value: 'modules', label: 'Module DAG' },
                            { value: 'blueprint', label: 'Pipeline' },
                            { value: 'timeline', label: 'Timeline' },
                          ],
                        })
                      : h(
                          'div',
                          { id: 'rtl-wf-view-mode', className: 'rtl-wf-view-seg', style: { display: 'inline-flex', gap: '4px' } },
                          ['modules', 'blueprint', 'timeline'].map((m) =>
                            h(
                              'button',
                              {
                                key: m,
                                type: 'button',
                                className: `rtl-btn ${effectiveMode === m ? 'is-active' : ''}`,
                                onClick: () => setWfMode(m),
                              },
                              m === 'modules' ? 'Module DAG' : m === 'blueprint' ? 'Pipeline' : 'Timeline'
                            )
                          )
                        )
                  ),

                  h(
                    'div',
                    { className: 'rtl-wf-controls' },
                    wrapWithHoverCard(
                      h(
                        'span',
                        {
                          className: `rtl-wf-readonly-pill ${featureFlags.codeMode ? 'is-on' : 'is-off'}`,
                          'data-rtl-status-codemode': featureFlags.codeMode ? 'on' : 'off',
                        },
                        IconCodeOutlineRegular ? h('span', { className: 'rtl-wf-pill-icon' }, h(IconCodeOutlineRegular, { size: 13 })) : null,
                        h('span', null, `Code Mode: ${featureFlags.codeMode ? 'ON' : 'OFF'}`)
                      ),
                      codeModeHoverContent,
                      { openDelayMs: 260 }
                    ),
                    wrapWithHoverCard(
                      h(
                        'span',
                        {
                          className: `rtl-wf-readonly-pill ${featureFlags.decisionModel ? 'is-on' : 'is-off'}`,
                          'data-rtl-status-decision': featureFlags.decisionModel ? 'on' : 'off',
                        },
                        h('span', null, `Decision: ${decProviderShort}`)
                      ),
                      decisionHoverContent,
                      { openDelayMs: 260 }
                    ),
                    h('span', { className: 'rtl-wf-vsep', 'aria-hidden': 'true' }),
                    wrapTip(
                      'Replay packet flow',
                      h(
                        Button || 'button',
                        {
                          ...(Button ? { variant: 'ghost', size: 'sm', icon: IconRefreshOutlineRegular ? h(IconRefreshOutlineRegular, { size: 15 }) : undefined } : { type: 'button' }),
                          className: replayActive ? 'rtl-ghost-on' : undefined,
                          'data-rtl-replay-btn': '1',
                          onClick: triggerCascadeReplay,
                        },
                        replayActive ? 'Replaying' : 'Replay'
                      )
                    ),
                    wrapTip(
                      inspectorOpen ? 'Hide Inspector (Esc)' : 'Open Inspector & Telemetry',
                      h(
                        Button || 'button',
                        {
                          ...(Button ? { variant: 'ghost', size: 'sm', icon: IconCompareSplitOutlineRegular ? h(IconCompareSplitOutlineRegular, { size: 15 }) : undefined } : { type: 'button' }),
                          className: inspectorOpen ? 'rtl-ghost-on' : undefined,
                          'data-rtl-toggle-inspector': '1',
                          'aria-pressed': inspectorOpen,
                          onClick: () => setInspectorOpen((v) => !v),
                        },
                        'Inspector'
                      )
                    ),
                    wrapTip(
                      'Open selected session in Chat',
                      h(
                        Button || 'button',
                        {
                          ...(Button ? { variant: 'ghost', size: 'sm', icon: IconChevronLeftOutlineRegular ? h(IconChevronLeftOutlineRegular, { size: 15 }) : undefined } : { type: 'button' }),
                          'data-rtl-back-chat': '1',
                          onClick: openSelectedSessionInChat,
                        },
                        'Chat'
                      )
                    )
                  )
                ),

                // Band 1b: Unambiguous Session Identity & Verdict Context Strip
                h(
                  'div',
                  { className: 'rtl-session-identity', 'data-rtl-session-identity': '1' },
                  h(
                    'div',
                    { className: 'rtl-id-left' },
                    h('span', { className: 'rtl-id-label' }, 'Session:'),
                    wrapWithHoverCard(
                      h('span', { className: 'rtl-id-title', 'data-rtl-identity-title': '1' }, currentSessionItem.title),
                      renderSessionHoverBody(currentSessionItem, activeSessionVerdict),
                      { openDelayMs: 260, copyText: currentSessionItem.title }
                    ),
                    h(
                      'span',
                      { className: 'rtl-id-chip', title: currentSessionItem.isNoWorkspace ? 'No workspace' : currentSessionItem.cwd },
                      currentSessionItem.isNoWorkspace ? 'No workspace' : `Workspace: ${currentSessionItem.folderName}`
                    ),
                    activeSessionVerdict.topModule
                      ? h('span', { className: 'rtl-id-chip', title: `Top module: ${activeSessionVerdict.topModule}` }, `Top: ${activeSessionVerdict.topModule}`)
                      : null
                  ),
                  h(
                    'span',
                    {
                      className: `rtl-verdict-pill ${verdictToneCls(activeSessionVerdict.verdict)}`,
                      'data-rtl-verdict-pill': activeSessionVerdict.verdict,
                    },
                    typeof StateDot === 'function' ? h(StateDot, { state: activeSessionVerdict.dotState || 'idle' }) : null,
                    h('span', null, activeSessionVerdict.labelVi || activeSessionVerdict.shortBadge)
                  )
                ),

                // Multi-session shared workspace warning OR FAIL diagnostic banner
                activeSessionVerdict.sharedFromOtherSession
                  ? h(
                      'div',
                      { className: 'rtl-identity-callout is-shared', 'data-rtl-shared-warning': '1' },
                      h(
                        'span',
                        null,
                        `Chat session "${currentSessionItem.title}" has no RTL run. Workspace "${currentSessionItem.folderName}" holds results (${activeSessionVerdict.workspaceVerdict?.shortBadge || 'RTL'}) from another session.`
                      ),
                      h(
                        'div',
                        { className: 'rtl-identity-callout-actions' },
                        activeSessionVerdict.ownerSessionId && sessionItemsAll.some((s) => s.id === activeSessionVerdict.ownerSessionId)
                          ? h(
                              Button || 'button',
                              {
                                ...(Button ? { variant: 'outline', size: 'sm' } : { type: 'button', className: 'rtl-btn' }),
                                'data-rtl-switch-owner': '1',
                                onClick: () => {
                                  const owner = sessionItemsAll.find((s) => s.id === activeSessionVerdict.ownerSessionId);
                                  if (owner) selectWorkflowSession(owner);
                                },
                              },
                              'Open RTL Session'
                            )
                          : null,
                        h(
                          Button || 'button',
                          {
                            ...(Button ? { variant: 'ghost', size: 'sm' } : { type: 'button', className: 'rtl-btn' }),
                            onClick: openSelectedSessionInChat,
                          },
                          'Open Chat'
                        )
                      )
                    )
                  : activeSessionVerdict.verdict === 'fail'
                    ? h(
                        'div',
                        { className: 'rtl-identity-callout is-fail', 'data-rtl-fail-banner': '1' },
                        h('span', null, `Failure: ${activeSessionVerdict.reason || 'RTL modules did not pass all 3 verification gates.'}`),
                        h(
                          'div',
                          { className: 'rtl-identity-callout-actions' },
                          h(
                            Button || 'button',
                            {
                              ...(Button ? { variant: 'outline', size: 'sm' } : { type: 'button', className: 'rtl-btn' }),
                              'data-rtl-open-fail-node': '1',
                              onClick: focusFailingTarget,
                            },
                            'Inspect Error'
                          )
                        )
                      )
                    : null,

                // Band 2: Status Bar 1 (5-stage connected pipeline rail + Interactive LED Legend + Telemetry shortcut)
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
                                focusNodeAndOpen(st.targetNodeId, { openInspector: true });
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
                    { className: 'rtl-stage-right' },
                    wrapWithHoverCard(
                      h(
                        'span',
                        { className: 'rtl-legend-pill', 'data-rtl-status-legend': '1', tabIndex: 0 },
                        h('span', { className: 'rtl-legend-dot is-pass' }),
                        h('span', null, 'PASS'),
                        h('span', { className: 'rtl-legend-dot is-fail' }),
                        h('span', null, 'FAIL'),
                        h('span', { className: 'rtl-legend-dot is-run' }),
                        h('span', null, 'Running'),
                        h('span', { className: 'rtl-legend-dot is-idle' }),
                        h('span', null, 'Standby / No RTL')
                      ),
                      legendHoverContent,
                      { openDelayMs: 220 }
                    ),
                    wrapTip(
                      'Open System Telemetry',
                      h(
                        'button',
                        {
                          type: 'button',
                          className: `rtl-overall-bar-btn ${inspectorOpen && inspectorTab === 'telemetry' ? 'is-active' : ''}`,
                          'data-rtl-telemetry-btn': '1',
                          onClick: () => {
                            setInspectorTab('telemetry');
                            setInspectorOpen(true);
                          },
                        },
                        IconGaugeOutlineRegular ? h(IconGaugeOutlineRegular, { size: 13 }) : null,
                        h(
                          'span',
                          { className: 'rtl-overall-track' },
                          h('span', {
                            className: `rtl-overall-fill ${activeSessionVerdict.verdict === 'running' ? 'running' : ''}`,
                            style: { display: 'block', width: `${Math.min(100, Math.max(0, Number(pipeline.percent ?? 0)))}%` },
                          })
                        ),
                        h('span', { className: 'rtl-overall-pct' }, `${pipeline.percent ?? 0}%`)
                      )
                    )
                  )
                ),

                // Main Split: Redesigned Stage-Grouped Step-by-Step Timeline OR Interactive Canvas + Flat Inspector Drawer
                h(
                  'div',
                  { className: 'rtl-wf-body' },
                  effectiveMode === 'timeline'
                    ? h(
                        'div',
                        { className: 'rtl-tl-view', 'data-rtl-timeline-view': '1' },
                        h(
                          'div',
                          { className: 'rtl-tl-head' },
                          h(
                            'div',
                            { className: 'rtl-tl-kpis' },
                            h('div', { className: 'rtl-tl-kpi' }, h('span', { className: 'rtl-tl-kpi-k' }, 'Total Steps'), h('span', { className: 'rtl-tl-kpi-v' }, String(tlSum.totalEvents ?? tlEntriesAll.length))),
                            h('div', { className: 'rtl-tl-kpi' }, h('span', { className: 'rtl-tl-kpi-k' }, 'Tool Calls'), h('span', { className: 'rtl-tl-kpi-v' }, String(tlSum.toolCalls ?? 0))),
                            h('div', { className: 'rtl-tl-kpi' }, h('span', { className: 'rtl-tl-kpi-k' }, 'AI Decisions (D1–D4)'), h('span', { className: 'rtl-tl-kpi-v' }, String(tlSum.decisions ?? 0))),
                            h('div', { className: `rtl-tl-kpi ${Number(tlSum.errors || 0) > 0 ? 'is-alert' : ''}` }, h('span', { className: 'rtl-tl-kpi-k' }, 'Errors / Warnings'), h('span', { className: 'rtl-tl-kpi-v' }, String(tlSum.errors ?? 0))),
                            h('div', { className: 'rtl-tl-kpi' }, h('span', { className: 'rtl-tl-kpi-k' }, 'Slowest Step'), h('span', { className: 'rtl-tl-kpi-v' }, formatDurationShort(tlSum.maxStepDurationMs)))
                          )
                        ),
                        h(
                          'div',
                          { className: 'rtl-tl-toolbar' },
                          h('span', { className: 'rtl-tl-explainer' }, 'Chronological step-by-step log — bars show relative duration against the slowest step. Click any row to inspect details.'),
                          h(
                            'div',
                            { className: 'rtl-tl-tools-right' },
                            h('input', {
                              type: 'text',
                              className: 'rtl-tl-search',
                              'data-rtl-tl-search': '1',
                              placeholder: 'Filter by file, module, or tool...',
                              value: tlSearch,
                              onChange: (ev) => setTlSearch(ev.target.value),
                            }),
                            typeof SegmentedControl === 'function'
                              ? h(SegmentedControl, {
                                  id: 'rtl-tl-filter',
                                  label: 'Filter timeline events',
                                  value: tlFilter,
                                  onChange: setTlFilter,
                                  options: [
                                    { value: 'all', label: 'All' },
                                    { value: 'tool', label: 'Tools' },
                                    { value: 'decision', label: 'AI Decisions' },
                                    { value: 'error', label: 'Errors / Warns' },
                                  ],
                                })
                              : null
                          )
                        ),
                        h(
                          'div',
                          { className: 'rtl-tl-list' },
                          h(
                            'div',
                            { className: 'rtl-tl-colhead' },
                            h('span', null, 'Step · Time'),
                            h('span', null, 'Tool / Router'),
                            h('span', null, 'Action & Target File'),
                            h('span', { className: 'rtl-tl-col-dur' }, 'Duration'),
                            h('span', { style: { textAlign: 'right' } }, 'Result')
                          ),
                          h(
                            'div',
                            { className: 'rtl-tl-rows', 'data-rtl-tl-rows': '1' },
                            tlEntries.length === 0
                              ? h('div', { className: 'rtl-insp-sec' }, h('div', { className: 'rtl-insp-row muted' }, 'No execution steps match this filter. Switch to "All" or select a session with an RTL run.'))
                              : tlGroupedSections.map((sec, secIdx) =>
                                  h(
                                    React.Fragment,
                                    { key: `${sec.key}-${secIdx}` },
                                    h(
                                      'div',
                                      { className: 'rtl-tl-stage-hdr', 'data-rtl-tl-stage': sec.key },
                                      h('span', null, sec.title),
                                      h('span', { className: 'rtl-tl-stage-cnt' }, `${sec.items.length} ${sec.items.length === 1 ? 'step' : 'steps'}`)
                                    ),
                                    sec.items.map((ev) => {
                                      const isSel = selectedNode?.id === ev.targetNodeId && inspectorOpen;
                                      const badgeCls = ev.status === 'error' || ev.status === 'warning'
                                        ? 'is-error'
                                        : ev.kind === 'workflow'
                                          ? 'is-workflow'
                                          : ev.kind === 'decision'
                                            ? 'is-decision'
                                            : '';
                                      const durMs = Number(ev.durationMs || 0);
                                      const barPct = Number(ev.relDurationPct || 0);
                                      const barCls = ev.status === 'error'
                                        ? 'is-error'
                                        : ev.status === 'warning'
                                          ? 'is-warning'
                                          : durMs < 50
                                            ? 'is-fast'
                                            : '';
                                      const outBadge = ev.outcomeBadge || (ev.status === 'error' ? 'FAIL' : ev.status === 'warning' ? 'WARN' : 'PASS');
                                      const outCls = outBadge === 'FAIL' ? 'is-fail' : outBadge === 'WARN' ? 'is-warn' : outBadge === 'PASS' ? 'is-pass' : '';
                                      return h(
                                        'button',
                                        {
                                          key: ev.id,
                                          type: 'button',
                                          className: `rtl-tl-row ${isSel ? 'is-selected' : ''}`,
                                          'data-rtl-tl-row': ev.id,
                                          onClick: () => {
                                            if (ev.targetNodeId) {
                                              setSelectedNodeId(ev.targetNodeId);
                                              setInspectorTab('detail');
                                              setInspectorOpen(true);
                                            }
                                          },
                                        },
                                        h(
                                          'span',
                                          { className: 'rtl-tl-ts' },
                                          h('span', { className: 'rtl-tl-step-num' }, `#${ev.stepIndex || ''}`),
                                          formatTlOffset(ev.offsetMs, ev.ts)
                                        ),
                                        h('span', { className: `rtl-tl-badge ${badgeCls}`, title: `${ev.actorLabel || ev.badge} (${ev.badge || ev.kind})` }, ev.actorLabel || ev.badge || ev.kind),
                                        h(
                                          'div',
                                          { className: 'rtl-tl-copy' },
                                          h(
                                            'div',
                                            { className: 'rtl-tl-title-row' },
                                            h('span', { className: 'rtl-tl-title', title: ev.title }, ev.title),
                                            renderCrudFileChips(ev.fileTargets, ev.fileChip, ev.fileFullPath, ev.crudOp)
                                          ),
                                          ev.cleanSubtitle ? h('span', { className: 'rtl-tl-detail', title: ev.cleanSubtitle }, ev.cleanSubtitle) : null
                                        ),
                                        h(
                                          'div',
                                          { className: 'rtl-tl-dur-cell', title: durMs > 0 ? `Step duration: ${formatDurationShort(durMs)}` : 'Instant / untimed event' },
                                          h(
                                            'div',
                                            { className: 'rtl-tl-track' },
                                            barPct > 0
                                              ? h('div', {
                                                  className: `rtl-tl-bar ${barCls}`,
                                                  style: { width: `${barPct}%` },
                                                })
                                              : null
                                          ),
                                          h('span', { className: 'rtl-tl-dur' }, durMs > 0 ? formatDurationShort(durMs) : (ev.status === 'running' ? 'live' : 'instant'))
                                        ),
                                        h('span', { className: `rtl-tl-outcome ${outCls}` }, outBadge)
                                      );
                                    })
                                  )
                                )
                          )
                        )
                      )
                    : h(
                    'div',
                    {
                      ref: viewportRef,
                      className: `rtl-wf-canvas ${panning ? 'panning' : ''} ${spaceGrab && !panning ? 'space-grab' : ''}`,
                      'data-rtl-canvas-viewport': '1',
                      'data-pan-x': Math.round(view.x),
                      'data-pan-y': Math.round(view.y),
                      'data-zoom': Math.round(view.zoom * 1000) / 1000,
                      onPointerDown: onCanvasPointerDown,
                      onPointerMove: onCanvasPointerMove,
                      onPointerUp: endPan,
                      onPointerCancel: endPan,
                      onLostPointerCapture: endPan,
                      onPointerLeave: () => {
                        setHoveredNodeId(null);
                        setHoveredEdgeId(null);
                      },
                      onClickCapture: onCanvasClickCapture,
                      onClick: onCanvasClick,
                      onDoubleClick: onCanvasDoubleClick,
                    },
                    effectiveMode === 'modules' && !hasModuleDag
                      ? h(
                          'div',
                          { className: 'rtl-mod-empty', 'data-rtl-module-empty': '1' },
                          h(
                            'div',
                            { className: 'rtl-mod-empty-card' },
                            h(
                              'div',
                              { className: 'rtl-mod-empty-title' },
                              activeSessionVerdict.verdict === 'fail'
                                ? 'Pipeline failed before Module DAG'
                                : activeSessionVerdict.sharedFromOtherSession || activeSessionVerdict.verdict === 'idle'
                                  ? `No RTL run in "${currentSessionItem.title}" yet`
                                  : 'No Hardware Module DAG yet'
                            ),
                            h(
                              'div',
                              { className: 'rtl-mod-empty-desc' },
                              activeSessionVerdict.verdict === 'fail'
                                ? (activeSessionVerdict.reason || 'Error occurred during spec ingest or contract lock.')
                                : 'This session has not created .spec2rtl/plan.json yet. Return to Chat to start an RTL task, pick a completed session above, or inspect the 5-Zone Pipeline.'
                            ),
                            h(
                              'div',
                              { style: { display: 'inline-flex', gap: '8px', flexWrap: 'wrap', justifyContent: 'center' } },
                              h(
                                Button || 'button',
                                {
                                  ...(Button ? { variant: 'outline', size: 'sm' } : { type: 'button', className: 'rtl-btn' }),
                                  onClick: () => setWfMode('blueprint'),
                                },
                                'Open Pipeline'
                              ),
                              h(
                                Button || 'button',
                                {
                                  ...(Button ? { variant: 'outline', size: 'sm' } : { type: 'button', className: 'rtl-btn' }),
                                  onClick: () => setWfMode('timeline'),
                                },
                                'Open Timeline'
                              ),
                              h(
                                Button || 'button',
                                {
                                  ...(Button ? { variant: 'ghost', size: 'sm' } : { type: 'button', className: 'rtl-btn' }),
                                  onClick: openSelectedSessionInChat,
                                },
                                'Back to Chat'
                              )
                            )
                          )
                        )
                      : null,
                    h(
                      'div',
                      {
                        className: `rtl-wf-world lod-${lod} ${hasHover ? 'is-focus' : ''} ${animating ? 'is-animating' : ''}`,
                        'data-rtl-canvas-world': '1',
                        'data-rtl-lod': lod,
                        style: {
                          width: `${activeBounds.width || 1424}px`,
                          height: `${activeBounds.height || 548}px`,
                          transform: `translate(${renderTx}px, ${renderTy}px) scale(${view.zoom})`,
                        },
                      },
                      // Architectural / Wave Zones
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
                          width: activeBounds.width || 1424,
                          height: activeBounds.height || 548,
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
                                  focusNodeAndOpen(edge.to, { openInspector: true });
                                },
                                title: `${edge.packet?.badge || edge.label}\n${(edge.packet?.items || []).join('\n')}`,
                              },
                              h('span', null, text)
                            )
                          : null;
                      }),

                      // Fixed Architectural & Dynamic Module DAG Node Cards
                      nodes.map((node) => {
                        const isSelected = selectedNode?.id === node.id && inspectorOpen;
                        const statusCls = ['running', 'done', 'error', 'warning', 'standby'].includes(node.status) ? node.status : '';
                        const isModuleNode = node.kind === 'module';
                        const kindCls = node.kind === 'choice' ? 'is-choice' : node.kind === 'guard' ? 'is-guard' : isModuleNode ? 'is-module' : '';
                        const logoTone = (node.id === 'block_signoff' || node.id === 'mod_signoff') && node.status === 'done'
                          ? 'is-ink'
                          : node.status === 'running'
                            ? 'is-accent'
                            : '';
                        const isFocused = focusNodeIds.has(node.id);
                        const xrayLines = Array.isArray(node.xrayLines) ? node.xrayLines : [];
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
                              focusNodeAndOpen(node.id, { openInspector: true });
                            },
                            onKeyDown: (e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                focusNodeAndOpen(node.id, { openInspector: true });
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
                              h(
                                'div',
                                { style: { display: 'flex', alignItems: 'center', gap: '4px', minWidth: 0 } },
                                h('div', { className: 'rtl-wf-node-title' }, node.title),
                                node.isTop ? h('span', { className: 'rtl-mod-top-tag' }, 'TOP') : null
                              ),
                              h('div', { className: 'rtl-wf-node-sub' }, node.subtitle)
                            ),
                            h(StatusRing, { status: node.status })
                          ),
                          isModuleNode && node.checkpoints?.length
                            ? h(
                                'div',
                                { className: 'rtl-mod-gates' },
                                node.checkpoints.slice(0, 4).map((cp) => {
                                  const gCls = cp.ok ? 'ok' : cp.state === 'running' ? 'running' : cp.state === 'error' ? 'error' : '';
                                  return h('span', { key: cp.label, className: `rtl-mod-gate ${gCls}`, title: `${cp.label}: ${cp.ok ? 'PASS' : cp.state}` }, cp.label);
                                })
                              )
                            : null,
                          xrayLines.length > 0
                            ? h(
                                'div',
                                { className: 'rtl-node-xray', 'data-rtl-xray': node.id },
                                xrayLines.slice(0, 2).map((line, lIdx) => h('span', { key: lIdx, className: 'rtl-node-xray-line' }, line))
                              )
                            : null,
                          // Status Bar 2: Per-Block Metric & Architectural Gate Pips
                          h(
                            'div',
                            { className: 'rtl-wf-node-progress', 'data-rtl-node-progress': node.id },
                            h('span', { className: 'rtl-wf-node-foot' }, node.metricText || '-'),
                            !isModuleNode && node.checkpoints?.length
                              ? h(
                                  'div',
                                  { className: 'dg-pips' },
                                  node.checkpoints.slice(0, 4).map((cp) => {
                                    const pipCls = cp.ok ? 'ok' : cp.state === 'running' ? 'running' : cp.state === 'error' ? 'error' : '';
                                    return h('span', {
                                      key: cp.label,
                                      className: `dg-pip ${pipCls}`,
                                      title: `${cp.label}: ${cp.ok ? 'Pass' : cp.state}`,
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

                    // Unified DSH floating canvas control dock (ZoomControls + Play/Pause + Shortcuts)
                    h(
                      'div',
                      { className: 'rtl-canvas-dock', role: 'toolbar', 'aria-label': 'Canvas controls', 'data-rtl-canvas-dock': '1' },
                      wrapTip(
                        'Zoom out (-)',
                        h(
                          Button || 'button',
                          {
                            ...(Button ? { variant: 'ghost', size: 'sm' } : { type: 'button' }),
                            className: 'rtl-dock-icon-btn',
                            'aria-label': 'Zoom out',
                            disabled: view.zoom <= MIN_WF_ZOOM + 0.001,
                            onMouseDown: (e) => e.preventDefault(),
                            onClick: () => zoomBy((z) => z / 1.15, null, { smooth: true }),
                          },
                          h('svg', { width: 14, height: 14, viewBox: '0 0 16 16', 'aria-hidden': 'true' }, h('path', { d: 'M3 8h10', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' }))
                        ),
                        { side: 'top' }
                      ),
                      (() => {
                        const pctBtn = h(
                          Button || 'button',
                          {
                            ...(Button ? { variant: 'ghost', size: 'sm' } : { type: 'button' }),
                            className: 'rtl-dock-pct',
                            'data-rtl-zoom-reset': '1',
                            'aria-label': 'Zoom presets',
                            'aria-expanded': zoomMenuOpen,
                            onMouseDown: (e) => e.preventDefault(),
                            onClick: () => setZoomMenuOpen((v) => !v),
                          },
                          h('span', null, `${Math.round(view.zoom * 100)}%`),
                          IconChevronDownOutlineRegular ? h(IconChevronDownOutlineRegular, { size: 12 }) : null
                        );
                        if (typeof Menu === 'function') {
                          return h(Menu, {
                            open: zoomMenuOpen,
                            side: 'top',
                            align: 'start',
                            portal: true,
                            compact: true,
                            listClassName: 'rtl-dock-zoom-menu',
                            items: zoomMenuItems,
                            selectedId: selectedZoomPreset,
                            onClose: () => setZoomMenuOpen(false),
                            onSelect: (id) => {
                              setZoomMenuOpen(false);
                              if (id === 'fit') fitToViewport(true, true);
                              else zoomBy(Number(id), null, { smooth: true });
                            },
                            anchor: pctBtn,
                          });
                        }
                        return pctBtn;
                      })(),
                      wrapTip(
                        'Zoom in (+)',
                        h(
                          Button || 'button',
                          {
                            ...(Button ? { variant: 'ghost', size: 'sm' } : { type: 'button' }),
                            className: 'rtl-dock-icon-btn',
                            'aria-label': 'Zoom in',
                            disabled: view.zoom >= MAX_WF_ZOOM - 0.001,
                            onMouseDown: (e) => e.preventDefault(),
                            onClick: () => zoomBy((z) => z * 1.15, null, { smooth: true }),
                          },
                          IconPlusOutlineRegular ? h(IconPlusOutlineRegular, { size: 14 }) : '+'
                        ),
                        { side: 'top' }
                      ),
                      wrapTip(
                        'Fit to viewport (F)',
                        h(
                          Button || 'button',
                          {
                            ...(Button ? { variant: 'ghost', size: 'sm' } : { type: 'button' }),
                            className: 'rtl-dock-icon-btn',
                            'data-rtl-fit-btn': '1',
                            'aria-label': 'Fit to viewport',
                            onMouseDown: (e) => e.preventDefault(),
                            onClick: () => fitToViewport(true, true),
                          },
                          IconFullscreenOutlineRegular ? h(IconFullscreenOutlineRegular, { size: 14 }) : 'Fit'
                        ),
                        { side: 'top' }
                      ),
                      h('span', { className: 'rtl-dock-lod', 'data-rtl-dock-lod': lod, title: `Semantic Zoom LOD: ${lodLabel}` }, lodLabel),
                      h('span', { className: 'rtl-wf-vsep', 'aria-hidden': 'true' }),
                      wrapTip(
                        paused ? 'Resume packet flow' : 'Pause packet flow',
                        h(
                          Button || 'button',
                          {
                            ...(Button ? { variant: 'ghost', size: 'sm' } : { type: 'button' }),
                            className: `rtl-dock-icon-btn ${paused ? 'rtl-ghost-on' : ''}`,
                            'data-rtl-pause-btn': '1',
                            'aria-pressed': paused ? 'true' : 'false',
                            'aria-label': paused ? 'Resume packet flow' : 'Pause packet flow',
                            onMouseDown: (e) => e.preventDefault(),
                            onClick: (e) => {
                              e.stopPropagation();
                              setPaused((p) => !p);
                            },
                          },
                          paused
                            ? (IconPlayOutlineRegular ? h(IconPlayOutlineRegular, { size: 14 }) : '▶')
                            : (IconPauseOutlineRegular ? h(IconPauseOutlineRegular, { size: 14 }) : '❚❚')
                        ),
                        { side: 'top' }
                      ),
                      wrapTip(
                        'Scroll / Pinch: Zoom · Drag / 2-Finger: Pan · DblClick / F: Fit · +/-/0/1: Zoom',
                        h(
                          Button || 'button',
                          {
                            ...(Button ? { variant: 'ghost', size: 'sm' } : { type: 'button' }),
                            className: 'rtl-dock-icon-btn',
                            'data-rtl-canvas-hint': '1',
                            'aria-label': 'Canvas shortcuts',
                          },
                          IconInfoOutlineRegular ? h(IconInfoOutlineRegular, { size: 14 }) : '?'
                        ),
                        { side: 'top', openOnClick: true }
                      )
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
                            Button || 'button',
                            {
                              ...(Button ? { variant: 'ghost', size: 'sm' } : { type: 'button' }),
                              className: 'rtl-dock-icon-btn',
                              'aria-label': 'Close inspector',
                              onClick: () => setInspectorOpen(false),
                            },
                            IconCloseOutlineRegular ? h(IconCloseOutlineRegular, { size: 15 }) : '×'
                          )
                        ),

                        h(
                          'div',
                          { className: 'rtl-insp-tabs', 'data-rtl-insp-tabs': '1' },
                          typeof SegmentedControl === 'function'
                            ? h(SegmentedControl, {
                                id: 'rtl-insp-mode',
                                label: 'Inspector view',
                                className: 'rtl-insp-seg',
                                value: inspectorTab,
                                onChange: setInspectorTab,
                                options: [
                                  { value: 'detail', label: 'Block Detail' },
                                  { value: 'telemetry', label: 'System Telemetry' },
                                ],
                              })
                            : h(
                                React.Fragment,
                                null,
                                h('button', { type: 'button', 'data-rtl-insp-tab': 'detail', className: 'rtl-btn', onClick: () => setInspectorTab('detail') }, 'Block Detail'),
                                h('button', { type: 'button', 'data-rtl-insp-tab': 'telemetry', className: 'rtl-btn', onClick: () => setInspectorTab('telemetry') }, 'System Telemetry')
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
                                { ref: inspBodyRef, className: 'rtl-wf-insp-body', 'data-rtl-telemetry-body': '1' },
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
                              { ref: inspBodyRef, className: 'rtl-wf-insp-body' },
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
                                              h('span', null, tc.label || tc.tool),
                                              renderCrudFileChips(tc.fileTargets, '', '', tc.crudOp)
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
                                        ? 'Standby branch — activates only when D3 routes here.'
                                        : 'No Tool Calls or Events recorded for this node yet.'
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
                                              Button || 'button',
                                              {
                                                key: `up-${e.id}`,
                                                ...(Button ? { variant: 'outline', size: 'sm' } : { type: 'button', className: 'rtl-btn' }),
                                                onClick: () => focusNodeAndOpen(target.id, { openInspector: true }),
                                              },
                                              `← ${target.title}`
                                            )
                                          : null;
                                      }),
                                      downstreamEdges.map((e) => {
                                        const target = nodes.find((n) => n.id === e.to);
                                        return target
                                          ? h(
                                              Button || 'button',
                                              {
                                                key: `dn-${e.id}`,
                                                ...(Button ? { variant: 'outline', size: 'sm' } : { type: 'button', className: 'rtl-btn' }),
                                                onClick: () => focusNodeAndOpen(target.id, { openInspector: true }),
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
                                if ((selectedNode.id === 'block_top_synth' || selectedNode.id === 'block_signoff' || selectedNode.id === 'mod_signoff') && (q2 || ppa?.subfunctions?.length)) {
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

                // Status Bar 3: Quiet Monochrome Telemetry Bar (Stream status clearly separated from Verdict)
                h(
                  'footer',
                  { className: 'rtl-wf-status-bar', 'data-rtl-status-bar': '1' },
                  h(
                    'div',
                    { className: 'rtl-wf-status-left' },
                    h('span', { className: `rtl-sse-dot ${isLive ? '' : 'off'}`, title: isLive ? 'Live SSE stream connected to Studio host' : 'Reconnecting to Studio host...' }),
                    h('span', { style: { fontWeight: 500, color: 'var(--u-ink)', flex: 'none', whiteSpace: 'nowrap' } }, isLive ? 'Live SSE' : 'Reconnecting...'),
                    h('span', { className: 'rtl-status-msg', title: pipeline.activeAction || '' }, `· ${pipeline.activeAction || '-'} (${currentSessionItem.folderName})`)
                  ),
                  h(
                    'div',
                    { className: 'rtl-wf-status-right' },
                    `${sum.cellsTotal != null ? `${sum.cellsTotal} cells · ${sum.dffCount ?? 0} DFF${sum.logicDepth != null ? ` · LTP ${sum.logicDepth}` : ''}${sum.formalVerifiedCount ? ` · SAT ${sum.formalVerifiedCount}` : ''} · 0 latch  ·  ` : ''}${['verilator', 'iverilog', 'yosys'].map((t) => `${t}:${edaTools[t]?.available ? (edaTools[t]?.backend === 'wasm-yosys' ? 'wasm' : 'ok') : (edaTools.yosys?.backend === 'wasm-yosys' ? 'wasm' : 'off')}`).join('/')}${edaTools.quartus_map?.available ? ' · quartus:ok' : ''}  ·  ${snap?.lockIn?.decisionDriver || 'hybrid'}`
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
