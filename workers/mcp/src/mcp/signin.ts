import { AuthorizationError, authorizationErrorRedirect, CimdFetchError, type ConsentDescription, type OAuthHelpers } from "@cloudflare/workers-oauth-provider";
import { CONNECTOR_NAME } from "@day32/instructions";
import { exchangeWorkosCode, workosAuthorizeUrl, workosLogoutUrl, type WorkosSignIn } from "../workos";

export const AUTHORIZE_PATH = "/authorize";
export const CALLBACK_PATH = "/callback";
export const ACCOUNT_PATH = "/account";
export const SWITCH_ACCOUNT_PATH = "/switch-account";
const SWITCH_COOKIE = "__Host-pearl-switch";
const SIGN_IN_PATHS = new Set([AUTHORIZE_PATH, CALLBACK_PATH, ACCOUNT_PATH, SWITCH_ACCOUNT_PATH]);

type SignedIn = WorkosSignIn & { client?: string };

export type SignInEnv = Env & { OAUTH_PROVIDER: OAuthHelpers };

/** What completeAuthorization() stores on the token. */
export interface McpProps extends Record<string, unknown> {
  sub: string;
  /** The name the connected app gave itself at sign-in. */
  client?: string;
}

/**
 * Signs someone in for an MCP client: asks whether this client may use their memory, sends them to WorkOS, shows who came back
 * signed in so they can switch account, and then issues the client a code for a token that carries their WorkOS user id.
 * Answers null for anything but the sign-in routes.
 */
export async function signIn(request: Request, env: SignInEnv): Promise<Response | null> {
  const url = new URL(request.url);
  if (url.origin !== new URL(env.MCP_RESOURCE).origin) return null;
  if (!SIGN_IN_PATHS.has(url.pathname)) return null;
  if (!env.WORKOS_API_KEY) return page(503, "Sign-in isn't switched on yet", "Try again a bit later.");
  try {
    if (url.pathname === CALLBACK_PATH) return request.method === "GET" ? await finish(request, env) : methodNotAllowed("GET");
    if (url.pathname === ACCOUNT_PATH) return request.method === "POST" ? await chooseAccount(request, env) : methodNotAllowed("POST");
    if (url.pathname === SWITCH_ACCOUNT_PATH) return request.method === "GET" ? switchAccount(request, env) : methodNotAllowed("GET");
    if (request.method === "GET") return await askForConsent(request, env.OAUTH_PROVIDER);
    if (request.method === "POST") return await decide(request, env);
    return methodNotAllowed("GET, POST");
  } catch (e) {
    if (e instanceof AuthorizationError && e.redirectTo) return redirect(e.redirectTo);
    if (e instanceof AuthorizationError) return page(400, "That sign-in didn't work", `Head back to the app and connect again. (${e.description})`);
    if (e instanceof CimdFetchError) return page(400, "That sign-in didn't work", "We couldn't check which app is asking. Head back to it and connect again.");
    throw e;
  }
}

async function askForConsent(request: Request, oauth: OAuthHelpers): Promise<Response> {
  const authRequest = await oauth.parseAuthRequest(request);
  const details = await oauth.describeConsent(authRequest);
  const consent = await oauth.beginConsent(authRequest);
  consent.headers.set("Content-Type", "text/html; charset=utf-8");
  return new Response(consentPage(details, consent.handle), { headers: consent.headers });
}

async function decide(request: Request, env: SignInEnv): Promise<Response> {
  const oauth = env.OAUTH_PROVIDER;
  const form = await request.formData();
  const handle = String(form.get("handle") ?? "");
  if (form.get("decision") !== "approve") {
    const denied = await oauth.denyConsent(request, handle);
    return new Response(null, { status: 302, headers: denied.headers });
  }
  const approved = await oauth.approveConsent(request, handle);
  const { state, headers } = await oauth.beginUpstream(approved.request, { headers: approved.headers });
  headers.set("Location", workosAuthorizeUrl(env.WORKOS_CLIENT_ID, new URL(CALLBACK_PATH, env.MCP_RESOURCE).href, state));
  return new Response(null, { status: 302, headers });
}

