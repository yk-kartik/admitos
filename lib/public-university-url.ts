import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

type ResolveAddresses = (hostname: string) => Promise<string[]>;
type Fetcher = (url: URL, init: RequestInit) => Promise<Response>;

const resolveAddresses: ResolveAddresses = async (hostname) =>
  (await lookup(hostname, { all: true, verbatim: true })).map(({ address }) => address);

function isPublicIpv4(address: string): boolean {
  const octets = address.split(".").map(Number);
  if (octets.length !== 4 || octets.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return false;
  const [a, b, c] = octets;
  return !(
    a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b! >= 64 && b! <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b! >= 16 && b! <= 31) ||
    (a === 192 && b === 0 && (c === 0 || c === 2 || c === 88)) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100)) ) ||
    (a === 203 && b === 0 && c === 113)
  );
}

function ipv6Groups(address: string): number[] | null {
  let value = address.toLowerCase().split("%")[0] ?? "";
  const mappedIpv4 = /::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(value);
  if (mappedIpv4) {
    const octets = mappedIpv4[1].split(".").map(Number);
    if (octets.length !== 4 || octets.some((part) => part > 255)) return null;
    value = value.slice(0, -mappedIpv4[1].length) +
      ((octets[0] << 8) | octets[1]).toString(16) + ":" +
      ((octets[2] << 8) | octets[3]).toString(16);
  }
  if (value.includes(".")) return null;
  const halves = value.split("::");
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(":") : [];
  const right = halves[1] ? halves[1].split(":") : [];
  const missing = 8 - left.length - right.length;
  if ((halves.length === 1 && missing !== 0) || (halves.length === 2 && missing < 1)) return null;
  const groups = [...left, ...Array(Math.max(0, missing)).fill("0"), ...right].map((part) => {
    if (!/^[\da-f]{1,4}$/.test(part)) return -1;
    return parseInt(part, 16);
  });
  return groups.length === 8 && groups.every((group) => group >= 0) ? groups : null;
}

export function isPublicIpAddress(address: string): boolean {
  const kind = isIP(address);
  if (kind === 4) return isPublicIpv4(address);
  if (kind !== 6) return false;
  const groups = ipv6Groups(address);
  if (!groups) return false;
  const first = groups[0] ?? 0;
  const second = groups[1] ?? 0;
  const allZero = groups.every((group) => group === 0);
  const loopback = allZero || (groups.slice(0, 7).every((group) => group === 0) && groups[7] === 1);
  const globalUnicast = first >= 0x2000 && first <= 0x3fff;
  const uniqueLocal = (first & 0xfe00) === 0xfc00;
  const linkLocal = (first & 0xffc0) === 0xfe80;
  const multicast = (first & 0xff00) === 0xff00;
  const documentation = first === 0x2001 && second === 0x0db8;
  const specialUse = first === 0x2001 && second <= 0x01ff;
  const documentationPrefix = first === 0x3fff;
  return globalUnicast && !loopback && !uniqueLocal && !linkLocal && !multicast &&
    !documentation && !specialUse && !documentationPrefix;
}

export async function validateUniversityUrl(
  input: string | URL,
  rootHost: string,
  resolve: ResolveAddresses = resolveAddresses,
): Promise<URL> {
  const url = new URL(input);
  const hostname = url.hostname.toLowerCase().replace(/^www\./, "");
  const root = rootHost.toLowerCase().replace(/^www\./, "");
  if (
    url.protocol !== "https:" ||
    (url.port !== "" && url.port !== "443") ||
    url.username || url.password ||
    isIP(hostname) !== 0 ||
    !(hostname === root || hostname.endsWith("." + root))
  ) throw new Error("University URL is outside the permitted HTTPS host.");
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const addresses = await Promise.race([
    resolve(url.hostname),
    new Promise<never>((_, reject) => {
      timeout = setTimeout(() => reject(new Error("University hostname resolution timed out.")), 3000);
    }),
  ]).finally(() => {
    if (timeout) clearTimeout(timeout);
  });
  if (!addresses.length || addresses.some((address) => !isPublicIpAddress(address))) {
    throw new Error("University URL resolved to a non-public IP address.");
  }
  return url;
}

export async function fetchUniversityUrl(
  input: string | URL,
  rootHost: string,
  init: RequestInit,
  maxRedirects = 3,
  fetcher: Fetcher = fetch,
  resolve: ResolveAddresses = resolveAddresses,
): Promise<{ response: Response; finalUrl: URL }> {
  let current = await validateUniversityUrl(input, rootHost, resolve);
  for (let redirects = 0; ; redirects += 1) {
    const response = await fetcher(current, { ...init, redirect: "manual" });
    if (![301, 302, 303, 307, 308].includes(response.status)) return { response, finalUrl: current };
    const location = response.headers.get("location");
    await response.body?.cancel();
    if (!location || redirects >= maxRedirects) throw new Error("University page exceeded the redirect limit.");
    current = await validateUniversityUrl(new URL(location, current), rootHost, resolve);
  }
}
