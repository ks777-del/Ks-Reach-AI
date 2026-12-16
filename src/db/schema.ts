import {
  integer,
  jsonb,
  pgTable,
  real,
  text,
  timestamp,
  uuid,
  boolean,
} from "drizzle-orm/pg-core";

/** One caption segment. `w` holds real word-level timings when Whisper produced them. */
export type TranscriptSeg = { s: number; e: number; text: string; w?: { t: string; s: number; e: number }[] };

export type ClipWord = { t: string; s: number; e: number; cut?: boolean };

export type CaptionStyle = {
  fontKey: string;
  size: number; // percent of stage width
  color: string;
  activeColor: string;
  activeBg: string; // pill behind active word ('' = none)
  strokeColor: string;
  strokeWidth: number; // 0-10
  bgColor: string; // box behind line ('' = none)
  uppercase: boolean;
  position: "top" | "middle" | "bottom";
  anim: "none" | "pop" | "bounce" | "karaoke" | "typewriter" | "shake" | "slide";
  wordsPerLine: number;
  shadow: "none" | "soft" | "hard" | "glow";
};

export type ClipEdit = {
  aspect: "9:16" | "1:1" | "16:9";
  zoom: number;
  panX: number; // -100..100: fraction of the video's overflow (0 = centred); see frameGeometry()
  background: string;
  hookEnabled: boolean;
  hookText: string;
  progressBar: boolean;
  captionsEnabled: boolean;
  presetId: string;
  /** "blur": show the whole frame letterboxed over a blurred copy instead of cropping to fill (portrait → 16:9 remakes). */
  fit?: "cover" | "blur";
};

export type ScoreBreakdown = {
  hook: number;
  pacing: number;
  engagement: number;
  emotion: number;
};

export const projects = pgTable("projects", {
  id: uuid("id").primaryKey().defaultRandom(),
  sourceUrl: text("source_url").notNull(),
  platform: text("platform").notNull(), // youtube | instagram | x | facebook | tiktok | file | link
  kind: text("kind").notNull().default("embed"), // youtube | file | embed
  videoRef: text("video_ref").notNull().default(""), // youtube id | file url | embed url
  title: text("title").notNull().default("Untitled video"),
  author: text("author").notNull().default(""),
  thumbnail: text("thumbnail").notNull().default(""),
  durationSec: real("duration_sec").notNull().default(0),
  /** width ÷ height of the source video (the preview and renderer need it to centre crops) */
  videoAspect: real("video_aspect").notNull().default(1.7778),
  status: text("status").notNull().default("queued"), // queued | processing | ready | failed
  stage: text("stage").notNull().default("Queued"),
  progress: integer("progress").notNull().default(0),
  prompt: text("prompt").notNull().default(""),
  clipLength: text("clip_length").notNull().default("30-60"),
  clipCount: integer("clip_count").notNull().default(6),
  transcriptSource: text("transcript_source").notNull().default("captions"), // captions | whisper | post-text | estimated
  transcript: jsonb("transcript").$type<TranscriptSeg[]>().notNull().default([]),
  error: text("error").notNull().default(""),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const clips = pgTable("clips", {
  id: uuid("id").primaryKey().defaultRandom(),
  projectId: uuid("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  reason: text("reason").notNull().default(""),
  start: real("start").notNull(),
  end: real("end").notNull(),
  score: integer("score").notNull().default(70),
  breakdown: jsonb("breakdown").$type<ScoreBreakdown>().notNull(),
  words: jsonb("words").$type<ClipWord[]>().notNull().default([]),
  style: jsonb("style").$type<CaptionStyle>().notNull(),
  edit: jsonb("edit").$type<ClipEdit>().notNull(),
  hashtags: jsonb("hashtags").$type<string[]>().notNull().default([]),
  favorite: boolean("favorite").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const socialAccounts = pgTable("social_accounts", {
  id: uuid("id").primaryKey().defaultRandom(),
  platform: text("platform").notNull(), // youtube | instagram | x | facebook | tiktok | linkedin
  handle: text("handle").notNull(),
  displayName: text("display_name").notNull().default(""),
  status: text("status").notNull().default("connected"), // connected | disconnected | expired (needs reconnect)
  /** the platform's own id for the channel / page / profile */
  externalId: text("external_id").notNull().default(""),
  avatar: text("avatar").notNull().default(""),
  /** AES-256-GCM encrypted (see server/social/crypto.ts). Empty = not a live connection. */
  accessToken: text("access_token").notNull().default(""),
  refreshToken: text("refresh_token").notNull().default(""),
  expiresAt: timestamp("expires_at"),
  scopes: text("scopes").notNull().default(""),
  /** platform-specific extras (e.g. Facebook page id / Instagram business id) */
  meta: jsonb("meta").$type<Record<string, string>>().notNull().default({}),
  connectedAt: timestamp("connected_at").notNull().defaultNow(),
});

export const scheduledPosts = pgTable("scheduled_posts", {
  id: uuid("id").primaryKey().defaultRandom(),
  clipId: uuid("clip_id")
    .notNull()
    .references(() => clips.id, { onDelete: "cascade" }),
  accountId: uuid("account_id")
    .notNull()
    .references(() => socialAccounts.id, { onDelete: "cascade" }),
  caption: text("caption").notNull().default(""),
  hashtags: jsonb("hashtags").$type<string[]>().notNull().default([]),
  scheduledAt: timestamp("scheduled_at").notNull(),
  status: text("status").notNull().default("scheduled"), // scheduled | publishing | published | failed | cancelled
  stage: text("stage").notNull().default(""),
  publishedAt: timestamp("published_at"),
  externalUrl: text("external_url").notNull().default(""),
  error: text("error").notNull().default(""),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const brandPresets = pgTable("brand_presets", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  style: jsonb("style").$type<CaptionStyle>().notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

/** Frozen copy of everything the renderer needs, taken when the user clicks Export. */
export type RenderSpec = {
  title: string;
  start: number;
  end: number;
  words: ClipWord[];
  style: CaptionStyle;
  edit: ClipEdit;
};

export const renders = pgTable("renders", {
  id: uuid("id").primaryKey().defaultRandom(),
  clipId: uuid("clip_id")
    .notNull()
    .references(() => clips.id, { onDelete: "cascade" }),
  spec: jsonb("spec").$type<RenderSpec>().notNull(),
  status: text("status").notNull().default("queued"), // queued | rendering | done | failed
  stage: text("stage").notNull().default("Queued"),
  progress: integer("progress").notNull().default(0),
  sizeBytes: real("size_bytes").notNull().default(0),
  error: text("error").notNull().default(""),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  finishedAt: timestamp("finished_at"),
});
