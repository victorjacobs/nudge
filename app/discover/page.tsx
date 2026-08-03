import type { Metadata } from "next";
import { DiscoverArchive } from "./discover-archive";

export const metadata: Metadata = {
  title: "Discover — Nudge",
  description: "Rediscover forgotten conversations in a private MSN Messenger archive.",
};

export default function DiscoverPage() {
  return <DiscoverArchive />;
}
