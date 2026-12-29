import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { Logo } from '@/components/common/icons';
import { COMPANY_ADDRESS, COMPANY_NAME, LEGAL_LAST_UPDATED } from '@/lib/constants';

function LegalShell({ title, intro, children }: { title: string; intro: string; children: ReactNode }) {
  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-5 sm:px-8">
          <Link to="/" className="focus-ring rounded-lg" aria-label="MixSongs home">
            <Logo />
          </Link>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-muted transition hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden /> Back to home
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-5 py-12 sm:px-8 sm:py-16">
        <p className="text-xs font-medium uppercase tracking-[0.14em] text-muted">Legal</p>
        <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-foreground sm:text-4xl">{title}</h1>
        <p className="mt-4 text-base leading-relaxed text-muted">{intro}</p>
        <p className="mt-3 text-sm text-muted">Last updated: {LEGAL_LAST_UPDATED}</p>
        <div className="mt-10 space-y-9 border-t border-border pt-9">{children}</div>
      </main>

      <footer className="border-t border-border py-8">
        <div className="mx-auto flex max-w-3xl flex-col gap-3 px-5 text-xs leading-relaxed text-muted sm:px-8">
          <p>
            {COMPANY_NAME}, {COMPANY_ADDRESS}.
          </p>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            <Link to="/privacy" className="hover:text-foreground">Privacy Policy</Link>
            <Link to="/terms" className="hover:text-foreground">Terms &amp; Conditions</Link>
            <Link to="/" className="hover:text-foreground">MixSongs home</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

function Section({ number, title, children }: { number: number; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={`section-${number}`}>
      <h2 id={`section-${number}`} className="font-display text-lg font-semibold text-foreground">
        {number}. {title}
      </h2>
      <div className="mt-3 space-y-3 text-sm leading-7 text-muted">{children}</div>
    </section>
  );
}

function List({ children }: { children: ReactNode }) {
  return <ul className="list-disc space-y-2 pl-5">{children}</ul>;
}

export function PrivacyPolicyPage() {
  return (
    <LegalShell
      title="Privacy Policy"
      intro={`This Privacy Policy explains how ${COMPANY_NAME} collects, uses and protects personal information when you use MixSongs.`}
    >
      <Section number={1} title="Who we are">
        <p>
          MixSongs is operated by {COMPANY_NAME}, whose registered office is at {COMPANY_ADDRESS}. For the purposes of applicable
          data protection law, {COMPANY_NAME} is the controller of the personal information described in this policy.
        </p>
        <p>
          Questions or requests about this policy can be sent in writing to {COMPANY_NAME} at the address above.
        </p>
      </Section>

      <Section number={2} title="Information we collect">
        <List>
          <li>
            <strong className="font-medium text-foreground">Account information.</strong> Your name, email address, profile photo
            link, sign-in method, account creation date and profile update timestamps.
          </li>
          <li>
            <strong className="font-medium text-foreground">Spotify information.</strong> When you connect Spotify, we receive your
            Spotify user ID, display name, email address where provided, profile image, country, subscription type, granted
            permissions, playlists, tracks and artist details needed to provide the features you use. We do not receive your
            Spotify password.
          </li>
          <li>
            <strong className="font-medium text-foreground">Workspace content.</strong> Playlists you sync or create, saved artists
            and tracks, smart playlist templates, campaigns and their landing-page content, notes and imported or exported data.
          </li>
          <li>
            <strong className="font-medium text-foreground">Activity and campaign information.</strong> Actions recorded in your
            activity history, timestamps, and campaign landing-page visit counts. Visit counting may process limited technical
            information such as IP address and browser details to prevent abuse and duplicate counting.
          </li>
          <li>
            <strong className="font-medium text-foreground">Technical information.</strong> Device and browser type, IP address,
            log data, error reports and local storage entries such as your theme preference and session state.
          </li>
        </List>
      </Section>

      <Section number={3} title="How and why we use information">
        <List>
          <li>To create and manage your account and provide the MixSongs features you request (performance of a contract).</li>
          <li>To connect to Spotify and carry out actions you ask us to perform on your Spotify account (performance of a contract).</li>
          <li>To keep the service secure, prevent abuse, troubleshoot issues and improve reliability and performance (legitimate interests).</li>
          <li>To respond to support enquiries and send essential service messages (performance of a contract or legitimate interests).</li>
          <li>To comply with legal obligations and enforce our Terms &amp; Conditions (legal obligation or legitimate interests).</li>
          <li>Where we rely on consent, you may withdraw it at any time without affecting processing carried out before withdrawal.</li>
        </List>
        <p>We do not sell your personal information and we do not use it for third-party advertising.</p>
      </Section>

      <Section number={4} title="Cookies and local storage">
        <p>
          MixSongs uses essential local storage and similar technologies to keep you signed in, remember your appearance
          preferences and protect the service. We do not use advertising cookies. You can clear local storage through your browser,
          although some features may stop working until you sign in again.
        </p>
      </Section>

      <Section number={5} title="How we share information">
        <p>We may share personal information only as needed with:</p>
        <List>
          <li>Infrastructure and service providers that host, secure and operate MixSongs on our behalf, including cloud hosting, database, authentication and email providers.</li>
          <li>Spotify, when you connect your account or use a feature that reads from or writes to Spotify.</li>
          <li>Professional advisers, auditors, insurers and authorities where required by law or necessary to protect our rights.</li>
          <li>A successor or buyer in connection with a merger, acquisition, financing or sale of assets, subject to appropriate confidentiality.</li>
        </List>
        <p>Service providers act under contract and may only process information on our instructions.</p>
      </Section>

      <Section number={6} title="International transfers">
        <p>
          Some providers may process information outside the United Kingdom or European Economic Area. Where this happens, we use
          appropriate safeguards such as UK adequacy regulations or standard contractual clauses. You can ask us for details of the
          safeguards used.
        </p>
      </Section>

      <Section number={7} title="Retention">
        <p>
          We keep account and workspace information while your account is active and for a reasonable period afterwards where
          needed for backups, dispute resolution or legal compliance. Spotify tokens are deleted when you disconnect Spotify or
          close your account. Campaign visit data and operational logs are kept for a limited period appropriate to their purpose.
        </p>
      </Section>

      <Section number={8} title="Security">
        <p>
          We use appropriate technical and organisational measures designed to protect personal information, including encryption
          in transit, access controls and keeping Spotify credentials on our servers rather than in the browser. No method of
          transmission or storage is completely secure, so we cannot guarantee absolute security.
        </p>
      </Section>

      <Section number={9} title="Your rights">
        <p>
          Depending on where you live, you may have the right to access, correct, delete, restrict or object to our processing of
          your personal information, to receive a portable copy, and to withdraw consent where processing is based on consent. To
          exercise these rights, contact us at the address in section 1. We may need to verify your identity before responding.
        </p>
        <p>
          If you are in the United Kingdom, you also have the right to complain to the Information Commissioner&rsquo;s Office
          (ICO) at ico.org.uk. We would appreciate the chance to address your concern first.
        </p>
      </Section>

      <Section number={10} title="Children">
        <p>
          MixSongs is intended for people aged 16 and over and is not directed to children. If you believe a child has provided us
          with personal information, please contact us so we can take appropriate steps.
        </p>
      </Section>

      <Section number={11} title="Changes to this policy">
        <p>
          We may update this policy from time to time. If we make material changes, we will take reasonable steps to notify you or
          publish the updated policy with a new effective date.
        </p>
      </Section>

      <Section number={12} title="Contact">
        <p>
          {COMPANY_NAME}
          <br />
          {COMPANY_ADDRESS}
        </p>
      </Section>
    </LegalShell>
  );
}

export function TermsPage() {
  return (
    <LegalShell
      title="Terms & Conditions"
      intro={`These Terms & Conditions govern your use of MixSongs, a service provided by ${COMPANY_NAME}.`}
    >
      <Section number={1} title="Agreement to these terms">
        <p>
          By accessing or using MixSongs, you agree to these Terms &amp; Conditions and our Privacy Policy. If you do not agree,
          you must not use the service. If you use MixSongs on behalf of an organisation, you confirm that you have authority to
          bind that organisation to these terms.
        </p>
      </Section>

      <Section number={2} title="Eligibility and your account">
        <p>
          You must be at least 16 years old to use MixSongs. You agree to provide accurate account information, keep your login
          details secure and notify us promptly if you suspect unauthorised access. You are responsible for activity carried out
          through your account.
        </p>
      </Section>

      <Section number={3} title="Spotify integration">
        <p>
          MixSongs works alongside Spotify and requires a Spotify account to use certain features. Your use of Spotify is governed
          by Spotify&rsquo;s own terms and policies. MixSongs is an independent service and is not affiliated with, sponsored by or
          endorsed by Spotify.
        </p>
        <p>
          You authorise us to access and act on your Spotify account only as needed to provide the features you choose to use. Some
          Spotify features depend on your subscription type, region or Spotify&rsquo;s own technical and policy limits, and may
          change or become unavailable.
        </p>
      </Section>

      <Section number={4} title="Acceptable use">
        <p>You agree not to:</p>
        <List>
          <li>use MixSongs in breach of applicable law or the rights of others;</li>
          <li>infringe intellectual property, privacy or publicity rights;</li>
          <li>upload malicious code, attempt to gain unauthorised access, probe or disrupt the service;</li>
          <li>use automated means to scrape, overload or resell the service without our written permission;</li>
          <li>misrepresent your identity, your relationship with any artist or label, or the nature of campaign metrics;</li>
          <li>use MixSongs to send spam or to promote unlawful, hateful, deceptive or infringing material.</li>
        </List>
      </Section>

      <Section number={5} title="Your content">
        <p>
          You retain ownership of the content you submit to MixSongs, including playlist data, campaign copy, images and imported
          files. You grant us a limited, non-exclusive licence to host, copy, process and display that content solely to operate
          and provide the service to you. You are responsible for having the rights needed to use and share your content.
        </p>
      </Section>

      <Section number={6} title="Campaign pages and public links">
        <p>
          A campaign creates a public landing page that anyone with the link can view. You are responsible for the content you
          publish and for ensuring it is accurate and lawful. Campaign visit counters measure opens of the MixSongs landing page
          while the campaign is active. They are not Spotify streams, listeners, followers or saves, and must not be presented as
          such.
        </p>
      </Section>

      <Section number={7} title="Third-party services">
        <p>
          MixSongs relies on third-party platforms and infrastructure, including Spotify. We do not control those services and are
          not responsible for their availability, content or practices. Links to third-party services are provided for
          convenience only.
        </p>
      </Section>

      <Section number={8} title="Intellectual property">
        <p>
          MixSongs, including its software, design, text, graphics and branding, belongs to {COMPANY_NAME} or its licensors. Subject
          to these terms, we grant you a personal, non-transferable, non-exclusive right to use MixSongs for your permitted
          purposes. You may not copy, modify, distribute or reverse engineer the service except where the law allows it.
        </p>
      </Section>

      <Section number={9} title="Availability and changes">
        <p>
          We aim to keep MixSongs available and reliable, but the service is provided on an &ldquo;as available&rdquo; basis. We may
          change, suspend or withdraw features, impose reasonable usage limits or perform maintenance. We will try to give
          reasonable notice of significant changes where practical.
        </p>
      </Section>

      <Section number={10} title="Disclaimers">
        <p>
          To the fullest extent permitted by law, MixSongs is provided without warranties of any kind, whether express or implied,
          including warranties of merchantability, fitness for a particular purpose and non-infringement. We do not warrant that
          the service will be uninterrupted, error-free or that data or Spotify content will always be available or accurate.
        </p>
      </Section>

      <Section number={11} title="Limitation of liability">
        <p>
          To the fullest extent permitted by law, {COMPANY_NAME} and its directors, employees and agents will not be liable for any
          indirect, incidental, special or consequential loss, or for loss of profits, revenue, goodwill or data, arising out of or
          in connection with your use of MixSongs. Our total liability for any claim relating to the service is limited to the
          greater of the amount you paid us for the service in the twelve months before the claim arose or £100.
        </p>
        <p>
          Nothing in these terms excludes or limits liability that cannot lawfully be excluded or limited, including liability for
          death or personal injury caused by negligence, fraud or fraudulent misrepresentation, or your mandatory consumer rights.
        </p>
      </Section>

      <Section number={12} title="Termination">
        <p>
          You may stop using MixSongs at any time and can disconnect Spotify or request closure of your account. We may suspend or
          terminate access if you materially breach these terms, if required by law or if necessary to protect the service or other
          users. Provisions that by their nature should survive termination will continue to apply.
        </p>
      </Section>

      <Section number={13} title="Governing law">
        <p>
          These terms are governed by the laws of England and Wales. The courts of England and Wales have exclusive jurisdiction over
          disputes arising from these terms, except that if you are a consumer resident elsewhere in the United Kingdom you may also
          bring proceedings in your local courts and keep the benefit of mandatory local law.
        </p>
      </Section>

      <Section number={14} title="Changes to these terms">
        <p>
          We may update these terms from time to time. The updated version will be published on this page with a new effective
          date. Continued use of MixSongs after changes take effect means you accept the updated terms.
        </p>
      </Section>

      <Section number={15} title="Contact">
        <p>
          {COMPANY_NAME}
          <br />
          {COMPANY_ADDRESS}
        </p>
      </Section>
    </LegalShell>
  );
}
