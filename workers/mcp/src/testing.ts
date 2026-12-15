import { runInDurableObject } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { exportJWK, generateKeyPair, SignJWT, type CryptoKey } from "jose";
import { vi } from "vitest";
import { brainFor, type LearnerBrain } from "./brain";
import { isBrainError, type Course, type CreateCourseInput, type Goal, type SetGoalInput } from "./contract";
import { createCourse } from "./learning/courses";
import { setGoal } from "./learning/goals";
import { setProfile } from "./learning/profile";
import { BASE_PATH } from "./http";
import { workosAuthenticateUrl, workosIssuer, workosJwksUrl, workosUserUrl } from "./workos";

const KID = "test-key";
const keyPair = generateKeyPair("RS256", { extractable: true });
const jwks = keyPair.then(async ({ publicKey }) => ({ keys: [{ ...(await exportJWK(publicKey)), kid: KID, alg: "RS256", use: "sig" }] }));

export const otherKey = generateKeyPair("RS256").then((pair) => pair.privateKey);

export interface TokenOptions {
  sub?: string;
  issuer?: string;
  expiresAt?: number;
  key?: CryptoKey;
}

/** A WorkOS access token signed with the test key, which `mockWorkos` serves as the JWKS. */
export async function signToken({ sub = "user_fakealice", issuer, expiresAt, key }: TokenOptions = {}): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({ sid: "session_fake" })
    .setProtectedHeader({ alg: "RS256", kid: KID })
    .setSubject(sub)
    .setIssuer(issuer ?? workosIssuer(env.WORKOS_CLIENT_ID))
    .setIssuedAt(now - 60)
    .setExpirationTime(expiresAt ?? now + 300)
    .sign(key ?? (await keyPair).privateKey);
}

export interface WorkosMock {
  deletedUsers: string[];
  deleteStatus: number;
  /** Sign-in codes WorkOS will accept, each for the user id it signs in. */
  codes: Map<string, string>;
}

let workosMock: WorkosMock | null = null;

function installFetchMock(): void {
  if (vi.isMockFunction(globalThis.fetch)) return;
  workosMock = null;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    if (workosMock) {
      if (request.method === "GET" && request.url === workosJwksUrl(env.WORKOS_CLIENT_ID)) return Response.json(await jwks);
      if (request.method === "POST" && request.url === workosAuthenticateUrl) return workosAuthenticate(workosMock, request);
      const userId = decodeURIComponent(request.url.split("/").pop() ?? "");
      if (request.method === "DELETE" && request.url === workosUserUrl(userId)) {
        if (request.headers.get("Authorization") !== `Bearer ${env.WORKOS_API_KEY}`) return new Response(null, { status: 401 });
        workosMock.deletedUsers.push(userId);
        return new Response(null, { status: workosMock.deleteStatus });
      }
    }
    throw new Error(`Unexpected fetch: ${request.method} ${request.url}`);
  });
}

/** Stands in for WorkOS: serves the test JWKS, trades sign-in codes, records user deletions and fails on any other outbound request. */
export function mockWorkos(): WorkosMock {
  installFetchMock();
  workosMock = { deletedUsers: [], deleteStatus: 202, codes: new Map() };
  return workosMock;
}

async function workosAuthenticate(mock: WorkosMock, request: Request): Promise<Response> {
  const body = (await request.json()) as Record<string, unknown>;
  if (body.client_id !== env.WORKOS_CLIENT_ID || body.client_secret !== env.WORKOS_API_KEY) return Response.json({ error: "invalid_client" }, { status: 401 });
  const id = body.grant_type === "authorization_code" && typeof body.code === "string" ? mock.codes.get(body.code) : undefined;
  if (!id) return Response.json({ error: "invalid_grant", error_description: "The code is invalid." }, { status: 400 });
  mock.codes.delete(body.code as string);
  const email = `${id.replace(/^user_/, "")}@example.com`;
  return Response.json({ user: { object: "user", id, email, first_name: "Fake" }, access_token: await signToken({ sub: id }), refresh_token: "fake-workos-refresh-token" });
}

let userCount = 0;

