import { ffmpegAvailable, ytdlpAvailable } from "@/server/media";
import { llmConfigured } from "@/server/llm";
import { workerCount } from "@/server/jobs";
import { whisperConfigured } from "@/server/whisper";

export const dynamic = "force-dynamic";

/** What this install can do right now — handy for debugging a fresh setup. */
export async function GET() {
  const workers = await workerCount();
  return Response.json({
    whisper: whisperConfigured(),
    llm: llmConfigured(),
    ffmpeg: await ffmpegAvailable(),
    ytdlp: await ytdlpAvailable(),
    redis: workers !== null,
    renderWorkers: workers ?? 0,
  });
}
