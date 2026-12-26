// Minimal streaming ustar writer/reader for backup archives (lib/backup.ts).
//
// Only plain files with short relative names are written or accepted: no
// directories, links, devices or absolute/".." paths, so reading an archive
// someone uploaded can never create anything but the entries the caller asks
// for. Archives are standard tar — `tar -tzf backup.tar.gz` lists them.

const BLOCK = 512;
const CHUNK = 64 * 1024;
const ZERO = Buffer.alloc(BLOCK);

export interface TarSource {
  name: string;
  size: number;
  mtime?: Date;
  /** Must yield exactly `size` bytes. */
  body: () => AsyncIterable<Uint8Array> | Iterable<Uint8Array>;
}

export class TarFormatError extends Error {}

// Names are ASCII, relative, and fit the 100-byte ustar name field.
export const TAR_NAME_RE = /^[A-Za-z0-9._-]+(\/[A-Za-z0-9._-]+)*$/;

function checkName(name: string) {
  if (!TAR_NAME_RE.test(name) || name.length > 99 || name.split("/").some((p) => p === "." || p === ".."))
    throw new TarFormatError(`invalid entry name: ${name}`);
}

function octal(n: number, width: number): string {
  return n.toString(8).padStart(width - 1, "0") + "\0";
}

function header(name: string, size: number, mtime: Date): Buffer {
  checkName(name);
  if (!Number.isSafeInteger(size) || size < 0 || size > 0o77777777777) throw new TarFormatError(`invalid size for ${name}`);
  const h = Buffer.alloc(BLOCK);
  h.write(name, 0, 100, "ascii");
  h.write(octal(0o644, 8), 100, "ascii");
  h.write(octal(0, 8), 108, "ascii");
  h.write(octal(0, 8), 116, "ascii");
  h.write(octal(size, 12), 124, "ascii");
  h.write(octal(Math.floor(mtime.getTime() / 1000), 12), 136, "ascii");
  h.write("        ", 148, "ascii"); // checksum placeholder
  h.write("0", 156, "ascii"); // regular file
  h.write("ustar\0", 257, "ascii");
  h.write("00", 263, "ascii");
  let sum = 0;
  for (const b of h) sum += b;
  h.write(octal(sum, 7) + " ", 148, "ascii");
  return h;
}

/** Tar stream (uncompressed) of `entries`, in order. */
export async function* writeTar(entries: AsyncIterable<TarSource> | Iterable<TarSource>): AsyncGenerator<Buffer> {
  for await (const e of entries) {
    yield header(e.name, e.size, e.mtime ?? new Date());
    let written = 0;
    for await (const chunk of e.body()) {
      written += chunk.length;
      if (written > e.size) throw new TarFormatError(`${e.name} grew while being archived`);
      yield Buffer.from(chunk.buffer, chunk.byteOffset, chunk.length);
    }
    if (written !== e.size) throw new TarFormatError(`${e.name} changed size while being archived`);
    const pad = (BLOCK - (e.size % BLOCK)) % BLOCK;
    if (pad) yield ZERO.subarray(0, pad);
  }
  yield Buffer.alloc(BLOCK * 2);
}

/** Pulls exact byte counts out of a chunked stream. */
class ByteReader {
  private buf: Buffer = Buffer.alloc(0);
  private done = false;
  private readonly it: AsyncIterator<Uint8Array>;

  constructor(src: AsyncIterable<Uint8Array>) {
    this.it = src[Symbol.asyncIterator]();
  }

  /** Up to `max` bytes (at least 1) or null at end of stream. */
  async some(max: number): Promise<Buffer | null> {
    while (!this.buf.length && !this.done) {
      const r = await this.it.next();
      if (r.done) this.done = true;
      else this.buf = Buffer.from(r.value.buffer, r.value.byteOffset, r.value.length);
    }
    if (!this.buf.length) return null;
    const out = this.buf.subarray(0, max);
    this.buf = this.buf.subarray(out.length);
    return out;
  }

  async exact(n: number): Promise<Buffer | null> {
    const parts: Buffer[] = [];
    let got = 0;
    while (got < n) {
      const c = await this.some(n - got);
      if (!c) {
        if (got === 0) return null;
        throw new TarFormatError("unexpected end of archive");
      }
      parts.push(c);
      got += c.length;
    }
    return parts.length === 1 ? parts[0] : Buffer.concat(parts, n);
  }
}

export interface TarEntry {
  name: string;
  size: number;
  /** Must be fully consumed (or skipped by moving on) before the next entry. */
  body: AsyncGenerator<Buffer>;
}

function parseOctal(b: Buffer): number {
  const s = b.toString("ascii").replace(/\0[\s\S]*$/, "").trim();
  if (!/^[0-7]*$/.test(s)) throw new TarFormatError("corrupt tar header");
  return s ? parseInt(s, 8) : 0;
}

/**
 * Entries of an uncompressed tar stream, in order. Anything other than a
 * plain file with a safe name is rejected (TarFormatError).
 */
export async function* readTar(src: AsyncIterable<Uint8Array>): AsyncGenerator<TarEntry> {
  const r = new ByteReader(src);
  for (;;) {
    const h = await r.exact(BLOCK);
    if (!h || h.every((b) => b === 0)) return;
    let sum = 0;
    for (let i = 0; i < BLOCK; i++) sum += i >= 148 && i < 156 ? 32 : h[i];
    if (sum !== parseOctal(h.subarray(148, 156))) throw new TarFormatError("corrupt tar header (checksum)");
    const type = String.fromCharCode(h[156]);
    if (type !== "0" && type !== "\0") throw new TarFormatError("archive contains something other than plain files");
    const prefix = h.subarray(345, 500).toString("ascii").replace(/\0[\s\S]*$/, "");
    const base = h.subarray(0, 100).toString("ascii").replace(/\0[\s\S]*$/, "");
    const name = prefix ? `${prefix}/${base}` : base;
    checkName(name);
    const size = parseOctal(h.subarray(124, 136));

    let left = size;
    const body = (async function* () {
      while (left > 0) {
        const c = await r.some(Math.min(left, CHUNK));
        if (!c) throw new TarFormatError("unexpected end of archive");
        left -= c.length;
        yield c;
      }
    })();
    yield { name, size, body };
    // Drain whatever the consumer left unread, then the block padding.
    while (left > 0) {
      const c = await r.some(Math.min(left, CHUNK));
      if (!c) throw new TarFormatError("unexpected end of archive");
      left -= c.length;
    }
    const pad = (BLOCK - (size % BLOCK)) % BLOCK;
    if (pad && !(await r.exact(pad))) throw new TarFormatError("unexpected end of archive");
  }
}

/** Collect an entry body (small entries only — e.g. the manifest). */
export async function readAll(body: AsyncIterable<Buffer>, max: number): Promise<Buffer> {
  const parts: Buffer[] = [];
  let n = 0;
  for await (const c of body) {
    n += c.length;
    if (n > max) throw new TarFormatError("entry too large");
    parts.push(c);
  }
  return Buffer.concat(parts, n);
}

/** Split a byte stream into lines (NDJSON). */
export async function* lines(body: AsyncIterable<Buffer>, maxLine = 4 * 1024 * 1024): AsyncGenerator<string> {
  let rest = "";
  const dec = new TextDecoder("utf-8", { fatal: true });
  for await (const c of body) {
    const parts = (rest + dec.decode(c, { stream: true })).split("\n");
    rest = parts.pop()!;
    for (const line of parts) if (line) yield line;
    if (rest.length > maxLine) throw new TarFormatError("line too long");
  }
  rest += dec.decode();
  if (rest) yield rest;
}
