# Day 32 spec: the scaffold

The contract the scaffold is built against: exact routes, tables, tools and signatures. Every tool, `brain.*` method and table here is a placeholder that drives the plumbing ported from Day 24, not a product decision. `docs/plan.md` says what was ported and what's still open. Where this page and the code disagree, fix one of them in the same change.

## 1. Hosts and routes

```
ChatGPT / Claude ─ OAuth token (OAUTH_KV) ─▶ https://day32.build40for40.com/mcp ─▶ mcp/server.ts ─┐
web or phone ─ WorkOS access token ─▶ build40for40.com/day32/api/me ─▶ index.ts ──────────────────┤ LEARNER_BRAIN.idFromName(sub)
                                                                                                    ▼
                                         LearnerBrain (brain.ts): thin RPC methods, one SQLite per person
                                           └─ memory/  vault, versions, wikilinks, MEMORY.md, recall and its index, the summary
```

| Thing | Value |
| --- | --- |
| Folder, package | `workers/mcp`, `@day32/mcp`, entry `src/index.ts` |
| Worker name | `day32-mcp` |
| Durable Object | class `LearnerBrain`, binding `LEARNER_BRAIN`, migration tag `v1` with `new_sqlite_classes: ["LearnerBrain"]`, named by WorkOS user id (`sub`) |
| KV | binding `OAUTH_KV` (OAuth clients, grants and tokens), no namespace id yet |
| Worker loader | binding `LOADER`, the Dynamic Workers that run `execute` scripts |
| Assets | binding `ASSETS`, the install page in `landing/`, with `run_worker_first` |
| Vars | `WORKOS_CLIENT_ID=client_01M6E5ZDQ9XBYYE28XYN7H3XTJ` (the shared AuthKit client), `MCP_RESOURCE=https://day32.build40for40.com/mcp` (a placeholder until the app is named) |
| Secrets | `WORKOS_API_KEY`, and `ANTHROPIC_API_KEY` (optional, unused so far). Both typed in `src/env.d.ts` and read as possibly unset |
| Routes | `build40for40.com/day32/api` and `build40for40.com/day32/api/*`. No custom domain yet |

### The MCP host

Everything on `MCP_RESOURCE`'s origin. `routeHost` in `src/hosts.ts` runs first, then the OAuth provider.

| Path | Method | Does |
| --- | --- | --- |
| `/` | `GET` or `HEAD` accepting `text/html` | The install page from `landing/` |
| `/` | anything else | Rewritten to `/mcp`, since a bare host is an easy thing to paste into ChatGPT |
| `/mcp` | | MCP over streamable HTTP, stateless, with a new server per request. Needs a token from this Worker, else `401` with the provider's `WWW-Authenticate` pointing at the resource metadata |
| `/authorize` | `GET` | The consent page for the MCP client asking |
| `/authorize` | `POST` | Approve sends `302` to WorkOS AuthKit, deny sends `302` back to the client with an error. Other methods `405` with `Allow: GET, POST` |
| `/callback` | `GET` | Back from WorkOS: a page showing the signed-in account. Other methods `405` |
| `/account` | `POST` | Continue completes the authorization and sends `302` to the client. Switch account sets the `__Host-day32-switch` cookie and sends `302` to the WorkOS logout URL. Other methods `405` |
| `/switch-account` | `GET` | Back from the WorkOS logout: `302` straight to AuthKit's sign-in in the same authorization. Other methods `405` |
| `/token`, `/register` | `POST` | The provider's token and dynamic client registration endpoints. Client id metadata documents are on too |
| `/.well-known/oauth-authorization-server` | `GET` | The provider's authorization server metadata |
| `/.well-known/oauth-protected-resource/mcp` | `GET` | The provider's protected resource metadata, `{ resource: MCP_RESOURCE }` |
| `/.well-known/oauth-protected-resource` | `GET` | An alias for the one above, since Claude looks at the root |
| `/day32/api/*` | | The REST API, below |
| anything else | | Served from `landing/` |

