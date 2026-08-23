// Shared admin shell — professional sidebar + topbar layout. Every admin page
// calls adminLayout(active, title, bodyHtml) so the whole panel is consistent.
// Styling lives in /assets/css/admin.css.

export function esc(s: unknown): string {
  return String(s ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );
}

// ---- icon set -----------------------------------------------------------
// Inline Lucide-style stroke icons (24x24 viewBox, rendered ~20px), fully
// self-contained — NO external CDN or icon font. Each icon inherits its
// surrounding text color via stroke="currentColor", so one glyph works on the
// dark sidebar and on light cards alike. Add a new entry here to expose it to
// every admin screen through icon(name).
const ICON_PATHS: Record<string, string> = {
  // dashboard — house
  dashboard: `<path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>`,
  // enquiries — inbox
  enquiries: `<polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>`,
  // blog — document with pen
  blog: `<path d="M12 22h6a2 2 0 0 0 2-2V7l-5-5H6a2 2 0 0 0-2 2v10"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10.4 12.6a2 2 0 1 1 3 3L8 21l-4 1 1-4Z"/>`,
  // media — image
  media: `<rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>`,
  // change password — padlock
  password: `<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>`,
  // content — file with text lines
  content: `<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><line x1="10" y1="9" x2="8" y2="9"/>`,
  // collections — stacked layers
  collections: `<path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/>`,
  // pages — layout
  pages: `<rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="9" y1="21" x2="9" y2="9"/>`,
  // comments — speech bubble
  comments: `<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>`,
  // subscribers — people
  subscribers: `<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>`,
  // settings — gear
  settings: `<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>`,
  links: `<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>`,
  instagram: `<rect width="20" height="20" x="2" y="2" rx="5" ry="5"/><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"/><line x1="17.5" y1="6.5" x2="17.51" y2="6.5"/>`,
  // edit website — pen on a page
  editsite: `<path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4Z"/>`,
  // view site — globe
  viewsite: `<circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>`,
  // logout — door with arrow
  logout: `<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>`,
  // brand mark — stacked package (echoes "StackNord")
  brand: `<path d="m7.5 4.27 9 5.15"/><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><line x1="12" y1="22" x2="12" y2="12"/>`,
  // hamburger — mobile menu
  menu: `<line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/>`,
  // chevron — collapsible marker
  chevron: `<polyline points="6 9 12 15 18 9"/>`,
};

/** Inline SVG for a named icon. Returns "" for an unknown name (never throws). */
export function icon(name: string): string {
  const paths = ICON_PATHS[name] ?? "";
  return `<svg class="ic" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths}</svg>`;
}

type NavItem = { key: string; href: string; icon: string; label: string };

// MAIN — the five things a non-technical client uses day to day. "Enquiries"
// is the friendly label for the leads inbox (route stays /admin/leads);
// "Change Password" links to the existing settings screen.
const MAIN_NAV: NavItem[] = [
  { key: "dashboard", href: "/admin", icon: "dashboard", label: "Dashboard" },
  { key: "leads", href: "/admin/leads", icon: "enquiries", label: "Enquiries" },
  { key: "links", href: "/admin/links", icon: "links", label: "Social Links" },
  { key: "instagram", href: "/admin/instagram", icon: "instagram", label: "Instagram" },
  { key: "blog", href: "/admin/blog", icon: "blog", label: "Blog" },
  { key: "media", href: "/admin/media", icon: "media", label: "Media" },
  { key: "password", href: "/admin/settings", icon: "password", label: "Change Password" },
];

// ADVANCED — power-user screens, tucked into a collapsed <details> so the
// everyday sidebar stays short and unintimidating.
const ADVANCED_NAV: NavItem[] = [
  { key: "content", href: "/admin/content", icon: "content", label: "Content" },
  { key: "collections", href: "/admin/collections", icon: "collections", label: "Collections" },
  { key: "pages", href: "/admin/pages", icon: "pages", label: "Pages" },
  { key: "comments", href: "/admin/comments", icon: "comments", label: "Comments" },
  { key: "subscribers", href: "/admin/subscribers", icon: "subscribers", label: "Subscribers" },
  { key: "settings", href: "/admin/settings", icon: "settings", label: "Settings" },
];

function navLink(active: string, n: NavItem): string {
  return `<a href="${n.href}"${n.key === active ? ' class="active"' : ""}>${icon(n.icon)}<span>${esc(n.label)}</span></a>`;
}

/** Full admin page HTML. `active` = one of the NAV keys. `body` = inner HTML. */
export function adminLayout(active: string, title: string, body: string): string {
  const mainLinks = MAIN_NAV.map((n) => navLink(active, n)).join("");
  const advLinks = ADVANCED_NAV.map((n) => navLink(active, n)).join("");
  // Auto-expand the Advanced group when the current page lives inside it, so
  // its active item is visible without a click; stays collapsed otherwise.
  const advOpen = ADVANCED_NAV.some((n) => n.key === active) ? " open" : "";
  return `<!doctype html><html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · StackNord Admin</title>
<link rel="stylesheet" href="/assets/css/admin.css"></head>
<body><div class="admin">
<input type="checkbox" id="sn-drawer" class="drawer-toggle" aria-hidden="true">
<label for="sn-drawer" class="drawer-backdrop" aria-hidden="true"></label>
<aside class="sidebar">
  <div class="brand"><span class="logo">${icon("brand")}</span><span class="brand-text">StackNord<small>Admin panel</small></span></div>
  <nav class="nav">
    ${mainLinks}
    <details class="nav-adv"${advOpen}>
      <summary><span class="adv-label">Advanced</span>${icon("chevron")}</summary>
      <div class="nav-adv-items">
        ${advLinks}
      </div>
    </details>
    <div class="sep"></div>
    <a href="/" target="_blank" rel="noopener">${icon("editsite")}<span>Edit Website</span></a>
    <a href="/" target="_blank" rel="noopener">${icon("viewsite")}<span>View Site</span></a>
  </nav>
  <div class="foot">
    <form method="post" action="/admin/logout"><button class="btn btn-logout" style="width:100%">${icon("logout")}<span>Log out</span></button></form>
  </div>
</aside>
<div class="main">
  <header class="topbar">
    <label for="sn-drawer" class="hamburger" aria-label="Open menu">${icon("menu")}</label>
    <h1>${esc(title)}</h1>
    <span class="who">Signed in as admin</span>
  </header>
  <div class="content">${body}</div>
</div>
</div>
<script src="/assets/js/img-optimize.js" defer></script>
<script src="/assets/js/admin-upload.js" defer></script>
</body></html>`;
}
