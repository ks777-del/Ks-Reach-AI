"use client";

import { ClipPlayer, type PlayerClip, type PlayerProject } from "@/components/player";

export function SharePlayer({ project, clip }: { project: PlayerProject; clip: PlayerClip }) {
  const w = clip.edit.aspect === "9:16" ? "min(100%, 360px)" : "100%";
  return (
    <div style={{ width: w }} className="rounded-[20px] shadow-[0_0_0_3px_#17130f,8px_8px_0_3px_#FF5A36]">
      <ClipPlayer project={project} clip={clip} className="overflow-hidden rounded-[18px]" />
    </div>
  );
}
