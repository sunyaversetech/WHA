/*!
 * What's Happening Australia booking widget loader.
 *
 * Inline (a booking form in the page):
 *   <div class="wha-booking" data-business="your-business" data-theme="light" data-primary-color="000000"></div>
 *   <script src="https://whaustralia.com/embed.js" async></script>
 *
 * Floating button that opens the form in a popup:
 *   <script src="https://whaustralia.com/embed.js" data-business="your-business" data-mode="popup"
 *           data-button-text="Book now" async></script>
 *
 * Options (data- attributes): business (required), theme (light | dark),
 * primary-color (hex, no #), service-id, and for the popup button-text.
 * When a booking is made, the page gets a "wha:booking" event:
 *   document.addEventListener("wha:booking", function (e) { console.log(e.detail.bookingId); });
 *
 * No dependencies, nothing added to the page's own styles, one global (WHAEmbed).
 */
(function () {
  "use strict";
  if (typeof window === "undefined" || typeof document === "undefined") return;

  var script = document.currentScript;
  if (!script) {
    var all = document.querySelectorAll('script[src*="embed.js"]');
    script = all[all.length - 1] || null;
  }
  var origin;
  try {
    origin = new URL(script && script.src ? script.src : "", window.location.href).origin;
  } catch (e) {
    origin = "https://whaustralia.com";
  }
  if (origin === "null" || !/^https?:/.test(origin)) origin = "https://whaustralia.com";

  var frames = []; // { frame, host, slug, popup }
  var warn = function (message) {
    if (window.console && console.warn) console.warn("[WHA booking] " + message);
  };

  function attr(el, name) {
    var v = el.getAttribute("data-" + name);
    return v == null ? "" : String(v).trim();
  }

  function options(el) {
    var business = attr(el, "business");
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,119}$/.test(business)) return null;
    var color = attr(el, "primary-color").replace(/^#/, "");
    return {
      business: business,
      theme: attr(el, "theme") === "dark" ? "dark" : "light",
      color: /^([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(color) ? color : "",
      service: /^[A-Za-z0-9]{1,40}$/.test(attr(el, "service-id")) ? attr(el, "service-id") : "",
      buttonText: attr(el, "button-text").slice(0, 40) || "Book now",
    };
  }

  function address(o, popup) {
    var q = ["theme=" + o.theme];
    if (o.color) q.push("primaryColor=" + o.color);
    if (o.service) q.push("serviceId=" + encodeURIComponent(o.service));
    if (popup) q.push("mode=popup");
    return origin + "/embed/" + encodeURIComponent(o.business) + "?" + q.join("&");
  }

  function makeFrame(o, popup) {
    var f = document.createElement("iframe");
    f.src = address(o, popup);
    f.title = "Book online";
    f.setAttribute("allow", "payment *");
    f.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
    f.style.cssText = "display:block;width:100%;border:0;margin:0;padding:0;background:transparent;color-scheme:normal;";
    if (popup) {
      f.style.height = "100%";
    } else {
      f.setAttribute("scrolling", "no");
      f.setAttribute("loading", "lazy");
      f.style.overflow = "hidden";
      f.style.height = "560px";
    }
    f.addEventListener("load", function () {
      hello(f);
    });
    return f;
  }

  // Tell the widget which page it is on. The browser stamps the message with
  // this page's real address, which is what the widget checks.
  function hello(frame) {
    try {
      if (frame.contentWindow) frame.contentWindow.postMessage({ type: "WHA_EMBED_HELLO" }, origin);
    } catch (e) {
      /* the frame isn't ready: it asks again when it is */
    }
  }

  window.addEventListener("message", function (e) {
    if (e.origin !== origin || !e.data || typeof e.data !== "object") return;
    var entry = null;
    for (var i = 0; i < frames.length; i++) {
      if (frames[i].frame.contentWindow === e.source) {
        entry = frames[i];
        break;
      }
    }
    if (!entry) return;
    var type = e.data.type;
    if (type === "WHA_EMBED_READY") {
      hello(entry.frame);
    } else if (type === "WHA_EMBED_RESIZE") {
      var h = Number(e.data.height);
      if (!entry.popup && h > 0 && h < 20000) entry.frame.style.height = Math.ceil(h) + "px";
    } else if (type === "WHA_BOOKING_SUCCESS") {
      var detail = { bookingId: String(e.data.bookingId || ""), business: entry.slug };
      var event;
      try {
        event = new CustomEvent("wha:booking", { detail: detail, bubbles: true });
      } catch (err) {
        event = document.createEvent("CustomEvent");
        event.initCustomEvent("wha:booking", true, false, detail);
      }
      (entry.host && entry.host.isConnected ? entry.host : document).dispatchEvent(event);
    }
  });

  // ---- inline ----
  function mountInline(el) {
    if (el.getAttribute("data-wha-ready")) return;
    var o = options(el);
    if (!o) {
      warn('Skipped a booking widget: add data-business="your-business" to it.');
      return;
    }
    el.setAttribute("data-wha-ready", "1");
    var frame = makeFrame(o, false);
    el.appendChild(frame);
    frames.push({ frame: frame, host: el, slug: o.business, popup: false });
  }

  // ---- popup ----
  function mountPopup(el) {
    if (el.getAttribute("data-wha-ready")) return;
    var o = options(el);
    if (!o) {
      warn('Skipped the booking button: add data-business="your-business" to the script tag.');
      return;
    }
    el.setAttribute("data-wha-ready", "1");

    var host = document.createElement("div");
    host.setAttribute("data-wha-popup", o.business);
    // Its own style scope: the page's CSS can't reach in, and this CSS can't leak out.
    var rootNode = host.attachShadow ? host.attachShadow({ mode: "open" }) : host;
    var fill = o.color ? "#" + o.color : o.theme === "dark" ? "#f2f5f9" : "#0b2545";
    var n = parseInt((o.color.length === 3 ? o.color.replace(/(.)/g, "$1$1") : o.color) || (o.theme === "dark" ? "f2f5f9" : "0b2545"), 16);
    var light = (0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255 > 0.6;
    var ink = light ? "#0b1b33" : "#ffffff";
    var panel = o.theme === "dark" ? "#10161f" : "#ffffff";

    var style = document.createElement("style");
    style.textContent =
      ":host{all:initial}" +
      ".b{position:fixed;right:20px;bottom:20px;z-index:2147483000;min-height:48px;padding:0 22px;border-radius:999px;" +
      "border:1px solid rgba(127,127,127,.35);background:" + fill + ";color:" + ink + ";" +
      "font:700 15px/1 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;cursor:pointer;box-shadow:0 8px 24px rgba(3,19,39,.25)}" +
      ".b:focus-visible,.x:focus-visible{outline:3px solid #4c9ffe;outline-offset:2px}" +
      ".o{position:fixed;inset:0;z-index:2147483001;display:none;align-items:center;justify-content:center;background:rgba(6,14,26,.6);padding:16px}" +
      ".o.open{display:flex}" +
      ".p{position:relative;width:100%;max-width:520px;height:min(760px,calc(100vh - 32px));height:min(760px,calc(100dvh - 32px));" +
      "background:" + panel + ";border-radius:18px;overflow:hidden;box-shadow:0 30px 80px rgba(0,0,0,.4)}" +
      ".x{position:absolute;top:10px;right:10px;z-index:1;width:40px;height:40px;border-radius:999px;border:1px solid rgba(127,127,127,.35);" +
      "background:" + panel + ";color:" + (o.theme === "dark" ? "#f2f5f9" : "#0b1b33") + ";font:400 24px/1 system-ui,sans-serif;cursor:pointer}" +
      "@media (max-width:560px){.o{padding:0}.p{max-width:none;height:100vh;height:100dvh;border-radius:0}}" +
      "@media (prefers-reduced-motion:no-preference){.o.open .p{animation:i .18s ease-out}}" +
      "@keyframes i{from{transform:translateY(12px);opacity:0}to{transform:none;opacity:1}}";

    var button = document.createElement("button");
    button.type = "button";
    button.className = "b";
    button.textContent = o.buttonText;
    button.setAttribute("aria-haspopup", "dialog");

    var overlay = document.createElement("div");
    overlay.className = "o";
    var dialog = document.createElement("div");
    dialog.className = "p";
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("aria-label", "Book online");
    var close = document.createElement("button");
    close.type = "button";
    close.className = "x";
    close.setAttribute("aria-label", "Close");
    close.textContent = "\u00d7";
    dialog.appendChild(close);
    overlay.appendChild(dialog);

    rootNode.appendChild(style);
    rootNode.appendChild(button);
    rootNode.appendChild(overlay);
    document.body.appendChild(host);

    var frame = null;
    var pageOverflow = "";
    var isOpen = false;

    function open() {
      if (isOpen) return;
      isOpen = true;
      if (!frame) {
        // Made on first use, so the page doesn't load the form until it's wanted.
        frame = makeFrame(o, true);
        dialog.appendChild(frame);
        frames.push({ frame: frame, host: host, slug: o.business, popup: true });
      }
      pageOverflow = document.documentElement.style.overflow;
      document.documentElement.style.overflow = "hidden";
      overlay.className = "o open";
      button.setAttribute("aria-expanded", "true");
      close.focus();
    }
    function shut() {
      if (!isOpen) return;
      isOpen = false;
      overlay.className = "o";
      document.documentElement.style.overflow = pageOverflow;
      button.setAttribute("aria-expanded", "false");
      button.focus();
    }

    button.addEventListener("click", open);
    close.addEventListener("click", shut);
    overlay.addEventListener("mousedown", function (e) {
      if (e.target === overlay) shut();
    });
    document.addEventListener("keydown", function (e) {
      if (!isOpen) return;
      if (e.key === "Escape" || e.key === "Esc") {
        shut();
      } else if (e.key === "Tab") {
        // Keep the keyboard inside the popup: the close button and the form.
        var active = rootNode.activeElement || document.activeElement;
        if (e.shiftKey && active === close) {
          e.preventDefault();
          if (frame) frame.focus();
        } else if (!e.shiftKey && active === frame) {
          e.preventDefault();
          close.focus();
        }
      }
    });

    popups[o.business] = { open: open, close: shut };
  }

  var popups = {};

  function init() {
    var scripts = document.querySelectorAll('script[data-business][data-mode="popup"]');
    for (var i = 0; i < scripts.length; i++) mountPopup(scripts[i]);
    var boxes = document.querySelectorAll("#wha-booking, .wha-booking, [data-wha-booking]");
    for (var j = 0; j < boxes.length; j++) {
      if (boxes[j].tagName !== "SCRIPT") mountInline(boxes[j]);
    }
  }

  var api = window.WHAEmbed || {};
  if (api.loaded) {
    // Included twice: the first copy already listens. Just pick up new widgets.
    api.init();
    return;
  }
  api.loaded = true;
  /** Look again for widgets (after a page adds one without reloading). */
  api.init = init;
  /** Open or close a popup from your own button: WHAEmbed.open("your-business"). */
  api.open = function (business) {
    var p = popups[business] || popups[Object.keys(popups)[0]];
    if (p) p.open();
  };
  api.close = function (business) {
    var p = popups[business] || popups[Object.keys(popups)[0]];
    if (p) p.close();
  };
  window.WHAEmbed = api;

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