Without `WORKOS_API_KEY`, the four sign-in paths answer `503` with a page saying sign-in isn't switched on yet. Sign-in pages are titled with `CONNECTOR_NAME`. Token props are `McpProps`: `{ sub, client? }`.

### The REST API

Base `/day32/api` on both `build40for40.com` and the MCP host. Every route needs `Authorization: Bearer <WorkOS access token>`; without a valid one, `401 { "error": "sign_in_required" }` with `WWW-Authenticate: Bearer realm="day32"`. Errors are `{ "error": code, ... }`.

| Method and path | 2xx response | Errors |
| --- | --- | --- |
| `GET /me` | `200 { id, summary: BrainSummary }` | |
| `DELETE /me` | `204`, after `revokeMcpGrants`, then `brain.wipe()`, then deleting the WorkOS user | `503 account_deletion_unavailable` without `WORKOS_API_KEY`, `502 account_deletion_failed` (safe to retry) |
| any other method on `/me` | | `405` with `Allow: GET, DELETE` |
| any other path | | `404 not_found` |

Logs are JSON lines with ids, counts and timings only, never what anyone said or what's in memory.

## 2. SQLite schema

`src/schema.ts` runs numbered migrations inside `transactionSync`, once per Durable Object instance, and returns the version it started from. Migration 1 is the only one:

```sql
CREATE TABLE files (path TEXT PRIMARY KEY, body TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL);
CREATE TABLE file_versions (id INTEGER PRIMARY KEY AUTOINCREMENT, path TEXT NOT NULL,
  operation TEXT NOT NULL CHECK (operation IN ('created', 'modified')), body TEXT NOT NULL, actor TEXT NOT NULL, at TEXT NOT NULL);
CREATE INDEX file_versions_path ON file_versions (path, id);
CREATE TABLE links (src TEXT NOT NULL, dst TEXT NOT NULL, PRIMARY KEY (src, dst));
CREATE INDEX links_dst ON links (dst);
CREATE VIRTUAL TABLE recall_index USING fts5(source UNINDEXED, key UNINDEXED, ref, text, tokenize = 'porter unicode61 remove_diacritics 2');
```

| Table | Holds |
| --- | --- |
| `files` | The markdown vault, one row per page by path |
| `file_versions` | Every change to a page with the actor that made it, the newest `MAX_VERSIONS_PER_PAGE` (50) per page |
| `links` | `[[wikilinks]]` between pages, rebuilt after each page write |
| `recall_index` | An FTS5 copy of every recall document, kept in step with each write |

New migrations go on the end of the list, never edited in place. `RECALL_INDEX_VERSION` (1) is the version whose recall index covers every source in `documents.ts`. When a migration adds a source, raise it to that migration's number, and `LearnerBrain.init` rebuilds the index once for every brain that started below it, so existing rows become searchable.

There are no domain tables. New recall sources plug in through `allDocuments` in `src/memory/documents.ts`.

## 3. MCP tools

Tool names, titles, descriptions, input descriptions and annotations come from `@day32/instructions`. Input schemas are the zod schemas in `src/contract.ts`, each top-level field described from the tool's `inputs`. A tool returns its text as content and, where listed, its data as `structuredContent`. A `BrainError` comes back as `{ content: [text(message)], isError: true }`. Every call logs `{ event: "day32_tool", tool, ms, error? }`, and `execute` adds `calls`, the `brain.*` methods that finished.

| Tool | Input | `readOnlyHint` | Text | `structuredContent` |
| --- | --- | --- | --- | --- |
| `open_day32` | `openInput` `{}` | true | `openDay32Text(renderSummary(summary))`: the guide, then `## What it holds` and the summary | `{ summary: BrainSummary }` |
| `recall` | `recallInput` `{ query }`, 2 to 200 characters | true | `renderRecall(hits)` | `{ hits: RecallHit[] }`, at most `MAX_RECALL_HITS` (6) |
| `read_wiki` | `readWikiInput` `{ path }` | true | `renderPage(page)`, or `page_not_found` as `isError` | `{ page: Page }` |
| `show_screen` | `showScreenInput` `{}` | true | `renderScreen(state)` | `ScreenState` |
| `execute` | `executeInput` `{ code }`, 1 to 20,000 characters | false, `destructiveHint` true | `renderScriptRun(run)` | none |

