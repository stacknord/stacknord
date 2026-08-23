// StackNord admin: one-click image upload for any input[data-upload].
// PONYTAIL: vanilla JS, no build step. Injects a small "Upload" button +
// preview <img> right after every input[data-upload], wired to the same
// /admin/media?json=1 endpoint the inline editor (edit-mode.js) already
// uses. Field name/value semantics are untouched - this only fills the
// existing URL input, same as pasting a URL by hand.
(function () {
  "use strict";

  // Inline upload icon (matches the admin SVG icon set — no emoji, no CDN).
  var UPLOAD_ICON =
    '<svg class="ic" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" ' +
    'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>' +
    '<polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>';

  document.addEventListener("DOMContentLoaded", function () {
    var inputs = document.querySelectorAll("input[data-upload], textarea[data-upload-append]");
    for (var i = 0; i < inputs.length; i++) wire(inputs[i]);
  });

  function wire(input) {
    // A gallery textarea holds a whole list of URLs (one per line), so an
    // upload APPENDS a new line instead of replacing the field's value -
    // that's what data-upload-append signals, vs plain data-upload which
    // still means "this single-line input IS the URL".
    var append = input.hasAttribute("data-upload-append");

    var wrap = document.createElement("span");
    wrap.style.cssText = "display:inline-flex;align-items:center;gap:8px;margin-top:6px;";

    var preview = document.createElement("img");
    preview.alt = "";
    preview.style.cssText =
      "width:36px;height:36px;object-fit:cover;border-radius:6px;border:1px solid #cbd5e1;background:#f1f5f9;display:none;";
    if (!append && input.value) {
      preview.src = input.value;
      preview.style.display = "";
    }

    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn btn-sm";
    btn.innerHTML = UPLOAD_ICON + "<span>Upload</span>";

    var fileInput = document.createElement("input");
    fileInput.type = "file";
    fileInput.accept = "image/*";
    fileInput.style.display = "none";

    btn.addEventListener("click", function () {
      fileInput.click();
    });

    fileInput.addEventListener("change", function () {
      var file = fileInput.files && fileInput.files[0];
      fileInput.value = "";
      if (file) upload(file, input, preview, btn, append);
    });

    wrap.appendChild(preview);
    wrap.appendChild(btn);
    wrap.appendChild(fileInput);
    input.insertAdjacentElement("afterend", wrap);
  }

  function upload(file, input, preview, btn, append) {
    // Re-encode to WebP before it leaves the browser, then re-enter with the
    // smaller file. The flag stops the second pass from converting again.
    if (window.snToWebp && !file.snOptimized) {
      return window.snToWebp(file).then(function (f) {
        f.snOptimized = true;
        upload(f, input, preview, btn, append);
      });
    }
    var fd = new FormData();
    fd.append("file", file);
    var origHtml = btn.innerHTML;
    btn.disabled = true;
    btn.textContent = "Uploading…";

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
        if (append) {
          var trimmed = input.value.replace(/\s+$/, "");
          input.value = trimmed ? trimmed + "\n" + r.data.url : r.data.url;
        } else {
          input.value = r.data.url;
        }
        preview.src = r.data.url;
        preview.style.display = "";
        input.dispatchEvent(new Event("input", { bubbles: true }));
      })
      .catch(function (err) {
        alert("Upload failed: " + (err && err.message ? err.message : "error"));
      })
      .then(function () {
        btn.disabled = false;
        btn.innerHTML = origHtml;
      });
  }
})();
