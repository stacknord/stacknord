// StackNord inline edit mode (v1). PONYTAIL: vanilla JS, no framework, no
// build step - this file is served as-is from /assets/js/edit-mode.js and
// only ever loaded on a page that editmode.ts (server side) has already
// confirmed belongs to an authenticated admin (data-cms-edit="1" on <body>).
// An anonymous visitor's page never gets this <script> tag at all.
//
// RICHTEXT CAVEAT: fields are made contentEditable=true as PLAIN text
// editing - no bold/link/heading toolbar (ponytail: v1 ships without one).
// A few theme headings wrap their text in decorative <span>/<i> markup
// (icons, accent words); since contentEditable replaces the WHOLE innerHTML
// of the element on edit, typing into one of those fields can flatten that
// decorative markup down to plain text. Acceptable for v1 - flagged here so
// it's a known/expected trade-off, not a surprise bug report later.
(function () {
  "use strict";
  if (!document.body || !document.body.hasAttribute("data-cms-edit")) return;

  var edits = new Map(); // key -> pending value (text/richtext HTML, or image URL) - static [data-cms] fields
  var itemEdits = new Map(); // ref ("coll:id:field") -> pending value - dynamic collection-card [data-ci] fields
  var editing = false;
  var pendingImg = null; // the [data-cms-img]/[data-cms-bg]/[data-ci-img] el the open file picker will update

  var toolbar, toggleBtn, saveBtn, toast, fileInput;
  var toastTimer = null;

  // Touch-friendly image affordance: one floating "change" badge per editable
  // image, shown for as long as edit mode is ON (not hover-gated - hover
  // doesn't exist on touch, so a hover-only popup is untappable on mobile).
  // Badges live in document.body (position:fixed) so they never touch the
  // theme's own DOM/layout; positions just track each image's rect.
  var imageBadges = new Map(); // editable-image element -> its badge button
  var badgeRAF = null; // rAF handle so scroll/resize reposition at most once/frame

  // Same floating-badge idea, reused for [data-cms-icon] elements: a "hide"
  // badge (all editable types) plus, for images/icons which have no
  // contenteditable focus of their own, their own hide badge next to the
  // existing change/pick badge.
  var hideBadges = new Map(); // editable element -> its hide badge button

  // Theme's logis icon set (grepped from logistic-icons.min.css) plus a
  // handful of common fontawesome ones already used in the theme markup.
  // Hardcoded per ponytail: no runtime CSS parsing, this list is static.
  var ICON_CLASSES = [
    "logis logis-airplane-flying", "logis logis-airport", "logis logis-baggage",
    "logis logis-bicycle", "logis logis-bus", "logis logis-bus-1",
    "logis logis-captain", "logis logis-compass", "logis logis-container",
    "logis logis-crane", "logis logis-cruise", "logis logis-delivery",
    "logis logis-employee", "logis logis-forklift", "logis logis-fragile",
    "logis logis-fragile-1", "logis logis-helicopter", "logis logis-loader",
    "logis logis-locomotive", "logis logis-map", "logis logis-map-1",
    "logis logis-motorcycle", "logis logis-package", "logis logis-package-1",
    "logis logis-railway", "logis logis-route", "logis logis-route-1",
    "logis logis-scooter", "logis logis-train", "logis logis-truck",
    "logis logis-truck-1", "logis logis-truck-2", "logis logis-truck-3",
    "logis logis-van", "logis logis-worldwide",
    "fa fa-solid fa-phone", "fa fa-solid fa-envelope", "fa fa-solid fa-check",
    "fa fa-solid fa-star", "fa fa-solid fa-location-dot",
  ];

  var iconPicker = null; // built once, reused
  var pendingIcon = null; // the [data-cms-icon]/[data-ci-icon] el the open picker will update
  var iconUploadTarget = null; // set when the picker's "upload own icon" is used (survives closeIconPicker)

  build();
  wireGlobalEvents();

  // ---- toolbar --------------------------------------------------------

  function build() {
    toolbar = document.createElement("div");
    toolbar.id = "cms-toolbar";

    var brand = document.createElement("span");
    brand.className = "cms-brand";
    brand.textContent = "StackNord";

    toggleBtn = document.createElement("button");
    toggleBtn.type = "button";
    toggleBtn.id = "cms-toggle";
    toggleBtn.textContent = "Edit mode: OFF";
    toggleBtn.addEventListener("click", function () {
      setEditing(!editing);
    });

    saveBtn = document.createElement("button");
    saveBtn.type = "button";
    saveBtn.id = "cms-save";
    saveBtn.textContent = "Save changes";
    saveBtn.disabled = true;
    saveBtn.addEventListener("click", save);

    var exit = document.createElement("a");
    exit.id = "cms-exit";
    exit.href = "/admin";
    exit.textContent = "Exit to admin";

    var hideBtn = document.createElement("button");
    hideBtn.type = "button";
    hideBtn.id = "cms-hide-field";
    hideBtn.textContent = "\u{1F648} Hide element";
    hideBtn.title = "Hides the text field you last clicked/focused";
    hideBtn.addEventListener("click", hideFocusedField);

    toolbar.appendChild(brand);
    toolbar.appendChild(toggleBtn);
    toolbar.appendChild(hideBtn);
    toolbar.appendChild(saveBtn);
    toolbar.appendChild(exit);
    document.body.appendChild(toolbar);

    toast = document.createElement("div");
    toast.id = "cms-toast";
    document.body.appendChild(toast);

    fileInput = document.createElement("input");
    fileInput.type = "file";
    fileInput.accept = "image/*";
    fileInput.id = "cms-file-input";
    fileInput.addEventListener("change", function () {
      var file = fileInput.files && fileInput.files[0];
      var targetImg = pendingImg;
      var targetIcon = iconUploadTarget;
      fileInput.value = "";
      pendingImg = null;
      iconUploadTarget = null;
      if (file && targetIcon) {
        uploadIconImage(file, targetIcon);
        return;
      }
      if (file && targetImg) uploadImage(file, targetImg);
    });
    document.body.appendChild(fileInput);
  }

  // ---- edit-mode toggle -------------------------------------------------

  function setEditing(on) {
    editing = on;
    document.body.classList.toggle("cms-editing", editing);
    toggleBtn.textContent = "Edit mode: " + (editing ? "ON" : "OFF");

    var fields = document.querySelectorAll("[data-cms], [data-ci]");
    for (var i = 0; i < fields.length; i++) {
      if (editing) fields[i].setAttribute("contenteditable", "true");
      else fields[i].removeAttribute("contenteditable");
    }

    freezeSliders(editing);

    if (editing) {
      refreshImageBadges();
      refreshHideBadges();
    } else {
      pendingImg = null;
      removeAllImageBadges();
      removeAllHideBadges();
      closeIconPicker();
    }
  }

  // Sliders (Swiper) fight inline editing: the hero autoplays every 5s + uses
  // loop/fade, so slides rotate away mid-click and stacked clones intercept
  // the click - text is only editable "sometimes". While edit mode is ON we
  // stop every Swiper's autoplay and disable its touch-drag, so slides hold
  // still and clicks land on the text. Restored on exit.
  function freezeSliders(on) {
    var els = document.querySelectorAll(".swiper, .main-slider, .swiper-container");
    for (var i = 0; i < els.length; i++) {
      var sw = els[i].swiper;
      if (!sw) continue;
      try {
        if (on) {
          if (sw.autoplay && sw.autoplay.stop) sw.autoplay.stop();
          sw.allowTouchMove = false;
          // Instant slide switch (no 1.5s fade). The hero is effect:fade + loop
          // -> mid-fade two slides' text overlap and neither is cleanly
          // clickable. With speed 0, clicking a pagination dot to move to the
          // slide you want to edit is immediate, so there's no overlap window.
          if (sw._cmsSpeed == null) sw._cmsSpeed = sw.params.speed;
          sw.params.speed = 0;
          if (sw.params.effect === "fade") freezeFadeSlider(sw, true);
        } else {
          sw.allowTouchMove = true;
          if (sw._cmsSpeed != null) {
            sw.params.speed = sw._cmsSpeed;
            sw._cmsSpeed = null;
          }
          if (sw.params.effect === "fade") freezeFadeSlider(sw, false);
          if (sw.autoplay && sw.autoplay.start) sw.autoplay.start();
        }
      } catch (e) {
        /* ignore a swiper that doesn't expose autoplay */
      }
    }
  }

  // Fade+loop sliders (the hero) keep the active slide's loop CLONES stacked at
  // opacity:1 in the same spot, so their text superimposes and a click can land
  // on a hidden clone - the "hero only sometimes editable" bug. In edit mode,
  // show EXACTLY the current slide and display:none the rest, picking it by
  // Swiper's activeIndex (with fallbacks) - NOT by the .swiper-slide-active
  // class, which mid-loop can be on no slide at all (a CSS rule keyed on it
  // once hid every slide -> white hero). Re-applied on every slideChange (the
  // pagination dots still work, instantly, to reach the other slides).
  // Read slides from the DOM, not sw.slides - the sw.slides getter throws in
  // this Swiper build (a `[...]` over a non-iterable mid-loop). sw.el is the
  // slider container; its .swiper-slide children are in the same order Swiper's
  // activeIndex refers to.
  function heroDomSlides(sw) {
    var el = sw && sw.el ? sw.el : null;
    return el ? el.querySelectorAll(".swiper-slide") : [];
  }

  function slideTranslateX(el) {
    var m = getComputedStyle(el).transform;
    if (!m || m === "none") return 0;
    var a = m.match(/matrix\(([^)]+)\)/);
    if (a) return parseFloat(a[1].split(",")[4]) || 0;
    var b = m.match(/matrix3d\(([^)]+)\)/);
    if (b) return parseFloat(b[1].split(",")[12]) || 0;
    return 0;
  }

  // Pick the ONE hero slide the user actually SEES. This slider keeps EVERY
  // slide at opacity:1 but translates the off-screen ones far to the side
  // (measured live: the on-screen slide is at translateX 0, the rest at
  // -1272/-2544/-5088px), and after autoplay the loop clone carrying
  // .swiper-slide-active / matching activeIndex can be thousands of px
  // off-screen. So neither the class nor the index identifies the visible
  // slide - the reliable signal is: highest opacity, tie-broken by translateX
  // nearest 0. There is always a winner, so it can never blank the hero.
  function pickVisibleSlide(slides) {
    var best = 0;
    var bestScore = -Infinity;
    for (var i = 0; i < slides.length; i++) {
      var op = parseFloat(getComputedStyle(slides[i]).opacity) || 0;
      var score = op * 100000 - Math.abs(slideTranslateX(slides[i]));
      if (score > bestScore) {
        bestScore = score;
        best = i;
      }
    }
    return best;
  }

  function applyFadeSlideVisibility(sw) {
    var slides = heroDomSlides(sw);
    if (!slides.length) return;
    var keep = pickVisibleSlide(slides);
    for (var i = 0; i < slides.length; i++) {
      // setProperty(..., "important") so this WINS even over a stale cached
      // edit-mode.css that still has `display:none !important` on a slide.
      if (i === keep) {
        slides[i].style.setProperty("display", "block", "important");
        slides[i].style.setProperty("opacity", "1", "important");
      } else {
        slides[i].style.setProperty("display", "none", "important");
        slides[i].style.removeProperty("opacity"); // clear any prior forced opacity
      }
    }
  }

  function freezeFadeSlider(sw, on) {
    if (on) {
      applyFadeSlideVisibility(sw);
      if (!sw._cmsSlideHandler) {
        sw._cmsSlideHandler = function () {
          applyFadeSlideVisibility(sw);
        };
        sw.on("slideChange", sw._cmsSlideHandler);
      }
    } else {
      if (sw._cmsSlideHandler) {
        sw.off("slideChange", sw._cmsSlideHandler);
        sw._cmsSlideHandler = null;
      }
      var slides = heroDomSlides(sw);
      for (var i = 0; i < slides.length; i++) {
        slides[i].style.removeProperty("display");
        slides[i].style.removeProperty("opacity");
      }
      try {
        if (typeof sw.update === "function") sw.update();
      } catch (e) {
        /* ignore */
      }
    }
  }

  // ---- text/richtext field tracking --------------------------------------

  // Browsers insert a block-level <div> (sometimes <div><br></div> for a blank
  // line) into a contentEditable element every time Enter is pressed. Our
  // fields are inline text living inside <p>/<h2>/<span>/<a>, where a nested
  // <div> is INVALID HTML - the browser reparses it by splitting the parent,
  // kicking the tail text out of the tagged element (it then renders untagged
  // and stops being editable). Normalise those block insertions down to a
  // plain <br> line break, which is valid inside all of them, BEFORE the value
  // is ever stored or persisted. Accent spans (<span class="hl">) and other
  // inline markup are left untouched.
  function sanitizeInline(html) {
    return html
      // Card text (data-ci) is now rendered RAW server-side, so strip anything
      // executable before it's stored - <script>/<style> blocks and inline
      // on*= handlers / javascript: URLs. (Single trusted admin, so this is
      // defence-in-depth, not the primary trust boundary.)
      .replace(/<\s*(script|style)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, "")
      .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
      .replace(/(href|src)\s*=\s*("javascript:[^"]*"|'javascript:[^']*')/gi, "$1=\"#\"")
      .replace(/<div[^>]*>\s*<br\s*\/?>\s*<\/div>/gi, "<br>") // blank line
      .replace(/<\/(?:div|p)>/gi, "")
      .replace(/<(?:div|p)[^>]*>/gi, "<br>")
      .replace(/^(?:\s|&nbsp;|<br\s*\/?>)+/i, "") // no leading break
      .replace(/(?:<br\s*\/?>\s*){3,}/gi, "<br><br>") // cap blank-line runs
      .trim();
  }

  // Collection-card fields are PLAIN TEXT: cards.ts esc()s them on render, so we
  // must store textContent (never innerHTML). This guarantees no markup ever
  // reaches the DB from an edit - so no double-escape ("&amp;"), no stored-HTML
  // XSS, and the user never sees a stray <tag>. (Static [data-cms] fields stay
  // innerHTML+sanitizeInline: they are richtext slots rendered raw by inject.ts.)
  function plainText(el) {
    return (el.textContent || "").replace(/\s+/g, " ").trim();
  }

  function trackField(target) {
    var key = target.getAttribute("data-cms");
    if (key) {
      edits.set(key, sanitizeInline(target.innerHTML));
      updateSaveState();
      return;
    }
    var ref = target.getAttribute("data-ci");
    if (ref) {
      itemEdits.set(ref, plainText(target));
      updateSaveState();
    }
  }

  function wireGlobalEvents() {
    document.addEventListener("input", function (ev) {
      if (!editing) return;
      var target = ev.target.closest && ev.target.closest("[data-cms], [data-ci]");
      if (target && target.isContentEditable) trackField(target);
    });

    // blur doesn't bubble, but it does fire during the capture phase, so a
    // single capturing listener on document still sees every field's blur
    // without attaching a listener per field.
    document.addEventListener(
      "blur",
      function (ev) {
        if (!editing) return;
        var target = ev.target.closest && ev.target.closest("[data-cms], [data-ci]");
        if (target && target.isContentEditable) trackField(target);
      },
      true,
    );

    document.addEventListener("keydown", function (ev) {
      if (ev.key !== "Escape" || !editing) return;
      if (iconPicker && iconPicker.classList.contains("open")) {
        closeIconPicker();
        return;
      }
      var active = document.activeElement;
      if (
        active &&
        active.hasAttribute &&
        (active.hasAttribute("data-cms") || active.hasAttribute("data-ci")) &&
        active.isContentEditable
      ) {
        active.blur();
      }
    });

    // Click-outside closes the icon picker (but not a click on the icon
    // element itself, which is what opened it).
    document.addEventListener(
      "click",
      function (ev) {
        if (!iconPicker || !iconPicker.classList.contains("open")) return;
        if (iconPicker.contains(ev.target)) return;
        if (ev.target.closest && ev.target.closest("[data-cms-icon], [data-ci-icon]")) return;
        closeIconPicker();
      },
      true,
    );

    // Image/bg edit trigger - a direct click/tap opens the file picker
    // immediately, no hover popup in the way. Delegated at document level
    // (CAPTURE phase, not bubble) rather than one listener per
    // [data-cms-img]/[data-cms-bg]/[data-ci-img], so images added later
    // still work with no re-wiring. Capture matters: it runs BEFORE the
    // click reaches the image/its <a> ancestor, so stopPropagation actually
    // stops an enclosing <a> (logo, card link) - and any theme click
    // handler (lightbox/Swiper) on the image itself - from ever seeing the
    // click; a bubble-phase listener would fire too late for that (those
    // ancestor listeners already ran by the time bubbling reaches
    // document). click fires on tap too, so this works identically on
    // mobile.
    document.addEventListener(
      "click",
      function (ev) {
        if (!editing) return;
        var img = ev.target.closest && ev.target.closest("[data-cms-img], [data-cms-bg], [data-ci-img]");
        if (img) {
          ev.preventDefault();
          ev.stopPropagation();
          openImagePicker(img);
          return;
        }
        var icon = ev.target.closest && ev.target.closest("[data-cms-icon], [data-ci-icon]");
        if (icon) {
          ev.preventDefault();
          ev.stopPropagation();
          openIconPicker(icon);
          return;
        }
        var counter = ev.target.closest && ev.target.closest('[data-cms-attr$=":data-count"]');
        if (counter) {
          ev.preventDefault();
          ev.stopPropagation();
          editCounter(counter);
        }
      },
      true,
    );

    // Badges are position:fixed and track each image's rect, so they need
    // repositioning on scroll/resize - throttled to one recompute per frame.
    window.addEventListener("scroll", scheduleBadgeReposition, true);
    window.addEventListener("resize", scheduleBadgeReposition);
  }

  function openImagePicker(imgEl) {
    pendingImg = imgEl;
    iconUploadTarget = null; // never let a cancelled icon-upload hijack this
    fileInput.click();
  }

  // ---- icon picker ---------------------------------------------------------

  function buildIconPicker() {
    if (iconPicker) return iconPicker;
    iconPicker = document.createElement("div");
    iconPicker.id = "cms-icon-picker";

    // "Upload your own" - spans the whole grid row so it reads as a distinct
    // action above the default glyph grid. Uploads an SVG/PNG and uses it as
    // the icon (see triggerIconUpload -> uploadIconImage).
    var upload = document.createElement("button");
    upload.type = "button";
    upload.className = "cms-icon-upload";
    upload.textContent = "⬆️ Upload your own icon";
    upload.addEventListener("click", function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      triggerIconUpload();
    });
    iconPicker.appendChild(upload);

    for (var i = 0; i < ICON_CLASSES.length; i++) {
      (function (cls) {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "cms-icon-choice";
        var glyph = document.createElement("i");
        glyph.className = cls;
        btn.appendChild(glyph);
        btn.addEventListener("click", function (ev) {
          ev.preventDefault();
          ev.stopPropagation();
          chooseIcon(cls);
        });
        iconPicker.appendChild(btn);
      })(ICON_CLASSES[i]);
    }
    document.body.appendChild(iconPicker);
    return iconPicker;
  }

  function openIconPicker(iconEl) {
    pendingIcon = iconEl;
    var panel = buildIconPicker();
    var rect = iconEl.getBoundingClientRect();
    panel.style.top = Math.max(50, Math.min(rect.bottom + 6, window.innerHeight - 300)) + "px";
    panel.style.left = Math.max(4, Math.min(rect.left, window.innerWidth - 320)) + "px";
    panel.classList.add("open");
  }

  function closeIconPicker() {
    pendingIcon = null;
    if (iconPicker) iconPicker.classList.remove("open");
  }

  // An icon field stores EITHER a font-icon class or an image URL. applyIconValue
  // renders whichever onto the same <i> (no element swap), storeIconEdit records
  // it against the element's data-cms-icon (static) or data-ci-icon (card) key.
  // Sizing/reset for the image case lives in the public .cms-custom-icon CSS
  // rule (main.css), so the only inline style we ever touch is background-image.
  function applyIconValue(el, value, isImage) {
    if (isImage) {
      el.setAttribute("class", "cms-custom-icon");
      el.style.backgroundImage = "url('" + value.replace(/['"()\\<>\s]/g, encodeURIComponent) + "')";
    } else {
      // back to a glyph: clear only the background-image we set (leave any other
      // inline style, e.g. a hide's visibility, untouched) and set the font class
      // - .cms-custom-icon is dropped with the class change, so its sizing/reset
      // stops applying and the theme's glyph styling takes over.
      el.style.backgroundImage = "";
      el.setAttribute("class", value);
    }
  }
  function storeIconEdit(el, value) {
    var key = el.getAttribute("data-cms-icon");
    if (key) {
      edits.set(key, value);
      return;
    }
    var ref = el.getAttribute("data-ci-icon");
    if (ref) itemEdits.set(ref, value);
  }

  function chooseIcon(cls) {
    var iconEl = pendingIcon;
    if (!iconEl) return;
    applyIconValue(iconEl, cls, false);
    storeIconEdit(iconEl, cls);
    updateSaveState();
    closeIconPicker();
    toastMsg("Icon updated – click Save changes");
  }

  // Picker's "Upload your own icon" -> OS file dialog -> uploadIconImage. The
  // target is stashed in iconUploadTarget because closeIconPicker() (and the
  // async file dialog) clears pendingIcon before the upload resolves.
  function triggerIconUpload() {
    iconUploadTarget = pendingIcon;
    pendingImg = null; // never let a cancelled image-upload hijack this
    closeIconPicker();
    if (iconUploadTarget) fileInput.click();
  }

  function uploadIconImage(file, iconEl) {
    var fd = new FormData();
    fd.append("file", file);
    toastMsg("Uploading icon...");
    fetch("/admin/media?json=1", { method: "POST", body: fd })
      .then(function (res) {
        return res.json().then(function (data) {
          return { ok: res.ok, data: data };
        });
      })
      .then(function (r) {
        if (!r.ok || !r.data || !r.data.ok || !r.data.url) {
          throw new Error((r.data && r.data.error) || "Upload failed");
        }
        applyIconValue(iconEl, r.data.url, true);
        storeIconEdit(iconEl, r.data.url);
        updateSaveState();
        toastMsg("Custom icon set – click Save changes");
      })
      .catch(function (err) {
        toastMsg("Upload failed: " + (err && err.message ? err.message : "error"), true);
      });
  }

  // ---- counter numbers -------------------------------------------------------

  function editCounter(el) {
    var spec = el.getAttribute("data-cms-attr");
    var parts = spec ? spec.split(":") : [];
    var key = parts[0];
    var attr = parts[1];
    if (!key || attr !== "data-count") return;
    var current = el.getAttribute("data-count") || el.textContent.trim();
    var next = window.prompt("New number:", current);
    if (next === null) return;
    next = next.trim();
    if (!/^-?\d+$/.test(next)) {
      toastMsg("Counter must be a whole number", true);
      return;
    }
    el.setAttribute("data-count", next);
    el.textContent = next;
    edits.set(key, next);
    updateSaveState();
    toastMsg("Counter updated – click Save changes");
  }

  // ---- hide / unhide ---------------------------------------------------------

  // Resolves the same key inject.ts's HideHandler would use for an element -
  // whichever data-cms* attribute it carries.
  function hideKeyFor(el) {
    return (
      el.getAttribute("data-cms") ||
      el.getAttribute("data-cms-img") ||
      el.getAttribute("data-cms-bg") ||
      el.getAttribute("data-cms-icon") ||
      null
    );
  }

  function setHidden(el, hidden) {
    var key = hideKeyFor(el);
    if (!key) return;
    edits.set("hide." + key, hidden ? "1" : "");
    if (hidden) {
      el.setAttribute("data-cms-hidden", "1");
    } else {
      el.removeAttribute("data-cms-hidden");
    }
    updateSaveState();
    refreshHideBadges();
    toastMsg((hidden ? "Hidden" : "Unhidden") + " – click Save changes");
  }

  function toggleHidden(el) {
    setHidden(el, el.getAttribute("data-cms-hidden") !== "1");
  }

  function hideFocusedField() {
    var active = document.activeElement;
    var target = active && active.closest && active.closest("[data-cms]");
    if (!target) {
      toastMsg("Click into a text field first, then Hide element", true);
      return;
    }
    setHidden(target, true);
  }

  // One small "hide" badge per editable image/icon (text fields use the
  // toolbar's "Hide element" button instead, since they don't have a
  // dedicated always-visible badge slot the way images do).
  function refreshHideBadges() {
    var targets = document.querySelectorAll("[data-cms-img], [data-cms-bg], [data-cms-icon]");
    for (var i = 0; i < targets.length; i++) {
      if (!hideBadges.has(targets[i])) hideBadges.set(targets[i], makeHideBadge(targets[i]));
    }
    hideBadges.forEach(function (badge, el) {
      if (!el.isConnected) {
        badge.parentNode && badge.parentNode.removeChild(badge);
        hideBadges.delete(el);
        return;
      }
      badge.textContent = el.getAttribute("data-cms-hidden") === "1" ? "\u{1F648} unhide" : "\u{1F648} hide";
      positionHideBadge(el, badge);
    });
  }

  function makeHideBadge(el) {
    var badge = document.createElement("button");
    badge.type = "button";
    badge.className = "cms-hide-badge";
    badge.addEventListener("click", function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      toggleHidden(el);
    });
    document.body.appendChild(badge);
    return badge;
  }

  function positionHideBadge(el, badge) {
    var rect = el.getBoundingClientRect();
    var vw = window.innerWidth;
    var vh = window.innerHeight;
    var onScreen = rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.right > 0 && rect.top < vh && rect.left < vw;
    if (!onScreen) {
      badge.style.display = "none";
      return;
    }
    badge.style.display = "block";
    var top = Math.max(4, rect.top + 6);
    var left = Math.max(4, rect.left + 6);
    badge.style.top = top + "px";
    badge.style.left = left + "px";
  }

  function removeAllHideBadges() {
    hideBadges.forEach(function (badge) {
      badge.parentNode && badge.parentNode.removeChild(badge);
    });
    hideBadges.clear();
  }

  // Creates (once) + (re)positions the floating "change" badge for every
  // editable image/bg currently in the DOM. Re-run on scroll/resize so
  // badges stay pinned to their image, and safe to call repeatedly (skips
  // elements that already have a badge; drops badges for removed elements).
  function refreshImageBadges() {
    var targets = document.querySelectorAll("[data-cms-img], [data-cms-bg], [data-ci-img]");
    for (var i = 0; i < targets.length; i++) {
      if (!imageBadges.has(targets[i])) imageBadges.set(targets[i], makeImageBadge(targets[i]));
    }
    imageBadges.forEach(function (badge, el) {
      if (!el.isConnected) {
        badge.parentNode && badge.parentNode.removeChild(badge);
        imageBadges.delete(el);
        return;
      }
      positionImageBadge(el, badge);
    });
  }

  function makeImageBadge(imgEl) {
    var badge = document.createElement("button");
    badge.type = "button";
    badge.className = "cms-img-badge";
    badge.textContent = "\u{1F4F7} change";
    badge.addEventListener("click", function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      openImagePicker(imgEl);
    });
    document.body.appendChild(badge);
    return badge;
  }

  function positionImageBadge(imgEl, badge) {
    var rect = imgEl.getBoundingClientRect();
    var vw = window.innerWidth;
    var vh = window.innerHeight;
    var onScreen = rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.right > 0 && rect.top < vh && rect.left < vw;
    if (!onScreen) {
      badge.style.display = "none";
      return;
    }
    badge.style.display = "block";
    var top = Math.max(4, rect.top + 6);
    var left = Math.min(Math.max(4, rect.right - badge.offsetWidth - 6), vw - badge.offsetWidth - 4);
    badge.style.top = top + "px";
    badge.style.left = left + "px";
  }

  function removeAllImageBadges() {
    imageBadges.forEach(function (badge) {
      badge.parentNode && badge.parentNode.removeChild(badge);
    });
    imageBadges.clear();
  }

  function scheduleBadgeReposition() {
    if (!editing || badgeRAF) return;
    badgeRAF = requestAnimationFrame(function () {
      badgeRAF = null;
      refreshImageBadges();
      refreshHideBadges();
    });
  }

  // ---- image upload -------------------------------------------------------

  function uploadImage(file, imgEl) {
    var fd = new FormData();
    fd.append("file", file);
    toastMsg("Uploading...");
    fetch("/admin/media?json=1", { method: "POST", body: fd })
      .then(function (res) {
        return res.json().then(function (data) {
          return { ok: res.ok, data: data };
        });
      })
      .then(function (r) {
        if (!r.ok || !r.data || !r.data.ok || !r.data.url) {
          throw new Error((r.data && r.data.error) || "Upload failed");
        }
        var bgKey = imgEl.getAttribute("data-cms-bg");
        if (bgKey) {
          imgEl.style.backgroundImage = "url(" + r.data.url + ")";
          edits.set(bgKey, r.data.url);
        } else {
          imgEl.src = r.data.url;
          var key = imgEl.getAttribute("data-cms-img");
          var ref = imgEl.getAttribute("data-ci-img");
          if (key) edits.set(key, r.data.url);
          if (ref) itemEdits.set(ref, r.data.url);
        }
        updateSaveState();
        toastMsg("Image updated – click Save changes");
      })
      .catch(function (err) {
        toastMsg("Upload failed: " + (err && err.message ? err.message : "error"), true);
      });
  }

  // ---- save ---------------------------------------------------------------

  function updateSaveState() {
    saveBtn.disabled = edits.size === 0 && itemEdits.size === 0;
  }

  // Posts one batch to `url` and rejects if the server didn't confirm ok:true
  // - shared by both the static [data-cms] save and the collection-card
  // [data-ci] save below, so a single Save click can fire both without
  // duplicating the fetch/parse/error-shape boilerplate.
  function postEdits(url, payload) {
    return fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    }).then(function (res) {
      return res.json().then(function (data) {
        if (!res.ok || !data || !data.ok) throw new Error((data && data.error) || "Save failed");
        return data;
      });
    });
  }

  function save() {
    if (edits.size === 0 && itemEdits.size === 0) return;
    var tasks = [];

    if (edits.size > 0) {
      var staticPayload = {
        edits: Array.from(edits, function (pair) {
          return { key: pair[0], value: pair[1] };
        }),
      };
      tasks.push(postEdits("/admin/inline-save", staticPayload).then(function (r) {
        edits.clear();
        return r;
      }));
    }

    if (itemEdits.size > 0) {
      var itemPayload = {
        edits: Array.from(itemEdits, function (pair) {
          return { ref: pair[0], value: pair[1] };
        }),
      };
      tasks.push(postEdits("/admin/inline-save-item", itemPayload).then(function (r) {
        itemEdits.clear();
        return r;
      }));
    }

    saveBtn.disabled = true;
    Promise.all(tasks)
      .then(function () {
        toastMsg("Saved ✓");
        updateSaveState();
      })
      .catch(function (err) {
        toastMsg("Save failed: " + (err && err.message ? err.message : "error"), true);
        updateSaveState();
      });
  }

  function toastMsg(msg, isError) {
    toast.textContent = msg;
    toast.className = "show" + (isError ? " error" : "");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toast.className = "";
    }, 2600);
  }
})();
