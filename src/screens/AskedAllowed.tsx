import type { Access, Panels } from '../domain';
import { ASKED, accessTo, askFor } from '../permissions';
import type { Granted } from '../permissions';
import { Icon, More } from '../system';
import type { Chart } from '../records/chart';
import { clean } from '../text';
import { deed } from '../words';
import { Scope } from './Scope';

/** What the reader sees for each way a permission can come back. The drawing and the word come from one place. */
const ANSWERS = {
  all: { word: 'Yes', tone: 'supported', icon: 'check' },
  part: { word: 'A part', tone: 'check', icon: 'lookCloser' },
  none: { word: 'No', tone: 'stopped', icon: 'close' },
} as const;

/** The line from “asked” to “allowed”: it arrives, it gets thinner, or it ends at a closed door. */
function Wire({ is }: { is: Access['is'] }) {
  return (
    <svg className="wire" viewBox="0 0 56 20" aria-hidden="true">
      <circle cx="5" cy="10" r="3.5" className="wire__dot" />
      {is === 'all' && <path d="M9 10H50M44 4l7 6-7 6" />}
      {is === 'part' && (
        <>
          <path d="M9 6H26L34 10 26 14H9" className="wire__soft" />
          <path d="M34 10H50M45 5.500l6 4.500-6 4.500" />
        </>
      )}
      {is === 'none' && <path d="M9 10H28M34 2V18M40 5l10 10M50 5L40 15" />}
    </svg>
  );
}

function did(a: Answer, chart: Chart): string {
  if (a.part !== 'patient') return deed(chart.panels[a.part]);
  if (a.is === 'none') return 'Didn’t ask the server';
  return { reading: 'Reading now', read: 'Read 1 record', failed: 'Asked, got no record' }[
    chart.patient.is
  ];
}

/** One answer for the headline, the drawing and the word. A server can also say no later, when the app asks for the records. */
const answers = (granted: Granted, panels: Panels) =>
  ASKED.map((a) => {
    const refused = a.part !== 'patient' && panels[a.part].is === 'notAllowed',
      access = accessTo(a.part, granted),
      unusable = access.is === 'none' && access.why === 'unusable';
    return { ...a, is: refused ? ('none' as const) : access.is, unusable };
  });
type Answer = ReturnType<typeof answers>[number];

/** The names of everything that didn’t come back in full. */
const gaps = (all: readonly Answer[]) =>
  all.flatMap(({ is, shows, unusable }) =>
    is === 'all'
      ? []
      : [`${shows}: ${is === 'part' ? 'only a part' : unusable ? 'not usable' : 'not allowed'}`],
  );

function Table({ chart, all }: { chart: Chart; all: readonly Answer[] }) {
  return (
    <table className="ledger">
      <thead>
        <tr>
          <th scope="col">The app asked for</th>
          <th scope="col">Allowed</th>
        </tr>
      </thead>
      <tbody>
        {all.map((a) => {
          const { is } = a,
            answer = ANSWERS[is];
          return (
            <tr key={a.part} data-is={is} data-tone={answer.tone}>
              <th scope="row">
                <span className="ledger__name">{a.shows}</span>
                <Scope of={a} />
              </th>
              <td>
                <span className="ledger__cell">
                  <Wire is={is} />
                  <span className="ledger__answer">
                    <span className="ledger__word">
                      <Icon name={answer.icon} size="s" />
                      {a.unusable ? 'Not usable' : answer.word}
                    </span>
                    <span className="small muted">{did(a, chart)}</span>
                  </span>
                </span>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** Beside the chart on a laptop. On a phone it’s one line that names what is missing, and one tap opens it. */
export function AskedAllowed({
  chart,
  granted,
  scope,
  way,
  wide,
}: {
  chart: Chart;
  granted: Granted;
  /** The server’s answer, word for word. */
  scope: string;
  way: 'chart' | 'alone';
  wide: boolean;
}) {
  const all = answers(granted, chart.panels),
    n = all.filter((a) => a.is === 'all').length,
    missing = gaps(all),
    line = `${n} of ${ASKED.length} allowed in full`;
  const body = (
    <>
      <Table chart={chart} all={all} />
      <More icon="code" title="Word for word">
        <dl className="words">
          <dt>Asked</dt>
          <dd>
            <code>{askFor(way)}</code>
          </dd>
          <dt>Allowed</dt>
          <dd>
            <code>{clean(scope, 2000) ?? 'Nothing'}</code>
          </dd>
        </dl>
      </More>
    </>
  );
  if (!wide)
    return (
      <div className="j-card asked asked--line">
        <More
          icon="consent"
          title={
            <span className="asked__line">
              <h2>Asked and allowed</h2>
              <span className="small">{missing.length > 0 ? missing.join('. ') : line}</span>
            </span>
          }
        >
          {body}
        </More>
      </div>
    );
  return (
    <aside className="j-card asked" aria-labelledby="asked-title">
      <header>
        <h2 id="asked-title">Asked and allowed</h2>
        <p className="small muted">
          {line}
          {missing.length > 0 && '. The rest says so, and never looks empty'}.
        </p>
      </header>
      {body}
    </aside>
  );
}
