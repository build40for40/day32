import { env, exports } from "cloudflare:workers";
import { TOOL_NAMES } from "@day32/instructions";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { brainFor } from "./brain";
import { BASE_PATH } from "./http";
import { api, callMcp, fakeUser, MCP_ORIGIN, mockWorkos, signInToMcp, signToken, type WorkosMock } from "./testing";

let workos: WorkosMock;
beforeEach(() => {
  workos = mockWorkos();
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("sign-in", () => {
  it("answers 404 outside its own path, before checking anything", async () => {
    const response = await api("/../../elsewhere", { sub: null });
    expect(response.status).toBe(404);
  });

  it("needs a valid WorkOS token for /me", async () => {
    const response = await api("/me", { sub: null });
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "sign_in_required" });
    expect(response.headers.get("WWW-Authenticate")).toBe('Bearer realm="day32"');
  });

  it("rejects an expired token", async () => {
    const expired = await signToken({ expiresAt: Math.floor(Date.now() / 1000) - 10 });
    const response = await exports.default.fetch(`https://build40for40.com${BASE_PATH}/me`, { headers: { Authorization: `Bearer ${expired}` } });
    expect(response.status).toBe(401);
  });

  it("answers on the MCP host's path too", async () => {
    const sub = fakeUser();
    const response = await exports.default.fetch(`${MCP_ORIGIN}${BASE_PATH}/me`, { headers: { Authorization: `Bearer ${await signToken({ sub })}` } });
    expect(await response.json()).toMatchObject({ id: sub });
  });
});

describe("/me", () => {
  it("says who's signed in, with a summary of their brain", async () => {
    const sub = fakeUser();
    const response = await api("/me", { sub });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ id: sub, summary: { today: expect.any(String), page_count: 0, pages: [], remembered: [] } });
  });

  it("answers 405 for the wrong method and 404 for a path it doesn't have", async () => {
    const wrong = await api("/me", { method: "PUT" });
    expect(wrong.status).toBe(405);
    expect(wrong.headers.get("Allow")).toBe("GET, DELETE");
    const missing = await api("/nothing");
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ error: "not_found" });
  });

  it("wipes the brain and then deletes the WorkOS user", async () => {
    const sub = fakeUser();
    const brain = brainFor(env, sub);
    await brain.remember("Fake Alice likes fake facts");
    expect((await brain.summary()).page_count).toBeGreaterThan(0);
    const response = await api("/me", { sub, method: "DELETE" });
    expect(response.status).toBe(204);
    expect(workos.deletedUsers).toEqual([sub]);
    expect(await brain.summary()).toMatchObject({ page_count: 0, remembered: [] });
  });

  it("signs MCP clients out of the brain it deletes", async () => {
    const sub = fakeUser();
    const token = await signInToMcp(sub, workos);
    expect((await api("/me", { sub, method: "DELETE" })).status).toBe(204);
    expect((await callMcp(token, "tools/list")).status).toBe(401);
  });

  it("reports a WorkOS failure after wiping, so it's safe to retry", async () => {
    workos.deleteStatus = 500;
    const response = await api("/me", { sub: fakeUser(), method: "DELETE" });
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: "account_deletion_failed" });
  });
});

describe("MCP discovery", () => {
  const metadataUrl = `${MCP_ORIGIN}/.well-known/oauth-protected-resource/mcp`;

  it("challenges an MCP request without a token, pointing at the resource metadata", async () => {
    const response = await callMcp(null, "tools/list");
    expect(response.status).toBe(401);
    expect(response.headers.get("WWW-Authenticate")).toContain(`resource_metadata="${metadataUrl}"`);
  });

  it("shows a browser the install page at the bare host", async () => {
    const response = await exports.default.fetch(`${MCP_ORIGIN}/`, { headers: { Accept: "text/html" } });
    expect(response.status).toBe(200);
    expect(await response.text()).toContain(env.MCP_RESOURCE);
  });

  it("shows the same install page at build40for40.com/pearl/, and sends its MCP path to the MCP host", async () => {
    const page = await exports.default.fetch("https://build40for40.com/pearl/", { headers: { Accept: "text/html" } });
    expect(page.status).toBe(200);
    expect(await page.text()).toContain(env.MCP_RESOURCE);
    const bare = await exports.default.fetch("https://build40for40.com/pearl", { redirect: "manual" });
    expect(bare.status).toBe(301);
    expect(bare.headers.get("Location")).toBe("https://build40for40.com/pearl/");
    const mcp = await exports.default.fetch("https://build40for40.com/pearl/mcp", { method: "POST", redirect: "manual" });
    expect(mcp.status).toBe(301);
    expect(mcp.headers.get("Location")).toBe(env.MCP_RESOURCE);
  });

  it("answers MCP calls sent to the bare host", async () => {
    const headers = { Host: new URL(MCP_ORIGIN).host, "Content-Type": "application/json", Accept: "application/json, text/event-stream" };
    const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} });
    const refused = await exports.default.fetch(`${MCP_ORIGIN}/`, { method: "POST", headers, body });
    expect(refused.status).toBe(401);
    expect(refused.headers.get("WWW-Authenticate")).toContain(`resource_metadata="${metadataUrl}"`);
    const token = await signInToMcp(fakeUser(), mockWorkos());
    const listed = await exports.default.fetch(`${MCP_ORIGIN}/`, { method: "POST", headers: { ...headers, Authorization: `Bearer ${token}` }, body });
    expect(listed.status).toBe(200);
    expect(await listed.text()).toContain(TOOL_NAMES.open);
  });

  it("serves the resource metadata under the resource's path and at the root", async () => {
    const atPath = await exports.default.fetch(metadataUrl);
    const atRoot = await exports.default.fetch(`${MCP_ORIGIN}/.well-known/oauth-protected-resource`);
    const metadata = await atPath.json();
    expect(metadata).toMatchObject({ resource: env.MCP_RESOURCE, authorization_servers: [MCP_ORIGIN] });
    expect(atRoot.status).toBe(200);
    expect(await atRoot.json()).toEqual(metadata);
  });

  it("advertises sign-in with both client metadata documents and dynamic registration", async () => {
    const response = await exports.default.fetch(`${MCP_ORIGIN}/.well-known/oauth-authorization-server`);
    expect(await response.json()).toMatchObject({
      issuer: MCP_ORIGIN,
      authorization_endpoint: `${MCP_ORIGIN}/authorize`,
      token_endpoint: `${MCP_ORIGIN}/token`,
      registration_endpoint: `${MCP_ORIGIN}/register`,
      client_id_metadata_document_supported: true,
      code_challenge_methods_supported: ["S256"],
    });
  });

  it("keeps the REST API on WorkOS tokens, so an MCP token doesn't open it", async () => {
    const token = await signInToMcp(fakeUser(), workos);
    const response = await exports.default.fetch(`https://build40for40.com${BASE_PATH}/me`, { headers: { Authorization: `Bearer ${token}` } });
    expect(response.status).toBe(401);
  });
});
