# Architecture: SMART on FHIR Clinician App

Status: built, version 0.1.0. December 31, 2026.

![Asked and allowed, side by side. Three of four were allowed. Medicines were not, so that panel says so.](images/architecture.svg)

A browser app without a server of its own. It signs in to a health record system, reads one patient’s records and shows them. The idea that shapes it: **every panel knows the permission behind it**, so “not allowed” can never look like “nothing there”.

## What drove the design

| # | Quality | Target | Measured by | State |
|---|---|---|---|---|
| Q1 | Honest gaps | 0 panels that look empty when the permission is missing or narrower, in all 5 panels | `test/domain.test.ts` for each panel, `e2e/sign-in.spec.ts` in the browser | Checked on every push |
| Q2 | Least access | 0 requests for a record type that wasn’t granted, and 0 to an address that isn’t on the list | The stand-in server and the browser tests see every request that leaves the page | Checked on every push |
| Q3 | Works without the outside | With the network off, every patient and every case of the demo appears in under 1 second, once the page is loaded | `e2e/flow.spec.ts` | Checked on every push |
| Q4 | Size | First download under 200 kB compressed | `e2e/build.spec.ts` weighs the finished files | Measured, 2026-12-31: 190 kB. Checked on every push |
| Q5 | Accessibility | 0 findings in automated WCAG 2.2 AA checks, in every view | axe in the browser tests | Checked on every push |

**Limits we were given:** GitHub Pages only, so no server code and no response headers. Made-up data only. React 19.3, Vite 8.4 and TypeScript 6.0: the lint tools don’t accept TypeScript 7 yet. No cost.

**The three choices with the highest price**
1. The sign-in lives in the browser. It’s allowed for this kind of app, and it can still be stolen by a script that gets in. [0002](adr/0002-the-sign-in-stays-in-the-tab.md)
2. A maintained package does the sign-in, so some of its behavior isn’t ours to change. [0003](adr/0003-a-maintained-package-does-the-sign-in.md)
3. Every screen has to work on two sources of records, which doubles what has to be tested. [0004](adr/0004-the-app-brings-its-own-records.md)

**What this doesn’t solve**
- It isn’t certified or registered with any record system. It was tried with one practice server.
- All project pages of one GitHub account share one address, so they share the browser’s storage. That is one more reason for made-up patients only.
- It wasn’t tried inside another system’s window. GitHub Pages can’t say who may frame the page.
- A person with the clinician’s computer unlocked sees what the clinician sees.
- Whether the records are right. The app shows what it was given.

## Context

```mermaid
flowchart TB
  %% view: context
  accTitle: Who and what is around the app
  accDescr: A clinician opens the app from a health record system. The app sends the clinician to that system’s sign-in and then reads records from it. When there is no such system, the app reads made-up records that came with it.
  clinician([Clinician]) -->|opens a chart, then the app| ehr([Health record system])
  ehr -->|the server’s address and a launch code| app[Clinician app]
  app -->|asks| signin([Sign-in of that system])
  signin -->|a pass and the patient| app
  app -->|one patient| server([Record server])
  server -->|records| app
  own[(Made-up records)] -->|the same record shapes| app
```

Rounded ends are people and systems that aren’t ours. Rectangles are our code. Cylinders are stored data.

## Parts

```mermaid
flowchart TB
  %% view: parts
  accTitle: The parts of the app and what each may use
  accDescr: The launch page checks the server list and starts the sign-in. The record reader gets the pass from the sign-in. Raw records from the reader or from the app’s own records go through the record check. The chart rules get checked records and the permissions, and hand panels to the screens.
  list[(Server list)] -->|allowed servers| launch[Launch page]
  launch -->|an allowed server| session[Sign-in]
  session -->|pass, patient| reader[Record reader]
  session -->|permissions| rules[Chart rules]
  reader -->|raw records| check[Record check]
  own[(Own records)] -->|raw records| check
  check -->|checked records| rules
  rules -->|panels| screens[Screens]
```

