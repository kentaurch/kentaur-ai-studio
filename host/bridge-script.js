/**
 * Injected bridge script served at `/kentaur-ai-studio/bridge.js`.
 * Runs inside the preview iframe to provide:
 *   1. Early URL shim keeping fetch/XHR/EventSource/WebSocket/history/dynamic anchors inside the preview mount
 *   2. Hover outline + click DOM element picker with semantic labels & framework source hints
 *   3. Exact live view-state reporting (route, scrollX/Y, rendered size, detected dark/light theme)
 *   4. Navigation control (back, forward, reload)
 *   5. Runtime console.error / window.onerror / unhandledrejection forwarding (sensitive values masked)
 *
 * @module kentaur-ai-studio/host/bridge-script
 */

export const BRIDGE_PROTOCOL = 'kentaur-ai-studio/v1'

export const BRIDGE_SCRIPT = `(function () {
  if (window.__KENTAUR_AI_STUDIO_BRIDGE__) return;
  window.__KENTAUR_AI_STUDIO_BRIDGE__ = true;

  var PROTO = '${BRIDGE_PROTOCOL}';
  var MAX_ERRORS = 40;

  // ── URL shim ─────────────────────────────────────────────────────────────
  // Path-mounted previews live under /kentaur-ai-studio/preview/<port>. Root-absolute
  // runtime requests must stay inside that mount, so patch fetch/XHR/EventSource/
  // WebSocket/history and dynamic anchors before application scripts run.
  var MOUNT = '';
  try {
    var mountMatch = String(window.location.pathname || '').match(/^(\\/kentaur-ai-studio\\/(?:preview\\/\\d+|workspace\\/[^/]+))(?:\\/|$)/);
    if (mountMatch) MOUNT = mountMatch[1];
  } catch (_) {}
  window.__KENTAUR_AI_STUDIO_MOUNT__ = MOUNT;

  function isRootRelative(value) {
    return typeof value === 'string' && value.charAt(0) === '/' && value.charAt(1) !== '/' &&
      !(MOUNT && (value === MOUNT || value.indexOf(MOUNT + '/') === 0 || value.indexOf(MOUNT + '?') === 0));
  }
  function rewritePath(value) {
    if (!MOUNT || typeof value !== 'string') return value;
    return isRootRelative(value) ? MOUNT + value : value;
  }
  function rewriteHttpUrl(value) {
    if (!MOUNT || typeof value !== 'string' || !value) return value;
    if (isRootRelative(value)) return MOUNT + value;
    try {
      var parsed = new URL(value, window.location.href);
      if ((parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
          parsed.origin === window.location.origin &&
          !(parsed.pathname === MOUNT || parsed.pathname.indexOf(MOUNT + '/') === 0)) {
        parsed.pathname = MOUNT + parsed.pathname;
        return parsed.toString();
      }
    } catch (_) {}
    return value;
  }

  if (MOUNT) {
    try {
      var origFetch = window.fetch;
      if (typeof origFetch === 'function') {
        window.fetch = function (input, init) {
          try {
            if (typeof input === 'string') input = rewriteHttpUrl(input);
            else if (typeof Request !== 'undefined' && input instanceof Request) {
              var rewritten = rewriteHttpUrl(input.url);
              if (rewritten !== input.url) input = new Request(rewritten, input);
            }
          } catch (_) {}
          return origFetch.call(window, input, init);
        };
      }
    } catch (_) {}

    try {
      var origXhrOpen = XMLHttpRequest.prototype.open;
      XMLHttpRequest.prototype.open = function (method, url) {
        var args = Array.prototype.slice.call(arguments);
        if (typeof url === 'string') args[1] = rewriteHttpUrl(url);
        return origXhrOpen.apply(this, args);
      };
    } catch (_) {}

    try {
      var OrigEventSource = window.EventSource;
      if (typeof OrigEventSource === 'function') {
        var KentaurEventSource = function (url, config) {
          return new OrigEventSource(rewriteHttpUrl(url), config);
        };
        KentaurEventSource.prototype = OrigEventSource.prototype;
        window.EventSource = KentaurEventSource;
      }
    } catch (_) {}

    try {
      if (MOUNT.indexOf('/preview/') === 0) {
        var OrigWS = window.WebSocket;
        if (typeof OrigWS === 'function') {
          var KentaurWebSocket = function (url, protocols) {
            try {
              if (typeof url === 'string') {
                var wsSource = url;
                if (wsSource.charAt(0) === '/') {
                  wsSource = (window.location.protocol === 'https:' ? 'wss://' : 'ws://') + window.location.host + wsSource;
                }
                var parsedWs = new URL(wsSource);
                if (parsedWs.host === window.location.host &&
                    parsedWs.pathname !== MOUNT && parsedWs.pathname.indexOf(MOUNT + '/') !== 0) {
                  var to = parsedWs.pathname + parsedWs.search;
                  var wsScheme = window.location.protocol === 'https:' ? 'wss://' : 'ws://';
                  url = wsScheme + window.location.host + MOUNT + '/__ws__?to=' + encodeURIComponent(to);
                }
              }
            } catch (_) {}
            if (protocols === undefined) return new OrigWS(url);
            return new OrigWS(url, protocols);
          };
          KentaurWebSocket.prototype = OrigWS.prototype;
          KentaurWebSocket.CONNECTING = OrigWS.CONNECTING;
          KentaurWebSocket.OPEN = OrigWS.OPEN;
          KentaurWebSocket.CLOSING = OrigWS.CLOSING;
          KentaurWebSocket.CLOSED = OrigWS.CLOSED;
          window.WebSocket = KentaurWebSocket;
        }
      }
    } catch (_) {}

    try {
      var origPushState = window.history.pushState;
      var origReplaceState = window.history.replaceState;
      window.history.pushState = function (state, title, url) {
        return origPushState.call(window.history, state, title, typeof url === 'string' ? rewritePath(url) : url);
      };
      window.history.replaceState = function (state, title, url) {
        return origReplaceState.call(window.history, state, title, typeof url === 'string' ? rewritePath(url) : url);
      };
    } catch (_) {}

    try {
      document.addEventListener('click', function (event) {
        var node = event.target;
        while (node && node.nodeType === 1 && node.tagName !== 'A') node = node.parentElement;
        if (!node || node.tagName !== 'A') return;
        var raw = node.getAttribute('href');
        if (!raw || raw.charAt(0) === '#') return;
        var next = rewriteHttpUrl(raw);
        if (next !== raw) node.setAttribute('href', next);
      }, true);
    } catch (_) {}
  }

  var pickerActive = false;
  var highlightEl = null;
  var badgeEl = null;
  var lastHoverTarget = null;
  var errorCount = 0;
  var stateTimer = null;

  function post(type, payload) {
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ protocol: PROTO, type: type, payload: payload }, window.location.origin);
      }
    } catch (_) {}
  }

  function trimText(value, maxLen) {
    var str = String(value == null ? '' : value).replace(/\\s+/g, ' ').trim();
    return str.length > maxLen ? str.slice(0, maxLen) + '...' : str;
  }

  function safeCssIdent(value) {
    if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
      return CSS.escape(value);
    }
    return String(value).replace(/[^a-zA-Z0-9_-]/g, '\\\\$&');
  }

  function detectColorScheme() {
    try {
      var bg = window.getComputedStyle(document.body || document.documentElement).backgroundColor || '';
      var m = bg.match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)(?:,\\s*([\\d.]+))?\\)/i);
      if (m) {
        var alpha = m[4] === undefined ? 1 : parseFloat(m[4]);
        if (alpha > 0.1) {
          var lum = (0.299 * Number(m[1]) + 0.587 * Number(m[2]) + 0.114 * Number(m[3])) / 255;
          return lum < 0.5 ? 'dark' : 'light';
        }
      }
      var htmlBg = window.getComputedStyle(document.documentElement).backgroundColor || '';
      var hm = htmlBg.match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)(?:,\\s*([\\d.]+))?\\)/i);
      if (hm) {
        var ha = hm[4] === undefined ? 1 : parseFloat(hm[4]);
        if (ha > 0.1) {
          var hlum = (0.299 * Number(hm[1]) + 0.587 * Number(hm[2]) + 0.114 * Number(hm[3])) / 255;
          return hlum < 0.5 ? 'dark' : 'light';
        }
      }
      if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
        return 'dark';
      }
    } catch (_) {}
    return 'dark';
  }

  function collectViewState() {
    return {
      title: trimText(document.title || '', 80),
      pathname: window.location.pathname || '/',
      search: window.location.search || '',
      scrollX: Math.round(window.scrollX || window.pageXOffset || 0),
      scrollY: Math.round(window.scrollY || window.pageYOffset || 0),
      innerWidth: Math.round(window.innerWidth || 0),
      innerHeight: Math.round(window.innerHeight || 0),
      devicePixelRatio: Math.min(2, Math.max(1, window.devicePixelRatio || 1)),
      colorScheme: detectColorScheme(),
    };
  }

  function scheduleViewState() {
    if (stateTimer) clearTimeout(stateTimer);
    stateTimer = setTimeout(function () {
      post('view-state', collectViewState());
    }, 120);
  }

  function isSensitiveField(el) {
    if (!el || !el.tagName) return false;
    var tag = el.tagName.toLowerCase();
    if (tag === 'input') {
      var tp = String(el.getAttribute('type') || '').toLowerCase();
      var nm = String(el.getAttribute('name') || el.id || '').toLowerCase();
      if (tp === 'password' || /pass|secret|token|key|otp|pin/.test(nm)) return true;
    }
    return false;
  }

  function buildSelector(el) {
    if (!el || el.nodeType !== 1) return '';
    if (el.id) return '#' + safeCssIdent(el.id);
    var parts = [];
    var cur = el;
    var depth = 0;
    while (cur && cur.nodeType === 1 && depth < 6) {
      var tag = cur.tagName.toLowerCase();
      if (cur.id) {
        parts.unshift('#' + safeCssIdent(cur.id));
        break;
      }
      var cls = '';
      if (typeof cur.className === 'string' && cur.className.trim()) {
        var tokens = cur.className.trim().split(/\\s+/).filter(function (c) {
          return c.length > 0 && c.length < 48 && !/^__|^kentaur-ai-studio/.test(c);
        }).slice(0, 2);
        if (tokens.length) cls = '.' + tokens.map(safeCssIdent).join('.');
      }
      var nth = '';
      if (cur.parentElement) {
        var siblings = Array.prototype.filter.call(cur.parentElement.children, function (s) {
          return s.tagName === cur.tagName;
        });
        if (siblings.length > 1) {
          var idx = siblings.indexOf(cur) + 1;
          nth = ':nth-of-type(' + idx + ')';
        }
      }
      parts.unshift(tag + cls + nth);
      if (tag === 'body' || tag === 'html') break;
      cur = cur.parentElement;
      depth += 1;
    }
    return parts.join(' > ');
  }

  function buildSemanticLabel(el) {
    var tag = el.tagName.toLowerCase();
    var idPart = el.id ? '#' + el.id : '';
    var clsPart = '';
    if (!idPart && typeof el.className === 'string' && el.className.trim()) {
      var firstCls = el.className.trim().split(/\\s+/).find(function (c) {
        return c.length > 1 && c.length < 28 && !/^__|^kentaur-ai-studio/.test(c);
      });
      if (firstCls) clsPart = '.' + firstCls;
    }
    var txt = isSensitiveField(el)
      ? '[redacted]'
      : trimText(el.getAttribute('aria-label') || el.innerText || el.textContent || '', 26);
    var base = tag + idPart + clsPart;
    return txt ? base + ' "' + txt + '"' : base;
  }

  function detectSourceHint(el) {
    try {
      if (el.dataset) {
        if (el.dataset.source || el.dataset.file || el.dataset.component) {
          return trimText(el.dataset.source || el.dataset.file || el.dataset.component, 180);
        }
      }
      var keys = Object.keys(el);
      for (var i = 0; i < keys.length; i += 1) {
        var k = keys[i];
        if (k.indexOf('__reactFiber$') === 0) {
          var fiber = el[k];
          var hop = 0;
          while (fiber && hop < 8) {
            if (fiber._debugSource && fiber._debugSource.fileName) {
              return trimText(fiber._debugSource.fileName + ':' + (fiber._debugSource.lineNumber || ''), 180);
            }
            if (typeof fiber.type === 'function' && fiber.type.name) {
              return 'React<' + fiber.type.name + '>';
            }
            fiber = fiber.return;
            hop += 1;
          }
        }
      }
      if (el.__svelte_meta && el.__svelte_meta.loc) {
        var loc = el.__svelte_meta.loc;
        return trimText((loc.file || 'svelte') + ':' + (loc.line || ''), 180);
      }
    } catch (_) {}
    return '';
  }

  function snapshotElement(el) {
    var rect = el.getBoundingClientRect();
    var cs = window.getComputedStyle(el);
    return {
      label: buildSemanticLabel(el),
      selector: buildSelector(el),
      tagName: el.tagName.toLowerCase(),
      id: el.id || '',
      className: typeof el.className === 'string' ? trimText(el.className, 140) : '',
      role: el.getAttribute('role') || '',
      text: isSensitiveField(el) ? '[redacted]' : trimText(el.innerText || el.textContent || el.getAttribute('aria-label') || '', 160),
      sourceHint: detectSourceHint(el),
      rect: {
        x: Math.round(rect.left),
        y: Math.round(rect.top),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
      },
      styles: {
        display: cs.display,
        color: cs.color,
        backgroundColor: cs.backgroundColor,
        fontSize: cs.fontSize,
        fontWeight: cs.fontWeight,
        padding: cs.padding,
        margin: cs.margin,
        borderRadius: cs.borderRadius,
      },
    };
  }

  function ensureOverlay() {
    if (highlightEl && document.documentElement.contains(highlightEl)) return;
    highlightEl = document.createElement('div');
    highlightEl.setAttribute('data-kentaur-ai-studio-ui', '1');
    highlightEl.style.cssText = [
      'position:fixed',
      'pointer-events:none',
      'z-index:2147483646',
      'border:1.5px solid #4d6bfe',
      'box-shadow:0 0 0 1px #0a0a0a, inset 0 0 0 1px #0a0a0a',
      'background:rgba(77,107,254,0.12)',
      'display:none',
      'transition:all 40ms linear',
    ].join(';');

    badgeEl = document.createElement('div');
    badgeEl.setAttribute('data-kentaur-ai-studio-ui', '1');
    badgeEl.style.cssText = [
      'position:fixed',
      'pointer-events:none',
      'z-index:2147483647',
      'background:#0a0a0a',
      'color:#f4f4f5',
      'border:1px solid #3f3f46',
      'font:11px/1.3 ui-monospace,SFMono-Regular,Menlo,monospace',
      'padding:2px 7px',
      'border-radius:4px',
      'max-width:340px',
      'white-space:nowrap',
      'overflow:hidden',
      'text-overflow:ellipsis',
      'display:none',
    ].join(';');

    (document.body || document.documentElement).appendChild(highlightEl);
    (document.body || document.documentElement).appendChild(badgeEl);
  }

  function hideOverlay() {
    if (highlightEl) highlightEl.style.display = 'none';
    if (badgeEl) badgeEl.style.display = 'none';
  }

  function paintOverlay(el) {
    if (!el || el.nodeType !== 1) return hideOverlay();
    if (el.getAttribute && el.getAttribute('data-kentaur-ai-studio-ui') === '1') return;
    ensureOverlay();
    var rect = el.getBoundingClientRect();
    highlightEl.style.display = 'block';
    highlightEl.style.left = rect.left + 'px';
    highlightEl.style.top = rect.top + 'px';
    highlightEl.style.width = rect.width + 'px';
    highlightEl.style.height = rect.height + 'px';

    badgeEl.textContent = buildSemanticLabel(el) + ' · ' + Math.round(rect.width) + 'x' + Math.round(rect.height);
    badgeEl.style.display = 'block';
    badgeEl.style.left = Math.max(4, Math.min(window.innerWidth - 220, rect.left)) + 'px';
    badgeEl.style.top = Math.max(4, rect.top > 26 ? rect.top - 24 : rect.bottom + 4) + 'px';
  }

  function onPointerMove(e) {
    if (!pickerActive) return;
    var el = document.elementFromPoint(e.clientX, e.clientY);
    if (!el || el === lastHoverTarget) return;
    if (el.getAttribute && el.getAttribute('data-kentaur-ai-studio-ui') === '1') return;
    lastHoverTarget = el;
    paintOverlay(el);
  }

  function onClickCapture(e) {
    if (!pickerActive) return;
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
    var el = document.elementFromPoint(e.clientX, e.clientY) || e.target;
    if (!el || el.nodeType !== 1) return;
    if (el.getAttribute && el.getAttribute('data-kentaur-ai-studio-ui') === '1') return;
    paintOverlay(el);
    post('element-picked', snapshotElement(el));
  }

  document.addEventListener('mousemove', onPointerMove, true);
  document.addEventListener('click', onClickCapture, true);
  window.addEventListener('scroll', scheduleViewState, true);
  window.addEventListener('resize', scheduleViewState);

  function pushError(kind, message, source, line) {
    if (errorCount >= MAX_ERRORS) return;
    errorCount += 1;
    post('runtime-error', {
      kind: kind,
      message: trimText(message, 500),
      source: trimText(source || '', 240),
      line: line || 0,
      at: new Date().toISOString(),
    });
  }

  var origConsoleError = console.error;
  console.error = function () {
    try {
      var text = Array.prototype.map.call(arguments, function (arg) {
        if (arg instanceof Error) return arg.stack || arg.message;
        if (typeof arg === 'object' && arg !== null) {
          try { return JSON.stringify(arg); } catch (_) { return String(arg); }
        }
        return String(arg);
      }).join(' ');
      pushError('console.error', text, window.location.pathname, 0);
    } catch (_) {}
    return origConsoleError.apply(console, arguments);
  };

  window.addEventListener('error', function (event) {
    pushError('window.error', event.message || 'Uncaught error', event.filename || '', event.lineno || 0);
  });

  window.addEventListener('unhandledrejection', function (event) {
    var reason = event.reason;
    var msg = reason instanceof Error ? (reason.stack || reason.message) : String(reason);
    pushError('unhandledrejection', msg, window.location.pathname, 0);
  });

  window.addEventListener('message', function (event) {
    if (event.origin !== window.location.origin) return;
    var data = event.data;
    if (!data || data.protocol !== PROTO) return;
    if (data.type === 'set-picker') {
      pickerActive = Boolean(data.active);
      document.documentElement.style.cursor = pickerActive ? 'crosshair' : '';
      if (!pickerActive) {
        lastHoverTarget = null;
        hideOverlay();
      }
    } else if (data.type === 'clear-highlight') {
      hideOverlay();
    } else if (data.type === 'get-view-state' || data.type === 'ping') {
      post('view-state', collectViewState());
    } else if (data.type === 'history-back') {
      window.history.back();
    } else if (data.type === 'history-forward') {
      window.history.forward();
    } else if (data.type === 'reload') {
      window.location.reload();
    }
  });

  post('ready', collectViewState());
})();
`
