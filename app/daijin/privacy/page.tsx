import {
  DAIJIN_CONTACT_EMAIL,
  DaijinLegalPage,
  LegalSection,
} from '@/components/daijin/legal-page'
import { pageMetadata } from '@/lib/site'

export const metadata = pageMetadata(
  '/daijin/privacy',
  'daijin privacy policy',
  'privacy policy for daijin, a private on-device iphone spending tracker.',
)

export default function DaijinPrivacyPage() {
  return (
    <DaijinLegalPage
      current="privacy"
      title="privacy policy"
      summary="Daijin is a private iPhone spending tracker built by Sanjai Balajee. Your financial data stays on your iPhone. Daijin has no backend servers, no user accounts, no analytics, and no advertising or tracking."
    >
      <LegalSection title="1. what stays on your device">
        <p>
          Everything you record in Daijin — manual entries, accounts, categories, merchant rules,
          and parsed transaction details — is stored locally on your iPhone in an SQLite database
          protected by iOS Complete File Protection.
        </p>
        <p>
          Daijin does not collect telemetry, crash analytics, or usage data, and never uploads your
          ledger to developer servers.
        </p>
      </LegalSection>

      <LegalSection title="2. optional gmail connection">
        <p>
          You may optionally connect your Gmail account to import supported bank transaction alerts
          (Axis Bank and HSBC alerts sent or forwarded to your inbox).
        </p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong>Read-only scope:</strong> Daijin requests only the{' '}
            <code className="rounded bg-neutral-100 px-1 py-0.5 text-xs text-neutral-900 dark:bg-neutral-800 dark:text-neutral-100">
              gmail.readonly
            </code>{' '}
            permission. It never sends, modifies, or deletes email.
          </li>
          <li>
            <strong>On-device parsing:</strong> Requests go directly from your iPhone to Google's
            Gmail API over an ephemeral session (no URL cache, no cookies). Emails are parsed on
            your iPhone; Daijin keeps only the parsed amount, merchant, date, and card or account
            hint, and discards the raw email body.
          </li>
          <li>
            <strong>Tokens and backups:</strong> Google OAuth tokens are stored only in the iOS
            Keychain and are never logged or transmitted to any third party. While Gmail-imported
            data is in your ledger, Daijin excludes its ledger folder from iCloud and computer
            backups.
          </li>
        </ul>
        <p>
          Daijin's use and transfer to any other app of information received from Google APIs will
          adhere to the{' '}
          <a
            href="https://developers.google.com/terms/api-services-user-data-policy"
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-4 hover:text-neutral-950 dark:hover:text-neutral-100"
          >
            Google API Services User Data Policy
          </a>
          , including the Limited Use requirements. Daijin does not sell, share, transfer, or use
          Google user data for advertising, profiling, or training AI or machine learning models.
        </p>
      </LegalSection>

      <LegalSection title="3. other optional sources">
        <p>
          Optional imports via Apple Shortcuts (Apple Pay taps, bank SMS, bank or Wallet
          notifications, and Mail automations) and bank statement files (Axis CSV and HSBC PDF) are
          parsed strictly on your iPhone. Raw message text, imported statement files, and statement
          PDF passwords are not kept after parsing.
        </p>
      </LegalSection>

      <LegalSection title="4. your controls and data deletion">
        <p>
          You can disconnect Gmail at any time in <strong>Settings → Sources → Gmail</strong>, which
          revokes OAuth access and lets you choose whether to keep or remove Gmail-imported entries.
          You can also revoke access from your{' '}
          <a
            href="https://myaccount.google.com/permissions"
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-4 hover:text-neutral-950 dark:hover:text-neutral-100"
          >
            Google Account permissions
          </a>
          .
        </p>
        <p>
          You can export your ledger (CSV or JSON) or permanently erase all local data at any time
          in <strong>Settings → Export and erase</strong>, or by deleting the app from your iPhone.
        </p>
      </LegalSection>

      <LegalSection title="5. changes and contact">
        <p>
          If this policy changes, the updated version will be posted at this URL with a revised
          date. Questions or requests can be sent to{' '}
          <a
            href={`mailto:${DAIJIN_CONTACT_EMAIL}`}
            className="underline underline-offset-4 hover:text-neutral-950 dark:hover:text-neutral-100"
          >
            {DAIJIN_CONTACT_EMAIL}
          </a>
          .
        </p>
      </LegalSection>
    </DaijinLegalPage>
  )
}
