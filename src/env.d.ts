export interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
}

// Mirrors `Env` onto the ambient `Cloudflare.Env` type (via a distinct alias
// to avoid a self-referencing `extends`), so `cloudflare:test`'s exported
// `env` (typed as `Cloudflare.Env`) knows about `DB` in tests.
type WorkerEnv = Env;
declare global {
  namespace Cloudflare {
    interface Env extends WorkerEnv {}
  }
}
