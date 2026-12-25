"use strict";

// --- Early theme ---
// Jellyfin asks for the custom CSS late: once it has started, and only from its own memory if the
// last visit is less than a day old. Until then its original look shows. This asks for the same
// CSS as soon as the page opens, then leaves the place to the copy Jellyfin puts itself.
(function () {
  var GIVE_UP = 30000;
  var early = null;

  // Settings > Display > "Disable server-provided custom CSS code", for the last user of this device.
  function turnedOff() {
    try {
      var servers = JSON.parse(localStorage.getItem("jellyfin_credentials")).Servers;
      var last = servers.sort(function (a, b) { return (b.DateLastAccessed || 0) - (a.DateLastAccessed || 0); })[0];
      return localStorage.getItem(last.UserId + "-disableCustomCss") === "true";
    } catch (e) {
      return false; // nobody has signed in here yet
    }
  }

  function isLoaded(style) {
    try {
      return Array.prototype.every.call(style.sheet.cssRules, function (rule) {
        return rule.type !== 3 || !!rule.styleSheet; // 3: @import
      });
    } catch (e) {
      return false;
    }
  }

  function show(css) {
    early = document.createElement("style");
    early.textContent = css;
    document.body.insertBefore(early, document.body.firstChild);

    var ready = 0, started = 0;
    var timer = setInterval(function () {
      if (!started && window.ApiClient) started = Date.now();
      var own = Array.prototype.some.call(document.querySelectorAll("style"), function (style) {
        return style !== early && style.textContent === css && isLoaded(style);
      });
      ready = own ? ready + 1 : 0;
      // Twice in a row: some browsers announce an import before it is applied.
      if (ready < 2 && !(started && Date.now() - started > GIVE_UP)) return;
      clearInterval(timer);
      early.remove();
    }, 1000);
  }

  try {
    if (turnedOff()) return;
    var request = new XMLHttpRequest();
    request.open("GET", new URL("../../Branding/Css", document.currentScript.src).href);
    request.onload = function () {
      var isCss = /^text\/css/i.test(request.getResponseHeader("Content-Type") || "");
      if (request.status === 200 && isCss && request.responseText.trim()) show(request.responseText);
    };
    request.send();
  } catch (e) {
    // Jellyfin shows the theme by itself, only later.
  }
})();
// --- End of early theme ---

