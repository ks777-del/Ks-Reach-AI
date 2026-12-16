// Downloads the caption fonts (SIL OFL / Apache 2.0, from github.com/google/fonts) into ./fonts
// so ffmpeg/libass can burn the same typefaces the editor previews.
import { mkdir, writeFile, stat } from "node:fs/promises";
import path from "node:path";

const BASE = "https://raw.githubusercontent.com/google/fonts/main";
const FILES = [
  "ofl/anton/Anton-Regular.ttf",
  "ofl/bangers/Bangers-Regular.ttf",
  "ofl/montserrat/Montserrat[wght].ttf",
  "ofl/poppins/Poppins-ExtraBold.ttf",
  "apache/permanentmarker/PermanentMarker-Regular.ttf",
  "ofl/bebasneue/BebasNeue-Regular.ttf",
  "ofl/oswald/Oswald[wght].ttf",
  "ofl/playfairdisplay/PlayfairDisplay[wght].ttf",
  "ofl/pacifico/Pacifico-Regular.ttf",
  "ofl/lobster/Lobster-Regular.ttf",
  "ofl/rubikmonoone/RubikMonoOne-Regular.ttf",
  "ofl/archivoblack/ArchivoBlack-Regular.ttf",
  "apache/luckiestguy/LuckiestGuy-Regular.ttf",
  "ofl/pressstart2p/PressStart2P-Regular.ttf",
  "ofl/caveat/Caveat[wght].ttf",
  "ofl/inter/Inter[opsz,wght].ttf",
  "ofl/bricolagegrotesque/BricolageGrotesque[opsz,wdth,wght].ttf",
];

const dir = process.env.FONTS_DIR || path.join(process.cwd(), "fonts");
await mkdir(dir, { recursive: true });
let failed = 0;
for (const f of FILES) {
  const name = path.basename(f);
  const out = path.join(dir, name);
  if (await stat(out).then(() => true, () => false)) continue;
  try {
    const r = await fetch(`${BASE}/${f.split("/").map(encodeURIComponent).join("/")}`);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    await writeFile(out, Buffer.from(await r.arrayBuffer()));
    console.log("✓", name);
  } catch (e) {
    failed++;
    console.warn("✗", name, e.message);
  }
}
console.log(failed ? `Done with ${failed} missing font(s); captions fall back to a system font for those.` : "All caption fonts ready in " + dir);
