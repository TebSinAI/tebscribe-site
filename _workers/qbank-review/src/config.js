// Reads the service configuration from a plain object of strings (Worker `env`, `process.env`, or a test object).
import { intVar } from "./util.js";

export const MODEL = "claude-sonnet-5-5";

export function readConfig(env = {}) {
  const origins = String(env.ALLOWED_ORIGINS || "https://tebscribe.com")
    .split(",").map((s) => s.trim().replace(/\/+$/, "")).filter(Boolean);
  return {
    siteOrigin: String(env.SITE_ORIGIN || "https://tebscribe.com").replace(/\/+$/, ""),
    publicUrl: String(env.PUBLIC_URL || "").replace(/\/+$/, ""),
    allowedOrigins: origins,
    model: String(env.CLAUDE_MODEL || MODEL),
    maxReviewsPerDay: intVar(env.MAX_REVIEWS_PER_DAY, 200),
    maxReportsPerDay: intVar(env.MAX_REPORTS_PER_DAY, 1000),
    reportsPerInstallPerDay: intVar(env.REPORTS_PER_INSTALL_PER_DAY, 10),
    reportsPerIpPerDay: intVar(env.REPORTS_PER_IP_PER_DAY, 30),
    questionCooldownHours: intVar(env.QUESTION_COOLDOWN_HOURS, 72),
    maxAttempts: intVar(env.MAX_ATTEMPTS, 3),
    leaseMs: intVar(env.LEASE_SECONDS, 300) * 1000,
    processBudgetMs: intVar(env.PROCESS_BUDGET_SECONDS, 20) * 1000,
    bankCacheSeconds: intVar(env.BANK_CACHE_SECONDS, 600),
    notifyWebhookUrl: String(env.NOTIFY_WEBHOOK_URL || ""),
  };
}
