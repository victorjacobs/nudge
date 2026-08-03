import Link from "next/link";

export function MessengerTitleBar({ subtitle }: { subtitle: string }) {
  return (
    <header className="title-bar">
      <div className="msn-mark" aria-hidden="true">
        <i className="wing wing-blue" />
        <i className="wing wing-green" />
        <i className="wing wing-red" />
        <i className="wing wing-yellow" />
      </div>
      <div className="title-copy">
        <strong>Nudge</strong>
        <span>{subtitle}</span>
      </div>
      <div className="window-controls" aria-hidden="true"><span>—</span><span>□</span><span>×</span></div>
    </header>
  );
}

export function MessengerMenu({ active }: { active: "archive" | "discover" }) {
  return (
    <nav className="menu-bar" aria-label="Application menu">
      <Link href="/" className={active === "archive" ? "active" : ""}>Conversations</Link>
      <Link href="/discover" className={active === "discover" ? "active" : ""}>Discover</Link>
      <span>Contacts</span><span>Tools</span><span>Help</span>
      <b><i /> Read-only archive</b>
    </nav>
  );
}
