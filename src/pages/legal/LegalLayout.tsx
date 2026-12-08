import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Logo } from "@/components/Logo";
import { SEO } from "@/components/SEO";

// The open items below are waiting on the owner's answers. While any of them
// is still a placeholder, the pages show a draft notice so nobody mistakes
// them for final terms. Fill these in and set LEGAL_DRAFT to false to publish.
export const LEGAL_DRAFT = false;
export const LEGAL = {
  company: "Lynchmarc LLC",
  state: "Oregon",
  county: "Multnomah County",
  supportEmail: "getreddiy@gmail.com",
  privacyEmail: "getreddiy@gmail.com",
  address: "17124 SE Juliano Ct, Portland, OR 97236",
  updated: "December 8, 2026",
  trialEstimates: "5",
  retentionDays: "90",
};

export const H2 = ({ children }: { children: ReactNode }) => (
  <h2 className="mt-8 text-2xl font-semibold">{children}</h2>
);
export const H3 = ({ children }: { children: ReactNode }) => (
  <h3 className="mt-6 text-xl font-semibold">{children}</h3>
);

export function LegalLayout({
  title,
  seoTitle,
  description,
  path,
  children,
}: {
  title: string;
  seoTitle: string;
  description: string;
  path: string;
  children: ReactNode;
}) {
  return (
    <div className="min-h-screen bg-gradient-dark text-foreground">
      <SEO title={seoTitle} description={description} path={path} />
      <header className="mx-auto flex max-w-7xl items-center justify-between px-4 py-5 sm:px-6 lg:px-8">
        <Logo />
        <Link to="/" className="text-sm text-muted-foreground hover:text-foreground">Home</Link>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:px-8 prose prose-invert">
        {LEGAL_DRAFT && (
          <div className="not-prose mb-6 rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
            Draft for review. Items in [brackets] still need answers.
          </div>
        )}
        <h1 className="text-4xl font-semibold mb-2">{title}</h1>
        <p className="text-sm text-muted-foreground">Last updated: {LEGAL.updated}</p>
        {children}
      </main>
      <footer className="border-t border-border mt-12">
        <div className="mx-auto max-w-7xl px-4 py-8 text-sm text-muted-foreground sm:px-6 lg:px-8 flex flex-col sm:flex-row gap-4 justify-between">
          <div>© {new Date().getFullYear()} {LEGAL.company}</div>
          <div className="flex gap-4">
            <Link to="/legal/terms" className="hover:text-foreground">Terms</Link>
            <Link to="/legal/privacy" className="hover:text-foreground">Privacy</Link>
            <Link to="/legal/refunds" className="hover:text-foreground">Refunds</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
