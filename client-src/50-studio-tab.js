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
      var previewOriginRef = useRef('')
      var previewByTargetRef = useRef({})
      var openSeqRef = useRef(0)
      var readyRef = useRef(false)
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
        var seq = openSeqRef.current + 1
        openSeqRef.current = seq
        selectedIdRef.current = target.id
        setSelectedId(target.id)
        setPathInput(p)
        setRuntimeErrors([])
        setShapes([])
        setPopover(null)
        setMode('browse')
        setPortError('')
        readyRef.current = false
        connectingRef.current = true
        setConnecting(true)
        setStatus({ kind: 'info', text: target.label + ' · ' + p })
        connectTimerRef.current = setTimeout(function () {
          if (!connectingRef.current || openSeqRef.current !== seq) return
          connectingRef.current = false
          setConnecting(false)
          setPortError('Preview did not report ready. Check that the app is running and serves HTML.')
        }, 12000)

        var cached = previewByTargetRef.current[target.id]
        if (cached) {
          previewOriginRef.current = cached.origin
          setIframeSrc(buildPreviewUrl(cached.origin, p))
          return
        }
        previewOriginRef.current = ''
        setIframeSrc('')
        var headers = { 'Content-Type': 'application/json' }
        headers[CLIENT_HEADER] = '1'
        fetch(PREFIX + '/api/preview', {
          method: 'POST',
          credentials: 'same-origin',
          headers: headers,
          body: JSON.stringify({
            targetId: target.id,
            kind: target.kind,
            port: target.port,
            sessionId: target.sessionId || sid,
          }),
        })
          .then(function (r) { return r.json() })
          .then(function (data) {
            if (!data || !data.ok || !data.origin) throw new Error((data && (data.message || data.error)) || 'preview creation failed')
            if (openSeqRef.current !== seq) return
            previewByTargetRef.current[target.id] = { id: data.id, origin: data.origin, url: data.url }
            previewOriginRef.current = data.origin
            setIframeSrc(buildPreviewUrl(data.origin, p))
          })
          .catch(function (err) {
            if (openSeqRef.current !== seq) return
            connectingRef.current = false
            setConnecting(false)
            if (connectTimerRef.current) {
              clearTimeout(connectTimerRef.current)
              connectTimerRef.current = null
            }
            setPortError(err && err.message ? err.message : String(err))
          })
      }, [sid])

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
        previewOriginRef.current = ''
        previewByTargetRef.current = {}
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
          var origin = previewOriginRef.current
          var frame = iframeRef.current
          if (origin && frame && frame.contentWindow) {
            frame.contentWindow.postMessage(Object.assign({ protocol: PROTO }, msg), origin)
          }
        } catch (_) {}
      }, [])

      useEffect(function () {
        postToIframe({ type: 'set-picker', active: mode === 'pick' })
        if (mode !== 'annotate') setPopover(null)
      }, [mode, postToIframe])

      useEffect(function () {
        function onMsg(event) {
          var expectedOrigin = previewOriginRef.current
          if (!expectedOrigin || event.origin !== expectedOrigin) return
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
              var rel = cleanPreviewPath(data.payload.pathname, data.payload.search)
              if (rel) setPathInput(rel)
            }
            if (data.type === 'ready') {
              readyRef.current = true
              if (connectTimerRef.current) {
                clearTimeout(connectTimerRef.current)
                connectTimerRef.current = null
              }
              connectingRef.current = false
              setConnecting(false)
              setPortError('')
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
        lines.push('[Kentaur AI Studio Feedback]')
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

        // Capture runs through the studio API against the validated loopback target;
        // preview app cookies stay on the isolated preview origin and are not sent here.
        var captureUrl = PREFIX + '/api/screenshot'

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
              var file = new File([blob], 'kentaur-ai-studio-annotated-' + Date.now() + '.png', { type: 'image/png' })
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
      var portInputId = 'kas-local-port-' + String(sid || 'session').replace(/[^A-Za-z0-9_-]/g, '')
      var cardError = portError || (status.kind === 'err' ? status.text : '')
      var emptyHeading = targets.length > 0
        ? t('candidatesTitle')
        : (projectName ? t('emptyWorkspaceTitle') + ' ' + projectName : t('emptyTitle'))

      return h(
        'div',
        { className: 'kas-root' },
        h('style', { 'data-kentaur-ai-studio': 'styles' }, STYLES),

        // 1) Compact toolbar: brand icon, navigation, workspace/route, viewports, actions
        h(
          'div',
          { className: 'kas-topbar' },
          h(
            'div',
            {
              className: 'kas-brand',
              title: 'Kentaur AI Studio — by Kentaur Soft Inc.',
              role: 'img',
              'aria-label': 'Kentaur AI Studio by Kentaur Soft Inc.',
            },
            h(WhaleLogo, { size: 22 }),
          ),

          h(
            'div',
            { className: 'kas-group' },
            h('button', { type: 'button', className: 'kas-ibtn', title: t('back'), 'aria-label': t('back'), disabled: !hasApp, onClick: function () { postToIframe({ type: 'history-back' }) } }, Icon('arrow-left', 14)),
            h('button', { type: 'button', className: 'kas-ibtn', title: t('forward'), 'aria-label': t('forward'), disabled: !hasApp, onClick: function () { postToIframe({ type: 'history-forward' }) } }, Icon('arrow-right', 14)),
            h('button', { type: 'button', className: 'kas-ibtn', title: t('reload'), 'aria-label': t('reload'), disabled: !hasApp, onClick: function () { if (hasApp) openTarget(activeTarget, pathInput) } }, Icon('rotate-cw', 14)),
          ),

          h(
            'div',
            { className: 'kas-address' },
            activeTarget && activeTarget.kind === 'workspace' ? Icon('folder-code', 14) : Icon('globe', 14),
            h('span', { className: 'kas-dot' + (hasApp ? '' : ' kas-dot-idle') }),
            h(
              'select',
              {
                className: 'kas-select',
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
            h('span', { className: 'kas-vsep' }),
            h('input', {
              className: 'kas-path',
              value: pathInput,
              placeholder: '/',
              'aria-label': 'Route path',
              onChange: function (e) { setPathInput(e.target.value) },
              onKeyDown: function (e) { if (e.key === 'Enter' && hasApp) openTarget(activeTarget, pathInput) },
            }),
            h('button', {
              type: 'button',
              className: 'kas-ibtn',
              title: t('go'),
              'aria-label': t('go'),
              disabled: !hasApp,
              onClick: function () { if (hasApp) openTarget(activeTarget, pathInput) },
            }, Icon('corner-down-left', 14)),
          ),

          h(
            'div',
            { className: 'kas-group kas-vp-group', role: 'group', 'aria-label': 'Viewport size' },
            VIEWPORTS.map(function (v) {
              return h(
                'button',
                {
                  key: v.id,
                  type: 'button',
                  title: v.title,
                  'aria-label': v.title,
                  disabled: !hasApp,
                  className: 'kas-ibtn kas-vpbtn' + (hasApp && viewportId === v.id ? ' kas-vpbtn-active' : ''),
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
              className: 'kas-vp-select',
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
            ? h('span', { className: 'kas-ro-badge', title: t('readOnlyHint') }, Icon('lock', 12), h('span', null, t('readOnly')))
            : null,

          h('button', {
            type: 'button',
            className: 'kas-ibtn',
            title: t('openNewTab'),
            'aria-label': t('openNewTab'),
            disabled: !hasApp,
            onClick: function () {
              if (!hasApp) return
              var rawPath = pathInput && pathInput.startsWith('/') ? pathInput : '/' + (pathInput || '')
              if (previewOriginRef.current) window.open(buildPreviewUrl(previewOriginRef.current, rawPath), '_blank', 'noopener,noreferrer')
            },
          }, Icon('external-link', 14)),

          runtimeErrors.length > 0
            ? h(
                'button',
                {
                  type: 'button',
                  className: 'kas-errbtn kas-errbtn-has',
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
          { className: 'kas-stage' + (isFull && hasApp ? ' kas-stage-full' : '') + (!hasApp ? ' kas-stage-empty' : '') },
          iframeSrc
            ? h(
                'div',
                {
                  ref: frameWrapRef,
                  className: 'kas-frame-wrap' + (isFull ? ' kas-frame-wrap-full' : ''),
                  style: connecting ? Object.assign({}, frameStyle, { display: 'none' }) : frameStyle,
                },
                h('iframe', {
                  ref: iframeRef,
                  className: 'kas-iframe',
                  src: iframeSrc,
                  title: 'Kentaur AI Studio Preview',
                  sandbox: 'allow-scripts allow-forms allow-same-origin allow-downloads allow-modals',
                  referrerPolicy: 'no-referrer',
                }),
                mode === 'annotate' || shapes.length > 0
                  ? h('canvas', {
                      ref: overlayCanvasRef,
                      className: 'kas-overlay',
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
                      { className: 'kas-popover', style: { left: popover.left + 'px', top: popover.top + 'px' } },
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
                      h('button', { type: 'button', className: 'kas-ibtn kas-ibtn-active', title: 'Save', 'aria-label': 'Save', onClick: commitPopover }, Icon('check', 14)),
                      h('button', { type: 'button', className: 'kas-ibtn', title: 'Cancel', 'aria-label': 'Cancel', onClick: function () { setPopover(null) } }, Icon('x', 14)),
                    )
                  : null,
              )
            : null,
          !hasApp
            ? h(
                'div',
                { className: 'kas-empty' },
                h('h2', { className: 'kas-empty-title' }, emptyHeading),
                targets.length > 0
                  ? h(
                      'div',
                      { className: 'kas-candidates' },
                      targets.map(function (item) {
                        return h(
                          'button',
                          {
                            key: item.id,
                            type: 'button',
                            className: 'kas-action-btn',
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
                    className: 'kas-port-form',
                    noValidate: true,
                    'aria-busy': connecting ? 'true' : 'false',
                    onSubmit: function (e) { e.preventDefault(); connectManualPort() },
                  },
                  h('label', { className: 'kas-label', htmlFor: portInputId }, t('localPortLabel')),
                  h(
                    'div',
                    { className: 'kas-port-row' },
                    h('input', {
                      id: portInputId,
                      className: 'kas-input',
                      type: 'text',
                      inputMode: 'numeric',
                      autoComplete: 'off',
                      value: manualPortIn,
                      placeholder: t('manualPortPlaceholder'),
                      disabled: connecting,
                      'aria-invalid': cardError ? 'true' : undefined,
                      'aria-describedby': cardError ? 'kas-port-error' : undefined,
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
                        className: 'kas-action-btn kas-action-primary',
                        title: connecting ? t('connecting') : t('manualConnect'),
                        disabled: connecting,
                      },
                      connecting ? t('connecting') : t('manualConnect'),
                    ),
                  ),
                  cardError
                    ? h('p', { className: 'kas-field-error', id: 'kas-port-error', role: 'alert' }, cardError)
                    : null,
                ),
                targets.length === 0
                  ? h(
                      'ul',
                      { className: 'kas-steps' },
                      h('li', null, 'Start a dev server'),
                      h('li', null, 'Add ', h('code', null, 'index.html')),
                      h('li', null, 'Add ', h('code', null, '.kentaur-ai-studio.json')),
                    )
                  : null,
                h(
                  'div',
                  { className: 'kas-empty-actions' },
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'kas-link-btn',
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
                { className: 'kas-pill-wrap', role: 'toolbar', 'aria-label': 'Studio tools' },
                h(
                  'button',
                  { type: 'button', className: 'kas-pill-btn' + (mode === 'browse' ? ' kas-pill-btn-active' : ''), onClick: function () { setMode('browse') } },
                  Icon('mouse-pointer-2', 14),
                  h('span', null, t('modeBrowse')),
                ),
                h(
                  'button',
                  { type: 'button', className: 'kas-pill-btn' + (mode === 'pick' ? ' kas-pill-btn-active' : ''), onClick: function () { setMode('pick') } },
                  Icon('crosshair', 14),
                  h('span', null, t('modePick')),
                ),
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'kas-pill-btn' + (mode === 'annotate' ? ' kas-pill-btn-active' : ''),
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
                      h('span', { key: 'sep1', className: 'kas-vsep' }),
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
                            className: 'kas-pill-btn kas-pill-icon' + (drawTool === tool.id ? ' kas-pill-btn-active' : ''),
                            onClick: function () { setDrawTool(tool.id) },
                          },
                          Icon(tool.icon, 14),
                        )
                      }),
                      h('span', { key: 'sep2', className: 'kas-vsep' }),
                      COLORS.map(function (c) {
                        return h('button', {
                          key: c.hex,
                          type: 'button',
                          title: c.name,
                          'aria-label': c.name,
                          className: 'kas-swatch' + (drawColor === c.hex ? ' kas-swatch-active' : ''),
                          style: { background: c.hex },
                          onClick: function () { setDrawColor(c.hex) },
                        })
                      }),
                      h('span', { key: 'sep3', className: 'kas-vsep' }),
                      h('button', {
                        key: 'undo',
                        type: 'button',
                        title: t('undo'),
                        'aria-label': t('undo'),
                        className: 'kas-pill-btn kas-pill-icon',
                        disabled: shapes.length === 0,
                        onClick: function () { setShapes(function (prev) { return prev.slice(0, -1) }) },
                      }, Icon('undo-2', 14)),
                      h('button', {
                        key: 'trash',
                        type: 'button',
                        title: t('clearDraw'),
                        'aria-label': t('clearDraw'),
                        className: 'kas-pill-btn kas-pill-icon',
                        disabled: shapes.length === 0,
                        onClick: function () { setShapes([]) },
                      }, Icon('trash-2', 14)),
                      h('button', {
                        key: 'exit',
                        type: 'button',
                        title: t('exitAnnotate'),
                        'aria-label': t('exitAnnotate'),
                        className: 'kas-pill-btn kas-pill-icon',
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
          { className: 'kas-dock' },
          hasApp && status.kind === 'err'
            ? h('div', { className: 'kas-dock-error', role: 'alert' }, status.text)
            : null,

          showErrors && runtimeErrors.length > 0
            ? h(
                'div',
                { className: 'kas-err-drawer' },
                runtimeErrors.map(function (err, idx) {
                  return h('div', { key: idx, className: 'kas-err-row' }, '[' + err.kind + '] ' + err.message)
                }),
                h(
                  'div',
                  null,
                  h(
                    'button',
                    { type: 'button', className: 'kas-action-btn', onClick: function () { sendToChat(true) } },
                    Icon('send', 14),
                    h('span', null, t('sendErrors')),
                  ),
                ),
              )
            : null,

          pickedElements.length > 0
            ? h(
                'div',
                { className: 'kas-chips' },
                pickedElements.map(function (el) {
                  var fullTitle = el.selector + (el.sourceHint ? ' (' + el.sourceHint + ')' : '')
                  return h(
                    'span',
                    { key: el.uid, className: 'kas-chip', title: fullTitle },
                    Icon('crosshair', 12),
                    h('span', { className: 'kas-chip-lbl' }, el.label || el.selector),
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'kas-chip-x',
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
            { className: 'kas-composer' },
            h('textarea', {
              className: 'kas-textarea',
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
                    className: 'kas-action-btn',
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
                className: 'kas-action-btn kas-action-primary',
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
            { className: 'kas-sr-only', 'aria-live': 'polite' },
            status.text,
          ),
        ),
      )
    }

