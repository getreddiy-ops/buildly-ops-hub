import { H2, LEGAL, LegalLayout } from "./LegalLayout";

export default function Refunds() {
  return (
    <LegalLayout
      title="Cancellations and Refunds"
      seoTitle="Cancellations and Refunds — FastTract"
      description="How cancelling a FastTract plan works and when refunds apply."
      path="/legal/refunds"
    >
      <H2>Try it first</H2>
      <p>Every new business starts with a 7-day free trial with no card needed, so you can see whether FastTract fits before you pay anything.</p>

      <H2>Cancel anytime</H2>
      <p>You can cancel your plan anytime in the app under Billing. Your plan stays active until the end of the month you've paid for, and you won't be charged again.</p>

      <H2>Refunds</H2>
      <p>Plans are billed monthly in advance through Stripe. We don't give refunds for partial months, except where the law requires it. If you think you were charged by mistake, email us and we'll look into it.</p>

      <H2>Contact</H2>
      <p>{LEGAL.supportEmail} · {LEGAL.company}, {LEGAL.address}</p>
    </LegalLayout>
  );
}
