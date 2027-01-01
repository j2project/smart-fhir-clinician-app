<img src="public/favicon.svg" width="56" alt="">

# SMART on FHIR Clinician App

[![Check and publish](https://github.com/j2project/smart-fhir-clinician-app/actions/workflows/check.yml/badge.svg?branch=main)](https://github.com/j2project/smart-fhir-clinician-app/actions/workflows/check.yml)

A clinician opens this app from inside a health record system and sees one patient’s allergies, problems, medicine orders, vital signs and results. Beside them, the app shows what it asked to see and what it was allowed to see.

**[Try it](https://j2project.github.io/smart-fhir-clinician-app/)** · [Technical specification](docs/technical-specification.md) · [Architecture](docs/architecture.md) · [Design decisions](docs/design-decisions.md) · [Release notes](docs/releases/0.1.0.md)

![The chart of a made-up patient. The medicines panel is striped and says “Not allowed to look”. Beside the chart, five of six permissions were given.](docs/images/chart-medicines-not-allowed.png)

> Demonstration with made-up data. Not for clinical use.

## The problem

An empty medicine list can mean three things: nothing was ordered, something was left out, or the app wasn’t allowed to look. On many screens they look the same.

Think of a clinician who is about to prescribe a painkiller. The medicines panel is empty, so the patient seems to take nothing. In truth there is a blood thinner on file, and this app never got permission to read it.

## What I designed

**Every panel knows the permission behind it.** The app asks the record system for five permissions, all read-only. When it comes back, it compares what it asked for with what it got, and each panel says where it stands.

- **Not allowed** is a closed door with its own words. The app doesn’t even send that search.
- **Nothing on file** appears only after a search that was allowed, worked and found nothing.
- **Left out** is counted, with the reason and the date one click away: entered in error, stopped, filed under another patient. When a newer value was left out, the one on the screen isn’t called the latest.
- **Only a part was allowed** says which part.

The patient’s name, birth date and record number stay at the top while the chart scrolls. A value never stands without its unit and date, or without saying that they’re missing. The app gives no advice and draws no arrows, because it doesn’t know what is better for this patient.

![Asked and allowed: a list of six things the app asked to see. Four were allowed in full, one only in part, and one not at all.](docs/images/asked-and-allowed.png)

## How it’s built

![Four things the app asked to see. Three were allowed. Medicines were not, so the medicines panel says so instead of looking empty.](docs/images/architecture.svg)

It signs in the way health record systems expect (SMART App Launch 2.2.0 with PKCE), reads FHIR R4 records, and checks each one before a screen sees it. The same screens also work on three made-up patients that come with the app, without a sign-in and without a network. The [architecture](docs/architecture.md) shows it in seven views, and the [threat model](docs/threat-model.md) lists what can go wrong where data crosses a line.

## See it in two minutes

1. Open the app. You see the chart of Ines Calloway, a made-up patient.
2. In the demo controls, choose **Medicines weren’t allowed**. The panel turns into a closed door, and the list beside the chart shows where the permission stopped.
3. Choose the patient **Dalia Morrow**. One of the results belongs to somebody else, so the app leaves it out and says so.
4. Press **Open it with the practice server**, pick a patient there and approve. That server is public, all its patients are made up, and you need no account.

## What this shows

| Skill | Where to look |
|---|---|
| Designing for missing information, not only for the good case | Seven cases for each panel, in [`src/domain.ts`](src/domain.ts) and [`src/screens/PanelCard.tsx`](src/screens/PanelCard.tsx) |
| Knowing the standards of the field: SMART App Launch, FHIR R4, PKCE | [`src/smart/session.ts`](src/smart/session.ts), and the server that checks it from the other side, [`e2e/stand-in-server.ts`](e2e/stand-in-server.ts) |
| Least access: ask for little, and keep to what was given | [`src/permissions.ts`](src/permissions.ts), and the tests that count every request, [`e2e/sign-in.spec.ts`](e2e/sign-in.spec.ts) |
| Clinical safety in small things: units, dates, statuses, the right patient | [`src/records/check.ts`](src/records/check.ts) and section 5 of the [specification](docs/technical-specification.md) |
| Plain words for errors | [`src/words.ts`](src/words.ts) |
| Decisions that can be followed later | [Decision records](docs/adr/README.md), [design decisions](docs/design-decisions.md), and the [defects](docs/defects.md) found on the way |

## Run it

You need Node 22 or newer. There’s no account to create and no key to add.

```console
npm ci
npm run dev
```

`npm run check` runs everything: types, lint, unit tests, the build and the browser tests. The browser tests start a small record server on your own computer, so they need no network. They look for WCAG 2.2 AA problems in light and dark, and they check the layout at five widths from 320 to 1440 px. They use the Chrome on your computer.

## Limits

- All patients are made up, here and at the practice server.
- It was tried with one practice server and with no real record system. It isn’t registered or certified anywhere.
- The browser holds the sign-in. That is acceptable for made-up patients only. A version for real ones needs a server that holds it.
- The practice server doesn’t enforce permissions. The app keeps to them by itself, and the tests count what it asks for.
- Some record systems keep the name of a medicine in a separate record. The app doesn’t read those, so it says “The order doesn’t name the medicine”.
- Values are never rounded. Some at the practice server have up to 14 decimals, such as 193.57441248970937, and the chart shows them all. Only a zero at the end gets lost: 7.0 is shown as 7, because the browser reads it that way.
- It knows “no known allergies” and “not asked” by their codes and by the usual English words. In other languages it knows only the codes.
- An AI reviewer that didn’t build it went through the code, and what it found is in the [defects](docs/defects.md). No clinician has tried the app, and no person from the field has reviewed it.
- Automated accessibility checks pass, but nobody has gone through it with a screen reader yet. Only Chrome has been tested.

## Related work

The parts come from [Healthcare AI Components](https://github.com/j2project/healthcare-ai-components). See more at [j2pro.net/portfolio](https://j2pro.net/portfolio/).

## Credits

Designed and directed by Julian Gutierrez, built with AI coding tools, reviewed and tested. MIT license. Fonts: Inter and Space Grotesk, under the SIL Open Font License.
