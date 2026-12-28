    function buildPreviewUrl(origin, rawPath) {
      if (!origin) return ''
      var clean = rawPath && rawPath.startsWith('/') ? rawPath : '/' + (rawPath || '')
      var sep = clean.indexOf('?') === -1 ? '?' : '&'
      return String(origin).replace(/\/$/, '') + clean + sep + '_kas=' + Date.now()
    }

    function cleanPreviewPath(pathname, search) {
      var cleanSearch = ''
      if (search && search.length > 1) {
        try {
          var params = new URLSearchParams(search.slice(1))
          params.delete('_kas')
          var str = params.toString()
          if (str) cleanSearch = '?' + str
        } catch (_) {
          cleanSearch = search
        }
      }
      var p = pathname || '/'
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