| Box | File | Job | May use |
|---|---|---|---|
| Launch page | `src/launch.ts` | Reads the address once and empties it, clears the old visit, passes on only `iss` and `launch`, or the code and `state` on the way back | Server list, Sign-in |
| Server list | `src/smart/servers.ts` | The allowed record servers and the app’s id at each. No secret | Nothing |
| Sign-in | `src/smart/session.ts`, `src/smart/tab.ts` | The first is the only file that touches the sign-in package. It reads and checks the server’s settings first, gives each step ten seconds, and gives back the patient, the permissions and the end time. The second is what the tab remembers: a sign-in, or a note that there was one | The package, Zod, `src/permissions.ts` |
| Record reader | `src/records/reader.ts`, `src/records/chart.ts`, `src/records/source.ts` | The first searches by `POST`, pages, waits, compares each address with the allowed one, and turns errors into one type. The second reads the patient first, then each panel that is allowed. The third is the interface that both sources of records share | Sign-in, Record check, Chart rules, Zod |
| Own records | `src/records/own.ts`, `src/records/own-data.ts` | Three made-up patients, behind the same interface as the reader, and what the demo controls change | `src/permissions.ts` |
| Record check | `src/records/check.ts`, `src/records/shapes.ts`, `src/records/concepts.ts`, `src/records/statements.ts`, `src/records/values.ts` | Takes `unknown` and the patient’s id, gives back the app’s own types, refuses another patient’s record, and says what it left out. The last three read codes, sentences such as “no known allergies”, and values | Zod |
| Chart rules | `src/domain.ts`, `src/counts.ts`, `src/together.ts`, `src/permissions.ts`, `src/dates.ts`, `src/words.ts`, `src/record-words.ts`, `src/sign-in-words.ts`, `src/text.ts` | Turn records and permissions into panels, and panels into words. `src/counts.ts` says what counts in which panel. No React, no network. Everything is handed to them | Each other |
| Screens | `src/App.tsx`, `src/main.tsx`, `src/links.ts`, `src/screens/` | Show panels. Never see FHIR and never call the network. Links out of the app open in a tab of their own | Chart rules, and `src/App.tsx` starts and ends a visit |

**The rule that holds it together:** `src/domain.ts` has one type for a panel, and it has seven cases: still reading, found, nothing on file, only a part allowed, not allowed, everything left out, and failed. A screen can’t forget one, because the build breaks.

## Data flow

```mermaid
flowchart TB
  %% view: data-flow
  accTitle: What travels, and where trust ends
  accDescr: Three trust zones. The browser tab holds the app and the sign-in. The record system holds the sign-in service and the records. GitHub Pages only delivers the app’s files. Launch, sign-in and records cross the line between the tab and the record system.
  subgraph pages [Trust zone: GitHub Pages]
    files[(App files)]
  end
  subgraph tab [Trust zone: the browser tab]
    launch[Launch page]
    session[Sign-in]
    reader[Record reader]
    screens[Screens]
  end
  subgraph ehr [Trust zone: the record system]
    auth([Sign-in service])
    records([Record server])
  end
  files -->|F1 the app| launch
  auth -->|F2 address, launch code| launch
  session -->|F3 what it asks for| auth
  auth -->|F4 pass, permissions| session
  reader -->|F5 search| records
  records -->|F6 records| reader
  reader -->|F7 checked records| screens
```

| Flow | From, to | What travels | How | About a person? | Crosses a line? |
|---|---|---|---|---|---|
| F1 | GitHub Pages to the tab | The app and three made-up patients | HTTPS | Made-up people | Yes |
| F2 | Record system to the launch page | `iss` and `launch` | In the page’s address | No | Yes |
| F3 | Sign-in to the sign-in service | Permissions, launch code, `state`, `aud`, the S256 challenge. Then the code and the answer to the challenge | A visit to its page, then HTTPS | No | Yes |
| F4 | Sign-in service to sign-in | A code, then a pass that ends within the hour, the patient’s id, the permissions granted | In the address, then HTTPS | Yes, an id | Yes |
| F5 | Record reader to record server | A question for its settings, without a pass. Then searches for one patient, with the pass | HTTPS | Yes, the patient’s id | Yes |
| F6 | Record server to record reader | Its settings, then FHIR R4 records and a link to the next page | HTTPS, JSON | Yes | Yes |
| F7 | Record reader to screens | Checked records, as the app’s own types | Function call | Yes | No |

## Main path

```mermaid
sequenceDiagram
  %% view: main-path
  accTitle: Opened from the record system, up to the first panel
  accDescr: The record system opens the app with its address and a launch code. The app checks the address, reads the server’s settings and sends the clinician to sign in. It trades the code for a pass, compares the permissions, and reads only what was granted.
  participant E as Record system
  participant A as App
  participant S as Sign-in service
  participant R as Record server
  E->>A: Open with iss and launch
  A->>A: Clear the old visit. Is iss on the list?
  A->>R: Read the settings (.well-known/smart-configuration)
  R-->>A: Addresses, and S256 is offered
  A->>S: Ask for permissions with state, aud and the challenge
  S-->>A: Code and the same state
  A->>S: Code and the answer to the challenge
  S-->>A: Pass, patient, permissions granted
  A->>A: Compare asked with granted
  A->>R: Search each granted record type
  R-->>A: Records, and a link to more
  A->>A: Check each record, then show the panels
```

## When it fails

The most likely failure is a permission that wasn’t given. A server that doesn’t answer comes second. What was read stays on the screen, with a way to the app’s own records.