/** A new fake WorkOS user id. Storage isn't reset between tests, so each test that touches a brain makes its own user. */
export const fakeUser = () => `user_fake${++userCount}${crypto.randomUUID().replaceAll("-", "").slice(0, 8)}`;

/** Calls the REST API as a signed-in user, or signed out with `sub: null`. */
export async function api(path: string, { sub = "user_fakealice", method = "GET", body }: { sub?: string | null; method?: string; body?: unknown } = {}): Promise<Response> {
  const headers: Record<string, string> = sub === null ? {} : { Authorization: `Bearer ${await signToken({ sub })}` };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  return exports.default.fetch(`https://build40for40.com${BASE_PATH}${path}`, { method, headers, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) });
}

export const stubFor = (sub: string): DurableObjectStub<LearnerBrain> => env.LEARNER_BRAIN.get(env.LEARNER_BRAIN.idFromName(sub)) as DurableObjectStub<LearnerBrain>;

/** Runs fn against a fresh, migrated person's SQLite, for unit tests of modules that take a SqlStorage. */
export function withSql<T>(fn: (sql: SqlStorage) => T | Promise<T>): Promise<T> {
  return runInDurableObject(stubFor(fakeUser()), async (brain: LearnerBrain) => {
    brain.init();
    return fn(brain.sql);
  });
}

export const MCP_ORIGIN = new URL(env.MCP_RESOURCE).origin;
export const CLIENT_REDIRECT_URI = "https://client.example/callback";

/** The `name=value` pairs a response sets, ready to send back as a Cookie header. */
export function cookiesFrom(...responses: Response[]): string {
  return responses
    .flatMap((r) => r.headers.getSetCookie())
    .map((cookie) => cookie.split(";")[0])
    .filter((pair) => !pair.endsWith("="))
    .join("; ");
}

/** The form action on the "signed in as" page, which carries that sign-in's state. */
export function accountAction(html: string): string {
  return (html.match(/action="([^"]+)"/)?.[1] ?? "").replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)));
}

