import "./env"; // must be first: loads DATABASE_URL etc. before the db module runs
import { Worker, type Job } from "bullmq";
import { and, eq, inArray } from "drizzle-orm";
import IORedis from "ioredis";
import { db } from "@/db";
import { projects, renders, scheduledPosts } from "@/db/schema";
import { cleanupDisk } from "@/server/cleanup";
import { JOBS_QUEUE, enqueue, getQueue, hasLiveJob, redisUrl } from "@/server/jobs";
import { ffmpegAvailable } from "@/server/media";
import { processProject, regenerate } from "@/server/pipeline";
import { processRender } from "@/server/render/job";
import { autoCenterClip } from "@/server/reframe";
import { publishPost, runDuePosts } from "@/server/social/publish";

async function handle(job: Job) {
  const d = job.data as Record<string, string>;
  switch (job.name) {
    case "process":
      return processProject(d.projectId);
    case "regenerate":
      return regenerate(d.projectId, d.prompt ?? "");
    case "render":
      return processRender(d.renderId);
    case "autocenter":
      return autoCenterClip(d.clipId);
    case "post":
      return publishPost(d.postId);
    case "tick":
      return runDuePosts();
    case "cleanup": {
      const r = await cleanupDisk();
      if (Object.values(r).some(Boolean)) console.log("[worker] cleanup", JSON.stringify(r));
      return;
    }
    default:
      throw new Error(`Unknown job ${job.name}`);
  }
}

/** After a Redis flush or crash, DB rows can say "working" while no job exists. Put them back on the queue. */
async function reconcile() {
  const stuckProjects = await db.select({ id: projects.id }).from(projects).where(eq(projects.status, "processing"));
  for (const p of stuckProjects) {
    if (!(await hasLiveJob("process", p.id)) && !(await hasLiveJob("regenerate", p.id))) {
      console.log(`[worker] re-queueing project ${p.id}`);
      await enqueue("process", { projectId: p.id }, { key: `${p.id}-r${Date.now()}` }).catch(() => {});
    }
  }
  const stuckRenders = await db.select({ id: renders.id }).from(renders).where(inArray(renders.status, ["queued", "rendering"]));
  for (const r of stuckRenders) {
    if (!(await hasLiveJob("render", r.id))) await enqueue("render", { renderId: r.id }, { key: `${r.id}-r${Date.now()}` }).catch(() => {});
  }
  const stuckPosts = await db.select({ id: scheduledPosts.id }).from(scheduledPosts).where(and(eq(scheduledPosts.status, "publishing")));
  for (const p of stuckPosts) {
    if (!(await hasLiveJob("post", p.id))) await enqueue("post", { postId: p.id }, { key: `${p.id}-r${Date.now()}` }).catch(() => {});
  }
}

async function main() {
  if (!(await ffmpegAvailable())) {
    console.error("ffmpeg was not found. Install it (https://ffmpeg.org) or set FFMPEG_PATH.");
    process.exit(1);
  }
  const concurrency = Math.max(1, Number(process.env.WORKER_CONCURRENCY || process.env.RENDER_CONCURRENCY) || 2);
  const connection = new IORedis(redisUrl(), { maxRetriesPerRequest: null }); // required by BullMQ workers

  const worker = new Worker(JOBS_QUEUE, handle, { connection, concurrency, lockDuration: 60_000, maxStalledCount: 2 });
  worker.on("ready", () => console.log(`[worker] ready — ${concurrency} job(s) at a time on queue "${JOBS_QUEUE}"`));
  worker.on("completed", (job) => job.name !== "tick" && console.log(`[worker] ${job.name} done`));
  worker.on("failed", (job, err) => console.error(`[worker] ${job?.name} failed: ${err.message}`));
  worker.on("error", (err) => console.error("[worker] redis error:", err.message));

  // repeatable schedulers: a single instance of each exists no matter how many workers run
  const q = getQueue();
  await q.upsertJobScheduler("tick", { every: 15_000 }, { name: "tick", opts: { removeOnComplete: true, removeOnFail: true } });
  await q.upsertJobScheduler("cleanup", { every: 3600_000 }, { name: "cleanup", opts: { removeOnComplete: true, removeOnFail: true } });

  await reconcile().catch((e) => console.warn("[worker] reconcile:", e.message));
  const timer = setInterval(() => reconcile().catch(() => {}), 5 * 60_000);

  const stop = async () => {
    clearInterval(timer);
    await worker.close();
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
