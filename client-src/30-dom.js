    function findComposerEditor() {
      var nodes = document.querySelectorAll(
        '[data-composer-input], [data-lexical-editor="true"], [contenteditable="true"], textarea',
      )
      var best = null
      var bestScore = -1
      for (var i = 0; i < nodes.length; i += 1) {
        var node = nodes[i]
        if (node.closest && node.closest('.kas-root')) continue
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

