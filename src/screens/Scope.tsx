import type { Asked } from '../permissions';

/** A permission as the server writes it. Two panels share one, so their category stands beside it. */
export function Scope({ of: { scope, category } }: { of: Asked }) {
  const [level, rest = ''] = scope.split('/');
  return (
    <code>
      {level}/<wbr />
      {rest}
      {category && ` (${category})`}
    </code>
  );
}
