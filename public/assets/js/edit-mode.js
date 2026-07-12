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

    toolbar.appendChild(brand);
    toolbar.appendChild(toggleBtn);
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
      fileInput.value = "";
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

    if (editing) {
      refreshImageBadges();
    } else {
      pendingImg = null;
      removeAllImageBadges();
    }
  }

  // ---- text/richtext field tracking --------------------------------------

  function trackField(target) {
    var key = target.getAttribute("data-cms");
    if (key) {
      edits.set(key, target.innerHTML.trim());
      updateSaveState();
      return;
    }
    var ref = target.getAttribute("data-ci");
    if (ref) {
      itemEdits.set(ref, target.innerHTML.trim());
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
        if (!img) return;
        ev.preventDefault();
        ev.stopPropagation();
        openImagePicker(img);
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
    fileInput.click();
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
