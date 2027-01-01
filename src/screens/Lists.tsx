import { Fragment, useState } from 'react';
import type { ReactNode } from 'react';
import { when } from '../dates';
import type { Allergy, Item, Measure, Order, Problem, Shown, Value } from '../domain';
import {
  NO_DATE,
  clashWords,
  dateWords,
  doubtWords,
  latestWords,
  nameWords,
  partWords,
  reactionWords,
  severityWords,
  statementWords,
  unreadWords,
  valueWords,
} from '../record-words';
import { Badge, Button, More, Note } from '../system';
import { allergyView, byKind, isSettled } from '../together';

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

/** Green only for what somebody confirmed. Everything else asks for a second look. */
function Sentence({ item, settled }: { item: Item<Allergy>; settled: boolean }) {
  const { record: r, mark } = item;
  if (!r.statement) return null;
  return (
    <Note tone={settled ? 'supported' : 'check'}>
      <span>
        {statementWords(r.statement)} {dateWords(r)}. {mark && <b>{mark}.</b>}
      </span>
    </Note>
  );
}

/** “High risk” and “Low risk” are FHIR’s own words for the worst that could happen next time. */
const RISK = {
  high: { tone: 'check', word: 'High risk' },
  low: { tone: 'plain', word: 'Low risk' },
  'unable-to-assess': { tone: 'check', word: 'Unable to assess the risk' },
  none: { tone: 'check', word: 'Risk not known' },
} as const;

export function AllergyList({ items }: { items: readonly Item<Allergy>[] }) {
  const { statements, named, clashes } = allergyView(items);
  return (
    <>
      {clashes.length > 0 && (
        <Note tone="check" icon="conflict">
          <span>{clashes.map(clashWords).join(' ')} All of them are shown.</span>
        </Note>
      )}
      {statements.map((x) => (
        <Sentence key={x.record.id} item={x} settled={isSettled(x, clashes)} />
      ))}
      {named.length > 0 && (
        <Long all={named.length} what="allergies">
          {(most) => (
            <ul className="allergies">
              {named.slice(0, most).map(({ record: r, mark }) => {
                const risk = RISK[r.criticality ?? 'none'],
                  severity = severityWords(r);
                return (
                  <li key={r.id} data-high={r.criticality === 'high' || undefined}>
                    <span className="allergies__name">{nameWords(r, 'allergy')}</span>
                    <Badge tone={risk.tone}>{risk.word}</Badge>
                    {severity && <Badge tone="plain">{severity}</Badge>}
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

/** What else stands in the same record. Nothing in it disappears without a word. */
function Besides({ record: r }: { record: Measure }) {
  const unread = unreadWords(r);
  return (
    <>
      {r.others.length > 0 && (
        <span className="small">In the same record: {partWords(r.others)}</span>
      )}
      {unread && <span className="small muted">{unread}</span>}
    </>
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
      <Besides record={r} />
      <Mark text={mark} />
    </div>
  );
}

export function MeasureList({ shown, what }: { shown: Shown<Measure>; what: string }) {
  const { items, leftOut, latestKnown } = shown,
    { groups, unplaced } = byKind(items, leftOut),
    doubts = groups.filter((g) => g.doubts.length > 0).length;
  return (
    <>
      <p className="small muted">{latestWords(latestKnown, unplaced, doubts)}</p>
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
                  {g.doubts.map((d) => (
                    <span key={d} className="doubt small">
                      {doubtWords(d)}
                    </span>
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
                <Besides record={r} />
              </li>
            ))}
          </ul>
        </More>
      )}
    </>
  );
}
