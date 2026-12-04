// Types for the guard helpers, so tests/unit/guards.test.ts typechecks. Owner: qa-engineer.
export interface Violation {
  line?: number;
  rule?: string;
  message: string;
}
export const PINNED_BOOKING_FIELDS: string[];
export const PINNED_QUESTIONNAIRE_FIELDS: string[];
export const BANNED_SERVER_SHARED_TOKENS: string[];
export const D007: {
  depositPercent: number;
  fixed: Record<
    "headshots" | "headshots-rush" | "engagement" | "family" | "graduation" | "adult-birthday" | "baby-toddler" | "kids-birthday" | "real-estate",
    { name: string; total: number; deposit: number; balance: number; price: string; depositLine: string; balanceLine: string }
  >;
  quote: { id: string; name: string };
};
export function relativeImportSpecs(text: string, fileName: string): string[];
export function importChainTo(readFile: (p: string) => string | null | undefined, starts: string[], target: string): string[] | null;
export function scanBannedTokens(text: string, fileName: string): Violation[];
export const BANNED_SERVER_SHARED_STRINGS: string[];
export function scanDangerousStrings(text: string, fileName: string, words?: string[]): Violation[];
export function runtimeImportClosure(readFile: (p: string) => string | null | undefined, starts: string[]): string[];
export function loadPathPolicy(pathsTsSource: string): Promise<{ SERVER_RUNTIME_SOURCES: readonly string[]; isDenied: (p: string) => boolean; WRITE_DENY: readonly RegExp[] }>;
export function valueImports(text: string, fileName: string): { line: number; spec: string; kind: string }[];
export function scanDangerousHtml(text: string, fileName: string): Violation[];
export function scanInlineStyleTs(text: string, fileName: string): Violation[];
export function scanInlineStyleHtml(html: string): Violation[];
export function scanStatusText(text: string, fileName: string): Violation[];
export function scanHostsTs(text: string, fileName: string, relPath: string): Violation[];
export function scanSecrets(text: string): Violation[];
export function scanViteSecrets(text: string): Violation[];
export function scanServerEnvNames(text: string, fileName?: string): Violation[];
export function parseForms(html: string): Record<string, { attrs: Record<string, string>; hidden: boolean; fields: string[]; line: number }>;
export function diffFieldLists(actual: string[], expected: string[], a: string, b: string): Violation[];
export function scanSwSourceConsoleRefs(text: string): Violation[];
export function scanSwBuiltConsoleRefs(js: string): Violation[];
export function hasEsmExport(js: string): boolean;
export function scanCsp(toml: string): Violation[];
export const REPLY_CSP_PATHS: string[];
export const REPLY_CSP: string;
export function replyCspMissing(toml: string): Violation[];
export function extractConstStringArray(text: string, name: string): string[] | null;
export function extractObjectConst(text: string, name: string): Record<string, unknown> | null;

// H-3, L-5 (security round 2)
export const DIST_EXPECTED: RegExp[];
export const ENV_DUMP_NAMES: string[];
export function unexpectedDistFiles(relPaths: string[]): string[];
export function scanEnvDump(text: string): Violation[];
export function extractDataUrls(text: string): { index: number; mime: string; header: string; base64: boolean; bytes: Buffer; text: string }[];
export function expandDistText(text: string, label?: string, depth?: number): { label: string; text: string }[];
export function scanDataUrlTypes(text: string): Violation[];
export function distContentRules(entries: { path: string; bytes: Uint8Array | Buffer }[]): { id: string; description: string; violations: { file: string; line: number; message: string }[]; checked: number }[];
export function scanViteConfigConfinement(text: string, fileName?: string): Violation[];
export function scanImportExtensions(text: string, fileName: string): Violation[];

// Phase 1 client accounts (D-009 A2)
export const SUPABASE_HOST: string;
export const SUPABASE_CONFIG_FILE: string;
export const SUPABASE_BANNED_ENV_NAMES: string[];
export const EXPECTED_CONNECT_SRC: string[];
export const RESTRICTED_HOSTS: Record<string, string[]>;
export function scanJwtLine(line: string): Violation[];
export function scanSupabaseHost(text: string, relPath: string): Violation[];
export function scanPublishableKey(text: string, relPath: string): Violation[];
export function scanSupabaseEnvNames(text: string, fileName?: string): Violation[];
export function scanHiddenChars(text: string): Violation[];
export function mainEntryClosure(entries: { path: string; bytes: Uint8Array | Buffer }[]): { found: boolean; entries: string[]; closure: Set<string> };
export function distSupabaseRule(entries: { path: string; bytes: Uint8Array | Buffer }[]): { id: string; description: string; violations: { file: string; line: number; message: string }[]; checked: number };
export function scanServerEnvNames_raw(text: string): Violation[];

export const LAZY_AUTH_ORIGIN: string;
export function stripLazyAuthUrls(text: string, inMainClosure: boolean): string;
export function scanHostsRaw(text: string, relPath: string, opts?: { stripHtmlComments?: boolean; stripCssComments?: boolean }): Violation[];
export function unexpectedSrcFiles(paths: string[]): string[];

export const AUTH_LOADER_FILE: string;
export function scanAuthIsolation(text: string, relPath: string): Violation[];

export const REPLY_DIR: string;
export const REPLY_LINK_FILE: string;
export const REPLY_LINK_IMPORTERS: string[];
export const REPLY_BANNED_NAMES: string[];
export const REPLY_BANNED_PROPS: string[];
export const REPLY_DIST_MAX_BYTES: number;
export const REPLY_DIST_MARKERS: RegExp[];
export function scanReplyImports(text: string, relPath: string): { line: number; message: string }[];
export function scanReplyLinkImporters(text: string, relPath: string): { line: number; message: string }[];
export function scanReplyBannedApis(text: string, relPath: string): { line: number; message: string }[];
export function scanReplyHtml(html: string): { line: number; message: string }[];
export function scanReplyCss(css: string): { line: number; message: string }[];
export function distReplyRule(entries: { path: string; bytes: Uint8Array | Buffer }[], opts?: { foreignLiterals?: string[]; polyfillSha256?: string }): { id: string; description: string; violations: { file: string; line: number; message: string }[]; checked: number };
export const REPLY_HEADERS: Record<string, string>;
export const VITE_POLYFILL_SHA256: string;
export function scanReplyMetaCsp(html: string): { line: number; message: string }[];
export function sourceLiterals(text: string, fileName: string): string[];
