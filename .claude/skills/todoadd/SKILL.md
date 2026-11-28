---
name: todoadd
description: Add one or more features to the Planned section of TODO.md without building them.
argument-hint: <feature description>
disable-model-invocation: true
---

# /todoadd

Add the feature(s) in the arguments to `TODO.md` at the project root. **Do not implement anything.** Features get built later in one batch.

## Steps

1. Read `TODO.md`. If it is missing, create it with the sections `## Planned`, `## Ideas (not agreed yet)` and `## Done`.
2. Split the arguments into separate features when the user listed more than one.
3. For each feature, add a bullet at the end of `## Planned`:
   - First line: the feature in one short sentence, using the user's own wording where possible.
   - Indented sub-bullets (at most 3), only when useful:
     - dependencies on other Planned items or existing code (e.g. `(needs: card-size presets)`)
     - design questions the user will have to decide at build time
     - conflicts with existing behaviour (check `src/` briefly if unsure)
4. If the feature is already in `## Ideas (not agreed yet)`, move it to Planned instead of duplicating it. If it is already in Planned, add the new detail to that entry.
5. Leave every other entry exactly as it is.

## Reply

Keep it to 1–3 lines: what was added, plus any dependency or open question worth knowing now. Do not start building.
