import { createWriteStream } from "node:fs";
import { rm } from "node:fs/promises";
import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";

/**
 * Outbound-request guard. Everything the server fetches on behalf of a pasted link goes through here,
 * so a link can't be used to reach localhost, your LAN, or cloud metadata endpoints (SSRF).
 * Set ALLOW_PRIVATE_URLS=1 to switch it off (e.g. you deliberately host videos on your own NAS).
 */
export class BlockedUrlError extends Error {}

const allowPrivate = () => process.env.ALLOW_PRIVATE_URLS === "1";
const ALLOWED_PORTS = new Set([80, 443, 8080, 8443]);

function v4Private(a: number, b: number, c: number): boolean {
  return (
    a === 0 || a === 10 || a === 127 || a >= 224 || // this-net, private, loopback, multicast/reserved/broadcast
    (a === 100 && b >= 64 && b <= 127) || // CGNAT
    (a === 169 && b === 254) || // link-local + cloud metadata
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0 && c === 0) ||
    (a === 192 && b === 0 && c === 2) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113)
  );
}

function v6bytes(input: string): number[] | null {
  let ip = input.split("%")[0];
  const dotted = ip.match(/^(.*:)(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (dotted) {
    const [, head, a, b, c, d] = dotted;
    ip = `${head}${((+a << 8) | +b).toString(16)}:${((+c << 8) | +d).toString(16)}`;
  }
  const halves = ip.split("::");
  if (halves.length > 2) return null;
  const parse = (s: string) => (s ? s.split(":") : []);
  const head = parse(halves[0]);
  const tail = halves.length === 2 ? parse(halves[1]) : [];
  const missing = 8 - head.length - tail.length;
  if (halves.length === 1 ? head.length !== 8 : missing < 0) return null;
  const groups = [...head, ...Array(halves.length === 2 ? missing : 0).fill("0"), ...tail];
  const out: number[] = [];
  for (const g of groups) {
    const n = parseInt(g, 16);
    if (!/^[0-9a-f]{1,4}$/i.test(g) || Number.isNaN(n)) return null;
    out.push(n >> 8, n & 255);
  }
  return out;
}

/** true for loopback, private, link-local, CGNAT, multicast, reserved… and for IPv6 forms that embed one of those. */
export function isPrivateIp(ip: string): boolean {
  const kind = net.isIP(ip);
  if (kind === 4) {
    const [a, b, c] = ip.split(".").map(Number);
    return v4Private(a, b, c);
  }
  if (kind === 6) {
    const x = v6bytes(ip);
    if (!x) return true; // unparsable → refuse
    const zero = (from: number, to: number) => x.slice(from, to).every((n) => n === 0);
    if (zero(0, 12)) return true; // ::, ::1 and IPv4-compatible
    if (zero(0, 10) && x[10] === 255 && x[11] === 255) return v4Private(x[12], x[13], x[14]); // ::ffff:a.b.c.d
    if (x[0] === 0 && x[1] === 0x64 && x[2] === 0xff && x[3] === 0x9b && zero(4, 12)) return v4Private(x[12], x[13], x[14]); // NAT64
    if (x[0] === 0x20 && x[1] === 0x02) return v4Private(x[2], x[3], x[4]); // 6to4
    if (x[0] === 0x20 && x[1] === 0x01 && (x[2] === 0 || (x[2] === 0x0d && x[3] === 0xb8))) return true; // teredo, documentation
    if ((x[0] & 0xfe) === 0xfc) return true; // unique local
    if (x[0] === 0xfe && (x[1] & 0xc0) === 0x80) return true; // link-local
    if (x[0] === 0xff) return true; // multicast
    return false;
  }
  return true;
}

type Addr = { address: string; family: 4 | 6 };

/** Resolve a hostname and refuse if any answer is a private address. */
export async function resolvePublic(host: string): Promise<Addr[]> {
  const bare = host.replace(/^\[|\]$/g, "");
  const lit = net.isIP(bare);
  if (lit) {
    if (!allowPrivate() && isPrivateIp(bare)) throw new BlockedUrlError("That address points to a private network, so it can't be used.");
    return [{ address: bare, family: lit as 4 | 6 }];
  }
  const answers = (await dns.promises.lookup(bare, { all: true, verbatim: true }).catch(() => [])) as Addr[];
  if (!answers.length) throw new BlockedUrlError("Couldn't resolve that link's host name.");
  if (!allowPrivate() && answers.some((a) => isPrivateIp(a.address))) {
    throw new BlockedUrlError("That link points to a private network, so it can't be used.");
  }
  return answers;
}

/** Validate scheme, credentials, port and DNS. Returns the parsed URL. */
export async function assertPublicUrl(raw: string): Promise<URL> {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new BlockedUrlError("That doesn't look like a valid link.");
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new BlockedUrlError("Only http(s) links are supported.");
  if (allowPrivate()) return u;
  if (u.username || u.password) throw new BlockedUrlError("Links with embedded credentials aren't supported.");
  const port = u.port ? Number(u.port) : u.protocol === "https:" ? 443 : 80;
  if (!ALLOWED_PORTS.has(port)) throw new BlockedUrlError("Links on unusual ports aren't supported.");
  await resolvePublic(u.hostname);
  return u;
}

/** DNS lookup used at connect time, so a host that flips to a private IP between check and connect is still refused. */
function guardedLookup(hostname: string, options: dns.LookupOptions, cb: (...a: unknown[]) => void) {
  dns.lookup(hostname, { ...options, all: true }, (err, addrs) => {
    if (err) return cb(err);
    const list = addrs as dns.LookupAddress[];
    if (!allowPrivate() && list.some((a) => isPrivateIp(a.address))) return cb(new BlockedUrlError("Blocked: private address."));
    if (options.all) return cb(null, list);
    cb(null, list[0].address, list[0].family);
  });
}

type SafeOpts = { headers?: Record<string, string>; timeoutMs?: number; maxRedirects?: number };

/** GET with manual, validated redirects. The returned stream is unconsumed; the caller must read or destroy it. */
export async function safeGet(url: string, opts: SafeOpts = {}): Promise<{ res: http.IncomingMessage; url: string }> {
  let current = url;
  for (let hop = 0; hop <= (opts.maxRedirects ?? 5); hop++) {
    const u = await assertPublicUrl(current);
    const lib = u.protocol === "https:" ? https : http;
    const res = await new Promise<http.IncomingMessage>((resolve, reject) => {
      const req = lib.get(u, { headers: opts.headers, lookup: guardedLookup as never, timeout: opts.timeoutMs ?? 10_000, agent: false }, resolve);
      req.on("timeout", () => req.destroy(new Error("The remote server took too long to respond.")));
      req.on("error", reject);
    });
    const loc = res.headers.location;
    if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && loc) {
      res.resume();
      current = new URL(loc, u).toString();
      continue;
    }
    return { res, url: current };
  }
  throw new BlockedUrlError("Too many redirects.");
}

/** Fetch a page as text (size-capped). Never throws on HTTP errors; `ok` tells you. */
export async function safeText(url: string, opts: SafeOpts & { maxBytes?: number } = {}): Promise<{ ok: boolean; status: number; text: string }> {
  const { res } = await safeGet(url, opts);
  const max = opts.maxBytes ?? 2_000_000;
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of res) {
    size += (c as Buffer).length;
    chunks.push(c as Buffer);
    if (size > max) {
      res.destroy();
      break;
    }
  }
  const status = res.statusCode ?? 0;
  return { ok: status >= 200 && status < 300, status, text: Buffer.concat(chunks).toString("utf8").slice(0, max) };
}

/** Stream a remote file to disk with a hard size cap. Removes the partial file on any failure. */
export async function downloadFile(url: string, dest: string, opts: SafeOpts & { maxBytes: number }): Promise<void> {
  const { res } = await safeGet(url, { ...opts, timeoutMs: opts.timeoutMs ?? 30_000 });
  try {
    if (!res.statusCode || res.statusCode >= 300) throw new Error(`The server answered HTTP ${res.statusCode}.`);
    const len = Number(res.headers["content-length"]);
    if (len > opts.maxBytes) throw new Error("That file is larger than the allowed download size.");
    let size = 0;
    const cap = new Transform({
      transform(chunk: Buffer, _enc, cb) {
        size += chunk.length;
        if (size > opts.maxBytes) cb(new Error("That file is larger than the allowed download size."));
        else cb(null, chunk);
      },
    });
    await pipeline(res, cap, createWriteStream(dest));
  } catch (e) {
    res.destroy();
    await rm(dest, { force: true }).catch(() => {});
    throw e;
  }
}
