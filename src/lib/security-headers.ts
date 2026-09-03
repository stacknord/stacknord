import type { MiddlewareHandler } from "hono";

/**
 * Baseline security headers for every response.
 *
 * Set here rather than through the Cloudflare dashboard so the policy is
 * versioned with the code and survives an account/zone change. Nothing is
 * also enabled at the edge (notably the SSL/TLS HSTS toggle), because two
 * sources would emit the header twice.
 */

// The theme ships inline <script>/<style> blocks (cards.ts, pagevis.ts,
// admin.ts), so 'unsafe-inline' is unavoidable without rewriting the theme.
// Everything that clickjacking, base-tag injection and form hijacking rely on
// is still shut off, which is where the real risk on a CMS admin panel lives.
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  // Instagram mirrors into R2 but can fall back to its own CDN, and the CMS
  // lets an admin paste any image URL.
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self'",
  // Google Maps branch embeds + Facebook post embeds on the blog.
  "frame-src 'self' https://www.google.com https://maps.google.com https://www.facebook.com https://www.instagram.com https://www.youtube.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
  "upgrade-insecure-requests",
].join("; ");

const HEADERS: Record<string, string> = {
  // 1 year. includeSubDomains is safe: no subdomain serves plain HTTP.
  // 'preload' is deliberately left off until the client confirms he never
  // wants an HTTP-only subdomain, because preload is hard to reverse.
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  "Cross-Origin-Opener-Policy": "same-origin",
  "X-Frame-Options": "SAMEORIGIN",
  "Content-Security-Policy": CSP,
};

export const securityHeaders: MiddlewareHandler = async (c, next) => {
  await next();
  for (const [name, value] of Object.entries(HEADERS)) {
    c.header(name, value);
  }
};
