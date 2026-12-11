import type { Metadata } from "next";
import { BracketGenerator } from "@/features/bracket/BracketGenerator";

// Unlisted page: nothing on the site links here, and search engines are told
// to skip it. Share the URL directly.
export const metadata: Metadata = {
  title: "Bracket Generator",
  description: "Build a bracket, pick the winners, crown a champion.",
  robots: { index: false, follow: false },
};

export default function BracketPage() {
  return (
    <main className="container" style={{ paddingBottom: 72 }}>
      <BracketGenerator />
    </main>
  );
}