`show_screen` carries `SCREEN_TOOL_META`: `{ ui: { resourceUri: "ui://day32/screen.html" }, "ui/resourceUri": "ui://day32/screen.html" }`. The server lists that resource, and `resources/read` returns `SCREEN_HTML`, one self-contained page, as the MCP Apps HTML mime type with `_meta.ui.prefersBorder: true`.

The screen has one tool of its own, `screen_refresh`, with input `screenRefreshInput` `{}` and `_meta.ui.visibility: ["app"]`, so hosts keep it out of the model's tool list. It's read-only and replies like `show_screen`. `ScreenState` is `{ today, page_count }`, taken from `brain.summary()`.

`page_not_found` from `read_wiki` is the only `BrainError` a read tool returns.

### execute

`execute` takes an async arrow function in plain JavaScript. `src/mcp/api.ts` runs it with `DynamicWorkerExecutor` from `@cloudflare/codemode` through the `LOADER` binding, in a fresh isolate with no network, no env and a 30 second timeout. The only thing in scope is `brain`, whose methods are host functions bound to the signed-in person's `LearnerBrain`, so a script can't name another person, see the WorkOS id or reach a secret.

Each `brain.<method>(input)` takes one object, checks it against the contract schema, calls the `LearnerBrain` RPC method and resolves to its result. Bad input or a `BrainError` throws `brain.<method>: <message>`. Each call is its own transaction, so a script that throws keeps what the calls before it saved.

The tool's description is `executeToolDescription(API_TYPES)`: how to write a script, an example, then TypeScript declarations generated from each method's described input schema.

It replies with the returned value as compact JSON (a string as it is, `Done.` for nothing), cut down when it's large, then `Logs:` and the `console` lines. On an error it's `isError: true` with `Error: <message>`, then which `brain.*` calls finished before it, or that nothing ran before it.

| Method | Input | Resolves to | Writes |
| --- | --- | --- | --- |
| `brain.recall` | `recallInput` `{ query }` | `RecallHit[]` | no |
| `brain.readPage` | `readPageInput` `{ path }` | `Page` | no |
| `brain.remember` | `rememberInput` `{ fact }`, 3 to 300 characters | `{ saved: boolean }` | `MEMORY.md` |
| `brain.writePage` | `writePageInput` `{ path, body }`, a non-blank body up to `MAX_PAGE_CHARS` (20,000) | `{ path, created }` | the page |

A page path matches `PAGE_PATH`: up to four folders, each name of letters, digits, `-` and `_`, ending `.md`, at most `MAX_PATH_CHARS` (120) characters. No dots in a name, so no `..`.

`brain.remember` appends `- <fact> (remembered YYYY-MM-DD)` under `## Remembered` in `MEMORY.md`, unless the same fact (case-insensitive) is already there, when `saved` is false. `brain.writePage` upserts, versions and indexes the page, rebuilds links, and does nothing when the body is unchanged.

### BrainError

| Code | Status | When |
| --- | --- | --- |
| `invalid_input` | 400 | A page body over `MAX_PAGE_CHARS` |
| `page_not_found` | 404 | `readPage` or `read_wiki` on a path with no page |
| `page_protected` | 400 | `writePage` on `MEMORY.md`, which only `remember` writes |
| `vault_full` | 400 | A new page past `MAX_PAGES` (200) |

`BRAIN_ERROR_STATUS` maps each code to its status, and `brainErrorResponse` turns one into `{ error, message }` for the REST API.

## 4. Modules and signatures

All Worker paths are under `workers/mcp/`. Imports inside the Worker are relative with no extension, and the instructions package imports with `.ts` extensions. Each `foo.ts` has its tests in a colocated `foo.test.ts`.