```mermaid
sequenceDiagram
  %% view: failure-path
  accTitle: Medicines weren’t allowed, and then the sign-in ran out
  accDescr: The pass comes back without the permission for medicines. The app doesn’t ask for them and the panel says it wasn’t allowed to look. Later the server refuses a request because the sign-in ran out. The screen stays readable with the time it was read, and says how to come back.
  participant C as Clinician
  participant A as App
  participant R as Record server
  Note over A: Granted: everything except medicines
  A->>R: Search problems, allergies, results
  R-->>A: Records
  A-->>C: Medicines: not allowed to look. Ask your system’s administrator
  Note over A,R: The hour is over
  A->>R: Ask for the next page
  R-->>A: 401
  A-->>C: The sign-in ran out. Read Dec 31, 9:14 AM. Open the app from the chart again
```

| What happens | What the person sees | Requirement |
|---|---|---|
| The address isn’t on the list | A page that names the address and says nothing was sent | R1 |
| The server’s settings can’t be read, or its sign-in isn’t safe enough | A page that says which, before anybody signs in | R2 |
| A step of the sign-in gets no answer | A way out from the start, and after ten seconds a page that says so | R17 |
| The page is loaded again in the middle of a sign-in, or after it ran out | What happened, and the ways on. Never the demo by itself | R9 |
| A permission is missing | “Not allowed to look” on that panel only | R6 |
| 403 for one search | The same words. No second try | R17 |
| 429 or 503 | “The record system is busy”, and up to two more tries. The practice server doesn’t let a browser read how long to wait, so it’s 5 seconds, then 20 | R18 |
| No answer | What was read stays, with its time. A way to the app’s own records | R17, R22 |
| A record can’t be read | “1 left out”, with the reason one click away | R12 |
| A record that could be newer was left out | “A newer one was left out”, beside the value that would be the latest | R11 |
| The patient’s record isn’t active, or was replaced | A warning above everything else on the page | R8 |
| The server adds a warning to its answer | “The record system added a warning”. Not “nothing on file” | R7 |
| All records of a panel were left out | “3 records, none could be used”, with the reasons. Not “nothing on file” | R26 |
| The sign-in comes back with an error | The reason in the app’s own words, and the way back | R27 |

## States

```mermaid
stateDiagram-v2
  %% view: states
  accTitle: What can happen to one visit
  accDescr: A visit starts by checking the server. It is refused, or it goes to sign-in, then to reading, then to open. A sign-in that is left half way, or gets no answer, is unfinished. An open visit can run out. If the app was opened by itself, the person can sign in again in both cases. Otherwise the visit ends, and the app is opened from the chart again.
  [*] --> Checking
  Checking --> Refused: address not on the list, or no PKCE
  Checking --> SigningIn: address allowed
  SigningIn --> Refused: state differs, or no patient
  SigningIn --> Unfinished: left half way, or no answer
  Unfinished --> SigningIn: opened by itself
  Unfinished --> [*]: opened from a chart
  SigningIn --> Reading: pass received
  Reading --> Open: every panel has an answer
  Open --> RanOut: sign-in ended
  RanOut --> SigningIn: opened by itself
  RanOut --> [*]: opened from a chart
  Open --> [*]: sign out
  Refused --> [*]
```

## Where it runs

```mermaid
flowchart TB
  %% view: deployment
  accTitle: Where each part runs in the demo, in the checks and in a real version
  accDescr: Online, the app comes from GitHub Pages and talks to a public practice server or uses its own records. In the GitHub checks it talks to a stand-in server on the same machine. A real version, not built, puts a server between the browser and the record system.
  subgraph demo [Online demo]
    direction TB
    p[App on GitHub Pages] -->|sign-in and searches| pub([Public practice server])
  end
  subgraph checks [Checks on GitHub]
    direction TB
    b[App, finished build] -->|sign-in and searches| stand[Stand-in server]
  end
  subgraph real [A real version, not built]
    direction TB
    web[App] -->|session cookie| own[Our server] -->|sign-in and searches| sys([Hospital record system])
  end
```

| Part | Online demo | Checks on GitHub | A real version (not built) |
|---|---|---|---|
| App | GitHub Pages | The finished build, in Chrome | A host that can set headers |
| Sign-in and records | Public practice server, or the app’s own records | `e2e/stand-in-server.ts` | The hospital’s record system |
| Holder of the pass | The browser tab | The browser tab | Our server |

The stand-in is a small program in the tests. It checks the challenge, gives fewer permissions on request, ends a sign-in early, and can be told to fail. It proves that the app follows the steps. It doesn’t prove that a real system does the same. How it stays out of the public build is in section 7 of the [specification](technical-specification.md).

## If it had to grow

| Pressure | First change |
|---|---|
| Real patients | A server that holds the pass. `src/records/reader.ts` then calls it, and the screens stay as they are |
| A second record system | One more line in the server list, then tests against its practice server |
| Changing a record | A new design. Reading and changing need different permissions, records of who did what, and a person’s approval |
| More record types | One row in the permission table, one check, one panel |
