import React from "react";
import Link from "next/link";

export default function TermsOfServicePage() {
  return (
    <main style={{ maxWidth: 780, margin: "40px auto", padding: "0 20px", lineHeight: 1.6, fontFamily: "Arial, sans-serif" }}>
      <p><Link href="/">← Back to Eservices</Link></p>
      <h1>Terms of Service — Eservices</h1>
      <p style={{ color: "#6b7280" }}>Last updated: December 2026</p>

      <h2>1. Acceptance of Terms</h2>
      <p>
        By accessing or using Eservices at https://apppi.landcrypo.workers.dev within Pi Browser, you agree to these Terms of Service. If you do not agree, please do not use the application. You must be at least 18 years old.
      </p>
      <h2>2. What Eservices Is</h2>
      <p>
        Eservices is a helper tool: guides and checklists for common administrative procedures, a letter generator, a document scanner and vault, tools for managing rentals and buildings, and a directory of professionals. Eservices does not issue official documents, does not act on your behalf with any authority, and does not provide legal, tax, accounting or financial advice. Content and templates are informational; check important matters with the relevant authority or a qualified professional.
      </p>
      <h2>3. Services and Pi Payments</h2>
      <p>
        Some features are free within stated limits and others are paid exclusively in Pi on Pi Network. Applicable amounts in Pi are displayed before you confirm payment. Once a blockchain transaction is finalized on Pi Network, payments are generally non-refundable unless a service could not be delivered due to a system error on our side. Eservices does not handle payment of your bills, rent, or taxes.
      </p>
      <h2>4. Professionals Directory</h2>
      <p>
        The directory lets users find professionals and send them requests. Eservices only connects people: we are not a party to any agreement between a client and a professional, we do not verify qualifications, licences or insurance, and we do not guarantee the quality, price or outcome of any work. Check the professional before entrusting work to them. Professional profiles, requests and reviews must be truthful and respectful. Profiles must not contain contact details in public text, links, offers of payment outside the application, or unlawful, misleading or offensive content. We may hide content, limit or suspend a profile, or remove reviews that break these rules or that appear abusive or fake. Reviews may be written only about real requests that were accepted.
      </p>
      <h2>5. User Responsibilities</h2>
      <p>
        You must access the application through Pi Browser using a valid Pi Network account, keep the information you enter accurate and lawful, have the right to use any personal data about other people that you enter (such as tenants or co-owners), review payment details before confirming any transaction in your Pi Wallet, and refrain from misusing the platform, attempting to bypass its rules, or disrupting service operations.
      </p>
      <h2>6. Availability and Disclaimer</h2>
      <p>
        Services are provided on an &quot;as is&quot; and &quot;as available&quot; basis. Because Eservices relies on Pi Network, Pi Browser, and cloud hosting infrastructure, we do not guarantee uninterrupted or error-free availability at all times. Keep your own copies of important documents.
      </p>
      <h2>7. Limitation of Liability</h2>
      <p>
        To the maximum extent permitted by applicable law, Eservices is not liable for indirect, incidental, or network-related losses arising from blockchain congestion, wallet issues, or third-party service interruptions, nor for losses resulting from reliance on informational content, or from dealings between users and professionals.
      </p>
      <h2>8. Account Closure</h2>
      <p>
        You can delete your account from your profile at any time. We may suspend or close accounts that seriously or repeatedly break these Terms.
      </p>
      <h2>9. Changes to These Terms</h2>
      <p>
        We may update these Terms of Service from time to time. Continued use of Eservices after updates are published constitutes acceptance of the revised terms.
      </p>
      <h2>10. Contact</h2>
      <p>
        For support or inquiries regarding these Terms of Service, contact us at: eservicesdev69@gmail.com.
      </p>
    </main>
  );
}
