# @tally/core

Code the app and the web app share. Both depend on it by path (`file:`), so npm links to it and there is nothing to build or publish: Metro, Jest, Vite and Vitest each compile the TypeScript themselves.

- `@tally/core/markdown`: Tally's Markdown subset. A note or topic must read the same in both.
- `@tally/core/meetings`: the rules for changing a meeting's agenda: when text saves, conflicts or is tried again, how much an item can hold, and the order of items. Each app has its own `MeetingSession` for reading, sending and storing.

Keep it plain TypeScript, with no dependencies: the app and web can be on different versions of React, and web can't load React Native. A new folder needs an entry in `exports` in `package.json`.

The app's tools cover it: `npm test`, `npm run lint`, `npm run typecheck` and `npm run format` in `app/`. Changing it also deploys web (`.github/workflows/deploy-web.yml`).
