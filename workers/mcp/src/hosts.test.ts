import { describe, expect, it } from "vitest";
import { isInstallPage, PROTECTED_RESOURCE_METADATA, routeHost } from "./hosts";
import { BASE_PATH } from "./http";

const MCP_RESOURCE = "https://mcp.example.com/mcp";
const route = (url: string, init?: RequestInit) => routeHost(new Request(url, init), MCP_RESOURCE).url;

describe("routeHost", () => {
  it("leaves other hosts and the MCP host's other paths alone", () => {
    for (const url of [MCP_RESOURCE, `https://build40for40.com${BASE_PATH}/me`, "https://mcp.example.com/authorize", "https://build40for40.com/", `https://build40for40.com${PROTECTED_RESOURCE_METADATA}`]) {
      expect(route(url)).toBe(url);
    }
  });

  it("points the root resource metadata at the resource's own", () => {
    expect(route(`https://mcp.example.com${PROTECTED_RESOURCE_METADATA}`)).toBe(`https://mcp.example.com${PROTECTED_RESOURCE_METADATA}/mcp`);
  });

  it("sends anything but a page request at the bare host on to the MCP resource", () => {
    const routed = routeHost(new Request("https://mcp.example.com/", { method: "POST", body: "{}", headers: { Accept: "application/json, text/event-stream" } }), MCP_RESOURCE);
    expect(routed.url).toBe(MCP_RESOURCE);
    expect(routed.method).toBe("POST");
    expect(route("https://mcp.example.com/")).toBe(MCP_RESOURCE);
  });

  it("leaves a browser at the bare host on the install page", () => {
    expect(route("https://mcp.example.com/", { headers: { Accept: "text/html,application/xhtml+xml" } })).toBe("https://mcp.example.com/");
  });
});

describe("isInstallPage", () => {
  it("is the MCP host outside the REST API, and nowhere else", () => {
    const at = (url: string) => isInstallPage(new URL(url), MCP_RESOURCE);
    expect(at("https://mcp.example.com/")).toBe(true);
    expect(at("https://mcp.example.com/favicon.ico")).toBe(true);
    expect(at(`https://mcp.example.com${BASE_PATH}`)).toBe(false);
    expect(at(`https://mcp.example.com${BASE_PATH}/me`)).toBe(false);
    expect(at("https://build40for40.com/")).toBe(false);
  });
});
