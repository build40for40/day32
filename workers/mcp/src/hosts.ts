import { isApiPath } from "./http";

export const PROTECTED_RESOURCE_METADATA = "/.well-known/oauth-protected-resource";

export const wantsPage = (request: Request) => (request.method === "GET" || request.method === "HEAD") && (request.headers.get("Accept") ?? "").includes("text/html");

/** The request to serve, with the MCP host's discovery shortcuts pointed at the MCP resource. */
export function routeHost(request: Request, mcpResource: string): Request {
  const url = new URL(request.url);
  const resource = new URL(mcpResource);
  if (url.origin !== resource.origin) return request;
  // Claude looks for the resource metadata at the root rather than under the resource's path (claude-ai-mcp#1277).
  if (url.pathname === PROTECTED_RESOURCE_METADATA) return new Request(new URL(`${PROTECTED_RESOURCE_METADATA}${resource.pathname}`, url), request);
  // ChatGPT calls whatever URL the connector was added with, and the bare host is an easy thing to paste.
  if (url.pathname === "/" && !wantsPage(request)) return new Request(resource, request);
  return request;
}

/** The install page in landing/ and its files, served from the MCP host outside the REST API. */
export function isInstallPage(url: URL, mcpResource: string): boolean {
  return url.origin === new URL(mcpResource).origin && !isApiPath(url.pathname);
}
