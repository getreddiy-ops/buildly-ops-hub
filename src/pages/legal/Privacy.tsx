import { H2, LEGAL, LegalLayout } from "./LegalLayout";

export default function Privacy() {
  return (
    <LegalLayout
      title="Privacy Policy"
      seoTitle="Privacy Policy — FastTract"
      description="What FastTract collects, how each business's data is kept separate, and who helps us run the service."
      path="/legal/privacy"
    >
      <H2>What we collect</H2>
      <ul className="list-disc pl-6">
        <li><strong>Account details:</strong> your name, email, phone number and password (stored scrambled, never readable).</li>
        <li><strong>Business details:</strong> company name, logo, address, tax ID, labor rates and your setup answers.</li>
        <li><strong>Your business records:</strong> customers, leads, estimates, jobs, invoices, contracts, materials, vendors, photos and files you add.</li>
        <li><strong>Crew records:</strong> team members, roles, hourly rates, time clock entries and the location where someone clocks in or out, if location is turned on.</li>
        <li><strong>Voice and AI:</strong> what you type or say to the AI assistant, and the photos you ask it to read.</li>
        <li><strong>Phone assistant:</strong> if you turn it on, call recordings, transcripts and summaries.</li>
        <li><strong>Billing:</strong> your plan and payment status. Stripe holds your card details. We never see or store full card numbers.</li>
        <li><strong>Usage:</strong> basic logs, like when you sign in and which features you use, to keep FastTract secure and working.</li>
      </ul>

      <H2>How we use it</H2>
      <p>To run FastTract for you, keep your account secure, send you account and billing emails, give support, and improve the product. We don't sell your information or your customers' information, and we don't use it for advertising.</p>

      <H2>How each business's data is kept separate</H2>
      <p>Every business's records are walled off at the database level, so one business can never see another's. Within a business, the owner sets who sees what: crew can see what they need for their work, and only owners and admins can change business records. Data is encrypted in transit and at rest, and backed up.</p>

      <H2>AI processing</H2>
      <p>When you use AI features, the text, voice or photos involved are sent to our AI providers to produce an answer. We send these requests with zero data retention and with training on your data turned off. AI usage logs in FastTract are deleted after 90 days.</p>

      <H2>Who we share it with</H2>
      <p>Only the service providers that help us run FastTract, each bound to protect it:</p>
      <ul className="list-disc pl-6">
        <li>Supabase (database, sign-in and file storage)</li>
        <li>Vercel (hosting the web app, and routing AI requests)</li>
        <li>Anthropic (the AI model behind estimates and the assistant)</li>
        <li>Stripe (subscriptions and the card payments you collect)</li>
        <li>Resend (account and transactional email)</li>
        <li>Twilio and ElevenLabs (only if you use the phone assistant)</li>
        <li>QuickBooks (only if you connect it)</li>
      </ul>
      <p>We may also share information if the law requires it, or as part of a sale or merger of FastTract, in which case this policy still applies.</p>

      <H2>How long we keep it</H2>
      <p>While your account is open, and for {LEGAL.retentionDays} days after it closes so you can export it. Billing records are kept as long as tax law requires.</p>

      <H2>Your choices</H2>
      <p>You can see, correct, export or delete your information. Account owners can delete their whole account in the app or by emailing us. If you live in a state with privacy rights, like California, you can also ask what we hold about you and ask us to delete it. We won't treat you differently for asking.</p>

      <H2>Your customers' information</H2>
      <p>You decide what customer information goes into FastTract, and you control it. If one of your customers asks us about their data, we'll pass the request to you.</p>

      <H2>Children</H2>
      <p>FastTract is for businesses and isn't meant for anyone under 18.</p>

      <H2>Changes</H2>
      <p>If we change this policy in a way that matters, we'll email account owners before it takes effect.</p>

      <H2>Contact</H2>
      <p>Privacy questions: {LEGAL.privacyEmail} · {LEGAL.company}, {LEGAL.address}</p>
    </LegalLayout>
  );
}
