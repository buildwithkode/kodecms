// Word Count's admin page: reading time of the latest entries.
// A plugin admin page is one ES module. Its default export gets the admin kit
// (np) and returns the page component. Plain JS, no build step needed.
export default function page(np) {
  const { React, ui, api, toast } = np;
  const h = React.createElement;
  const { useEffect, useState } = React;

  return function ReadingTime() {
    const [rows, setRows] = useState(null);

    useEffect(() => {
      api
        .get('/entries', { params: { limit: 50, sort: 'recent' } })
        .then((res) => setRows((res.data?.data ?? res.data ?? []).filter((e) => e.data && e.data._word_count != null)))
        .catch((err) => {
          toast.error(np.apiErrorMessage(err, 'Could not load pages'));
          setRows([]);
        });
    }, []);

    const total = (rows ?? []).reduce((n, e) => n + (e.data._word_count || 0), 0);

    return h('div', { className: 'space-y-4' },
      h(ui.Card, { className: 'p-4' },
        h('p', { className: 'text-sm text-muted-foreground' }, 'Pages measured'),
        h('p', { className: 'text-2xl font-semibold' }, rows ? rows.length : '…'),
        h('p', { className: 'text-sm text-muted-foreground mt-1' }, `${total.toLocaleString()} words in all`),
      ),
      h(ui.Card, { className: 'p-0 overflow-hidden' },
        rows === null
          ? h('p', { className: 'p-4 text-sm text-muted-foreground' }, 'Loading…')
          : rows.length === 0
            ? h('p', { className: 'p-4 text-sm text-muted-foreground' }, 'No measured pages yet. Save a page with text in it.')
            : h(ui.Table, null,
                h(ui.TableHeader, null, h(ui.TableRow, null,
                  h(ui.TableHead, null, 'Page'),
                  h(ui.TableHead, { className: 'text-right' }, 'Words'),
                  h(ui.TableHead, { className: 'text-right' }, 'Reading time'),
                )),
                h(ui.TableBody, null, rows.map((e) => h(ui.TableRow, { key: e.id },
                  h(ui.TableCell, null, h(np.Link, { href: `/pages/${e.id}/edit`, className: 'hover:underline' }, e.slug)),
                  h(ui.TableCell, { className: 'text-right tabular-nums' }, e.data._word_count),
                  h(ui.TableCell, { className: 'text-right tabular-nums' }, `${e.data._reading_time_minutes} min`),
                ))),
              ),
      ),
    );
  };
}
