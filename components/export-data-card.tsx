'use client';

import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';

/** Settings card to download a copy of all personal data (UU PDP Pasal 13). */
export function ExportDataCard() {
  return (
    <section className="mt-5 rounded-2xl border bg-card p-5 shadow-sm sm:p-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-bold">Download my data</h2>
          <p className="text-xs text-muted-foreground">A copy of your profile, classes, test results, submissions, chat messages, feedback and parent links, as a JSON file.</p>
        </div>
        <a href="/api/settings/export" download>
          <Button type="button" variant="outline"><Download className="size-4" />Download</Button>
        </a>
      </div>
    </section>
  );
}
