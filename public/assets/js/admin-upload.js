// StackNord admin: one-click image upload for any input[data-upload].
// PONYTAIL: vanilla JS, no build step. Injects a small "Upload" button +
// preview <img> right after every input[data-upload], wired to the same
// /admin/media?json=1 endpoint the inline editor (edit-mode.js) already
// uses. Field name/value semantics are untouched - this only fills the
// existing URL input, same as pasting a URL by hand.
(function () {
  "use strict";

  document.addEventListener("DOMContentLoaded", function () {
    var inputs = document.querySelectorAll("input[data-upload]");
    for (var i = 0; i < inputs.length; i++) wire(inputs[i]);
  });

  function wire(input) {
    var wrap = document.createElement("span");
    wrap.style.cssText = "display:inline-flex;align-items:center;gap:8px;margin-top:6px;";

    var preview = document.createElement("img");
    preview.alt = "";
    preview.style.cssText =
      "width:36px;height:36px;object-fit:cover;border-radius:6px;border:1px solid #cbd5e1;background:#f1f5f9;" +
      (input.value ? "" : "display:none;");
    if (input.value) preview.src = input.value;

    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn btn-sm";
    btn.textContent = "📁 Upload";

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
      if (file) upload(file, input, preview, btn);
    });

    wrap.appendChild(preview);
    wrap.appendChild(btn);
    wrap.appendChild(fileInput);
    input.insertAdjacentElement("afterend", wrap);
  }

  function upload(file, input, preview, btn) {
    var fd = new FormData();
    fd.append("file", file);
    var origText = btn.textContent;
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
        input.value = r.data.url;
        preview.src = r.data.url;
        preview.style.display = "";
        input.dispatchEvent(new Event("input", { bubbles: true }));
      })
      .catch(function (err) {
        alert("Upload failed: " + (err && err.message ? err.message : "error"));
      })
      .then(function () {
        btn.disabled = false;
        btn.textContent = origText;
      });
  }
})();
