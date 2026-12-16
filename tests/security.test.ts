import { describe, expect, it } from "vitest";
import { BlockedUrlError, assertPublicUrl, isPrivateIp } from "@/server/netguard";
import { decrypt, encrypt, seal, unseal, verifySig, sign } from "@/server/social/crypto";
import { safeEqual } from "@/server/auth";
import { bestWindow, panForFocus } from "@/server/reframe-math";
import { hit } from "@/server/ratelimit";

describe("isPrivateIp", () => {
  it.each(["127.0.0.1", "10.1.2.3", "192.168.1.1", "172.16.0.1", "169.254.169.254", "0.0.0.0", "::1", "fe80::1", "fc00::1", "::ffff:127.0.0.1", "::ffff:10.0.0.1", "100.64.0.1"])("blocks %s", (ip) => expect(isPrivateIp(ip)).toBe(true));
  it.each(["8.8.8.8", "1.1.1.1", "93.184.216.34", "2606:4700:4700::1111"])("allows %s", (ip) => expect(isPrivateIp(ip)).toBe(false));
});

describe("assertPublicUrl", () => {
  it.each(["http://127.0.0.1/x", "http://169.254.169.254/latest/meta-data", "http://[::1]/", "http://10.0.0.5:8080/v.mp4", "ftp://example.com/x", "file:///etc/passwd", "http://1.2.3.4:22/"])("rejects %s", async (u) => {
    await expect(assertPublicUrl(u)).rejects.toBeInstanceOf(BlockedUrlError);
  });
  it("accepts a public IP literal", async () => {
    await expect(assertPublicUrl("https://8.8.8.8/video.mp4")).resolves.toBeInstanceOf(URL);
  });
});

describe("token crypto", () => {
  it("round-trips and uses a fresh IV each time", () => {
    const a = encrypt("secret-token");
    expect(a).not.toContain("secret-token");
    expect(decrypt(a)).toBe("secret-token");
    expect(encrypt("secret-token")).not.toBe(a);
  });
  it("detects tampering", () => {
    const a = encrypt("x").split(".");
    a[3] = Buffer.from("zzzz").toString("base64url");
    expect(() => decrypt(a.join("."))).toThrow();
  });
  it("seal/unseal rejects forged and expired values", () => {
    expect(unseal<{ a: number }>(seal({ a: 1 }, 60))?.a).toBe(1);
    expect(unseal(seal({ a: 1 }, -5))).toBeNull();
    const [b, s] = seal({ a: 1 }, 60).split(".");
    expect(unseal(`${b}x.${s}`)).toBeNull();
    expect(unseal(undefined)).toBeNull();
  });
  it("signatures verify only for the same payload", () => {
    expect(verifySig("p", sign("p"))).toBe(true);
    expect(verifySig("q", sign("p"))).toBe(false);
  });
});

describe("safeEqual", () => {
  it("compares in constant-time style and handles length mismatch", () => {
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(safeEqual("abc", "abcd")).toBe(false);
  });
});

describe("rate limiter (memory fallback)", () => {
  it("counts hits inside one window", async () => {
    const k = `t-${Math.random()}`;
    const a = await hit(k, 60), b = await hit(k, 60), c = await hit(k, 60);
    expect([a, b, c].every((n, i) => n >= 1 && (i === 0 || n >= [a, b, c][i - 1]))).toBe(true);
    expect(c).toBeGreaterThanOrEqual(a);
  }, 10_000);
});

describe("auto-centre maths", () => {
  it("pan 0 for a centred subject, towards the edge for an off-centre one", () => {
    expect(panForFocus(0.5, 16 / 9, "9:16", "none")).toBe(0);
    expect(panForFocus(0.9, 16 / 9, "9:16", "none")).toBeLessThan(-50); // subject on the right → slide video left (negative pan)
    expect(panForFocus(0.1, 16 / 9, "9:16", "none")).toBeGreaterThan(50);
    expect(panForFocus(0.5, 9 / 16, "9:16", "none")).toBe(0); // already portrait: nothing to do
  });
  it("finds activity on one side of the frame", () => {
    const W = 96, H = 54;
    const frames = Array.from({ length: 12 }, (_, t) => {
      const f = Buffer.alloc(W * H, 20);
      for (let y = 0; y < H; y++) for (let x = 72; x < 84; x++) f[y * W + x] = t % 2 ? 230 : 40; // flicker at ~0.81
      return f;
    });
    const r = bestWindow(frames, 0.32);
    expect(r.fx).toBeGreaterThan(0.65);
    expect(r.confidence).toBeGreaterThan(1.3);
  });
  it("does nothing when the window already covers the frame", () => {
    expect(bestWindow([], 1).fx).toBe(0.5);
  });
});
