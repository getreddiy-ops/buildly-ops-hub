import { H2, LEGAL, LegalLayout } from "./LegalLayout";

export default function Terms() {
  return (
    <LegalLayout
      title="Terms of Service"
      seoTitle="Terms of Service — FastTract"
      description="The terms for using FastTract, run by Lynchmarc LLC. Plans are billed monthly through Stripe."
      path="/legal/terms"
    >
      <H2>1. Who we are</H2>
      <p>FastTract is run by {LEGAL.company} ("FastTract", "we", "us"). These terms cover your use of the FastTract web app, phone app and related services. By creating an account you agree to them. If you sign up for a business, you confirm you can agree for that business.</p>

      <H2>2. Your account</H2>
      <p>You need an account to use FastTract. Keep your password private and tell us right away if you think someone else got in. The account owner controls who on their team gets access and what role they have. You're responsible for what happens under your account and your team's accounts.</p>

      <H2>3. Free trial</H2>
      <p>New businesses get a 7-day free trial. No card is needed to start. During the trial, AI features are limited to about {LEGAL.trialEstimates} AI estimates. When the trial ends, you'll need to choose a plan and add a card to keep using FastTract. If you don't, your account is paused and your data stays saved for {LEGAL.retentionDays} days so you can pick up where you left off.</p>

      <H2>4. Plans and billing</H2>
      <p>Plans are billed monthly in advance through our payment processor, Stripe. Current prices are on our pricing page. Each plan includes a monthly amount of AI use. If you reach it, AI features pause until your next billing month or until you move to a bigger plan. We'll give you at least 30 days' notice by email before we raise your price.</p>
      <p>You can cancel anytime in the app. Your plan stays active until the end of the month you've paid for. We don't give refunds for partial months, except where the law requires it.</p>

      <H2>5. Your data stays yours</H2>
      <p>Everything you put into FastTract, like customers, estimates, jobs, invoices, time records, photos and files, belongs to you. You give us permission to store and process it only to run FastTract for you. We don't sell it. You can export it, and you can ask us to delete your account at any time.</p>
      <p>You're responsible for having the right to put your customers' and workers' information into FastTract, and for using it lawfully.</p>

      <H2>6. AI features</H2>
      <p>FastTract uses AI to help draft estimates, read job photos, answer questions and suggest next steps. AI can be wrong. Check prices, quantities, measurements and anything you send a customer before you rely on it. You're responsible for the estimates, contracts and invoices you send, even when AI helped write them.</p>

      <H2>7. Payments you collect</H2>
      <p>If you turn on card payments for your customers, those payments run through Stripe under Stripe's own terms. FastTract isn't a party to the payments between you and your customers.</p>

      <H2>8. Contracts and documents</H2>
      <p>FastTract gives you templates and tools to make estimates and contracts. They aren't legal advice. Check that your documents meet your state's rules for your trade.</p>

      <H2>9. Fair use</H2>
      <p>Don't use FastTract to break the law, send spam, harm others, try to get into other people's data, or overload or copy the service. We may suspend an account that does, and we'll tell you why.</p>

      <H2>10. Uptime and changes</H2>
      <p>We work to keep FastTract running and backed up, but we can't promise it will never go down. We may improve or change features over time. If we remove something important you're paying for, we'll tell you first.</p>

      <H2>11. Limits on liability</H2>
      <p>FastTract is provided "as is". To the extent the law allows, we aren't liable for lost profits or indirect losses, and our total liability to you is limited to what you paid us in the 12 months before the claim.</p>

      <H2>12. Ending your account</H2>
      <p>You can close your account anytime. We may close an account that breaks these terms. After an account closes, we keep your data for {LEGAL.retentionDays} days so you can export it, then delete it, except for records we must keep by law, like billing records.</p>

      <H2>13. Law and disputes</H2>
      <p>These terms are governed by the laws of {LEGAL.state}. Disputes go to the courts in {LEGAL.county}, {LEGAL.state}, unless the law where you live says otherwise.</p>

      <H2>14. Changes to these terms</H2>
      <p>If we change these terms in a way that matters, we'll email account owners at least 30 days before the change takes effect.</p>

      <H2>15. Contact</H2>
      <p>{LEGAL.supportEmail} · {LEGAL.company}, {LEGAL.address}</p>
    </LegalLayout>
  );
}