| Module | Holds |
| --- | --- |
| `src/index.ts` | `LearnerBrain` re-export, the OAuth provider, the install page and the REST API |
| `src/hosts.ts` | `routeHost`, `wantsPage`, `isInstallPage` |
| `src/http.ts` | Responses, errors and input parsing |
| `src/workos.ts` | WorkOS token checks, code exchange and user deletion |
| `src/ids.ts`, `src/time.ts` | Ids, and Europe/London dates and times |
| `src/mcp/signin.ts` | The consent, callback, account and switch-account pages |
| `src/brain.ts` | `LearnerBrain` and `brainFor` |
| `src/schema.ts` | Migrations |
| `src/memory/*` | Wikilinks, documents, FTS recall, the vault, `remember`, pages and the summary |
| `src/contract.ts` | Zod inputs, shared types and `BrainError` |
| `src/mcp/api.ts` | The `brain.*` API and the script runner |
| `src/mcp/server.ts` | The MCP server and handler |
| `src/mcp/screen.ts`, `screen/*`, `scripts/build-screen.mjs` | The screen, its resource and tools, and its build |
| `src/testing.ts` | Test helpers, with no test file of its own |
| `instructions/src/index.ts`, `instructions/src/skill.ts` | Tool wording, the guide and the skill generator |

### instructions/src/index.ts

```ts
export const CONNECTOR_NAME = "Day 32";
export const TOOL_NAMES = { open: "open_day32", recall: "recall", readWiki: "read_wiki", showScreen: "show_screen", execute: "execute" } as const;
export const SCREEN_TOOL_NAMES = { refresh: "screen_refresh" } as const;
export const API_NAMES = { recall: "recall", readPage: "readPage", remember: "remember", writePage: "writePage" } as const;
export type ApiName = (typeof API_NAMES)[keyof typeof API_NAMES];
export const NEVER_STORE: string;

export interface ToolAnnotations { readOnlyHint: boolean; destructiveHint: boolean; idempotentHint: boolean; openWorldHint: boolean }
export interface ToolWording { name: string; title: string; description: string; inputs: Record<string, string>; annotations: ToolAnnotations }
export interface MethodWording { name: ApiName; description: string; returns: string; inputs: Record<string, string> }

export const OPEN_TOOL: ToolWording;
export const RECALL_TOOL: ToolWording;
export const READ_WIKI_TOOL: ToolWording;
export const SHOW_SCREEN_TOOL: ToolWording;
export const EXECUTE_TOOL: ToolWording;
export const TOOLS: readonly ToolWording[];
export const SCREEN_TOOLS: readonly ToolWording[];

export const RECALL_METHOD: MethodWording;
export const READ_PAGE_METHOD: MethodWording;
export const REMEMBER_METHOD: MethodWording;
export const WRITE_PAGE_METHOD: MethodWording;
export const BRAIN_API: readonly MethodWording[];

export function executeToolDescription(types: string): string;
export const SERVER_INSTRUCTIONS: string;
export const OPEN_GUIDE: string;
export function openDay32Text(summary: string): string;

export const SKILL_NAME = "day32";
export const SKILL_DESCRIPTION: string;
export const SKILL_BODY: string;
```

`instructions/src/skill.ts`:

```ts
export const SKILL_PATH: string;
export function renderSkill(): string;
```

### src/contract.ts

