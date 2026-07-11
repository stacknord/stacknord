/*
 * forms.js — generic AJAX handler for all theme forms.
 * ponytail: ONE handler for contact/quote/subscribe/comments instead of
 * per-form scripts. Any form gets wired by adding data-api="/api/..." to it;
 * no JS changes needed to add a 5th form later.
 * ponytail: skip client-side validation (backend validates) and skip fancy
 * UI (plain success/error text in the theme's existing message div).
 */
document.addEventListener('DOMContentLoaded', function () {
  // ponytail: theme uses a different field name per form (typos included,
  // e.g. "depature") — one flat map translates all of them to the API contract.
  var FIELD_MAP = {
    name: 'name',
    yourname: 'name',
    'q-full-name': 'name',
    email: 'email',
    EMAIL: 'email',
    'q-email': 'email',
    phone: 'phone',
    'q-phone': 'phone',
    depature: 'departure', // theme typo, kept as-is in the HTML name attr
    'q-depature': 'departure',
    destination: 'destination',
    'q-destination': 'destination',
    weight: 'weight',
    'q-weight': 'weight',
    'freight-type': 'freight_type',
    'q-freight-type': 'freight_type',
    message: 'message',
    'q-message': 'message',
    comment: 'comment',
    post_id: 'post_id'
  };

  function showMessage(form, text, ok) {
    var el = form.querySelector(
      '.form-messages, #form-messages, #q-form-messages, #subscribe-result'
    );
    if (!el) {
      el = document.createElement('p');
      el.className = 'form-msg';
      form.appendChild(el);
    }
    el.textContent = text;
    el.classList.remove('alert-success', 'alert-danger');
    el.classList.add(ok ? 'alert-success' : 'alert-danger');
    el.style.display = 'block';
  }

  document.querySelectorAll('form[data-api]').forEach(function (form) {
    form.addEventListener('submit', function (event) {
      event.preventDefault();

      var data = {};
      form.querySelectorAll('[name]').forEach(function (field) {
        var raw = field.name;
        // firstname/lastname combine into "name" below; "action" is mailchimp cruft
        if (raw === 'firstname' || raw === 'lastname' || raw === 'action') return;
        data[FIELD_MAP[raw] || raw] = field.value;
      });

      var firstname = form.querySelector('[name="firstname"]');
      var lastname = form.querySelector('[name="lastname"]');
      if (firstname || lastname) {
        data.name = ((firstname ? firstname.value : '') + ' ' + (lastname ? lastname.value : '')).trim();
      }

      fetch(form.dataset.api, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(data)
      })
        .then(function (res) { return res.json(); })
        .then(function (json) {
          if (json && json.ok) {
            showMessage(form, 'Thanks! Your submission was received.', true);
            form.reset();
          } else {
            showMessage(form, (json && json.error) || 'Something went wrong. Please try again.', false);
          }
        })
        .catch(function () {
          showMessage(form, 'Network error. Please try again.', false);
        });
    });
  });
});
