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

const searchableText = (row: "new" | "old" | "messages") =>
  `CASE ${row}.kind WHEN 'text' THEN ${row}.text WHEN 'activity' THEN json_extract(${row}.json, '$.tool.name') END`;

/**
 * A trigram index of what search can match: a text message's text and an activity's tool name. It is contentless
 * with detail=none, so it stores only which rows hold each trigram (about 15% of the text's size) and narrows a
 * search to candidate rows; the LIKE in the search query still decides every match.
 */
export function ensureMessageSearchIndex(database: DatabaseSync): void {
  const existed = database.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'messages_search'").get();
  if (existed) return;
  database.exec("BEGIN IMMEDIATE");
  try {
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

/** Every three-character window of the needle as one quoted FTS5 term, all required; null when the needle is shorter. */
export function trigramMatchQuery(needle: string): string | null {
  const characters = Array.from(needle);
  const terms = new Set<string>();
  for (let start = 0; start + 3 <= characters.length; start++) {
    terms.add(`"${characters.slice(start, start + 3).join("").replaceAll('"', '""')}"`);
  }
  return terms.size ? [...terms].join(" ") : null;
}

export function searchMessagesInDatabase(database: DatabaseSync, query: string, limit = 40, threadId?: string): SearchHit[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  // SQLite's own lower() and LIKE fold ASCII letters only, so "Привет" would never find "Привет".
  database.function("dusk_lower", { deterministic: true }, (value) => (typeof value === "string" ? value.toLowerCase() : null));
  // "İ".toLowerCase() is "i" + U+0307, a pair no indexed text holds, so such a needle reads every row.
  const trigrams = needle.includes("̇") ? null : trigramMatchQuery(needle);
  const scope = threadId ? "thread_id = ? AND " : "";
  const candidates = trigrams ? "rowid IN (SELECT rowid FROM messages_search WHERE messages_search MATCH ?) AND " : "";
  const statement = database.prepare(
    "SELECT thread_id, id, at, role, kind, text, json_extract(json, '$.tool.name') AS tool_name, json_extract(json, '$.from.name') AS from_name FROM messages " +
      `WHERE ${scope}${candidates}((kind = 'text' AND text IS NOT NULL AND instr(dusk_lower(text), ?) > 0) ` +
      "   OR (kind = 'activity' AND tool_name IS NOT NULL AND tool_name NOT LIKE 'recovery:%' AND instr(dusk_lower(tool_name), ?) > 0)) " +
      "ORDER BY at DESC LIMIT ?",
  );
  const parameters = [...(threadId ? [threadId] : []), ...(trigrams ? [trigrams] : []), needle, needle, limit];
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
