import type { ReactNode } from 'react';
import type { Access, LeftOut, Panel, PanelKey, Shown } from '../domain';
import { ASKED } from '../permissions';
import { leftOutDate } from '../record-words';
import { Button, Icon, IconTile, More, Note, Skeleton } from '../system';
import type { IconName, Tone } from '../system';
import {
  NOUNS,
  canTryAgain,
  leftOutCount,
  leftOutTitle,
  restWords,
  summary,
  troubleWords,
  waitWords,
} from '../words';
import { Scope } from './Scope';

const ICONS: Readonly<Record<PanelKey, IconName>> = {
  allergies: 'allergy',
  problems: 'condition',
  orders: 'pill',
  vitals: 'heart',
  results: 'lab',
};

function LeftOutList({ all }: { all: readonly LeftOut[] }) {
  return (
    <ul className="left-out">
      {all.map((x, i) => (
        // The list never changes its order, and records without an id share one.
        <li key={i}>
          <span>{x.what ?? 'A record that isn’t named here'}</span>
          <span className="small muted">{[x.why, leftOutDate(x)].filter(Boolean).join('. ')}</span>
        </li>
      ))}
    </ul>
  );
}

const CLOSED = {
  missing: 'the record system didn’t give it permission to read them.',
  unusable: 'the record system gave it a permission that this app can’t use.',
  refused: 'the record system refused the search.',
};

/** A closed door, with its own words. It must never be taken for an empty list. */
function Closed({ k, why }: { k: PanelKey; why: keyof typeof CLOSED }) {
  const { many } = NOUNS[k];
  return (
    <div className="closed" data-tone={k === 'allergies' ? 'stopped' : 'check'}>
      <span className="closed__door" aria-hidden="true">
        <Icon name="stopped" size="l" />
      </span>
      <div className="stack stack--s">
        <h3>{why === 'unusable' ? 'Not able to look' : 'Not allowed to look'}</h3>
        <p>
          There may be {many}. This app can’t tell, because {CLOSED[why]}
        </p>
        <p className="small">
          Look in the record system itself, or ask its administrator for this permission
          {why === 'unusable' && ', without a limit'}.
        </p>
      </div>
    </div>
  );
}

function Message({
  icon,
  tone,
  title,
  children,
}: {
  icon: IconName;
  tone: Tone;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="message">
      <IconTile icon={icon} tone={tone} />
      <div className="stack stack--s">
        <h3>{title}</h3>
        {children}
      </div>
    </div>
  );
}

/** What was read, what was left out, and what is still missing. */
function Content<T>({
  shown,
  children,
}: {
  shown: Shown<T>;
  children: (shown: Shown<T>) => ReactNode;
}) {
  const { items, leftOut, rest, newestKnown } = shown,
    more = restWords(rest, newestKnown, items.length + leftOut.length);
  return (
    <>
      {items.length > 0 && children(shown)}
      {more && <Note tone="check">{more}</Note>}
      {leftOut.length > 0 && items.length > 0 && (
        <More icon="filter" title={leftOutCount(shown)}>
          <LeftOutList all={leftOut} />
        </More>
      )}
    </>
  );
}

function Body<T>({
  k,
  panel,
  signedOut,
  onAgain,
  children,
}: {
  k: PanelKey;
  panel: Panel<T>;
  signedOut: boolean;
  onAgain: () => void;
  children: (shown: Shown<T>) => ReactNode;
}) {
  const { many } = NOUNS[k];
  switch (panel.is) {
    case 'reading':
      return <Skeleton label={waitWords(panel.wait, many)} lines={3} />;
    case 'notAllowed':
      return <Closed k={k} why={panel.why} />;
    case 'nothing':
      return (
        <Message icon="search" tone="plain" title="Nothing on file">
          <p>
            The app was allowed to look, and the record system found no {many} for this patient.
          </p>
        </Message>
      );
    case 'failed': {
      const { title, text } = troubleWords(panel.trouble);
      return (
        <Message icon="missing" tone="check" title={title}>
          <p>{text}</p>
          {canTryAgain(panel.trouble) && !signedOut && (
            <p>
              <Button
                icon="refresh"
                tip={`Asks the record system for the ${many} once more`}
                aria-label={`Try again: ${many}`}
                onClick={onAgain}
              >
                Try again
              </Button>
            </p>
          )}
        </Message>
      );
    }
    case 'leftOut':
      return (
        <>
          <Message icon="filter" tone="check" title={leftOutTitle(panel)}>
            <p>Records came back, so this isn’t the same as “nothing on file”.</p>
          </Message>
          <LeftOutList all={panel.leftOut} />
          <Content shown={{ ...panel, leftOut: [] }}>{children}</Content>
        </>
      );
    case 'part':
      return (
        <>
          <Note tone="check">
            <span>
              Only a part was allowed: {panel.limits.join(', and ')}. There may be more that this
              app can’t see.
            </span>
          </Note>
          {panel.items.length === 0 && <p>In that part there is nothing to show.</p>}
          {panel.items.length === 0 && panel.leftOut.length > 0 && (
            <LeftOutList all={panel.leftOut} />
          )}
          <Content shown={panel}>{children}</Content>
        </>
      );
    case 'found':
      return <Content shown={panel}>{children}</Content>;
  }
}

const GATE: Readonly<Record<Access['is'], { word: string; icon: IconName }>> = {
  all: { word: 'Allowed', icon: 'check' },
  part: { word: 'Partly allowed', icon: 'lookCloser' },
  none: { word: 'Not allowed', icon: 'close' },
};

/** Every panel ends with the permission behind it. */
function Gate({ k, access, refused }: { k: PanelKey; access: Access; refused: boolean }) {
  const is = refused ? 'none' : access.is,
    unusable = access.is === 'none' && access.why === 'unusable',
    asked = ASKED.find((a) => a.part === k);
  return (
    <p className="gate small" data-is={is}>
      <Icon name={GATE[is].icon} size="s" />
      <span>{unusable ? 'Not usable' : GATE[is].word}</span>
      {asked && <Scope of={asked} />}
    </p>
  );
}

export function PanelCard<T>({
  k,
  panel,
  access,
  signedOut,
  note,
  onAgain,
  children,
}: {
  k: PanelKey;
  panel: Panel<T>;
  access: Access;
  signedOut: boolean;
  /** One line that always stands here, such as what an order doesn’t mean. */
  note?: string;
  onAgain: () => void;
  children: (shown: Shown<T>) => ReactNode;
}) {
  return (
    <section
      className="j-card panel"
      data-panel={k}
      data-is={panel.is}
      data-keep
      tabIndex={-1}
      aria-labelledby={`${k}-title`}
      aria-busy={panel.is === 'reading'}
    >
      <header className="panel__head">
        <Icon name={ICONS[k]} />
        <h2 id={`${k}-title`}>{NOUNS[k].title}</h2>
        <p className="small muted">{summary(k, panel)}</p>
      </header>
      {note && 'items' in panel && panel.items.length > 0 && (
        <p className="small muted panel__note">{note}</p>
      )}
      <div className="panel__body">
        <Body k={k} panel={panel} signedOut={signedOut} onAgain={onAgain}>
          {children}
        </Body>
      </div>
      <Gate k={k} access={access} refused={panel.is === 'notAllowed'} />
    </section>
  );
}
