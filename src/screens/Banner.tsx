import { useEffect, useRef, useState } from 'react';
import { age, moment, when } from '../dates';
import type { Patient } from '../domain';

/** With very large text on a small screen, this and the page header would cover the chart. Then the banner scrolls away. */
function useFits() {
  const ref = useRef<HTMLElement>(null),
    [fits, setFits] = useState(true);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const look = () => {
      const header = 4 * parseFloat(getComputedStyle(document.documentElement).fontSize);
      setFits(header + el.offsetHeight < 0.4 * window.innerHeight);
    };
    const size = new ResizeObserver(look);
    size.observe(el);
    window.addEventListener('resize', look);
    return () => {
      size.disconnect();
      window.removeEventListener('resize', look);
    };
  }, []);
  return { ref, fits };
}

/** Stays at the top while the page scrolls. The wrong patient is the worst mistake on this screen. */
export function Banner({
  who,
  from,
  readAt,
  over,
}: {
  who: Patient;
  from: string;
  readAt: number | null;
  /** The sign-in is over, so the time matters more. */
  over: boolean;
}) {
  const { ref, fits } = useFits();
  const years = who.died === false ? age(who.born, new Date()) : null,
    died = typeof who.died === 'string' ? when(who.died) : null;
  return (
    <section className="banner" aria-label="Patient" ref={ref} data-loose={!fits || undefined}>
      <h1>{who.name ?? 'No name in the record'}</h1>
      <dl>
        <div>
          <dt>Born</dt>
          <dd>
            {when(who.born) ?? (who.born === null ? 'Not recorded' : 'Can’t be read')}
            {years !== null && <span className="muted"> ({years} years)</span>}
          </dd>
        </div>
        {(!who.active || who.replaced) && (
          <div>
            <dt>This record</dt>
            <dd>{who.replaced ? 'Replaced by another one' : 'Not active'}</dd>
          </div>
        )}
        {who.died !== false && (
          <div>
            <dt>Died</dt>
            <dd>{died ?? 'Yes, no exact date'}</dd>
          </div>
        )}
        <div>
          <dt>Record number</dt>
          <dd className="num banner__number">{who.number ?? 'None marked'}</dd>
        </div>
        <div className="banner__read" data-over={over || undefined}>
          <dt>{from}</dt>
          <dd>{readAt === null ? 'Not read yet' : `Read ${moment(readAt)}`}</dd>
        </div>
      </dl>
    </section>
  );
}
