import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

/**
 * Fetches a public URL from the server with guards against SSRF: only http(s),
 * no private or loopback addresses (checked on every redirect hop), a timeout,
 * and a size cap.
 */
export class FetchError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

function privateV4(ip: string): boolean {
  const [a, b] = ip.split(".").map(Number);
  return (
    a === 0 || a === 10 || a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224
  );
}

function privateIp(ip: string): boolean {
  if (isIP(ip) === 4) return privateV4(ip);
  const v = ip.toLowerCase();
  if (v.startsWith("::ffff:")) return privateV4(v.slice(7));
  return v === "::" || v === "::1" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80") || v.startsWith("ff");
}

async function assertPublic(u: URL) {
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new FetchError(400, "Only http and https links are supported.");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) throw new FetchError(400, "That address isn't public.");
  const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true }).catch(() => []);
  if (!addrs.length) throw new FetchError(400, "That website couldn't be found.");
  if (addrs.some((a) => privateIp(a.address))) throw new FetchError(400, "That address isn't public.");
}

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0 Safari/537.36";

export async function safeFetch(
  input: string,
  opts: { accept: string; maxBytes: number; timeoutMs?: number },
): Promise<{ res: Response; body: Uint8Array; finalUrl: string }> {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new FetchError(400, "That doesn't look like a link.");
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 10000);
  try {
    let res: Response | null = null;
    for (let hop = 0; hop < 5; hop++) {
      await assertPublic(url);
      res = await fetch(url, {
        redirect: "manual",
        signal: ctrl.signal,
        headers: { "user-agent": UA, accept: opts.accept, "accept-language": "en-GB,en;q=0.9" },
      });
      const loc = res.headers.get("location");
      if (res.status >= 300 && res.status < 400 && loc) {
        url = new URL(loc, url);
        continue;
      }
      break;
    }
    if (!res) throw new FetchError(502, "No response from the store.");
    if (res.status >= 300 && res.status < 400) throw new FetchError(502, "The store redirected too many times.");
    if (!res.ok) throw new FetchError(502, `The store answered with ${res.status}. It may block automated requests.`);
    const declared = Number(res.headers.get("content-length") || 0);
    if (declared > opts.maxBytes) throw new FetchError(413, "That file is too large.");
    const reader = res.body?.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    if (reader) {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > opts.maxBytes) {
          await reader.cancel();
          break; // keep what we have; product data is usually near the top
        }
        chunks.push(value);
      }
    }
    const body = new Uint8Array(size > opts.maxBytes ? opts.maxBytes : size);
    let off = 0;
    for (const c of chunks) {
      const take = Math.min(c.byteLength, body.byteLength - off);
      body.set(c.subarray(0, take), off);
      off += take;
    }
    return { res, body, finalUrl: url.toString() };
  } catch (e) {
    if (e instanceof FetchError) throw e;
    if ((e as Error).name === "AbortError") throw new FetchError(504, "The store took too long to respond.");
    throw new FetchError(502, "Couldn't reach that store.");
  } finally {
    clearTimeout(timer);
  }
}
