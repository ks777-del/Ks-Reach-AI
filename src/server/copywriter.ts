/** Heuristic copywriting helpers used by the "AI Studio" panel */
export function writeCopy(title: string, transcript: string, hashtags: string[]) {
  const first = transcript.split(/(?<=[.!?])\s+/)[0]?.slice(0, 110) ?? title;
  const clean = title.replace(/\s+—\s+Part \d+$/, "");
  return {
    titles: [
      clean,
      `Nobody tells you this about ${clean.split(" ").slice(-2).join(" ").toLowerCase()}`,
      `${clean} (watch till the end)`,
      `I wish I knew this sooner: ${clean}`,
      `Stop scrolling — ${clean}`,
    ],
    hooks: [
      first,
      `Wait for it… ${clean}`,
      `This changes everything about ${clean.split(" ").slice(-2).join(" ").toLowerCase()}`,
      `99% of people get this wrong`,
    ],
    captions: {
      tiktok: `${clean} 🔥 Follow for more! ${hashtags.slice(0, 4).join(" ")} #fyp`,
      instagram: `${clean}\n\nSave this for later 📌 and send it to someone who needs it.\n\n${hashtags.join(" ")} #reels`,
      youtube: `${clean} | ${hashtags.slice(0, 3).join(" ")} #shorts`,
      x: `${clean}\n\n${first}`.slice(0, 270),
      linkedin: `${clean}\n\nThe key takeaway: ${first}\n\nWhat do you think?\n\n${hashtags.slice(0, 3).join(" ")}`,
      facebook: `${clean} 👇\n\n${first}\n${hashtags.slice(0, 3).join(" ")}`,
    } as Record<string, string>,
  };
}
