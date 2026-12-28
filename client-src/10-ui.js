    const NS = 'kentaur-ai-studio'
    const TAB_ID = 'kentaur-ai-studio'
    const KIND = 'kentaur-ai-studio'
    const PROTO = 'kentaur-ai-studio/v1'
    const CLIENT_HEADER = 'x-kentaur-ai-studio'
    const PREFIX = '/kentaur-ai-studio'

    const EN = {
      tabTitle: 'Kentaur AI Studio',
      brandTitle: 'Kentaur AI Studio',
      brandVendor: 'Kentaur Soft Inc.',
      guideTitle: 'Kentaur AI Studio',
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
      composerMissing: 'Open a chat session first so Kentaur AI Studio can attach to the composer.',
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
     * Kentaur AI Studio Smart Smiling Whale SVG Logo (matches icon.svg).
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
          'aria-label': 'Kentaur AI Studio by Kentaur Soft Inc.',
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

