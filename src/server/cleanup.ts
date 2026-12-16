import { inArray } from "drizzle-orm";
import { readdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import { db } from "@/db";
import { projects } from "@/db/schema";
import { uploadedPath } from "./media";
import { SOURCE_DIR, TMP_DIR, UPLOAD_DIR } from "./paths";
import { pruneOldRenders } from "./render/job";

const HOUR = 3600_000;
const DAY = 24 * HOUR;

async function entries(dir: string) {
  const names = await readdir(dir).catch(() => [] as string[]);
  const out: { full: string; age: number }[] = [];
  for (const n of names) {
    const full = path.join(dir, n);
    const st = await stat(full).catch(() => null);
    if (st) out.push({ full, age: Date.now() - st.mtimeMs });
  }
  return out;
}

export type CleanupReport = { tmp: number; sources: number; orphanUploads: number; expiredProjects: number; renders: number };

/**
 * Keeps the data directory from growing forever.
 *  - tmp/            crashed-job leftovers, after 6 h
 *  - sources/        yt-dlp / direct-link downloads (re-downloadable), after SOURCE_RETENTION_DAYS (default 7)
 *  - uploads/        files no project points to, after 1 h; and, only if UPLOAD_RETENTION_DAYS > 0,
 *                    uploads (together with their project, clips and renders) older than that
 *  - renders/        finished MP4s, after RENDER_RETENTION_HOURS (default 72)
 */
export async function cleanupDisk(): Promise<CleanupReport> {
  const rep: CleanupReport = { tmp: 0, sources: 0, orphanUploads: 0, expiredProjects: 0, renders: 0 };

  for (const e of await entries(TMP_DIR)) {
    if (e.age > 6 * HOUR) {
      await rm(e.full, { recursive: true, force: true });
      rep.tmp++;
    }
  }

  const srcDays = Number(process.env.SOURCE_RETENTION_DAYS ?? 7);
  if (srcDays > 0) {
    for (const e of await entries(SOURCE_DIR)) {
      if (e.age > srcDays * DAY) {
        await rm(e.full, { recursive: true, force: true });
        rep.sources++;
      }
    }
  }

  const rows = await db.select({ id: projects.id, sourceUrl: projects.sourceUrl }).from(projects);
  const byFile = new Map<string, string[]>();
  for (const r of rows) {
    const f = uploadedPath(r.sourceUrl);
    if (f) byFile.set(path.basename(f), [...(byFile.get(path.basename(f)) ?? []), r.id]);
  }
  const keepDays = Number(process.env.UPLOAD_RETENTION_DAYS ?? 0);
  for (const e of await entries(UPLOAD_DIR)) {
    const owners = byFile.get(path.basename(e.full));
    if (!owners) {
      if (e.age > HOUR) {
        await rm(e.full, { force: true });
        rep.orphanUploads++;
      }
    } else if (keepDays > 0 && e.age > keepDays * DAY) {
      await db.delete(projects).where(inArray(projects.id, owners)); // cascades to clips, renders, posts
      await rm(e.full, { force: true });
      rep.expiredProjects += owners.length;
    }
  }

  rep.renders = await pruneOldRenders();
  return rep;
}
