// Shrink an image in the browser before it is uploaded.
//
// The client uploads straight off a camera, which is how the site ended up
// serving 42MB of photos on one page. Doing the re-encode here rather than in
// the Worker keeps it free: no wasm in the bundle, no Worker CPU, and no paid
// Cloudflare Images plan. Canvas WebP at q0.82 is visually identical at any
// size this site displays.
(function () {
  "use strict";

  var MAX = 1920; // nothing on the site renders wider than the hero
  var QUALITY = 0.82;
  var SKIP_UNDER = 150 * 1024; // already small enough to not be worth touching

  function passthrough(file) {
    return Promise.resolve(file);
  }

  window.snToWebp = function (file) {
    if (!file || !file.type || file.type.indexOf("image/") !== 0) return passthrough(file);
    // An SVG is already tiny and vector; rasterising it would be a downgrade.
    if (file.type === "image/svg+xml") return passthrough(file);
    if (file.type === "image/webp" && file.size < SKIP_UNDER) return passthrough(file);
    if (!window.createImageBitmap || !document.createElement("canvas").toBlob) return passthrough(file);

    return createImageBitmap(file)
      .then(function (bmp) {
        var w = bmp.width;
        var h = bmp.height;
        if (Math.max(w, h) > MAX) {
          var s = MAX / Math.max(w, h);
          w = Math.round(w * s);
          h = Math.round(h * s);
        }
        var c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        c.getContext("2d").drawImage(bmp, 0, 0, w, h);
        bmp.close && bmp.close();
        return new Promise(function (resolve) {
          c.toBlob(
            function (blob) {
              // Never make it worse: if the browser gave us nothing, or the
              // re-encode came out bigger than the original, keep the original.
              if (!blob || blob.size >= file.size) return resolve(file);
              var name = file.name.replace(/\.[^.]+$/, "") + ".webp";
              resolve(new File([blob], name, { type: "image/webp" }));
            },
            "image/webp",
            QUALITY,
          );
        });
      })
      .catch(function () {
        // A decode failure must not block the upload - send the original.
        return file;
      });
  };
})();

// The media-library upload form is a plain HTML POST, so intercept the submit,
// swap the chosen file for the converted one, and let it go through.
(function () {
  "use strict";
  document.addEventListener("submit", function (ev) {
    var form = ev.target;
    if (!form.hasAttribute || !form.hasAttribute("data-optimize-on-submit")) return;
    if (form.dataset.snReady === "1") return;
    var input = form.querySelector('input[type="file"]');
    var file = input && input.files && input.files[0];
    if (!file) return;
    ev.preventDefault();
    var btn = form.querySelector('button[type="submit"]');
    if (btn) {
      btn.disabled = true;
      btn.dataset.snLabel = btn.textContent;
      btn.textContent = "Preparing…";
    }
    window.snToWebp(file).then(function (f) {
      var dt = new DataTransfer();
      dt.items.add(f);
      input.files = dt.files;
      form.dataset.snReady = "1";
      if (btn) {
        btn.disabled = false;
        btn.textContent = btn.dataset.snLabel || "Upload image";
      }
      form.submit();
    });
  });
})();

// "Optimise existing images": walks the library, re-encodes each photo in the
// browser and saves it back under the SAME key, so nothing that points at it
// has to be rewritten. Needed because images uploaded before this feature
// existed are still full-resolution, and they live in the client's own
// Cloudflare account which we cannot reach from a script.
(function () {
  "use strict";
  document.addEventListener("DOMContentLoaded", function () {
    var btn = document.getElementById("sn-optimize-all");
    if (!btn) return;
    var out = document.getElementById("sn-optimize-log");
    btn.addEventListener("click", function () {
      var keys;
      try {
        keys = JSON.parse(btn.dataset.keys || "[]");
      } catch (e) {
        keys = [];
      }
      if (!keys.length) return;
      if (!confirm("Re-save " + keys.length + " images in a smaller format? Pictures keep the same quality on screen and every page that uses them keeps working.")) return;
      btn.disabled = true;
      var i = 0, saved = 0, failed = 0;
      function log(m) {
        if (out) out.innerHTML += m + "<br>";
      }
      function next() {
        if (i >= keys.length) {
          btn.textContent = "Done";
          log("<b>Finished. " + saved + " optimised, " + failed + " skipped.</b>");
          return;
        }
        var key = keys[i++];
        btn.textContent = "Optimising " + i + " of " + keys.length + "…";
        // cache:"reload" so we re-encode the current bytes, not a stale copy.
        fetch("/media/" + key, { cache: "reload" })
          .then(function (r) {
            if (!r.ok) throw new Error("fetch " + r.status);
            return r.blob();
          })
          .then(function (blob) {
            var before = blob.size;
            var f = new File([blob], key.split("/").pop(), { type: blob.type });
            return window.snToWebp(f).then(function (small) {
              if (small.size >= before) {
                log(key + " — already small, left alone");
                return null;
              }
              var fd = new FormData();
              fd.append("key", key);
              fd.append("file", small);
              return fetch("/admin/media/reoptimize", { method: "POST", body: fd }).then(function (r) {
                if (!r.ok) throw new Error("save " + r.status);
                saved++;
                log(
                  key + " — " + Math.round(before / 1024) + "KB → " + Math.round(small.size / 1024) + "KB",
                );
              });
            });
          })
          .catch(function (e) {
            failed++;
            log(key + " — skipped (" + e.message + ")");
          })
          .then(next);
      }
      next();
    });
  });
})();
