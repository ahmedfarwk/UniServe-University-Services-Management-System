import Link from "next/link";
import { KeyRound } from "lucide-react";

import { Panel } from "@/components/app/panel";
import { Code } from "@/components/app/request-number";
import { formatDate } from "@/lib/format";

/** Who is signed in, from the database: name, student code and when the account was made. */
export function AccountPanel({
  fullName,
  studentCode,
  memberSince,
}: {
  fullName: string;
  studentCode: string;
  memberSince: Date;
}) {
  return (
    <Panel aria-labelledby="account-title">
      <Panel.Header title={<span id="account-title">Your account</span>} />
      <Panel.Body>
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2.5 text-small">
          <dt className="text-ink-muted">Name</dt>
          <dd className="font-semibold break-words text-ink" data-testid="account-name">
            {fullName}
          </dd>
          <dt className="text-ink-muted">Student code</dt>
          <dd className="text-ink" data-testid="account-code">
            <Code>{studentCode}</Code>
          </dd>
          <dt className="text-ink-muted">Joined UniServe</dt>
          <dd className="text-ink">{formatDate(memberSince.toISOString())}</dd>
        </dl>
        <Link
          href="/change-password"
          className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-button text-small font-semibold text-petrol-700 underline-offset-2 hover:underline"
        >
          <KeyRound aria-hidden="true" className="size-4" />
          Change password
        </Link>
      </Panel.Body>
    </Panel>
  );
}
