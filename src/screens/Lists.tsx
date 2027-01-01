import { Fragment, useState } from 'react';
import type { ReactNode } from 'react';
import { when } from '../dates';
import type { Allergy, Item, Measure, Order, Problem, Statement, Value } from '../domain';
import { Badge, Button, More, Note } from '../system';
import { allergyView, byKind } from '../together';
import { NO_DATE, dateWords, nameWords, reactionWords, valueWords } from '../words';

/** Long lists start short, and say so. */
const FIRST = 6;

/** Shows the first few, and the rest on request. The button stays where it is, so focus does too. */
function Long({
  all,
  what,
  children,
}: {
  all: number;
  what: string;
  children: (most: number) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {children(open ? all : FIRST)}
      {all > FIRST && (
        <p>
          <Button
            variant="quiet"
            icon="chevron"
            aria-expanded={open}
            tip={open ? 'Goes back to the short list' : 'Shows the rest of the list here'}
            onClick={() => setOpen((x) => !x)}
          >
            {open ? `Show the first ${FIRST} only` : `Showing ${FIRST} of ${all} ${what}. Show all`}
          </Button>
        </p>
      )}
    </>
  );
}

const Mark = ({ text }: { text: string | null }) => text && <Badge tone="check">{text}</Badge>;

export function ProblemList({ items }: { items: readonly Item<Problem>[] }) {
  return (
    <Long all={items.length} what="problems">
      {(most) => (
        <ul className="lines">
          {items.slice(0, most).map(({ record: r, mark }) => (
            <li key={r.id}>
              <span className="lines__name">{nameWords(r, 'problem')}</span>
              <span className="small muted">{dateWords(r)}</span>
              <Mark text={mark} />
            </li>
          ))}
        </ul>
      )}
    </Long>
  );
}

export function OrderList({ items }: { items: readonly Item<Order>[] }) {
  return (
    <Long all={items.length} what="orders">
      {(most) => (
        <ul className="lines">
          {items.slice(0, most).map(({ record: r, mark }) => (
            <li key={r.id}>
              <span className="lines__name">{nameWords(r, 'order')}</span>
              <span className="small">{r.dosage ?? 'No dose in words'}</span>
              <span className="small muted">
                {when(r.date) ? `Ordered ${when(r.date) ?? ''}` : NO_DATE}
              </span>
              <Mark text={mark} />
            </li>
          ))}
        </ul>
      )}
    </Long>
  );
}

const ABOUT: Readonly<Record<Statement['about'], string>> = {
  all: 'allergies',
  medication: 'medicine allergies',
  food: 'food allergies',
  environment: 'environmental allergies',
};

function Sentence({ statement, recorded }: { statement: Statement; recorded: string }) {
  const about = ABOUT[statement.about];
  if (statement.says === 'noneKnown')
    return (
      <Note tone="supported">
        <span>
          No known {about}. {recorded}.
          {!statement.coded && ' It stands there in words, without a code.'}
        </span>
      </Note>
    );
  return (
    <Note tone="check">
      <span>
        {statement.says === 'notAsked'
          ? `Nobody asked about ${about} yet. That isn’t the same as none.`
          : `The record has no information about ${about}. That isn’t the same as none.`}{' '}
        {recorded}.
      </span>
    </Note>
  );
}

const RISK = {
  high: { tone: 'check', word: 'High risk' },
  low: { tone: 'plain', word: 'Low risk' },
  'unable-to-assess': { tone: 'check', word: 'Risk not known' },
  none: { tone: 'check', word: 'Risk not known' },
} as const;

export function AllergyList({ items }: { items: readonly Item<Allergy>[] }) {
  const { statements, named, disagree } = allergyView(items);
  return (
    <>
      {disagree !== 'no' && (
        <Note tone="check" icon="conflict">
          <span>
            {disagree === 'yes'
              ? 'These records don’t agree: one says that none is known, and another names one.'
              : 'These records may not agree: one names an allergy and doesn’t say of which kind.'}{' '}
            Both are shown.
          </span>
        </Note>
      )}
      {statements.map(
        ({ record: r }) =>
          r.statement && <Sentence key={r.id} statement={r.statement} recorded={dateWords(r)} />,
      )}
      {named.length > 0 && (
        <Long all={named.length} what="allergies">
          {(most) => (
            <ul className="allergies">
              {named.slice(0, most).map(({ record: r, mark }) => {
                const risk = RISK[r.criticality ?? 'none'];
                return (
                  <li key={r.id} data-high={r.criticality === 'high' || undefined}>
                    <span className="allergies__name">{nameWords(r, 'allergy')}</span>
                    <Badge tone={risk.tone}>{risk.word}</Badge>
                    <span className="small">{reactionWords(r)}</span>
                    <span className="small muted">{dateWords(r)}</span>
                    <Mark text={mark} />
                  </li>
                );
              })}
            </ul>
          )}
        </Long>
      )}
    </>
  );
}

function Amounts({ value }: { value: Value | null }) {
  if (!value) return null;
  const { main, small } = valueWords(value);
  return (
    <span className="value" data-long={main.length > 14 || undefined}>
      <span className="value__main num">
        {/* A line may end after a slash, so a long number isn’t cut in two. */}
        {main.split('/').map((piece, i) => (
          <Fragment key={i}>
            {i > 0 && '/'}
            {i > 0 && <wbr />}
            {piece}
          </Fragment>
        ))}
      </span>{' '}
      {small && <span className="small muted">{small}</span>}
    </span>
  );
}

function Reading({ item: { record: r, mark } }: { item: Item<Measure> }) {
  return (
    <div className="reading">
      <Amounts value={r.value} />
      <span className="small muted">
        {when(r.date) ?? NO_DATE}
        {r.range && <span className="reading__range">Range in the record: {r.range}</span>}
      </span>
      <Mark text={mark} />
    </div>
  );
}

export function MeasureList({
  items,
  newestKnown,
  what,
}: {
  items: readonly Item<Measure>[];
  newestKnown: boolean;
  what: string;
}) {
  const groups = byKind(items);
  return (
    <>
      <p className="small muted">
        {newestKnown
          ? 'The latest value of each kind'
          : 'One value of each kind. A newer one may be missing.'}
      </p>
      <Long all={groups.length} what="kinds">
        {(most) => (
          <ul className="measures">
            {groups.slice(0, most).map((g) => (
              <li key={g.key}>
                <span className="lines__name">{nameWords(g, 'value')}</span>
                <div className="stack stack--s">
                  {g.latest.map((x) => (
                    <Reading key={x.record.id} item={x} />
                  ))}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Long>
      {items.length > groups.length && (
        <More icon="history" title={`All ${items.length} ${what}`}>
          <ul className="all-values">
            {items.map(({ record: r, mark }) => (
              <li key={r.id}>
                <span>{nameWords(r, 'value')}</span>
                <Amounts value={r.value} />
                <span className="small muted">
                  {when(r.date) ?? NO_DATE}
                  {mark && `. ${mark}`}
                </span>
              </li>
            ))}
          </ul>
        </More>
      )}
    </>
  );
}
