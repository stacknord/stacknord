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

  // Small inline SVG eye icons (client: emoji in the admin toolbar looked
  // unprofessional). currentColor so they inherit the button/badge text color.
  var EYE_OFF_SVG =
    '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';
  var EYE_SVG =
    '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';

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
    // Inline SVG eye-off icon (client: the monkey emoji looked unprofessional).
    hideBtn.innerHTML = EYE_OFF_SVG + " Hide element";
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

    // Turning edit mode OFF: drop focus from whatever field was last edited so
    // no blue :focus outline lingers (client saw a "blue rectangle" around a
    // heading after toggling off - it's the editing guide, admin-only, but it
    // shouldn't stick around once you're done editing).
    if (!editing && document.activeElement && typeof document.activeElement.blur === "function") {
      document.activeElement.blur();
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

  // Sliders (Swiper) fight inline editing. For every slider we stop autoplay +
  // disable touch-drag so slides hold still. The HERO (effect:fade + loop) needs
  // more: it keeps LOOP CLONES stacked on top of the real slides, a clone (not
  // the visible slide) grabs pointer-events, and Swiper REGENERATES those clones
  // after each transition - so a hero field is only editable for ~1.5s after a
  // dot click, then the clone the user was editing is replaced and editing dies.
  // Diagnosed live: elementFromPoint over the visible heading returned a
  // swiper-slide-duplicate's title. Fix (freezeHero): remove the clones
  // (loopDestroy), then take manual control - show exactly one REAL slide
  // (opacity/transform/pointer-events) and drive slide switching with our own
  // dots. With no clones there is nothing to regenerate, so editing sticks.
  // Fully restored (loopCreate + autoplay) on exit.
  function freezeSliders(on) {
    var els = document.querySelectorAll(".swiper, .main-slider, .swiper-container");
    for (var i = 0; i < els.length; i++) {
      var sw = els[i].swiper;
      if (!sw) continue;
      try {
        if (on) {
          if (sw.autoplay && sw.autoplay.stop) sw.autoplay.stop();
          sw.allowTouchMove = false;
          if (sw.params && sw.params.effect === "fade") freezeHero(sw, true);
        } else {
          if (sw.params && sw.params.effect === "fade") freezeHero(sw, false);
          sw.allowTouchMove = true;
          if (sw.autoplay && sw.autoplay.start) sw.autoplay.start();
        }
      } catch (e) {
        /* ignore a swiper that doesn't expose autoplay */
      }
    }
  }

  function freezeHero(sw, on) {
    if (on) {
      var realIndex = typeof sw.realIndex === "number" ? sw.realIndex : 0;
      if (sw.params.loop && typeof sw.loopDestroy === "function") {
        sw.loopDestroy();
        sw._cmsLoopWasOn = true;
      }
      sw._cmsHeroSlides = sw.el.querySelectorAll(".swiper-slide");
      showHeroSlide(sw, Math.min(Math.max(realIndex, 0), sw._cmsHeroSlides.length - 1));
      buildHeroDots(sw);
    } else {
      removeHeroDots(sw);
      var slides = sw._cmsHeroSlides || sw.el.querySelectorAll(".swiper-slide");
      for (var i = 0; i < slides.length; i++) {
        slides[i].style.removeProperty("display");
        slides[i].style.removeProperty("opacity");
        slides[i].style.removeProperty("transform");
        slides[i].style.removeProperty("transition");
        slides[i].style.removeProperty("pointer-events");
        slides[i].style.removeProperty("z-index");
      }
      if (sw._cmsLoopWasOn && typeof sw.loopCreate === "function") {
        sw.loopCreate();
        sw._cmsLoopWasOn = false;
      }
      if (typeof sw.update === "function") sw.update();
      if (sw.pagination && typeof sw.pagination.render === "function") {
        try {
          sw.pagination.render();
          sw.pagination.update();
        } catch (e) {
          /* ignore */
        }
      }
      sw._cmsHeroSlides = null;
    }
  }

  // Show exactly one real hero slide; hide the rest. Uses !important inline
  // styles so it beats the theme's fade CSS, and never depends on Swiper's
  // (unreliable, clone-polluted) active-slide state.
  function showHeroSlide(sw, idx) {
    var slides = sw._cmsHeroSlides;
    if (!slides || !slides.length) return;
    for (var i = 0; i < slides.length; i++) {
      if (i === idx) {
        slides[i].style.setProperty("display", "block", "important");
        slides[i].style.setProperty("opacity", "1", "important");
        slides[i].style.setProperty("transform", "translateX(0px)", "important");
        slides[i].style.setProperty("transition", "none", "important"); // no 1.5s fade fight
        slides[i].style.setProperty("pointer-events", "auto", "important");
        slides[i].style.setProperty("z-index", "2", "important");
      } else {
        // display:none (NOT opacity:0) - the theme puts transition-duration:1500ms
        // on the slides, so opacity:0 FADES over 1.5s and overlaps the shown
        // slide during the fade (its title still catches the click). display:none
        // removes the hidden slides outright. Safe because we drive switching
        // with our own dots, not Swiper's slideTo (which needs the slides laid
        // out); Swiper is fully rebuilt on exit via loopCreate.
        slides[i].style.setProperty("display", "none", "important");
      }
    }
    sw._cmsHeroIndex = idx;
    updateHeroDots(sw);
  }

  // Swiper's own pagination is unreliable once the loop is destroyed, so we
  // replace it with our own dots (one per real slide) that call showHeroSlide.
  function buildHeroDots(sw) {
    var pag = (sw.pagination && sw.pagination.el) || document.querySelector(".slider-pagination");
    if (!pag) return;
    sw._cmsPag = pag;
    pag.innerHTML = "";
    sw._cmsDots = [];
    for (var i = 0; i < sw._cmsHeroSlides.length; i++) {
      (function (idx) {
        var dot = document.createElement("span");
        dot.className = "cms-hero-dot";
        dot.setAttribute("role", "button");
        dot.title = "Edit hero slide " + (idx + 1);
        dot.addEventListener("click", function (ev) {
          ev.preventDefault();
          ev.stopPropagation();
          showHeroSlide(sw, idx);
        });
        pag.appendChild(dot);
        sw._cmsDots.push(dot);
      })(i);
    }
    updateHeroDots(sw);
  }

  function updateHeroDots(sw) {
    if (!sw._cmsDots) return;
    for (var i = 0; i < sw._cmsDots.length; i++) {
      sw._cmsDots[i].className = "cms-hero-dot" + (i === sw._cmsHeroIndex ? " active" : "");
    }
  }

  function removeHeroDots(sw) {
    if (sw._cmsPag) {
      sw._cmsPag.innerHTML = ""; // loopCreate + pagination.render rebuild the real dots
      sw._cmsPag = null;
    }
    sw._cmsDots = null;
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
        // A tap on (or inside) an editable TEXT field must place the caret and
        // open the keyboard - it must NOT open the image picker of an enclosing
        // [data-cms-bg] banner / [data-ci-img] card the text happens to sit
        // inside (page-header titles, CTA/quote copy, card titles, etc). The
        // text is the inner, more-specific target the user meant, so let the
        // click through to focus it and bail before the image/icon checks.
        // Without this, closest() walks UP to the background image and the
        // picker hijacks every text tap (keyboard never opens) - the mobile bug.
        if (ev.target.closest && ev.target.closest('[contenteditable="true"]')) {
          return;
        }
        // Check the more-specific INNER targets (icon, counter) BEFORE the
        // background image. An icon or counter can sit inside a [data-cms-bg]
        // section (home/about accent icons) - it must open its own picker, not
        // the enclosing image's. A bare image has no icon/counter inside it, so
        // it still falls through to the image picker below.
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
          return;
        }
        var img = ev.target.closest && ev.target.closest("[data-cms-img], [data-cms-bg], [data-ci-img]");
        if (img) {
          ev.preventDefault();
          ev.stopPropagation();
          openImagePicker(img);
          return;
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
    // Re-encode to WebP before it leaves the browser, then re-enter with the
    // smaller file. The flag stops the second pass from converting again.
    if (window.snToWebp && !file.snOptimized) {
      return window.snToWebp(file).then(function (f) {
        f.snOptimized = true;
        uploadIconImage(f, iconEl);
      });
    }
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
      badge.innerHTML = el.getAttribute("data-cms-hidden") === "1" ? EYE_SVG + " unhide" : EYE_OFF_SVG + " hide";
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
    var targets = document.querySelectorAll("[data-cms-img], [data-cms-bg], [data-ci-img], [data-cms-map]");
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
    var isMap = imgEl.hasAttribute("data-cms-map");
    badge.className = isMap ? "cms-img-badge cms-map-badge" : "cms-img-badge";
    badge.textContent = isMap ? "\u{1F5FA}\u{FE0F} Edit map" : "\u{1F4F7} change";
    badge.addEventListener("click", function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      if (isMap) editMap(imgEl);
      else openImagePicker(imgEl);
    });
    document.body.appendChild(badge);
    return badge;
  }

  // Map is a Google-Maps <iframe>; a non-technical admin can't hand-edit an
  // embed URL. Prompt for the plain business ADDRESS (built into a keyless
  // maps.google.com/?q=...&output=embed URL) or accept a pasted Google "Embed
  // a map" <iframe>/link. The resulting src is stored against data-cms-map's
  // key (inject.ts AttrHandler puts it back on the iframe's src on every load).
  function editMap(mapEl) {
    var key = mapEl.getAttribute("data-cms-map");
    var iframe = mapEl.querySelector("iframe");
    var input = window.prompt(
      "Show your location on the map.\n\nType your business address (e.g. \"12 MG Road, Rajkot, Gujarat\")\nOR paste a Google Maps “Embed a map” link:",
      "",
    );
    if (input === null) return;
    input = input.trim();
    if (!input) return;
    var src;
    if (/<iframe/i.test(input)) {
      var m = input.match(/src=["']([^"']+)["']/i);
      src = m ? m[1] : null;
    } else if (/^https?:\/\//i.test(input)) {
      src = input;
    } else {
      src = "https://maps.google.com/maps?q=" + encodeURIComponent(input) + "&z=15&output=embed";
    }
    if (!src) {
      toastMsg("Couldn't read that – paste the map link, or just type your address", true);
      return;
    }
    if (iframe) iframe.src = src;
    edits.set(key, src);
    updateSaveState();
    toastMsg("Map updated – click Save changes");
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
    // Re-encode to WebP before it leaves the browser, then re-enter with the
    // smaller file. The flag stops the second pass from converting again.
    if (window.snToWebp && !file.snOptimized) {
      return window.snToWebp(file).then(function (f) {
        f.snOptimized = true;
        uploadImage(f, imgEl);
      });
    }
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
