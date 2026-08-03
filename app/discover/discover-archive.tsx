"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { MessengerMenu, MessengerTitleBar } from "../messenger-chrome";

type DiscoveryStatus = {
  running: boolean;
  phase: string;
  processedSessions: number;
  totalSessions: number;
  failedSessions: number;
  error: string;
  ready: boolean;
  indexedSessions: number;
  indexedMessages: number;
  lastIndexedAt: string | null;
};

type SessionCard = {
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

type Feed = {
  stats: { sessionCount: number; messageCount: number; contactCount: number; firstYear: string; lastYear: string };
  onThisDay: SessionCard[];
  onThisDayExact: boolean;
  random: SessionCard[];
  notable: {
    longest: SessionCard[];
    lateNight: SessionCard[];
    rapidFire: SessionCard[];
    linkHeavy: SessionCard[];
    reunions: SessionCard[];
  };
  timeline: Array<{ month: string; sessionCount: number; messageCount: number }>;
  contacts: Array<{ id: string; label: string; sessionCount: number; messageCount: number }>;
};

type SearchResult = {
  messageId: number;
  sessionId: string;
  contactId: string;
  contactLabel: string;
  date: string;
  time: string;
  sender: string;
  alias: string;
  snippet: string;
};

async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? "Something went wrong");

  return data;
}

function conversationUrl(item: SessionCard | SearchResult) {
  const sessionId = "sessionId" in item ? item.sessionId : item.id;
  return `/?contact=${encodeURIComponent(item.contactId)}&session=${encodeURIComponent(sessionId)}`;
}

function formatDate(value: string) {
  const [year, month, day] = value.slice(0, 10).split("-");
  return `${day}/${month}/${year}`;
}

function displayContact(value: string) {
  return value.split("@")[0].replaceAll("_", " ");
}

function DiscoveryCard({ item, detail }: { item: SessionCard; detail?: string }) {
  return (
    <Link className="memory-card" href={conversationUrl(item)}>
      <div className="memory-avatar">{displayContact(item.contactId).slice(0, 1).toUpperCase()}</div>
      <div className="memory-copy">
        <strong>{item.contactLabel || displayContact(item.contactId)}</strong>
        <span>{formatDate(item.date)} · {detail ?? `${item.messageCount.toLocaleString()} messages`}</span>
        <p>{item.preview || "A conversation waiting to be rediscovered."}</p>
      </div>
      <b aria-hidden="true">›</b>
    </Link>
  );
}

const notableLabels = {
  longest: "Longest chats",
  lateNight: "After midnight",
  rapidFire: "Rapid-fire",
  linkHeavy: "Link rabbit holes",
  reunions: "Long time, no see",
} as const;

