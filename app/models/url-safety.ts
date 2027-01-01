import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

const BLOCKED_HOST_SUFFIXES = [
  ".localhost",
  ".local",
  ".internal",
  ".home.arpa",
];

/**
 * True for addresses that must never be fetched from the server (loopback,
 * link-local/metadata, RFC1918, carrier-grade NAT, multicast and documentation
 * ranges). Supplier feed URLs are merchant-controlled, so treating them as
 * untrusted protects the hosting network and cloud metadata endpoints.
 */
export function isPrivateAddress(address: string): boolean {
  const value = address.trim().toLowerCase().replace(/^\[|\]$/g, "");
  const family = isIP(value);
  if (family === 4) return isPrivateIpv4(value);
  if (family === 6) return isPrivateIpv6(value);
  return false;
}

function isPrivateIpv4(address: string): boolean {
  const parts = address.split(".").map((part) => Number(part));
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
    return true;
  }
  const [a, b, c] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10
  if (a === 127) return true; // loopback
  if (a === 169 && b === 254) return true; // link-local + cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 0 && c === 0) return true;
  if (a === 192 && b === 168) return true; // private
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmarking
  if (a === 198 && b === 51 && c === 100) return true;
  if (a === 203 && b === 0 && c === 113) return true;
  if (a >= 224) return true; // multicast and reserved
  return false;
}

function isPrivateIpv6(address: string): boolean {
  const value = address.split("%")[0]?.toLowerCase() ?? "";
  if (value === "::" || value === "::1") return true;
  if (value.startsWith("::ffff:")) {
    const mapped = value.slice("::ffff:".length);
    if (isIP(mapped) === 4) return isPrivateIpv4(mapped);
    // IPv4-mapped addresses can be represented as hex pairs (e.g. ::ffff:7f00:1).
    const match = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(mapped);
    if (match) {
      const hi = parseInt(match[1] ?? "0", 16);
      const lo = parseInt(match[2] ?? "0", 16);
      return isPrivateIpv4(
        `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`,
      );
    }
  }
  if (value.startsWith("fc") || value.startsWith("fd")) return true; // unique local fc00::/7
  if (value.startsWith("fe8") || value.startsWith("fe9") || value.startsWith("fea") || value.startsWith("feb")) {
    return true; // link-local fe80::/10
  }
  if (value.startsWith("ff")) return true; // multicast
  if (value.startsWith("2001:db8:")) return true; // documentation
  if (value.startsWith("64:ff9b:")) return true; // NAT64
  return false;
}

export async function validatePublicFeedUrl(
  raw: string,
  options?: { lookupAddresses?: (hostname: string) => Promise<string[]> },
): Promise<{ url?: URL; error?: string }> {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return { error: "Feed URL is not a valid URL." };
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { error: "Feed URL must start with http:// or https://." };
  }
  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!hostname) return { error: "Feed URL is missing a hostname." };
  if (
    hostname === "localhost" ||
    BLOCKED_HOST_SUFFIXES.some((suffix) => hostname.endsWith(suffix))
  ) {
    return { error: "Feed URL points to a private or local hostname, which is not allowed." };
  }

  const directIp = isIP(hostname) > 0;
  if (directIp && isPrivateAddress(hostname)) {
    return { error: "Feed URL points to a private or local IP address, which is not allowed." };
  }

  if (!directIp) {
    try {
      const addresses = options?.lookupAddresses
        ? await options.lookupAddresses(hostname)
        : (await lookup(hostname, { all: true, verbatim: true })).map((entry) => entry.address);
      if (addresses.length === 0) {
        return { error: "Feed hostname could not be resolved." };
      }
      if (addresses.some((address) => isPrivateAddress(address))) {
        return {
          error:
            "Feed hostname resolves to a private or local address, which is not allowed.",
        };
      }
    } catch {
      return { error: "Feed hostname could not be resolved." };
    }
  }

  return { url: parsed };
}
