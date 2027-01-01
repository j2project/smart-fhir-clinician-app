import type { ReactNode } from 'react';
import type { Refusal } from '../smart/session';
import { Button, IconTile } from '../system';
import type { IconName, Tone } from '../system';
import { clean } from '../text';
import { refusalWords } from '../words';

/** One message on a page of its own: what happened, and the way on. */
export function Page({
  icon,
  tone,
  title,
  actions,
  children,
}: {
  icon: IconName;
  tone: Tone;
  title: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="page j-card">
      <IconTile icon={icon} tone={tone} size="l" />
      <h1>{title}</h1>
      {children}
      {actions && <div className="row">{actions}</div>}
    </section>
  );
}

export function Refused({
  why,
  onSignIn,
  onOwn,
}: {
  why: Refusal;
  onSignIn: () => void;
  onOwn: () => void;
}) {
  const { title, text } = refusalWords(why),
    again = why.is === 'ranOut' && why.way === 'alone';
  return (
    <Page
      icon={why.is === 'ranOut' ? 'waiting' : 'stopped'}
      tone={why.is === 'ranOut' ? 'check' : 'stopped'}
      title={title}
      actions={
        <>
          {again && (
            <Button
              variant="primary"
              icon="refresh"
              tip="Opens the sign-in of the practice server again"
              onClick={onSignIn}
            >
              Sign in again
            </Button>
          )}
          <Button
            variant={again ? 'secondary' : 'primary'}
            icon="record"
            tip="Shows made-up patients that come with the app. No sign-in, no network"
            onClick={onOwn}
          >
            Use the app’s own records
          </Button>
        </>
      }
    >
      <p>{text}</p>
      {why.is === 'unknownServer' && (
        <dl className="words">
          <dt>The address in the link</dt>
          <dd>
            <code>{clean(why.address, 200) ?? 'None'}</code>
          </dd>
        </dl>
      )}
    </Page>
  );
}
