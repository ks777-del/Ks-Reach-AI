import path from "node:path";

/** All on-disk state lives here. The web app and the render worker must share this directory. */
export const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), ".data");
export const UPLOAD_DIR = path.join(DATA_DIR, "uploads");
export const RENDER_DIR = path.join(DATA_DIR, "renders");
export const SOURCE_DIR = path.join(DATA_DIR, "sources"); // yt-dlp downloads (cached)
export const TMP_DIR = path.join(DATA_DIR, "tmp");
export const FONTS_DIR = process.env.FONTS_DIR || path.join(process.cwd(), "fonts");
