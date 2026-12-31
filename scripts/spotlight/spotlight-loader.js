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

  // Jellyfin puts no custom CSS in the administration: the theme only waits there.
  function place() {
    var away = /^#\/?(dashboard|metadata|configurationpage)(?![^\/?])/i.test(location.hash);
    var media = away ? "not all" : "";
    if (early.media !== media) early.media = media; // setting it again would restyle the page
    return !away;
  }

  function show(css) {
    early = document.createElement("style");
    early.textContent = css;
    place();
    document.body.insertBefore(early, document.body.firstChild);

    var ready = 0, started = 0;
    var timer = setInterval(function () {
      if (!place()) {
        started = 0;
        return;
      }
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

// --- Older TVs ---
// abyss.css relies on :has(), which the browsers of TVs sold before 2024 do not know (Chrome 105
// is needed): they drop every rule that uses it, and the page falls apart. On those TVs the theme
// is read again here, and each `.card:has(.bar)` becomes `.card[abyss-has-3]`; the marks are then
// kept up to date as the page changes. Browsers that know :has() stop at the first line.
(function () {
  if (CSS.supports("selector(:has(a))")) return;

  // The bracket that closes the one at `open`
  function closing(css, open) {
    for (var i = open, depth = 0; i < css.length; i++) {
      if (css[i] === "(" || css[i] === "[") depth++;
      else if ((css[i] === ")" || css[i] === "]") && !--depth) return i;
    }
    return css.length;
  }

  // Going back from `end`: where the text stops at one of `stops`, or at the bracket around it
  function back(css, end, stops) {
    for (var i = end - 1, depth = 0; i >= 0; i--) {
      if (css[i] === ")" || css[i] === "]") depth++;
      else if (css[i] === "(" || css[i] === "[") {
        if (!depth) return i;
        depth--;
      } else if (!depth && stops.indexOf(css[i]) !== -1) return i;
    }
    return -1;
  }

  // What stands before the :has() at `end`: `.more` for `.a .more:not(:has(…))`
  function subjectOf(css, end) {
    var start = back(css, end, " \n\t>+~,{};");
    var subject = css.slice(start + 1, end);
    if (subject) return subject;
    var around = back(css, end, "{};");
    return css[around] === "(" ? subjectOf(css, css.slice(0, around).replace(/:[\w-]+$/, "").length) : "*";
  }

  function withoutHas(selector) {
    for (var at; (at = selector.indexOf(":has(")) !== -1;) selector = selector.slice(0, at) + selector.slice(closing(selector, at + 4) + 1);
    return selector;
  }

  // The whole selector before `end`, brackets around it included
  function pathOf(css, end) {
    var start = back(css, end, ",{};");
    return (css[start] === "(" ? pathOf(css, start) : "") + css.slice(start + 1, end);
  }

  function partsOf(list) {
    var parts = [];
    for (var end = list.length; end >= 0;) {
      var start = back(list, end, ",");
      var part = list.slice(start + 1, end).trim();
      var link = /^[>+~]/.test(part) ? part[0] : " ";
      parts.unshift([link, link === " " ? part : part.slice(1).trim()]);
      end = start;
    }
    return parts;
  }

  function translate(css, address) {
    var watched = [], known = {}, out = "", done = 0;
    css = css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/url\(\s*(['"]?)(?![a-z]+:|[\/#])([^'")]+)\1\s*\)/gi, function (all, quote, path) {
      return "url(" + quote + new URL(path, address).href + quote + ")";
    });
    for (var at; (at = css.indexOf(":has(", done)) !== -1;) {
      var end = closing(css, at + 4);
      var inside = css.slice(at + 5, end);
      var path = pathOf(css, at);
      var subject = withoutHas(subjectOf(css, at));
      var mark = ":not(*)"; // never
      // .abyss-details-ready is there as soon as this file is: what replaces it is not needed
      if (!(/\.layout-(desktop|mobile)/.test(path) && !/\.layout-tv/.test(path)) && !/abyss-details-ready/.test(subject)) {
        var key = subject + "|" + inside;
        if (!(key in known)) {
          known[key] = watched.length;
          watched.push({ name: "abyss-has-" + known[key], subject: subject, parts: partsOf(inside) });
        }
        var weights = partsOf(inside).map(function (part) {
          var names = part[1].replace(/:(?:not|is|where)\(/g, "(");
          return { ids: (names.match(/#/g) || []).length, classes: (names.match(/[.\[:]/g) || []).length, tags: (names.match(/(^|[\s>+~(,])[a-z]/gi) || []).length };
        }).sort(function (a, b) { return b.ids - a.ids || b.classes - a.classes || b.tags - a.tags; });
        mark = "";
        for (var i = 0; i < Math.max(1, weights[0].classes); i++) mark += "[abyss-has-" + known[key] + "]";
        for (var j = 0; j < weights[0].ids; j++) mark += ":not(#_)";
        for (var k = 0; k < weights[0].tags; k++) mark += ":not(_)";
      }
      out += css.slice(done, at) + mark;
      done = end + 1;
    }
    return { css: out + css.slice(done), watched: watched };
  }

  // ---- On the page ----

  var root = document.documentElement;
  var themes = {}; // address -> { style, ready, watched }, or {} when there is nothing to translate
  var next = 0;    // not before this time: a slow TV must keep up with the remote
  var timer = 0;
  var active = [];
  var styles = true, content = true; // what has changed since the last time
  var words = { "layout-tv": true }; // the classes the conditions are about

  function holds(el, part) {
    if (part[0] === " " || part[0] === ">") return !!el.querySelector(":scope " + part[0] + " " + part[1]);
    for (var other = el.nextElementSibling; other; other = part[0] === "~" ? other.nextElementSibling : null) {
      if (other.matches(part[1])) return true;
    }
    return false;
  }

  // From the content up to the element: most conditions find nothing, and cost one search
  function found(rule) {
    var all = new Set();
    rule.parts.forEach(function (part) {
      if (part[0] === "+" || part[0] === "~") {
        document.querySelectorAll(rule.subject).forEach(function (el) { if (holds(el, part)) all.add(el); });
        return;
      }
      var single = back(part[1], part[1].length, " >+~") === -1;
      document.querySelectorAll(rule.subject + " " + part[0] + " " + part[1]).forEach(function (inside) {
        for (var el = inside.parentElement; el; el = el.parentElement) {
          if (!all.has(el) && el.matches(rule.subject) && (single && part[0] === " " || holds(el, part))) all.add(el);
          if (single && part[0] === ">") return;
        }
      });
    });
    return all;
  }

  // Whether the page has anything with the first class or id of a selector
  function present(selector, seen) {
    var name = (/^[a-z]*([.#])([\w-]+)/.exec(selector) || []);
    if (!name[2]) return true;
    var key = name[1] + name[2];
    if (!(key in seen)) seen[key] = name[1] === "#" ? !!document.getElementById(name[2]) : document.getElementsByClassName(name[2]).length > 0;
    return seen[key];
  }

  function markAll(watched) {
    var seen = {};
    watched.forEach(function (rule) {
      if (rule.broken) return;
      try {
        var possible = present(rule.subject, seen) && rule.parts.some(function (part) { return present(part[1], seen); });
        if (!possible && !(rule.marked && rule.marked.size)) return;
        var all = possible ? found(rule) : new Set();
        if (rule.marked) rule.marked.forEach(function (el) { if (!all.has(el)) el.removeAttribute(rule.name); });
        all.forEach(function (el) { if (!el.hasAttribute(rule.name)) el.setAttribute(rule.name, ""); });
        rule.marked = all;
      } catch (e) {
        rule.broken = true; // uses something else this browser does not know
      }
    });
  }

  function load(address) {
    var theme = themes[address] = {};
    fetch(address).then(function (answer) { return answer.ok ? answer.text() : ""; }).then(function (css) {
      if (css.indexOf(":has(") === -1) return;
      var result = translate(css, address);
      theme.watched = result.watched;
      theme.watched.forEach(function (rule) {
        (rule.subject + rule.parts.join()).replace(/\.([\w-]+)/g, function (all, name) { words[name] = true; });
      });
      theme.style = document.createElement("style");
      theme.style.textContent = result.css;
      theme.style.onload = function () { theme.ready = styles = true; update(); };
      styles = true;
      update();
    }).catch(function () { /* the theme stays as this browser reads it */ });
  }

  // The custom CSS imports the theme: the translation goes right before it, and the import is
  // turned off. Jellyfin takes that CSS away in the administration, and puts it back after.
  function place() {
    var owners = {};
    Array.prototype.forEach.call(document.querySelectorAll("style"), function (style) {
      if (style.media === "not all" || !style.sheet) return;
      try {
        Array.prototype.forEach.call(style.sheet.cssRules, function (rule) {
          if (rule.type !== 3 || !rule.styleSheet || !rule.styleSheet.href) return; // 3: @import
          var address = rule.styleSheet.href;
          if (Object.keys(themes).some(function (known) { return themes[known].style === style; })) return;
          (owners[address] = owners[address] || []).push({ style: style, sheet: rule.styleSheet });
          if (!themes[address]) load(address);
        });
      } catch (e) { /* a stylesheet of another server */ }
    });
    var shown = [];
    Object.keys(themes).forEach(function (address) {
      var theme = themes[address], found = owners[address];
      if (!theme.style) return;
      if (theme.style.disabledByAbyss !== !found) {
        theme.style.disabledByAbyss = !found;
        theme.style.media = found ? "" : "not all";
      }
      if (!found) return;
      var last = found[found.length - 1].style;
      if (!theme.style.isConnected || !(theme.style.compareDocumentPosition(last) & 4)) { // 4: comes after
        theme.ready = false;
        found[0].style.parentNode.insertBefore(theme.style, found[0].style);
      }
      if (theme.ready) found.forEach(function (owner) { if (!owner.sheet.disabled) owner.sheet.disabled = true; });
      shown.push(theme);
    });
    if (shown.length > active.length) content = true;
    return shown;
  }

  function update() {
    clearTimeout(timer);
    timer = 0;
    if (!root.classList.contains("layout-tv") || !(styles || content)) return;
    var started = performance.now();
    if (styles) active = place();
    if (content) active.forEach(function (theme) { markAll(theme.watched); });
    styles = content = false;
    var now = performance.now();
    next = now + Math.min(400, Math.max(50, (now - started) * 10));
  }

  // At once when possible: Jellyfin scrolls to the button in use just after it shows a page
  function changed() {
    if (timer) return;
    var wait = next - performance.now();
    if (wait <= 0) update();
    else timer = setTimeout(update, wait);
  }

  // Moving from one title to the next, or a picture that shows up, changes nothing here
  function matters(record) {
    var target = record.target;
    if (record.type === "childList") {
      var nodes = Array.from(record.addedNodes).concat(Array.from(record.removedNodes));
      nodes.forEach(function (node) { if (node.nodeName === "STYLE") styles = true; });
      return nodes.some(function (node) { return node.nodeType === 1 && node.nodeName !== "STYLE"; }) || !!(target.closest && target.closest("#itemDetailPage"));
    }
    if (target.nodeName === "STYLE") {
      styles = true;
      return false;
    }
    if (record.attributeName !== "class") return true;
    var before = (record.oldValue || "").split(/\s+/), after = (target.getAttribute("class") || "").split(/\s+/);
    function other(list) { return function (name) { return words[name] && list.indexOf(name) === -1; }; }
    return before.some(other(after)) || after.some(other(before));
  }

  new MutationObserver(function (records) {
    records.forEach(function (record) { if (matters(record)) content = true; });
    if (styles || content) changed();
  }).observe(root, { subtree: true, childList: true, attributes: true, attributeOldValue: true, attributeFilter: ["class", "hidden", "disabled", "media"] });
  document.addEventListener("load", function (event) {
    if (event.target.nodeName !== "STYLE") return;
    styles = true;
    changed();
  }, true);
  ["input", "change"].forEach(function (type) {
    document.addEventListener(type, function () { content = true; changed(); }, true);
  });
})();
// --- End of older TVs ---

(function () {
  var STYLE_ID = "abyss-spotlight-frame-style";
  var FRAME_CLASS = "featurediframe";

  // The version is part of each address: Jellyfin lets browsers keep these files for a while,
  // and an old one next to a new one breaks the banner. scripts/set-version.sh writes it.
  var spotlightFile = "spotlight.html?v=1.6.4";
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

  // Where the banner goes: the showcase of a library (see "Library pages"), or the home page
  function findPlace() {
    var library = document.querySelector(".page:not(.hide) > .abyss-library[data-featured]");
    if (library) return { page: library.parentNode, tab: library, favorites: null };
    var page = findVisibleById("indexPage");
    var tab = page && page.querySelector("#homeTab");
    return tab ? { page: page, tab: tab, favorites: page.querySelector("#favoritesTab") } : null;
  }

  function installSpotlight() {
    var installed = false;
    safe(function () {
      var place = findPlace();
      if (!place) {
        clearSpotlightLifecycle();
        return;
      }
      var indexPage = place.page, homeTab = place.tab, favoritesTab = place.favorites;

      installFrameStyle();
      installBackdropOverlay();

      var iframe = homeTab.querySelector ? homeTab.querySelector("." + FRAME_CLASS) : null;
      if (!iframe) {
        iframe = document.createElement("iframe");
        iframe.className = FRAME_CLASS + " focusable";
        iframe.setAttribute("tabindex", "0");
        var featured = homeTab.getAttribute("data-featured");
        iframe.src = spotlightUrl + (featured ? "&ids=" + featured : "");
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
      var place = findPlace();
      var alreadyGood =
        place && currentIndexPage === place.page &&
        currentHomeTab === place.tab &&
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
// Libraries in the tabs of the TV home page. On a computer Jellyfin lists the libraries at the
// top; on TVs it only offers Home and Favorites there. They go between the two, with the names
// and in the order the server gives for this user. Jellyfin finds its own tabs by their rank
// among .emby-tab-button, so these have another class. Without the theme this does nothing.
(function () {
  "use strict";

  var TAB = "abyss-tab-library";
  var DRAWN = "data-abyss-libraries";
  var known = {}; // what was shown last for each user: no gap when coming back
  var run = 0;
  var watched = null;

  function homeBar() {
    if (!document.documentElement.classList.contains("layout-tv")) return null;
    return document.querySelector("#indexPage:not(.hide)") && document.querySelector(".headerTabs .emby-tabs-slider");
  }

  function clean(bar) {
    Array.prototype.forEach.call(bar.querySelectorAll("." + TAB), function (tab) { tab.remove(); });
    bar.removeAttribute(DRAWN);
  }

  function open(library) {
    var router = window.Emby && window.Emby.Page;
    if (router && router.getRouteUrl && router.show) router.show(router.getRouteUrl(library));
    else location.hash = "#/list?parentId=" + library.Id + "&serverId=" + library.ServerId;
  }

  function tabFor(library) {
    // Jellyfin registers its elements with the v0 polyfill: the type goes in as a string
    var tab = document.createElement("button", "emby-button");
    tab.setAttribute("is", "emby-button");
    tab.setAttribute("type", "button");
    tab.setAttribute("data-id", library.Id);
    tab.classList.add(TAB);
    var name = document.createElement("div");
    name.classList.add("emby-button-foreground");
    name.textContent = library.Name;
    tab.appendChild(name);
    tab.addEventListener("click", function () { open(library); });
    return tab;
  }

  function draw(bar, libraries) {
    var key = JSON.stringify(libraries.map(function (library) { return [library.Id, library.Name]; }));
    if (bar.getAttribute(DRAWN) === key) return;
    var home = bar.querySelector(".emby-tab-button");
    if (!home) return;
    var used = document.activeElement;
    var usedId = used && used.classList.contains(TAB) ? used.getAttribute("data-id") : null;
    clean(bar);
    var next = home.nextSibling;
    libraries.forEach(function (library) {
      var tab = tabFor(library);
      bar.insertBefore(tab, next);
      if (library.Id === usedId) tab.focus();
    });
    bar.setAttribute(DRAWN, key);
  }

  // A bar wider than the screen follows the remote
  function follow(event) {
    var bar = event.currentTarget;
    if (bar.scrollWidth <= bar.clientWidth) return;
    var tab = event.target.getBoundingClientRect(), box = bar.getBoundingClientRect();
    bar.scrollLeft += tab.left + tab.width / 2 - box.left - box.width / 2;
  }

  function refresh(attempt) {
    var token = ++run;
    var bar = homeBar();
    var api = window.ApiClient;
    if (!bar || !api) {
      var other = document.querySelector(".headerTabs .emby-tabs-slider");
      if (other) clean(other);
      return;
    }
    // The theme may still be loading: its mark says that the tabs will be styled
    if (getComputedStyle(bar).getPropertyValue("--abyss-tabs-pill").trim() !== "1") {
      if (attempt < 20) setTimeout(function () { if (token === run) refresh(attempt + 1); }, 500);
      return;
    }
    var user = api.getCurrentUserId();
    if (!user) return;
    var who = api.serverId() + user;
    if (known[who]) draw(bar, known[who]);
    else clean(bar);
    bar.addEventListener("focusin", follow);
    api.getUserViews({}, user).then(function (result) {
      known[who] = result.Items || [];
      if (token === run && homeBar() === bar) draw(bar, known[who]);
    }).catch(function () { /* the tabs of Jellyfin alone, or the libraries seen before */ });
  }

  // Jellyfin writes the bar again for each page, sometimes after "viewshow"
  function watch() {
    var tabs = document.querySelector(".headerTabs");
    if (!tabs || tabs === watched) return;
    watched = tabs;
    new MutationObserver(function () { refresh(0); }).observe(tabs, { childList: true });
  }

  document.addEventListener("viewshow", function () {
    watch();
    refresh(0);
  });
  if (document.querySelector("#indexPage:not(.hide)")) {
    watch();
    refresh(0);
  }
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
    // Added, not replaced: on TVs Jellyfin has just put "show-focus" there
    button.classList.add(cls, "itemAction", "paper-icon-button-light");
    button.setAttribute("data-action", action);
    button.title = title;
    button.appendChild(icon(iconName));
    return button;
  }

  function episodeRow(api, episode) {
    var data = episode.UserData || {};
    // focuscontainer-x: on TVs, left and right stay on this line. Without it Jellyfin goes to the
    // nearest button in a straight line, often one above or below the list.
    var row = el("div", "listItem listItem-largeImage listItem-withContentWrapper focuscontainer-x");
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

  // TVs: Jellyfin centres the button in use, which cuts the logo off when the page opens. When the
  // buttons fit in the first screen, that screen stays whole.
  var moved = 0; // counts what the user does, so that nothing moves under their hands
  function keepTop(event) {
    var button = event.target;
    if (!root.classList.contains("layout-tv") || !button.closest || !button.closest("#itemDetailPage .mainDetailButtons")) return;
    var before = moved;
    // Jellyfin scrolls right after the focus, at once or over 270 ms; a slow TV is still filling the page
    [0, 320, 1200].forEach(function (wait) {
      setTimeout(function () {
        if (moved !== before || document.activeElement !== button || !window.scrollY) return;
        if (button.getBoundingClientRect().bottom + window.scrollY <= window.innerHeight * 0.92) window.scrollTo(0, 0);
      }, wait);
    });
  }
  ["keydown", "wheel", "pointerdown"].forEach(function (type) {
    window.addEventListener(type, function () { moved++; }, { capture: true, passive: true });
  });
  window.addEventListener("focusin", keepTop, true);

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

// Library pages. The page of a film or series library opens on a showcase, like the home page:
// a banner, then rows of posters (the latest, the best rated, then genre by genre). For series,
// the episodes to watch next come first.
//   - Jellyfin's own page stays underneath, hidden. "All movies" shows it (&abyss=all in the
//     address), and it is what plays a title or opens its menu: see press in the home cards
//   - "See all" and the Genres button open every title of a genre (&abyss=genre-action), so
//     that the Back button of the browser works everywhere
//   - genres come in the language of each title's source: they are translated and grouped here,
//     on screen only. "Comedy" and "Comédie" make one row, nothing changes in the library
// TVs and the classic layout keep Jellyfin's page. So does --abyss-library: 0 in the custom CSS.
(function () {
  "use strict";

  var MARKER = "--abyss-library";
  var LATEST = 600, ROW = 20, MIN_ROW = 6, MAX_ROWS = 12, SMALL = 20, PAGE = 100;
  var KEEP = 300000;
  var DAY = 86400000;
  var PAGES = { movies: { id: "moviesPage", type: "Movie" }, tv: { id: "tvshowsPage", type: "Series" } };
  var TEXT = {
    en: { genres: "Genres", all: "See all", allMovie: "All movies", allSeries: "All shows", nextup: "Next up", newMovie: "Recently added", newSeries: "New episodes", top: "Top rated", previous: "Previous", next: "Next" },
    fr: { genres: "Genres", all: "Tout voir", allMovie: "Tous les films", allSeries: "Toutes les séries", nextup: "À suivre", newMovie: "Nouveautés", newSeries: "Nouveaux épisodes", top: "Les mieux notés", topSeries: "Les mieux notées", previous: "Précédent", next: "Suivant" },
    es: { genres: "Géneros", all: "Ver todo", allMovie: "Todas las películas", allSeries: "Todas las series", nextup: "A continuación", newMovie: "Novedades", newSeries: "Nuevos episodios", top: "Mejor valoradas", previous: "Anterior", next: "Siguiente" },
    de: { genres: "Genres", all: "Alle anzeigen", allMovie: "Alle Filme", allSeries: "Alle Serien", nextup: "Als Nächstes", newMovie: "Neu hinzugefügt", newSeries: "Neue Folgen", top: "Am besten bewertet", previous: "Zurück", next: "Weiter" }
  };
  // key: [en, fr, es, de, other names]. The order is the one of the rows.
  var GENRES = {
    action: ["Action", "Action", "Acción", "Action", "Action & Adventure", "Action & Abenteuer"],
    crime: ["Crime", "Policier", "Crimen", "Krimi"],
    comedy: ["Comedy", "Comédie", "Comedia", "Komödie"],
    animation: ["Animation", "Animation", "Animación", "Animation"],
    horror: ["Horror", "Horreur", "Terror", "Horror"],
    scifi: ["Science fiction", "Science-fiction", "Ciencia ficción", "Science-Fiction", "Sci-Fi", "Sci-Fi & Fantasy"],
    family: ["Family", "En famille", "En familia", "Familie", "Familial", "Familia", "Children", "Kids", "Enfants", "Jeunesse"],
    thriller: ["Thriller", "Thriller", "Suspense", "Thriller"],
    adventure: ["Adventure", "Aventure", "Aventura", "Abenteuer", "Action & Adventure", "Action & Abenteuer"],
    fantasy: ["Fantasy", "Fantastique", "Fantasía", "Fantasy", "Sci-Fi & Fantasy"],
    drama: ["Drama", "Drame", "Drama", "Drama"],
    romance: ["Romance", "Romance", "Romance", "Liebesfilm"],
    anime: ["Anime", "Anime", "Anime", "Anime"],
    documentary: ["Documentary", "Documentaire", "Documental", "Dokumentation", "Dokumentarfilm"],
    mystery: ["Mystery", "Mystère", "Misterio", "Mystery"],
    history: ["History", "Histoire", "Historia", "Historie"],
    war: ["War", "Guerre", "Guerra", "Krieg", "Kriegsfilm", "War & Politics"],
    western: ["Western", "Western", "Western", "Western"],
    music: ["Music", "Musique", "Música", "Musik", "Musical"],
    reality: ["Reality", "Téléréalité", "Telerrealidad", "Reality-TV"],
    miniseries: ["Miniseries", "Mini-séries", "Miniseries", "Miniserien", "Mini-Series", "Mini-série"],
    sport: ["Sport", "Sport", "Deportes", "Sport", "Sports"],
    talk: ["Talk show", "Talk-show", "Entrevistas", "Talkshow", "Talk"],
    news: ["News", "Actualités", "Noticias", "Nachrichten"],
    soap: ["Soap opera", "Feuilletons", "Telenovelas", "Seifenopern", "Soap"],
    gameshow: ["Game show", "Jeux télévisés", "Concursos", "Spielshows"],
    food: ["Food", "Cuisine", "Cocina", "Kochen"],
    martial: ["Martial arts", "Arts martiaux", "Artes marciales", "Kampfsport"],
    tvmovie: ["TV movies", "Téléfilms", "Películas de TV", "TV-Filme", "TV Movie", "Téléfilm", "Película de TV", "TV-Film"]
  };
  var LANGUAGES = ["en", "fr", "es", "de"];
  // On a series page, crime comes before action: this is what series are made of
  var FIRST = { Movie: ["action", "comedy", "horror", "family"], Series: ["crime", "animation", "comedy", "drama"] };

  function language() {
    var lang = (document.documentElement.lang || navigator.language || "en").toLowerCase().split("-")[0];
    return TEXT[lang] ? lang : "en";
  }
  function text(key) { return TEXT[language()][key] || TEXT.en[key]; }

  // ---- What goes in the page ----

  // "Sci-Fi" and "sci fi", "Comédie" and "comedie"
  function plain(name) {
    var bare = String(name).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");
    return bare || String(name);
  }

  var keysOf = {};
  Object.keys(GENRES).forEach(function (key) {
    GENRES[key].forEach(function (name) {
      var keys = keysOf[plain(name)] = keysOf[plain(name)] || [];
      if (keys.indexOf(key) < 0) keys.push(key);
    });
  });

  // A genre nobody translated keeps its name
  function genreKeys(name) { return keysOf[plain(name)] || [plain(name)]; }

  // ["Comedy", "Comédie", "Kaiju"] -> { comedy: { title: "Comédie", names: ["Comedy", "Comédie"] }, kaiju: … }
  function grouped(names, lang) {
    var groups = {};
    names.forEach(function (name) {
      genreKeys(name).forEach(function (key) {
        var group = groups[key] = groups[key] || { title: GENRES[key] ? GENRES[key][LANGUAGES.indexOf(lang)] : name, names: [] };
        if (group.names.indexOf(name) < 0) group.names.push(name);
      });
    });
    return groups;
  }

  // 0 to 1, the same all day for a title: the page changes from one day to the next, not at each visit
  function chance(id, day) {
    var hash = 2166136261, value = id + day;
    for (var i = 0; i < value.length; i++) hash = Math.imul(hash ^ value.charCodeAt(i), 16777619);
    hash = Math.imul(hash ^ hash >>> 15, 2246822507);
    return ((hash ^ hash >>> 13) >>> 0) / 4294967296;
  }

  function started(item) {
    var data = item.UserData || {};
    return !!(data.Played || data.PlaybackPositionTicks > 0 || data.PlayedPercentage > 0 ||
      item.RecursiveItemCount > 0 && data.UnplayedItemCount < item.RecursiveItemCount);
  }

  // latest: the titles of the library, the last added first. best: the best rated first.
  // pinned: the titles of the banner when it is already on screen.
  // Each title is there once, in the banner or in one row.
  function arrange(type, latest, best, day, pinned) {
    var used = {};
    function twin(item) { return [item.Name, item.ProductionYear].join("|"); }
    function free(item) { return !used[twin(item)]; }
    function take(list, count) {
      return list.filter(function (item) {
        if (count < 1 || !free(item)) return false;
        count--;
        return used[twin(item)] = true;
      });
    }
    // 9.8 is the note of a title three people voted for
    function rating(item) { return item.CommunityRating <= 9.5 ? item.CommunityRating : 0; }
    // Well rated, not seen yet, and a part of chance
    function appeal(item, key) {
      var first = key && item.Genres && item.Genres[0] && genreKeys(item.Genres[0]).indexOf(key) >= 0;
      return (rating(item) || 5.5) / 10 + (first ? 0.3 : 0) + chance(item.Id, day) * 0.35 - (started(item) ? 1 : 0);
    }
    function sorted(list, key) {
      return list.map(function (item) { return { item: item, appeal: appeal(item, key) }; })
        .sort(function (a, b) { return b.appeal - a.appeal; }).map(function (entry) { return entry.item; });
    }
    function drawable(item) { return (item.BackdropImageTags || []).length > 0; }

    var onScreen = latest.filter(function (item) { return (pinned || []).indexOf(item.Id) >= 0; });

    if (latest.length < SMALL) return { banner: onScreen.length ? onScreen : sorted(latest.filter(drawable)).slice(0, 5), rows: [], small: true };

    // Thirty titles in rows of twenty would make a single row
    var size = Math.min(ROW, Math.max(9, Math.ceil(latest.length / 6)));
    var rows = [{ key: "new", items: take(latest, size) }];
    var candidates = latest.filter(drawable);
    var others = candidates.filter(free);
    // A library hardly larger than the first row: the banner shows titles of that row
    var banner = onScreen.length ? onScreen : sorted(others.length >= 5 ? others : candidates).slice(0, latest.length < 60 ? 4 : 6);
    take(banner, banner.length);
    rows.push({ key: "top", items: take(best.filter(function (item) { return rating(item) >= 7; }), size) });

    var byGenre = {};
    latest.forEach(function (item) {
      (item.Genres || []).forEach(function (name) {
        genreKeys(name).forEach(function (key) {
          var list = byGenre[key] = byGenre[key] || [];
          if (list.indexOf(item) < 0) list.push(item);
        });
      });
    });
    var order = FIRST[type].concat(Object.keys(GENRES), Object.keys(byGenre).sort(function (a, b) { return byGenre[b].length - byGenre[a].length; }));
    order.filter(function (key, index) { return byGenre[key] && order.indexOf(key) === index; }).forEach(function (key) {
      if (rows.length >= MAX_ROWS || byGenre[key].filter(free).length < MIN_ROW) return;
      rows.push({ key: "genre-" + key, items: take(sorted(byGenre[key], key), size) });
    });
    return { banner: banner, rows: rows.filter(function (row) { return row.key === "new" || row.items.length >= MIN_ROW; }), small: false };
  }

  // #/movies?topParentId=…&collectionType=movies&abyss=genre-action
  function read(hash) {
    var route = /^#\/(movies|tv)(?:\.html)?\?(.*)$/.exec(hash || "");
    if (!route) return null;
    var parameters = new URLSearchParams(route[2]);
    var library = parameters.get("topParentId");
    if (!library) return null;
    var view = parameters.get("abyss") || "";
    parameters.delete("abyss");
    return { library: library, view: view, page: PAGES[route[1]].id, type: PAGES[route[1]].type, base: "#/" + route[1] + "?" + parameters };
  }

  // The titles chosen for the banner of each library. At the next visit it opens with them at once,
  // without waiting for the whole library, while today's choice is made for the visit after.
  var BANNERS = "abyss-banners", WEEK = 7 * DAY;

  function banners() {
    try { return JSON.parse(window.localStorage.getItem(BANNERS)) || {}; } catch (error) { return {}; }
  }
  function remembered(key, now) {
    var entry = banners()[key];
    return entry && now - entry.at < WEEK && Array.isArray(entry.ids) ? entry.ids : [];
  }
  function remember(key, ids, now) {
    var all = banners();
    Object.keys(all).forEach(function (other) { if (!(now - all[other].at < WEEK)) delete all[other]; });
    all[key] = { at: now, ids: ids };
    try { window.localStorage.setItem(BANNERS, JSON.stringify(all)); } catch (error) { /* full or refused: chosen again next time */ }
  }

  // ---- What the server knows ----

  var kept = {}; // library -> { at, answer }

  function ask(where, query) {
    var api = window.ApiClient;
    var all = {
      ParentId: where.library, Recursive: true, IncludeItemTypes: where.type, Fields: "Genres,DateCreated,RecursiveItemCount",
      EnableImageTypes: "Primary,Backdrop,Logo", ImageTypeLimit: 1
    };
    Object.keys(query).forEach(function (key) { all[key] = query[key]; });
    return api.getItems(api.getCurrentUserId(), all);
  }

  var ORDER = {
    Movie: { SortBy: "DateCreated,SortName", SortOrder: "Descending" },
    Series: { SortBy: "DateLastContentAdded,SortName", SortOrder: "Descending" }
  };
  var BEST = { SortBy: "CommunityRating,SortName", SortOrder: "Descending" };

  function libraryKey(where) { return window.ApiClient.serverId() + window.ApiClient.getCurrentUserId() + where.library; }

  function library(where) {
    var api = window.ApiClient, user = api.getCurrentUserId();
    var key = libraryKey(where), old = kept[key];
    if (old && Date.now() - old.at < KEEP) return old.answer;
    var answer = Promise.all([
      ask(where, Object.assign({ Limit: LATEST }, ORDER[where.type])),
      ask(where, Object.assign({ Limit: 60, MinCommunityRating: 7 }, BEST)),
      api.getGenres(user, { ParentId: where.library, Recursive: true, IncludeItemTypes: where.type, SortBy: "SortName", EnableImages: false, EnableUserData: false }),
      api.getItem(user, where.library)
    ]).then(function (found) {
      return {
        latest: found[0].Items, total: found[0].TotalRecordCount, best: found[1].Items, name: found[3].Name,
        genres: found[2].Items.map(function (genre) { return genre.Name; })
      };
    });
    kept[key] = { at: Date.now(), answer: answer };
    answer.catch(function () { delete kept[key]; });
    return answer;
  }

  // What is being watched, then the next episodes. The page does without it if the server refuses.
  function nextUp(where) {
    if (where.type !== "Series" || where.view) return Promise.resolve([]);
    var api = window.ApiClient, user = api.getCurrentUserId();
    return Promise.all([
      api.getItems(user, { ParentId: where.library, Recursive: true, IncludeItemTypes: "Episode", Filters: "IsResumable", SortBy: "DatePlayed", SortOrder: "Descending", Limit: 12, ImageTypeLimit: 1 }),
      api.getNextUpEpisodes({ UserId: user, ParentId: where.library, Limit: 24, ImageTypeLimit: 1 })
    ]).then(function (found) {
      var series = {};
      return found[0].Items.concat(found[1].Items).filter(function (episode) {
        return !series[episode.SeriesId] && (series[episode.SeriesId] = true);
      }).slice(0, ROW);
    }).catch(function () { return []; });
  }

  // ---- Drawing ----

  function el(tag, className, content) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (content != null) node.textContent = content;
    return node;
  }

  function icon(name) {
    var node = el("span", "material-icons " + name);
    node.setAttribute("aria-hidden", "true");
    return node;
  }

  function link(where, view, className, content) {
    var node = el("a", className, content);
    node.href = where.base + (view ? "&abyss=" + encodeURIComponent(view) : "");
    // Asked for again, the page starts from its top
    node.addEventListener("click", function () { delete places[node.getAttribute("href")]; });
    return node;
  }

  function picture(item, wide) {
    var images = item.ImageTags || {};
    var source = images.Primary ? [item.Id, "Primary", images.Primary]
      : wide && item.ParentThumbImageTag ? [item.ParentThumbItemId, "Thumb", item.ParentThumbImageTag]
      : wide && (item.ParentBackdropImageTags || [])[0] ? [item.ParentBackdropItemId, "Backdrop", item.ParentBackdropImageTags[0]] : null;
    if (!source) return null;
    var sharp = Math.min(window.devicePixelRatio || 1, 2);
    var width = wide ? 400 : window.innerWidth < 700 ? 160 : 240;
    return window.ApiClient.getScaledImageUrl(source[0], {
      type: source[1], tag: source[2], fillWidth: Math.round(width * sharp), fillHeight: Math.round(width * (wide ? 9 / 16 : 1.5) * sharp), quality: 90
    });
  }

  function show(card) {
    var source = card.getAttribute("data-picture");
    if (source) card.querySelector(".cardImageContainer").style.backgroundImage = 'url("' + source + '")';
    card.removeAttribute("data-picture");
  }

  // The pictures of a row are asked for a little before it comes into view
  var watcher = typeof IntersectionObserver === "function" ? new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (!entry.isIntersecting) return;
      watcher.unobserve(entry.target);
      if (entry.target.abyssSeen) entry.target.abyssSeen();
      else if (entry.target.matches(".card")) show(entry.target);
      else entry.target.querySelectorAll(".card[data-picture]").forEach(show);
    });
  }, { rootMargin: "500px 0px" }) : null;

  // Which arrows a row needs. Every row is measured before any is changed: one after the other,
  // the browser would lay out the whole page again for each of them.
  function ends(lines) {
    lines.map(function (line) { return [line, line.scrollWidth - line.clientWidth, line.scrollLeft]; })
      .forEach(function (found) { found[0].abyssEnds(found[1], found[2]); });
  }
  var sizes = typeof ResizeObserver === "function" ? new ResizeObserver(function (entries) {
    ends(entries.map(function (entry) { return entry.target; }));
  }) : null;

  // The same marks as Jellyfin's cards: its styles, abyss.css and the larger card rely on them
  function drawCard(item, shape) {
    var wide = shape === "overflowBackdrop", data = item.UserData || {};
    var card = el("div", "card " + shape + "Card card-hoverable card-withuserdata");
    card.setAttribute("data-id", item.Id);
    card.setAttribute("data-type", item.Type);
    card.setAttribute("data-serverid", item.ServerId);
    card.setAttribute("data-positionticks", String(data.PlaybackPositionTicks || 0));
    var box = card.appendChild(el("div", "cardBox cardBox-bottompadded"));
    var scalable = box.appendChild(el("div", "cardScalable"));
    scalable.appendChild(el("div", "cardPadder cardPadder-" + shape));
    var image = scalable.appendChild(el("a", "cardImageContainer coveredImage cardContent"));
    image.href = "#/details?id=" + item.Id + "&serverId=" + item.ServerId;
    var number = wide && item.ParentIndexNumber != null && item.IndexNumber != null ? "S" + item.ParentIndexNumber + " E" + item.IndexNumber + " \u2013 " : "";
    image.setAttribute("aria-label", wide ? [item.SeriesName, number + item.Name].filter(Boolean).join(", ") : item.Name);
    var source = picture(item, wide);
    if (source) card.setAttribute("data-picture", source);
    else image.appendChild(el("div", "cardText cardDefaultText", item.SeriesName || item.Name));

    var marks = el("div", "cardIndicators");
    if (data.Played) marks.appendChild(el("div", "playedIndicator indicator")).appendChild(icon("check")).classList.add("indicatorIcon");
    else if (data.UnplayedItemCount > 0) marks.appendChild(el("div", "countIndicator indicator", data.UnplayedItemCount));
    if (marks.firstChild) scalable.appendChild(marks);
    if (data.PlaybackPositionTicks > 0 && data.PlayedPercentage > 0) {
      var foot = image.appendChild(el("div", "innerCardFooter fullInnerCardFooter innerCardFooterClear"));
      foot.appendChild(el("div", "itemProgressBar")).appendChild(el("div", "itemProgressBarForeground")).style.width = data.PlayedPercentage + "%";
    }
    if (wide) {
      box.appendChild(el("div", "cardText cardTextCentered cardText-first")).appendChild(el("bdi", "", item.SeriesName || item.Name));
      box.appendChild(el("div", "cardText cardTextCentered cardText-secondary")).appendChild(el("bdi", "", number + item.Name));
    }

    // Right button of the mouse, or a long press: the menu Jellyfin gives to this title
    var menu = scalable.appendChild(el("button", "abyss-card-menu"));
    menu.type = "button";
    menu.hidden = true;
    menu.setAttribute("data-action", "menu");
    menu.addEventListener("click", function () { window.abyssMenu(item, scalable.getBoundingClientRect()); });
    card.addEventListener("contextmenu", function (event) {
      if (window.abyssMenu(item, scalable.getBoundingClientRect())) event.preventDefault();
    });
    return card;
  }

  function drawRow(where, title, view, items, shape, className) {
    var section = el("div", "verticalSection abyss-library-row" + (className ? " " + className : ""));
    var head = section.appendChild(el("div", "sectionTitleContainer sectionTitleContainer-cards padded-left"));
    var name = el("h2", "sectionTitle sectionTitle-cards", title);
    if (view) {
      var all = head.appendChild(link(where, view, "abyss-library-more"));
      all.appendChild(name);
      var more = all.appendChild(el("span", "", text("all")));
      more.appendChild(icon("chevron_right"));
    } else head.appendChild(name);

    var line = el("div", "abyss-line padded-left padded-right");
    items.forEach(function (item) { line.appendChild(drawCard(item, shape)); });
    var arrows = head.appendChild(el("div", "abyss-line-arrows"));
    var buttons = [["previous", "chevron_left", -1], ["next", "chevron_right", 1]].map(function (side) {
      var button = arrows.appendChild(el("button", "paper-icon-button-light"));
      button.type = "button";
      button.title = text(side[0]);
      button.appendChild(icon(side[1]));
      button.addEventListener("click", function () { line.scrollBy({ left: side[2] * line.clientWidth * 0.85, behavior: "smooth" }); });
      return button;
    });
    line.abyssEnds = function (room, at) {
      arrows.hidden = room < 8;
      buttons[0].disabled = at < 8;
      buttons[1].disabled = at > room - 8;
    };
    line.addEventListener("scroll", function () { ends([line]); }, { passive: true });
    if (sizes) sizes.observe(line);
    section.appendChild(line);
    if (watcher) watcher.observe(section);
    else section.querySelectorAll(".card[data-picture]").forEach(show);
    return section;
  }

  // Every title of a genre, a hundred at a time
  function drawGrid(where, query) {
    var grid = el("div", "abyss-library-grid padded-left padded-right");
    var foot = el("div", "abyss-library-foot"), at = 0, asking = false;
    function add() {
      if (asking) return Promise.resolve();
      asking = true;
      return ask(where, Object.assign({ StartIndex: at, Limit: PAGE }, query)).then(function (found) {
        asking = false;
        at += found.Items.length;
        found.Items.forEach(function (item) {
          var card = grid.insertBefore(drawCard(item, "portrait"), foot);
          if (watcher) watcher.observe(card); else show(card);
        });
        if (!found.Items.length || at >= found.TotalRecordCount) foot.remove();
        else if (watcher) watcher.observe(foot);
        return found.TotalRecordCount;
      });
    }
    grid.appendChild(foot);
    foot.abyssSeen = function () { add().catch(function () { asking = false; }); };
    return add().then(function (total) { return { grid: grid, total: total }; });
  }

  function drawBar(where, title, data, total) {
    var bar = el("div", "abyss-library-bar padded-left padded-right");
    var name = bar.appendChild(el("h1", "abyss-library-name"));
    if (where.view) {
      name.appendChild(link(where, "", "abyss-library-from", data.name));
      name.appendChild(el("span", "", title));
      name.appendChild(el("small", "", total));
    } else name.textContent = title;

    var groups = grouped(data.genres, language());
    var keys = Object.keys(groups).sort(function (a, b) { return groups[a].title.localeCompare(groups[b].title, language()); });
    if (keys.length > 1) {
      var place = bar.appendChild(el("div", "abyss-library-genres"));
      var button = place.appendChild(el("button", "abyss-library-chip", text("genres")));
      button.type = "button";
      button.appendChild(icon("expand_more"));
      button.setAttribute("aria-expanded", "false");
      var list = place.appendChild(el("nav", "abyss-library-list"));
      list.setAttribute("aria-label", text("genres"));
      list.hidden = true;
      keys.forEach(function (key) {
        var entry = list.appendChild(link(where, "genre-" + key, "", groups[key].title));
        if (where.view === "genre-" + key) entry.setAttribute("aria-current", "page");
      });
      button.addEventListener("click", function () { open(list.hidden); });
      place.abyssOpen = open;
    }
    function open(state) {
      list.hidden = !state;
      button.setAttribute("aria-expanded", String(state));
    }
    bar.appendChild(link(where, "all", "abyss-library-chip", text("all" + where.type) + " (" + new Intl.NumberFormat(language()).format(data.total) + ")"));
    return bar;
  }

  function closeGenres(event) {
    if (event.type === "keydown" && event.key !== "Escape") return;
    document.querySelectorAll(".abyss-library-genres").forEach(function (place) {
      if (place.abyssOpen && (event.type !== "pointerdown" || !place.contains(event.target))) place.abyssOpen(false);
    });
  }
  document.addEventListener("pointerdown", closeGenres);
  document.addEventListener("keydown", closeGenres);
  window.addEventListener("blur", closeGenres); // a click in the banner, which is a page of its own

  // Under the banner, one or two rows are on screen. The others come one at a time, when the browser
  // has nothing better to do: all at once, they would hold up the picture of the banner
  var idle = typeof requestIdleCallback === "function"
    ? function (run) { requestIdleCallback(run, { timeout: 200 }); }
    : function (run) { setTimeout(run, 60); };

  function drawRows(rows, draws, all) {
    draws.splice(0, all ? draws.length : window.innerHeight > 1100 ? 2 : 1).forEach(function (draw) { rows.appendChild(draw()); });
    function next() {
      if (!rows.isConnected || !draws.length) return;
      rows.appendChild(draws.shift()());
      idle(next);
    }
    if (draws.length) idle(next);
  }

  function fill(host, where, whole) {
    return Promise.all([library(where), nextUp(where)]).then(function (found) {
      var data = found[0], groups = grouped(data.genres, language());
      if (!data.total) return false;
      if (where.view) {
        var genre = groups[where.view.replace(/^genre-/, "")];
        var title = where.view === "new" ? text("new" + where.type) : where.view === "top" ? topTitle(where) : genre && genre.title;
        if (!title) return false;
        return drawGrid(where, where.view === "new" ? ORDER[where.type] : where.view === "top" ? BEST
          : { Genres: genre.names.join("|"), SortBy: "SortName", SortOrder: "Ascending" }).then(function (drawn) {
          host.classList.add("abyss-library-plain");
          host.appendChild(drawBar(where, title, data, drawn.total));
          host.appendChild(drawn.grid);
          return true;
        });
      }

      var today = new Date().toDateString(), key = libraryKey(where), early = host.getAttribute("data-featured") || "";
      var page = arrange(where.type, data.latest, data.best, today, early.split(","));
      var chosen = early ? arrange(where.type, data.latest, data.best, today) : page;
      remember(key, chosen.banner.map(function (item) { return item.Id; }), Date.now());
      host.insertBefore(drawBar(where, data.name, data), host.firstChild);
      var rows = el("div", "sections homeSectionsContainer"), draws = [];
      if (found[1].length) rows.appendChild(drawRow(where, text("nextup"), null, found[1], "overflowBackdrop", "ContinueWatchingNextUp"));
      page.rows.forEach(function (row) {
        var title = row.key === "new" ? text("new" + where.type) : row.key === "top" ? topTitle(where) : groups[row.key.slice(6)];
        // The server gave the genre with a title but not in its list: rare, and no page to open
        draws.push(function () { return drawRow(where, title && title.title || title || row.key.slice(6), title && row.key, row.items, "overflowPortrait"); });
      });
      if (page.small) rows.appendChild(drawRow(where, text("all" + where.type), "all", data.latest, "overflowPortrait"));
      var featured = page.banner.map(function (item) { return item.Id; }).join(",");
      // The titles remembered are all gone from the library: another banner takes the place
      if (early && !early.split(",").some(function (id) { return featured.indexOf(id) >= 0; })) {
        var frame = host.querySelector("iframe");
        if (frame) frame.remove();
        early = "";
      }
      if (featured && !early) host.setAttribute("data-featured", featured); // the banner comes from installSpotlight
      if (!featured) { host.removeAttribute("data-featured"); host.classList.add("abyss-library-plain"); }
      host.appendChild(rows);
      drawRows(rows, draws, whole);
      return true;
    });
  }

  function topTitle(where) { return where.type === "Series" && TEXT[language()].topSeries || text("top"); }

  // ---- Which page is there ----

  var places = {}; // how far down each page was, to come back to the same row
  var shown = null; // { key, host, place }

  function placeKey() { return (history.state && history.state.key) || location.hash; }

  function comeBack(host, place) {
    var top = places[place];
    if (!top) return;
    var stop = false, events = ["wheel", "touchstart", "keydown", "pointerdown"];
    function moved() { stop = true; }
    events.forEach(function (type) { window.addEventListener(type, moved, { passive: true, once: true }); });
    // Jellyfin goes back to the top once the page is there
    [0, 60, 160, 320].forEach(function (delay) {
      setTimeout(function () { if (!stop && host.isConnected && shown && shown.host === host) window.scrollTo(0, top); }, delay);
    });
    setTimeout(function () { events.forEach(function (type) { window.removeEventListener(type, moved); }); }, 400);
  }

  function leave() {
    if (shown) shown.host.remove();
    shown = null;
    document.documentElement.classList.remove("abyss-library-on");
  }

  function sync() {
    if (/^#\/video/.test(location.hash)) kept = {}; // something is played: what is seen changes
    var where = read(location.hash), root = document.documentElement;
    // The next page is on its way: the showcase stays until it is there, not Jellyfin's grid
    if (shown && shown.host.isConnected && !(where && where.page === shown.host.parentNode.id)) return;
    var page = where && document.querySelector("#" + where.page + ":not(.hide)");
    if (!page || where.view === "all" || !window.ApiClient || root.classList.contains("layout-tv") ||
      !page.querySelector(":scope > .MuiBox-root") || getComputedStyle(root).getPropertyValue(MARKER).trim() !== "1") {
      if (shown || root.classList.contains("abyss-library-on")) leave();
      return;
    }
    var key = [where.library, where.view, language()].join("|");
    if (shown && shown.key === key && shown.host.parentNode === page) return;
    if (failed === location.hash) return;
    var samePage = shown && shown.host.parentNode === page;
    leave();
    var host = el("div", "abyss-library"), place = placeKey();
    var early = where.view ? [] : remembered(libraryKey(where), Date.now());
    if (early.length) host.setAttribute("data-featured", early.join(","));
    page.insertBefore(host, page.firstChild);
    // From the foot of a genre to another view: Jellyfin sees the same page and does not go up
    if (samePage && !places[place]) window.scrollTo(0, 0);
    root.classList.add("abyss-library-on");
    var current = shown = { key: key, host: host, place: null };
    fill(host, where, !!places[place]).then(function (done) {
      if (shown !== current) return;
      if (!done) { failed = location.hash; leave(); return; }
      host.classList.add("abyss-library-ready");
      comeBack(host, place);
      current.place = place;
    }).catch(function (error) {
      console.warn("[deeper-abyss] library page left as it is", error);
      if (shown === current) { failed = location.hash; leave(); }
    });
  }

  var failed = null; // an address the showcase could not draw: Jellyfin's page stays there
  window.addEventListener("hashchange", function () { failed = null; safe(); });
  window.addEventListener("scroll", function () {
    if (shown && shown.place && shown.place === placeKey() && shown.host.isConnected) places[shown.place] = window.scrollY;
  }, { passive: true });

  function safe() {
    try { sync(); } catch (error) { console.warn("[deeper-abyss] library page", error); }
  }

  var waiting = false;
  new MutationObserver(function () {
    if (waiting) return;
    waiting = true;
    // Before the next picture: Jellyfin's page must not be seen first
    requestAnimationFrame(function () { waiting = false; safe(); });
  }).observe(document.documentElement, { childList: true, subtree: true });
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
  // On a library page this list is the one of Jellyfin's own page, under the showcase.
  // box: where the title is on the screen, for its menu to open there
  function press(item, action, box) {
    var list = Array.prototype.find.call(document.querySelectorAll(HOME + " .itemsContainer, .abyss-library ~ * .itemsContainer"), function (container) {
      return container.querySelector(".card");
    });
    if (!list || !item || !item.Id) return false;
    var card = document.createElement("div");
    if (box) card.style.cssText = "position:fixed;visibility:hidden;left:" + box.left + "px;top:" + box.top + "px;width:" + box.width + "px;height:" + box.height + "px";
    else card.hidden = true;
    card.setAttribute("data-id", item.Id);
    card.setAttribute("data-serverid", item.ServerId || window.ApiClient.serverId());
    card.setAttribute("data-type", item.Type);
    card.setAttribute("data-mediatype", item.MediaType || "");
    card.setAttribute("data-isfolder", String(!!item.IsFolder));
    card.setAttribute("data-positionticks", String((item.UserData || {}).PlaybackPositionTicks || 0));
    var button = document.createElement("button");
    button.className = "itemAction";
    if (box) button.style.cssText = "width:100%;height:100%";
    button.setAttribute("data-action", action);
    card.appendChild(button);
    list.appendChild(card);
    button.click();
    // Jellyfin loads its menu first, then asks where the title is
    if (box) setTimeout(function () { card.remove(); }, 4000);
    else card.remove();
    return true;
  }

  window.abyssPlay = function (item) { return press(item, "resume"); };
  window.abyssMenu = function (item, box) { return press(item, "menu", box); };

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
    var card = target.closest(HOME + " .card[data-id], .abyss-library .card[data-id]");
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
// Sign-in page. The name of the server is written above the form, and a TV offers the code of Quick
// Connect at once, with a QR code: typing a password with a remote is the last thing anyone wants.
// The phone opens Jellyfin's own page with the code filled in, and its user still has to approve.
// Everything Jellyfin puts on the page stays there; abyss.css does the rest. Without the theme, or
// without Quick Connect on the server, a TV keeps the form alone.
(function () {
  "use strict";

  var ASK = 5000; // between two questions to the server, as Jellyfin does
  var GIVE_UP = 30 * 60000; // a TV left on this page does not ask for codes all night
  var TEXT = {
    en: { button: "Sign in with a code", phone: "With a phone", scan: "Scan this code, then confirm.", or: "Or, on a device already signed in, open “Quick Connect” and enter:", only: "On a device already signed in, open “Quick Connect” and enter:", remote: "With the remote", again: "Show a new code", qr: "QR code to sign in" },
    fr: { button: "Se connecter avec un code", phone: "Avec un téléphone", scan: "Scanner ce code, puis confirmer.", or: "Ou, sur un appareil déjà connecté, ouvrir «\u00a0Connexion rapide\u00a0» et saisir\u00a0:", only: "Sur un appareil déjà connecté, ouvrir «\u00a0Connexion rapide\u00a0» et saisir\u00a0:", remote: "Avec la télécommande", again: "Afficher un nouveau code", qr: "QR code de connexion" },
    es: { button: "Iniciar sesión con un código", phone: "Con un teléfono", scan: "Escanear este código y confirmar.", or: "O, en un dispositivo con la sesión iniciada, abrir «Conexión rápida» e introducir:", only: "En un dispositivo con la sesión iniciada, abrir «Conexión rápida» e introducir:", remote: "Con el mando", again: "Mostrar otro código", qr: "Código QR para iniciar sesión" },
    de: { button: "Mit einem Code anmelden", phone: "Mit einem Handy", scan: "Diesen Code scannen und bestätigen.", or: "Oder auf einem angemeldeten Gerät „Quick Connect“ öffnen und eingeben:", only: "Auf einem angemeldeten Gerät „Quick Connect“ öffnen und eingeben:", remote: "Mit der Fernbedienung", again: "Neuen Code anzeigen", qr: "QR-Code zum Anmelden" },
  };

  // ---- QR code ----
  // Text as bytes, error correction M, versions 1 to 10: up to 213 bytes, enough for an address.
  var ECC = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26]; // correction bytes of a block, by version
  var BLOCKS = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];

  // How many bytes a version holds, correction included
  function capacity(version) {
    var bits = (16 * version + 128) * version + 64;
    if (version > 1) {
      var marks = Math.floor(version / 7) + 2;
      bits -= (25 * marks - 10) * marks - 55;
      if (version > 6) bits -= 36;
    }
    return Math.floor(bits / 8);
  }

  function times(a, b) {
    var result = 0;
    for (var bit = 7; bit >= 0; bit--) {
      result = (result << 1) ^ ((result >>> 7) * 0x11d);
      if ((b >>> bit) & 1) result ^= a;
    }
    return result;
  }

  function correction(data, degree) {
    var divisor = [], root = 1, i, j;
    for (i = 0; i < degree; i++) divisor.push(i === degree - 1 ? 1 : 0);
    for (i = 0; i < degree; i++) {
      for (j = 0; j < degree; j++) divisor[j] = times(divisor[j], root) ^ (j + 1 < degree ? divisor[j + 1] : 0);
      root = times(root, 2);
    }
    var rest = divisor.map(function () { return 0; });
    data.forEach(function (byte) {
      var factor = byte ^ rest.shift();
      rest.push(0);
      divisor.forEach(function (value, index) { rest[index] ^= times(value, factor); });
    });
    return rest;
  }

  // The bytes in the order they are drawn: the blocks take turns, then their correction
  function codewords(bytes, version) {
    var total = capacity(version), count = BLOCKS[version], ecc = ECC[version], room = total - count * ecc;
    var bits = [], data = [], i;
    function put(value, length) { for (var bit = length - 1; bit >= 0; bit--) bits.push((value >>> bit) & 1); }
    put(4, 4);
    put(bytes.length, version < 10 ? 8 : 16);
    bytes.forEach(function (byte) { put(byte, 8); });
    put(0, Math.min(4, room * 8 - bits.length));
    while (bits.length % 8) bits.push(0);
    for (i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(""), 2));
    for (i = 0; data.length < room; i++) data.push(i % 2 ? 0x11 : 0xec);

    var small = Math.floor(room / count), long = room % count, blocks = [], at = 0;
    for (i = 0; i < count; i++) {
      var size = small + (i >= count - long ? 1 : 0);
      blocks.push(data.slice(at, at + size));
      at += size;
    }
    var out = [];
    for (i = 0; i <= small; i++) blocks.forEach(function (block) { if (i < block.length) out.push(block[i]); });
    var ends = blocks.map(function (block) { return correction(block, ecc); });
    for (i = 0; i < ecc; i++) ends.forEach(function (end) { out.push(end[i]); });
    return out;
  }

  var MASKS = [
    function (x, y) { return (x + y) % 2; },
    function (x, y) { return y % 2; },
    function (x) { return x % 3; },
    function (x, y) { return (x + y) % 3; },
    function (x, y) { return (Math.floor(x / 3) + Math.floor(y / 2)) % 2; },
    function (x, y) { return (x * y) % 2 + (x * y) % 3; },
    function (x, y) { return ((x * y) % 2 + (x * y) % 3) % 2; },
    function (x, y) { return ((x + y) % 2 + (x * y) % 3) % 2; },
  ];

  // Long runs and squares of one colour make a code harder to read. Any mask can be read, this only picks a good one.
  function untidy(grid) {
    var size = grid.length, points = 0;
    for (var a = 0; a < size; a++) {
      var row = 0, column = 0;
      for (var b = 0; b < size; b++) {
        row = b && grid[a][b] === grid[a][b - 1] ? row + 1 : 1;
        column = b && grid[b][a] === grid[b - 1][a] ? column + 1 : 1;
        points += (row === 5 ? 3 : row > 5 ? 1 : 0) + (column === 5 ? 3 : column > 5 ? 1 : 0);
        if (a && b && grid[a][b] === grid[a - 1][b] && grid[a][b] === grid[a][b - 1] && grid[a][b] === grid[a - 1][b - 1]) points += 3;
      }
    }
    return points;
  }

  // Rows of true (dark) and false. null when the text is too long.
  function qrMatrix(text) {
    var bytes = Array.prototype.slice.call(new TextEncoder().encode(text)), version = 1;
    while (version <= 10 && bytes.length + (version < 10 ? 2 : 3) > capacity(version) - BLOCKS[version] * ECC[version]) version++;
    if (version > 10) return null;

    var size = 17 + 4 * version, grid = [], fixed = [], i, x, y;
    for (y = 0; y < size; y++) {
      grid.push([]);
      fixed.push([]);
      for (x = 0; x < size; x++) { grid[y].push(false); fixed[y].push(false); }
    }
    function set(px, py, dark) {
      if (px < 0 || py < 0 || px >= size || py >= size) return;
      grid[py][px] = !!dark;
      fixed[py][px] = true;
    }
    function mark(cx, cy, reach) {
      for (var dy = -reach; dy <= reach; dy++) for (var dx = -reach; dx <= reach; dx++) {
        var ring = Math.max(Math.abs(dx), Math.abs(dy));
        set(cx + dx, cy + dy, reach === 4 ? ring !== 2 && ring !== 4 : ring !== 1);
      }
    }
    // The mask in use, protected by its own correction, written twice
    function format(mask) {
      var rest = mask; // 00, for the correction M, then the mask
      for (var n = 0; n < 10; n++) rest = (rest << 1) ^ ((rest >>> 9) * 0x537);
      var bits = ((mask << 10) | rest) ^ 0x5412;
      function bit(n) { return (bits >>> n) & 1; }
      for (n = 0; n < 6; n++) set(8, n, bit(n));
      set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
      for (n = 9; n < 15; n++) set(14 - n, 8, bit(n));
      for (n = 0; n < 8; n++) set(size - 1 - n, 8, bit(n));
      for (n = 8; n < 15; n++) set(8, size - 15 + n, bit(n));
      set(8, size - 8, true);
    }

    for (i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    mark(3, 3, 4); mark(size - 4, 3, 4); mark(3, size - 4, 4);
    if (version > 1) {
      var places = version < 7 ? [6, size - 7] : [6, (size - 1) / 2, size - 7];
      places.forEach(function (cx, a) {
        places.forEach(function (cy, b) {
          var last = places.length - 1;
          if (!(a === 0 && b === 0) && !(a === 0 && b === last) && !(a === last && b === 0)) mark(cx, cy, 2);
        });
      });
    }
    if (version > 6) {
      var rest = version;
      for (i = 0; i < 12; i++) rest = (rest << 1) ^ ((rest >>> 11) * 0x1f25);
      for (i = 0; i < 18; i++) {
        var dark = (((version << 12) | rest) >>> i) & 1, far = size - 11 + i % 3, near = Math.floor(i / 3);
        set(far, near, dark);
        set(near, far, dark);
      }
    }
    format(0);

    var words = codewords(bytes, version), at = 0;
    for (var right = size - 1; right > 0; right -= 2) {
      if (right === 6) right = 5; // the dotted line
      for (var step = 0; step < size; step++) for (var side = 0; side < 2; side++) {
        x = right - side;
        y = ((right + 1) & 2) === 0 ? size - 1 - step : step;
        if (!fixed[y][x] && at < words.length * 8) {
          grid[y][x] = !!((words[at >>> 3] >>> (7 - (at & 7))) & 1);
          at++;
        }
      }
    }

    function flip(mask) {
      for (var fy = 0; fy < size; fy++) for (var fx = 0; fx < size; fx++) {
        if (!fixed[fy][fx] && MASKS[mask](fx, fy) === 0) grid[fy][fx] = !grid[fy][fx];
      }
    }
    var best = 0, least = Infinity;
    for (i = 0; i < 8; i++) {
      flip(i);
      format(i);
      var points = untidy(grid);
      if (points < least) { least = points; best = i; }
      flip(i);
    }
    flip(best);
    format(best);
    return grid;
  }

  // ---- The code ----

  function spaced(code) {
    return code.length === 6 ? code.slice(0, 3) + " " + code.slice(3) : code;
  }

  // The page of Jellyfin where the code is approved. null when only this device can open the address.
  function phoneAddress(server, code) {
    if (!/^https?:\/\//i.test(server) || /^https?:\/\/(localhost|127\.|\[::1\])/i.test(server)) return null;
    return server.replace(/\/+$/, "") + "/web/#/quickconnect?code=" + encodeURIComponent(code);
  }

  // Asks for a code, waits for its approval, and takes another one when it has expired.
  // here(): the page is still the one that asked. tell: code(text), done(result), pause(), lost().
  function follow(api, here, tell) {
    var began = Date.now();

    function renew() {
      if (!here()) return;
      if (Date.now() - began > GIVE_UP) { tell.pause(); return; }
      api.ajax({ type: "POST", url: api.getUrl("/QuickConnect/Initiate") }, true).then(function (response) {
        return response.json();
      }).then(function (answer) {
        if (!here()) return;
        if (!answer.Code || !answer.Secret) throw new Error("no code");
        tell.code(answer.Code);
        wait(answer.Secret);
      }).catch(function () {
        if (here()) tell.lost();
      });
    }

    function wait(secret) {
      setTimeout(function () {
        if (!here()) return;
        if (Date.now() - began > GIVE_UP) { tell.pause(); return; }
        if (document.hidden) { wait(secret); return; }
        api.getJSON(api.getUrl("/QuickConnect/Connect?Secret=" + encodeURIComponent(secret))).then(function (state) {
          if (!here()) return;
          if (!state.Authenticated) { wait(secret); return; }
          api.quickConnect(secret).then(tell.done);
        }, function (error) {
          if (error && error.status) renew(); // the server does not know this code any more
          else wait(secret); // the network was away for a moment
        });
      }, ASK);
    }

    renew();
  }

  // ---- The page ----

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

  function serverId() {
    var match = /[?&]serverid=([0-9a-f]+)/i.exec(location.hash);
    return match ? match[1] : null;
  }

  // Jellyfin keeps the name of the servers it knows: the page has it at once
  function knownName() {
    try {
      var id = serverId(), servers = JSON.parse(localStorage.getItem("jellyfin_credentials")).Servers;
      var server = servers.filter(function (one) { return !id || one.Id === id; })[0];
      return (server && server.Name) || "";
    } catch (e) {
      return "";
    }
  }

  function drawing(matrix) {
    var ns = "http://www.w3.org/2000/svg", edge = 4, size = matrix.length + 2 * edge, path = "";
    matrix.forEach(function (row, y) {
      row.forEach(function (dark, x) { if (dark) path += "M" + (x + edge) + " " + (y + edge) + "h1v1h-1z"; });
    });
    var svg = document.createElementNS(ns, "svg"), shape = document.createElementNS(ns, "path");
    svg.setAttribute("viewBox", "0 0 " + size + " " + size);
    svg.setAttribute("shape-rendering", "crispEdges");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", text("qr"));
    svg.setAttribute("class", "abyss-login-qr");
    shape.setAttribute("d", path);
    svg.appendChild(shape);
    return svg;
  }

  // Where Jellyfin was going before it asked who is there
  function target() {
    var match = /[?&]url=([^&]+)/.exec(location.hash);
    try {
      var url = match ? decodeURIComponent(match[1]) : "";
      return url.charAt(0) === "/" ? url : "/home";
    } catch (e) {
      return "/home";
    }
  }

  function enter(api, result) {
    var jellyfin = window.Dashboard;
    if (jellyfin && jellyfin.onServerChanged && jellyfin.navigate) {
      jellyfin.onServerChanged(result.User.Id, result.AccessToken, api);
      jellyfin.navigate(target());
    } else {
      location.hash = target();
      location.reload();
    }
  }

  function offerCode(page, box, api, here) {
    var block = el("div", "abyss-login-code");
    var remote = el("h2", "abyss-login-remote", text("remote"));

    function leave() {
      block.remove();
      remote.remove();
      page.classList.remove("abyss-login-with-code");
    }

    follow(api, here, {
      code: function (code) {
        var address = phoneAddress(api.serverAddress(), code), matrix = address && qrMatrix(address);
        var words = el("div", "abyss-login-words");
        words.appendChild(el("h2", null, text("phone")));
        if (matrix) words.appendChild(el("p", null, text("scan")));
        words.appendChild(el("p", matrix ? "abyss-login-or" : null, text(matrix ? "or" : "only")));
        words.appendChild(el("strong", null, spaced(code)));
        block.textContent = "";
        if (matrix) block.appendChild(drawing(matrix));
        block.appendChild(words);
        if (!block.isConnected) {
          var form = box.querySelector(".manualLoginForm");
          box.insertBefore(block, form);
          box.insertBefore(remote, form);
          page.classList.add("abyss-login-with-code");
        }
      },
      done: function (result) { enter(api, result); },
      pause: function () {
        var again = el("button", "raised emby-button show-focus", text("again"));
        again.type = "button";
        again.addEventListener("click", function () {
          leave();
          prepare(page);
        });
        block.textContent = "";
        block.appendChild(again);
      },
      lost: leave,
    });
  }

  function prepare(page) {
    var token = ++run;
    var box = page.querySelector(".manualLoginForm") && page.querySelector(".manualLoginForm").parentElement;
    if (!box) return;
    function here() { return token === run && page.isConnected && !page.classList.contains("hide"); }

    Array.prototype.forEach.call(box.querySelectorAll(".abyss-login-code, .abyss-login-remote"), function (old) { old.remove(); });
    page.classList.remove("abyss-login-with-code");
    page.classList.add("abyss-login");

    var name = box.querySelector(".abyss-login-name");
    if (!name) {
      name = el("div", "abyss-login-name");
      box.insertBefore(name, box.firstChild);
    }
    name.textContent = knownName();

    // The name of each field lies in it, and moves up once something is typed
    Array.prototype.forEach.call(box.querySelectorAll(".manualLoginForm .emby-input, .manualLoginForm input[is='emby-input']"), function (input) {
      input.setAttribute("placeholder", " ");
    });
    var quick = box.querySelector(".btnQuick span");
    if (quick) quick.textContent = text("button");

    var api = window.ApiClient;
    if (!api || !api.getQuickConnect) return;
    if (!name.textContent) {
      api.getPublicSystemInfo().then(function (info) {
        if (here()) name.textContent = info.ServerName || "";
      }).catch(function () { /* the page does without */ });
    }

    // The theme may still be loading: its mark says that the block will be styled
    (function themed(attempt) {
      if (!here() || !document.documentElement.classList.contains("layout-tv")) return;
      if (getComputedStyle(page).getPropertyValue("--abyss-login").trim() !== "1") {
        if (attempt < 20) setTimeout(themed, 500, attempt + 1);
        return;
      }
      api.getQuickConnect("Enabled").then(function (enabled) {
        if (enabled === true && here()) offerCode(page, box, api, here);
      }).catch(function () { /* the form alone */ });
    })(0);
  }

  document.addEventListener("viewshow", function (event) {
    if (event.target && event.target.id === "loginPage") prepare(event.target);
    else run++;
  });
  var shown = document.querySelector("#loginPage:not(.hide)");
  if (shown) prepare(shown);
})();