export function DiscoverArchive() {
  const [status, setStatus] = useState<DiscoveryStatus | null>(null);
  const [feed, setFeed] = useState<Feed | null>(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [contact, setContact] = useState("");
  const [year, setYear] = useState("");
  const [results, setResults] = useState<SearchResult[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [surpriseIndex, setSurpriseIndex] = useState(0);
  const [notableCategory, setNotableCategory] = useState<keyof Feed["notable"]>("longest");

  useEffect(() => {
    getJson<DiscoveryStatus>("/api/discover/status")
      .then(setStatus)
      .catch((nextError: Error) => setError(nextError.message));
  }, []);

  useEffect(() => {
    if (!status?.running) return;

    const timer = window.setInterval(() => {
      getJson<DiscoveryStatus>("/api/discover/status")
        .then(setStatus)
        .catch((nextError: Error) => setError(nextError.message));
    }, 800);

    return () => window.clearInterval(timer);
  }, [status?.running]);

  useEffect(() => {
    if (!status?.ready || status.running) return;

    getJson<Feed>("/api/discover/feed")
      .then(setFeed)
      .catch((nextError: Error) => setError(nextError.message));
  }, [status?.ready, status?.running, status?.lastIndexedAt]);

  const years = useMemo(() => {
    if (!feed?.stats.firstYear || !feed.stats.lastYear) return [];
    const values = [];
    for (let current = Number(feed.stats.lastYear); current >= Number(feed.stats.firstYear); current -= 1) values.push(String(current));
    return values;
  }, [feed]);
  const timelineMaximum = Math.max(1, ...(feed?.timeline.map((item) => item.messageCount) ?? [1]));
  const surprise = feed?.random[surpriseIndex % Math.max(feed.random.length, 1)];
  const notableItems = feed?.notable[notableCategory] ?? [];

  async function buildDiscoveryIndex() {
    setError("");
    try {
      const nextStatus = await getJson<DiscoveryStatus>("/api/discover/status", { method: "POST" });
      setStatus(nextStatus);
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "Could not build the discovery index");
    }
  }

  async function search(event: FormEvent) {
    event.preventDefault();
    if (!query.trim()) {
      setResults(null);
      return;
    }

    setSearching(true);
    setError("");
    const parameters = new URLSearchParams({ q: query });
    if (contact) parameters.set("contact", contact);
    if (year) parameters.set("year", year);

    try {
      const data = await getJson<{ results: SearchResult[] }>(`/api/discover/search?${parameters}`);
      setResults(data.results);
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "Search failed");
    } finally {
      setSearching(false);
    }
  }

  return (
    <main className="desktop discovery-desktop">
      <section className="messenger-window discovery-window" aria-label="Discover archived conversations">
        <MessengerTitleBar subtitle="Rediscover your MSN Messenger archive" />
        <MessengerMenu active="discover" />

        {!status && <div className="discovery-state"><span className="spinner" />Opening the memory box…</div>}

        {status && !status.ready && !status.running && (
          <div className="discovery-state discovery-onboarding">
            <div className="discovery-orb" aria-hidden="true">⌕</div>
            <h1>Find the conversations you forgot you had</h1>
            <p>Nudge can build a private search index beside the app. Your original archive remains untouched.</p>
            <button className="primary-button" onClick={buildDiscoveryIndex}>Build discovery index</button>
            {(error || status.error) && <span className="inline-error">{error || status.error}</span>}
          </div>
        )}

        {status?.running && (
          <div className="discovery-state discovery-onboarding">
            <div className="discovery-orb indexing" aria-hidden="true">⌁</div>
            <h1>{status.phase}</h1>
            <p>{status.processedSessions.toLocaleString()} of {status.totalSessions.toLocaleString() || "…"} conversations indexed</p>
            <div className="index-progress"><i style={{ width: `${status.totalSessions ? (status.processedSessions / status.totalSessions) * 100 : 3}%` }} /></div>
            <small>You can leave this page open. The archive is only being read.</small>
          </div>
        )}

        {status?.ready && !status.running && feed && (
          <div className="discovery-body">
            <header className="discovery-hero">
              <div>
                <span className="eyebrow">Your MSN time machine</span>
                <h1>What do you want to remember?</h1>
                <p>{Number(feed.stats.messageCount).toLocaleString()} messages with {feed.stats.contactCount} people, from {feed.stats.firstYear} to {feed.stats.lastYear}.</p>
              </div>
              <button className="refresh-button" onClick={buildDiscoveryIndex}>↻ Refresh index</button>
            </header>

            <form className="global-search" onSubmit={search}>
              <span aria-hidden="true">⌕</span>
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search every conversation…" aria-label="Search every conversation" />
              <select value={contact} onChange={(event) => setContact(event.target.value)} aria-label="Filter search by contact">
                <option value="">Everyone</option>
                {feed.contacts.map((item) => <option key={item.id} value={item.id}>{displayContact(item.id)}</option>)}
              </select>
              <select value={year} onChange={(event) => setYear(event.target.value)} aria-label="Filter search by year">
                <option value="">Any year</option>
                {years.map((item) => <option key={item}>{item}</option>)}
              </select>
              <button>{searching ? "Searching…" : "Search"}</button>
            </form>

            <div className="discovery-scroll">
              {error && <div className="discovery-error">{error}</div>}

              {results && (
                <section className="search-results">
                  <div className="section-heading">
                    <div><span>Full archive search</span><h2>{results.length} results for “{query}”</h2></div>
                    <button onClick={() => setResults(null)}>Close results</button>
                  </div>
                  <div className="result-list">
                    {results.map((result) => (
                      <Link href={conversationUrl(result)} className="search-result" key={result.messageId}>
                        <strong>{result.alias || displayContact(result.sender)}</strong>
                        <time>{formatDate(result.date)} · {result.time}</time>
                        <p>{result.snippet}</p>
                        <span>{displayContact(result.contactId)} ›</span>
                      </Link>
                    ))}
                    {results.length === 0 && <div className="empty-discovery">Nothing found. MSN has, for once, remained silent.</div>}
                  </div>
                </section>
              )}

              {!results && (
                <div className="discovery-grid">
                  <section className="surprise-panel">
                    <div className="section-heading light">
                      <div><span>Surprise me</span><h2>Open a random memory</h2></div>
                      <button onClick={() => setSurpriseIndex((value) => value + 1)}>Another one ↻</button>
                    </div>
                    {surprise && (
                      <Link className="surprise-memory" href={conversationUrl(surprise)}>
                        <span className="surprise-year">{surprise.date.slice(0, 4)}</span>
                        <strong>{surprise.contactLabel || displayContact(surprise.contactId)}</strong>
                        <p>“{surprise.preview}”</p>
                        <b>Open conversation →</b>
                      </Link>
                    )}
                  </section>

                  <section className="discovery-panel">
                    <div className="section-heading">
                      <div><span>{feed.onThisDayExact ? "On this day" : "Around this time"}</span><h2>A seasonal flashback</h2></div>
                    </div>
                    <div className="memory-list">
                      {feed.onThisDay.slice(0, 4).map((item) => <DiscoveryCard item={item} key={item.id} />)}
                    </div>
                  </section>

                  <section className="discovery-panel notable-panel">
                    <div className="section-heading">
                      <div><span>Notable sessions</span><h2>Patterns worth another look</h2></div>
                    </div>
                    <div className="notable-tabs" role="tablist">
                      {Object.entries(notableLabels).map(([key, label]) => (
                        <button
                          key={key}
                          role="tab"
                          aria-selected={notableCategory === key}
                          className={notableCategory === key ? "active" : ""}
                          onClick={() => setNotableCategory(key as keyof Feed["notable"])}
                        >{label}</button>
                      ))}
                    </div>
                    <div className="notable-grid">
                      {notableItems.map((item) => {
                        const details = notableCategory === "lateNight" ? `${item.messageCount} messages after midnight`
                          : notableCategory === "rapidFire" ? `${item.rapidCount} quick replies`
                          : notableCategory === "linkHeavy" ? `${item.linkCount} shared links`
                          : notableCategory === "reunions" ? `${item.gapDays} days since the previous chat`
                          : `${item.messageCount.toLocaleString()} messages · ${item.durationMinutes} min`;
                        return <DiscoveryCard item={item} detail={details} key={item.id} />;
                      })}
                      {notableItems.length === 0 && <div className="empty-discovery">No sessions match this pattern yet.</div>}
                    </div>
                  </section>

                  <section className="discovery-panel timeline-panel">
                    <div className="section-heading">
                      <div><span>Archive timeline</span><h2>Your conversational weather</h2></div>
                      <em>Darker months were busier</em>
                    </div>
                    <div className="timeline-chart">
                      {feed.timeline.map((item) => (
                        <a
                          href={`#${item.month}`}
                          key={item.month}
                          className="timeline-month"
                          style={{ opacity: .25 + (item.messageCount / timelineMaximum) * .75 }}
                          title={`${item.month}: ${item.sessionCount} conversations, ${item.messageCount} messages`}
                        >
                          <i />
                          <span>{item.month.slice(2)}</span>
                        </a>
                      ))}
                    </div>
                  </section>
                </div>
              )}
            </div>

            <footer className="discovery-footer">
              <span><i /> Index stored locally · archive remains read-only</span>
              <span>{status.indexedSessions.toLocaleString()} conversations · {status.indexedMessages.toLocaleString()} messages</span>
            </footer>
          </div>
        )}
      </section>
    </main>
  );
}
