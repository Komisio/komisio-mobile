This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npm test                    # unit tests (node:test)
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint, typecheck and tests before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md

## Issue approval and delivery

Every feature, rule change, bug fix, dependency change, refactor, test and
documentation update starts with an approved GitHub issue. These rules apply
to people, coding assistants, scheduled jobs and delegated tasks. A chat,
local prototype or open pull request does not authorize implementation.

1. Search for duplicates. Propose a missing task with `status:proposal` and
   stop before implementation. Describe the need, current and desired behaviour,
   acceptance tests, compatibility, rollout, recovery and exclusions. A scoped
   idea can move to `status:backlog`. Only the owner or authorized delegate
   approves scope, assigns a milestone and priority, and sets `status:ready`.
2. Work only on open, unassigned, unblocked ready issues created by the owner
   or authorized delegate. Take one at a time, `prio:1` before `prio:2` before
   `prio:3`, oldest first within each priority. Never manage, comment on, review,
   merge or modify external submissions or items labelled `external` as an agent.
   The owner handles them. External contributors should agree on a task first.
3. Recheck eligibility, assign yourself, replace ready with `status:in-progress`
   and verify the claim before editing. If scope, permissions, money, tax or
   business rules are uncertain, ask one concrete question on the eligible issue,
   replace the active status with `status:blocked` and stop that work. Do not
   guess, grant yourself permissions or approve your own proposal.
4. Use one `<type>/<number>-<short-slug>` branch and one pull request per issue.
   Include a standalone `Closes #N` line and copy the acceptance checklist.
   Mark only verified items. Record decisions, test results, gaps and recovery
   steps. Set `status:review` on submission. A reviewed integration batch can
   aggregate work using one closing line per included issue.
5. Check the latest revision and issue again before merge. Run the required
   tests, add regression coverage for fixes and resolve review comments.
   Require independent review for money, access, security, integrations,
   migrations or automation permissions. Never bypass approvals or protections.
   Changes to agent rules, ownership files or branch rules need an explicit issue.
6. Keep one status and one priority. Use `status:staging` for pending or ongoing
   staging verification. Use `status:released` only after verifying delivery
   and recording evidence. Track release separately even if GitHub closes an
   issue on merge. For documentation, verify the default branch. For hosted
   changes, verify production. For mobile, verify the intended distribution.
   Merging does not authorize deployment, communication or financial actions.

Write GitHub content in English. Use synthetic examples only. Never include
store names, customer or personal names, contact details, account identifiers,
raw logs, credentials, private links or identifying screenshots. Describe tasks
without naming an intended person or agent. Keep sensitive security reports
in the designated private channel. Never copy private operations material into
a public contribution. Check the full diff, metadata and attachments before posting.

The read-only **Verify approved issue** check uses the repository variable
`ISSUE_APPROVER_IDS` for the owner and explicitly authorized issue authors.
Maintainers manage this list separately. After correcting issue metadata,
rerun the check. It cannot determine whether code meets the need or spot
every disclosure. Review the issue, changes and release evidence manually.
