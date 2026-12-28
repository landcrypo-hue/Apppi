import React from "react";
import Link from "next/link";

export default function PrivacyPolicyPage() {
  return (
    <main style={{ maxWidth: 780, margin: "40px auto", padding: "0 20px", lineHeight: 1.6, fontFamily: "Arial, sans-serif" }}>
      <p><Link href="/">← Back to Eservices</Link></p>
      <h1>Privacy Policy — Eservices</h1>
      <p style={{ color: "#6b7280" }}>Last updated: December 2026</p>

      <h2>1. Overview</h2>
      <p>
        Eservices (&quot;we&quot;, &quot;our&quot;, or &quot;us&quot;) is an application for everyday paperwork and property management that runs inside Pi Browser on Pi Network, at https://apppi.landcrypo.workers.dev. This Privacy Policy explains what information we collect, why, and the choices you have.
      </p>
      <h2>2. Information We Collect</h2>
      <p>
        Account: when you sign in with Pi Network we may receive your public Pi username and your user identifier. We never see or store your passphrase or private keys.
      </p>
      <p>
        Content you enter: the information you add to use the features, such as letters, scanned documents and files in your vault, rental and building records (properties, tenants, units, amounts, notes), expiry dates and reminders, and your preferences such as language.
      </p>
      <p>
        Professionals directory: if you create a professional profile, we store the details you choose to publish (name, trade, city, description, services and prices, photo). If you send or accept a request, your phone or WhatsApp number, if you entered one, is shown only to the other person in that request. Reviews you write are stored with your username.
      </p>
      <p>
        Payments: when you make a Pi payment we record the service, amount, payment status, transaction identifier and timestamps.
      </p>
      <p>
        Technical data: standard technical logs (such as browser type, device information, and timestamps) and a small amount of local storage on your device (for example your chosen language).
      </p>
      <h2>3. How We Use Information</h2>
      <p>
        We use information only to authenticate you through Pi Network, deliver the features you use, process and confirm Pi payments, send in-app notifications and reminders, operate the professionals directory and its reviews, prevent fraud and abuse, and fix errors. We do not sell your data and we do not show advertising.
      </p>
      <h2>4. Who Can See Your Information</h2>
      <p>
        Your vault, letters, rental and building records are private to your account. Information you enter about other people (for example tenants or co-owners) is your responsibility: only enter what you are allowed to use. A public professional profile, and reviews about it, are visible to other signed-in users. When you share a link yourself (for example a tenant portal link), anyone with that link can see what it shows.
      </p>
      <h2>5. Payments and Third-Party Services</h2>
      <p>
        Payments are processed exclusively through the Pi Network SDK and Pi blockchain. We do not ask for or store your wallet passphrase or private keys. The application is hosted on Cloudflare infrastructure and relies on Pi Network and Pi Browser; those services have their own privacy policies.
      </p>
      <h2>6. Retention, Export and Deletion</h2>
      <p>
        You can export your data and delete your account from your profile inside the application. Account deletion removes your content. Records of payments and of paid transactions may be kept as long as needed for accounting, security, or legal obligations. Deletion may be refused while a paid transaction is still in progress.
      </p>
      <h2>7. Security</h2>
      <p>
        We apply reasonable technical safeguards to protect your information. No online service can guarantee absolute security.
      </p>
      <h2>8. Children</h2>
      <p>
        Eservices is not intended for people under 18.
      </p>
      <h2>9. Changes to This Policy</h2>
      <p>
        We may update this Privacy Policy from time to time. The date at the top shows the latest update.
      </p>
      <h2>10. Contact Us</h2>
      <p>
        If you have questions about this Privacy Policy or your data on Eservices, please contact us at: eservicesdev69@gmail.com.
      </p>
    </main>
  );
}
