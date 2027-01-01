import { useId } from 'react';
import type { ReactNode } from 'react';
import { moment } from '../dates';
import type { Demo } from '../records/own';
import type { OwnPatient } from '../records/own-data';
import type { Pass } from '../smart/session';
import { Button, Icon } from '../system';

export const PATIENTS: Readonly<Record<OwnPatient, string>> = {
  ines: 'Ines Calloway',
  walter: 'Walter Nyberg: a conflict',
  dalia: 'Dalia Morrow: a mix-up',
};

export const DEMOS: Readonly<Record<Demo, string>> = {
  everything: 'Everything was allowed',
  'no-medicines': 'Medicines weren’t allowed',
  'no-allergies': 'Allergies weren’t allowed',
  narrower: 'Some were narrower',
  'ran-out': 'The sign-in ran out',
  'no-answer': 'The server didn’t answer',
  waiting: 'Answers are still coming',
};

function Pick<K extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Readonly<Record<K, string>>;
  value: K;
  onChange: (key: string) => void;
}) {
  const id = useId();
  return (
    <div className="pick">
      <label htmlFor={id}>{label}</label>
      <select id={id} className="j-input" value={value} onChange={(e) => onChange(e.target.value)}>
        {Object.entries<string>(options).map(([key, text]) => (
          <option key={key} value={key}>
            {text}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Around the chart, never part of it. It looks different from a clinical panel on purpose. */
function Bar({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section className="mode" aria-label={label}>
      {children}
    </section>
  );
}

export function DemoBar({
  patient,
  demo,
  onPick,
  onSignIn,
}: {
  patient: OwnPatient;
  demo: Demo;
  onPick: (patient: string, demo: string) => void;
  onSignIn: () => void;
}) {
  return (
    <Bar label="Demo controls">
      <p className="mode__what">
        <Icon name="play" size="s" />
        <span>
          <b>Demo controls</b>
          <span className="small"> Not part of the chart</span>
        </span>
      </p>
      <p className="mode__why small">
        What you can see here: take a permission away, and the panel says so. It doesn’t look empty.
      </p>
      <Pick label="Patient" options={PATIENTS} value={patient} onChange={(p) => onPick(p, demo)} />
      <Pick
        label="Show the same chart when"
        options={DEMOS}
        value={demo}
        onChange={(d) => onPick(patient, d)}
      />
      <div className="mode__go">
        <Button
          iconEnd="arrowRight"
          tip="Goes to launch.smarthealthit.org, where you pick a made-up patient. It needs no account"
          onClick={onSignIn}
        >
          Open it with the practice server
        </Button>
      </div>
    </Bar>
  );
}

export function VisitBar({
  pass,
  over,
  onSignOut,
}: {
  pass: Pass;
  over: boolean;
  onSignOut: () => void;
}) {
  return (
    <Bar label="Connection">
      <p className="mode__what">
        <Icon name="flag" size="s" />
        <span>
          <b>Practice server</b>
          <span className="small">
            {' '}
            {new URL(pass.server.base).host}.{' '}
            {over ? 'The sign-in ran out' : `Signed in until ${moment(pass.endsAt)}`}
          </span>
        </span>
      </p>
      <div className="mode__go">
        <Button
          icon="stop"
          tip="Removes the sign-in and these records from this tab, then shows the app’s own records"
          onClick={onSignOut}
        >
          {over ? 'Close this chart' : 'Sign out'}
        </Button>
      </div>
    </Bar>
  );
}
