// Inline edit mode: lets a logged-in admin edit text/images directly on the
// live public site (WYSIWYG), reusing the same data-cms/-img/-bg/-attr tags
// inject.ts already reads. This file only decides (a) whether the current
// request is an authenticated admin, and (b) how to splice the edit-mode
// assets into an already-rendered public-page Response.
//
// SECURITY-CRITICAL (isAdminRequest): this is the only gate deciding whether
// a visitor's response gets the edit toolbar + contentEditable script + a
// data-cms-edit marker injected into a PUBLIC page. It must fail closed:
// any error path (missing cookie, missing secret, malformed/expired token)
// resolves to `false`, never throws - a public page render calls this
// unconditionally on every request, and a thrown exception here must not be
// able to turn into a 500 (or, worse, get "handled" upstream by defaulting
// to admin-on). Reuses auth.ts's verifySession (constant-time signature
// check, expiry check) rather than re-implementing any of that.
import type { Context } from "hono";
import { getCookie } from "hono/cookie";
import type { Env } from "../env";
import { verifySession } from "./auth";

const COOKIE_NAME = "sn_admin";

export async function isAdminRequest(c: Context<{ Bindings: Env }>): Promise<boolean> {
  try {
    const secret = c.env.SESSION_SECRET;
    if (!secret) return false;
    const token = getCookie(c, COOKIE_NAME);
    if (!token) return false;
    const payload = await verifySession(token, secret);
    return payload !== null;
  } catch {
    return false;
  }
}

/**
 * Splices the edit-mode CSS/JS into `res`'s <head> and marks <body> so
 * edit-mode.js knows to activate. Only ever called on a response already
 * confirmed (by isAdminRequest) to be going to an authenticated admin - an
 * anonymous visitor's response never reaches this function, so they never
 * download the extra assets or see any edit affordance.
 */
export function injectEditMode(res: Response): Response {
  return new HTMLRewriter()
    .on("head", {
      element(el) {
        el.append(
          `<link rel="stylesheet" href="/assets/css/edit-mode.css"><script src="/assets/js/edit-mode.js" defer></script>`,
          { html: true },
        );
      },
    })
    .on("body", {
      element(el) {
        el.setAttribute("data-cms-edit", "1");
      },
    })
    .transform(res);
}
