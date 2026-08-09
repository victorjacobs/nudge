"use client";

import { useEffect, useMemo, useState } from "react";
import { MessengerMenu, MessengerTitleBar } from "./messenger-chrome";

type Contact = {
  id: string;
  displayName: string;
  sessionCount: number;
  firstYear: number | null;
  lastYear: number | null;
};

type Session = {
  id: string;
  date: string;
  dateLabel: string;
  format: "HTML" | "XML";
  size: number;
};

type Message = {
  sender: string;
  alias?: string;
  time: string;
  body: string;
  direction: "incoming" | "outgoing" | "system";
};

type ContactsResponse = {
  contacts: Contact[];
  ownerAddress: string;
  profileName: string;
  indexed: boolean;
};

async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? "Something went wrong");

  return data;
}

function friendlyName(address: string) {
  return address.split("@")[0].replaceAll("_", " ");
}

function formatSessionDate(value: string) {
  const [year, month, day] = value.slice(0, 10).split("-");
  const time = value.slice(11, 16);
  return `${day}/${month}/${year}${time === "00:00" ? "" : ` · ${time}`}`;
}

export function MessengerArchive() {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [ownerAddress, setOwnerAddress] = useState("");
  const [profileName, setProfileName] = useState("");
  const [sessions, setSessions] = useState<Session[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [selectedContactId, setSelectedContactId] = useState("");
  const [selectedSessionId, setSelectedSessionId] = useState("");
  const [contactQuery, setContactQuery] = useState("");
  const [messageQuery, setMessageQuery] = useState("");
  const [year, setYear] = useState("all");
  const [indexing, setIndexing] = useState(false);
  const [loading, setLoading] = useState("Opening your archive…");
  const [error, setError] = useState("");

  useEffect(() => {
    getJson<ContactsResponse>("/api/contacts")
      .then(({ contacts: nextContacts, ownerAddress: nextOwnerAddress, profileName: nextProfileName, indexed }) => {
        setContacts(nextContacts);
        setOwnerAddress(nextOwnerAddress);
        setProfileName(nextProfileName);
        setIndexing(!indexed);
        const requestedContact = new URLSearchParams(window.location.search).get("contact");
        const initialContact = nextContacts.find((contact) => contact.id === requestedContact) ?? nextContacts[0];
        if (initialContact) {
          setLoading("Finding conversations…");
          setSelectedContactId(initialContact.id);
        } else {
          setLoading("");
        }
      })
      .catch((nextError: Error) => {
        setError(nextError.message);
        setLoading("");
      });
  }, []);

  useEffect(() => {
    if (!indexing) return;

    const timer = window.setInterval(async () => {
      try {
        const status = await getJson<{ ready: boolean; phase: string }>("/api/discover/status");
        if (status.phase === "Failed") {
          setIndexing(false);
          return;
        }
        if (!status.ready) return;

        const { contacts: indexedContacts } = await getJson<ContactsResponse>("/api/contacts");
        setContacts(indexedContacts);
        setIndexing(false);
      } catch {
        setIndexing(false);
      }
    }, 800);

    return () => window.clearInterval(timer);
  }, [indexing]);

  useEffect(() => {
    if (!selectedContactId) return;

    getJson<{ sessions: Session[] }>(`/api/sessions?contact=${encodeURIComponent(selectedContactId)}`)
      .then(({ sessions: nextSessions }) => {
        setSessions(nextSessions);
        const requestedSession = new URLSearchParams(window.location.search).get("session");
        const initialSession = nextSessions.find((session) => session.id === requestedSession) ?? nextSessions[0];
        if (initialSession) {
          setLoading("Loading conversation…");
          setSelectedSessionId(initialSession.id);
        } else {
          setSelectedSessionId("");
          setLoading("");
        }
      })
      .catch((nextError: Error) => {
        setError(nextError.message);
        setLoading("");
      });
  }, [selectedContactId]);

  useEffect(() => {
    if (!selectedSessionId) return;

    getJson<{ messages: Message[] }>(`/api/log?id=${encodeURIComponent(selectedSessionId)}`)
      .then(({ messages: nextMessages }) => {
        setMessages(nextMessages);
        setLoading("");
      })
      .catch((nextError: Error) => {
        setError(nextError.message);
        setLoading("");
      });
  }, [selectedSessionId]);

  const selectedContact = contacts.find((contact) => contact.id === selectedContactId);
  const selectedSession = sessions.find((session) => session.id === selectedSessionId);
  const sessionAlias = messages.find((message) => message.direction === "incoming" && message.alias)?.alias;
  const filteredContacts = contacts.filter((contact) => {
    const query = contactQuery.toLowerCase();
    return contact.id.toLowerCase().includes(query) || contact.displayName.toLowerCase().includes(query);
  });
  const years = [...new Set(sessions.map((session) => session.date.slice(0, 4)))].sort().reverse();
  const filteredSessions = sessions.filter((session) => year === "all" || session.date.startsWith(year));
  const filteredMessages = useMemo(() => {
    const query = messageQuery.trim().toLowerCase();
    if (!query) return messages;

    return messages.filter((message) =>
      `${message.sender} ${message.alias ?? ""} ${message.body}`.toLowerCase().includes(query),
    );
  }, [messageQuery, messages]);

  function chooseYear(nextYear: string) {
    setYear(nextYear);
    const nextSession = sessions.find((session) => nextYear === "all" || session.date.startsWith(nextYear));
    if (nextSession) chooseSession(nextSession.id);
  }

  function chooseContact(contactId: string) {
    setLoading("Finding conversations…");
    setError("");
    setYear("all");
    setMessageQuery("");
    setMessages([]);
    setSelectedContactId(contactId);
  }

  function chooseSession(sessionId: string) {
    setLoading("Loading conversation…");
    setError("");
    setMessageQuery("");
    setSelectedSessionId(sessionId);
  }

  return (
    <main className="desktop">
      <section className="messenger-window" aria-label="Nudge MSN Messenger archive">
        <MessengerTitleBar subtitle={`MSN Messenger archive · ${ownerAddress}`} />
        <MessengerMenu active="archive" />

        <div className="app-body">
          <aside className="contact-panel">
            <div className="profile-card">
              <div className="avatar avatar-owner"><span>V</span></div>
              <div><strong>{profileName || "Archive owner"}</strong><span><i /> Online in 2008</span></div>
            </div>
            <label className="search-box">
              <span>⌕</span>
              <input
                value={contactQuery}
                onChange={(event) => setContactQuery(event.target.value)}
                placeholder="Find a contact…"
                aria-label="Find a contact"
              />
            </label>
            <div className="group-heading">
              <span>▾</span> Old friends <em>{filteredContacts.length}/{contacts.length}</em>
            </div>
            <div className="contact-list" role="listbox" aria-label="Contacts">
              {filteredContacts.map((contact, index) => (
                <button
                  key={contact.id}
                  className={`contact-row ${contact.id === selectedContactId ? "selected" : ""}`}
                  onClick={() => chooseContact(contact.id)}
                  role="option"
                  aria-selected={contact.id === selectedContactId}
                >
                  <span className={`presence presence-${index % 4}`} aria-hidden="true" />
                  <span className="contact-copy">
                    <strong>{contact.displayName}</strong>
                    <small>{contact.id}</small>
                  </span>
                  <span className="contact-count">{contact.sessionCount}</span>
                </button>
              ))}
            </div>
            <footer className="contact-footer"><span>＋</span> Add a contact <b>▦</b></footer>
          </aside>

          <section className="conversation-panel">
            <header className="conversation-head">
              <div className="avatar avatar-contact"><span>{selectedContact?.displayName.slice(0, 1).toUpperCase() || "?"}</span></div>
              <div className="conversation-identity">
                <strong title={sessionAlias}>{sessionAlias ?? selectedContact?.displayName ?? "Choose a contact"}</strong>
                <span>{selectedContact?.id ?? "Your conversations will appear here"}</span>
              </div>
              <div className="archive-range">
                <span>Archive</span>
                <strong>{selectedContact?.firstYear ?? "—"}—{selectedContact?.lastYear ?? "—"}</strong>
              </div>
            </header>

            <div className="action-strip" aria-label="Conversation actions">
              <button disabled><span>▣</span> Video</button>
              <button disabled><span>☎</span> Call</button>
              <button disabled><span>▤</span> Activities</button>
              <button disabled><span>♙</span> Games</button>
              <i />
              <div className="date-picker">
                <select value={year} onChange={(event) => chooseYear(event.target.value)} aria-label="Filter by year">
                  <option value="all">All years</option>
                  {years.map((item) => <option key={item}>{item}</option>)}
                </select>
                <select
                  value={selectedSessionId}
                  onChange={(event) => chooseSession(event.target.value)}
                  aria-label="Choose conversation date"
                >
                  {filteredSessions.map((session) => (
                    <option key={session.id} value={session.id}>{formatSessionDate(session.date)}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="conversation-meta">
              <span>Conversation from <strong>{selectedSession ? formatSessionDate(selectedSession.date) : "—"}</strong></span>
              <label><span>⌕</span><input value={messageQuery} onChange={(event) => setMessageQuery(event.target.value)} placeholder="Find in conversation" aria-label="Find in conversation" /></label>
            </div>

            <div className="message-view" aria-live="polite">
              {loading && <div className="state-card"><span className="spinner" />{loading}</div>}
              {error && <div className="state-card error"><strong>MSN can’t open this right now.</strong><span>{error}</span></div>}
              {!loading && !error && filteredMessages.length === 0 && (
                <div className="state-card">{messageQuery ? "No messages match that search." : "This conversation contains no readable messages."}</div>
              )}
              {!loading && !error && filteredMessages.map((message, index) => {
                const label = message.alias || friendlyName(message.sender);
                const previous = filteredMessages[index - 1];
                const grouped = previous?.sender === message.sender && previous.direction === message.direction;

                if (message.direction === "system") {
                  return <div className="system-message" key={`${message.time}-${index}`}>{message.body}</div>;
                }

                return (
                  <article className={`message ${message.direction} ${grouped ? "grouped" : ""}`} key={`${message.time}-${index}`}>
                    {!grouped && <header><strong>{label}</strong><time>{message.time}</time></header>}
                    <p>{message.body}</p>
                  </article>
                );
              })}
            </div>

            <div className="compose-shell" aria-hidden="true">
              <div className="compose-toolbar"><b>A</b><span>☺</span><span>🎁</span><span>✍</span><i /> <span>🔔 Nudge</span></div>
              <div className="compose-area"><span>This is a read-only memory. Nothing can be sent or changed.</span><button disabled>Send</button></div>
            </div>
            <footer className="status-bar"><span><i /> {indexing ? "Building local index…" : "Connected to your local archive"}</span><span>{messages.length.toLocaleString()} messages · {selectedSession?.format ?? "—"} format</span></footer>
          </section>
        </div>
      </section>
    </main>
  );
}
