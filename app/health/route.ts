/** Process-local health metrics for the Vercel/Next deployment. */
import { statfs } from "node:fs/promises";
import os from "node:os";
import { requestMetrics } from "@/lib/health-metrics";

export const dynamic = "force-dynamic";

async function storage(): Promise<{ used_bytes: number | null; total_bytes: number | null }> {
  try {
    const stats = await statfs(process.cwd());
    const blockSize = Number(stats.bsize);
    const total = Number(stats.blocks) * blockSize;
    const free = Number(stats.bfree) * blockSize;
    return { used_bytes: Math.max(0, total - free), total_bytes: total };
  } catch {
    return { used_bytes: null, total_bytes: null };
  }
}

export async function GET(): Promise<Response> {
  const metrics = requestMetrics();
  const memory = process.memoryUsage();
  return Response.json({
    status: "ok",
    service: "silicon-developers",
    uptime_seconds: Math.floor((Date.now() - metrics.startedAt) / 1000),
    memory: { used_bytes: memory.rss, total_bytes: os.totalmem() },
    storage: await storage(),
    requests_total: metrics.requestsTotal,
    requests_by_endpoint: metrics.requestsByEndpoint,
    process: { pid: process.pid },
  }, { headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
}
