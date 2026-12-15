import { env } from "cloudflare:workers";
import OAuthProvider from "@cloudflare/workers-oauth-provider";
import { brainFor, type Brain } from "./brain";
import { isInstallPage, routeHost } from "./hosts";
import { BASE_PATH, error, HttpError, isApiPath, json, methodNotAllowed } from "./http";
import { mcpHandler } from "./mcp/server";
import { AUTHORIZE_PATH, revokeMcpGrants, signIn, type SignInEnv } from "./mcp/signin";
import { authenticate, deleteWorkosUser } from "./workos";

export { LearnerBrain } from "./brain";

/** The REST API at `/day32/api`, signed in with a WorkOS access token. */
const api = {
  async fetch(request, env): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (!isApiPath(pathname)) return error(404, "not_found");

    const userId = await authenticate(request, env.WORKOS_CLIENT_ID);
    if (!userId) return error(401, "sign_in_required", undefined, { "WWW-Authenticate": 'Bearer realm="day32"' });

    try {
      return await route(request, pathname.slice(BASE_PATH.length), userId, env);
    } catch (e) {
      if (e instanceof HttpError) return e.toResponse();
      throw e;
    }
  },
} satisfies ExportedHandler<Env>;

/**
 * MCP clients connect to `MCP_RESOURCE`, signing in through `/authorize` and `/callback`. The provider owns discovery, `/token`
 * and `/register`, checks the token on every MCP request, and hands everything else to the install page or the REST API.
 */
const provider = new OAuthProvider<Env>({
  apiRoute: env.MCP_RESOURCE,
  apiHandler: { fetch: mcpHandler },
  defaultHandler: {
    async fetch(request, env) {
      const signedIn = await signIn(request, env as SignInEnv);
      if (signedIn) return signedIn;
      return isInstallPage(new URL(request.url), env.MCP_RESOURCE) ? env.ASSETS.fetch(request) : api.fetch(request, env);
    },
  },
  authorizeEndpoint: AUTHORIZE_PATH,
  tokenEndpoint: "/token",
  clientRegistrationEndpoint: "/register",
  clientIdMetadataDocumentEnabled: true,
  resourceMetadata: { resource: env.MCP_RESOURCE },
});

export default {
  fetch(request, env, ctx) {
    const routed = routeHost(request, env.MCP_RESOURCE);
    if (routed instanceof Response) return routed;
    return provider.fetch(routed, env, ctx);
  },
} satisfies ExportedHandler<Env>;

async function route(request: Request, path: string, userId: string, env: Env): Promise<Response> {
  if (path !== "/me") return error(404, "not_found");
  const brain = brainFor(env, userId);
  if (request.method === "GET") return json({ id: userId, summary: await brain.summary() });
  if (request.method === "DELETE") return deleteAccount(userId, brain, env);
  return methodNotAllowed("GET, DELETE");
}

async function deleteAccount(userId: string, brain: Brain, env: Env): Promise<Response> {
  if (!env.WORKOS_API_KEY) return error(503, "account_deletion_unavailable");
  await revokeMcpGrants((env as SignInEnv).OAUTH_PROVIDER, userId);
  await brain.wipe();
  if (!(await deleteWorkosUser(userId, env.WORKOS_API_KEY))) return error(502, "account_deletion_failed");
  return new Response(null, { status: 204 });
}
