import type { Env } from "../env";
import type { CmsValue } from "./inject";

const TTL_MS = 30_000;
let cache: { at: number; map: Map<string, CmsValue> } | null = null;

/** Test-only: clear the module cache between tests. */
export function _resetContentCache() {
  cache = null;
}

export async function loadContent(env: Env): Promise<Map<string, CmsValue>> {
  const now = Date.now();
  if (cache && now - cache.at < TTL_MS) return cache.map;
  const { results } = await env.DB
    .prepare("SELECT key, value, type FROM content WHERE value IS NOT NULL AND value != ''")
    .all<{ key: string; value: string; type: string }>();
  const map = new Map<string, CmsValue>();
  for (const r of results) map.set(r.key, { value: r.value, type: r.type });
  cache = { at: now, map };
  return map;
}
