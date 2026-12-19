import { Router, type IRouter } from "express";

// Synthetic "customer site" preview page. Inlined as a string so the
// esbuild bundler doesn't have to copy a sibling .html into dist/.
//
// SECURITY: this page intentionally accepts only `bot=<publicId>` (charset-
// validated) plus optional color/position/label/basePath. Script src and
// chat URL are *constructed* from window.location.origin — we never accept
// a raw script or chat URL, which prevents reflected-XSS via crafted preview
// links (e.g. an attacker sending `?script=https://evil.tld/x.js` to a
// logged-in owner).
const PREVIEW_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Embed preview: Cited Docs Chatbot</title>
<style>
  body { margin:0; font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; background: #f8fafc; color: #0f172a; }
  .frame { max-width: 880px; margin: 0 auto; padding: 64px 24px; }
  .badge { display:inline-block; font-size:11px; padding:4px 10px; border-radius:9999px; background:#eef2ff; color:#4338ca; font-weight:600; letter-spacing:.04em; text-transform:uppercase; }
  h1 { font-size: 38px; line-height:1.15; margin: 16px 0 12px; letter-spacing:-0.02em; }
  p.lead { font-size: 17px; color:#475569; line-height:1.6; max-width: 60ch; }
  .card { background:#fff; border:1px solid #e2e8f0; border-radius:14px; padding:24px; margin: 28px 0; box-shadow: 0 4px 12px rgba(15,23,42,.04); }
  .card h2 { margin: 0 0 8px; font-size: 20px; }
  .card p  { margin: 0; color:#64748b; font-size:14px; line-height:1.6; }
  .row { display:flex; gap:14px; flex-wrap:wrap; }
  .row > .card { flex:1 1 240px; margin: 0; }
  .err { margin-top:48px; padding:16px 20px; background:#fee2e2; border:1px solid #fca5a5; border-radius:10px; color:#7f1d1d; font:13px system-ui; }
  footer { margin-top: 64px; text-align:center; color:#94a3b8; font-size:12px; }
</style>
</head>
<body>
<div class="frame">
  <span class="badge">Sample customer site</span>
  <h1>Acme Widgets</h1>
  <p class="lead">
    This made-up page shows how your chat bubble looks on someone else's
    site. Click the chat bubble in the bottom corner to open the panel your
    visitors will see.
  </p>
  <div class="card">
    <h2>What visitors get</h2>
    <p>The script adds one floating button to the page. Clicking it loads your bot in an iframe in compact mode, with the same streaming chat, citations and feedback buttons as the full chat page.</p>
  </div>
  <div class="row">
    <div class="card"><h2>One script tag</h2><p>Paste one <code>&lt;script&gt;</code> tag. There is nothing to install or build.</p></div>
    <div class="card"><h2>Your colors</h2><p>The bubble uses the bot&rsquo;s accent color. You can change its position and label.</p></div>
    <div class="card"><h2>Loads on click</h2><p>The iframe loads only after a visitor opens the bubble, so the host page stays fast.</p></div>
  </div>
  <footer>Powered by Cited Docs Chatbot. This page exists only to preview the embed.</footer>
</div>
<script>
  (function () {
    var p = new URLSearchParams(window.location.search);
    var bot = p.get('bot');
    if (!bot || !/^[a-z0-9-]{1,64}$/.test(bot)) {
      var w = document.createElement('div');
      w.className = 'err';
      w.textContent = 'Missing or invalid ?bot= parameter (expected a bot publicId).';
      document.querySelector('.frame').appendChild(w);
      return;
    }
    var rawBase = p.get('basePath') || '';
    var base = /^\\/[A-Za-z0-9_\\-/]*$/.test(rawBase) ? rawBase.replace(/\\/$/, '') : '';
    var chatUrl = window.location.origin + base + '/chat/' + encodeURIComponent(bot) + '?embed=1';
    var scriptUrl = window.location.origin + '/api/embed/v1.js';
    var s = document.createElement('script');
    s.src = scriptUrl;
    s.setAttribute('data-chat-url', chatUrl);
    var color = p.get('color');
    if (color && /^#[0-9a-fA-F]{3,8}$/.test(color)) s.setAttribute('data-color', color);
    var pos = p.get('position');
    if (pos === 'bottom-right' || pos === 'bottom-left') s.setAttribute('data-position', pos);
    var label = p.get('label');
    if (label) s.setAttribute('data-label', label.slice(0, 80));
    s.async = true;
    document.body.appendChild(s);
  })();
</script>
</body>
</html>`;

/**
 * Serves the customer-facing embed script. Customers paste a single
 * `<script src=".../api/embed/v1.js" data-...>` tag onto their own site;
 * that script injects a chat bubble that opens an iframe pointing back to
 * our hosted public chat page in `?embed=1` mode.
 *
 * The script is intentionally vanilla JS (no bundler, no framework) so it
 * runs on any host site — Webflow, Shopify, plain HTML, you name it.
 *
 * Versioned at /v1 so we can ship breaking changes later without breaking
 * already-deployed snippets.
 */
const router: IRouter = Router();

const EMBED_SCRIPT_V1 = `/* Cited Docs Chatbot embed widget v1 */
(function () {
  var script = document.currentScript;
  if (!script) {
    var scripts = document.getElementsByTagName('script');
    for (var i = scripts.length - 1; i >= 0; i--) {
      if ((scripts[i].src || '').indexOf('/embed/v1.js') !== -1) { script = scripts[i]; break; }
    }
  }
  if (!script) { console.warn('[Cited Docs Chatbot] embed script tag not found'); return; }
  if (window.__citedDocsEmbedLoaded) return;
  window.__citedDocsEmbedLoaded = true;

  var chatUrl = script.getAttribute('data-chat-url');
  if (!chatUrl) { console.warn('[Cited Docs Chatbot] data-chat-url is required'); return; }
  var color = script.getAttribute('data-color') || '#6366f1';
  var position = (script.getAttribute('data-position') || 'bottom-right').toLowerCase();
  var label = script.getAttribute('data-label') || 'Chat with us';
  var sideRight = position.indexOf('left') === -1;
  var sideStyle = sideRight ? 'right: 20px;' : 'left: 20px;';

  var STYLE_ID = 'cdc-embed-style';
  if (!document.getElementById(STYLE_ID)) {
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
      '#cdc-bubble{position:fixed;bottom:20px;' + sideStyle + 'z-index:2147483646;width:60px;height:60px;border-radius:9999px;border:none;cursor:pointer;background:' + color + ';color:#fff;box-shadow:0 8px 24px rgba(0,0,0,.18);display:flex;align-items:center;justify-content:center;transition:transform .15s ease,box-shadow .15s ease;}',
      '#cdc-bubble:hover{transform:translateY(-2px);box-shadow:0 12px 28px rgba(0,0,0,.22);}',
      '#cdc-bubble:active{transform:translateY(0);}',
      '#cdc-bubble svg{width:28px;height:28px;}',
      '#cdc-frame-wrap{position:fixed;bottom:92px;' + sideStyle + 'z-index:2147483647;width:380px;max-width:calc(100vw - 32px);height:580px;max-height:calc(100vh - 120px);background:#fff;border-radius:16px;box-shadow:0 24px 64px rgba(0,0,0,.24),0 0 0 1px rgba(0,0,0,.06);display:none;flex-direction:column;overflow:hidden;animation:cdc-pop .18s ease-out;}',
      '#cdc-frame-wrap.cdc-open{display:flex;}',
      '@keyframes cdc-pop{from{opacity:0;transform:translateY(8px) scale(.98);}to{opacity:1;transform:translateY(0) scale(1);}}',
      '#cdc-frame-header{height:42px;flex-shrink:0;display:flex;align-items:center;justify-content:space-between;padding:0 14px;background:' + color + ';color:#fff;font:600 13px system-ui,-apple-system,Segoe UI,sans-serif;}',
      '#cdc-frame-close{background:transparent;border:none;color:#fff;font-size:22px;line-height:1;cursor:pointer;padding:4px 8px;border-radius:6px;opacity:.85;}',
      '#cdc-frame-close:hover{opacity:1;background:rgba(255,255,255,.15);}',
      '#cdc-frame{flex:1;width:100%;border:none;background:#fff;}',
      '@media (max-width:480px){#cdc-frame-wrap{width:calc(100vw - 16px);height:calc(100vh - 96px);bottom:84px;right:8px;left:8px;}}'
    ].join('');
    document.head.appendChild(style);
  }

  // Wait for <body> if the script was placed in <head>. Many CMS themes
  // (Webflow, Shopify) inject third-party scripts before the body parses.
  if (!document.body) {
    document.addEventListener('DOMContentLoaded', mount, { once: true });
    return;
  }
  mount();

  function mount() {
  var bubble = document.createElement('button');
  bubble.id = 'cdc-bubble';
  bubble.type = 'button';
  bubble.setAttribute('aria-label', label);
  bubble.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>';

  var wrap = document.createElement('div');
  wrap.id = 'cdc-frame-wrap';

  var header = document.createElement('div');
  header.id = 'cdc-frame-header';
  var title = document.createElement('span');
  title.textContent = label;
  var close = document.createElement('button');
  close.id = 'cdc-frame-close';
  close.type = 'button';
  close.setAttribute('aria-label', 'Close chat');
  close.textContent = '\u00d7';
  header.appendChild(title);
  header.appendChild(close);

  var iframe = document.createElement('iframe');
  iframe.id = 'cdc-frame';
  iframe.setAttribute('title', label);
  iframe.setAttribute('allow', 'clipboard-write');
  // Lazy-load the iframe so we don't pay the cost until the user opens it.
  var iframeLoaded = false;

  wrap.appendChild(header);
  wrap.appendChild(iframe);
  document.body.appendChild(bubble);
  document.body.appendChild(wrap);

  var open = false;
  function setOpen(next) {
    open = next;
    if (open) {
      if (!iframeLoaded) { iframe.src = chatUrl; iframeLoaded = true; }
      wrap.classList.add('cdc-open');
      bubble.setAttribute('aria-expanded', 'true');
    } else {
      wrap.classList.remove('cdc-open');
      bubble.setAttribute('aria-expanded', 'false');
    }
  }
  bubble.addEventListener('click', function () { setOpen(!open); });
  close.addEventListener('click', function () { setOpen(false); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && open) setOpen(false);
  });
  } // end mount()
})();
`;

router.get("/embed/preview", (_req, res) => {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  // Mild caching so iterating in the editor doesn't get stuck on stale html.
  res.setHeader("Cache-Control", "public, max-age=60");
  res.send(PREVIEW_HTML);
});

router.get("/embed/v1.js", (_req, res) => {
  res.setHeader("Content-Type", "application/javascript; charset=utf-8");
  // 5-min cache. Short enough to roll out fixes quickly, long enough that
  // repeat visits to a customer's site don't re-hit our origin every time.
  res.setHeader("Cache-Control", "public, max-age=300");
  // The script is intended to be loaded cross-origin from any customer site.
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.send(EMBED_SCRIPT_V1);
});

export default router;