/** Registers a fake public MCP client through dynamic client registration and returns its id. */
export async function registerMcpClient(): Promise<string> {
  const response = await exports.default.fetch(`${MCP_ORIGIN}/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ client_name: "Fake MCP client", redirect_uris: [CLIENT_REDIRECT_URI], token_endpoint_auth_method: "none" }),
  });
  if (response.status !== 201) throw new Error(`Registration failed with ${response.status}`);
  return ((await response.json()) as { client_id: string }).client_id;
}

export async function pkce(): Promise<{ verifier: string; challenge: string }> {
  const verifier = `${crypto.randomUUID()}${crypto.randomUUID()}`;
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  const challenge = btoa(String.fromCharCode(...digest)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
  return { verifier, challenge };
}

export function authorizeUrl(clientId: string, challenge: string): string {
  const params = new URLSearchParams({ response_type: "code", client_id: clientId, redirect_uri: CLIENT_REDIRECT_URI, state: "client-state", code_challenge: challenge, code_challenge_method: "S256", resource: env.MCP_RESOURCE });
  return `${MCP_ORIGIN}/authorize?${params}`;
}

export const consentHandle = (html: string) => html.match(/name="handle" value="([^"]+)"/)?.[1] ?? "";

/** Signs a WorkOS user in to the MCP server the way Claude would, from registration to token, and returns the access token. */
export async function signInToMcp(sub: string, workos: WorkosMock): Promise<string> {
  const clientId = await registerMcpClient();
  const { verifier, challenge } = await pkce();
  const consent = await exports.default.fetch(authorizeUrl(clientId, challenge));
  const approved = await exports.default.fetch(`${MCP_ORIGIN}/authorize`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Cookie: cookiesFrom(consent) },
    body: new URLSearchParams({ handle: consentHandle(await consent.text()), decision: "approve" }),
    redirect: "manual",
  });
  const state = new URL(approved.headers.get("Location")!).searchParams.get("state")!;
  workos.codes.set("fake-workos-code", sub);
  const callback = await exports.default.fetch(`${MCP_ORIGIN}/callback?code=fake-workos-code&state=${state}`, { headers: { Cookie: cookiesFrom(approved) }, redirect: "manual" });
  const continued = await exports.default.fetch(`${MCP_ORIGIN}${accountAction(await callback.text())}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Cookie: cookiesFrom(callback) },
    body: new URLSearchParams({ decision: "continue" }),
    redirect: "manual",
  });
  const code = new URL(continued.headers.get("Location")!).searchParams.get("code")!;
  const token = await exports.default.fetch(`${MCP_ORIGIN}/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: CLIENT_REDIRECT_URI, client_id: clientId, code_verifier: verifier, resource: env.MCP_RESOURCE }),
  });
  if (!token.ok) throw new Error(`Token exchange failed with ${token.status}`);
  return ((await token.json()) as { access_token: string }).access_token;
}

export interface JsonRpcResponse {
  id: number;
  result?: any;
  error?: { code: number; message: string };
}

/** Sends one JSON-RPC request to the MCP endpoint and returns its response, whether it came back as JSON or a stream. */
export async function callMcp(token: string | null, method: string, params: Record<string, unknown> = {}): Promise<Response & { rpc: () => Promise<JsonRpcResponse> }> {
  // Real requests always carry Host, which the MCP handler checks against allowedHostnames. A test fetch doesn't add one.
  const headers: Record<string, string> = { Host: new URL(env.MCP_RESOURCE).host, "Content-Type": "application/json", Accept: "application/json, text/event-stream", "MCP-Protocol-Version": "2025-11-25" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await exports.default.fetch(env.MCP_RESOURCE, { method: "POST", headers, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  const rpc = async (): Promise<JsonRpcResponse> => {
    const text = await response.text();
    if (!response.headers.get("Content-Type")?.includes("text/event-stream")) return JSON.parse(text);
    const messages = text
      .split("\n")
      .filter((line) => line.startsWith("data: "))
      .map((line) => JSON.parse(line.slice("data: ".length)) as JsonRpcResponse);
    return messages.find((m) => m.id === 1)!;
  };
  return Object.assign(response, { rpc });
}

export interface ToolResult {
  text: string;
  isError: boolean;
  data: any;
}

/** Calls an MCP tool and returns its text, whether it failed and its structuredContent. */
export async function callTool(token: string, name: string, args: Record<string, unknown> = {}): Promise<ToolResult> {
  const { result, error } = await (await callMcp(token, "tools/call", { name, arguments: args })).rpc();
  if (error) throw new Error(`${name} failed: ${error.message}`);
  return { text: result.content.map((part: { text: string }) => part.text).join("\n"), isError: result.isError === true, data: result.structuredContent };
}

export const FAKE_GOAL: SetGoalInput = {
  x: "Fake learner who can't tell a fake fern from a fake fig",
  y: "Fake learner who can name ten fake houseplants by sight",
  motivation: "A fake windowsill full of fake plants",
};

export const FAKE_COURSE: CreateCourseInput = {
  title: "Fake houseplants from scratch",
  summary: "A fake course about fake houseplants.",
  colour: "indigo",
  success: "Names ten fake houseplants without a hint",
  notes: "Fake notes",
  next_action: "Read the fake leaf shapes page",
  milestones: [
    { title: "Fake leaf shapes known", done: false },
    { title: "Ten fake plants named", done: false },
  ],
  steps: [
    { title: "Read about fake leaf shapes", kind: "study", minutes: 20, topic: "Fake leaf shapes" },
    { title: "Sort five fake leaves by shape", kind: "practice", minutes: 15, topic: "Fake leaf shapes" },
    { title: "Read about fake plant families", kind: "study", minutes: 25, topic: "Fake plant families" },
  ],
  topics: [{ name: "Fake leaf shapes", gaps: ["Mixes up fake lobes and fake teeth"] }, { name: "Fake plant families", prerequisites: ["Fake leaf shapes"] }],
};

/** A profile, FAKE_GOAL and FAKE_COURSE in that person's brain. */
export async function seedCourse(sub: string): Promise<{ goal: Goal; course: Course }> {
  const brain = brainFor(env, sub);
  await brain.setProfile({ level: "Fake beginner", interests: ["fake houseplants"], study: { minutes: 20, per_week: 3 } });
  const goal = await brain.setGoal(FAKE_GOAL);
  if (isBrainError(goal)) throw new Error(goal.message);
  const course = await brain.createCourse({ ...FAKE_COURSE, goal_id: goal.id });
  if (isBrainError(course)) throw new Error(course.message);
  return { goal, course };
}

/** FAKE_GOAL and FAKE_COURSE straight into a SqlStorage, for unit tests of the learning modules. */
export function seedCourseSql(sql: SqlStorage, now: Date, course: Partial<CreateCourseInput> = {}): { goal: Goal; course: Course } {
  const goal = setGoal(sql, FAKE_GOAL, now);
  if (isBrainError(goal)) throw new Error(goal.message);
  const created = createCourse(sql, { ...FAKE_COURSE, ...course, goal_id: goal.id }, now);
  if (isBrainError(created)) throw new Error(created.message);
  return { goal, course: created };
}

export const FAKE_STUDY_TIME = { minutes: 30, per_week: 5 };

/** Three one-week phases from a Monday: the first two written out with two 30-minute sessions each, the third planned. */
export const FAKE_PHASED_COURSE: CreateCourseInput = {
  title: "Fake houseplants in phases",
  summary: "A fake phased course about fake houseplants.",
  colour: "moss",
  success: "Names ten fake houseplants without a hint",
  next_action: "Read the fake leaf shapes page, 30 minutes",
  milestones: [
    { title: "Fake leaf shapes known", done: false },
    { title: "Fake families known", done: false },
  ],
  topics: [{ name: "Fake leaf shapes" }, { name: "Fake plant families" }, { name: "Fake watering" }],
  schedule: { study_days: ["Mon", "Tue", "Wed", "Thu", "Fri"], practice_days: [] },
  phases: [
    {
      title: "Fake leaves",
      purpose: "Tell fake leaf shapes apart",
      week_start: 1,
      week_end: 1,
      exit_criteria: ["Names five fake leaf shapes"],
      topics: ["Fake leaf shapes"],
      milestone: "Fake leaf shapes known",
      steps: [
        {
          title: "Read about fake leaf shapes",
          kind: "study",
          minutes: 30,
          topic: "Fake leaf shapes",
          objectives: ["Name five fake leaf shapes"],
          outline: [
            { label: "Fake shapes explained", minutes: 20, kind: "concept" },
            { label: "Fake shape quiz", minutes: 10, kind: "check" },
          ],
          resources: [{ title: "Fake leaf guide", author: "Fake Author", kind: "article" }],
          output: "A fake sketch of five leaf shapes",
          check_question: "Which fake leaf has lobes?",
          checklist: ["Read the fake guide", "Sketch five fake shapes"],
        },
        { title: "Sort fake leaves by shape", kind: "study", minutes: 30, topic: "Fake leaf shapes" },
      ],
    },
    {
      title: "Fake families",
      purpose: "Group fake plants into families",
      week_start: 2,
      week_end: 2,
      exit_criteria: ["Groups ten fake plants by family"],
      topics: ["Fake plant families"],
      milestone: "Fake families known",
      steps: [
        { title: "Read about fake plant families", kind: "study", minutes: 30, topic: "Fake plant families" },
        { title: "Group fake plants", kind: "study", minutes: 30, topic: "Fake plant families" },
      ],
    },
    {
      title: "Fake watering",
      purpose: "Water fake plants the right amount",
      week_start: 3,
      week_end: 3,
      exit_criteria: ["Sets a fake watering rota"],
      topics: ["Fake watering"],
      planned: { study_sessions: 2, practice_sessions: 0, minutes: 60 },
    },
  ],
};

/** Five 30-minute sittings a week, FAKE_GOAL and FAKE_PHASED_COURSE straight into a SqlStorage. */
export function seedPhasedCourseSql(sql: SqlStorage, now: Date, course: Partial<CreateCourseInput> = {}): { goal: Goal; course: Course } {
  setProfile(sql, { study: FAKE_STUDY_TIME }, now);
  return seedCourseSql(sql, now, { ...FAKE_PHASED_COURSE, steps: undefined, ...course });
}
