import Link from 'next/link'
import {
  DAIJIN_CONTACT_EMAIL,
  DaijinLegalPage,
  LegalSection,
} from '@/components/daijin/legal-page'
import { pageMetadata } from '@/lib/site'

export const metadata = pageMetadata(
  '/daijin/tos',
  'daijin terms of service',
  'terms of service for daijin, a private on-device iphone spending tracker.',
)

export default function DaijinTosPage() {
  return (
    <DaijinLegalPage
      current="tos"
      title="terms of service"
      summary="These terms govern your use of Daijin, a personal on-device iOS spending tracker developed by Sanjai Balajee. By using Daijin, you agree to these terms."
    >
      <LegalSection title="1. personal use">
        <p>
          Daijin is provided for personal expense tracking. You may use it only with your own
          financial accounts, bank statements, messages, notifications, and email inbox.
        </p>
      </LegalSection>

      <LegalSection title="2. accuracy and not financial advice">
        <p>
          Daijin parses bank alerts, messages, notifications, and statements on a best-effort basis.
          Formats change without notice, so automated imports may occasionally miss, duplicate, or
          misread an entry.
        </p>
        <p>
          Daijin is a personal tracking tool — not financial, accounting, tax, or legal advice.
          Always verify balances, due dates, and charges against your bank's official statements.
        </p>
      </LegalSection>

      <LegalSection title="3. optional integrations">
        <p>
          Connecting Gmail, Apple Shortcuts automations, or importing bank statements is optional
          and controlled by you. Use of the Gmail integration is also subject to Google's terms and
          permissions, and you may disconnect or revoke access at any time. See the{' '}
          <Link
            href="/daijin/privacy"
            className="underline underline-offset-4 hover:text-neutral-950 dark:hover:text-neutral-100"
          >
            privacy policy
          </Link>{' '}
          for how data is handled.
        </p>
        <p>
          Daijin is an independent app and is not affiliated with, endorsed by, or sponsored by
          Axis Bank, HSBC, Apple, or Google.
        </p>
      </LegalSection>

      <LegalSection title="4. local data and backups">
        <p>
          All ledger data is stored locally on your iPhone. Because Daijin does not operate servers
          or store remote copies of your ledger, you are responsible for exporting backups (CSV or
          JSON) if you want to retain your data before erasing the ledger, uninstalling the app, or
          switching devices.
        </p>
      </LegalSection>

      <LegalSection title="5. disclaimer and limitation of liability">
        <p>
          Daijin is provided "as is" and "as available", without warranties of any kind, whether
          express or implied, including merchantability, fitness for a particular purpose, or
          non-infringement.
        </p>
        <p>
          To the fullest extent permitted by law, Sanjai Balajee is not liable for any indirect,
          incidental, special, or consequential damages, data loss, or financial discrepancies
          arising from your use of Daijin.
        </p>
      </LegalSection>

      <LegalSection title="6. changes and contact">
        <p>
          These terms may be updated from time to time. Continued use of Daijin after an update
          means you accept the revised terms. Questions can be sent to{' '}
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
