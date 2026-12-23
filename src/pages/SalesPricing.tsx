import { Link } from "react-router-dom";
import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { SEO } from "@/components/SEO";
import { FASTTRACT_SALES_MAILTO, SALES_PLANS } from "@/lib/sales";

export default function SalesPricing() {
  return <div className="min-h-screen bg-background">
    <header className="border-b"><div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
      <Logo /><Button asChild variant="outline"><Link to="/login">Sign in</Link></Button>
    </div></header>
    <SEO title="FastTract Plans | Contractor OS" description="Compare FastTract Basic, Pro, and Enterprise. Contact us to get set up." path="/pricing" />
    <main className="mx-auto max-w-6xl px-6 py-16">
      <h1 className="text-center text-4xl font-bold">One business. One FastTract plan.</h1>
      <p className="mx-auto mt-4 max-w-2xl text-center text-muted-foreground">Manage estimates, jobs, invoices, and field work in your FastTract app. Monthly or annual billing.</p>
      <div className="mt-6 text-center">
        <Button asChild size="lg"><Link to="/signup">Start your 7-day free trial</Link></Button>
        <p className="mt-2 text-xs text-muted-foreground">No card needed · Includes the AI assistant and 5 AI estimates</p>
      </div>
      <div className="mt-10 grid gap-6 md:grid-cols-3">{SALES_PLANS.map(plan =>
        <section key={plan.name} className="flex flex-col rounded-xl border bg-card p-7">
          <h2 className="text-xl font-semibold">{plan.name}</h2>
          <p className="mt-5 text-4xl font-bold">${plan.monthly}<span className="text-sm font-normal text-muted-foreground"> / month</span></p>
          <p className="mt-2 text-sm text-muted-foreground">Or ${plan.yearly.toLocaleString()} / year</p>
          <p className="mt-6 flex-1 text-muted-foreground">{plan.description}</p>
          <Button asChild variant="outline" className="mt-8"><a href={FASTTRACT_SALES_MAILTO}>Talk to us about this plan</a></Button>
        </section>
      )}</div>
      <p className="mt-8 text-center text-sm text-muted-foreground">Questions? <Link to="/contact" className="underline">Contact us</Link>. Already a customer? <Link to="/login" className="underline">Sign in</Link>.</p>
    </main>
  </div>;
}