```ts
export const MAX_PAGE_CHARS = 20_000;
export const MAX_PATH_CHARS = 120;
export const PAGE_PATH = /^(?:[A-Za-z0-9][A-Za-z0-9_-]*\/){0,4}[A-Za-z0-9][A-Za-z0-9_-]*\.md$/;

export const pagePath: z.ZodString;
export const openInput: z.ZodObject;          // {}
export const recallInput: z.ZodObject;        // { query: 2 to 200 chars }
export const readWikiInput: z.ZodObject;      // { path: pagePath }
export const readPageInput: z.ZodObject;      // readWikiInput
export const rememberInput: z.ZodObject;      // { fact: 3 to 300 chars }
export const writePageInput: z.ZodObject;     // { path: pagePath, body: non-blank, up to MAX_PAGE_CHARS }
export const executeInput: z.ZodObject;       // { code: 1 to 20,000 chars }
export const showScreenInput: z.ZodObject;    // {}
export const screenRefreshInput: z.ZodObject; // {}

export interface RecallHit { source: "page"; ref: string; text: string }
export interface PageSummary { path: string; title: string; summary: string; updated_at: string }
export interface Page extends PageSummary { body: string; links: string[]; linked_from: string[] }
export interface PageVersion { id: number; path: string; operation: "created" | "modified"; actor: string; at: string }
export interface RememberResult { saved: boolean; line: string }
export interface WritePageResult { path: string; created: boolean }
export interface BrainSummary { today: string; time: string; page_count: number; pages: PageSummary[]; remembered: string[] }
export interface ScreenState { today: string; page_count: number }
export interface ToolReply { text: string; data?: object }

export type BrainErrorCode = "invalid_input" | "page_not_found" | "page_protected" | "vault_full";
export const BRAIN_ERROR_STATUS: Record<BrainErrorCode, number>;
export interface BrainError { error: BrainErrorCode; message: string }
export function brainError(error: BrainErrorCode, message: string): BrainError;
export function isBrainError(value: unknown): value is BrainError;
export type Rpc<T>; // a Durable Object stub typed from the class
```

`BrainSummary` has `today` (`YYYY-MM-DD`) and `time` (`HH:MM`) in Europe/London, `pages` newest first and at most `MAX_SUMMARY_PAGES` (50), and `remembered` as plain lines, newest last and at most `MAX_SUMMARY_REMEMBERED` (40).

### Auth modules

```ts
// src/time.ts
export const TIME_ZONE = "Europe/London";
export function londonDate(at: Date | string): string;
export function londonTime(at: Date | string): string;
export function longDay(date: string): string;  // "Tuesday 15 December 2026"
export function shortDay(date: string): string; // "Tue 15 Dec"
export function isDate(value: string): boolean;
export function addDays(date: string, days: number): string;

// src/ids.ts
export const ID_PATTERN: RegExp; // /^[a-z]{2}_[a-z0-9]{10}$/
export function newId(prefix: string): string;
export function isId(value: string): boolean;

// src/http.ts
export const BASE_PATH = "/day32/api";
export function isApiPath(pathname: string): boolean;
export function json(body: unknown, status?: number, headers?: HeadersInit): Response;
export function error(status: number, code: string, extra?: Record<string, unknown>, headers?: HeadersInit): Response;
export class HttpError extends Error { constructor(status: number, code: string, extra?: Record<string, unknown>); toResponse(): Response }
export function readJson(request: Request, maxBytes: number): Promise<unknown>;
export function isPlainObject(value: unknown): value is Record<string, unknown>;
export function parseInput<S extends z.ZodType>(schema: S, input: unknown): z.infer<S>;
export function brainErrorResponse(e: BrainError): Response;
export function methodNotAllowed(allow: string): Response;

// src/hosts.ts
export const PROTECTED_RESOURCE_METADATA = "/.well-known/oauth-protected-resource";
export function wantsPage(request: Request): boolean;
export function routeHost(request: Request, mcpResource: string): Request;
export function isInstallPage(url: URL, mcpResource: string): boolean;

// src/workos.ts
export function authenticate(request: Request, clientId: string): Promise<string | null>;
export function deleteWorkosUser(userId: string, apiKey: string): Promise<boolean>;
export interface WorkosSignIn { userId: string; email?: string; sessionId: string }
export function exchangeWorkosCode(code: string, clientId: string, apiKey: string): Promise<WorkosSignIn | null>;
// plus workosIssuer, workosJwksUrl, workosUserUrl, workosAuthenticateUrl, workosLogoutUrl, workosAuthorizeUrl

// src/mcp/signin.ts
export const AUTHORIZE_PATH = "/authorize";
export const CALLBACK_PATH = "/callback";
export const ACCOUNT_PATH = "/account";
export const SWITCH_ACCOUNT_PATH = "/switch-account";
export type SignInEnv = Env & { OAUTH_PROVIDER: OAuthHelpers };
export interface McpProps extends Record<string, unknown> { sub: string; client?: string }
export function signIn(request: Request, env: SignInEnv): Promise<Response | null>;
export function revokeMcpGrants(oauth: OAuthHelpers, userId: string): Promise<void>;
```

