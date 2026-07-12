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
  var hoveredImg = null;

  var toolbar, toggleBtn, saveBtn, toast, imageBadge, fileInput;
  var toastTimer = null;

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

    imageBadge = document.createElement("button");
    imageBadge.type = "button";
    imageBadge.id = "cms-image-badge";
    imageBadge.textContent = "Change image";
    imageBadge.addEventListener("click", function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      if (hoveredImg) fileInput.click();
    });
    document.body.appendChild(imageBadge);

    fileInput = document.createElement("input");
    fileInput.type = "file";
    fileInput.accept = "image/*";
    fileInput.id = "cms-file-input";
    fileInput.addEventListener("change", function () {
      var file = fileInput.files && fileInput.files[0];
      var targetImg = hoveredImg;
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

    if (!editing) {
      hoveredImg = null;
      imageBadge.style.display = "none";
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

    // Image/bg hover affordance - delegated at document level (pointerover/out
    // bubble) rather than one listener per [data-cms-img]/[data-cms-bg]/
    // [data-ci-img], so images added later (e.g. after a save-triggered
    // re-render) still work with no re-wiring.
    document.addEventListener("pointerover", function (ev) {
      if (!editing) return;
      var img = ev.target.closest && ev.target.closest("[data-cms-img], [data-cms-bg], [data-ci-img]");
      if (!img) return;
      hoveredImg = img;
      positionBadge(img);
    });

    document.addEventListener("pointerout", function (ev) {
      if (!editing) return;
      var related = ev.relatedTarget;
      if (related === imageBadge) return; // moving onto the badge - keep it visible
      var stillOverSameImg =
        related &&
        related.closest &&
        hoveredImg &&
        related.closest("[data-cms-img], [data-cms-bg], [data-ci-img]") === hoveredImg;
      if (stillOverSameImg) return;
      hoveredImg = null;
      imageBadge.style.display = "none";
    });

    window.addEventListener(
      "scroll",
      function () {
        if (hoveredImg) imageBadge.style.display = "none";
      },
      true,
    );
  }

  function positionBadge(imgEl) {
    var rect = imgEl.getBoundingClientRect();
    imageBadge.style.top = Math.max(4, rect.top + 8) + "px";
    imageBadge.style.left = rect.left + 8 + "px";
    imageBadge.style.display = "block";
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
