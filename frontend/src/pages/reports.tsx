import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { sections, type ReportView } from '@trackmyexpense/shared';
import { request, useSpace, describe } from '@/lib/api';
import { PageHeader, Results, DateRangePicker, MerchantSelector, Pager } from '@/components/common';

export default function Reports() {
  const { dates, categories, toast } = useSpace();
  const [chosen, select] = useState<string[]>([...sections]),
    [cats, pick] = useState<string[]>([]),
    [page, change] = useState(1),
    [busy, wait] = useState(false);
  const body = {
    ...dates,
    merchant: dates.merchant || undefined,
    categories: cats,
    sections: chosen,
    page,
  };
  const query = useQuery({
    queryKey: ['reports', body],
    queryFn: ({ signal }) => request<ReportView>('reports/preview', body, 'POST', signal),
    enabled: !!chosen.length,
  });
  async function download() {
    wait(true);
    try {
      const blob = await request<Blob>('reports/pdf', body),
        a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'TrackMyExpense_' + dates.from + '_' + dates.to + '.pdf';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    } catch (e) {
      toast(describe(e));
    } finally {
      wait(false);
    }
  }
  function toggle(list: string[], key: string) {
    change(1);
    return list.includes(key) ? list.filter((v) => v !== key) : [...list, key];
  }
  return (
    <>
      <PageHeader heading="Reports">
        <button className="btn primary" disabled={busy || !chosen.length} onClick={download}>
          <Download />
          {busy ? 'Exporting…' : 'Export PDF'}
        </button>
      </PageHeader>
      <div className="split reports">
        <section className="panel stack">
          <h2>Report options</h2>
          <div className="field">
            Date range
            <DateRangePicker />
          </div>
          <div className="field">
            Merchant
            <MerchantSelector />
          </div>
          <details>
            <summary>Categories · {cats.length || 'All'}</summary>
            {cats.length > 0 && (
              <button
                onClick={() => {
                  pick([]);
                  change(1);
                }}
                className="link"
              >
                Clear selection
              </button>
            )}
            {[
              ...categories.filter((c) => c.active),
              { id: 'unclassified', displayName: 'Unclassified' },
            ].map((c) => (
              <label key={c.id} className="check">
                <input
                  type="checkbox"
                  checked={cats.includes(c.id)}
                  onChange={() => pick(toggle(cats, c.id))}
                />
                {c.displayName}
              </label>
            ))}
          </details>
          <h3>Include sections</h3>
          {sections.map((s) => (
            <label className="check" key={s}>
              <input
                type="checkbox"
                checked={chosen.includes(s)}
                onChange={() => select(toggle(chosen, s))}
              />
              {s}
            </label>
          ))}
        </section>
        <section className="paper">
          {!chosen.length ? (
            <p>Choose at least one section.</p>
          ) : (
            <Results query={query}>
              {(view) => (
                <>
                  <iframe sandbox="" title="Report preview" srcDoc={view.html} />
                  <Pager data={view} change={change} />
                </>
              )}
            </Results>
          )}
        </section>
      </div>
    </>
  );
}
