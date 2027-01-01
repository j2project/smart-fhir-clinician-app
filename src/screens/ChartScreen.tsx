import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { moment } from '../dates';
import { PANELS } from '../domain';
import type { PanelKey } from '../domain';
import { accessTo } from '../permissions';
import { emptyChart, readAgain, readChart, saidSignedOut } from '../records/chart';
import type { Source } from '../records/source';
import type { Way } from '../smart/session';
import { Button, Heading, Note, Skeleton, useAnnounce, useKeepFocus, useWide } from '../system';
import { NOUNS, canTryAgain, gapWords, patientWarnings, troubleWords, waitWords } from '../words';
import { wayBack } from '../sign-in-words';
import { AskedAllowed } from './AskedAllowed';
import { Banner } from './Banner';
import { AllergyList, MeasureList, OrderList, ProblemList } from './Lists';
import { Page } from './Page';
import { PanelCard } from './PanelCard';

/** Reads the chart when it appears, and stops when it goes away. */
function useChart(source: Source) {
  const [chart, change] = useState(() => emptyChart(source.granted)),
    [round, setRound] = useState(0),
    stop = useRef<AbortController>(null);
  useEffect(() => {
    const here = new AbortController();
    stop.current = here;
    void readChart(source, change, here.signal);
    return () => here.abort();
  }, [source, round]);
  const again = useCallback(
    (key: PanelKey) => {
      if (stop.current) void readAgain(key, source, change, stop.current.signal);
    },
    [source],
  );
  return { chart, again, startAgain: () => setRound((n) => n + 1) };
}

function RanOut({
  way,
  readAt,
  onSignIn,
}: {
  way: Way;
  readAt: number | null;
  onSignIn: (() => void) | null;
}) {
  return (
    <div className="j-card j-card--tone ran-out" data-tone="check" role="alert">
      <Heading level={2} icon="waiting">
        The sign-in ran out
      </Heading>
      <p>
        {readAt === null
          ? 'Nothing was read before that.'
          : `What you see was read on ${moment(readAt)}. It may have changed since then.`}{' '}
        {wayBack(way)}
      </p>
      {way === 'alone' && onSignIn && (
        <p>
          <Button
            variant="primary"
            icon="refresh"
            tip="Opens the sign-in of the practice server again"
            onClick={onSignIn}
          >
            Sign in again
          </Button>
        </p>
      )}
    </div>
  );
}

export function ChartScreen({
  bar,
  source,
  scope,
  way,
  over: timeIsUp,
  onOver,
  onSignIn,
  onOwn,
}: {
  /** What stands above the chart. Only a warning about the patient’s record comes before it. */
  bar?: ReactNode;
  source: Source;
  scope: string;
  way: Way;
  /** The time of the sign-in is up. The server can also say so earlier. */
  over: boolean;
  onOver?: () => void;
  onSignIn: (() => void) | null;
  onOwn: (() => void) | null;
}) {
  const { chart, again, startAgain } = useChart(source),
    { patient, panels, readAt } = chart,
    { granted } = source;
  const over = timeIsUp || saidSignedOut(chart);
  const wide = useWide('64rem'),
    announce = useAnnounce(),
    area = useRef<HTMLDivElement>(null);
  useKeepFocus(area);

  const warnings = patient.is === 'read' ? patientWarnings(patient.who) : [],
    ready = patient.is === 'read' && PANELS.every((k) => panels[k].is !== 'reading');
  // A chart that didn’t come is news too. Without this, the last thing heard would be “Reading”.
  const heard = ready
    ? ['The chart is here.', ...warnings, gapWords(panels)].join(' ')
    : patient.is === 'failed'
      ? `${troubleWords(patient.trouble).title}. No record is shown.`
      : '';
  useEffect(() => {
    if (heard) announce(heard);
  }, [heard, announce]);
  useEffect(() => {
    if (over) onOver?.();
  }, [over, onOver]);

  const from = source.kind === 'own' ? 'The app’s own records' : 'Practice server';
  const ranOut = over && <RanOut way={way} readAt={readAt} onSignIn={onSignIn} />;

  if (patient.is === 'reading')
    return (
      <div className="stack">
        {bar}
        <section className="j-card">
          <h1 className="vh">Opening the chart</h1>
          <Skeleton label={waitWords(patient.wait, 'who the patient is')} />
        </section>
      </div>
    );
  if (patient.is === 'failed') {
    const { title, text } = troubleWords(patient.trouble);
    const page = (
      <Page
        icon="missing"
        tone="check"
        title={title}
        actions={
          <>
            {over && way === 'alone' && onSignIn && (
              <Button
                variant="primary"
                icon="refresh"
                tip="Opens the sign-in of the practice server again"
                onClick={onSignIn}
              >
                Sign in again
              </Button>
            )}
            {canTryAgain(patient.trouble) && !over && (
              <Button
                variant="primary"
                icon="refresh"
                tip="Asks the record system once more"
                onClick={startAgain}
              >
                Try again
              </Button>
            )}
            {onOwn && (
              <Button
                icon="record"
                tip="Shows made-up patients that come with the app. No sign-in, no network"
                onClick={onOwn}
              >
                Use the app’s own records
              </Button>
            )}
          </>
        }
      >
        <p>
          {text} {over && wayBack(way)}
        </p>
        <p className="muted">Without the patient’s name, no record is shown.</p>
      </Page>
    );
    return (
      <div className="stack">
        {bar}
        {page}
      </div>
    );
  }

  const ledger = (
    <AskedAllowed chart={chart} granted={granted} scope={scope} way={way} wide={wide} />
  );
  const common = <K extends PanelKey>(k: K) => ({
    k,
    panel: panels[k],
    access: accessTo(k, granted),
    signedOut: over,
    onAgain: () => again(k),
  });
  return (
    <div className="stack" ref={area}>
      {warnings.length > 0 && <Note tone="stopped">{warnings.join(' ')}</Note>}
      {bar}
      <Banner who={patient.who} from={from} readAt={readAt} over={over} />
      {ranOut}
      <div className="chart">
        {!wide && ledger}
        <div className="panels">
          <PanelCard {...common('allergies')}>
            {({ items }) => <AllergyList items={items} />}
          </PanelCard>
          <PanelCard {...common('problems')}>
            {({ items }) => <ProblemList items={items} />}
          </PanelCard>
          <PanelCard {...common('orders')} note="What was ordered, not what the patient takes.">
            {({ items }) => <OrderList items={items} />}
          </PanelCard>
          <PanelCard {...common('vitals')}>
            {(shown) => <MeasureList shown={shown} what={NOUNS.vitals.many} />}
          </PanelCard>
          <PanelCard {...common('results')}>
            {(shown) => <MeasureList shown={shown} what={NOUNS.results.many} />}
          </PanelCard>
        </div>
        {wide && ledger}
      </div>
    </div>
  );
}