### Brain modules

```ts
// src/brain.ts
export function prepare(sql: SqlStorage, now: string, recallIndexVersion?: number): void;
export class LearnerBrain extends DurableObject<Env> {
  get sql(): SqlStorage;
  init(): void;
  wipe(): Promise<void>;
  summary(): BrainSummary;
  recall(query: string): RecallHit[];
  readPage(path: string): Page | BrainError;
  remember(fact: string): RememberResult;
  writePage(input: WritePageInput): WritePageResult | BrainError;
}
export type Brain = Rpc<LearnerBrain>;
export function brainFor(env: Pick<Env, "LEARNER_BRAIN">, userId: string): Brain;

// src/schema.ts
export const SCHEMA_VERSION: number;
export const RECALL_INDEX_VERSION: number;
export function migrate(sql: SqlStorage, now: string, to?: number): number;

// src/memory/wikilinks.ts
export function resolveLink(target: string): string | null;
export function parseWikilinks(body: string): string[];
export function wikilink(path: string, label?: string): string;

// src/memory/documents.ts
export interface RecallDocument { source: RecallHit["source"]; key: string; ref: string; text: string }
export function allDocuments(sql: SqlStorage): RecallDocument[];

// src/memory/recall-fts.ts
export interface ScoredHit extends RecallHit { score: number; at?: number }
export const queryTerms: (query: string) => string[];
export function syncDocument(sql: SqlStorage, source: RecallDocument["source"], key: string, doc: RecallDocument | null): void;
export const indexDocument: (sql: SqlStorage, doc: RecallDocument) => void;
export function replaceIndex(sql: SqlStorage, docs: RecallDocument[]): void;
export const matchExpression: (terms: string[]) => string;
export function searchFts(sql: SqlStorage, query: string, limit: number): ScoredHit[];

// src/memory/recall.ts
export const MAX_RECALL_HITS = 6;
export function cut(text: string, at?: number): string;
export function recall(sql: SqlStorage, query: string): RecallHit[];
export function rebuildRecallIndex(sql: SqlStorage): void;
export function renderRecall(hits: RecallHit[]): string;

// src/memory/vault.ts
export const MAX_VERSIONS_PER_PAGE = 50;
export interface VaultFile { body: string; updated_at: string }
export function readFile(sql: SqlStorage, path: string): VaultFile | null;
export function writeFile(sql: SqlStorage, path: string, body: string, now: string, actor: string): void;
export function editSection(body: string, heading: string, edit: (lines: string[]) => string[]): string;
export function sectionLines(body: string, heading: string): string[];
export function entryText(line: string): string;
export function pageTitle(path: string, body: string): string;
export function pageSummary(body: string): string;
export function rebuildLinks(sql: SqlStorage): void;
export function linkedFrom(sql: SqlStorage, path: string): string[];
export function listPages(sql: SqlStorage): PageSummary[];
export function versionsOf(sql: SqlStorage, path: string): PageVersion[];
export const pageDocument: (path: string, body: string) => RecallDocument;
export function pageDocuments(sql: SqlStorage): RecallDocument[];

// src/memory/remember.ts
export const MEMORY_MD = "MEMORY.md";
export const REMEMBERED = "Remembered";
export function remember(sql: SqlStorage, fact: string, now: Date): RememberResult;
export function rememberedLines(sql: SqlStorage): string[];

// src/memory/pages.ts
export const MAX_PAGES = 200;
export function readPage(sql: SqlStorage, path: string): Page | BrainError;
export function writePage(sql: SqlStorage, input: WritePageInput, now: string, actor: string): WritePageResult | BrainError;
export function renderPage(page: Page): string;

// src/memory/summary.ts
export const MAX_SUMMARY_PAGES = 50;
export const MAX_SUMMARY_REMEMBERED = 40;
export function buildSummary(sql: SqlStorage, now: Date): BrainSummary;
export function renderSummary(summary: BrainSummary): string;
```

