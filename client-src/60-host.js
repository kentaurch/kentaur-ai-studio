    function applyHostTabFix() {
      if (typeof document === 'undefined' || !document.head) return function () {}
      var STYLE_ID = 'kentaur-ai-studio-tab-fix'
      var style = document.getElementById(STYLE_ID)
      if (!style) {
        style = document.createElement('style')
        style.id = STYLE_ID
        style.textContent = [
          '[data-kentaur-ai-studio-tab]{padding-right:30px !important}',
          '[data-kentaur-ai-studio-tab] [class*="tabTitle"]{mask-image:none !important;-webkit-mask-image:none !important;overflow:visible !important}',
        ].join('\n')
        document.head.appendChild(style)
      }
      function markStudioTabs() {
        try {
          var tabs = document.querySelectorAll('[data-dockkit-tab]')
          for (var i = 0; i < tabs.length; i += 1) {
            var el = tabs[i]
            var text = String(el.textContent || '')
            if (text.indexOf('Kentaur AI Studio') !== -1 && el.getAttribute('data-kentaur-ai-studio-tab') !== '1') {
              el.setAttribute('data-kentaur-ai-studio-tab', '1')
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
          var tabs = document.querySelectorAll('[data-kentaur-ai-studio-tab]')
          for (var i = 0; i < tabs.length; i += 1) tabs[i].removeAttribute('data-kentaur-ai-studio-tab')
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
      }, 'kentaur-ai-studio: locale')

      ctx.effect(function () {
        return applyHostTabFix()
      }, 'kentaur-ai-studio: host tab title fix')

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
      }, 'kentaur-ai-studio: tab type')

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
      }, 'kentaur-ai-studio: tab body')
    }

    exports.apply = apply
    exports.inject = ['slots', 'locale', 'sidebarRightTabs']
    return exports
  },
})
