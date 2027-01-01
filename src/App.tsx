import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Start } from './launch';
import { SCOPES, ownSource, readRoute } from './records/own';
import type { Demo } from './records/own';
import type { OwnPatient } from './records/own-data';
import { serverSource } from './records/reader';
import { ChartScreen } from './screens/ChartScreen';
import { DemoBar, VisitBar } from './screens/ModeBar';
import { Page, Refused } from './screens/Page';
import { ALONE } from './smart/servers';
import { endVisit, signIn } from './smart/session';
import type { Pass } from './smart/session';
import { forget } from './smart/tab';
import { Button, Shell, Skeleton, useFreshPage, useNotify, usePageTitle, useRoute } from './system';

const NAME = 'SMART on FHIR Clinician App';
type Now = Start | { readonly is: 'waiting' };

/** The app’s own records. The address says which patient, and what the demo changes. */
function OwnChart({
  patient,
  demo,
  onSignIn,
}: {
  patient: OwnPatient;
  demo: Demo;
  onSignIn: () => void;
}) {
  const source = useMemo(() => ownSource(patient, demo), [patient, demo]);
  return (
    <div className="stack">
      <DemoBar
        patient={patient}
        demo={demo}
        onPick={(p, d) => (location.hash = `#/own/${p}/${d}`)}
        onSignIn={onSignIn}
      />
      {/* A new chart for each choice. The bar above stays, and so does the place of the keyboard. */}
      <ChartScreen
        key={`${patient}/${demo}`}
        source={source}
        scope={SCOPES[demo]}
        way="chart"
        over={demo === 'ran-out'}
        onSignIn={null}
        onOwn={null}
      />
    </div>
  );
}

/** The longest time a browser timer can count, about 24 days. No pass here lasts that long. */
const LONGEST = 2 ** 31 - 1;

/** A visit at the practice server. */
function VisitChart({
  pass,
  onSignIn,
  onSignOut,
}: {
  pass: Pass;
  onSignIn: () => void;
  onSignOut: () => void;
}) {
  const [source] = useState(() => serverSource(pass)),
    [over, setOver] = useState(false);
  useEffect(() => {
    const left = pass.endsAt - Date.now();
    if (left > LONGEST) return;
    const timer = setTimeout(() => setOver(true), Math.max(0, left));
    // A computer that sleeps stops its timers too, so the clock is read again when somebody comes back.
    const look = () => {
      if (Date.now() >= pass.endsAt) setOver(true);
    };
    window.addEventListener('focus', look);
    document.addEventListener('visibilitychange', look);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('focus', look);
      document.removeEventListener('visibilitychange', look);
    };
  }, [pass]);
  const end = useCallback(() => {
    setOver(true);
    endVisit(pass.way);
  }, [pass.way]);
  return (
    <ChartScreen
      bar={<VisitBar pass={pass} over={over} onSignOut={onSignOut} />}
      source={source}
      scope={pass.scope}
      way={pass.way}
      over={over}
      onOver={end}
      onSignIn={onSignIn}
      onOwn={onSignOut}
    />
  );
}

const TITLES = {
  own: 'Chart',
  visit: 'Chart',
  refused: 'Not opened',
  waiting: 'Opening',
  missing: 'No page',
};

function Screens({ now, setNow }: { now: Now; setNow: (now: Now) => void }) {
  const own = readRoute(useRoute()),
    notify = useNotify(),
    page = now.is === 'own' && !own ? 'missing' : now.is;
  useFreshPage(page);
  // The patient’s name stays out of the title: a browser writes titles into its history.
  usePageTitle(NAME, TITLES[page]);
  const goSignIn = () => {
    setNow({ is: 'waiting' });
    void signIn(ALONE, null).then((x) => {
      if (typeof x !== 'string') setNow({ is: 'refused', why: x });
    });
  };
  const goOwn = () => {
    forget();
    location.hash = '#/';
    setNow({ is: 'own' });
  };
  const signOut = () => {
    goOwn();
    notify({
      tone: 'plain',
      icon: 'info',
      text: 'Signed out. The sign-in is gone from this tab. These are the app’s own records.',
    });
  };

  if (now.is === 'waiting')
    return (
      <section className="page j-card">
        <h1>Opening the practice server</h1>
        <Skeleton label="Checking the record system and the sign-in" lines={3} />
        <Button
          icon="record"
          tip="Stops the sign-in, and shows made-up patients that come with the app"
          // The second click of a double click on “Open it with the practice server” may land here.
          onClick={(e) => e.detail < 2 && goOwn()}
        >
          Use the app’s own records
        </Button>
      </section>
    );
  if (now.is === 'refused') return <Refused why={now.why} onSignIn={goSignIn} onOwn={goOwn} />;
  if (now.is === 'visit')
    return <VisitChart pass={now.pass} onSignIn={goSignIn} onSignOut={signOut} />;
  if (!own)
    return (
      <Page
        icon="search"
        tone="plain"
        title="There is no page at this address"
        actions={
          <Button
            variant="primary"
            icon="record"
            tip="Shows made-up patients that come with the app"
            onClick={goOwn}
          >
            Use the app’s own records
          </Button>
        }
      >
        <p>The link may be old, or a part of it is missing.</p>
      </Page>
    );
  return <OwnChart {...own} onSignIn={goSignIn} />;
}

/** On every screen, the first line says where the records come from. */
const NOTICES = {
  own: 'The app’s own records, all made up. Not for clinical use.',
  visit: 'Practice server with made-up patients. Not for clinical use.',
  waiting: 'Practice server with made-up patients. Not for clinical use.',
  refused: 'No records are open. Not for clinical use.',
};

export function App({ start }: { start: Start | Promise<Start> }) {
  const [now, setNow] = useState<Now>(start instanceof Promise ? { is: 'waiting' } : start);
  useEffect(() => {
    if (!(start instanceof Promise)) return;
    let here = true;
    void start.then((x) => {
      if (here) setNow(x);
    });
    return () => {
      here = false;
    };
  }, [start]);
  return (
    <Shell
      name={NAME}
      slug="smart-fhir-clinician-app"
      purpose="One patient’s chart, opened from a health record system. A panel that nobody may read says so. It never looks empty."
      notice={NOTICES[now.is]}
      tryThis={[
        'In the demo controls, choose “Medicines weren’t allowed”, and see what the panel says.',
        'Look at “Asked and allowed” beside the chart.',
        'Open the app with the practice server and pick a patient there.',
      ]}
      limits={[
        'All patients are made up, here and at the practice server.',
        'The app only reads. It gives no advice about care.',
        'The browser holds the sign-in. That is fine for made-up patients. Real ones need a server that holds it.',
        'It was tried with one practice server, and with no real record system.',
      ]}
      caseStudy={false}
    >
      <Screens now={now} setNow={setNow} />
    </Shell>
  );
}
