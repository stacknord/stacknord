import type { Env } from "../env";

// ponytail: best-effort mailer, no retry/queue/template lib - one fetch, one
// try/catch. Lead is already in D1 before this runs, so email is a nice-to-
// have notification, never the thing that can fail the request.

// DISABLED by decision (Mehul, 14 Jul 2026): the client did not ask for email
// notifications and should not need a Resend account. Every lead is still
// stored in D1 and visible in the admin panel's Leads inbox - nothing is lost.
// TO RE-ENABLE: flip this to true and set the RESEND_API_KEY secret
// (wrangler secret put RESEND_API_KEY) + optionally LEAD_EMAIL var. The two
// call sites (contact + quote in src/routes/api.ts) need no changes.
const EMAIL_NOTIFICATIONS_ENABLED = false;

export async function sendMail(env: Env, subject: string, html: string): Promise<boolean> {
  if (!EMAIL_NOTIFICATIONS_ENABLED) return false; // feature off - leads live in the admin inbox
  if (!env.RESEND_API_KEY) return false; // no key configured (e.g. local/test) - skip silently

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: "onboarding@resend.dev",
        to: [env.LEAD_EMAIL || "chovatiyamehul2003@gmail.com"],
        subject,
        html,
      }),
    });
    return res.ok;
  } catch {
    return false; // network/DNS/whatever - never throw, caller doesn't block on this
  }
}
