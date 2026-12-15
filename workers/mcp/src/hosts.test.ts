import { describe, expect, it } from "vitest";
import { isInstallPage, PROTECTED_RESOURCE_METADATA, routeHost } from "./hosts";
import { BASE_PATH } from "./http";

const MCP_RESOURCE = "https://mcp.example.com/mcp";
const routed = (url: string, init?: RequestInit) => routeHost(new Request(url, init), MCP_RESOURCE);
const route = (url: string, init?: RequestInit) => {
  const result = routed(url, init);
  expect(result).toBeInstanceOf(Request);
  return (result as Request).url;
};

describe("routeHost", () => {
  it("leaves other hosts and the MCP host's other paths alone", () => {
    for (const url of [MCP_RESOURCE, `https://build40for40.com${BASE_PATH}/me`, `https://build40for40.com${BASE_PATH}`, "https://mcp.example.com/authorize", "https://build40for40.com/", "https://build40for40.com/day32/", `https://build40for40.com${PROTECTED_RESOURCE_METADATA}`, "https://build40for40.com/pearly"]) {
      expect(route(url)).toBe(url);
    }
  });

  it("points the root resource metadata at the resource's own", () => {
    expect(route(`https://mcp.example.com${PROTECTED_RESOURCE_METADATA}`)).toBe(`https://mcp.example.com${PROTECTED_RESOURCE_METADATA}/mcp`);
  });

  it("sends anything but a page request at the bare host on to the MCP resource", () => {
    const request = routed("https://mcp.example.com/", { method: "POST", body: "{}", headers: { Accept: "application/json, text/event-stream" } }) as Request;
    expect(request.url).toBe(MCP_RESOURCE);
    expect(request.method).toBe("POST");
    expect(route("https://mcp.example.com/")).toBe(MCP_RESOURCE);
  });

  it("leaves a browser at the bare host on the install page", () => {
    expect(route("https://mcp.example.com/", { headers: { Accept: "text/html,application/xhtml+xml" } })).toBe("https://mcp.example.com/");
  });
});

describe("routeHost under build40for40.com/pearl", () => {
  it("adds the trailing slash so the page's relative links work", () => {
    const response = routed("https://build40for40.com/pearl?ref=x") as Response;
    expect(response.status).toBe(301);
    expect(response.headers.get("Location")).toBe("https://build40for40.com/pearl/?ref=x");
  });

  it("serves the install page and its files from the MCP host", () => {
    expect(route("https://build40for40.com/pearl/", { headers: { Accept: "text/html" } })).toBe("https://mcp.example.com/");
    expect(route("https://build40for40.com/pearl/favicon.ico?v=1")).toBe("https://mcp.example.com/favicon.ico?v=1");
  });

  it("sends the app's routes to the MCP host, where tokens are bound", () => {
    for (const path of ["/mcp", "/authorize", "/callback", "/token", "/register", "/.well-known/oauth-protected-resource/mcp"]) {
      const response = routed(`https://build40for40.com/pearl${path}?a=1`) as Response;
      expect(response.status).toBe(301);
      expect(response.headers.get("Location")).toBe(`https://mcp.example.com${path}?a=1`);
    }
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
