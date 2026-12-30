import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";

/** The company that builds and runs this software, whichever business uses it. */
export const softwareProvider = {
  name: "CUBIXMET LLP",
  email: "hello@cubixmet.com",
  website: "https://cubixmet.com",
  address: "Anjillan Building, Pandikkad, Kerala 676521, India",
} as const;

const UPDATED = "30 December 2026";

export function legalHead(title: string, description: string) {
  const full = `${title} — ${softwareProvider.name}`;
  return {
    meta: [
      { title: full },
      { name: "description", content: description },
      { property: "og:title", content: full },
      { property: "og:description", content: description },
    ],
  };
}

export function ContactEmail() {
  return (
    <a className="font-medium text-accent underline" href={`mailto:${softwareProvider.email}`}>
      {softwareProvider.email}
    </a>
  );
}

export function LegalSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold text-foreground">{title}</h2>
      {children}
    </section>
  );
}

export function LegalList({ items }: { items: ReactNode[] }) {
  return (
    <ul className="list-disc space-y-1.5 pl-5">
      {items.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </ul>
  );
}

export function LegalLinks({ className = "" }: { className?: string }) {
  return (
    <nav aria-label="Legal" className={`flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground ${className}`}>
      <Link to="/privacy" className="hover:underline">Privacy policy</Link>
      <Link to="/terms" className="hover:underline">Terms of service</Link>
      <Link to="/data-deletion" className="hover:underline">Data deletion</Link>
    </nav>
  );
}

export function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="min-h-screen bg-background">
      <main className="mx-auto max-w-3xl px-5 py-12">
        <p className="text-sm font-semibold text-foreground">{softwareProvider.name}</p>
        <h1 className="mt-2 text-3xl font-semibold text-foreground">{title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">Last updated: {UPDATED}</p>
        <div className="mt-8 space-y-8 text-sm leading-relaxed text-foreground/85">{children}</div>
        <footer className="mt-12 space-y-3 border-t pt-6">
          <p className="text-xs text-muted-foreground">
            {softwareProvider.name}, {softwareProvider.address}
          </p>
          <LegalLinks />
        </footer>
      </main>
    </div>
  );
}
