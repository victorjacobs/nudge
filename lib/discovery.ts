import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import type { DatabaseSync as SQLiteDatabase } from "node:sqlite";
import { getArchiveRoot, listContacts, listSessions, ownerAddress, readSession, type Contact, type Message, type Session } from "@/lib/archive";

const indexVersion = "3";

type IndexState = {
  running: boolean;
  phase: string;
  processedSessions: number;
  totalSessions: number;
  failedSessions: number;
  error: string;
};

export type DiscoveryStatus = IndexState & {
  ready: boolean;
  indexedSessions: number;
  indexedMessages: number;
  lastIndexedAt: string | null;
};

export type SessionCard = {
  id: string;
  contactId: string;
  contactLabel: string;
  date: string;
  messageCount: number;
  preview: string;
  durationMinutes: number;
  linkCount: number;
  rapidCount: number;
  gapDays?: number;
};

type DiscoveryGlobal = typeof globalThis & { nudgeIndexState?: IndexState };
const discoveryGlobal = globalThis as DiscoveryGlobal;
const indexState = discoveryGlobal.nudgeIndexState ?? {
  running: false,
  phase: "Idle",
  processedSessions: 0,
  totalSessions: 0,
  failedSessions: 0,
  error: "",
};
discoveryGlobal.nudgeIndexState = indexState;

async function databasePath() {
  const root = await getArchiveRoot();
  const fingerprint = createHash("sha256").update(root).digest("hex").slice(0, 16);
  const indexDirectory = path.join(process.cwd(), ".nudge");
  await fs.mkdir(indexDirectory, { recursive: true, mode: 0o700 });
  await fs.chmod(indexDirectory, 0o700);

  return path.join(indexDirectory, `archive-${fingerprint}.sqlite`);
}