`LearnerBrain` has no alarm and makes no model call.

### MCP modules

```ts
// src/mcp/api.ts
export function describedInputs<S extends z.ZodObject>(schema: S, wording: { inputs: Record<string, string> }): S;
export const API_TYPES: string;
export function brainApi(brain: Brain, onCall?: (name: ApiName) => void): Record<ApiName, (input?: unknown) => Promise<unknown>>;
export interface ScriptRun extends ExecuteResult { calls: ApiName[] }
export function runScript(code: string, brain: Brain, loader: WorkerLoader): Promise<ScriptRun>;

// src/mcp/server.ts
export function renderScriptRun(run: ScriptRun): string;
export function createServer(): McpServer; // "day32-mcp", version "0.1.0", SERVER_INSTRUCTIONS
export const mcpHandler: ReturnType<typeof createMcpHandler>;

// src/mcp/screen.ts
export const SCREEN_URI = "ui://day32/screen.html";
export const SCREEN_TOOL_META: { ui: { resourceUri: string }; [RESOURCE_URI_META_KEY]: string };
export type Register = <S extends z.ZodObject>(
  tool: ToolWording,
  schema: S,
  run: (brain: Brain, input: z.infer<S>) => Promise<ToolReply | BrainError>,
  meta?: Record<string, unknown>,
) => void;
export function renderScreen(state: ScreenState): string;
export function registerScreen(server: McpServer, register: Register): void;

// src/mcp/screen-html.generated.ts (built, gitignored)
export const SCREEN_HTML: string;
```

The signed-in brain in a tool is `brainFor(env, getMcpAuthContext().props.sub)`. `screen/main.ts` connects an `App` from `@modelcontextprotocol/ext-apps`, draws the `ScreenState` from each tool result, and has a refresh button that calls `screen_refresh`.

### src/testing.ts

```ts
export interface TokenOptions { sub?: string; issuer?: string; expiresAt?: number; key?: CryptoKey }
export function signToken(options?: TokenOptions): Promise<string>;
export const otherKey: Promise<CryptoKey>;
export interface WorkosMock { deletedUsers: string[]; deleteStatus: number; codes: Map<string, string> }
export function mockWorkos(): WorkosMock;
export const fakeUser: () => string;
export function api(path: string, opts?: { sub?: string | null; method?: string; body?: unknown }): Promise<Response>;
export const stubFor: (sub: string) => DurableObjectStub<LearnerBrain>;
export function withSql<T>(fn: (sql: SqlStorage) => T | Promise<T>): Promise<T>;
export const MCP_ORIGIN: string;
export const CLIENT_REDIRECT_URI = "https://client.example/callback";
export function cookiesFrom(...responses: Response[]): string;
export function accountAction(html: string): string;
export function registerMcpClient(): Promise<string>;
export function pkce(): Promise<{ verifier: string; challenge: string }>;
export function authorizeUrl(clientId: string, challenge: string): string;
export const consentHandle: (html: string) => string;
export function signInToMcp(sub: string, workos: WorkosMock): Promise<string>;
export interface JsonRpcResponse { id: number; result?: any; error?: { code: number; message: string } }
export function callMcp(token: string | null, method: string, params?: Record<string, unknown>): Promise<Response & { rpc: () => Promise<JsonRpcResponse> }>;
```

`mockWorkos` spies on `fetch` and throws on any other outbound request, so tests never reach the network.
