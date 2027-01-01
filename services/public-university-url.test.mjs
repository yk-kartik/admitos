import assert from "node:assert/strict";
import test from "node:test";
import { fetchUniversityUrl, isPublicIpAddress, validateUniversityUrl } from "../lib/public-university-url.ts";

test("public IP validation rejects local, private, and link-local addresses", () => {
  for (const address of ["127.0.0.1", "10.0.0.1", "172.16.0.1", "192.168.1.1", "169.254.10.2", "::1", "fc00::1", "fe80::1"]) {
    assert.equal(isPublicIpAddress(address), false, address);
  }
  assert.equal(isPublicIpAddress("8.8.8.8"), true);
  assert.equal(isPublicIpAddress("2606:4700:4700::1111"), true);
});

test("university URL validation requires HTTPS, the official host, and public DNS", async () => {
  const resolvePublic = async () => ["8.8.8.8"];
  const resolvePrivate = async () => ["192.168.1.1"];
  await assert.rejects(validateUniversityUrl("http://www.example.edu", "example.edu", resolvePublic));
  await assert.rejects(validateUniversityUrl("https://example.edu.attacker.test", "example.edu", resolvePublic));
  await assert.rejects(validateUniversityUrl("https://example.edu", "example.edu", resolvePrivate));
  assert.equal((await validateUniversityUrl("https://www.example.edu/programmes", "example.edu", resolvePublic)).hostname, "www.example.edu");
});

test("redirects are revalidated before the next request", async () => {
  const requested = [];
  const fetcher = async (url) => {
    requested.push(url.href);
    return new Response(null, { status: 302, headers: { location: "http://127.0.0.1/private" } });
  };
  await assert.rejects(fetchUniversityUrl("https://example.edu", "example.edu", {}, 3, fetcher, async () => ["8.8.8.8"]));
  assert.equal(requested.length, 1);
});