async function finish(request: Request, env: SignInEnv): Promise<Response> {
  const oauth = env.OAUTH_PROVIDER;
  const { request: original, headers } = await oauth.finishUpstream(request);
  const params = new URL(request.url).searchParams;
  const code = params.get("code");
  if (params.get("error") || !code) {
    headers.set("Location", authorizationErrorRedirect(original, "access_denied"));
    return new Response(null, { status: 302, headers });
  }
  const signedIn = await exchangeWorkosCode(code, env.WORKOS_CLIENT_ID, env.WORKOS_API_KEY).catch(() => null);
  if (!signedIn) {
    console.error(JSON.stringify({ event: "mcp_sign_in_failed", client_id: original.clientId }));
    headers.set("Location", authorizationErrorRedirect(original, "server_error", "Signing in with WorkOS failed"));
    return new Response(null, { status: 302, headers });
  }
  const client = await oauth.describeConsent(original).then((details) => details.clientName, () => undefined);
  const data: SignedIn = { ...signedIn, ...(client ? { client } : {}) };
  const { state } = await oauth.beginUpstream(original, { data, headers });
  headers.set("Content-Type", "text/html; charset=utf-8");
  headers.set("Content-Security-Policy", "frame-ancestors 'none'");
  headers.set("X-Frame-Options", "DENY");
  return new Response(accountPage(data, state), { headers });
}

/** AuthKit remembers whoever signed in last, so the person confirms the account here or signs out of AuthKit to pick another. */
async function chooseAccount(request: Request, env: SignInEnv): Promise<Response> {
  const oauth = env.OAUTH_PROVIDER;
  const decision = (await request.formData()).get("decision");
  if (decision !== "continue" && decision !== "switch") return page(400, "That sign-in didn't work", "Head back to the app and connect again.");
  const { request: original, data, headers } = await oauth.finishUpstream<SignedIn>(request);

  if (decision === "switch") {
    const { state } = await oauth.beginUpstream(original, { headers });
    headers.append("Set-Cookie", `${SWITCH_COOKIE}=${state}; Path=/; Max-Age=600; Secure; HttpOnly; SameSite=Lax`);
    headers.set("Location", workosLogoutUrl(data.sessionId, new URL(SWITCH_ACCOUNT_PATH, env.MCP_RESOURCE).href));
    console.log(JSON.stringify({ event: "mcp_switch_account", client_id: original.clientId }));
    return new Response(null, { status: 302, headers });
  }

  const props: McpProps = { sub: data.userId, ...(data.client ? { client: data.client } : {}) };
  const { redirectTo } = await oauth.completeAuthorization({ request: original, userId: data.userId, metadata: {}, scope: original.scope, props });
  console.log(JSON.stringify({ event: "mcp_sign_in", client_id: original.clientId }));
  headers.set("Location", redirectTo);
  return new Response(null, { status: 302, headers });
}

/** Where WorkOS lands after signing someone out to switch account: straight back to AuthKit's sign-in, still in the same authorization. */
function switchAccount(request: Request, env: SignInEnv): Response {
  const state = readCookie(request, SWITCH_COOKIE);
  if (!state) return page(400, "That sign-in timed out", "You're signed out. Head back to the app and connect again.");
  const headers = new Headers({
    Location: workosAuthorizeUrl(env.WORKOS_CLIENT_ID, new URL(CALLBACK_PATH, env.MCP_RESOURCE).href, state),
    "Set-Cookie": `${SWITCH_COOKIE}=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax`,
    "Cache-Control": "no-store",
  });
  return new Response(null, { status: 302, headers });
}

function readCookie(request: Request, name: string): string | null {
  for (const pair of (request.headers.get("Cookie") ?? "").split(";")) {
    const [key, ...value] = pair.trim().split("=");
    if (key === name) return value.join("=") || null;
  }
  return null;
}

