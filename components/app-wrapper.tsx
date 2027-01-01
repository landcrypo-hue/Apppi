"use client";

import type { ReactNode } from "react";
import { PiAuthProvider } from "@/contexts/pi-auth-context";
import { I18nProvider } from "@/contexts/i18n-context";
import { ConfirmProvider } from "@/components/confirm-dialog";
import { ReferralClaimer } from "@/components/referral/referral-claimer";
import { OfflineBanner } from "@/components/offline-banner";
import { ResumeGuard } from "@/components/resume-guard";
import { ThemeProvider } from "@/components/theme-provider";

export function AppWrapper({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <I18nProvider>
        <PiAuthProvider>
          <ConfirmProvider>{children}<ReferralClaimer /><ResumeGuard /><OfflineBanner /></ConfirmProvider>
        </PiAuthProvider>
      </I18nProvider>
    </ThemeProvider>
  );
}
