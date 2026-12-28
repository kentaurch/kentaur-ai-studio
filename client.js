window.__ModuleLoader__.load({
  id: 'dsh-ai-studio',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const useState = React.useState
    const useEffect = React.useEffect
    const useRef = React.useRef
    const useCallback = React.useCallback

    var module = { exports: {} }
    var exports = module.exports

    const NS = 'dsh-ai-studio'
    const TAB_ID = 'dsh-ai-studio'
    const KIND = 'dsh-ai-studio'
    const PROTO = 'dsh-ai-studio/v1'
    const CLIENT_HEADER = 'x-dsh-ai-studio'
    const PREFIX = '/dsh-ai-studio'

    const EN = {
      tabTitle: 'DSH AI Studio',
      brandTitle: 'DSH AI Studio',
      brandVendor: 'Kentaur Soft Inc.',
      guideTitle: 'DSH AI Studio',
      guideDescription: 'By Kentaur Soft Inc. — Workspace-scoped live web/app preview, DOM element inspector, WYSIWYG live-overlay screenshot annotation, and runtime error handoff.',
      back: 'Back',
      forward: 'Forward',
      reload: 'Reload preview',
      go: 'Go',
      refreshTargets: 'Check workspace for apps again',
      checkAgain: 'Check again',
      modeBrowse: 'Browse',
      modePick: 'Inspect',
      modeAnnotate: 'Annotate',
      toolPen: 'Pen',
      toolRect: 'Box',
      toolArrow: 'Arrow',
      toolPin: 'Pin',
      toolText: 'Label',
      undo: 'Undo',
      clearDraw: 'Clear markup',
      exitAnnotate: 'Exit annotate',
      errorsTitle: 'Runtime errors',
      sendErrors: 'Send errors to chat',
      clearAll: 'Clear',
      sendToChat: 'Send to chat',
      sending: 'Capturing...',
      promptPlaceholder: 'Describe what should change (auto-attaches pinned elements and live annotated screenshot)...',
      composerDisabledPlaceholder: 'Connect an app to describe changes',
      composerAriaLabel: 'Describe changes for the connected app',
      calloutPlaceholder: 'Add note for this spot (Enter to save, Esc to cancel)',
      emptyTitle: 'No app running',
      emptyWorkspaceTitle: 'No app running in',
      localPortLabel: 'Local port',
      manualPortPlaceholder: '5173',
      connecting: 'Connecting…',
      candidatesTitle: 'Workspace app candidates found',
      candidatesHint: 'Heuristic title/port matches are never auto-opened. Confirm a candidate below to connect — or start the app and wait a few seconds.',
      noConfirmedTarget: 'Detected candidate app(s) — click to preview',
      readOnly: 'Read-only',
      readOnlyHint: 'Preview is read-only (GET/HEAD only). Set proxy.allowMutations: true to allow login forms and API writes.',
      openNewTab: 'Open in new tab',
      manualConnect: 'Connect',
      composerAttached: 'Attached to chat composer — review and press Enter to send.',
      composerCopied: 'Copied to clipboard — paste into the chat composer.',
      composerMissing: 'Open a chat session first so DSH AI Studio can attach to the composer.',
    }

    const VIEWPORTS = [
      { id: 'full', label: 'Full', title: 'Fit panel width', icon: 'maximize-2', width: 0, height: 0 },
      { id: 'desktop', label: '1440', title: 'Desktop 1440px', icon: 'monitor', width: 1440, height: 900 },
      { id: 'tablet', label: '1024', title: 'Tablet 1024px', icon: 'tablet', width: 1024, height: 768 },
      { id: 'mobile', label: '390', title: 'Mobile 390px', icon: 'smartphone', width: 390, height: 844 },
      { id: 'mobile-sm', label: '360', title: 'Mobile 360px', icon: 'smartphone', width: 360, height: 800, compact: true },
    ]

    const COLORS = [
      { hex: '#f43f5e', name: 'Rose' },
      { hex: '#f59e0b', name: 'Amber' },
      { hex: '#10b981', name: 'Emerald' },
      { hex: '#38bdf8', name: 'Sky' },
      { hex: '#f4f4f5', name: 'White' },
    ]

    /**
     * Verified Lucide SVG primitives (ISC license, sourced via Iconify / lucide).
     * Rendered strictly as inline SVG with uniform 1.75 stroke weight.
     */
    const ICONS = {
      'arrow-left': [['path', { d: 'm12 19-7-7 7-7' }], ['path', { d: 'M19 12H5' }]],
      'arrow-right': [['path', { d: 'M5 12h14' }], ['path', { d: 'm12 5 7 7-7 7' }]],
      'rotate-cw': [['path', { d: 'M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8' }], ['path', { d: 'M21 3v5h-5' }]],
      'external-link': [
        ['path', { d: 'M15 3h6v6' }],
        ['path', { d: 'M10 14 21 3' }],
        ['path', { d: 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6' }],
      ],
      lock: [
        ['rect', { width: '18', height: '11', x: '3', y: '11', rx: '2', ry: '2' }],
        ['path', { d: 'M7 11V7a5 5 0 0 1 10 0v4' }],
      ],
      'refresh-cw': [
        ['path', { d: 'M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8' }],
        ['path', { d: 'M21 3v5h-5' }],
        ['path', { d: 'M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16' }],
        ['path', { d: 'M8 16H3v5' }],
      ],
      globe: [
        ['circle', { cx: '12', cy: '12', r: '10' }],
        ['path', { d: 'M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20' }],
        ['path', { d: 'M2 12h20' }],
      ],
      'folder-code': [
        ['path', { d: 'M10 10.5 8 13l2 2.5' }],
        ['path', { d: 'm14 10.5 2 2.5-2 2.5' }],
        ['path', { d: 'M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2z' }],
      ],
      'corner-down-left': [['polyline', { points: '9 10 4 15 9 20' }], ['path', { d: 'M20 4v7a4 4 0 0 1-4 4H4' }]],
      'maximize-2': [
        ['polyline', { points: '15 3 21 3 21 9' }],
        ['polyline', { points: '9 21 3 21 3 15' }],
        ['line', { x1: '21', x2: '14', y1: '3', y2: '10' }],
        ['line', { x1: '3', x2: '10', y1: '21', y2: '14' }],
      ],
      monitor: [
        ['rect', { width: '20', height: '14', x: '2', y: '3', rx: '2' }],
        ['line', { x1: '8', x2: '16', y1: '21', y2: '21' }],
        ['line', { x1: '12', x2: '12', y1: '17', y2: '21' }],
      ],
      tablet: [
        ['rect', { width: '16', height: '20', x: '4', y: '2', rx: '2', ry: '2' }],
        ['line', { x1: '12', x2: '12.01', y1: '18', y2: '18' }],
      ],
      smartphone: [
        ['rect', { width: '14', height: '20', x: '5', y: '2', rx: '2', ry: '2' }],
        ['path', { d: 'M12 18h.01' }],
      ],
      'triangle-alert': [
        ['path', { d: 'm21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3' }],
        ['path', { d: 'M12 9v4' }],
        ['path', { d: 'M12 17h.01' }],
      ],
      'mouse-pointer-2': [
        ['path', { d: 'M4.037 4.688a.495.495 0 0 1 .651-.651l16 6.5a.5.5 0 0 1-.063.947l-6.124 1.58a2 2 0 0 0-1.438 1.435l-1.579 6.126a.5.5 0 0 1-.947.063z' }],
      ],
      crosshair: [
        ['circle', { cx: '12', cy: '12', r: '10' }],
        ['line', { x1: '22', x2: '18', y1: '12', y2: '12' }],
        ['line', { x1: '6', x2: '2', y1: '12', y2: '12' }],
        ['line', { x1: '12', x2: '12', y1: '6', y2: '2' }],
        ['line', { x1: '12', x2: '12', y1: '22', y2: '18' }],
      ],
      'pen-tool': [
        ['path', { d: 'M15.707 21.293a1 1 0 0 1-1.414 0l-1.586-1.586a1 1 0 0 1 0-1.414l5.586-5.586a1 1 0 0 1 1.414 0l1.586 1.586a1 1 0 0 1 0 1.414z' }],
        ['path', { d: 'm18 13-1.375-6.874a1 1 0 0 0-.746-.776L3.235 2.028a1 1 0 0 0-1.207 1.207L5.35 15.879a1 1 0 0 0 .776.746L13 18' }],
        ['path', { d: 'm2.3 2.3 7.286 7.286' }],
        ['circle', { cx: '11', cy: '11', r: '2' }],
      ],
      pencil: [
        ['path', { d: 'M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z' }],
        ['path', { d: 'm15 5 4 4' }],
      ],
      square: [['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2' }]],
      'move-up-right': [['path', { d: 'M13 5H19V11' }], ['path', { d: 'M19 5L5 19' }]],
      'map-pin': [
        ['path', { d: 'M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0' }],
        ['circle', { cx: '12', cy: '10', r: '3' }],
      ],
      type: [
        ['polyline', { points: '4 7 4 4 20 4 20 7' }],
        ['line', { x1: '9', x2: '15', y1: '20', y2: '20' }],
        ['line', { x1: '12', x2: '12', y1: '4', y2: '20' }],
      ],
      'undo-2': [
        ['path', { d: 'M9 14 4 9l5-5' }],
        ['path', { d: 'M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11' }],
      ],
      'trash-2': [
        ['path', { d: 'M3 6h18' }],
        ['path', { d: 'M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6' }],
        ['path', { d: 'M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2' }],
        ['line', { x1: '10', x2: '10', y1: '11', y2: '17' }],
        ['line', { x1: '14', x2: '14', y1: '11', y2: '17' }],
      ],
      x: [['path', { d: 'M18 6 6 18' }], ['path', { d: 'm6 6 12 12' }]],
      eraser: [
        ['path', { d: 'm7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21' }],
        ['path', { d: 'M22 21H7' }],
        ['path', { d: 'm5 11 9 9' }],
      ],
      send: [
        ['path', { d: 'M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z' }],
        ['path', { d: 'm21.854 2.147-10.94 10.939' }],
      ],
      check: [['path', { d: 'M20 6 9 17l-5-5' }]],
      plug: [
        ['path', { d: 'M12 22v-5' }],
        ['path', { d: 'M9 8V2' }],
        ['path', { d: 'M15 8V2' }],
        ['path', { d: 'M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z' }],
      ],
    }

    function Icon(name, size) {
      var nodes = ICONS[name] || ICONS.globe
      var px = size || 15
      return h(
        'svg',
        {
          viewBox: '0 0 24 24',
          width: px,
          height: px,
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.75,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': 'true',
          style: { flexShrink: 0, display: 'block' },
        },
        nodes.map(function (entry, idx) {
          return h(entry[0], Object.assign({ key: idx }, entry[1]))
        }),
      )
    }

    /**
     * DSH AI Studio Smart Smiling Whale SVG Logo (matches icon.svg).
     * Explicit high-contrast colors (zero currentColor) for crisp rendering across dark & light surfaces.
     */
    function WhaleLogo(props) {
      var px = (props && props.size) || 20
      return h(
        'svg',
        {
          xmlns: 'http://www.w3.org/2000/svg',
          viewBox: '0 0 64 64',
          width: px,
          height: px,
          role: 'img',
          'aria-label': 'DSH AI Studio by Kentaur Soft Inc.',
          style: { flexShrink: 0, display: 'block' },
        },
        h('rect', { x: '2', y: '2', width: '60', height: '60', rx: '14', fill: '#141620', stroke: '#32374A', strokeWidth: '1.8' }),
        h('path', { d: 'M27 8.5 L28.2 11.3 L31 12.5 L28.2 13.7 L27 16.5 L25.8 13.7 L23 12.5 L25.8 11.3 Z', fill: '#7DD3FC' }),
        h('circle', { cx: '34.5', cy: '11', r: '1.4', fill: '#93C5FD' }),
        h('path', { d: 'M12.5 34.5 C12.5 23 20.5 16.5 31 16.5 C40.5 16.5 46.5 22.5 46.5 31.5 C46.5 39.8 40.5 46 30.5 46 C22 46 16.8 43.2 13.5 39.5 C11 40.8 8.5 40 7.2 37.8 C8.8 36.8 10 35.4 10.6 33.8 C8.6 32.8 7.5 31 7.8 29 C10.4 29.5 12 31.5 12.5 34.5 Z', fill: '#4D6BFE' }),
        h('path', { d: 'M18.5 39.2 C22.5 43 29.5 44.5 36.8 42.8 C39.5 41.2 41.8 39.4 42.8 37 C37 39.2 26 39.6 18.5 39.2 Z', fill: '#DBEAFE', opacity: '0.92' }),
        h('rect', { x: '20.5', y: '24.5', width: '9.8', height: '7.6', rx: '3.4', fill: '#E0F2FE', stroke: '#0B0D14', strokeWidth: '2.2' }),
        h('rect', { x: '33.2', y: '24.5', width: '9.8', height: '7.6', rx: '3.4', fill: '#E0F2FE', stroke: '#0B0D14', strokeWidth: '2.2' }),
        h('path', { d: 'M30.3 28.2 H33.2', stroke: '#0B0D14', strokeWidth: '2.2', strokeLinecap: 'round' }),
        h('path', { d: 'M17.2 27.6 L20.5 28', stroke: '#0B0D14', strokeWidth: '1.9', strokeLinecap: 'round' }),
        h('circle', { cx: '26.1', cy: '28.3', r: '1.7', fill: '#0B0D14' }),
        h('circle', { cx: '38.8', cy: '28.3', r: '1.7', fill: '#0B0D14' }),
        h('circle', { cx: '26.7', cy: '27.6', r: '0.6', fill: '#FFFFFF' }),
        h('circle', { cx: '39.4', cy: '27.6', r: '0.6', fill: '#FFFFFF' }),
        h('path', { d: 'M25.5 35.6 Q31.8 39.8 37.8 35.4', fill: 'none', stroke: '#0B0D14', strokeWidth: '2.2', strokeLinecap: 'round' }),
        h('path', { d: 'M35.5 41.5 C38 45.2 42.2 46.8 45.2 45.4 C45.8 43.2 44 40.6 40.5 39.8 Z', fill: '#4D6BFE', stroke: '#0B0D14', strokeWidth: '1.2', strokeLinejoin: 'round' }),
        h('line', { x1: '51.2', y1: '45.2', x2: '57.2', y2: '51.2', stroke: '#D4D4D8', strokeWidth: '3.6', strokeLinecap: 'round' }),
        h('circle', { cx: '46.8', cy: '40.8', r: '7.4', fill: '#38BDF8', fillOpacity: '0.45', stroke: '#F4F4F5', strokeWidth: '2.4' }),
        h('path', { d: 'M43.4 37.8 A4.8 4.8 0 0 1 48.8 36.8', fill: 'none', stroke: '#FFFFFF', strokeWidth: '1.5', strokeLinecap: 'round' }),
      )
    }

    function StudioGuideIcon() {
      return h(WhaleLogo, { size: 22 })
    }

    const STYLES = [
      '.dshas-root{--dshas-bg:#0a0a0a;--dshas-panel:#141414;--dshas-surface:#1c1c1e;--dshas-border:#27272a;--dshas-border-strong:#71717a;--dshas-text:#f4f4f5;--dshas-text-2:#c4c4cc;--dshas-muted:#a1a1aa;--dshas-placeholder:#9a9aa5;--dshas-danger:#fda4af;--dshas-ok:#34d399;--dshas-warn:#fcd34d;display:flex;flex-direction:column;height:100%;width:100%;background:var(--dshas-bg);color:var(--dshas-text);font:13px/1.4 ui-sans-serif,system-ui,-apple-system,Segoe UI,sans-serif;overflow:hidden;user-select:none;box-sizing:border-box;container-type:inline-size;container-name:dshas}',
      '.dshas-root *,.dshas-root *::before,.dshas-root *::after{box-sizing:border-box}',
      '.dshas-root button:focus-visible,.dshas-root input:focus-visible,.dshas-root select:focus-visible,.dshas-root textarea:focus-visible{outline:2px solid #a1a1aa;outline-offset:2px}',
      '.dshas-topbar{display:flex;align-items:center;gap:6px;padding:7px 10px;background:var(--dshas-panel);border-bottom:1px solid var(--dshas-border);min-height:44px;flex-wrap:nowrap;overflow:visible}',
      '.dshas-brand{display:inline-flex;align-items:center;justify-content:center;width:32px;height:32px;padding:0;border-radius:8px;background:#181a22;border:1px solid var(--dshas-border);flex-shrink:0}',
      '.dshas-group{display:inline-flex;align-items:center;gap:2px;background:var(--dshas-surface);border:1px solid var(--dshas-border);border-radius:7px;padding:2px;flex-shrink:0}',
      '.dshas-ibtn{display:inline-flex;align-items:center;justify-content:center;gap:5px;height:28px;min-width:28px;padding:0 7px;background:transparent;color:var(--dshas-muted);border:1px solid transparent;border-radius:5px;font:12px/1 inherit;cursor:pointer;transition:background 120ms,color 120ms,border-color 120ms;white-space:nowrap}',
      '.dshas-ibtn:hover:not(:disabled){background:#242428;color:var(--dshas-text)}',
      '.dshas-ibtn:disabled{opacity:0.45;cursor:not-allowed}',
      '.dshas-ibtn-active{background:#2a2a2f;color:var(--dshas-text);border-color:var(--dshas-border-strong);font-weight:600}',
      '.dshas-ibtn-active:hover:not(:disabled){background:#303036;color:var(--dshas-text)}',
      '.dshas-vpbtn-active{background:#2a2a2f;color:var(--dshas-text);border-color:var(--dshas-border-strong);font-weight:600}',
      '.dshas-vpbtn-active:hover:not(:disabled){background:#303036;color:var(--dshas-text)}',
      '.dshas-vp-select{display:none;height:32px;min-width:88px;max-width:132px;background:var(--dshas-surface);color:var(--dshas-text);border:1px solid var(--dshas-border-strong);border-radius:7px;padding:0 8px;font:12px/1.2 inherit;cursor:pointer;flex-shrink:0}',
      '.dshas-vp-select:disabled{opacity:0.45;cursor:not-allowed}',
      '.dshas-vp-select option{background:var(--dshas-panel);color:var(--dshas-text)}',
      '.dshas-address{display:flex;align-items:center;gap:6px;flex:1;min-width:0;height:32px;background:var(--dshas-surface);border:1px solid var(--dshas-border-strong);border-radius:7px;padding:0 4px 0 8px;transition:border-color 120ms}',
      '.dshas-address:focus-within{border-color:#d4d4d8}',
      '.dshas-dot{width:7px;height:7px;border-radius:999px;background:var(--dshas-ok);flex-shrink:0}',
      '.dshas-dot-idle{background:#71717a}',
      '.dshas-select{background:transparent;color:var(--dshas-text);border:0;outline:none;font:12px/1.2 inherit;font-weight:500;max-width:205px;min-width:0;cursor:pointer;padding:2px 4px 2px 0}',
      '.dshas-select option{background:var(--dshas-panel);color:var(--dshas-text)}',
      '.dshas-vsep{width:1px;height:16px;background:var(--dshas-border);flex-shrink:0}',
      '.dshas-path{flex:1;min-width:40px;background:transparent;color:#e4e4e7;border:0;outline:none;font:12px/1.2 ui-monospace,SFMono-Regular,Menlo,monospace;user-select:text}',
      '.dshas-path::placeholder{color:var(--dshas-placeholder)}',
      '.dshas-errbtn{display:inline-flex;align-items:center;gap:5px;height:32px;padding:0 9px;background:var(--dshas-surface);color:var(--dshas-muted);border:1px solid var(--dshas-border);border-radius:7px;font:12px/1 inherit;cursor:pointer;flex-shrink:0}',
      '.dshas-errbtn:hover{background:#242428;color:var(--dshas-text)}',
      '.dshas-errbtn-has{border-color:rgba(244,63,94,0.45);background:rgba(244,63,94,0.12);color:var(--dshas-danger)}',
      '.dshas-errbtn-has:hover{background:rgba(244,63,94,0.20)}',
      '.dshas-ro-badge{display:inline-flex;align-items:center;gap:4px;height:26px;padding:0 8px;border-radius:999px;background:rgba(245,158,11,0.12);border:1px solid rgba(245,158,11,0.4);color:var(--dshas-warn);font-size:10.5px;font-weight:600;white-space:nowrap;flex-shrink:0}',
      '.dshas-stage{position:relative;flex:1;min-height:180px;background:var(--dshas-bg);overflow:auto;display:flex;justify-content:center;align-items:flex-start;padding:24px 24px 64px}',
      '.dshas-stage-empty{align-items:center;padding:24px}',
      '.dshas-stage-full{padding:0}',
      '.dshas-frame-wrap{position:relative;background:var(--dshas-bg);border:1px solid var(--dshas-border);border-radius:8px;overflow:hidden;box-shadow:0 12px 32px rgba(0,0,0,0.55);flex-shrink:0}',
      '.dshas-frame-wrap-full{width:100%;height:100%;border:0;border-radius:0;box-shadow:none}',
      '.dshas-iframe{display:block;border:0;width:100%;height:100%;background:var(--dshas-bg)}',
      '.dshas-overlay{position:absolute;inset:0;width:100%;height:100%;z-index:20;cursor:crosshair;touch-action:none}',
      '.dshas-popover{position:absolute;z-index:35;display:flex;align-items:center;gap:4px;padding:4px;background:var(--dshas-panel);border:1px solid #3f3f46;border-radius:8px;box-shadow:0 12px 28px rgba(0,0,0,0.65);min-width:230px;max-width:300px}',
      '.dshas-popover input{flex:1;min-width:140px;height:26px;background:var(--dshas-surface);color:var(--dshas-text);border:1px solid var(--dshas-border-strong);border-radius:5px;padding:0 8px;font:12px/1.2 inherit;outline:none;user-select:text}',
      '.dshas-pill-wrap{position:absolute;left:50%;bottom:14px;transform:translateX(-50%);z-index:30;display:flex;align-items:center;gap:4px;padding:4px 6px;background:rgba(20,20,20,0.94);border:1px solid var(--dshas-border);border-radius:999px;max-width:calc(100% - 20px);overflow-x:auto}',
      '.dshas-pill-wrap::-webkit-scrollbar{height:0}',
      '.dshas-pill-btn{display:inline-flex;align-items:center;gap:5px;height:30px;padding:0 10px;background:transparent;color:var(--dshas-muted);border:0;border-radius:999px;font:12px/1 inherit;font-weight:500;cursor:pointer;white-space:nowrap;transition:background 120ms,color 120ms}',
      '.dshas-pill-btn:hover:not(:disabled){background:#242428;color:var(--dshas-text)}',
      '.dshas-pill-btn:disabled{opacity:0.45;cursor:not-allowed}',
      '.dshas-pill-btn-active{background:#2a2a2f;color:var(--dshas-text);font-weight:600}',
      '.dshas-pill-btn-active:hover:not(:disabled){background:#303036;color:var(--dshas-text)}',
      '.dshas-pill-icon{width:30px;padding:0;justify-content:center}',
      '.dshas-swatch{width:16px;height:16px;border-radius:999px;border:2px solid var(--dshas-border);cursor:pointer;padding:0;flex-shrink:0;transition:transform 100ms,border-color 100ms}',
      '.dshas-swatch-active{border-color:var(--dshas-text);transform:scale(1.16)}',
      '.dshas-dock{background:var(--dshas-panel);border-top:1px solid var(--dshas-border);padding:10px;display:flex;flex-direction:column;gap:8px;max-height:38%;overflow:auto}',
      '.dshas-dock-error{background:rgba(244,63,94,0.10);border:1px solid rgba(244,63,94,0.35);border-radius:8px;padding:8px 10px;color:var(--dshas-danger);font-size:12px;line-height:1.45;overflow-wrap:anywhere}',
      '.dshas-chips{display:flex;flex-wrap:wrap;gap:5px}',
      '.dshas-chip{display:inline-flex;align-items:center;gap:6px;height:24px;background:var(--dshas-surface);border:1px solid var(--dshas-border);border-radius:6px;padding:0 6px 0 8px;font-size:11.5px;color:#e4e4e7;max-width:260px}',
      '.dshas-chip-lbl{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-family:ui-monospace,SFMono-Regular,Menlo,monospace}',
      '.dshas-chip-x{display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;background:transparent;border:0;color:var(--dshas-muted);cursor:pointer;border-radius:4px;padding:0}',
      '.dshas-chip-x:hover{background:#242428;color:var(--dshas-text)}',
      '.dshas-composer{display:flex;align-items:flex-end;gap:8px}',
      '.dshas-textarea{flex:1;min-width:0;background:var(--dshas-surface);color:var(--dshas-text);border:1px solid var(--dshas-border-strong);border-radius:8px;padding:8px 10px;font:13px/1.4 inherit;resize:vertical;min-height:40px;max-height:110px;outline:none;box-sizing:border-box;user-select:text}',
      '.dshas-textarea::placeholder{color:var(--dshas-placeholder);opacity:1}',
      '.dshas-textarea:disabled{background:#171719;color:#8f8f99;border-color:var(--dshas-border-strong);cursor:not-allowed;resize:none}',
      '.dshas-textarea:disabled::placeholder{color:var(--dshas-placeholder);opacity:1}',
      '.dshas-action-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:36px;padding:0 12px;background:var(--dshas-surface);color:#e4e4e7;border:1px solid #3f3f46;border-radius:8px;font:12.5px/1 inherit;font-weight:500;cursor:pointer;white-space:nowrap}',
      '.dshas-action-btn:hover:not(:disabled){background:#242428;border-color:var(--dshas-border-strong)}',
      '.dshas-action-btn:disabled{background:#171719;color:#8f8f99;border-color:var(--dshas-border);cursor:not-allowed}',
      '.dshas-action-primary{background:var(--dshas-text);color:#0a0a0a;border-color:var(--dshas-text);font-weight:600}',
      '.dshas-action-primary:hover:not(:disabled){background:#e4e4e7;border-color:#e4e4e7}',
      '.dshas-action-primary:disabled{background:var(--dshas-surface);color:#8f8f99;border-color:var(--dshas-border)}',
      '.dshas-status-ok{color:var(--dshas-ok)}',
      '.dshas-status-err{color:var(--dshas-danger)}',
      '.dshas-err-drawer{background:var(--dshas-surface);border:1px solid rgba(244,63,94,0.35);border-radius:8px;padding:8px 10px;display:flex;flex-direction:column;gap:6px;max-height:125px;overflow:auto}',
      '.dshas-err-row{font:11.5px/1.4 ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--dshas-danger);word-break:break-word}',
      '.dshas-sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}',
      '.dshas-empty{margin:auto;width:100%;max-width:560px;padding:32px;background:var(--dshas-panel);border:1px solid var(--dshas-border);border-radius:12px;display:flex;flex-direction:column;align-items:stretch;gap:24px;text-align:left}',
      '.dshas-empty-title{font-size:16px;line-height:1.35;font-weight:600;color:var(--dshas-text);margin:0;text-align:center;overflow-wrap:anywhere}',
      '.dshas-port-form{display:flex;flex-direction:column;gap:8px;width:100%;max-width:360px;margin:0 auto}',
      '.dshas-label{display:block;margin:0;font-size:12px;line-height:1.35;font-weight:600;color:#d4d4d8}',
      '.dshas-port-row{display:flex;align-items:center;gap:8px}',
      '.dshas-input{flex:1;min-width:0;width:100%;height:36px;background:var(--dshas-surface);color:var(--dshas-text);border:1px solid var(--dshas-border-strong);border-radius:8px;padding:0 10px;font:13px/1 ui-monospace,SFMono-Regular,Menlo,monospace;outline:none;user-select:text}',
      '.dshas-input::placeholder{color:var(--dshas-placeholder);opacity:1}',
      '.dshas-input:focus-visible{border-color:#d4d4d8}',
      '.dshas-input[aria-invalid="true"]{border-color:var(--dshas-danger)}',
      '.dshas-input:disabled{background:#171719;color:#8f8f99;border-color:var(--dshas-border-strong);cursor:not-allowed}',
      '.dshas-field-error{margin:0;font-size:12px;line-height:1.45;color:var(--dshas-danger);overflow-wrap:anywhere}',
      '.dshas-steps{list-style:none;margin:0 auto;padding:0;display:flex;flex-direction:column;gap:8px;width:100%;max-width:360px;font-size:13px;line-height:1.5;color:#d4d4d8;text-align:left}',
      '.dshas-steps li{margin:0;padding:0;overflow-wrap:anywhere}',
      '.dshas-steps code{font:12px/1.4 ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--dshas-text);background:var(--dshas-surface);border:1px solid #3f3f46;border-radius:4px;padding:1px 5px}',
      '.dshas-empty-actions{display:flex;justify-content:center}',
      '.dshas-link-btn{display:inline-flex;align-items:center;justify-content:center;min-height:32px;padding:6px 10px;background:transparent;border:1px solid transparent;border-radius:6px;color:var(--dshas-muted);font:12.5px/1.2 inherit;font-weight:500;cursor:pointer}',
      '.dshas-link-btn:hover:not(:disabled){background:var(--dshas-surface);color:var(--dshas-text)}',
      '.dshas-link-btn:disabled{color:#8f8f99;background:transparent;cursor:not-allowed}',
      '.dshas-candidates{display:flex;flex-direction:column;gap:8px;width:100%;max-width:360px;margin:0 auto}',
      '.dshas-candidates .dshas-action-btn{justify-content:flex-start;width:100%;height:auto;min-height:36px;padding:8px 10px;white-space:normal;text-align:left;overflow:hidden;text-overflow:ellipsis}',
      '@container dshas (max-width: 640px){',
      '  .dshas-topbar{gap:4px;padding:6px 8px}',
      '  .dshas-brand{width:28px;height:28px}',
      '  .dshas-address{min-width:0;height:30px}',
      '  .dshas-vp-group{display:none}',
      '  .dshas-vp-select{display:block}',
      '  .dshas-stage{padding:16px 12px 56px}',
      '  .dshas-stage-empty{padding:16px 12px}',
      '  .dshas-empty{padding:20px;gap:24px}',
      '  .dshas-port-row{flex-direction:column;align-items:stretch}',
      '  .dshas-port-row .dshas-input{flex:none;height:36px;width:100%}',
      '  .dshas-port-row .dshas-action-btn{width:100%}',
      '  .dshas-candidates{max-width:100%}',
      '  .dshas-dock{padding:8px}',
      '}',
      '@container dshas (max-width: 460px){',
      '  .dshas-topbar{flex-wrap:wrap;row-gap:6px}',
      '  .dshas-address{order:10;flex:1 0 100%;width:100%;min-width:0}',
      '  .dshas-select{max-width:55%}',
      '  .dshas-ibtn{padding:0 6px}',
      '  .dshas-ro-badge{padding:0 6px;font-size:10px}',
      '  .dshas-composer{gap:6px}',
      '  .dshas-textarea{padding:7px 8px}',
      '  .dshas-action-btn{padding:0 10px}',
      '}',
    ].join('\n')

    function findComposerEditor() {
      var nodes = document.querySelectorAll(
        '[data-composer-input], [data-lexical-editor="true"], [contenteditable="true"], textarea',
      )
      var best = null
      var bestScore = -1
      for (var i = 0; i < nodes.length; i += 1) {
        var node = nodes[i]
        if (node.closest && node.closest('.dshas-root')) continue
        var rect = node.getBoundingClientRect()
        if (rect.width < 40 || rect.height < 16) continue
        var score = 1
        if (node.hasAttribute('data-composer-input')) score += 10
        if (node.getAttribute('data-lexical-editor') === 'true') score += 6
        if (node.getAttribute('contenteditable') === 'true') score += 3
        if (score > bestScore) {
          bestScore = score
          best = node
        }
      }
      return best
    }

    function dispatchPasteFile(editor, file) {
      try {
        editor.focus()
        var dt = new DataTransfer()
        dt.items.add(file)
        var evt
        try {
          evt = new ClipboardEvent('paste', {
            bubbles: true,
            cancelable: true,
            composed: true,
            clipboardData: dt,
          })
        } catch (_) {
          evt = new Event('paste', { bubbles: true, cancelable: true, composed: true })
          Object.defineProperty(evt, 'clipboardData', { value: dt })
        }
        editor.dispatchEvent(evt)
        return true
      } catch (_) {
        return false
      }
    }

    function insertTextIntoComposer(editor, text) {
      if (!editor || !text) return false
      try {
        editor.focus()
        if (editor.tagName === 'TEXTAREA' || editor.tagName === 'INPUT') {
          var next = editor.value ? editor.value + '\n\n' + text : text
          var setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')
          if (setter && setter.set) setter.set.call(editor, next)
          else editor.value = next
          editor.dispatchEvent(new Event('input', { bubbles: true }))
          return true
        }
        var dt = new DataTransfer()
        dt.setData('text/plain', text)
        var evt
        try {
          evt = new ClipboardEvent('paste', {
            bubbles: true,
            cancelable: true,
            composed: true,
            clipboardData: dt,
          })
        } catch (_) {
          evt = new Event('paste', { bubbles: true, cancelable: true, composed: true })
          Object.defineProperty(evt, 'clipboardData', { value: dt })
        }
        editor.dispatchEvent(evt)
        return true
      } catch (_) {
        return false
      }
    }

    function buildTargetIframeSrc(target, rawPath) {
      if (!target) return ''
      var clean = rawPath && rawPath.startsWith('/') ? rawPath : '/' + (rawPath || '')
      var sep = clean.indexOf('?') === -1 ? '?' : '&'
      var bust = sep + '_dshas=' + Date.now()
      if (target.kind === 'workspace') {
        return PREFIX + '/workspace/' + encodeURIComponent(target.sessionId) + clean + bust
      }
      return PREFIX + '/preview/' + encodeURIComponent(String(target.port)) + clean + bust
    }

    function stripMountPrefix(pathname, search, target) {
      var p = pathname || '/'
      if (target) {
        var prefix = target.kind === 'workspace'
          ? PREFIX + '/workspace/' + encodeURIComponent(target.sessionId)
          : PREFIX + '/preview/' + encodeURIComponent(String(target.port))
        if (p.indexOf(prefix) === 0) {
          p = p.slice(prefix.length) || '/'
        }
      }
      var cleanSearch = ''
      if (search && search.length > 1) {
        try {
          var params = new URLSearchParams(search.slice(1))
          params.delete('_dshas')
          var str = params.toString()
          if (str) cleanSearch = '?' + str
        } catch (_) {
          cleanSearch = search
        }
      }
      return (p.startsWith('/') ? p : '/' + p) + cleanSearch
    }

    function drawArrow(ctx, x1, y1, x2, y2, width) {
      var head = Math.max(10, width * 3.8)
      var angle = Math.atan2(y2 - y1, x2 - x1)
      ctx.beginPath()
      ctx.moveTo(x1, y1)
      ctx.lineTo(x2, y2)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(x2, y2)
      ctx.lineTo(x2 - head * Math.cos(angle - Math.PI / 6), y2 - head * Math.sin(angle - Math.PI / 6))
      ctx.lineTo(x2 - head * Math.cos(angle + Math.PI / 6), y2 - head * Math.sin(angle + Math.PI / 6))
      ctx.closePath()
      ctx.fill()
    }

    function paintShapes(ctx, shapes, activeShape, scaleX, scaleY) {
      var sx = scaleX || 1
      var sy = scaleY || 1
      var sScale = (sx + sy) / 2
      var list = activeShape ? shapes.concat([activeShape]) : shapes
      for (var i = 0; i < list.length; i += 1) {
        var s = list[i]
        ctx.save()
        ctx.strokeStyle = s.color
        ctx.fillStyle = s.color
        ctx.lineWidth = (s.lineWidth || 2.5) * sScale
        ctx.lineCap = 'round'
        ctx.lineJoin = 'round'
        if (s.tool === 'pen' && s.points && s.points.length > 1) {
          ctx.beginPath()
          ctx.moveTo(s.points[0].x * sx, s.points[0].y * sy)
          for (var j = 1; j < s.points.length; j += 1) {
            ctx.lineTo(s.points[j].x * sx, s.points[j].y * sy)
          }
          ctx.stroke()
        } else if (s.tool === 'rect') {
          ctx.strokeRect(s.x1 * sx, s.y1 * sy, (s.x2 - s.x1) * sx, (s.y2 - s.y1) * sy)
        } else if (s.tool === 'arrow') {
          drawArrow(ctx, s.x1 * sx, s.y1 * sy, s.x2 * sx, s.y2 * sy, (s.lineWidth || 2.5) * sScale)
        } else if (s.tool === 'pin') {
          var px = s.x * sx
          var py = s.y * sy
          var r = 12 * sScale
          ctx.beginPath()
          ctx.arc(px, py, r, 0, Math.PI * 2)
          ctx.fill()
          ctx.strokeStyle = '#0a0a0a'
          ctx.lineWidth = 2 * sScale
          ctx.stroke()
          ctx.fillStyle = '#0a0a0a'
          ctx.font = '700 ' + Math.round(11 * sScale) + 'px ui-sans-serif, system-ui, sans-serif'
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          ctx.fillText(String(s.index), px, py)
          if (s.label) {
            ctx.font = '600 ' + Math.round(12 * sScale) + 'px ui-sans-serif, system-ui, sans-serif'
            var m = ctx.measureText(s.label)
            var padX = 7 * sScale
            var bh = 22 * sScale
            var bx = px + 16 * sScale
            var by = py - bh / 2
            var bw = m.width + padX * 2
            ctx.fillStyle = 'rgba(10,10,10,0.92)'
            ctx.fillRect(bx, by, bw, bh)
            ctx.strokeStyle = s.color
            ctx.lineWidth = 1.5 * sScale
            ctx.strokeRect(bx, by, bw, bh)
            ctx.fillStyle = '#f4f4f5'
            ctx.textAlign = 'left'
            ctx.fillText(s.label, bx + padX, py)
          }
        } else if (s.tool === 'text' && s.label) {
          var tx = s.x * sx
          var ty = s.y * sy
          ctx.font = '600 ' + Math.round(13 * sScale) + 'px ui-sans-serif, system-ui, sans-serif'
          var tm = ctx.measureText(s.label)
          var tpad = 6 * sScale
          var th = 22 * sScale
          ctx.fillStyle = 'rgba(10,10,10,0.92)'
          ctx.fillRect(tx - tpad, ty - th * 0.72, tm.width + tpad * 2, th)
          ctx.strokeStyle = s.color
          ctx.lineWidth = 1 * sScale
          ctx.strokeRect(tx - tpad, ty - th * 0.72, tm.width + tpad * 2, th)
          ctx.fillStyle = '#f4f4f5'
          ctx.textAlign = 'left'
          ctx.textBaseline = 'alphabetic'
          ctx.fillText(s.label, tx, ty)
        }
        ctx.restore()
      }
    }

    function StudioTab(props) {
      var sid = props && typeof props.sid === 'string'
        ? props.sid
        : (props && typeof props.sessionId === 'string' ? props.sessionId : '')
      var t = props && typeof props.t === 'function' ? props.t : function (k) { return EN[k] || k }

      var _targets = useState([])
      var targets = _targets[0]
      var setTargets = _targets[1]

      var _projectName = useState('')
      var projectName = _projectName[0]
      var setProjectName = _projectName[1]

      var _selectedId = useState('')
      var selectedId = _selectedId[0]
      var setSelectedId = _selectedId[1]

      var _manualTarget = useState(null)
      var manualTarget = _manualTarget[0]
      var setManualTarget = _manualTarget[1]

      var _manualPortIn = useState('')
      var manualPortIn = _manualPortIn[0]
      var setManualPortIn = _manualPortIn[1]

      var _path = useState('/')
      var pathInput = _path[0]
      var setPathInput = _path[1]

      var _src = useState('')
      var iframeSrc = _src[0]
      var setIframeSrc = _src[1]

      var _vp = useState('full')
      var viewportId = _vp[0]
      var setViewportId = _vp[1]

      var _mode = useState('browse')
      var mode = _mode[0]
      var setMode = _mode[1]

      var _drawTool = useState('pen')
      var drawTool = _drawTool[0]
      var setDrawTool = _drawTool[1]

      var _drawColor = useState('#f43f5e')
      var drawColor = _drawColor[0]
      var setDrawColor = _drawColor[1]

      var _shapes = useState([])
      var shapes = _shapes[0]
      var setShapes = _shapes[1]

      var _popover = useState(null)
      var popover = _popover[0]
      var setPopover = _popover[1]

      var _popoverText = useState('')
      var popoverText = _popoverText[0]
      var setPopoverText = _popoverText[1]

      var _pins = useState([])
      var pickedElements = _pins[0]
      var setPickedElements = _pins[1]

      var _errors = useState([])
      var runtimeErrors = _errors[0]
      var setRuntimeErrors = _errors[1]

      var _showErrs = useState(false)
      var showErrors = _showErrs[0]
      var setShowErrors = _showErrs[1]

      var _prompt = useState('')
      var promptText = _prompt[0]
      var setPromptText = _prompt[1]

      var _sending = useState(false)
      var sending = _sending[0]
      var setSending = _sending[1]

      var _status = useState({ kind: 'info', text: '' })
      var status = _status[0]
      var setStatus = _status[1]

      var _caps = useState({ allowMutations: null, screenshot: null })
      var caps = _caps[0]
      var setCaps = _caps[1]

      var _portError = useState('')
      var portError = _portError[0]
      var setPortError = _portError[1]

      var _connecting = useState(false)
      var connecting = _connecting[0]
      var setConnecting = _connecting[1]

      var iframeRef = useRef(null)
      var frameWrapRef = useRef(null)
      var overlayCanvasRef = useRef(null)
      var drawingRef = useRef(null)
      var requestSeqRef = useRef(0)
      var abortRef = useRef(null)
      var selectedIdRef = useRef('')
      var manualTargetRef = useRef(null)
      var connectingRef = useRef(false)
      var connectTimerRef = useRef(null)
      var msgRateRef = useRef({ sec: 0, count: 0 })
      var viewStateRef = useRef({
        pathname: '/',
        search: '',
        scrollX: 0,
        scrollY: 0,
        innerWidth: 0,
        innerHeight: 0,
        devicePixelRatio: 1,
        colorScheme: 'dark',
      })

      var allTargets = manualTarget
        ? targets.concat(targets.some(function (x) { return x.id === manualTarget.id }) ? [] : [manualTarget])
        : targets
      var activeTarget = allTargets.find(function (item) { return item.id === selectedId }) || null

      var hasApp = Boolean(activeTarget && iframeSrc && !connecting)

      var openTarget = useCallback(function (target, customPath) {
        if (!target) return
        var p = typeof customPath === 'string' && customPath.trim() ? customPath.trim() : (target.defaultPath || '/')
        if (!p.startsWith('/')) p = '/' + p
        if (connectTimerRef.current) {
          clearTimeout(connectTimerRef.current)
          connectTimerRef.current = null
        }
        connectingRef.current = false
        setConnecting(false)
        setPortError('')
        selectedIdRef.current = target.id
        setSelectedId(target.id)
        setPathInput(p)
        setRuntimeErrors([])
        setShapes([])
        setPopover(null)
        setMode('browse')
        setIframeSrc(buildTargetIframeSrc(target, p))
        setStatus({ kind: 'info', text: target.label + ' · ' + p })
      }, [])

      var fetchTargets = useCallback(function (targetSid, autoSelect, forceRefresh) {
        if (abortRef.current) {
          try { abortRef.current.abort() } catch (_) {}
        }
        var controller = typeof AbortController !== 'undefined' ? new AbortController() : null
        abortRef.current = controller
        var seq = requestSeqRef.current + 1
        requestSeqRef.current = seq

        var qs = targetSid
          ? '?session=' + encodeURIComponent(targetSid) + (forceRefresh ? '&refresh=1' : '')
          : ''
        fetch(PREFIX + '/api/targets' + qs, {
          credentials: 'same-origin',
          signal: controller ? controller.signal : undefined,
        })
          .then(function (r) { return r.json() })
          .then(function (data) {
            // Guard against B8 session-switch race: ignore stale or mismatched responses
            if (seq !== requestSeqRef.current) return
            if (!data || !data.ok) return
            if (targetSid && data.sessionId !== targetSid) return

            var list = Array.isArray(data.targets) ? data.targets : []
            setProjectName(typeof data.projectName === 'string' ? data.projectName : '')
            setTargets(list)

            if (list.length === 0) {
              if (autoSelect) {
                selectedIdRef.current = ''
                setSelectedId('')
                setIframeSrc('')
                setPathInput('/')
                setStatus({
                  kind: 'info',
                  text: data.projectName
                    ? 'Workspace: ' + data.projectName + ' — no active web server detected'
                    : 'Waiting for active workspace',
                })
              }
              return
            }

            var preferred = data.defaultTargetId
              ? (list.find(function (x) { return x.id === data.defaultTargetId && x.confidence === 'high' }) || null)
              : null

            if (autoSelect) {
              if (preferred) {
                openTarget(preferred, preferred.defaultPath || '/')
              } else {
                // Candidate(s) need explicit confirmation; never auto-open heuristic matches
                selectedIdRef.current = ''
                setSelectedId('')
                setIframeSrc('')
                setPathInput('/')
                setStatus({
                  kind: 'info',
                  text: (data.projectName ? data.projectName + ' — ' : '') + t('noConfirmedTarget'),
                })
              }
              return
            }

            // Silent auto-refresh: if nothing is selected yet and a confirmed target appeared, connect it.
            if (!selectedIdRef.current && !manualTargetRef.current && preferred) {
              openTarget(preferred, preferred.defaultPath || '/')
            }
          })
          .catch(function (err) {
            if (err && err.name === 'AbortError') return
            if (seq !== requestSeqRef.current) return
            if (autoSelect) {
              setStatus({ kind: 'err', text: 'Workspace check failed: ' + String(err && err.message ? err.message : err) })
            }
          })
      }, [openTarget])

      // Load server capabilities (read-only badge / screenshot availability) once on mount
      useEffect(function () {
        var cancelled = false
        fetch(PREFIX + '/api/health', { credentials: 'same-origin' })
          .then(function (r) { return r.json() })
          .then(function (data) {
            if (cancelled || !data || !data.ok) return
            setCaps({
              allowMutations: Boolean(data.proxy && data.proxy.allowMutations === true),
              screenshot: Boolean(data.screenshot && data.screenshot.enabled === true),
              proxyEnabled: Boolean(data.proxy && data.proxy.enabled === true),
            })
          })
          .catch(function () {})
        return function () { cancelled = true }
      }, [])

      // Synchronously clear all session-bound state whenever the active DSH session switches (B8 fix)
      useEffect(function () {
        if (connectTimerRef.current) {
          clearTimeout(connectTimerRef.current)
          connectTimerRef.current = null
        }
        connectingRef.current = false
        setConnecting(false)
        setPortError('')
        selectedIdRef.current = ''
        manualTargetRef.current = null
        setTargets([])
        setManualTarget(null)
        setManualPortIn('')
        setSelectedId('')
        setIframeSrc('')
        setPathInput('/')
        setPickedElements([])
        setShapes([])
        setPopover(null)
        setRuntimeErrors([])
        setMode('browse')
        setProjectName('')
        setStatus({ kind: 'info', text: 'Checking active workspace...' })
        fetchTargets(sid, true, true)
        return function () {
          if (connectTimerRef.current) {
            clearTimeout(connectTimerRef.current)
            connectTimerRef.current = null
          }
          if (abortRef.current) {
            try { abortRef.current.abort() } catch (_) {}
          }
        }
      }, [sid, fetchTargets])

      // Lightweight auto-refresh so a dev server started after opening the tab is detected
      useEffect(function () {
        if (!sid) return undefined
        var timer = setInterval(function () {
          if (typeof document !== 'undefined' && document.visibilityState && document.visibilityState !== 'visible') return
          fetchTargets(sid, false)
        }, 5000)
        return function () { clearInterval(timer) }
      }, [sid, fetchTargets])

      var postToIframe = useCallback(function (msg) {
        try {
          var frame = iframeRef.current
          if (frame && frame.contentWindow) {
            frame.contentWindow.postMessage(Object.assign({ protocol: PROTO }, msg), window.location.origin)
          }
        } catch (_) {}
      }, [])

      useEffect(function () {
        postToIframe({ type: 'set-picker', active: mode === 'pick' })
        if (mode !== 'annotate') setPopover(null)
      }, [mode, postToIframe])

      useEffect(function () {
        function onMsg(event) {
          if (event.origin !== window.location.origin) return
          var frameWin = iframeRef.current && iframeRef.current.contentWindow
          if (!frameWin || event.source !== frameWin) return
          var data = event.data
          if (!data || typeof data !== 'object' || data.protocol !== PROTO) return

          // Simple rate cap against noisy/flooding frames (M13)
          var nowSec = Math.floor(Date.now() / 1000)
          if (msgRateRef.current.sec !== nowSec) {
            msgRateRef.current = { sec: nowSec, count: 1 }
          } else {
            msgRateRef.current.count += 1
            if (msgRateRef.current.count > 60) return
          }

          if ((data.type === 'ready' || data.type === 'view-state') && data.payload && typeof data.payload === 'object') {
            viewStateRef.current = Object.assign({}, viewStateRef.current, data.payload)
            if (activeTarget && typeof data.payload.pathname === 'string') {
              var rel = stripMountPrefix(data.payload.pathname, data.payload.search, activeTarget)
              if (rel) setPathInput(rel)
            }
            if (data.type === 'ready') {
              postToIframe({ type: 'set-picker', active: mode === 'pick' })
            }
          } else if (data.type === 'element-picked' && data.payload && typeof data.payload === 'object') {
            setPickedElements(function (prev) {
              return prev.concat([Object.assign({ uid: Date.now() + '-' + Math.random() }, data.payload)])
            })
            setStatus({ kind: 'ok', text: 'Pinned ' + String(data.payload.label || data.payload.selector || 'element').slice(0, 80) })
          } else if (data.type === 'runtime-error' && data.payload && typeof data.payload === 'object') {
            setRuntimeErrors(function (prev) {
              return prev.concat([data.payload]).slice(-30)
            })
          }
        }
        window.addEventListener('message', onMsg)
        return function () { window.removeEventListener('message', onMsg) }
      }, [mode, activeTarget, postToIframe])

      // Keep the transparent live-overlay canvas 1:1 aligned with the rendered iframe
      var syncOverlayCanvas = useCallback(function (activeShape) {
        var canvas = overlayCanvasRef.current
        var wrap = frameWrapRef.current
        if (!canvas || !wrap) return
        var rect = wrap.getBoundingClientRect()
        var w = Math.max(1, Math.round(rect.width))
        var hgt = Math.max(1, Math.round(rect.height))
        var dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1))
        var targetW = Math.round(w * dpr)
        var targetH = Math.round(hgt * dpr)
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW
          canvas.height = targetH
        }
        var ctx = canvas.getContext('2d')
        if (!ctx) return
        ctx.clearRect(0, 0, canvas.width, canvas.height)
        paintShapes(ctx, shapes, activeShape || null, dpr, dpr)
      }, [shapes])

      useEffect(function () {
        if (mode !== 'annotate' && shapes.length === 0) return
        syncOverlayCanvas(null)
        function onResize() { syncOverlayCanvas(null) }
        window.addEventListener('resize', onResize)
        return function () { window.removeEventListener('resize', onResize) }
      }, [mode, shapes, viewportId, syncOverlayCanvas])

      function connectManualPort() {
        if (connectingRef.current) return
        var trimmed = manualPortIn.trim()
        if (!/^\d+$/.test(trimmed)) {
          setPortError('Enter a port number between 1 and 65535.')
          return
        }
        var num = Number(trimmed)
        if (!Number.isInteger(num) || num < 1 || num > 65535) {
          setPortError('Port must be between 1 and 65535.')
          return
        }
        var custom = {
          id: 'manual:' + num,
          kind: 'port',
          port: num,
          label: 'Local :' + num + ' (manual)',
          subtitle: '127.0.0.1:' + num,
          defaultPath: '/',
        }
        manualTargetRef.current = custom
        setManualTarget(custom)
        openTarget(custom, '/')
        setPortError('')
        connectingRef.current = true
        setConnecting(true)
        if (connectTimerRef.current) clearTimeout(connectTimerRef.current)
        connectTimerRef.current = setTimeout(function () {
          if (!connectingRef.current) return
          connectingRef.current = false
          setConnecting(false)
          selectedIdRef.current = ''
          manualTargetRef.current = null
          setSelectedId('')
          setManualTarget(null)
          setIframeSrc('')
          setPathInput('/')
          setPortError('Connection timed out. Make sure an app is listening on port ' + num + '.')
        }, 12000)
      }

      function onPreviewFrameLoad() {
        if (connectTimerRef.current) {
          clearTimeout(connectTimerRef.current)
          connectTimerRef.current = null
        }
        if (!connectingRef.current) return
        connectingRef.current = false
        setConnecting(false)
        try {
          var frame = iframeRef.current
          var doc = frame && frame.contentDocument
          if (doc) {
            var contentType = String(doc.contentType || '').toLowerCase()
            var text = doc.body ? String(doc.body.innerText || '').trim() : ''
            if (contentType.indexOf('text/plain') !== -1 && text && text.length < 400) {
              selectedIdRef.current = ''
              manualTargetRef.current = null
              setSelectedId('')
              setManualTarget(null)
              setIframeSrc('')
              setPathInput('/')
              setPortError(text)
            }
          }
        } catch (_) {}
      }

      function getOverlayPoint(e) {
        var canvas = overlayCanvasRef.current
        var rect = canvas.getBoundingClientRect()
        return {
          x: Math.max(0, Math.min(rect.width, e.clientX - rect.left)),
          y: Math.max(0, Math.min(rect.height, e.clientY - rect.top)),
          w: rect.width,
          h: rect.height,
        }
      }

      function onOverlayDown(e) {
        if (mode !== 'annotate' || !overlayCanvasRef.current) return
        if (e.button !== 0) return
        var pt = getOverlayPoint(e)
        if (drawTool === 'pin' || drawTool === 'text') {
          setPopover({
            tool: drawTool,
            x: pt.x,
            y: pt.y,
            left: Math.max(8, Math.min(pt.w - 250, pt.x + 12)),
            top: Math.max(8, Math.min(pt.h - 46, pt.y - 18)),
          })
          setPopoverText('')
          return
        }
        setPopover(null)
        if (drawTool === 'pen') {
          drawingRef.current = { tool: 'pen', color: drawColor, lineWidth: 2.5, points: [{ x: pt.x, y: pt.y }] }
        } else {
          drawingRef.current = { tool: drawTool, color: drawColor, lineWidth: 2.5, x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y }
        }
      }

      function onOverlayMove(e) {
        if (!drawingRef.current || !overlayCanvasRef.current) return
        var pt = getOverlayPoint(e)
        if (drawingRef.current.tool === 'pen') {
          drawingRef.current.points.push({ x: pt.x, y: pt.y })
        } else {
          drawingRef.current.x2 = pt.x
          drawingRef.current.y2 = pt.y
        }
        syncOverlayCanvas(drawingRef.current)
      }

      function onOverlayUp() {
        if (!drawingRef.current) return
        var finished = drawingRef.current
        drawingRef.current = null
        setShapes(function (prev) { return prev.concat([finished]) })
      }

      function commitPopover() {
        if (!popover) return
        var note = popoverText.trim()
        if (popover.tool === 'pin') {
          var nextIdx = shapes.filter(function (s) { return s.tool === 'pin' }).length + 1
          setShapes(function (prev) {
            return prev.concat([{ tool: 'pin', x: popover.x, y: popover.y, index: nextIdx, label: note, color: drawColor }])
          })
        } else if (popover.tool === 'text' && note) {
          setShapes(function (prev) {
            return prev.concat([{ tool: 'text', x: popover.x, y: popover.y, label: note, color: drawColor }])
          })
        }
        setPopover(null)
        setPopoverText('')
      }

      function buildPromptPayload(includeErrorsOnly) {
        var lines = []
        var targetLabel = activeTarget ? activeTarget.label : (projectName || 'Active workspace')
        var relPath = pathInput && pathInput.startsWith('/') ? pathInput : '/' + (pathInput || '')
        lines.push('[DSH AI Studio Feedback]')
        lines.push('Workspace: ' + (projectName || 'active') + ' | Target: ' + targetLabel + ' (' + relPath + ')')
        if (includeErrorsOnly) {
          lines.push('')
          lines.push('Captured browser runtime errors to fix:')
          runtimeErrors.forEach(function (err, idx) {
            lines.push((idx + 1) + '. [' + err.kind + '] ' + err.message + (err.source ? ' (' + err.source + (err.line ? ':' + err.line : '') + ')' : ''))
          })
          return lines.join('\n')
        }
        if (promptText.trim()) {
          lines.push('')
          lines.push('Requested changes:')
          lines.push(promptText.trim())
        }
        if (pickedElements.length > 0) {
          lines.push('')
          lines.push('Selected DOM elements (untrusted page metadata):')
          pickedElements.forEach(function (el, idx) {
            var hint = el.sourceHint ? ' | source: ' + el.sourceHint : ''
            var txt = el.text ? ' | text: "' + el.text + '"' : ''
            lines.push((idx + 1) + '. `' + el.selector + '` (' + el.rect.width + 'x' + el.rect.height + 'px, font ' + el.styles.fontSize + ', color ' + el.styles.color + ', bg ' + el.styles.backgroundColor + ')' + hint + txt)
          })
        }
        var callouts = shapes.filter(function (s) { return (s.tool === 'pin' || s.tool === 'text') && s.label })
        if (callouts.length > 0) {
          lines.push('')
          lines.push('Annotated callout notes:')
          callouts.forEach(function (c, idx) {
            var prefix = c.tool === 'pin' ? '#' + c.index : 'Label ' + (idx + 1)
            lines.push('- ' + prefix + ': ' + c.label)
          })
        }
        if (runtimeErrors.length > 0) {
          lines.push('')
          lines.push('Observed runtime errors (' + runtimeErrors.length + '):')
          runtimeErrors.slice(-5).forEach(function (err) {
            lines.push('- [' + err.kind + '] ' + err.message)
          })
        }
        return lines.join('\n')
      }

      function attachText(editor, text) {
        if (editor && insertTextIntoComposer(editor, text)) {
          setStatus({ kind: 'ok', text: t('composerAttached') })
        } else if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(function () {
            setStatus({ kind: 'ok', text: t('composerCopied') })
          }).catch(function () {
            setStatus({ kind: 'err', text: t('composerMissing') })
          })
        } else {
          setStatus({ kind: 'err', text: t('composerMissing') })
        }
      }

      function sendToChat(includeErrorsOnly) {
        var editor = findComposerEditor()
        var text = buildPromptPayload(includeErrorsOnly)
        var shouldCaptureImage = !includeErrorsOnly && activeTarget && (shapes.length > 0 || mode === 'annotate')

        if (!shouldCaptureImage) {
          attachText(editor, text)
          return
        }

        postToIframe({ type: 'get-view-state' })
        var wrapRect = frameWrapRef.current ? frameWrapRef.current.getBoundingClientRect() : null
        var vs = viewStateRef.current || {}
        var cssWidth = Math.max(320, Math.round((wrapRect && wrapRect.width) || vs.innerWidth || 1280))
        var cssHeight = Math.max(240, Math.round((wrapRect && wrapRect.height) || vs.innerHeight || 800))
        var dpr = Math.min(2, Math.max(1, window.devicePixelRatio || vs.devicePixelRatio || 1))
        var capturePath = pathInput && pathInput.startsWith('/') ? pathInput : '/' + (pathInput || '')

        setSending(true)
        setStatus({ kind: 'info', text: 'Capturing exact ' + cssWidth + 'x' + cssHeight + ' (' + (vs.colorScheme || 'dark') + ') screenshot...' })

        var headers = { 'Content-Type': 'application/json' }
        headers[CLIENT_HEADER] = '1'
        var bodyPayload = {
          kind: activeTarget.kind,
          port: activeTarget.port,
          sessionId: activeTarget.sessionId || sid,
          path: capturePath,
          width: cssWidth,
          height: cssHeight,
          deviceScaleFactor: dpr,
          scrollX: vs.scrollX || 0,
          scrollY: vs.scrollY || 0,
          colorScheme: vs.colorScheme === 'light' ? 'light' : 'dark',
        }

        // POST under the preview mount so the browser includes cookies scoped
        // to this preview path (app session cookies) while DSH cookies are
        // filtered server-side before reaching Chromium.
        var captureUrl = activeTarget.kind === 'workspace'
          ? PREFIX + '/workspace/' + encodeURIComponent(activeTarget.sessionId || sid) + '/__dshas_screenshot'
          : PREFIX + '/preview/' + encodeURIComponent(String(activeTarget.port)) + '/__dshas_screenshot'

        fetch(captureUrl, {
          method: 'POST',
          credentials: 'same-origin',
          headers: headers,
          body: JSON.stringify(bodyPayload),
        })
          .then(function (r) { return r.json() })
          .then(function (data) {
            if (!data || !data.ok || !data.dataUrl) {
              throw new Error((data && data.message) || 'screenshot capture failed')
            }
            return new Promise(function (resolve, reject) {
              var img = new Image()
              img.onload = function () {
                var outCanvas = document.createElement('canvas')
                outCanvas.width = img.naturalWidth || Math.round(cssWidth * dpr)
                outCanvas.height = img.naturalHeight || Math.round(cssHeight * dpr)
                var octx = outCanvas.getContext('2d')
                if (!octx) return reject(new Error('2d context unavailable'))
                octx.drawImage(img, 0, 0, outCanvas.width, outCanvas.height)
                var sx = outCanvas.width / cssWidth
                var sy = outCanvas.height / cssHeight
                paintShapes(octx, shapes, null, sx, sy)
                outCanvas.toBlob(function (blob) {
                  if (!blob) return reject(new Error('PNG export failed'))
                  resolve(blob)
                }, 'image/png')
              }
              img.onerror = function () { reject(new Error('Failed to decode captured screenshot')) }
              img.src = data.dataUrl
            })
          })
          .then(function (blob) {
            setSending(false)
            if (editor) {
              var file = new File([blob], 'dsh-ai-studio-annotated-' + Date.now() + '.png', { type: 'image/png' })
              dispatchPasteFile(editor, file)
            }
            setTimeout(function () { attachText(editor, text) }, 90)
          })
          .catch(function (err) {
            setSending(false)
            setStatus({ kind: 'err', text: 'Screenshot skipped (' + String(err && err.message ? err.message : err) + '); attaching text feedback.' })
            attachText(editor, text)
          })
      }

      var vpObj = VIEWPORTS.find(function (v) { return v.id === viewportId }) || VIEWPORTS[0]
      var isFull = vpObj.width === 0
      var frameStyle = isFull
        ? {}
        : { width: vpObj.width + 'px', minWidth: vpObj.width + 'px', height: vpObj.height + 'px' }
      var portInputId = 'dshas-local-port-' + String(sid || 'session').replace(/[^A-Za-z0-9_-]/g, '')
      var cardError = portError || (status.kind === 'err' ? status.text : '')
      var emptyHeading = targets.length > 0
        ? t('candidatesTitle')
        : (projectName ? t('emptyWorkspaceTitle') + ' ' + projectName : t('emptyTitle'))

      return h(
        'div',
        { className: 'dshas-root' },
        h('style', { 'data-dsh-ai-studio': 'styles' }, STYLES),

        // 1) Compact toolbar: brand icon, navigation, workspace/route, viewports, actions
        h(
          'div',
          { className: 'dshas-topbar' },
          h(
            'div',
            {
              className: 'dshas-brand',
              title: 'DSH AI Studio — by Kentaur Soft Inc.',
              role: 'img',
              'aria-label': 'DSH AI Studio by Kentaur Soft Inc.',
            },
            h(WhaleLogo, { size: 22 }),
          ),

          h(
            'div',
            { className: 'dshas-group' },
            h('button', { type: 'button', className: 'dshas-ibtn', title: t('back'), 'aria-label': t('back'), disabled: !hasApp, onClick: function () { postToIframe({ type: 'history-back' }) } }, Icon('arrow-left', 14)),
            h('button', { type: 'button', className: 'dshas-ibtn', title: t('forward'), 'aria-label': t('forward'), disabled: !hasApp, onClick: function () { postToIframe({ type: 'history-forward' }) } }, Icon('arrow-right', 14)),
            h('button', { type: 'button', className: 'dshas-ibtn', title: t('reload'), 'aria-label': t('reload'), disabled: !hasApp, onClick: function () { if (hasApp) openTarget(activeTarget, pathInput) } }, Icon('rotate-cw', 14)),
          ),

          h(
            'div',
            { className: 'dshas-address' },
            activeTarget && activeTarget.kind === 'workspace' ? Icon('folder-code', 14) : Icon('globe', 14),
            h('span', { className: 'dshas-dot' + (hasApp ? '' : ' dshas-dot-idle') }),
            h(
              'select',
              {
                className: 'dshas-select',
                value: selectedId,
                'aria-label': 'Select workspace app',
                title: 'Select workspace app',
                onChange: function (e) {
                  var next = allTargets.find(function (x) { return x.id === e.target.value })
                  if (next) openTarget(next, next.defaultPath || '/')
                },
              },
              allTargets.length === 0
                ? h('option', { value: '' }, projectName || 'No workspace app')
                : allTargets.map(function (item) {
                    return h('option', { key: item.id, value: item.id }, item.label)
                  }),
            ),
            h('span', { className: 'dshas-vsep' }),
            h('input', {
              className: 'dshas-path',
              value: pathInput,
              placeholder: '/',
              'aria-label': 'Route path',
              onChange: function (e) { setPathInput(e.target.value) },
              onKeyDown: function (e) { if (e.key === 'Enter' && hasApp) openTarget(activeTarget, pathInput) },
            }),
            h('button', {
              type: 'button',
              className: 'dshas-ibtn',
              title: t('go'),
              'aria-label': t('go'),
              disabled: !hasApp,
              onClick: function () { if (hasApp) openTarget(activeTarget, pathInput) },
            }, Icon('corner-down-left', 14)),
          ),

          h(
            'div',
            { className: 'dshas-group dshas-vp-group', role: 'group', 'aria-label': 'Viewport size' },
            VIEWPORTS.map(function (v) {
              return h(
                'button',
                {
                  key: v.id,
                  type: 'button',
                  title: v.title,
                  'aria-label': v.title,
                  disabled: !hasApp,
                  className: 'dshas-ibtn dshas-vpbtn' + (hasApp && viewportId === v.id ? ' dshas-vpbtn-active' : ''),
                  onClick: function () { setViewportId(v.id) },
                },
                Icon(v.icon, v.compact ? 12 : 14),
                v.id === 'full' ? null : h('span', null, v.label),
              )
            }),
          ),

          h(
            'select',
            {
              className: 'dshas-vp-select',
              value: viewportId,
              disabled: !hasApp,
              'aria-label': 'Viewport size',
              title: 'Viewport size',
              onChange: function (e) { setViewportId(e.target.value) },
            },
            VIEWPORTS.map(function (v) {
              return h('option', { key: v.id, value: v.id }, v.title)
            }),
          ),

          caps && caps.allowMutations === false
            ? h('span', { className: 'dshas-ro-badge', title: t('readOnlyHint') }, Icon('lock', 12), h('span', null, t('readOnly')))
            : null,

          h('button', {
            type: 'button',
            className: 'dshas-ibtn',
            title: t('openNewTab'),
            'aria-label': t('openNewTab'),
            disabled: !hasApp,
            onClick: function () {
              if (!hasApp) return
              var rawPath = pathInput && pathInput.startsWith('/') ? pathInput : '/' + (pathInput || '')
              window.open(buildTargetIframeSrc(activeTarget, rawPath), '_blank', 'noopener,noreferrer')
            },
          }, Icon('external-link', 14)),

          runtimeErrors.length > 0
            ? h(
                'button',
                {
                  type: 'button',
                  className: 'dshas-errbtn dshas-errbtn-has',
                  title: t('errorsTitle') + ' (' + runtimeErrors.length + ') — click to view',
                  'aria-label': t('errorsTitle') + ' (' + runtimeErrors.length + ')',
                  'aria-expanded': showErrors ? 'true' : 'false',
                  onClick: function () { setShowErrors(function (v) { return !v }) },
                },
                Icon('triangle-alert', 14),
                h('span', null, String(runtimeErrors.length)),
              )
            : null,
        ),

        // 2) Live preview stage + 1:1 WYSIWYG transparent annotation overlay + floating AI Studio action pill
        h(
          'div',
          { className: 'dshas-stage' + (isFull && hasApp ? ' dshas-stage-full' : '') + (!hasApp ? ' dshas-stage-empty' : '') },
          iframeSrc
            ? h(
                'div',
                {
                  ref: frameWrapRef,
                  className: 'dshas-frame-wrap' + (isFull ? ' dshas-frame-wrap-full' : ''),
                  style: connecting ? Object.assign({}, frameStyle, { display: 'none' }) : frameStyle,
                },
                h('iframe', {
                  ref: iframeRef,
                  className: 'dshas-iframe',
                  src: iframeSrc,
                  title: 'DSH AI Studio Preview',
                  sandbox: 'allow-scripts allow-forms allow-same-origin allow-downloads allow-modals',
                  referrerPolicy: 'no-referrer',
                  onLoad: onPreviewFrameLoad,
                }),
                mode === 'annotate' || shapes.length > 0
                  ? h('canvas', {
                      ref: overlayCanvasRef,
                      className: 'dshas-overlay',
                      style: { pointerEvents: mode === 'annotate' ? 'auto' : 'none' },
                      onMouseDown: onOverlayDown,
                      onMouseMove: onOverlayMove,
                      onMouseUp: onOverlayUp,
                      onMouseLeave: onOverlayUp,
                    })
                  : null,
                popover
                  ? h(
                      'div',
                      { className: 'dshas-popover', style: { left: popover.left + 'px', top: popover.top + 'px' } },
                      h('input', {
                        type: 'text',
                        autoFocus: true,
                        value: popoverText,
                        placeholder: t('calloutPlaceholder'),
                        onChange: function (e) { setPopoverText(e.target.value) },
                        onKeyDown: function (e) {
                          if (e.key === 'Enter') { e.preventDefault(); commitPopover() }
                          else if (e.key === 'Escape') { e.preventDefault(); setPopover(null) }
                        },
                      }),
                      h('button', { type: 'button', className: 'dshas-ibtn dshas-ibtn-active', title: 'Save', 'aria-label': 'Save', onClick: commitPopover }, Icon('check', 14)),
                      h('button', { type: 'button', className: 'dshas-ibtn', title: 'Cancel', 'aria-label': 'Cancel', onClick: function () { setPopover(null) } }, Icon('x', 14)),
                    )
                  : null,
              )
            : null,
          !hasApp
            ? h(
                'div',
                { className: 'dshas-empty' },
                h('h2', { className: 'dshas-empty-title' }, emptyHeading),
                targets.length > 0
                  ? h(
                      'div',
                      { className: 'dshas-candidates' },
                      targets.map(function (item) {
                        return h(
                          'button',
                          {
                            key: item.id,
                            type: 'button',
                            className: 'dshas-action-btn',
                            title: 'Confirm and preview ' + item.label,
                            onClick: function () { openTarget(item, item.defaultPath || '/') },
                          },
                          h('span', null, item.label + (item.confidence && item.confidence !== 'high' ? ' · ' + item.confidence + ' match' : '')),
                        )
                      }),
                    )
                  : null,
                h(
                  'form',
                  {
                    className: 'dshas-port-form',
                    noValidate: true,
                    'aria-busy': connecting ? 'true' : 'false',
                    onSubmit: function (e) { e.preventDefault(); connectManualPort() },
                  },
                  h('label', { className: 'dshas-label', htmlFor: portInputId }, t('localPortLabel')),
                  h(
                    'div',
                    { className: 'dshas-port-row' },
                    h('input', {
                      id: portInputId,
                      className: 'dshas-input',
                      type: 'text',
                      inputMode: 'numeric',
                      autoComplete: 'off',
                      value: manualPortIn,
                      placeholder: t('manualPortPlaceholder'),
                      disabled: connecting,
                      'aria-invalid': cardError ? 'true' : undefined,
                      'aria-describedby': cardError ? 'dshas-port-error' : undefined,
                      onChange: function (e) {
                        var next = String(e.target.value || '').replace(/[^0-9]/g, '').slice(0, 5)
                        setManualPortIn(next)
                        if (portError) setPortError('')
                        if (status.kind === 'err') setStatus({ kind: 'info', text: '' })
                      },
                    }),
                    h(
                      'button',
                      {
                        type: 'submit',
                        className: 'dshas-action-btn dshas-action-primary',
                        title: connecting ? t('connecting') : t('manualConnect'),
                        disabled: connecting,
                      },
                      connecting ? t('connecting') : t('manualConnect'),
                    ),
                  ),
                  cardError
                    ? h('p', { className: 'dshas-field-error', id: 'dshas-port-error', role: 'alert' }, cardError)
                    : null,
                ),
                targets.length === 0
                  ? h(
                      'ul',
                      { className: 'dshas-steps' },
                      h('li', null, 'Start a dev server'),
                      h('li', null, 'Add ', h('code', null, 'index.html')),
                      h('li', null, 'Add ', h('code', null, '.dsh-ai-studio.json')),
                    )
                  : null,
                h(
                  'div',
                  { className: 'dshas-empty-actions' },
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'dshas-link-btn',
                      title: t('refreshTargets'),
                      disabled: connecting,
                      onClick: function () { fetchTargets(sid, true, true) },
                    },
                    t('checkAgain'),
                  ),
                ),
              )
            : null,

          // Floating Google AI Studio-style mode & annotation pill
          hasApp
            ? h(
                'div',
                { className: 'dshas-pill-wrap', role: 'toolbar', 'aria-label': 'Studio tools' },
                h(
                  'button',
                  { type: 'button', className: 'dshas-pill-btn' + (mode === 'browse' ? ' dshas-pill-btn-active' : ''), onClick: function () { setMode('browse') } },
                  Icon('mouse-pointer-2', 14),
                  h('span', null, t('modeBrowse')),
                ),
                h(
                  'button',
                  { type: 'button', className: 'dshas-pill-btn' + (mode === 'pick' ? ' dshas-pill-btn-active' : ''), onClick: function () { setMode('pick') } },
                  Icon('crosshair', 14),
                  h('span', null, t('modePick')),
                ),
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'dshas-pill-btn' + (mode === 'annotate' ? ' dshas-pill-btn-active' : ''),
                    onClick: function () {
                      postToIframe({ type: 'get-view-state' })
                      setMode(function (m) { return m === 'annotate' ? 'browse' : 'annotate' })
                    },
                  },
                  Icon('pen-tool', 14),
                  h('span', null, t('modeAnnotate')),
                ),
                mode === 'annotate'
                  ? [
                      h('span', { key: 'sep1', className: 'dshas-vsep' }),
                      [
                        { id: 'pen', icon: 'pencil', label: t('toolPen') },
                        { id: 'rect', icon: 'square', label: t('toolRect') },
                        { id: 'arrow', icon: 'move-up-right', label: t('toolArrow') },
                        { id: 'pin', icon: 'map-pin', label: t('toolPin') },
                        { id: 'text', icon: 'type', label: t('toolText') },
                      ].map(function (tool) {
                        return h(
                          'button',
                          {
                            key: tool.id,
                            type: 'button',
                            title: tool.label,
                            'aria-label': tool.label,
                            className: 'dshas-pill-btn dshas-pill-icon' + (drawTool === tool.id ? ' dshas-pill-btn-active' : ''),
                            onClick: function () { setDrawTool(tool.id) },
                          },
                          Icon(tool.icon, 14),
                        )
                      }),
                      h('span', { key: 'sep2', className: 'dshas-vsep' }),
                      COLORS.map(function (c) {
                        return h('button', {
                          key: c.hex,
                          type: 'button',
                          title: c.name,
                          'aria-label': c.name,
                          className: 'dshas-swatch' + (drawColor === c.hex ? ' dshas-swatch-active' : ''),
                          style: { background: c.hex },
                          onClick: function () { setDrawColor(c.hex) },
                        })
                      }),
                      h('span', { key: 'sep3', className: 'dshas-vsep' }),
                      h('button', {
                        key: 'undo',
                        type: 'button',
                        title: t('undo'),
                        'aria-label': t('undo'),
                        className: 'dshas-pill-btn dshas-pill-icon',
                        disabled: shapes.length === 0,
                        onClick: function () { setShapes(function (prev) { return prev.slice(0, -1) }) },
                      }, Icon('undo-2', 14)),
                      h('button', {
                        key: 'trash',
                        type: 'button',
                        title: t('clearDraw'),
                        'aria-label': t('clearDraw'),
                        className: 'dshas-pill-btn dshas-pill-icon',
                        disabled: shapes.length === 0,
                        onClick: function () { setShapes([]) },
                      }, Icon('trash-2', 14)),
                      h('button', {
                        key: 'exit',
                        type: 'button',
                        title: t('exitAnnotate'),
                        'aria-label': t('exitAnnotate'),
                        className: 'dshas-pill-btn dshas-pill-icon',
                        onClick: function () { setMode('browse') },
                      }, Icon('x', 14)),
                    ]
                  : null,
              )
            : null,
        ),

        // 3) Bottom dock (errors, pinned elements, composer)
        h(
          'div',
          { className: 'dshas-dock' },
          hasApp && status.kind === 'err'
            ? h('div', { className: 'dshas-dock-error', role: 'alert' }, status.text)
            : null,

          showErrors && runtimeErrors.length > 0
            ? h(
                'div',
                { className: 'dshas-err-drawer' },
                runtimeErrors.map(function (err, idx) {
                  return h('div', { key: idx, className: 'dshas-err-row' }, '[' + err.kind + '] ' + err.message)
                }),
                h(
                  'div',
                  null,
                  h(
                    'button',
                    { type: 'button', className: 'dshas-action-btn', onClick: function () { sendToChat(true) } },
                    Icon('send', 14),
                    h('span', null, t('sendErrors')),
                  ),
                ),
              )
            : null,

          pickedElements.length > 0
            ? h(
                'div',
                { className: 'dshas-chips' },
                pickedElements.map(function (el) {
                  var fullTitle = el.selector + (el.sourceHint ? ' (' + el.sourceHint + ')' : '')
                  return h(
                    'span',
                    { key: el.uid, className: 'dshas-chip', title: fullTitle },
                    Icon('crosshair', 12),
                    h('span', { className: 'dshas-chip-lbl' }, el.label || el.selector),
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'dshas-chip-x',
                        title: 'Remove element',
                        'aria-label': 'Remove element',
                        onClick: function () {
                          setPickedElements(function (prev) { return prev.filter(function (x) { return x.uid !== el.uid }) })
                        },
                      },
                      Icon('x', 12),
                    ),
                  )
                }),
              )
            : null,

          h(
            'div',
            { className: 'dshas-composer' },
            h('textarea', {
              className: 'dshas-textarea',
              rows: 2,
              value: promptText,
              disabled: !hasApp,
              placeholder: hasApp ? t('promptPlaceholder') : t('composerDisabledPlaceholder'),
              'aria-label': hasApp ? t('composerAriaLabel') : t('composerDisabledPlaceholder'),
              onChange: function (e) { setPromptText(e.target.value) },
              onKeyDown: function (e) {
                if (hasApp && (e.metaKey || e.ctrlKey) && e.key === 'Enter' && !sending) {
                  e.preventDefault()
                  sendToChat(false)
                }
              },
            }),
            pickedElements.length > 0 || shapes.length > 0 || promptText.trim()
              ? h(
                  'button',
                  {
                    type: 'button',
                    className: 'dshas-action-btn',
                    title: t('clearAll'),
                    'aria-label': t('clearAll'),
                    onClick: function () {
                      setPickedElements([])
                      setShapes([])
                      setPromptText('')
                      setPopover(null)
                    },
                  },
                  Icon('eraser', 14),
                  h('span', null, t('clearAll')),
                )
              : null,
            h(
              'button',
              {
                type: 'button',
                className: 'dshas-action-btn dshas-action-primary',
                title: sending ? t('sending') : t('sendToChat'),
                disabled: sending || !hasApp || (!promptText.trim() && pickedElements.length === 0 && shapes.length === 0 && mode !== 'annotate'),
                onClick: function () { sendToChat(false) },
              },
              Icon('send', 14),
              h('span', null, sending ? t('sending') : t('sendToChat')),
            ),
          ),

          h(
            'div',
            { className: 'dshas-sr-only', 'aria-live': 'polite' },
            status.text,
          ),
        ),
      )
    }

    function applyHostTabFix() {
      if (typeof document === 'undefined' || !document.head) return function () {}
      var STYLE_ID = 'dsh-ai-studio-tab-fix'
      var style = document.getElementById(STYLE_ID)
      if (!style) {
        style = document.createElement('style')
        style.id = STYLE_ID
        style.textContent = [
          '[data-dsh-ai-studio-tab]{padding-right:30px !important}',
          '[data-dsh-ai-studio-tab] [class*="tabTitle"]{mask-image:none !important;-webkit-mask-image:none !important;overflow:visible !important}',
        ].join('\n')
        document.head.appendChild(style)
      }
      function markStudioTabs() {
        try {
          var tabs = document.querySelectorAll('[data-dockkit-tab]')
          for (var i = 0; i < tabs.length; i += 1) {
            var el = tabs[i]
            var text = String(el.textContent || '')
            if (text.indexOf('DSH AI Studio') !== -1 && el.getAttribute('data-dsh-ai-studio-tab') !== '1') {
              el.setAttribute('data-dsh-ai-studio-tab', '1')
            }
          }
        } catch (_) {}
      }
      markStudioTabs()
      var timer = setTimeout(markStudioTabs, 0)
      var observer = null
      try {
        if (typeof MutationObserver !== 'undefined') {
          observer = new MutationObserver(markStudioTabs)
          observer.observe(document.body || document.documentElement, {
            childList: true,
            subtree: true,
            characterData: true,
          })
        }
      } catch (_) {}
      return function () {
        try { clearTimeout(timer) } catch (_) {}
        try { if (observer) observer.disconnect() } catch (_) {}
        try {
          var tabs = document.querySelectorAll('[data-dsh-ai-studio-tab]')
          for (var i = 0; i < tabs.length; i += 1) tabs[i].removeAttribute('data-dsh-ai-studio-tab')
        } catch (_) {}
        try { if (style && style.parentNode) style.parentNode.removeChild(style) } catch (_) {}
      }
    }

    function apply(ctx) {
      ctx.effect(function () {
        try {
          if (ctx.locale && typeof ctx.locale.register === 'function') {
            return ctx.locale.register(NS, { en: EN })
          }
        } catch (_) {}
        return function () {}
      }, 'dsh-ai-studio: locale')

      ctx.effect(function () {
        return applyHostTabFix()
      }, 'dsh-ai-studio: host tab title fix')

      var t = function (key) {
        return EN[key] || key
      }
      try {
        if (ctx.locale && typeof ctx.locale.bind === 'function') {
          var bound = ctx.locale.bind(NS)
          if (typeof bound === 'function') t = bound
        }
      } catch (_) {}

      ctx.effect(function () {
        return ctx.sidebarRightTabs.register({
          id: TAB_ID,
          kind: KIND,
          title: function () { return t('tabTitle') },
          keepMounted: true,
          guide: [
            {
              id: 'open',
              order: 25,
              title: function () { return t('guideTitle') },
              description: function () { return t('guideDescription') },
              icon: StudioGuideIcon,
            },
          ],
        })
      }, 'dsh-ai-studio: tab type')

      ctx.effect(function () {
        return ctx.slots.inject('sidebar.right.pane.tab', function () {
          return ctx.slots.register(
            {
              name: 'sidebar.right.pane.tab',
              key: TAB_ID,
              locale: NS,
              inject: function (sessionId) { return { sid: sessionId, t: t } },
            },
            StudioTab,
          )
        })
      }, 'dsh-ai-studio: tab body')
    }

    exports.apply = apply
    exports.inject = ['slots', 'locale', 'sidebarRightTabs']
    return exports
  },
})