/** Signs every MCP client out of this person's memory, so nothing can reach it once their account is deleted. */
export async function revokeMcpGrants(oauth: OAuthHelpers, userId: string): Promise<void> {
  let cursor: string | undefined;
  do {
    const page = await oauth.listUserGrants(userId, { cursor });
    await Promise.all(page.items.map((grant) => oauth.revokeGrant(grant.id, userId)));
    cursor = page.cursor;
  } while (cursor);
}

const escape = (value: string) => value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

const STYLE = `:root{color-scheme:light;--page:#fff;--linen:#f6f4ef;--ink:#22252a;--pencil:#5b6067;--slate:#7b8087;--accent:#8a3219}
*{box-sizing:border-box}body{margin:0 auto;max-width:38rem;padding:36px 16px;font:17px/1.6 "Schibsted Grotesk",ui-sans-serif,system-ui,sans-serif;color:var(--ink);background:var(--page);overflow-wrap:break-word}
h1{font:400 1.75rem/1.35 "Hedvig Letters Serif","Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;margin:0 0 16px}p{margin:0 0 16px}
.warn{background:var(--linen);padding:12px 16px}form{display:flex;gap:12px;flex-wrap:wrap;margin-top:24px}
button{min-height:48px;padding:0 20px;font:inherit;font-weight:600;line-height:1.2;border-radius:8px;border:1px solid var(--slate);background:var(--page);color:var(--ink);cursor:pointer;max-width:100%}
button:hover{background:var(--linen)}button:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
button[value=approve],button.primary{background:var(--accent);border-color:var(--accent);color:var(--page)}button[value=approve]:hover,button.primary:hover{background:var(--ink);border-color:var(--ink)}`;

function html(title: string, body: string): string {
  return `<!doctype html><html lang="en-GB"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escape(title)}</title><style>${STYLE}</style><body>${body}</body></html>`;
}

function consentPage(details: ConsentDescription, handle: string): string {
  const name = escape(details.clientName);
  const who = details.clientDomain ? `It comes from <strong>${escape(details.clientDomain)}</strong>.` : "It picked its own name, so we can't vouch for it.";
  const local = details.redirectIsLoopback ? `<p class="warn">This hands access to an app on your computer. Only carry on if you just started connecting from it.</p>` : "";
  return html(
    `Connect ${details.clientName} to ${CONNECTOR_NAME}`,
    `<h1>Let ${name} into your ${escape(CONNECTOR_NAME)} memory?</h1>
<p>${who} It'll be able to read your goals, courses and notes in ${escape(CONNECTOR_NAME)}, and add to them. Access goes to <strong>${escape(details.redirectHost)}</strong>.</p>
${local}<p>Next you'll sign in, so it opens your own memory and nobody else's. Same account in Claude and ChatGPT, same memory.</p>
<form method="post" action="${AUTHORIZE_PATH}"><input type="hidden" name="handle" value="${escape(handle)}">
<button name="decision" value="approve">Allow</button><button name="decision" value="deny">No thanks</button></form>`,
  );
}

function accountPage(signedIn: SignedIn, state: string): string {
  const who = signedIn.email ? `<strong>${escape(signedIn.email)}</strong>` : "an account";
  const into = signedIn.client ? escape(signedIn.client) : "the app";
  const action = `${ACCOUNT_PATH}?state=${encodeURIComponent(state)}`;
  return html(
    `Signed in to ${CONNECTOR_NAME}`,
    `<h1>You're signed in as ${who}</h1>
<p>Carry on and ${into} opens this account's memory. Not you, or want a different account? Sign out and pick another.</p>
<form method="post" action="${escape(action)}">
<button name="decision" value="continue" class="primary">Continue${signedIn.email ? ` as ${escape(signedIn.email)}` : ""}</button>
<button name="decision" value="switch">Sign out and switch</button></form>`,
  );
}

function page(status: number, title: string, message: string): Response {
  return new Response(html(title, `<h1>${escape(title)}</h1><p>${escape(message)}</p>`), { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}

function redirect(location: string): Response {
  return new Response(null, { status: 302, headers: { Location: location, "Cache-Control": "no-store" } });
}

function methodNotAllowed(allow: string): Response {
  return new Response(null, { status: 405, headers: { Allow: allow } });
}
