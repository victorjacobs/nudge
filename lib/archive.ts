import { promises as fs } from "node:fs";
import path from "node:path";
import { load } from "cheerio";

const archiveRoot = process.env.MSN_LOG_DIR;
export const ownerAddress = process.env.MSN_ACCOUNT ?? "account@example.com";
export const profileName = process.env.MSN_PROFILE_NAME ?? ownerAddress.split("@")[0];

export type Contact = {
  id: string;
  displayName: string;
  sessionCount: number;
  firstYear: number | null;
  lastYear: number | null;
};

export type Session = {
  id: string;
  date: string;
  dateLabel: string;
  format: "HTML" | "XML";
  size: number;
  mtimeMs: number;
};

export type Message = {
  sender: string;
  alias?: string;
  aliasSource?: "message" | "status";
  time: string;
  body: string;
  direction: "incoming" | "outgoing" | "system";
};

function requireArchiveRoot() {
  if (!archiveRoot) throw new Error("MSN_LOG_DIR is not set. Run the app through direnv.");

  return path.resolve(/*turbopackIgnore: true*/ archiveRoot);
}

export async function getArchiveRoot() {
  return fs.realpath(requireArchiveRoot());
}

function extractSessionDate(name: string) {
  const match = name.match(/\((\d{4})[-|](\d{2})[-|](\d{2})(?:T(\d{2})[.:](\d{2})[.:](\d{2}))?/);
  if (!match) return null;

  const [, year, month, day, hour = "00", minute = "00", second = "00"] = match;
  return `${year}-${month}-${day}T${hour}:${minute}:${second}`;
}

function contactDisplayName(address: string) {
  return address.split("@")[0].replaceAll("_", " ") || address;
}

function cleanText(value: string) {
  return value
    .replaceAll("\u00a0", " ")
    .replaceAll("\ufffc", "")
    .replace(/\r/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function resolveSessionFile(relativePath: string): Promise<string | null> {
  const root = await getArchiveRoot();
  const candidate = path.resolve(/*turbopackIgnore: true*/ root, relativePath);
  if (!candidate.startsWith(`${root}${path.sep}`)) throw new Error("Invalid log path");

  const resolvedCandidate = await fs.realpath(candidate);
  if (!resolvedCandidate.startsWith(`${root}${path.sep}`)) throw new Error("Invalid log path");

  const candidateStat = await fs.stat(resolvedCandidate);
  if (!candidateStat.isDirectory()) return resolvedCandidate;

  const entries = await fs.readdir(resolvedCandidate);
  const xmlName = entries.find((entry) => entry.toLowerCase().endsWith(".xml"));
  if (!xmlName) return null;

  const xmlPath = await fs.realpath(path.join(resolvedCandidate, xmlName));
  if (!xmlPath.startsWith(`${root}${path.sep}`)) throw new Error("Invalid log path");

  return xmlPath;
}

export async function listSessions(contactId: string): Promise<Session[]> {
  const root = await getArchiveRoot();
  const contactPath = path.resolve(/*turbopackIgnore: true*/ root, contactId);
  if (!contactPath.startsWith(`${root}${path.sep}`)) throw new Error("Invalid contact");

  const entries = await fs.readdir(contactPath, { withFileTypes: true });
  const sessions = await Promise.all(
    entries
      .filter((entry) => entry.name.endsWith(".AdiumHTMLLog") || entry.name.endsWith(".chatlog"))
      .map(async (entry) => {
        const relativePath = path.relative(root, path.join(contactPath, entry.name));
        const filePath = await resolveSessionFile(relativePath);
        if (!filePath) return null;

        const stat = await fs.stat(filePath);
        const date = extractSessionDate(entry.name) ?? new Date(stat.mtimeMs).toISOString().slice(0, 19);

        return {
          id: relativePath,
          date,
          dateLabel: date.slice(0, 10),
          format: entry.name.endsWith(".AdiumHTMLLog") ? "HTML" as const : "XML" as const,
          size: stat.size,
          mtimeMs: stat.mtimeMs,
        };
      }),
  );

  return sessions
    .filter((session): session is Session => session !== null)
    .sort((a, b) => b.date.localeCompare(a.date));
}

export async function listContacts(): Promise<Contact[]> {
  const root = await getArchiveRoot();
  const entries = await fs.readdir(root, { withFileTypes: true });
  const contacts = await Promise.all(
    entries.filter((entry) => entry.isDirectory()).map(async (entry) => {
      const sessions = await listSessions(entry.name);
      const years = sessions.map((session) => Number(session.date.slice(0, 4))).filter(Number.isFinite);

      return {
        id: entry.name,
        displayName: contactDisplayName(entry.name),
        sessionCount: sessions.length,
        firstYear: years.length ? Math.min(...years) : null,
        lastYear: years.length ? Math.max(...years) : null,
      };
    }),
  );

  return contacts
    .filter((contact) => contact.sessionCount > 0)
    .sort((a, b) => b.sessionCount - a.sessionCount || a.id.localeCompare(b.id));
}

function parseXml(content: string): Message[] {
  const $ = load(content, { xmlMode: true });
  const messages: Message[] = [];

  $("message").each((_, element) => {
    const node = $(element);
    const sender = node.attr("sender") ?? "Unknown";
    const rawTime = node.attr("time") ?? "";
    const body = cleanText(node.text());
    if (!body) return;

    const alias = node.attr("alias") || undefined;
    messages.push({
      sender,
      alias,
      aliasSource: alias ? "message" : undefined,
      time: rawTime.includes("T") ? rawTime.slice(11, 19) : rawTime,
      body,
      direction: sender.toLowerCase() === ownerAddress ? "outgoing" : "incoming",
    });
  });

  return messages;
}

function parseHtml(content: string): Message[] {
  const $ = load(content.replace(/^\uFEFF/, ""));
  const messages: Message[] = [];
  const nodes = $("div.send, div.receive, div.status").toArray();
  const aliasEvents = nodes.flatMap((element, index) => {
    const node = $(element);
    if (!node.hasClass("status")) return [];

    const status = cleanText(node.text());
    const match = status.match(
      /^(.*?)\s+(?:heeft zich (?:afgemeld|aangemeld)|is (?:afwezig|teruggekomen))(?:\s+\(\d{2}:\d{2}:\d{2}\))?$/i,
    );
    const alias = match?.[1]?.trim();

    return alias ? [{ index, alias }] : [];
  });

  nodes.forEach((element, index) => {
    const node = $(element);
    if (node.hasClass("status")) {
      const body = cleanText(node.text());
      if (body) messages.push({ sender: "MSN Messenger", time: "", body, direction: "system" });
      return;
    }

    const sender = cleanText(node.find(".sender").first().text()).replace(/:\s*$/, "");
    const body = cleanText(node.find(".message").first().text());
    if (!body) return;
    const nearestAlias = aliasEvents.reduce<(typeof aliasEvents)[number] | undefined>((nearest, event) => {
      if (!nearest) return event;

      return Math.abs(event.index - index) < Math.abs(nearest.index - index) ? event : nearest;
    }, undefined);

    messages.push({
      sender: sender || (node.hasClass("send") ? ownerAddress : "Unknown"),
      alias: node.hasClass("receive") ? nearestAlias?.alias : undefined,
      aliasSource: node.hasClass("receive") && nearestAlias?.alias ? "status" : undefined,
      time: cleanText(node.find(".timestamp").first().text()),
      body,
      direction: node.hasClass("send") ? "outgoing" : "incoming",
    });
  });

  return messages;
}

export async function readSession(relativePath: string) {
  const filePath = await resolveSessionFile(relativePath);
  if (!filePath) throw new Error("Chatlog bundle contains no XML log");

  const content = await fs.readFile(filePath, "utf8");
  const messages = content.trimStart().startsWith("<?xml") ? parseXml(content) : parseHtml(content);

  return { messages, ownerAddress };
}