function initializeDatabase(database: SQLiteDatabase) {
  database.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS metadata (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS contacts (
      id TEXT PRIMARY KEY,
      fallback_name TEXT NOT NULL,
      display_name TEXT NOT NULL,
      session_count INTEGER NOT NULL,
      first_year INTEGER,
      last_year INTEGER
    );
    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      contact_id TEXT NOT NULL,
      contact_label TEXT NOT NULL,
      contact_label_source TEXT NOT NULL,
      date TEXT NOT NULL,
      format TEXT NOT NULL,
      size INTEGER NOT NULL,
      mtime_ms REAL NOT NULL,
      message_count INTEGER NOT NULL,
      preview TEXT NOT NULL,
      duration_minutes INTEGER NOT NULL,
      link_count INTEGER NOT NULL,
      rapid_count INTEGER NOT NULL,
      late_night INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY,
      session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
      contact_id TEXT NOT NULL,
      position INTEGER NOT NULL,
      sender TEXT NOT NULL,
      alias TEXT NOT NULL,
      alias_source TEXT NOT NULL,
      time TEXT NOT NULL,
      body TEXT NOT NULL,
      direction TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS contact_aliases (
      contact_id TEXT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
      alias TEXT NOT NULL,
      first_seen TEXT NOT NULL,
      last_seen TEXT NOT NULL,
      occurrences INTEGER NOT NULL,
      session_count INTEGER NOT NULL,
      direct_occurrences INTEGER NOT NULL,
      status_occurrences INTEGER NOT NULL,
      PRIMARY KEY (contact_id, alias)
    );
    CREATE VIRTUAL TABLE IF NOT EXISTS messages_fts USING fts5(
      body,
      alias,
      contact_id,
      tokenize = 'unicode61 remove_diacritics 2'
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_contact_date ON sessions(contact_id, date);
    CREATE INDEX IF NOT EXISTS idx_sessions_date ON sessions(date);
    CREATE INDEX IF NOT EXISTS idx_messages_session_position ON messages(session_id, position);
    CREATE INDEX IF NOT EXISTS idx_messages_contact ON messages(contact_id);
  `);
}

function resetDatabase(database: SQLiteDatabase) {
  database.exec(`
    DROP TABLE IF EXISTS messages_fts;
    DROP TABLE IF EXISTS contact_aliases;
    DROP TABLE IF EXISTS messages;
    DROP TABLE IF EXISTS sessions;
    DROP TABLE IF EXISTS contacts;
    DROP TABLE IF EXISTS metadata;
  `);
  initializeDatabase(database);
}

async function openDatabase() {
  const { DatabaseSync } = await import("node:sqlite");
  const database = new DatabaseSync(await databasePath());
  database.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS metadata (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);
  const storedVersion = (database.prepare("SELECT value FROM metadata WHERE key = 'index_version'").get() as { value: string } | undefined)?.value;
  if (storedVersion === indexVersion) initializeDatabase(database);

  return database;
}

function timeInSeconds(time: string) {
  const match = time.match(/^(\d{2}):(\d{2}):(\d{2})/);
  if (!match) return null;

  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
}

function sessionMetrics(messages: Message[], fallbackLabel: string, sessionDate: string) {
  const conversationalMessages = messages.filter((message) => message.direction !== "system");
  const times = conversationalMessages
    .map((message) => timeInSeconds(message.time))
    .filter((time): time is number => time !== null);
  const rapidCount = times.slice(1).reduce((count, time, index) => {
    const gap = time - times[index];
    return count + (gap >= 0 && gap <= 45 ? 1 : 0);
  }, 0);
  const firstTime = times[0];
  const lastTime = times.at(-1);
  const durationMinutes = firstTime !== undefined && lastTime !== undefined
    ? Math.max(0, Math.round((lastTime - firstTime) / 60))
    : 0;
  const labelledMessage = conversationalMessages.find((message) => message.direction === "incoming" && message.alias);
  const contactLabel = labelledMessage?.alias ?? fallbackLabel;
  const contactLabelSource = labelledMessage?.aliasSource ?? (labelledMessage?.alias ? "message" : "fallback");
  const preview = conversationalMessages[0]?.body.slice(0, 220) ?? "";
  const linkCount = conversationalMessages.reduce(
    (count, message) => count + (message.body.match(/(?:https?:\/\/|www\.)/gi)?.length ?? 0),
    0,
  );
  const datedHour = Number(sessionDate.slice(11, 13));
  const firstHour = Number.isFinite(datedHour) && sessionDate.slice(11, 16) !== "00:00"
    ? datedHour
    : firstTime === undefined ? null : Math.floor(firstTime / 3600);

  return {
    contactLabel,
    contactLabelSource,
    preview,
    messageCount: conversationalMessages.length,
    durationMinutes,
    linkCount,
    rapidCount,
    lateNight: firstHour !== null && (firstHour >= 23 || firstHour <= 3) ? 1 : 0,
  };
}

function deleteSession(database: SQLiteDatabase, sessionId: string) {
  database.prepare("DELETE FROM messages_fts WHERE rowid IN (SELECT id FROM messages WHERE session_id = ?)").run(sessionId);
  database.prepare("DELETE FROM messages WHERE session_id = ?").run(sessionId);
  database.prepare("DELETE FROM sessions WHERE id = ?").run(sessionId);
}

function insertSession(
  database: SQLiteDatabase,
  contactId: string,
  fallbackLabel: string,
  session: Session,
  messages: Message[],
) {
  const metrics = sessionMetrics(messages, fallbackLabel, session.date);

  database.exec("BEGIN IMMEDIATE");
  try {
    deleteSession(database, session.id);
    database.prepare(`
      INSERT INTO sessions (
        id, contact_id, contact_label, contact_label_source, date, format, size, mtime_ms, message_count,
        preview, duration_minutes, link_count, rapid_count, late_night
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      session.id,
      contactId,
      metrics.contactLabel,
      metrics.contactLabelSource,
      session.date,
      session.format,
      session.size,
      session.mtimeMs,
      metrics.messageCount,
      metrics.preview,
      metrics.durationMinutes,
      metrics.linkCount,
      metrics.rapidCount,
      metrics.lateNight,
    );

    const insertMessage = database.prepare(`
      INSERT INTO messages (session_id, contact_id, position, sender, alias, alias_source, time, body, direction)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertSearch = database.prepare(
      "INSERT INTO messages_fts (rowid, body, alias, contact_id) VALUES (?, ?, ?, ?)",
    );

    for (const [position, message] of messages.entries()) {
      const result = insertMessage.run(
        session.id,
        contactId,
        position,
        message.sender,
        message.alias ?? "",
        message.aliasSource ?? "",
        message.time,
        message.body,
        message.direction,
      );
      if (message.direction !== "system") {
        insertSearch.run(result.lastInsertRowid, message.body, message.alias ?? "", contactId);
      }
    }

    database.exec("COMMIT");
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
}

function rebuildContactIdentities(database: SQLiteDatabase, contacts: Contact[]) {
  database.exec("BEGIN IMMEDIATE");
  try {
    database.exec("DELETE FROM contact_aliases; DELETE FROM contacts;");
    const insertContact = database.prepare(`
      INSERT INTO contacts (id, fallback_name, display_name, session_count, first_year, last_year)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    for (const contact of contacts) {
      insertContact.run(
        contact.id,
        contact.displayName,
        contact.displayName,
        contact.sessionCount,
        contact.firstYear,
        contact.lastYear,
      );
    }

    database.exec(`
      INSERT INTO contact_aliases (
        contact_id, alias, first_seen, last_seen, occurrences, session_count,
        direct_occurrences, status_occurrences
      )
      SELECT
        m.contact_id,
        trim(m.alias),
        MIN(s.date),
        MAX(s.date),
        COUNT(*),
        COUNT(DISTINCT m.session_id),
        SUM(CASE WHEN m.alias_source = 'message' THEN 1 ELSE 0 END),
        SUM(CASE WHEN m.alias_source = 'status' THEN 1 ELSE 0 END)
      FROM messages m
      JOIN sessions s ON s.id = m.session_id
      WHERE m.direction = 'incoming'
        AND trim(m.alias) <> ''
        AND lower(trim(m.alias)) <> lower(m.contact_id)
      GROUP BY m.contact_id, trim(m.alias);

      UPDATE contacts
      SET
        session_count = (
          SELECT COUNT(*) FROM sessions WHERE sessions.contact_id = contacts.id
        ),
        first_year = (
          SELECT CAST(MIN(substr(date, 1, 4)) AS INTEGER) FROM sessions WHERE sessions.contact_id = contacts.id
        ),
        last_year = (
          SELECT CAST(MAX(substr(date, 1, 4)) AS INTEGER) FROM sessions WHERE sessions.contact_id = contacts.id
        );

      UPDATE contacts
      SET display_name = COALESCE((
        SELECT alias
        FROM contact_aliases
        WHERE contact_aliases.contact_id = contacts.id
        ORDER BY session_count DESC, direct_occurrences DESC, occurrences DESC, last_seen DESC
        LIMIT 1
      ), fallback_name);

      UPDATE sessions
      SET
        contact_label = (
          SELECT display_name FROM contacts WHERE contacts.id = sessions.contact_id
        ),
        contact_label_source = 'derived'
      WHERE contact_label_source = 'fallback';
    `);
    database.exec("COMMIT");
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
}

async function buildIndex() {
  indexState.running = true;
  indexState.phase = "Scanning archive";
  indexState.processedSessions = 0;
  indexState.totalSessions = 0;
  indexState.failedSessions = 0;
  indexState.error = "";

  const database = await openDatabase();
  try {
    const contacts = await listContacts();
    const archiveSessions: Array<{ contactId: string; contactLabel: string; session: Session }> = [];
    for (const contact of contacts) {
      const sessions = await listSessions(contact.id);
      archiveSessions.push(...sessions.map((session) => ({
        contactId: contact.id,
        contactLabel: contact.displayName,
        session,
      })));
    }

    indexState.totalSessions = archiveSessions.length;
    indexState.phase = "Indexing conversations";

    const storedVersion = (database.prepare("SELECT value FROM metadata WHERE key = 'index_version'").get() as { value: string } | undefined)?.value;
    const storedOwner = (database.prepare("SELECT value FROM metadata WHERE key = 'owner_address'").get() as { value: string } | undefined)?.value;
    if (storedVersion !== indexVersion || storedOwner !== ownerAddress) {
      resetDatabase(database);
    }
    const existingRows = database.prepare("SELECT id, size, mtime_ms FROM sessions").all() as Array<{
      id: string;
      size: number;
      mtime_ms: number;
    }>;
    const existing = new Map(existingRows.map((row) => [row.id, row]));

    const currentIds = new Set(archiveSessions.map(({ session }) => session.id));

    for (const existingId of existing.keys()) {
      if (!currentIds.has(existingId)) deleteSession(database, existingId);
    }

    for (const { contactId, contactLabel, session } of archiveSessions) {
      const previous = existing.get(session.id);
      const unchanged = previous?.size === session.size && previous.mtime_ms === session.mtimeMs;
      if (!unchanged) {
        try {
          const { messages } = await readSession(session.id);
          insertSession(database, contactId, contactLabel, session, messages);
        } catch {
          indexState.failedSessions += 1;
        }
      }

      indexState.processedSessions += 1;
      if (indexState.processedSessions % 25 === 0) await new Promise((resolve) => setImmediate(resolve));
    }

    rebuildContactIdentities(database, contacts);
    const indexedAt = new Date().toISOString();
    database.prepare(`
      INSERT INTO metadata (key, value) VALUES ('last_indexed_at', ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `).run(indexedAt);
    database.prepare(`
      INSERT INTO metadata (key, value) VALUES ('index_version', ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `).run(indexVersion);
    database.prepare(`
      INSERT INTO metadata (key, value) VALUES ('owner_address', ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `).run(ownerAddress);
    database.exec("PRAGMA optimize");
    indexState.phase = "Ready";
  } finally {
    database.close();
    indexState.running = false;
  }
}

export function startIndexing() {
  if (!indexState.running) {
    void buildIndex().catch((error: unknown) => {
      indexState.error = error instanceof Error ? error.message : "Indexing failed";
      indexState.phase = "Failed";
      indexState.running = false;
    });
  }

  return indexState;
}

export async function getIndexStatus(): Promise<DiscoveryStatus> {
  let indexedSessions = 0;
  let indexedMessages = 0;
  let lastIndexedAt: string | null = null;
  let database: SQLiteDatabase | null = null;

  try {
    database = await openDatabase();
    const storedVersion = (database.prepare("SELECT value FROM metadata WHERE key = 'index_version'").get() as { value: string } | undefined)?.value;
    const storedOwner = (database.prepare("SELECT value FROM metadata WHERE key = 'owner_address'").get() as { value: string } | undefined)?.value;
    if (storedVersion === indexVersion && storedOwner === ownerAddress) {
      indexedSessions = Number((database.prepare("SELECT COUNT(*) AS count FROM sessions").get() as { count: number }).count);
      indexedMessages = Number((database.prepare("SELECT COUNT(*) AS count FROM messages WHERE direction <> 'system'").get() as { count: number }).count);
      lastIndexedAt = (database.prepare("SELECT value FROM metadata WHERE key = 'last_indexed_at'").get() as { value: string } | undefined)?.value ?? null;
    }
  } catch {
    // The index does not exist yet; the UI will offer to build it.
  } finally {
    database?.close();
  }

  return {
    ...indexState,
    ready: lastIndexedAt !== null,
    indexedSessions,
    indexedMessages,
    lastIndexedAt,
  };
}

function asSessionCards(rows: unknown[]) {
  return rows as SessionCard[];
}

async function readyDatabase() {
  const database = await openDatabase();
  const ready = database.prepare("SELECT value FROM metadata WHERE key = 'last_indexed_at'").get();
  const storedVersion = (database.prepare("SELECT value FROM metadata WHERE key = 'index_version'").get() as { value: string } | undefined)?.value;
  const storedOwner = (database.prepare("SELECT value FROM metadata WHERE key = 'owner_address'").get() as { value: string } | undefined)?.value;
  if (!ready || storedVersion !== indexVersion || storedOwner !== ownerAddress) {
    database.close();
    throw new Error("Build the discovery index first");
  }

  return database;
}

async function optionalReadyDatabase() {
  try {
    return await readyDatabase();
  } catch {
    return null;
  }
}

export async function listIndexedContacts(): Promise<Contact[] | null> {
  const database = await optionalReadyDatabase();
  if (!database) return null;

  try {
    return database.prepare(`
      SELECT
        id,
        display_name AS displayName,
        session_count AS sessionCount,
        first_year AS firstYear,
        last_year AS lastYear
      FROM contacts
      WHERE session_count > 0
      ORDER BY session_count DESC, id
    `).all() as Contact[];
  } finally {
    database.close();
  }
}

export async function listIndexedSessions(contactId: string): Promise<Session[] | null> {
  const database = await optionalReadyDatabase();
  if (!database) return null;

  try {
    return database.prepare(`
      SELECT
        id,
        date,
        substr(date, 1, 10) AS dateLabel,
        format,
        size,
        mtime_ms AS mtimeMs
      FROM sessions
      WHERE contact_id = ?
      ORDER BY date DESC
    `).all(contactId) as Session[];
  } finally {
    database.close();
  }
}

export async function readIndexedSession(sessionId: string) {
  const database = await optionalReadyDatabase();
  if (!database) return null;

  try {
    const exists = database.prepare("SELECT 1 FROM sessions WHERE id = ?").get(sessionId);
    if (!exists) return null;

    const messages = database.prepare(`
      SELECT
        sender,
        NULLIF(alias, '') AS alias,
        NULLIF(alias_source, '') AS aliasSource,
        time,
        body,
        direction
      FROM messages
      WHERE session_id = ?
      ORDER BY position
    `).all(sessionId) as Message[];

    return { messages, ownerAddress };
  } finally {
    database.close();
  }
}

const sessionColumns = `
  id,
  contact_id AS contactId,
  contact_label AS contactLabel,
  date,
  message_count AS messageCount,
  preview,
  duration_minutes AS durationMinutes,
  link_count AS linkCount,
  rapid_count AS rapidCount
`;

export async function discoveryFeed() {
  const database = await readyDatabase();
  try {
    const today = new Date();
    const monthDay = `${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
    const month = monthDay.slice(0, 2);
    let onThisDay = asSessionCards(database.prepare(`
      SELECT ${sessionColumns} FROM sessions
      WHERE substr(date, 6, 5) = ? AND message_count > 0
      ORDER BY date DESC LIMIT 8
    `).all(monthDay));
    let onThisDayExact = true;
    if (onThisDay.length === 0) {
      onThisDay = asSessionCards(database.prepare(`
        SELECT ${sessionColumns} FROM sessions
        WHERE substr(date, 6, 2) = ? AND message_count > 0
        ORDER BY RANDOM() LIMIT 8
      `).all(month));
      onThisDayExact = false;
    }

    const random = asSessionCards(database.prepare(`
      SELECT ${sessionColumns} FROM sessions
      WHERE message_count >= 3
      ORDER BY RANDOM() LIMIT 8
    `).all());
    const longest = asSessionCards(database.prepare(`
      SELECT ${sessionColumns} FROM sessions
      WHERE message_count > 0
      ORDER BY message_count DESC, duration_minutes DESC LIMIT 8
    `).all());
    const lateNight = asSessionCards(database.prepare(`
      SELECT ${sessionColumns} FROM sessions
      WHERE late_night = 1 AND message_count >= 3
      ORDER BY message_count DESC LIMIT 8
    `).all());
    const rapidFire = asSessionCards(database.prepare(`
      SELECT ${sessionColumns} FROM sessions
      WHERE rapid_count >= 3
      ORDER BY rapid_count DESC, message_count DESC LIMIT 8
    `).all());
    const linkHeavy = asSessionCards(database.prepare(`
      SELECT ${sessionColumns} FROM sessions
      WHERE link_count > 0
      ORDER BY link_count DESC, message_count DESC LIMIT 8
    `).all());
    const reunions = asSessionCards(database.prepare(`
      WITH gaps AS (
        SELECT
          ${sessionColumns},
          CAST(julianday(date) - julianday(LAG(date) OVER (PARTITION BY contact_id ORDER BY date)) AS INTEGER) AS gapDays
        FROM sessions
        WHERE message_count > 0
      )
      SELECT * FROM gaps WHERE gapDays >= 60 ORDER BY gapDays DESC LIMIT 8
    `).all());
    const timeline = database.prepare(`
      SELECT substr(date, 1, 7) AS month, COUNT(*) AS sessionCount, SUM(message_count) AS messageCount
      FROM sessions GROUP BY month ORDER BY month
    `).all();
    const contacts = database.prepare(`
      SELECT
        contacts.id,
        contacts.display_name AS label,
        contacts.session_count AS sessionCount,
        SUM(sessions.message_count) AS messageCount
      FROM contacts
      JOIN sessions ON sessions.contact_id = contacts.id
      GROUP BY contacts.id, contacts.display_name, contacts.session_count
      ORDER BY messageCount DESC
    `).all();
    const stats = database.prepare(`
      SELECT COUNT(*) AS sessionCount, COALESCE(SUM(message_count), 0) AS messageCount,
             COUNT(DISTINCT contact_id) AS contactCount, MIN(substr(date, 1, 4)) AS firstYear,
             MAX(substr(date, 1, 4)) AS lastYear
      FROM sessions
    `).get();

    return {
      stats,
      onThisDay,
      onThisDayExact,
      random,
      notable: { longest, lateNight, rapidFire, linkHeavy, reunions },
      timeline,
      contacts,
    };
  } finally {
    database.close();
  }
}

function searchExpression(query: string) {
  const terms = query.match(/[\p{L}\p{N}_@.]+/gu) ?? [];
  return terms.slice(0, 12).map((term) => `"${term.replaceAll('"', '""')}"*`).join(" AND ");
}

export async function searchDiscovery(query: string, contactId = "", year = "") {
  const expression = searchExpression(query);
  if (!expression) return [];

  const database = await readyDatabase();
  try {
    const conditions = ["messages_fts MATCH ?"];
    const parameters: Array<string | number> = [expression];
    if (contactId) {
      conditions.push("m.contact_id = ?");
      parameters.push(contactId);
    }
    if (year) {
      conditions.push("s.date LIKE ?");
      parameters.push(`${year}%`);
    }
    parameters.push(100);

    return database.prepare(`
      SELECT
        m.id AS messageId,
        m.session_id AS sessionId,
        m.contact_id AS contactId,
        s.contact_label AS contactLabel,
        s.date,
        m.time,
        m.sender,
        m.alias,
        snippet(messages_fts, 0, '', '', ' … ', 26) AS snippet
      FROM messages_fts
      JOIN messages m ON m.id = messages_fts.rowid
      JOIN sessions s ON s.id = m.session_id
      WHERE ${conditions.join(" AND ")}
      ORDER BY rank
      LIMIT ?
    `).all(...parameters);
  } finally {
    database.close();
  }
}
