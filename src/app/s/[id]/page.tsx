import { eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/db";
import { clips, projects } from "@/db/schema";
import { Logo } from "@/components/ui";
import { SharePlayer } from "./player";

export const dynamic = "force-dynamic";

export default async function SharePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [row] = await db.select({ clip: clips, project: projects }).from(clips).innerJoin(projects, eq(clips.projectId, projects.id)).where(eq(clips.id, id));
  if (!row) notFound();
  const { clip, project } = row;
  return (
    <div className="grain min-h-screen bg-cream px-4 py-8">
      <div className="mx-auto flex max-w-md flex-col items-center gap-6">
        <Link href="/"><Logo /></Link>
        <SharePlayer
          project={{ kind: project.kind, videoRef: project.videoRef, thumbnail: project.thumbnail, videoAspect: project.videoAspect }}
          clip={{ id: clip.id, start: clip.start, end: clip.end, words: clip.words, style: clip.style, edit: clip.edit }}
        />
        <div className="text-center">
          <h1 className="display text-3xl font-extrabold leading-tight">{clip.title}</h1>
          <p className="mt-1 text-sm opacity-70">From “{project.title}”</p>
          <div className="mt-3 flex flex-wrap justify-center gap-1.5">{clip.hashtags.map((h) => <span key={h} className="chip bg-butter">{h}</span>)}</div>
        </div>
        <Link href="/" className="btn btn-tomato">Make clips like this with KS REACH AI →</Link>
      </div>
    </div>
  );
}
