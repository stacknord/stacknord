// Deterministic "visible raw tag / double-escaped entity" scanner. Fetches each
// rendered page and flags any VISIBLE TEXT (outside <script>/<style>) where a
// user would see a literal HTML tag or a double-encoded entity - i.e. the
// double-escape bug (stored "&lt;strong&gt;" rendered as the text "<strong>",
// or "&amp;amp;" rendered as "&amp;").
//
// What is a BUG (flagged):
//   &lt;  &gt;              -> an escaped tag leaked into visible text
//   &amp;lt;  &amp;gt;  &amp;amp;  -> a double-encoded entity
// What is FINE (not flagged):
//   a real <strong>/<br> tag (intended inline formatting - stripped as markup)
//   a single &amp; (the correct encoding of a literal "&" the user sees as "&")
//
// Usage: node scripts/scan-tag-leaks.mjs <url> [url2 ...]

function stripInvisible(html) {
  return html
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<head\b[\s\S]*?<\/head>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ");
}

// After removing real markup tags, whatever escaped-angle-bracket / double-
// encoded sequences remain were VISIBLE to the user.
const BUG_PATTERNS = [
  { re: /&lt;\/?[a-zA-Z]/g, label: "&lt; (escaped tag in visible text)" },
  { re: /[a-zA-Z]&gt;/g, label: "&gt; (escaped tag in visible text)" },
  { re: /&amp;(amp|lt|gt|quot|#\d);/g, label: "double-encoded entity (&amp;…;)" },
];

function contextAround(text, idx, span = 40) {
  const start = Math.max(0, idx - span);
  return text.slice(start, idx + span).replace(/\s+/g, " ").trim();
}

async function scanUrl(url) {
  const res = await fetch(url);
  const html = await res.text();
  const visible = stripInvisible(html).replace(/<[^>]+>/g, " "); // drop real tags -> visible text only
  const hits = [];
  for (const { re, label } of BUG_PATTERNS) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(visible)) !== null) {
      hits.push({ label, sample: contextAround(visible, m.index) });
      if (hits.length > 30) break;
    }
  }
  return { url, status: res.status, leaks: hits.length, hits };
}

const urls = process.argv.slice(2);
const out = [];
for (const u of urls) {
  try {
    out.push(await scanUrl(u));
  } catch (e) {
    out.push({ url: u, error: e.message });
  }
}
console.log(JSON.stringify(out, null, 2));
