import "dotenv/config";
import { z } from "zod";

const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(8080),
  PROVISIONING_API_TOKEN: z.string().min(16),
  ERP_REMOTE_BASE_URL: z.string().trim().url(),
  ERP_REMOTE_TOKEN: z.string().trim().min(1),
  /**
   * Default per-request timeout for forwarding to erp-execution-service.
   * Aligned to the control-plane's PROVISIONING_API_TIMEOUT_MS (120000): a
   * 15s default aborted `bench new-site` at 15s and orphaned the downstream
   * pipeline, so the control-plane retried and raced the settling schema.
   */
  ERP_REMOTE_TIMEOUT_MS: z.coerce.number().int().min(1).max(1_800_000).default(120_000),
  /**
   * Longer per-request ceiling for lifecycle calls that legitimately exceed the
   * default (createSite, installErp, installFitdesk). `bench install-app erpnext`
   * can run for minutes; capping it at the short default would re-introduce the
   * abort/orphan/retry race on erp_installed. Aligned to erp-execution-service's
   * BENCH_AGENT_TIMEOUT_MS and bench-agent's install-app subprocess timeout
   * (both 1,200,000ms / 20min) — a shorter ceiling here would abort while those
   * downstream calls keep running, reproducing the same orphan pattern with a
   * longer fuse. Must be >= ERP_REMOTE_TIMEOUT_MS.
   */
  ERP_REMOTE_LONG_TIMEOUT_MS: z.coerce.number().int().min(1).max(3_600_000).default(1_200_000),
});

const parsed = EnvSchema.safeParse(process.env);

if (!parsed.success) {
  const issues = parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`);
  throw new Error(`Invalid environment configuration: ${issues.join(", ")}`);
}

const raw = parsed.data;

const ERP_REMOTE_BASE_URL = raw.ERP_REMOTE_BASE_URL.trim();
const ERP_REMOTE_TOKEN = raw.ERP_REMOTE_TOKEN.trim();

export const env = {
  ...raw,
  ERP_REMOTE_BASE_URL,
  ERP_REMOTE_TOKEN,
};

/**
 * Connection to erp-execution-service (HTTP). Required to run the provisioning-agent HTTP server (Phase 1+).
 */
export function getErpExecutionConnection(): {
  baseUrl: string;
  token: string;
  timeoutMs: number;
  longOpTimeoutMs: number;
} {
  return {
    baseUrl: raw.ERP_REMOTE_BASE_URL,
    token: raw.ERP_REMOTE_TOKEN,
    timeoutMs: raw.ERP_REMOTE_TIMEOUT_MS,
    longOpTimeoutMs: Math.max(raw.ERP_REMOTE_LONG_TIMEOUT_MS, raw.ERP_REMOTE_TIMEOUT_MS),
  };
}
