// Cloudflare Worker entry point. Builds the platform-neutral service from the Worker environment:
//   env.BUCKET            KV namespace (the bucket)
//   env.ANTHROPIC_API_KEY secret      env.ADMIN_TOKEN secret      env.NOTIFY_WEBHOOK_URL optional secret
//   env.ANTHROPIC_BASE_URL optional (local stub for testing only)
//   plus the plain variables in wrangler.toml [vars] (see README)
import { readConfig } from "./config.js";
import { createService } from "./service.js";
import { createClaude } from "./claude.js";
import { handle } from "./api.js";

function build(env) {
  const config = readConfig(env);
  const claude = createClaude({
    apiKey: env.ANTHROPIC_API_KEY,
    baseURL: env.ANTHROPIC_BASE_URL || undefined,
    model: config.model,
  });
  const service = createService({
    kv: env.BUCKET,
    fetch: (...a) => fetch(...a),
    now: () => Date.now(),
    claude,
    config,
    log: (...a) => console.log(...a),
  });
  return { config, service };
}

export default {
  async fetch(request, env, ctx) {
    const { config, service } = build(env);
    return handle(request, {
      service,
      config,
      adminToken: env.ADMIN_TOKEN,
      waitUntil: (p) => ctx.waitUntil(p),
      clientIp: request.headers.get("cf-connecting-ip"),
    });
  },

  // Cron: pick up reports that are queued (new, retry due, or held by the daily cap) or stuck in "reviewing"
  // after an interrupted run, then repair the pool snapshot.
  async scheduled(controller, env, ctx) {
    const { service } = build(env);
    ctx.waitUntil((async () => {
      const results = await service.processPending();
      await service.reconcilePool();
      const n = Object.keys(results).length;
      if (n) console.log("scheduled review run", JSON.stringify(results));
    })());
  },
};
