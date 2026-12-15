import { isApiPath } from "./http";

// Sign-in tokens are bound to MCP_RESOURCE's host, so build40for40.com/pearl/ only serves the install page and
// redirects the app's own routes there.

export const PROTECTED_RESOURCE_METADATA = "/.well-known/oauth-protected-resource";

const SITE_HOST = "build40for40.com";
const SITE_PREFIX = "/pearl";

export const wantsPage = (request: Request) => (request.method === "GET" || request.method === "HEAD") && (request.headers.get("Accept") ?? "").includes("text/html");

const isAppRoute = (path: string, mcpPath: string) =>
  [mcpPath, "/authorize", "/callback", "/token", "/register"].includes(path) || path.startsWith("/.well-known/");

/** A redirect, or the request to serve: rewritten onto the MCP host under build40for40.com/pearl/, and with the MCP host's discovery shortcuts pointed at the MCP resource. */
export function routeHost(request: Request, mcpResource: string): Request | Response {
  const url = new URL(request.url);
  const resource = new URL(mcpResource);
  if (url.hostname === SITE_HOST) return routeSite(request, url, resource);
  if (url.origin !== resource.origin) return request;
  // Claude looks for the resource metadata at the root rather than under the resource's path (claude-ai-mcp#1277).
  if (url.pathname === PROTECTED_RESOURCE_METADATA) return new Request(new URL(`${PROTECTED_RESOURCE_METADATA}${resource.pathname}`, url), request);
  // ChatGPT calls whatever URL the connector was added with, and the bare host is an easy thing to paste.
  if (url.pathname === "/" && !wantsPage(request)) return new Request(resource, request);
  return request;
}

function routeSite(request: Request, url: URL, resource: URL): Request | Response {
  // The page's links are relative, so it needs the trailing slash to find its files.
  if (url.pathname === SITE_PREFIX) return Response.redirect(`${url.origin}${SITE_PREFIX}/${url.search}`, 301);
  if (!url.pathname.startsWith(`${SITE_PREFIX}/`)) return request;
  const path = url.pathname.slice(SITE_PREFIX.length);
  if (isAppRoute(path, resource.pathname)) return Response.redirect(`${resource.origin}${path}${url.search}`, 301);
  return new Request(`${resource.origin}${path}${url.search}`, request);
}

/** The install page in landing/ and its files, served from the MCP host outside the REST API. */
export function isInstallPage(url: URL, mcpResource: string): boolean {
  return url.origin === new URL(mcpResource).origin && !isApiPath(url.pathname);
}
