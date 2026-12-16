import { Queue } from "bullmq";
import IORedis from "ioredis";

/**
 * One BullMQ queue carries every background job, so a restart never loses work:
 *   process | regenerate  – analyse a video / re-pick clips
 *   render                – burn captions into an MP4
 *   post                  – publish a scheduled post to a social account
 *   tick | cleanup        – repeatable schedulers
 */
export const JOBS_QUEUE = "jobs";
export type JobName = "process" | "regenerate" | "render" | "post" | "tick" | "cleanup" | "autocenter";
export const redisUrl = () => process.env.REDIS_URL || "redis://127.0.0.1:6379";

/** lower number = picked first. Interactive work must not wait behind long renders. */
const PRIORITY: Record<JobName, number> = { process: 1, regenerate: 1, autocenter: 1, post: 2, tick: 1, cleanup: 9, render: 5 };

type G = typeof globalThis & { __jobsQueue?: Queue; __jobsRedis?: IORedis };

export function getRedis(): IORedis {
  const g = globalThis as G;
  if (!g.__jobsRedis) {
    // fail fast when Redis is down instead of hanging an HTTP request
    const conn = new IORedis(redisUrl(), { maxRetriesPerRequest: 1, connectTimeout: 3000, enableOfflineQueue: false, retryStrategy: (n) => Math.min(n * 500, 5000) });
    conn.on("error", () => {});
    g.__jobsRedis = conn;
  }
  return g.__jobsRedis;
}

export function getQueue(): Queue {
  const g = globalThis as G;
  if (!g.__jobsQueue) {
    g.__jobsQueue = new Queue(JOBS_QUEUE, { connection: getRedis() });
    g.__jobsQueue.on("error", () => {});
  }
  return g.__jobsQueue;
}

export const REDIS_DOWN = "The job queue (Redis) isn't reachable. Start Redis and the worker (`npm run worker`), then try again.";

async function withTimeout<T>(p: Promise<T>, ms = 4000): Promise<T> {
  let t: ReturnType<typeof setTimeout>;
  try {
    return await Promise.race([p, new Promise<never>((_, rej) => (t = setTimeout(() => rej(new Error(REDIS_DOWN)), ms)))]);
  } catch {
    throw new Error(REDIS_DOWN);
  } finally {
    clearTimeout(t!);
  }
}

/** Add a job. `key` makes it idempotent: the same key can't be queued twice while the first one is still around. */
export async function enqueue(name: JobName, data: Record<string, unknown>, opts: { key?: string; delayMs?: number } = {}) {
  await withTimeout(
    getQueue().add(name, data, {
      jobId: opts.key ? `${name}-${opts.key}` : undefined,
      priority: PRIORITY[name],
      delay: opts.delayMs,
      attempts: 1,
      removeOnComplete: { age: 3600, count: 500 },
      removeOnFail: { age: 86400, count: 500 },
    }),
  );
}

/** Is a job with this key still waiting/running? Used to rescue work after a Redis flush. */
export async function hasLiveJob(name: JobName, key: string): Promise<boolean> {
  const job = await withTimeout(getQueue().getJob(`${name}-${key}`), 3000).catch(() => undefined);
  if (!job) return false;
  const state = await job.getState();
  if (state === "completed" || state === "failed") {
    await job.remove().catch(() => {});
    return false;
  }
  return true;
}

/** How many worker processes are attached (null = Redis unreachable). */
export async function workerCount(): Promise<number | null> {
  try {
    return (await withTimeout(getQueue().getWorkers(), 2500)).length;
  } catch {
    return null;
  }
}
