import type { DatabaseSync } from "node:sqlite";
import { plainPreviewText } from "../src/lib/plain-preview.ts";

export interface SearchHit {
  threadId: string;
  messageId: string;
  at: number;
  role: string;
  kind: string;
  snippet: string;
  matchStart: number;
  matchLength: number;
  from?: string;
}

const searchableText = (row: "new" | "messages") =>
  `CASE WHEN ${row}.kind = 'text' THEN ${row}.text ` +
  `WHEN ${row}.kind = 'activity' AND json_valid(${row}.json) THEN json_extract(${row}.json, '$.tool.name') END`;

/**
 * A trigram index of what search can match: a text message's text and an activity's tool name. It is contentless
 * with detail=none, so it stores only which rows hold each trigram, and it only narrows a search to candidate rows:
 * the search query's own comparison decides every match. SQLite's case folding is older than JavaScript's, so a
 * search names each trigram as it can be written rather than relying on it. The triggers use SQLite built-ins only, so
 * an older dusk bot can still write to a database this one opened.
 */
export function ensureMessageSearchIndex(database: DatabaseSync): void {
  const existed = database.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'messages_search'").get();
  if (existed) return;
  database.exec("BEGIN IMMEDIATE");
  try {
    dropMessageSearchIndex(database);
    database.exec(`
      CREATE VIRTUAL TABLE messages_search USING fts5(
        body, content='', contentless_delete=1, tokenize='trigram case_sensitive 0', detail=none
      );
      CREATE TRIGGER messages_search_ai AFTER INSERT ON messages BEGIN
        INSERT INTO messages_search(rowid, body) SELECT new.rowid, ${searchableText("new")} WHERE ${searchableText("new")} IS NOT NULL;
      END;
      CREATE TRIGGER messages_search_ad AFTER DELETE ON messages BEGIN
        DELETE FROM messages_search WHERE rowid = old.rowid;
      END;
      CREATE TRIGGER messages_search_au AFTER UPDATE ON messages BEGIN
        DELETE FROM messages_search WHERE rowid = old.rowid;
        INSERT INTO messages_search(rowid, body) SELECT new.rowid, ${searchableText("new")} WHERE ${searchableText("new")} IS NOT NULL;
      END;
      INSERT INTO messages_search(rowid, body)
        SELECT rowid, ${searchableText("messages")} FROM messages WHERE ${searchableText("messages")} IS NOT NULL;
    `);
    database.exec("COMMIT");
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
}

/** Security: a deleted row's trigrams stay in a contentless index until its segments merge, so a copy that must not
 * hold removed messages' words drops the index; ensureMessageSearchIndex builds it again from the rows left. */
export function dropMessageSearchIndex(database: DatabaseSync): void {
  database.exec(`
    DROP TRIGGER IF EXISTS messages_search_ai;
    DROP TRIGGER IF EXISTS messages_search_ad;
    DROP TRIGGER IF EXISTS messages_search_au;
    DROP TABLE IF EXISTS messages_search;
  `);
}

let writtenForms: Map<string, string[]> | null = null;

/** Every character whose toLowerCase() is the key, the key included. toLowerCase() also lowers "İ" to "i" + U+0307,
 * so "İ" stands for an "i" that ends a window, and lowers "Σ" to "ς" at the end of a word. */
function formsThatLowerTo(character: string): readonly string[] {
  if (!writtenForms) {
    writtenForms = new Map([["i", ["i", "İ"]], ["ς", ["ς", "Σ"]]]);
    for (let code = 0; code <= 0x10ffff; code++) {
      if (code === 0xd800) code = 0xe000;
      const written = String.fromCodePoint(code), lowered = written.toLowerCase();
      if (lowered === written || Array.from(lowered).length !== 1) continue;
      const forms = writtenForms.get(lowered) ?? [lowered];
      writtenForms.set(lowered, [...forms, written]);
    }
  }
  return writtenForms.get(character) ?? [character];
}

const MAX_WINDOWS = 8;

/**
 * The FTS5 query a row must answer to hold the lowercased needle: for each of up to eight three-character windows,
 * any way those characters can be written. Null when the needle is under three characters or holds U+0307, which
 * "İ" lowers into across two characters, so no single written trigram stands for it.
 */
export function trigramMatchQuery(needle: string): string | null {
  const characters = Array.from(needle);
  const windows = characters.length - 2;
  if (windows < 1 || needle.includes("\u0307")) return null;
  const starts = new Set(Array.from({ length: Math.min(windows, MAX_WINDOWS) }, (_, i) =>
    windows <= MAX_WINDOWS ? i : Math.round((i * (windows - 1)) / (MAX_WINDOWS - 1))));
  const groups = [...starts].map((start) => {
    let written = [""];
    for (const character of characters.slice(start, start + 3)) {
      written = written.flatMap((head) => formsThatLowerTo(character).map((form) => head + form));
    }
    return `(${written.map((trigram) => `"${trigram.replaceAll('"', '""')}"`).join(" OR ")})`;
  });
  return groups.join(" AND ");
}

/**
 * Whether a column, lowercased by JavaScript's toLowerCase() as the needle is, holds the needle. SQLite's own lower()
 * folds A-Z only, so "Привет" would never find "Привет" with it alone; it agrees with toLowerCase() on ASCII text, so
 * only a value with other characters (its byte length differs from its character length) pays for the JavaScript call.
 */
const holdsNeedle = (column: string) =>
  `(instr(lower(${column}), ?) > 0 OR (length(CAST(${column} AS BLOB)) <> length(${column}) AND instr(dusk_lower(${column}), ?) > 0))`;

export function searchMessagesInDatabase(database: DatabaseSync, query: string, limit = 40, threadId?: string): SearchHit[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  database.function("dusk_lower", { deterministic: true }, (value) => (typeof value === "string" ? value.toLowerCase() : null));
  // One conversation's rows are few and indexed by thread already; asking the trigram index first only adds its work.
  const trigrams = threadId ? null : trigramMatchQuery(needle);
  const scope = threadId ? "thread_id = ? AND " : "";
  const candidates = trigrams ? "rowid IN (SELECT rowid FROM messages_search WHERE messages_search MATCH ?) AND " : "";
  const statement = database.prepare(
    "SELECT thread_id, id, at, role, kind, text, json_extract(json, '$.tool.name') AS tool_name, json_extract(json, '$.from.name') AS from_name FROM messages " +
      `WHERE ${scope}${candidates}((kind = 'text' AND text IS NOT NULL AND ${holdsNeedle("text")}) ` +
      `   OR (kind = 'activity' AND tool_name IS NOT NULL AND tool_name NOT LIKE 'recovery:%' AND ${holdsNeedle("tool_name")})) ` +
      "ORDER BY at DESC LIMIT ?",
  );
  const parameters = [...(threadId ? [threadId] : []), ...(trigrams ? [trigrams] : []), needle, needle, needle, needle, limit];
  const rows = statement.all(...parameters) as Array<{
    thread_id: string;
    id: string;
    at: number;
    role: string;
    kind: string;
    text: string | null;
    tool_name: string | null;
    from_name: string | null;
  }>;
  return rows.map((row) => {
    const raw = row.kind === "activity" ? (row.tool_name ?? "") : (row.text ?? "");
    // a person reads the words, not the markdown around them; the raw text stays when flattening hides the match
    const plain = row.kind === "activity" ? raw : plainPreviewText(raw);
    const haystack = plain.toLowerCase().includes(needle) ? plain : raw;
    const hitAt = Math.max(0, haystack.toLowerCase().indexOf(needle));
    const start = Math.max(0, hitAt - 60);
    const end = Math.min(haystack.length, hitAt + needle.length + 90);
    const head = start > 0 ? "…" : "";
    const body = haystack.slice(start, end).replace(/\s+/g, " ").trim();
    const snippet = head + body + (end < haystack.length ? "…" : "");
    const folded = needle.replace(/\s+/g, " ");
    const matchStart = snippet.toLowerCase().indexOf(folded);
    return {
      threadId: row.thread_id,
      messageId: row.id,
      at: row.at,
      role: row.role,
      kind: row.kind,
      snippet,
      matchStart: matchStart < 0 ? head.length : matchStart,
      matchLength: matchStart < 0 ? 0 : folded.length,
      ...(row.from_name ? { from: row.from_name } : {}),
    };
  });
}
