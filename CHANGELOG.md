# Changelog

Notable changes to SMART on FHIR Clinician App. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [0.1.0] - 2026-12-31

The first release, a proof of concept.

### Added

- One patient’s chart in five panels: allergies, problems, medicine orders, vital signs and results.
- A list beside the chart that compares what the app asked to see with what it was allowed to see.
- Two ways in: opened from a health record system, or opened by itself with a patient chosen at the public practice server.
- Three made-up patients that come with the app. They need no sign-in and no network.
- Demo controls that show the same chart with fewer permissions, after the sign-in ran out, and while the server doesn’t answer.
- What a review by an AI found before the release, repaired. The list is in the [defects](docs/defects.md), D24 to D41.

### Known limits

- All patients are made up. It was tried with one practice server and with no real record system.
- The browser holds the sign-in. A version for real patients needs a server that holds it.
- Medicines that stand in a separate record aren’t named.
- No clinician has tried it, no person from the field has reviewed it, nobody has gone through it with a screen reader, and only Chrome has been tested.
