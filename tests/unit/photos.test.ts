import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { renameStoredImage, STORED_NAME_RE } from "@/lib/storage";
import { purgeCdn } from "@/lib/cdn";

const IMG = "ASSET_A-1_1759800000000_a1b2c3.jpg";
const THUMB = "ASSET_A-1_1759800000000_a1b2c3_thumb.jpg";

describe("renameStoredImage", () => {
  let dir = "";
  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "edu-photos-"));
    vi.stubEnv("UPLOAD_DIR", dir);
    await writeFile(path.join(dir, IMG), "full");
    await writeFile(path.join(dir, THUMB), "thumb");
  });
  afterEach(async () => {
    vi.unstubAllEnvs();
    await rm(dir, { recursive: true, force: true });
  });

  it("moves both files to fresh valid names and commits them", async () => {
    const commit = vi.fn(async () => {});
    expect(await renameStoredImage("A-1", { imageFileName: IMG, thumbFileName: THUMB }, commit)).toBe(true);
    const next = (commit.mock.calls[0] as unknown as [{ imageFileName: string; thumbFileName: string }])[0];
    const files = (await readdir(dir)).sort();
    expect(files).toEqual([next.imageFileName, next.thumbFileName].sort());
    expect(files.every((f) => STORED_NAME_RE.test(f))).toBe(true);
    expect(files).not.toContain(IMG);
  });

  it("puts the files back when the DB commit fails", async () => {
    await expect(
      renameStoredImage("A-1", { imageFileName: IMG, thumbFileName: THUMB }, async () => {
        throw new Error("db down");
      }),
    ).rejects.toThrow("db down");
    expect((await readdir(dir)).sort()).toEqual([IMG, THUMB].sort());
  });

  it("refuses names that did not come from storage (no traversal)", async () => {
    const commit = vi.fn(async () => {});
    expect(await renameStoredImage("A-1", { imageFileName: "../.env", thumbFileName: THUMB }, commit)).toBe(false);
    expect(commit).not.toHaveBeenCalled();
  });
});

describe("purgeCdn", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("does nothing without Cloudflare credentials", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    vi.stubEnv("CLOUDFLARE_ZONE_ID", "");
    await purgeCdn(["/api/files/x.jpg"]);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("purges absolute URLs in batches of 30 and never throws", async () => {
    const fetch = vi.fn(async () => new Response("{}", { status: 500 }));
    vi.stubGlobal("fetch", fetch);
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("CLOUDFLARE_ZONE_ID", "0123456789abcdef0123456789abcdef");
    vi.stubEnv("CLOUDFLARE_API_TOKEN", "test-token");
    vi.stubEnv("BASE_URL", "https://edu.example/");
    await purgeCdn(Array.from({ length: 31 }, (_, i) => `/api/files/${i}.jpg`));
    expect(fetch).toHaveBeenCalledTimes(2);
    const body = JSON.parse((fetch.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(body.files).toHaveLength(30);
    expect(body.files[0]).toBe("https://edu.example/api/files/0.jpg");
  });
});
