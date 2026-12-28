/**
 * Shared preview helper exports.
 *
 * Path-mounted rewriting and the legacy same-origin preview proxy were removed
 * in favor of the isolated preview-origin server (`host/preview-origin.js`).
 * These helpers are re-exported for compatibility with callers/tests.
 *
 * @module kentaur-ai-studio/host/proxy
 */

export {
  filterInboundCookies,
  filterSetCookieHeaders,
  injectBridgeScript,
  rewritePreviewLocationHeader,
} from './preview-origin.js'
