/** What counts in each panel, and the reason when it doesn’t. The table is in the specification, section 5. */
import type { Allergy, Measure, Order, PanelKey, Problem, Records, Stated } from './domain';

export type Verdict =
  | { readonly is: 'shown'; readonly mark: string | null }
  | { readonly is: 'out'; readonly why: string; readonly earlier: boolean };

const shown = (mark: string | null = null): Verdict => ({ is: 'shown', mark });
const out = (why: string): Verdict => ({ is: 'out', why, earlier: false });
const earlier = (why: string): Verdict => ({ is: 'out', why, earlier: true });

const MISTAKE = 'Entered in error';

function stated(r: Stated): Verdict {
  if (r.verification === 'entered-in-error') return out(MISTAKE);
  if (r.verification === 'refuted') return out('Somebody checked it and ruled it out');
  if (r.clinical === 'inactive') return earlier('Not active any more');
  if (r.clinical === 'remission') return earlier('In remission');
  if (r.clinical === 'resolved') return earlier('Resolved');
  // Hiding it would be worse than showing it with a question mark.
  if (r.clinical === null) return shown('Not clear if it’s current');
  const unsure =
    r.verification !== null &&
    ['unconfirmed', 'provisional', 'differential'].includes(r.verification);
  return shown(
    unsure
      ? 'Not confirmed'
      : r.clinical === 'recurrence' || r.clinical === 'relapse'
        ? 'Came back'
        : null,
  );
}

/** “No known allergies” calms people, so it needs more than the others: somebody has to have confirmed it. */
function allergic(r: Allergy): Verdict {
  const verdict = stated(r),
    bare = verdict.is === 'shown' && verdict.mark === null;
  return bare && r.statement?.says === 'noneKnown' && r.verification !== 'confirmed'
    ? shown('Not clear if it’s confirmed')
    : verdict;
}

function current(r: Problem): Verdict {
  const verdict = stated(r);
  return verdict.is === 'shown' && r.sentence
    ? out('It’s a sentence about problems as a whole, not one of them')
    : verdict;
}

function ordered(r: Order): Verdict {
  if (r.status === 'entered-in-error') return out(MISTAKE);
  if (r.status === 'draft' || r.intent === 'draft') return out('Only a draft');
  if (r.intent === 'proposal') return out('Only a proposal');
  if (r.intent === 'plan') return out('Only a plan');
  if (r.intent === 'option') return out('One of several options, not an order');
  if (r.status === 'stopped') return earlier('Stopped');
  if (r.status === 'completed') return earlier('Completed');
  if (r.status === 'cancelled') return earlier('Cancelled');
  if (r.status !== 'active' && r.status !== 'on-hold') return out('It’s not clear if it’s current');
  if (r.forbids) return out('It says not to give this medicine');
  if (r.sentence) return out('It’s a sentence about medicines as a whole, not one of them');
  return shown(r.status === 'on-hold' ? 'On hold' : null);
}

const measured =
  (category: 'vital-signs' | 'laboratory') =>
  (r: Measure): Verdict => {
    if (r.status === 'entered-in-error') return out(MISTAKE);
    if (r.status === 'cancelled') return out('Cancelled');
    if (r.status === 'registered') return out('Not measured yet');
    if (!['final', 'amended', 'corrected', 'preliminary'].includes(r.status))
      return out('It’s not clear if it’s final');
    // A server may ignore what was asked for. What wasn’t allowed must not slip in that way.
    if (!r.categories.includes(category))
      return out(`It isn’t marked as a ${category === 'laboratory' ? 'lab result' : 'vital sign'}`);
    if (r.value === null) return out('It has no value this app can read');
    return shown(
      r.status === 'preliminary'
        ? 'Not final'
        : r.status === 'corrected' || r.status === 'amended'
          ? 'Corrected'
          : null,
    );
  };

export const RULES: { readonly [K in PanelKey]: (r: Records[K]) => Verdict } = {
  allergies: allergic,
  problems: current,
  orders: ordered,
  vitals: measured('vital-signs'),
  results: measured('laboratory'),
};
