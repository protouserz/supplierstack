import { describe, expect, it } from "vitest";
import { isPrivateAddress, validatePublicFeedUrl } from "./url-safety";

describe("isPrivateAddress", () => {
  it("blocks loopback, metadata and private ranges", () => {
    for (const address of [
      "127.0.0.1",
      "10.1.2.3",
      "172.16.0.5",
      "192.168.1.10",
      "169.254.169.254",
      "100.64.1.1",
      "0.0.0.0",
      "::1",
      "fe80::1",
      "fd00::1",
      "::ffff:127.0.0.1",
      "::ffff:7f00:1",
    ]) {
      expect(isPrivateAddress(address), address).toBe(true);
    }
  });

  it("allows public addresses", () => {
    for (const address of ["8.8.8.8", "93.184.216.34", "2606:4700:4700::1111"]) {
      expect(isPrivateAddress(address), address).toBe(false);
    }
  });
});

describe("validatePublicFeedUrl", () => {
  it("rejects non-http protocols and local hostnames", async () => {
    expect((await validatePublicFeedUrl("file:///etc/passwd")).error).toMatch(/http/i);
    expect((await validatePublicFeedUrl("http://localhost/feed.csv")).error).toMatch(/private|local/i);
    expect((await validatePublicFeedUrl("http://metadata.google.internal/")).error).toMatch(/private|local/i);
  });

  it("rejects hostnames resolving to private addresses", async () => {
    const result = await validatePublicFeedUrl("https://feeds.example.com/catalog.csv", {
      lookupAddresses: async () => ["10.0.0.5"],
    });
    expect(result.error).toMatch(/private|local/i);
  });

  it("accepts public feed URLs", async () => {
    const result = await validatePublicFeedUrl("https://feeds.example.com/catalog.csv", {
      lookupAddresses: async () => ["93.184.216.34"],
    });
    expect(result.error).toBeUndefined();
    expect(result.url?.hostname).toBe("feeds.example.com");
  });
});
