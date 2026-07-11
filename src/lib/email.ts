import type { Env } from "../env";

// ponytail: best-effort mailer, no retry/queue/template lib - one fetch, one
// try/catch. Lead is already in D1 before this runs, so email is a nice-to-
// have notification, never the thing that can fail the request.
export async function sendMail(env: Env, subject: string, html: string): Promise<boolean> {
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