(function () {
  var STYLE_ID = "abyss-spotlight-frame-style";
  var FRAME_CLASS = "featurediframe";

  // The version is part of each address: Jellyfin lets browsers keep these files for a while,
  // and an old one next to a new one breaks the banner. scripts/set-version.sh writes it.
  var spotlightFile = "spotlight.html?v=1.2.0";
  var spotlightUrl = "ui/" + spotlightFile;
  try {
    var cs = document.currentScript;
    if (cs && cs.src) {
      spotlightUrl = new URL(spotlightFile, cs.src).href;
    }
  } catch (e) {
    // Fall back to the relative default above.
  }

  var lifecycleObserver = null;
  var lifecycleCleanup = function () { };
  var currentIndexPage = null;
  var currentHomeTab = null;
  var currentFavoritesTab = null;
  var currentIframe = null;
  var backdropOverlay = null;
  var backdropLayerA = null;
  var backdropLayerB = null;
  var activeBackdropLayer = null;

  function safe(fn) {
    // Runs fn and swallows/reports any error so one failure never kills the loader.
    try {
      fn();
    } catch (err) {
      try {
        console.warn("[abyss-spotlight]", err);
      } catch (e2) {
        // console unavailable, nothing more we can do
      }
    }
  }

  var BACKDROP_SELECTOR = ".backdropContainer .backdropImage";
  var BACKDROP_MARK_ATTR = "data-abyss-spotlight-backdrop";

  function applySpotlightBackdrop(url) {
    if (!url) { clearSpotlightBackdrop(); return; }
    safe(function () {
      var els = document.querySelectorAll(BACKDROP_SELECTOR);
      for (var i = 0; i < els.length; i++) {
        els[i].setAttribute(BACKDROP_MARK_ATTR, "true");
        els[i].style.backgroundImage = 'url("' + url + '")';
      }
    });
  }

  function clearSpotlightBackdrop() {
    safe(function () {
      var els = document.querySelectorAll(BACKDROP_SELECTOR + "[" + BACKDROP_MARK_ATTR + "]");
      for (var i = 0; i < els.length; i++) {
        els[i].style.backgroundImage = "";
        els[i].removeAttribute(BACKDROP_MARK_ATTR);
      }
    });
  }

  function clearSpotlightLifecycle() {
    safe(lifecycleCleanup);
    lifecycleCleanup = function () { };
    lifecycleObserver = null;
    currentIndexPage = null;
    currentHomeTab = null;
    currentFavoritesTab = null;
    currentIframe = null;
    currentSync = null;
    document.documentElement.classList.remove("abyss-spotlight-visible");
    clearSpotlightBackdrop();
  }

  function installFrameStyle() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent =
      "#indexPage.abyss-spotlight-active { padding: 0 !important; }" +
      "#homeTab.abyss-spotlight-active { padding: 0 !important; margin: 0 !important; }" +
      "." + FRAME_CLASS + " { width:100%;display:block;border:0;margin:0;padding:0;height:70vh;height:70svh;min-height:420px;max-height:680px; }" +
      "." + FRAME_CLASS + ":focus { outline: none; }" +
      "@media (min-width:1400px) { ." + FRAME_CLASS + " { height:72vh;max-height:760px; } }" +
      "@media (min-width:1920px) { ." + FRAME_CLASS + " { height:68vh;max-height:860px; } }" +
      // Computers: as high as the window, with the first row over its foot (--foot in spotlight.css)
      "@media (min-width:900px) and (hover:hover) and (pointer:fine) {" +
      " .layout-desktop ." + FRAME_CLASS + " { height:100vh;min-height:560px;max-height:1100px; }" +
      " .layout-desktop ." + FRAME_CLASS + ":not([style*='none']) + .sections { position:relative;z-index:1;margin-top:calc(-12vw - 85px); } }" +
      "@media (min-width:1600px) and (hover:hover) and (pointer:fine) {" +
      " .layout-desktop ." + FRAME_CLASS + ":not([style*='none']) + .sections { margin-top:calc(-9.8vw - 85px); } }" +
      "@media (min-width:900px) and (hover:hover) and (pointer:fine) and (max-height:700px) {" +
      " .layout-desktop ." + FRAME_CLASS + ":not([style*='none']) + .sections { margin-top:-110px; } }" +
      "@media (max-width:1024px) and (orientation:portrait) and (hover:none) and (pointer:coarse) { ." + FRAME_CLASS + " { height:90vh;height:90svh;min-height:320px;max-height:720px; } }" +
      "@media (max-width:1024px) and (orientation:landscape) and (hover:none) and (pointer:coarse) { ." + FRAME_CLASS + " { height:100vh;height:100svh;min-height:280px;max-height:420px; } }" +
      "@media (max-width:600px) and (orientation:portrait) and (hover:none) and (pointer:coarse) { ." + FRAME_CLASS + " { height:90vh;height:90svh;min-height:260px;max-height:720px; } }" +
      "@media (max-width:900px) and (orientation:landscape) and (max-height:500px) and (hover:none) and (pointer:coarse) { ." + FRAME_CLASS + " { height:100vh;height:100svh;min-height:200px; } }";
    document.head.appendChild(style);
  }

  function installBackdropOverlay() {
    if (backdropOverlay) return;
    var container = document.querySelector(".backdropContainer");
    if (!container || !container.parentNode) return;

    backdropOverlay = document.createElement("div");
    backdropOverlay.id = "abyss-spotlight-backdrop";
    backdropLayerA = document.createElement("div");
    backdropLayerB = document.createElement("div");
    backdropLayerA.className = "abyss-spotlight-backdrop-layer";
    backdropLayerB.className = "abyss-spotlight-backdrop-layer";
    backdropOverlay.appendChild(backdropLayerA);
    backdropOverlay.appendChild(backdropLayerB);

    container.parentNode.insertBefore(backdropOverlay, container.nextSibling);

    var style = document.createElement("style");
    style.id = "abyss-spotlight-backdrop-style";
    style.textContent =
      "#abyss-spotlight-backdrop{position:fixed;inset:0;pointer-events:none;opacity:0;transition:opacity .6s ease;}" +
      "html.abyss-spotlight-visible #abyss-spotlight-backdrop{opacity:1;}" +
      ".abyss-spotlight-backdrop-layer{position:absolute;inset:0;background-size:cover;background-position:center;opacity:0;" +
      "transition:opacity .9s ease;filter:blur(var(--abyss-backdrop-blur,23px)) saturate(120%) contrast(120%) brightness(25%);}" +
      ".abyss-spotlight-backdrop-layer.is-active{opacity:1;}";
    document.head.appendChild(style);
  }

  function setSpotlightBackdrop(url) {
    if (!url || !backdropOverlay) return;
    safe(function () {
      var incoming = activeBackdropLayer === backdropLayerA ? backdropLayerB : backdropLayerA;
      var outgoing = activeBackdropLayer;

      var img = new Image();
      img.onload = function () {
        safe(function () {
          incoming.style.backgroundImage = 'url("' + url + '")';
          requestAnimationFrame(function () {
            incoming.classList.add("is-active");
            if (outgoing && outgoing !== incoming) {
              setTimeout(function () {
                outgoing.classList.remove("is-active");
              }, 50);
            }
          });
          activeBackdropLayer = incoming;
        });
      };
      img.src = url;
    });
  }

  function postToFrame(iframe, action) {
    if (!iframe || !iframe.contentWindow) return;
    var targetOrigin = "*";
    try {
      if (window.location && window.location.origin && window.location.origin !== "null") {
        targetOrigin = window.location.origin;
      }
    } catch (e) {
      // keep "*" fallback
    }
    safe(function () {
      iframe.contentWindow.postMessage({ type: "abyss-spotlight", action: action }, targetOrigin);
    });
  }


  // What Jellyfin itself lets the remote reach: links, buttons and fields need no class.
  var FOCUSABLE_SELECTOR = ["input", "textarea", "select", "button", "a"].map(function (tag) {
    return tag + ':not([tabindex="-1"]):not(:disabled)';
  }).join(",") + ",.focusable";

  function isEditableElement(el) {
    var tag = el && el.tagName;
    return tag === "INPUT" || tag === "TEXTAREA" || (el && el.isContentEditable);
  }

  function focusablesOutside(iframe) {
    return Array.prototype.slice.call(document.querySelectorAll(FOCUSABLE_SELECTOR)).filter(function (el) {
      if (el === iframe || el.offsetParent === null && window.getComputedStyle(el).position !== "fixed") return false;
      var r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && window.getComputedStyle(el).visibility !== "hidden";
    });
  }

  function isPast(rect, origin, direction) {
    return direction === "down" ? rect.top >= origin.bottom - 4 : rect.bottom <= origin.top + 4;
  }

  // The closest row first, then the closest element of that row.
  function nearestFocusable(origin, direction, pool) {
    var down = direction === "down";
    var originX = origin.left + origin.width / 2;
    var next = pool.map(function (el) {
      return { el: el, rect: el.getBoundingClientRect() };
    }).filter(function (item) {
      return isPast(item.rect, origin, direction);
    }).sort(function (a, b) {
      return down ? a.rect.top - b.rect.top : b.rect.bottom - a.rect.bottom;
    });
    if (!next.length) return null;
    var row = next[0].rect;
    function distance(item) {
      return Math.abs(item.rect.left + item.rect.width / 2 - originX);
    }
    return next.filter(function (item) {
      return item.rect.top < row.bottom && item.rect.bottom > row.top;
    }).sort(function (a, b) {
      return distance(a) - distance(b);
    })[0].el;
  }

  // The banner lies under the header and the tabs: it comes right after them on the way
  // down, and right before them on the way up.
  function isBannerNext(iframe, origin, direction) {
    var banner = iframe.getBoundingClientRect();
    if (!banner.height) return false;
    var below = origin.top >= banner.bottom - 4;
    if (direction === "up" ? !below : below) return false;
    return !focusablesOutside(iframe).some(function (el) {
      var r = el.getBoundingClientRect();
      if (!isPast(r, origin, direction)) return false;
      return direction === "up" ? r.top >= banner.bottom - 4 : r.top < banner.bottom - 4;
    });
  }

  document.addEventListener("keydown", function (event) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    if (!document.documentElement.classList.contains("layout-tv")) return;
    if (!currentIframe || !currentIframe.isConnected) return;
    var active = document.activeElement;
    if (!active || active === document.body || active === currentIframe || isEditableElement(active)) return;
    if (document.querySelector(".dialogContainer .dialog.opened")) return;

    if (isBannerNext(currentIframe, active.getBoundingClientRect(), event.key === "ArrowDown" ? "down" : "up")) {
      event.preventDefault();
      event.stopPropagation();
      safe(function () { currentIframe.focus(); });
      postToFrame(currentIframe, "tv-focus");
    }
  }, true); // capture phase... runs before Jellyfin's own keydown handling

  // `from` is the button in use inside the banner, so that focus lands next to it.
  function leaveSpotlight(iframe, direction, from) {
    var frame = iframe.getBoundingClientRect();
    if (!frame.height) return;
    var origin = from ? {
      left: frame.left + from.left,
      width: from.width,
      top: frame.top + from.top,
      bottom: frame.top + from.bottom
    } : frame;
    var nearest = nearestFocusable(origin, direction, focusablesOutside(iframe));
    if (nearest) nearest.focus();
    else postToFrame(iframe, "tv-stay");
  }

  window.addEventListener("message", function (event) {
    if (!currentIframe || event.source !== currentIframe.contentWindow) return;
    if (!event.data || event.data.type !== "abyss-spotlight") return;
    if (event.data.action === "leave") {
      safe(function () {
        leaveSpotlight(currentIframe, event.data.direction || "down", event.data.from);
      });
      return;
    }
    if (event.data.action === "backdrop-sync") {
      if (document.documentElement.classList.contains("abyss-spotlight-visible")) {
        setSpotlightBackdrop(event.data.url);
      }
      return;
    }
  });

  function isRouteVisible(indexPage, homeTab) {
    if (!indexPage || !indexPage.isConnected || !homeTab || !homeTab.isConnected) return false;
    if (document.hidden) return false;
    if (indexPage.classList.contains("hide") || indexPage.hidden) return false;
    var style = window.getComputedStyle(homeTab);
    if (style.display === "none" || style.visibility === "hidden") return false;
    return homeTab.offsetParent !== null || homeTab.getClientRects().length > 0;
  }

  function connectLifecycle(indexPage, homeTab, favoritesTab, iframe) {
    safe(lifecycleCleanup);
    var lastAction = "";

    var sync = function () {
      safe(function () {
        if (!iframe || !iframe.isConnected) {
          clearSpotlightLifecycle();
          return;
        }
        var favoritesActive = !!(favoritesTab && favoritesTab.classList && favoritesTab.classList.contains("is-active"));
        var active = isRouteVisible(indexPage, homeTab) && !favoritesActive;
        var action = active ? "resume" : "pause";
        document.documentElement.classList.toggle("abyss-spotlight-visible", active);
        iframe.style.display = active ? "block" : "none";
        if (action !== lastAction) {
          postToFrame(iframe, action);
          lastAction = action;
          if (action === "pause") clearSpotlightBackdrop();
        }
      });
    };

    if (typeof MutationObserver === "function") {
      safe(function () {
        lifecycleObserver = new MutationObserver(sync);
        lifecycleObserver.observe(indexPage, { attributes: true, attributeFilter: ["class", "hidden"] });
        lifecycleObserver.observe(homeTab, { attributes: true, attributeFilter: ["class", "style"] });
        if (favoritesTab) lifecycleObserver.observe(favoritesTab, { attributes: true, attributeFilter: ["class"] });
        var ancestor = indexPage.parentElement;
        while (ancestor) {
          lifecycleObserver.observe(ancestor, { attributes: true, attributeFilter: ["class", "hidden", "style"] });
          if (ancestor === document.body) break;
          ancestor = ancestor.parentElement;
        }
      });
    }

    var handleLoad = function () {
      lastAction = "";
      sync();
    };
    iframe.addEventListener("load", handleLoad);
    document.addEventListener("visibilitychange", sync);

    lifecycleCleanup = function () {
      if (lifecycleObserver) safe(function () { lifecycleObserver.disconnect(); });
      iframe.removeEventListener("load", handleLoad);
      document.removeEventListener("visibilitychange", sync);
    };

    sync();

    return sync;
  }

  var currentSync = null;

  function findVisibleById(id) {
    var candidates = document.querySelectorAll('[id="' + id + '"]');
    for (var i = 0; i < candidates.length; i++) {
      var el = candidates[i];
      if (
        el.isConnected &&
        !el.classList.contains("hide") &&
        !el.hidden
      ) {
        return el;
      }
    }
    return candidates.length ? candidates[candidates.length - 1] : null;
  }

  function installSpotlight() {
    var installed = false;
    safe(function () {
      var indexPage = findVisibleById("indexPage");
      if (!indexPage) {
        clearSpotlightLifecycle();
        return;
      }
      var homeTab = indexPage.querySelector("#homeTab");
      if (!homeTab) {
        clearSpotlightLifecycle();
        return;
      }
      var favoritesTab = indexPage.querySelector("#favoritesTab");

      installFrameStyle();
      installBackdropOverlay();

      var iframe = homeTab.querySelector ? homeTab.querySelector("." + FRAME_CLASS) : null;
      if (!iframe) {
        iframe = document.createElement("iframe");
        iframe.className = FRAME_CLASS + " focusable";
        iframe.setAttribute("tabindex", "0");
        iframe.src = spotlightUrl;
        iframe.title = "Abyss Spotlight";
        var sections = homeTab.querySelector ? homeTab.querySelector(".sections") : null;
        homeTab.insertBefore(iframe, sections || homeTab.firstChild);
      }

      safe(function () {
        if (indexPage.classList) indexPage.classList.add("abyss-spotlight-active");
        if (homeTab.classList) homeTab.classList.add("abyss-spotlight-active");
      });

      if (
        indexPage !== currentIndexPage ||
        homeTab !== currentHomeTab ||
        favoritesTab !== currentFavoritesTab ||
        iframe !== currentIframe
      ) {
        currentIndexPage = indexPage;
        currentHomeTab = homeTab;
        currentFavoritesTab = favoritesTab;
        currentIframe = iframe;
        currentSync = connectLifecycle(indexPage, homeTab, favoritesTab, iframe);
      }
      installed = true;
    });
    return installed;
  }

  function boot() {
    var installScheduled = false;

    var scheduleInstall = function () {
      var alreadyGood =
        currentIndexPage && currentIndexPage.isConnected &&
        currentIndexPage === findVisibleById("indexPage") &&
        currentHomeTab && currentHomeTab.isConnected &&
        currentIframe && currentIframe.isConnected &&
        (!currentFavoritesTab || currentFavoritesTab.isConnected);
      if (alreadyGood) return;
      if (installScheduled) return;
      installScheduled = true;

      var run = function () {
        installScheduled = false;
        installSpotlight();
      };

      if (typeof requestAnimationFrame === "function") {
        requestAnimationFrame(run);
      } else {
        setTimeout(run, 16);
      }
    };

    if (typeof MutationObserver === "function" && document.body) {
      safe(function () {
        var observer = new MutationObserver(function () {
          scheduleInstall();
        });
        observer.observe(document.body, { childList: true, subtree: true });
      });
    }

    // Safety-net poll: re-verifies element connectivity and forces a fresh
    // visibility sync every 2s, so stale SPA navigation state self-corrects
    // without needing a hard refresh.
    setInterval(function () {
      scheduleInstall();
      if (currentSync) safe(currentSync);
    }, 2000);

    installSpotlight();
  }

  function start() {
    safe(function () {
      if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", boot, { once: true });
      } else {
        boot();
      }
    });
  }

  start();
})();
// Sliding active-tab pill (all emby-tabs bars: home Accueil/Favoris, libraries, ...).
// Independent from the Spotlight banner above; it only lives in this file because
// this is the one script Abyss injects into every page. It measures the active tab
// and exposes its box as CSS variables on the tab bar; abyss.css draws and animates
// the pill (.abyss-tabs-ready::before). Without this script tabs keep the static pill.
(function () {
  var SLIDER = ".emby-tabs-slider";
  var READY = "abyss-tabs-ready";
  var INSTANT = "abyss-tabs-instant";
  var scheduled = false;
  var resizeObserver = null;
  var observed = [];

  function safe(fn) {
    try {
      fn();
    } catch (err) {
      try { console.warn("[abyss-tabs]", err); } catch (e2) { /* no console */ }
    }
  }

  function round(n) {
    return Math.round(n * 100) / 100;
  }

  function place(slider) {
    var active = slider.querySelector(".emby-tab-button-active");
    if (!active || !slider.getClientRects().length || !active.offsetWidth) {
      // Hidden bar: forget the position so it reappears without sliding
      // from a stale tab.
      if (slider.classList.contains(READY)) {
        slider.classList.remove(READY);
        slider.removeAttribute("data-abyss-tab");
        slider._abyssActiveTab = null;
      }
      return;
    }
    if (resizeObserver && observed.indexOf(slider) === -1) {
      observed.push(slider);
      resizeObserver.observe(slider);
    }
    // Wait for the theme: until abyss.css applies, the tabs still have their
    // unstyled size. The ResizeObserver above calls back once it lands.
    if (window.getComputedStyle(slider).getPropertyValue("--abyss-tabs-pill").trim() !== "1") return;
    var s = slider.getBoundingClientRect();
    var a = active.getBoundingClientRect();
    var x = round(a.left - s.left - slider.clientLeft + slider.scrollLeft);
    var y = round(a.top - s.top - slider.clientTop + slider.scrollTop);
    var w = round(a.width);
    var h = round(a.height);
    var key = x + "," + y + "," + w + "," + h;
    if (slider.getAttribute("data-abyss-tab") === key) return;
    // Only a tab switch slides; first placement, font loads and resizes snap.
    var animate = slider.classList.contains(READY) && !!slider._abyssActiveTab && slider._abyssActiveTab !== active;
    if (!animate) slider.classList.add(INSTANT);
    slider.style.setProperty("--abyss-tab-x", x + "px");
    slider.style.setProperty("--abyss-tab-y", y + "px");
    slider.style.setProperty("--abyss-tab-w", w + "px");
    slider.style.setProperty("--abyss-tab-h", h + "px");
    slider.setAttribute("data-abyss-tab", key);
    slider._abyssActiveTab = active;
    slider.classList.add(READY);
    if (!animate) {
      // Commit the new position without a transition, then re-enable them.
      window.getComputedStyle(slider, "::before").getPropertyValue("transform");
      slider.classList.remove(INSTANT);
    }
  }

  function forgetDetached() {
    // Tab bars are recreated on navigation: stop observing the old ones.
    for (var i = observed.length - 1; i >= 0; i--) {
      if (!observed[i].isConnected) {
        resizeObserver.unobserve(observed[i]);
        observed.splice(i, 1);
      }
    }
  }

  function scan() {
    scheduled = false;
    if (resizeObserver) safe(forgetDetached);
    var sliders = document.querySelectorAll(SLIDER);
    for (var i = 0; i < sliders.length; i++) {
      (function (slider) { safe(function () { place(slider); }); })(sliders[i]);
    }
  }

  function schedule() {
    if (scheduled) return;
    scheduled = true;
    (window.requestAnimationFrame || setTimeout)(scan);
  }

  function onMutations(list) {
    // A tab switch (class change inside a tab bar) is handled at once so the
    // pill starts moving in the same frame as the text colour.
    for (var i = 0; i < list.length; i++) {
      var t = list[i].target;
      if (t && t.nodeType === 1 && t.closest && t.closest(SLIDER)) {
        scan();
        return;
      }
    }
    schedule();
  }

  function start() {
    safe(function () {
      if (typeof ResizeObserver === "function") resizeObserver = new ResizeObserver(schedule);
      new MutationObserver(onMutations).observe(document.body, {
        subtree: true, childList: true, attributes: true, attributeFilter: ["class"]
      });
      window.addEventListener("resize", schedule);
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(schedule);
      schedule();
    });
  }

  if (document.body) start();
  else document.addEventListener("DOMContentLoaded", start);
})();
// Episode list on the series page (desktop, TV and phone layouts), like streaming services do:
// season buttons and the episodes of the chosen season replace the season posters.
// Independent from the banner and the tab pill above. The rows reuse Jellyfin's own
// list markup inside an emby-itemscontainer, so play, details and the context menu
// are handled by Jellyfin itself. abyss.css styles the block and hides the posters
// (.abyss-episodes-ready); without the theme this script does nothing.
(function () {
  "use strict";

  var LIMIT = 10; // rows shown before "Show all" on a long season
  var MARKER = "--abyss-episodes";
  var TEXT = {
    en: { play: "Play", info: "Details", more: "More", all: "Show all {n} episodes" },
    fr: { play: "Lecture", info: "Informations", more: "Plus", all: "Afficher les {n} épisodes" },
    es: { play: "Reproducir", info: "Detalles", more: "Más", all: "Mostrar los {n} episodios" },
    de: { play: "Abspielen", info: "Details", more: "Mehr", all: "Alle {n} Folgen anzeigen" },
  };
  var run = 0;

  function text(key) {
    var lang = (document.documentElement.lang || "en").slice(0, 2).toLowerCase();
    return (TEXT[lang] || TEXT.en)[key];
  }

  function el(tag, cls, content) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (content != null) node.textContent = content;
    return node;
  }

  // Jellyfin registers its elements with the v0 polyfill: the type goes in as a string.
  function upgraded(tag, type) {
    var node = document.createElement(tag, type);
    node.setAttribute("is", type);
    return node;
  }

  function icon(name) {
    var span = el("span", "material-icons " + name);
    span.setAttribute("aria-hidden", "true");
    return span;
  }

  function currentPage() {
    return document.querySelector("#itemDetailPage:not(.hide)");
  }

  function shown(page) {
    return page.isConnected && !page.classList.contains("hide");
  }

  function currentId() {
    var match = /[?&]id=([0-9a-f]{32})/i.exec(location.hash);
    return match ? match[1].toLowerCase() : null;
  }

  function themed(section) {
    return getComputedStyle(section).getPropertyValue(MARKER).trim() === "1";
  }

  function clear(page) {
    var section = page.querySelector("#listChildrenCollapsible");
    if (section) section.classList.remove("abyss-episodes-ready");
    Array.prototype.forEach.call(page.querySelectorAll(".abyss-episodes"), function (old) {
      old.remove();
    });
  }

  function runtime(ticks) {
    if (!ticks) return "";
    var minutes = Math.max(1, Math.round(ticks / 600000000));
    var hours = Math.floor(minutes / 60);
    return hours ? hours + "h " + (minutes % 60) + "m" : minutes + "m";
  }

  function imageUrl(api, episode) {
    var tags = episode.ImageTags || {};
    var opts = { fillWidth: 500, fillHeight: 281, quality: 90 };
    if (tags.Primary) {
      opts.type = "Primary";
      opts.tag = tags.Primary;
      return api.getImageUrl(episode.Id, opts);
    }
    if (episode.ParentThumbItemId && episode.ParentThumbImageTag) {
      opts.type = "Thumb";
      opts.tag = episode.ParentThumbImageTag;
      return api.getImageUrl(episode.ParentThumbItemId, opts);
    }
    if (episode.ParentBackdropItemId && episode.ParentBackdropImageTags && episode.ParentBackdropImageTags.length) {
      opts.type = "Backdrop";
      opts.tag = episode.ParentBackdropImageTags[0];
      return api.getImageUrl(episode.ParentBackdropItemId, opts);
    }
    return null;
  }

  function actionButton(cls, action, title, iconName) {
    var button = upgraded("button", "paper-icon-button-light");
    button.type = "button";
    button.className = cls + " itemAction paper-icon-button-light";
    button.setAttribute("data-action", action);
    button.title = title;
    button.appendChild(icon(iconName));
    return button;
  }

  function episodeRow(api, episode) {
    var data = episode.UserData || {};
    var row = el("div", "listItem listItem-largeImage listItem-withContentWrapper");
    row.setAttribute("data-action", "none");
    row.setAttribute("data-isfolder", "false");
    row.setAttribute("data-id", episode.Id);
    row.setAttribute("data-serverid", episode.ServerId || api.serverId());
    row.setAttribute("data-type", "Episode");
    row.setAttribute("data-mediatype", "Video");
    if (data.PlaybackPositionTicks) row.setAttribute("data-positionticks", data.PlaybackPositionTicks);

    var content = el("div", "listItem-content");
    var image = el("div", "listItemImage listItemImage-large itemAction");
    image.setAttribute("data-action", "link");
    var url = imageUrl(api, episode);
    if (url) image.style.backgroundImage = 'url("' + url + '")';
    if (data.Played) {
      var indicators = el("div", "indicators listItemIndicators");
      var played = el("div", "playedIndicator indicator");
      played.appendChild(icon("indicatorIcon check"));
      indicators.appendChild(played);
      image.appendChild(indicators);
    } else if (data.PlayedPercentage) {
      var bar = el("div", "itemProgressBar");
      var fill = el("div", "itemProgressBarForeground");
      fill.style.width = Math.min(100, Math.max(1, data.PlayedPercentage)) + "%";
      bar.appendChild(fill);
      image.appendChild(bar);
    }
    image.appendChild(actionButton("listItemImageButton", "resume", text("play"), "listItemImageButton-icon play_arrow"));
    content.appendChild(image);

    var body = el("div", "listItemBody itemAction");
    var title = el("div", "listItemBodyText");
    var number = episode.IndexNumber != null ? episode.IndexNumber + ". " : "";
    title.appendChild(el("bdi", null, number + (episode.Name || "")));
    body.appendChild(title);

    var info = el("div", "secondary listItemMediaInfo listItemBodyText");
    var length = runtime(episode.RunTimeTicks);
    if (length) info.appendChild(el("div", "mediaInfoItem", length));
    if (episode.CommunityRating) {
      var rating = el("div", "starRatingContainer mediaInfoItem");
      rating.appendChild(icon("starIcon star"));
      rating.appendChild(document.createTextNode(episode.CommunityRating.toFixed(1)));
      info.appendChild(rating);
    }
    body.appendChild(info);

    if (episode.Overview) {
      var overview = el("div", "secondary listItem-overview listItemBodyText");
      overview.appendChild(el("bdi", null, episode.Overview));
      body.appendChild(overview);
    }
    content.appendChild(body);

    var buttons = el("div", "listViewUserDataButtons");
    buttons.appendChild(actionButton("listItemButton", "link", text("info"), "info_outline"));
    buttons.appendChild(actionButton("listItemButton", "menu", text("more"), "more_vert"));
    content.appendChild(buttons);

    row.appendChild(content);
    // The phone layout shows the overview under the row instead of beside it.
    if (episode.Overview) {
      var bottom = el("div", "listItem-bottomoverview secondary");
      bottom.appendChild(el("bdi", null, episode.Overview));
      row.appendChild(bottom);
    }
    return row;
  }

  function selectTab(block, seasonId) {
    Array.prototype.forEach.call(block.querySelectorAll(".abyss-season-tab"), function (tab) {
      var active = tab.getAttribute("data-id") === seasonId;
      tab.classList.toggle("abyss-season-tab-active", active);
      tab.setAttribute("aria-selected", active ? "true" : "false");
    });
    block.setAttribute("data-season", seasonId);
  }

  // Fills the block with one season. Resolves to false when a newer request took over.
  function showSeason(api, block, seriesId, season, token) {
    selectTab(block, season.Id);

    return api.getEpisodes(seriesId, {
      seasonId: season.Id,
      userId: api.getCurrentUserId(),
      Fields: "Overview",
      EnableImageTypes: "Primary,Thumb,Backdrop",
    }).then(function (result) {
      if (token !== run || block.getAttribute("data-season") !== season.Id) return false;
      var episodes = result.Items || [];
      var next = -1;
      episodes.some(function (episode, index) {
        if (episode.UserData && !episode.UserData.Played) { next = index; return true; }
        return false;
      });
      // Collapse a long season, unless that would hide the next episode to watch.
      var collapsed = episodes.length > LIMIT + 2 && next < LIMIT;
      var fragment = document.createDocumentFragment();
      episodes.forEach(function (episode, index) {
        var row = episodeRow(api, episode);
        if (collapsed && index >= LIMIT) row.classList.add("abyss-episode-extra");
        fragment.appendChild(row);
      });
      var list = block.querySelector(".abyss-episodes-list");
      list.textContent = "";
      list.appendChild(fragment);
      block.classList.toggle("abyss-episodes-collapsed", collapsed);
      block.querySelector(".abyss-episodes-more").textContent = text("all").replace("{n}", episodes.length);
      return true;
    });
  }

  function firstSeason(seasons, wanted) {
    var found = null;
    seasons.some(function (season) {
      if (wanted && season.Id === wanted) { found = season; return true; }
      return false;
    });
    // Otherwise the first regular season with something left to watch, then the
    // first regular season, then whatever exists (a series with specials only).
    if (!found) {
      seasons.some(function (season) {
        var data = season.UserData || {};
        if (season.IndexNumber > 0 && data.UnplayedItemCount > 0) { found = season; return true; }
        return false;
      });
    }
    if (!found) {
      seasons.some(function (season) {
        if (season.IndexNumber > 0) { found = season; return true; }
        return false;
      });
    }
    return found || seasons[0];
  }

  function build(page, section, api, seriesId, seasons, token) {
    var previous = page.querySelector(".abyss-episodes");
    var wanted = previous && previous.getAttribute("data-series") === seriesId ? previous.getAttribute("data-season") : null;
    var expanded = previous && wanted && !previous.classList.contains("abyss-episodes-collapsed");

    var block = el("div", "abyss-episodes");
    block.setAttribute("data-series", seriesId);

    var tabs = el("div", "abyss-season-tabs");
    tabs.setAttribute("role", "tablist");
    seasons.forEach(function (season) {
      var tab = el("button", "abyss-season-tab", season.Name);
      tab.type = "button";
      tab.setAttribute("role", "tab");
      tab.setAttribute("data-id", season.Id);
      tab.addEventListener("click", function () {
        var before = block.getAttribute("data-season");
        showSeason(api, block, seriesId, season, run).catch(function () {
          // The rows still show the previous season: put its button back.
          if (block.getAttribute("data-season") === season.Id) selectTab(block, before);
        });
      });
      tabs.appendChild(tab);
    });
    block.appendChild(tabs);

    var list = upgraded("div", "emby-itemscontainer");
    list.className = "itemsContainer vertical-list abyss-episodes-list";
    block.appendChild(list);

    var more = el("button", "abyss-episodes-more raised emby-button");
    more.type = "button";
    more.addEventListener("click", function () {
      block.classList.remove("abyss-episodes-collapsed");
    });
    block.appendChild(more);

    // The block replaces the previous one only once its rows are there, so coming
    // back to a series does not flash the season posters.
    return showSeason(api, block, seriesId, firstSeason(seasons, wanted), token).then(function (done) {
      if (!done || token !== run || !shown(page) || currentId() !== seriesId) return;
      if (expanded) block.classList.remove("abyss-episodes-collapsed");
      clear(page);
      var content = section.querySelector("#childrenContent");
      section.insertBefore(block, content ? content.nextSibling : null);
      section.classList.add("abyss-episodes-ready");
    });
  }

  // page: the detail page the viewshow event came from. Two of them can be visible
  // for an instant during a transition, so it is not looked up again.
  function refresh(attempt, page) {
    var id = currentId();
    var api = window.ApiClient;
    var token = ++run;
    if (!page) return;

    var old = page.querySelector(".abyss-episodes");
    if (old && old.getAttribute("data-series") !== id) clear(page);

    var section = page.querySelector("#listChildrenCollapsible");
    var root = document.documentElement.classList;
    var supported = root.contains("layout-desktop") || root.contains("layout-tv") || root.contains("layout-mobile");
    if (!id || !api || !section || !supported) {
      clear(page);
      return;
    }
    // The theme may still be loading on a direct visit: wait for its marker a little.
    if (!themed(section)) {
      clear(page);
      if ((attempt || 0) < 10) {
        setTimeout(function () {
          if (token === run) refresh((attempt || 0) + 1, page);
        }, 500);
      }
      return;
    }

    api.getItem(api.getCurrentUserId(), id).then(function (item) {
      if (token !== run) return;
      if (!item || item.Type !== "Series") { clear(page); return; }
      return api.getSeasons(id, { userId: api.getCurrentUserId() }).then(function (result) {
        if (token !== run || !shown(page) || currentId() !== id) return;
        var seasons = result.Items || [];
        if (!seasons.length) { clear(page); return; }
        return build(page, section, api, id, seasons, token);
      });
    }).catch(function () {
      // Any failure leaves Jellyfin's own season posters in place.
      if (token === run) clear(page);
    });
  }

  document.addEventListener("viewshow", function (event) {
    if (event.target && event.target.id === "itemDetailPage") refresh(0, event.target);
  });
  if (currentPage()) refresh(0, currentPage());
})();
// Quality badges on the detail page: 4K, Dolby Vision / HDR10+ / HDR, then Dolby Atmos
// or 7.1 / 5.1. They describe the version selected on the page; on a series, the episode
// its play button starts (next up, or the first one). They sit in their own element
// under the facts, because Jellyfin rewrites the facts line. abyss.css styles them;
// without the theme this script does nothing.
(function () {
  "use strict";

  var MARKER = "--abyss-quality";
  var TYPES = ["Movie", "Episode", "Series", "Video", "MusicVideo"];
  var run = 0;
  var shownItem = null; // { page, id, sources } behind the badges on screen

  function currentId() {
    var match = /[?&]id=([0-9a-f]{32})/i.exec(location.hash);
    return match ? match[1].toLowerCase() : null;
  }

  function clear(page) {
    Array.prototype.forEach.call(page.querySelectorAll(".abyss-quality"), function (old) {
      old.remove();
    });
  }

  function labels(source) {
    var streams = (source && source.MediaStreams) || [];
    var video = streams.filter(function (s) { return s.Type === "Video"; })[0];
    var audio = streams.filter(function (s) { return s.Type === "Audio"; });
    var out = [];

    if (video) {
      // Same limits as Jellyfin's own "4K" label
      if (video.Width >= 3800 || video.Height >= 2000) out.push("4K");
      var range = video.VideoRangeType || "";
      if (/^DOVI/.test(range) && range !== "DOVIInvalid") out.push("Dolby Vision");
      else if (range === "HDR10Plus") out.push("HDR10+");
      else if (video.VideoRange === "HDR") out.push("HDR");
    }

    var channels = audio.reduce(function (max, s) { return Math.max(max, s.Channels || 0); }, 0);
    if (audio.some(function (s) { return /atmos/i.test(s.Profile || ""); })) out.push("Dolby Atmos");
    else if (channels >= 8) out.push("7.1");
    else if (channels >= 6) out.push("5.1");
    return out;
  }

  function render(page, id, sources) {
    clear(page);
    shownItem = { page: page, id: id, sources: sources };
    var facts = page.querySelector(".itemMiscInfo-primary");
    if (!facts || !sources.length) return;

    var select = page.querySelector(".selectSource");
    var source = sources.filter(function (s) { return select && s.Id === select.value; })[0] || sources[0];
    var list = labels(source);
    if (!list.length) return;

    var row = document.createElement("div");
    row.className = "abyss-quality";
    list.forEach(function (label) {
      var badge = document.createElement("span");
      badge.textContent = label;
      row.appendChild(badge);
    });
    facts.parentNode.insertBefore(row, facts.nextSibling);
  }

  // The episode the play button of a series starts
  function seriesEpisode(api, userId, seriesId) {
    return api.getNextUpEpisodes({ SeriesId: seriesId, UserId: userId, Limit: 1, Fields: "MediaSources" }).then(function (next) {
      if (next.Items && next.Items.length) return next.Items[0];
      return api.getItems(userId, {
        ParentId: seriesId,
        Recursive: true,
        IncludeItemTypes: "Episode",
        IsMissing: false,
        SortBy: "ParentIndexNumber,IndexNumber",
        Limit: 1,
        Fields: "MediaSources",
      }).then(function (all) { return (all.Items || [])[0]; });
    });
  }

  function refresh(attempt, page) {
    var id = currentId();
    var api = window.ApiClient;
    var token = ++run;
    if (!shownItem || shownItem.page !== page || shownItem.id !== id) clear(page);
    if (!id || !api) return;

    // The theme may still be loading on a direct visit: wait for its marker a little.
    if (getComputedStyle(page).getPropertyValue(MARKER).trim() !== "1") {
      clear(page);
      if (attempt < 10) {
        setTimeout(function () {
          if (token === run) refresh(attempt + 1, page);
        }, 500);
      }
      return;
    }

    var userId = api.getCurrentUserId();
    api.getItem(userId, id).then(function (item) {
      if (!item || TYPES.indexOf(item.Type) === -1) return null;
      return item.Type === "Series" ? seriesEpisode(api, userId, id) : item;
    }).then(function (item) {
      if (token !== run || !page.isConnected || currentId() !== id) return;
      render(page, id, (item && item.MediaSources) || []);
    }).catch(function () {
      if (token === run) clear(page);
    });
  }

  document.addEventListener("viewshow", function (event) {
    if (event.target && event.target.id === "itemDetailPage") refresh(0, event.target);
  });

  // Another version chosen in the details
  document.addEventListener("change", function (event) {
    var target = event.target;
    if (!shownItem || !target || !target.classList || !target.classList.contains("selectSource")) return;
    if (shownItem.page.contains(target) && shownItem.id === currentId()) {
      render(shownItem.page, shownItem.id, shownItem.sources);
    }
  });

  var open = document.querySelector("#itemDetailPage:not(.hide)");
  if (open) refresh(0, open);
})();
// Details spread over the detail page: the director (or the creator) and the genres are
// copied under the overview, the remaining credits, the tags and the links are grouped in
// an "About" block. Jellyfin finds and refills these elements anywhere in the page, so they
// are moved once; the credits are copied, because React draws them. abyss.css places and
// styles everything; without the theme this script does nothing.
(function () {
  "use strict";

  var MARKER = "--abyss-about";
  var TITLES = { fr: "À propos", en: "About", es: "Acerca de", de: "Über diesen Titel" };
  // Jellyfin always writes six slots: author, creator, director, writer, studio, genre
  var CREATOR = 1, DIRECTOR = 2, GENRE = 5, SLOTS = 6;

  function el(tag, className) {
    var node = document.createElement(tag);
    node.className = className;
    return node;
  }

  function copyKeyLines(group, key) {
    var slots = group.children;
    var lines = [];
    if (slots.length === SLOTS) {
      var maker = slots[DIRECTOR].firstElementChild ? slots[DIRECTOR] : slots[CREATOR];
      lines = [maker, slots[GENRE]].filter(function (slot) { return slot.firstElementChild; });
    }
    Array.prototype.forEach.call(slots, function (slot) {
      slot.classList.toggle("abyss-copied", lines.indexOf(slot) !== -1);
    });
    key.replaceChildren.apply(key, lines.map(function (slot) {
      return slot.firstElementChild.cloneNode(true);
    }));
  }

  function build(page) {
    var group = page.querySelector(".itemDetailsGroup");
    var overview = page.querySelector(".overview-controls") || page.querySelector(".overview");
    if (!group || !overview) return;

    var key = el("div", "abyss-key");
    overview.parentNode.insertBefore(key, overview.nextSibling);

    var about = el("div", "abyss-about");
    var title = el("h2", "abyss-about-title");
    var cards = el("div", "abyss-about-cards");
    var facts = el("section", "abyss-about-facts");
    var links = el("section", "abyss-about-links");
    title.textContent = TITLES[(document.documentElement.lang || "en").slice(0, 2)] || TITLES.en;
    group.parentNode.insertBefore(about, group);
    [["#seriesAirTime", facts], [".itemDetailsGroup", facts], [".itemTags", links], [".itemExternalLinks", links]].forEach(function (move) {
      var node = page.querySelector(move[0]);
      if (node) move[1].appendChild(node);
    });
    cards.append(facts, links);
    about.append(title, cards);

    // Jellyfin empties and redraws the credits for each item shown on this page
    new MutationObserver(function () { copyKeyLines(group, key); })
      .observe(group, { childList: true, subtree: true, characterData: true });
    copyKeyLines(group, key);
  }

  function refresh(attempt, page) {
    if (page.querySelector(".abyss-about")) return;
    if (getComputedStyle(page).getPropertyValue(MARKER).trim() === "1") build(page);
    // The theme may still be loading on a direct visit: wait for its marker a little.
    else if (attempt < 10 && page.isConnected) {
      setTimeout(function () { refresh(attempt + 1, page); }, 500);
    }
  }

  document.addEventListener("viewshow", function (event) {
    if (event.target && event.target.id === "itemDetailPage") refresh(0, event.target);
  });

  var open = document.querySelector("#itemDetailPage:not(.hide)");
  if (open) refresh(0, open);
})();
// Opening a detail page: Jellyfin keeps the previous page's backdrop on screen until the new
// one has loaded, and only then tells the page has a backdrop (.withBackdrop). The wrong film
// would appear first, and the classic layout before the streaming-style one. The item is read
// here as soon as its page opens instead:
//   .abyss-backdrop-own      layers that belong to the item shown, abyss.css hides the others
//   .abyss-details-image     (html) the item has a backdrop: streaming-style layout right away
//   .abyss-details-pending   (html) not known yet: abyss.css keeps the content out of sight
//   .abyss-person            (html) an actor or a director, on computers, phones and tablets: large
//                            portrait, a line of facts, and the titles in rows that scroll sideways
// In a desktop window narrower than 1000 px Jellyfin loads no backdrop at all: it is put on
// #itemBackdrop here, the way Jellyfin does it on phones and tablets.
// The guard and ready classes are only set while this script can answer; without them
// abyss.css goes back to what Jellyfin shows.
(function () {
  "use strict";

  var GUARD = "abyss-backdrop-guard";
  var READY = "abyss-details-ready";
  var IMAGE = "abyss-details-image";
  var PENDING = "abyss-details-pending";
  var OWN = "abyss-backdrop-own";
  var PERSON = "abyss-person";
  var TEXT = {
    en: { age: "{n} years old", one: "1 title in your library", many: "{n} titles in your library", back: "Previous", next: "Next" },
    fr: { age: "{n} ans", one: "1 titre dans ta bibliothèque", many: "{n} titres dans ta bibliothèque", back: "Précédent", next: "Suivant" },
    es: { age: "{n} años", one: "1 título en tu biblioteca", many: "{n} títulos en tu biblioteca", back: "Anterior", next: "Siguiente" },
    de: { age: "{n} Jahre alt", one: "1 Titel in deiner Bibliothek", many: "{n} Titel in deiner Bibliothek", back: "Zurück", next: "Weiter" },
  };
  var WIDE = 1000; // width from which Jellyfin loads the backdrops itself
  var root = document.documentElement;
  var known = {}; // item id -> { owners: ids whose backdrops Jellyfin may show, image: has one }
  var reading = {};
  var lastId = null;
  var page = null; // the detail page shown
  var covers = new WeakMap(); // #itemBackdrop -> address of the picture put there

  function currentId() {
    if (!/^#\/?details/i.test(location.hash)) return null;
    var match = /[?&]id=([0-9a-f]{32})/i.exec(location.hash);
    return match ? match[1].toLowerCase() : null;
  }

  // Until the item is read: a season or an episode opened from a detail page keeps the
  // backdrop of that page, which is nearly always the same one.
  function guess(id) {
    var row = "#itemDetailPage [data-id='" + id + "']";
    var sameSeries = document.querySelector(row + "[data-type='Episode'], " + row + "[data-type='Season']");
    return sameSeries && lastId ? [id].concat(known[lastId] ? known[lastId].owners : lastId) : [id];
  }

  // Same rule as Jellyfin: the TV layout needs "Backdrops", the desktop one also shows them
  // for "Details banner", which is on by default. Both settings are kept by the browser.
  // Phones and tablets only have the banner. TVs narrower than 1000 px keep the classic page.
  function backdropsEnabled(api) {
    var user = api.getCurrentUserId();
    if (root.classList.contains("layout-tv") && window.innerWidth < WIDE) return false;
    if (root.classList.contains("layout-mobile")) return localStorage.getItem(user + "-detailsBanner") !== "false";
    if (localStorage.getItem(user + "-enableBackdrops") === "true") return true;
    return !root.classList.contains("layout-tv") && localStorage.getItem(user + "-detailsBanner") !== "false";
  }

  function mark() {
    var id = currentId();
    if (!id) return;
    var allowed = known[id] ? known[id].owners : guess(id);
    Array.prototype.forEach.call(document.querySelectorAll(".backdropImage"), function (layer) {
      var match = /\/Items\/([0-9a-f-]+)\/Images\//i.exec(layer.getAttribute("data-url") || "");
      var owner = match ? match[1].replace(/-/g, "").toLowerCase() : null;
      layer.classList.toggle(OWN, !!owner && allowed.indexOf(owner) !== -1);
    });
  }

  function cover(api, item) {
    var banner = page && page.querySelector("#itemBackdrop");
    if (!banner || !root.classList.contains("layout-desktop")) return;
    var url = item.cover && backdropsEnabled(api) ? api.getScaledImageUrl(item.cover.id, {
      type: "Backdrop", tag: item.cover.tag, maxWidth: 1920, quality: 90,
    }) : null;
    // Once there it stays, even if the window is made wider: Jellyfin only looks at the width
    // when the page opens
    if (covers.get(banner) === url || (url && !covers.has(banner) && window.innerWidth >= WIDE)) return;
    covers.set(banner, url);
    banner.classList.remove("lazy-hidden", "lazy-image-fadein-fast");
    banner.style.backgroundImage = "";
    if (!url) return;
    banner.classList.add("lazy-hidden");
    var image = new Image();
    image.onload = function () {
      if (covers.get(banner) !== url) return;
      banner.style.backgroundImage = "url(" + JSON.stringify(url) + ")";
      banner.classList.replace("lazy-hidden", "lazy-image-fadein-fast");
    };
    image.src = url;
  }

  function text(key, n) {
    var lang = (root.lang || "en").slice(0, 2).toLowerCase();
    return (TEXT[lang] || TEXT.en)[key].replace("{n}", n);
  }

  function el(tag, className) {
    var node = document.createElement(tag);
    node.className = className;
    return node;
  }

  // Out of sight unless abyss.css lays it out
  function extra(className) {
    var node = el("div", className);
    node.hidden = true;
    return node;
  }

  // Age, or the years of birth and death; place of birth; number of titles in the library
  function facts(item) {
    var born = item.PremiereDate ? new Date(item.PremiereDate) : null;
    var died = item.EndDate ? new Date(item.EndDate) : null;
    var now = new Date();
    var place = ((item.ProductionLocations || [])[0] || "").split(",").map(function (part) { return part.trim(); }).filter(Boolean);
    var titles = (item.MovieCount || 0) + (item.SeriesCount || 0);
    var list = [];
    if (born && died) list.push([born.getFullYear() + " – " + died.getFullYear(), born.toLocaleDateString() + " – " + died.toLocaleDateString()]);
    else if (born) {
      var birthday = now.getMonth() > born.getMonth() || (now.getMonth() === born.getMonth() && now.getDate() >= born.getDate());
      list.push([text("age", now.getFullYear() - born.getFullYear() - (birthday ? 0 : 1)), born.toLocaleDateString()]);
    }
    // "Manhattan, New York City, New York, USA": the town and the country are enough
    if (place.length) list.push([place.length > 2 ? place[0] + ", " + place[place.length - 1] : place.join(", "), place.join(", ")]);
    if (titles) list.push([text(titles > 1 ? "many" : "one", titles), ""]);
    return list;
  }

  function rowEnds(row) {
    var section = row.parentNode;
    var left = Math.abs(row.scrollLeft); // negative in languages written from right to left
    var room = row.scrollWidth - row.clientWidth;
    var buttons = section.querySelectorAll(".abyss-row-button");
    section.classList.toggle("abyss-row-fits", room < 8);
    // Jellyfin Enhanced loads more titles when the end of its list is in sight
    section.classList.toggle("abyss-row-end", room - left < row.clientWidth);
    if (buttons.length === 2) {
      buttons[0].disabled = left < 8;
      buttons[1].disabled = room - left < 8;
    }
  }

  function rows(shown) {
    Array.prototype.forEach.call(shown.querySelectorAll("#childrenContent .itemsContainer, .jellyseerr-person-discovery-section > .itemsContainer"), function (row) {
      var section = row.parentNode;
      if (!section.querySelector(".abyss-row-buttons")) {
        var buttons = extra("abyss-row-buttons");
        ["back", "next"].forEach(function (way) {
          var button = el("button", "abyss-row-button");
          button.type = "button";
          button.title = text(way);
          button.setAttribute("aria-label", button.title);
          button.appendChild(el("span", "material-icons chevron_" + (way === "back" ? "left" : "right"))).setAttribute("aria-hidden", "true");
          button.addEventListener("click", function () {
            var turn = getComputedStyle(row).direction === "rtl" ? -1 : 1;
            row.scrollBy({ left: (way === "back" ? -1 : 1) * turn * row.clientWidth * 0.8, behavior: "smooth" });
          });
          buttons.appendChild(button);
        });
        section.insertBefore(buttons, row);
        row.addEventListener("scroll", function () { rowEnds(row); }, { passive: true });
      }
      rowEnds(row);
    });
  }

  function arrange(shown) {
    if (!root.classList.contains(PERSON)) return;
    // Jellyfin decides on "Show more" when it fills the page, maybe before this layout is there
    var overview = shown.querySelector(".overview.detail-clamp-text");
    var more = shown.querySelector(".overview-expand");
    if (overview && more && overview.clientHeight) more.classList.toggle("hide", overview.scrollHeight - overview.clientHeight <= 2);
    rows(shown);
  }

  function drawPerson(api, id, item) {
    var wrapper = page && page.querySelector(".detailPageWrapperContainer");
    var info = page && page.querySelector(".infoWrapper");
    if (!wrapper || !info) return;
    var portrait = wrapper.querySelector(".abyss-portrait");
    var line = wrapper.querySelector(".abyss-person-facts");
    if (!portrait) {
      portrait = wrapper.insertBefore(extra("abyss-portrait"), wrapper.firstChild);
      line = info.parentNode.insertBefore(extra("abyss-person-facts"), info.nextSibling);
      var shown = page;
      var planned = 0;
      new MutationObserver(function () {
        if (!planned) planned = requestAnimationFrame(function () { planned = 0; arrange(shown); });
      }).observe(wrapper, { childList: true, subtree: true });
    }
    line.replaceChildren.apply(line, facts(item).map(function (fact) {
      var node = el("span", "");
      node.textContent = fact[0];
      if (fact[1] && fact[1] !== fact[0]) node.title = fact[1];
      return node;
    }));
    var tag = (item.ImageTags || {}).Primary;
    var url = tag ? api.getScaledImageUrl(id, { type: "Primary", tag: tag, maxWidth: 1000, quality: 90 }) : "";
    if (portrait.getAttribute("data-url") !== url) {
      portrait.setAttribute("data-url", url);
      portrait.classList.remove("abyss-portrait-shown");
      portrait.style.backgroundImage = "";
      if (url) {
        var image = new Image();
        image.onload = function () {
          if (portrait.getAttribute("data-url") !== url) return;
          portrait.style.backgroundImage = "url(" + JSON.stringify(url) + ")";
          // A small photo is not blown up to the size of the others
          portrait.style.setProperty("--abyss-photo", image.naturalWidth * 1.6 + "px");
          portrait.classList.add("abyss-portrait-shown");
        };
        image.src = url;
      }
    }
    root.classList.toggle(PERSON + "-plain", !url);
    arrange(page);
  }

  function giveUp() {
    root.classList.remove(GUARD, READY, IMAGE, PENDING, PERSON);
  }

  function show(id) {
    var api = window.ApiClient;
    mark();
    root.classList.add(GUARD, READY);
    root.classList.toggle(PENDING, !known[id]);
    if (!known[id]) return;
    var image = known[id].image && backdropsEnabled(api);
    root.classList.toggle(IMAGE, image);
    root.classList.toggle(PERSON, !!known[id].person && !image);
    if (root.classList.contains(PERSON)) drawPerson(api, id, known[id].person);
    cover(api, known[id]);
    lastId = id;
  }

  // Seasons and episodes use the backdrop of their series, programmes the one of their film.
  function read(api, id) {
    if (reading[id]) return;
    reading[id] = true;
    var late = 0;
    var timer = setInterval(function () {
      // Jellyfin has filled the page and there is still no answer here: do not hold it back
      if (currentId() !== id || !document.querySelector("#itemDetailPage:not(.hide) .nameContainer:not(:empty)")) return;
      if (++late < 2) return;
      if (!known[id]) giveUp();
      done();
    }, 400);
    function done() {
      clearInterval(timer);
      delete reading[id];
    }
    api.getItem(api.getCurrentUserId(), id).then(function (item) {
      var tags = item.BackdropImageTags || [];
      var parentTags = item.ParentBackdropImageTags || [];
      var source = tags.length ? { id: id, tag: tags[0] }
        : item.ParentBackdropItemId && parentTags.length ? { id: item.ParentBackdropItemId, tag: parentTags[0] } : null;
      // Jellyfin leaves these two out on phones and tablets
      if (root.classList.contains("layout-mobile") && /^(Person|Book)$/.test(item.Type)) source = null;
      known[id] = {
        image: !!source,
        cover: source,
        person: item.Type === "Person" ? item : null,
        owners: [id, item.BackdropItemId, item.ParentBackdropItemId].filter(Boolean)
          .map(function (owner) { return owner.replace(/-/g, "").toLowerCase(); }),
      };
      if (currentId() === id) show(id);
    }).catch(function () {
      if (currentId() === id && !known[id]) giveUp();
    }).then(done);
  }

  function refresh(opening) {
    var id = currentId();
    var api = window.ApiClient;
    if (!id || !api) { giveUp(); return; }
    show(id);
    // Read again at each visit: the images may have changed
    if (opening || !known[id]) read(api, id);
  }

  ["viewbeforeshow", "viewshow"].forEach(function (name) {
    document.addEventListener(name, function (event) {
      if (!event.target || event.target.id !== "itemDetailPage") return;
      page = event.target;
      refresh(name === "viewbeforeshow");
    });
  });
  // Runs before the next paint, so a new backdrop is marked before its fade-in starts
  new MutationObserver(mark).observe(root, { attributes: true, attributeFilter: ["data-url"], subtree: true });

  var narrow = window.innerWidth < WIDE;
  window.addEventListener("resize", function () {
    if (page && page.isConnected) arrange(page);
    if (window.innerWidth < WIDE === narrow) return;
    narrow = !narrow;
    var id = currentId();
    if (id && known[id] && window.ApiClient) show(id);
  });

  page = document.querySelector("#itemDetailPage:not(.hide)");
  if (page) refresh(true);
})();
// Photo of the user on the settings menu. React draws that page, so nothing is added to it:
// the address goes in a CSS variable that abyss.css shows next to the name. Users without a
// photo, or a photo that does not load, keep the default avatar.
(function () {
  "use strict";

  var PHOTO = "abyss-account-photo";
  var root = document.documentElement;
  var owner = null;
  var shown = null;
  var run = 0;

  function set(url) {
    shown = url;
    root.classList.toggle(PHOTO, !!url);
    if (url) root.style.setProperty("--" + PHOTO, "url(" + JSON.stringify(url) + ")");
    else root.style.removeProperty("--" + PHOTO);
  }

  function refresh() {
    var api = window.ApiClient;
    if (!api) return;
    var token = ++run;
    // An administrator can open the settings of someone else
    var match = /[?&]userId=([0-9a-f-]+)/i.exec(location.hash);
    var id = match ? match[1] : api.getCurrentUserId();
    // Never the photo of the previous user while the right one loads
    if (id !== owner) set(null);
    owner = id;
    api.getUser(id).then(function (user) {
      if (token !== run) return;
      if (!user.PrimaryImageTag) { set(null); return; }
      var url = api.getUserImageUrl(user.Id, { type: "Primary", tag: user.PrimaryImageTag, height: 360 });
      if (url === shown) return;
      var image = new Image();
      image.onload = function () { if (token === run) set(url); };
      image.onerror = function () { if (token === run) set(null); };
      image.src = url;
    }).catch(function () {
      if (token === run) set(null);
    });
  }

  document.addEventListener("viewshow", function (event) {
    if (event.target && event.target.id === "myPreferencesMenuPage") refresh();
  });
  if (document.querySelector("#myPreferencesMenuPage:not(.hide)")) refresh();
})();
// Title of the page, for the settings pages: abyss.css shows it next to their list instead of
// in the header. Jellyfin writes it there in every layout, already in the user's language.
(function () {
  "use strict";

  var NAME = "abyss-page-title";
  var root = document.documentElement;
  var watched = null;

  function update() {
    var text = watched.textContent.replace(/\s+/g, " ").trim();
    root.classList.toggle(NAME, !!text);
    root.style.setProperty("--" + NAME, JSON.stringify(text));
  }

  function watch() {
    var title = document.querySelector(".skinHeader .pageTitle");
    if (!title || title === watched) return;
    watched = title;
    new MutationObserver(update).observe(title, { childList: true, characterData: true, subtree: true });
    update();
  }

  document.addEventListener("viewshow", watch);
  watch();
})();

// Back button of the modern top bar. Jellyfin only shows its own in its apps; this one goes at
// the same place in browsers, on the pages the bar has no link to. abyss.css lays it out.
(function () {
  "use strict";

  var PAGES = /^#\/(details|list|mypreferences\w*|userprofile|quickconnect)\b/;
  var button = null;

  function create() {
    button = document.createElement("button");
    button.type = "button";
    button.className = "MuiButtonBase-root MuiIconButton-root abyss-back";
    button.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true">' +
      '<path d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20z"></path></svg>';
    button.addEventListener("click", function () { window.history.back(); });
  }

  function update() {
    var bar = document.querySelector("header.MuiAppBar-root > .MuiToolbar-root");
    if (!bar) return;
    if (!button) create();
    if (button.parentNode !== bar) {
      if (bar.querySelector(":scope > .MuiIconButton-root")) return;  // the menu on phones, or the button of the apps
      bar.insertBefore(button, bar.firstChild);
    }
    // The classic header stays in the page, hidden, with the name in the user's language
    var classic = document.querySelector(".headerBackButton");
    button.title = classic && classic.title || "Back";
    button.setAttribute("aria-label", button.title);
    button.hidden = !PAGES.test(window.location.hash) || window.history.length < 2;
  }

  document.addEventListener("viewshow", update);
  window.addEventListener("hashchange", update);
  window.addEventListener("popstate", update);
  update();
})();

// "Unsaved changes" bar, for the settings pages: "Save" only shows once a setting differs from
// what it was, and goes away when it is put back or saved. abyss.css hides Jellyfin's own button,
// at the end of the list, as long as this block runs; the one of the bar presses it.
(function () {
  "use strict";

  var SAVE = ".btnSave, button[type=submit].MuiButton-root";
  var TEXT = {
    en: "Unsaved changes",
    fr: "Modifications non enregistrées",
    es: "Cambios sin guardar",
    de: "Nicht gespeicherte Änderungen",
  };
  var forms = new WeakMap();

  // Left out, as "Save" does nothing for them: JellyFlare's own settings, which are saved as soon
  // as they change, and the switch that shows the preview of the subtitles.
  function read(form) {
    var fields = form.querySelectorAll("input, select, textarea, .viewItem");
    return JSON.stringify(Array.from(fields).filter(function (field) {
      return !field.closest("#jf-prefs-section") && !field.matches(".chkPreview");
    }).map(function (field) {
      if (field.matches(".viewItem")) return field.dataset.viewid || field.textContent.trim();
      return field.type === "checkbox" || field.type === "radio" ? field.checked : field.value;
    }));
  }

  function build(form) {
    var bar = document.createElement("div");
    var box = document.createElement("div");
    var note = document.createElement("span");
    var button = document.createElement("button");
    bar.className = "abyss-save";
    bar.hidden = true;
    note.setAttribute("role", "status");
    note.textContent = TEXT[(document.documentElement.lang || "en").slice(0, 2).toLowerCase()] || TEXT.en;
    button.type = "button";
    button.textContent = form.querySelector(SAVE).textContent.trim();
    button.addEventListener("click", function () { form.querySelector(SAVE).click(); });
    box.append(note, button);
    bar.append(box);
    form.after(bar);
    return bar;
  }

  function show(state, unsaved) {
    if (state.bar.hidden !== unsaved) return;
    var focused = state.bar.querySelector(":focus-visible");
    state.bar.hidden = !unsaved;
    // With a remote or a keyboard, do not leave the focus on a button that is gone
    if (focused && !unsaved && state.last) state.last.focus({ preventScroll: true });
  }

  function compare(form, state) {
    if (state.saved !== null) show(state, read(form) !== state.saved);
  }

  function moved(record) {
    return Array.from(record.addedNodes).some(function (node) {
      return node.nodeType === 1 && node.matches(".viewItem");
    });
  }

  function follow(form) {
    var state = forms.get(form);
    if (state) return state;
    state = { saved: null, last: null, bar: build(form) };
    forms.set(form, state);
    // The lists of the modern layout and the order of the libraries change without any event;
    // elsewhere, new nodes only mean that Jellyfin is still filling the page in.
    var modern = !!form.querySelector(".MuiButton-root");
    new MutationObserver(function (records) {
      if (modern || records.some(moved)) compare(form, state);
    }).observe(form, {
      attributeFilter: ["value"], characterData: true, childList: true, subtree: true,
    });
    return state;
  }

  function onEvent(e) {
    var form = e.target.closest && e.target.closest(".userPreferencesPage form");
    if (!form || !form.querySelector(SAVE)) return;
    var state = follow(form);
    var edited = e.type === "input" || e.type === "change";
    if (e.type === "focusin") {
      // Not a start: on a TV, Jellyfin gives the focus before it has filled the page in
      state.last = e.target;
      return;
    }
    if (state.saved === null) {
      if (edited && !e.isTrusted) return; // Jellyfin itself, while filling the page in
      // A change without a press before it: the former value is unknown, so the bar has to show
      state.saved = edited ? "" : read(form);
    }
    compare(form, state);
  }

  // Jellyfin says "Settings saved" in a toast, and nothing when it fails: the bar then stays.
  function onSubmit(e) {
    var form = e.target;
    var state = forms.get(form);
    if (!state) return;
    var sent = read(form);
    var toasts = new MutationObserver(function (records) {
      var told = records.some(function (record) {
        return Array.from(record.addedNodes).some(function (node) {
          return node.nodeType === 1 && (node.matches(".toast") || node.querySelector(".toast"));
        });
      });
      if (!told) return;
      toasts.disconnect();
      state.saved = sent;
      compare(form, state);
    });
    toasts.observe(document.body, { childList: true, subtree: true });
    setTimeout(function () { toasts.disconnect(); }, 20000);
  }

  // Back on a page kept in memory, Jellyfin reads the settings again
  function onShow(e) {
    e.target.querySelectorAll("form").forEach(function (form) {
      var state = forms.get(form);
      if (!state) return;
      state.saved = null;
      show(state, false);
    });
  }

  ["pointerdown", "keydown", "focusin", "input", "change"].forEach(function (type) {
    document.addEventListener(type, onEvent, true);
  });
  document.addEventListener("submit", onSubmit, true);
  document.addEventListener("viewshow", onShow);
  document.documentElement.classList.add("abyss-save-bar");
})();

// Home rows. The rows of the home page come from the Home Screen Sections plugin, which asks
// the server for a list of rows, then for the titles of each one. Its answers are adjusted
// here on their way to the page, so the plugin still draws ordinary Jellyfin cards:
//   - a "Top 10" row is added after the personal rows. It holds what is trending in
//     Jellyseerr, through Jellyfin Enhanced, and only what the user can already play
//   - Hidden Gems gets large pictures with the logo of each title
//   - a film kept in two libraries, normal and 4K, is shown once, in 4K
//   - upcoming titles say "Tomorrow" or "29 December", in the language of the other rows
// Without the plugin nothing here runs. Without Jellyseerr there is no Top 10.
(function () {
  "use strict";

  var TOP = "AbyssTopTen";
  var GEMS = "HiddenGems";
  var TOP_SIZE = 10, TOP_MIN = 5, TOP_PAGES = 6;
  var HOUR = 3600000;
  var PERSONAL = ["MyMedia", "ContinueWatching", "NextUp", "ContinueWatchingNextUp", "MyList"];
  var PICTURES = "Primary,Backdrop,Thumb,Logo";
  var TEXT = {
    en: { top: "Top 10 right now", gems: "Hidden gems", decade: "Best of the {0}s", released: "Released {0}" },
    fr: { top: "Top 10 du moment", gems: "Pépites à découvrir", decade: "Le meilleur des années {0}", released: "Sorti le {0}" },
    es: { top: "Top 10 del momento", gems: "Joyas por descubrir", decade: "Lo mejor de los años {0}", released: "Estrenado el {0}" },
    de: { top: "Top 10 im Moment", gems: "Verborgene Schätze", decade: "Das Beste der {0}er", released: "Erschienen am {0}" }
  };
  var pageFetch = window.fetch;
  if (typeof pageFetch !== "function" || typeof window.Response !== "function") return;

  // The plugin may use another language than the page, the one of the server for instance.
  // Its row titles tell which.
  var TITLES = {
    fr: /^(À suivre|Continuer à regarder|Films ajoutés récemment|Séries ajoutées récemment|Mes médias)$/,
    es: /^(A continuación|Seguir viendo|Películas añadidas recientemente|Series añadidas recientemente|Mis medios)$/,
    de: /^(Als Nächstes|Weiter ansehen|Kürzlich hinzugefügte (Filme|Serien)|Meine Medien)$/,
    en: /^(Next Up|Continue Watching|Recently Added (Movies|Shows)|My Media)$/
  };
  var rowLanguage = null;

  function language() {
    var page = document.documentElement.lang || navigator.language || "en";
    // "en-GB" says more than "en": keep it when both agree
    return !rowLanguage || page.toLowerCase().split("-")[0] === rowLanguage ? page : rowLanguage;
  }

  function readLanguage(items) {
    rowLanguage = Object.keys(TITLES).find(function (lang) {
      return items.some(function (row) { return TITLES[lang].test(row.DisplayText || ""); });
    }) || null;
  }

  function text(key, value, lang) {
    var strings = TEXT[(lang || language()).toLowerCase().split("-")[0]];
    return strings ? strings[key].replace("{0}", value) : null;
  }

  // "Tomorrow", "In 5 days", then the date
  function when(iso, now, lang) {
    var date = new Date(iso);
    if (isNaN(date)) return null;
    // Midnight UTC is a day without a time: it must not move to the day before in America
    if (/T00:00:00(\.0+)?Z$/.test(iso)) date = new Date(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
    var days = Math.round((Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) -
      Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000);
    if (days >= 0 && days < 7) {
      var near = new Intl.RelativeTimeFormat(lang, { numeric: "auto" }).format(days, "day");
      return near.charAt(0).toLocaleUpperCase(lang) + near.slice(1);
    }
    var format = { day: "numeric", month: days < 0 ? "short" : "long" };
    if (date.getFullYear() !== now.getFullYear()) format.year = "numeric";
    var day = new Intl.DateTimeFormat(lang, format).format(date);
    return days < 0 ? text("released", day, lang) || day : day;
  }

  // One card for the episodes of a series that come out the same day: "S01E01 - E02"
  function upcoming(items, now, lang) {
    var shown = [], byDay = {};
    items.forEach(function (item) {
      var ids = item.ProviderIds;
      if (!ids) { shown.push(item); return; }
      ids.FormattedDate = when(item.PremiereDate, now, lang) || ids.FormattedDate;
      if (ids.EpisodeInfo) ids.EpisodeInfo = ids.EpisodeInfo.replace(/ - TB[AD]$/, "");
      var key = ids.SonarrSeriesId && [ids.SonarrSeriesId, item.ParentIndexNumber, ids.FormattedDate].join("|");
      var first = key && byDay[key];
      if (!first) {
        if (key) byDay[key] = item;
        shown.push(item);
        return;
      }
      var start = /^S\d+E\d+/.exec(first.ProviderIds.EpisodeInfo || "");
      var end = /^S\d+(E\d+)/.exec(ids.EpisodeInfo || "");
      if (start && end) first.ProviderIds.EpisodeInfo = start[0] + " - " + end[1];
      else shown.push(item);
    });
    return shown;
  }

  function twinKey(item) {
    return (item.Type === "Movie" || item.Type === "Series") && item.Name
      ? [item.Type, item.Name, item.ProductionYear].join("|") : null;
  }

  // Titles that appear more than once, by key
  function twins(items) {
    var groups = {}, found = {};
    items.forEach(function (item) {
      var key = twinKey(item);
      if (key) (groups[key] = groups[key] || []).push(item);
    });
    Object.keys(groups).forEach(function (key) { if (groups[key].length > 1) found[key] = groups[key]; });
    return found;
  }

  // details: id -> { Width, ProviderIds }. Keeps the sharpest copy, where the first one stood.
  function withoutTwins(items, details) {
    var groups = twins(items), best = {};
    function tmdb(item) { return ((details[item.Id] || {}).ProviderIds || {}).Tmdb; }
    function width(item) { return (details[item.Id] || {}).Width || 0; }
    Object.keys(groups).forEach(function (key) {
      var ids = groups[key].map(tmdb).filter(Boolean);
      if (ids.some(function (id) { return id !== ids[0]; })) return; // two films with the same name
      best[key] = groups[key].reduce(function (a, b) { return width(b) > width(a) ? b : a; });
    });
    var done = {};
    return items.reduce(function (shown, item) {
      var key = twinKey(item);
      if (!key || !best[key]) shown.push(item);
      else if (!done[key]) { done[key] = true; shown.push(best[key]); }
      return shown;
    }, []);
  }

  // The list of rows: titles in the language of the page, large pictures, and the Top 10
  function rows(data, firstPage) {
    if (firstPage) readLanguage(data.Items);
    data.Items.forEach(function (row) {
      var decade = /^Best of the (\d{4})s$/.exec(row.DisplayText || "");
      if (decade) row.DisplayText = text("decade", decade[1]) || row.DisplayText;
      if (row.Section !== GEMS) return;
      row.ViewMode = "Landscape";
      if (row.DisplayText === "Hidden Gems") row.DisplayText = text("gems") || row.DisplayText;
    });
    if (!firstPage || !data.Items.length) return data;
    var at = 0;
    while (at < data.Items.length && PERSONAL.indexOf(data.Items[at].Section) >= 0) at++;
    var next = data.Items[at] || data.Items[at - 1];
    data.Items.splice(at, 0, {
      Section: TOP, DisplayText: text("top") || TEXT.en.top, Limit: 1, OrderIndex: next.OrderIndex,
      ContainerClass: "abyss-top-ten", ViewMode: "Portrait", DisplayTitleText: false, ShowDetailsMenu: true
    });
    data.TotalRecordCount = data.Items.length;
    return data;
  }

  function byId(api, ids, fields) {
    if (!ids.length) return Promise.resolve([]);
    return api.getItems(api.getCurrentUserId(), {
      Ids: ids.join(","), Fields: "PrimaryImageAspectRatio,MediaSourceCount," + fields,
      EnableImageTypes: PICTURES, ImageTypeLimit: 1
    }).then(function (result) {
      var found = {};
      result.Items.forEach(function (item) { found[item.Id] = item; });
      return ids.map(function (id) { return found[id]; }).filter(Boolean);
    });
  }

  function readTrends(api, page, ids) {
    return api.getJSON(api.getUrl("JellyfinEnhanced/jellyseerr/discover/trending", { page: page })).then(function (data) {
      (data.results || []).forEach(function (entry) {
        var media = entry.mediaInfo || {};
        var id = String(media.jellyfinMediaId || media.jellyfinMediaId4k || "").replace(/-/g, "").toLowerCase();
        if (id && ids.indexOf(id) < 0) ids.push(id);
      });
      // A few more than ten: some may be in a library this user has no access to
      if (ids.length >= TOP_SIZE + 4 || page >= TOP_PAGES || page >= (data.totalPages || 0)) return ids;
      return readTrends(api, page + 1, ids);
    });
  }

  var reading = null;

  function topTen(api) {
    var key = "abyss-top-ten-" + api.serverId() + "-" + api.getCurrentUserId();
    var kept = null;
    try { kept = JSON.parse(localStorage.getItem(key)); } catch (e) { /* read again */ }
    if (!kept || !Array.isArray(kept.ids)) kept = null;

    function refresh() {
      if (!reading) {
        reading = readTrends(api, 1, []).catch(function () { return []; }).then(function (ids) {
          reading = null;
          try { localStorage.setItem(key, JSON.stringify({ time: Date.now(), ids: ids })); } catch (e) { /* storage full or closed */ }
          return ids;
        });
      }
      return reading;
    }

    var old = !kept || Date.now() - kept.time > (kept.ids.length ? 6 * HOUR : HOUR);
    var fresh = old ? refresh() : null;
    // A list from earlier is shown at once, and the new one next time
    return (kept && kept.ids.length ? Promise.resolve(kept.ids) : fresh || Promise.resolve([])).then(function (ids) {
      return byId(api, ids, "");
    }).then(function (items) {
      return items.length < TOP_MIN ? [] : items.slice(0, TOP_SIZE);
    });
  }

  // Large cards: the backdrop with the logo on it, or the thumbnail, which has the title in it
  function largeCards(api, items) {
    var logos = {};
    items.forEach(function (item) {
      var logo = item.ImageTags && item.ImageTags.Logo;
      if (!logo || !(item.BackdropImageTags || []).length) return;
      delete item.ImageTags.Thumb;
      logos[item.Id] = {
        url: api.getScaledImageUrl(item.Id, { type: "Logo", tag: logo, maxWidth: 520 }),
        genres: (item.Genres || []).slice(0, 2).join(", ")
      };
    });
    document.querySelectorAll("." + GEMS + " .itemsContainer").forEach(function (container) {
      var draw = container.abyssDraw || container.getItemsHtml;
      if (typeof draw !== "function") return;
      container.abyssDraw = draw;
      container.getItemsHtml = function () {
        var html = draw.apply(this, arguments);
        return typeof html === "string" ? withLogos(html, logos) : html;
      };
    });
    return items;
  }

  function withLogos(html, logos) {
    var template = document.createElement("template");
    template.innerHTML = html;
    template.content.querySelectorAll(".card[data-id]").forEach(function (card) {
      var picture = card.querySelector(".cardImageContainer");
      if (!picture) return;
      // These cards are about twice as wide as the size Jellyfin asks the picture for
      var source = picture.getAttribute("data-src");
      if (source) {
        picture.setAttribute("data-src", source.replace(/\b(fillWidth|fillHeight|maxWidth|maxHeight)=(\d+)/g, function (all, name, size) {
          return name + "=" + size * 2;
        }));
      }
      var logo = logos[card.getAttribute("data-id")];
      if (!logo) return;
      var image = document.createElement("img");
      image.className = "abyss-card-logo";
      image.alt = "";
      image.style.display = "none"; // abyss.css shows it
      image.src = logo.url;
      picture.appendChild(image);
      var line = card.querySelector(".cardText-secondary bdi");
      if (line && logo.genres) line.textContent = line.textContent.trim() + "\u2002" + logo.genres;
    });
    return template.innerHTML;
  }

  // pixels: red, green, blue, alpha, and so on. True for a logo drawn in black or nearly.
  function isDark(pixels) {
    var light = 0, seen = 0;
    for (var i = 0; i < pixels.length; i += 4) {
      var alpha = pixels[i + 3] / 255;
      light += alpha * (0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2]);
      seen += alpha;
    }
    return seen > 0 && light / seen < 45;
  }

  document.addEventListener("load", function (event) {
    var logo = event.target;
    if (!logo.classList || !logo.classList.contains("abyss-card-logo")) return;
    try {
      var canvas = document.createElement("canvas");
      canvas.width = 48;
      canvas.height = 24;
      var context = canvas.getContext("2d");
      context.drawImage(logo, 0, 0, 48, 24);
      logo.classList.toggle("abyss-dark-logo", isDark(context.getImageData(0, 0, 48, 24).data));
    } catch (e) { /* a picture from elsewhere cannot be read: it stays as it is */ }
  }, true);

  function titles(section, data) {
    var api = window.ApiClient;
    if (/^Upcoming/.test(section)) {
      data.Items = upcoming(data.Items, new Date(), language());
      return data;
    }
    if (!api || PERSONAL.indexOf(section) >= 0) return data;
    var groups = twins(data.Items);
    var doubled = Object.keys(groups).reduce(function (ids, key) {
      return ids.concat(groups[key].map(function (item) { return item.Id; }));
    }, []);
    return byId(api, doubled, "ProviderIds,Width").then(function (found) {
      var details = {};
      found.forEach(function (item) { details[item.Id] = item; });
      data.Items = withoutTwins(data.Items, details);
      if (section !== GEMS) return data;
      return byId(api, data.Items.map(function (item) { return item.Id; }), "Genres").then(function (items) {
        data.Items = largeCards(api, items);
        return data;
      });
    }).then(function (result) {
      result.TotalRecordCount = result.Items.length;
      return result;
    });
  }

  function answer(data) {
    return new Response(JSON.stringify(data), { status: 200, headers: { "Content-Type": "application/json" } });
  }

  window.fetch = function (request) {
    var url = typeof request === "string" ? request : String(request && request.url || request || "");
    var asked = /\/HomeScreen\/(?:Sections|Section\/([^/?]+))(?:\?|$)/i.exec(url);
    if (!asked) return pageFetch.apply(this, arguments);
    if (asked[1] === TOP) {
      return topTen(window.ApiClient).catch(function () { return []; }).then(function (items) {
        return answer({ Items: items, TotalRecordCount: items.length, StartIndex: 0 });
      });
    }
    return pageFetch.apply(this, arguments).then(function (response) {
      if (!response.ok) return response;
      return response.clone().json().then(function (data) {
        if (!data || !Array.isArray(data.Items)) return response;
        return Promise.resolve(asked[1] ? titles(asked[1], data) : rows(data, !/[?&]Page=(?!1(?:&|$))/i.test(url))).then(answer);
      }).catch(function (error) {
        console.warn("[deeper-abyss] home rows left as they are", error);
        return response;
      });
    });
  };
})();

// Home cards. What is added to the cards of the home page once they are there, whether Jellyfin
// or the Home Screen Sections plugin drew them:
//   - a title already started has its logo and the time left on its wide picture
//   - on computers, a larger card opens over the one the mouse stops on, with the facts and
//     the buttons of the title. abyss.css draws it
//   - abyssPlay(item) plays any title, even one the page does not show: the banner uses it
(function () {
  "use strict";

  var HOME = ".homeSectionsContainer";
  var STAY = 400, MOVED = 10, FRESH = 30000;
  var TEXT = {
    en: { play: "Play", resume: "Resume", favorite: "Add to favorites", unfavorite: "Remove from favorites", watched: "Mark as watched", unwatched: "Mark as unwatched", info: "More info", left: "{0} left" },
    fr: { play: "Lecture", resume: "Reprendre", favorite: "Ajouter aux favoris", unfavorite: "Retirer des favoris", watched: "Marquer comme vu", unwatched: "Marquer comme non vu", info: "Plus d\u2019infos", left: "Encore {0}" },
    es: { play: "Reproducir", resume: "Reanudar", favorite: "Añadir a favoritos", unfavorite: "Quitar de favoritos", watched: "Marcar como visto", unwatched: "Marcar como no visto", info: "Más información", left: "Quedan {0}" },
    de: { play: "Abspielen", resume: "Fortsetzen", favorite: "Zu Favoriten hinzufügen", unfavorite: "Aus Favoriten entfernen", watched: "Als gesehen markieren", unwatched: "Als ungesehen markieren", info: "Mehr Infos", left: "Noch {0}" }
  };

  function language() { return document.documentElement.lang || navigator.language || "en"; }
  function text(key) { return (TEXT[language().toLowerCase().split("-")[0]] || TEXT.en)[key]; }

  // "8 min", "1 h 12 min"
  function duration(ticks, lang) {
    var minutes = Math.max(1, Math.round(ticks / 600000000));
    function unit(value, name) { return new Intl.NumberFormat(lang, { style: "unit", unit: name, unitDisplay: "short" }).format(value); }
    var hours = Math.floor(minutes / 60), rest = minutes % 60;
    return [hours && unit(hours, "hour"), (rest || !hours) && unit(rest, "minute")].filter(Boolean).join(" ");
  }

  // ---- What the server knows about the titles ----

  var known = {}; // id -> { at, item: promise }

  function details(ids, maxAge) {
    var api = window.ApiClient, now = Date.now();
    var asked = ids.filter(function (id) { return !known[id] || now - known[id].at > maxAge; });
    if (asked.length) {
      var answer = api.getItems(api.getCurrentUserId(), {
        Ids: asked.join(","), Fields: "Genres", EnableImageTypes: "Primary,Backdrop,Thumb,Logo", ImageTypeLimit: 1
      }).then(function (result) {
        var found = {};
        result.Items.forEach(function (item) { found[item.Id] = item; });
        return found;
      });
      asked.forEach(function (id) {
        known[id] = { at: now, item: answer.then(function (found) { return found[id]; }) };
        known[id].item.catch(function () { delete known[id]; });
      });
    }
    return Promise.all(ids.map(function (id) { return known[id].item; }));
  }

  function logoUrl(item, width) {
    var tag = item.ImageTags && item.ImageTags.Logo;
    var id = tag ? item.Id : item.ParentLogoItemId;
    tag = tag || item.ParentLogoImageTag;
    return id && tag ? window.ApiClient.getScaledImageUrl(id, { type: "Logo", tag: tag, maxWidth: width }) : null;
  }

  // ---- Play ----

  // Jellyfin plays what is pressed in a list of cards: a card nobody sees is pressed there.
  window.abyssPlay = function (item) {
    var list = Array.prototype.find.call(document.querySelectorAll(HOME + " .itemsContainer"), function (container) {
      return container.querySelector(".card");
    });
    if (!list || !item || !item.Id) return false;
    var card = document.createElement("div");
    card.hidden = true;
    card.setAttribute("data-id", item.Id);
    card.setAttribute("data-serverid", item.ServerId || window.ApiClient.serverId());
    card.setAttribute("data-type", item.Type);
    card.setAttribute("data-mediatype", item.MediaType || "");
    card.setAttribute("data-isfolder", String(!!item.IsFolder));
    card.setAttribute("data-positionticks", String((item.UserData || {}).PlaybackPositionTicks || 0));
    var button = document.createElement("button");
    button.className = "itemAction";
    button.setAttribute("data-action", "resume");
    card.appendChild(button);
    list.appendChild(card);
    button.click();
    card.remove();
    return true;
  };

  // ---- Titles already started ----

  // The title is on the thumbnails and on the posters already
  function needsLogo(type, picture) {
    return /\/Images\/Backdrop\b/.test(picture) || type === "Episode" && /\/Images\/Primary\b/.test(picture);
  }

  function started() {
    var cards = [];
    document.querySelectorAll(HOME + " .verticalSection:not(.HiddenGems) .itemProgressBar").forEach(function (bar) {
      var card = bar.closest(".overflowBackdropCard[data-id], .backdropCard[data-id]");
      if (card && !card.querySelector(".abyss-time-left") && cards.indexOf(card) < 0) cards.push(card);
    });
    if (!cards.length || !window.ApiClient) return;
    details(cards.map(function (card) { return card.getAttribute("data-id"); }), Infinity).then(function (items) {
      cards.forEach(function (card, index) {
        var item = items[index], picture = card.querySelector(".cardImageContainer");
        if (!item || !picture || card.querySelector(".abyss-time-left")) return;
        var left = document.createElement("span");
        left.className = "abyss-time-left";
        left.style.display = "none"; // abyss.css shows it
        var ticks = (item.RunTimeTicks || 0) - (parseInt(card.getAttribute("data-positionticks"), 10) || 0);
        if (item.RunTimeTicks && ticks > 0) {
          left.textContent = duration(ticks, language());
          left.title = text("left").replace("{0}", left.textContent);
        }
        picture.appendChild(left);
        var logo = needsLogo(item.Type, picture.getAttribute("data-src") || picture.style.backgroundImage) && logoUrl(item, 420);
        if (!logo) return;
        var image = document.createElement("img");
        image.className = "abyss-card-logo";
        image.alt = "";
        image.style.display = "none"; // abyss.css shows it
        image.src = logo;
        picture.appendChild(image);
      });
    }).catch(function () { /* the cards stay as Jellyfin draws them */ });
  }

  var waiting = false;
  new MutationObserver(function () {
    if (waiting) return;
    waiting = true;
    setTimeout(function () { waiting = false; started(); }, 100);
  }).observe(document.documentElement, { childList: true, subtree: true });

  // ---- The larger card ----

  var over = null, from = null, timer = 0, open = null;

  // card: where the poster is. The larger card is centred on it and stays in the window.
  function place(card, size, view) {
    function within(at, length, room) { return Math.max(16, Math.min(at, room - length - 16)); }
    return {
      left: within(card.left + card.width / 2 - size.width / 2, size.width, view.width),
      top: within(card.top + card.height / 2 - size.height / 2, size.height, view.height)
    };
  }

  function cardAt(target) {
    if (!document.documentElement.classList.contains("layout-desktop") || !target.closest) return null;
    var card = target.closest(HOME + " .card[data-id]");
    if (!card || card.closest(".HiddenGems") || card.querySelector(".itemSelectionPanel")) return null;
    if (!/^(Movie|Series|Season|Episode)$/.test(card.getAttribute("data-type"))) return null;
    return /\bupcoming|\bdiscover/i.test(card.className) ? null : card;
  }

  function forget() {
    clearTimeout(timer);
    over = null;
  }

  function close() {
    forget();
    if (open) open.box.remove();
    open = null;
  }

  function make(tag, className, content) {
    var element = document.createElement(tag);
    if (className) element.className = className;
    if (content != null) element.textContent = content;
    return element;
  }

  function iconButton(icon, className, press) {
    var button = make("button", "abyss-more-button " + className);
    button.type = "button";
    button.tabIndex = -1;
    button.appendChild(make("span", "material-icons " + icon));
    button.addEventListener("click", press);
    return button;
  }

  function label(button, value) {
    button.title = value;
    button.setAttribute("aria-label", value);
  }

  // A button that is on or off, shown at once and put back if the server refuses
  function toggle(icon, state, on, off, send) {
    function show() {
      button.setAttribute("aria-pressed", String(state));
      label(button, text(state ? off : on));
    }
    var button = iconButton(icon, "", function () {
      state = !state;
      show();
      Promise.resolve(send(state)).catch(function () { state = !state; show(); });
    });
    show();
    return button;
  }

  function years(item) {
    var end = item.Type === "Series" && item.EndDate && new Date(item.EndDate).getFullYear();
    return item.ProductionYear && end && end !== item.ProductionYear ? item.ProductionYear + " \u2013 " + end : item.ProductionYear;
  }

  function draw(item, width) {
    var api = window.ApiClient, user = api.getCurrentUserId(), data = item.UserData || {};
    var box = make("div", "abyss-more");
    box.style.width = width + "px";

    var picture = make("a", "abyss-more-picture");
    picture.href = "#/details?id=" + item.Id + "&serverId=" + item.ServerId;
    picture.tabIndex = -1;
    label(picture, item.Name);
    picture.removeAttribute("title");
    var own = (item.BackdropImageTags || [])[0], images = item.ImageTags || {};
    var source = item.Type === "Episode" && images.Primary ? [item.Id, "Primary", images.Primary]
      : own ? [item.Id, "Backdrop", own]
      : (item.ParentBackdropImageTags || [])[0] ? [item.ParentBackdropItemId, "Backdrop", item.ParentBackdropImageTags[0]]
      : images.Thumb ? [item.Id, "Thumb", images.Thumb]
      : images.Primary ? [item.Id, "Primary", images.Primary] : null;
    if (source) {
      var size = Math.ceil(width * Math.min(window.devicePixelRatio || 1, 2));
      picture.style.backgroundImage = 'url("' + api.getScaledImageUrl(source[0], { type: source[1], tag: source[2], fillWidth: size, fillHeight: Math.ceil(size * 9 / 16) }) + '")';
    }
    var logo = source && source[1] !== "Thumb" && logoUrl(item, 420);
    if (logo) {
      var image = make("img", "abyss-card-logo");
      image.alt = "";
      image.src = logo;
      picture.appendChild(image);
    } else if (!source || source[1] !== "Thumb") {
      picture.appendChild(make("span", "abyss-more-title", item.SeriesName || item.Name));
    }
    if (data.PlayedPercentage > 0 && data.PlaybackPositionTicks > 0) {
      var bar = make("span", "abyss-more-progress");
      bar.appendChild(make("i"));
      bar.firstChild.style.width = data.PlayedPercentage + "%";
      picture.appendChild(bar);
    }
    box.appendChild(picture);

    var body = box.appendChild(make("div", "abyss-more-body"));
    var buttons = body.appendChild(make("div", "abyss-more-buttons"));
    var play = iconButton("play_arrow", "abyss-more-play", function () { close(); window.abyssPlay(item); });
    label(play, text(data.PlaybackPositionTicks > 0 ? "resume" : "play"));
    buttons.appendChild(play);
    buttons.appendChild(toggle("favorite", !!data.IsFavorite, "favorite", "unfavorite", function (on) {
      delete known[item.Id];
      return api.updateFavoriteStatus(user, item.Id, on);
    }));
    buttons.appendChild(toggle("check", !!data.Played, "watched", "unwatched", function (on) {
      delete known[item.Id];
      return on ? api.markPlayed(user, item.Id, new Date()) : api.markUnplayed(user, item.Id);
    }));
    var info = iconButton("expand_more", "abyss-more-info", function () { close(); location.hash = picture.getAttribute("href"); });
    label(info, text("info"));
    buttons.appendChild(info);

    if (item.Type === "Episode") {
      var number = item.ParentIndexNumber != null && item.IndexNumber != null ? "S" + item.ParentIndexNumber + " E" + item.IndexNumber + " \u2013 " : "";
      body.appendChild(make("div", "abyss-more-episode", number + item.Name));
    } else if (item.Type === "Season") {
      body.appendChild(make("div", "abyss-more-episode", item.Name));
    }
    var facts = make("div", "abyss-more-facts");
    if (years(item)) facts.appendChild(make("span", "", years(item)));
    if (item.RunTimeTicks && !item.IsFolder) facts.appendChild(make("span", "", duration(item.RunTimeTicks, language())));
    if (item.OfficialRating) facts.appendChild(make("span", "abyss-more-age", item.OfficialRating));
    if (item.CommunityRating > 0) facts.appendChild(make("span", "abyss-more-rating", Number(item.CommunityRating).toFixed(1)));
    if (facts.firstChild) body.appendChild(facts);
    if ((item.Genres || []).length) body.appendChild(make("div", "abyss-more-genres", item.Genres.slice(0, 3).join(", ")));
    return box;
  }

  function show(card) {
    details([card.getAttribute("data-id")], FRESH).then(function (items) {
      if (over !== card || open || !card.isConnected || !items[0]) return;
      var picture = (card.querySelector(".cardScalable") || card).getBoundingClientRect();
      var box = draw(items[0], Math.round(Math.max(340, picture.width * 1.25)));
      document.body.appendChild(box);
      var at = place(picture, { width: box.offsetWidth, height: box.offsetHeight }, { width: document.documentElement.clientWidth, height: window.innerHeight });
      box.style.left = at.left + "px";
      box.style.top = at.top + "px";
      box.style.transformOrigin = picture.left + picture.width / 2 - at.left + "px " + (picture.top + picture.height / 2 - at.top) + "px";
      // The banner is a page of its own: no movement is told once the mouse is on it
      box.addEventListener("pointerleave", close);
      box.addEventListener("contextmenu", function (event) {
        var menu = card.querySelector('[data-action="menu"]');
        if (!menu) return;
        event.preventDefault();
        close();
        menu.click();
      });
      open = { box: box, card: card };
    }).catch(function () { /* the card stays as Jellyfin draws it */ });
  }

  document.addEventListener("pointermove", function (event) {
    if (event.pointerType !== "mouse") return;
    if (open) {
      if (open.box.contains(event.target) || open.card.contains(event.target)) return;
      close();
    }
    var card = event.buttons ? null : cardAt(event.target);
    if (!card) { forget(); return; }
    // Passing over the page opens nothing: the mouse has to stop
    if (card === over && Math.abs(event.clientX - from.x) + Math.abs(event.clientY - from.y) < MOVED) return;
    if (card !== over) details([card.getAttribute("data-id")], FRESH).catch(function () { /* asked again by show */ });
    over = card;
    from = { x: event.clientX, y: event.clientY };
    clearTimeout(timer);
    timer = setTimeout(show, STAY, card);
  }, { passive: true });

  document.addEventListener("pointerout", function (event) {
    if (over && !open && !over.contains(event.relatedTarget)) forget();
  });
  ["scroll", "wheel", "keydown", "pointerdown"].forEach(function (type) {
    document.addEventListener(type, function (event) {
      if (!open || type === "scroll" || type === "wheel" || !open.box.contains(event.target)) close();
    }, { capture: true, passive: true });
  });
  ["hashchange", "popstate", "resize", "blur"].forEach(function (type) { window.addEventListener(type, close); });
})();
