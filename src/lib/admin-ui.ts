// Shared admin shell — professional sidebar + topbar layout. Every admin page
// calls adminLayout(active, title, bodyHtml) so the whole panel is consistent.
// Styling lives in /assets/css/admin.css.

export function esc(s: unknown): string {
  return String(s ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );
}

const NAV: { key: string; href: string; ic: string; label: string }[] = [
  { key: "dashboard", href: "/admin", ic: "\u{1F3E0}", label: "Dashboard" },
  { key: "content", href: "/admin/content", ic: "\u{1F4DD}", label: "Content" },
  { key: "collections", href: "/admin/collections", ic: "\u{1F4E6}", label: "Collections" },
  { key: "blog", href: "/admin/blog", ic: "\u{270D}\u{FE0F}", label: "Blog" },
  { key: "pages", href: "/admin/pages", ic: "\u{1F4C4}", label: "Pages" },
  { key: "media", href: "/admin/media", ic: "\u{1F5BC}\u{FE0F}", label: "Media" },
  { key: "leads", href: "/admin/leads", ic: "\u{1F4E5}", label: "Leads" },
  { key: "settings", href: "/admin/settings", ic: "\u{2699}\u{FE0F}", label: "Settings" },
];

/** Full admin page HTML. `active` = one of the NAV keys. `body` = inner HTML. */
export function adminLayout(active: string, title: string, body: string): string {
  const nav = NAV.map(
    (n) =>
      `<a href="${n.href}"${n.key === active ? ' class="active"' : ""}><span class="ic">${n.ic}</span>${n.label}</a>`,
  ).join("");
  return `<!doctype html><html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · StackNord Admin</title>
<link rel="stylesheet" href="/assets/css/admin.css"></head>
<body><div class="admin">
<aside class="sidebar">
  <div class="brand">\u{2699}\u{FE0F} StackNord<small>Admin panel</small></div>
  <nav class="nav">
    ${nav}
    <div class="sep"></div>
    <a href="/" target="_blank"><span class="ic">\u{270F}\u{FE0F}</span>Edit Website</a>
    <a href="/" target="_blank"><span class="ic">\u{1F310}</span>View Site</a>
  </nav>
  <div class="foot">
    <form method="post" action="/admin/logout"><button class="btn" style="width:100%">Log out</button></form>
  </div>
</aside>
<div class="main">
  <header class="topbar"><h1>${esc(title)}</h1><span class="who">Signed in as admin</span></header>
  <div class="content">${body}</div>
</div>
</div>
<script src="/assets/js/admin-upload.js" defer></script>
</body></html>`;
}
