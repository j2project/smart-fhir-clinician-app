# 0004: The app brings its own records, behind the same interface

- Status: Accepted
- Date: 2026-12-31
- Decided by: Julian Gutierrez

## Situation
Public practice servers go down and change without notice. A visitor who opens the demo on such a day should see the design and not an error.

## Options
| Option | What it gives | What it costs |
|---|---|---|
| Made-up records in the app, behind the same interface | Works every day and offline. Cases with exact problems | Two sources to test |
| A video as the fallback | Little work | Nobody can press anything, and it’s out of date after the first change |
| Only the practice server | One source | The demo is broken whenever the server is |

## Decision
Records in the app. `src/records/own.ts` and `src/records/reader.ts` give back the same type, so the check, the rules and the screens don’t know which one is there.

## What follows
- Each screen says which source it’s using (R22). A visitor must not take the app’s own records for a live connection.
- The three patients are written by hand. Ten more from a generator would add size and show nothing new.

## When to look again
When a test passes on one source and fails on the other. Then the two have drifted.
