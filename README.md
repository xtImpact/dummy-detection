# Dummy Detector – Ula'tek Edition

A local dashboard for Mythic raid logs from [Warcraft Logs](https://www.warcraftlogs.com). Open a log of your guild's Ula'tek pulls and see, per pull and per player, who broke eggs, missed soaks, dropped aggro, sat on their defensives or kept the heart waiting — and compare anyone with top players or other raid members.

Everything runs on your own computer. Your Warcraft Logs keys stay in a local file and never reach the browser. To share it with your guild, you can also host it on a small server behind one shared password: see [docs/hosting.md](docs/hosting.md).

## Setup

You need [Node.js](https://nodejs.org) 22 or newer and a Warcraft Logs API client.

1. Create a client at <https://www.warcraftlogs.com/api/clients> (any name; the redirect URL is not used).
2. Put its keys in a file called `.env` in this folder:

   ```
   WCL_CLIENT_ID=your-client-id
   WCL_CLIENT_SECRET=your-client-secret
   ```

3. Double-click `start.cmd` (Windows), or run `npm install` once and then `npm run dev`. The dashboard opens at <http://localhost:5190>.

## Using it

- **Connect a log:** paste a Warcraft Logs report link or code. The first open downloads the log, which can take a minute for a long raid night; after that it opens from disk. A log that is still being recorded is followed live and updates after every new pull.
- **Pulls:** the sidebar shows all pulls. Fold it out to pick single pulls; with none picked, every pull counts. **Max deaths** (default 3) leaves out what happened after that many players had died, and **Stop at called wipe** leaves out what happened after the raid leader called the wipe.
- **Overview:** the pull table (click an egg-fail or tank-fail count to jump to that pull's details), egg damage, heart phases, defensives and healers, each with a phase filter.
- **Mechanics:** the details of every phase: egg carriers, waves, tank duty, soaks, Blight Vein, kicks, Wardens, the P3 burn and avoidable damage.
- **Compare:** talents, gear and casts of a player against top players of the same spec or another raid member. Casts are judged against the SimulationCraft action priority lists.

Stored logs live in `data/` and are deleted 30 days after you last opened them, unless you pin them.

## Hosting

A Docker setup with automatic HTTPS (Caddy) and a shared site password is included. [docs/hosting.md](docs/hosting.md) walks through renting a server, pointing a domain at it, starting it, automatic updates and backups. Releases are made with `npm version`, a pull request for the version commit, and a push of its tag; GitHub then publishes the app image and servers switch to it by themselves.

## Develop

```
npm run dev           # dashboard with hot reload on port 5190
npm test              # unit tests
npm run typecheck     # TypeScript
npm run build         # type check and production build
npm run build:server  # bundle the hosting server (dist-server/)
npm start             # run the hosting server on port 8080 (docs/hosting.md)
npm run update-rules  # regenerate the Compare rules from SimulationCraft
```

How the code is organised, and how a new boss plugs in: [docs/architecture.md](docs/architecture.md). What every mechanic and screen does, in plain words: [docs/spec/](docs/spec/).

## Credits

The idea for this dashboard, and the first set of Ula'tek checks, were inspired by a dashboard by [danielscheffler80-arch](https://github.com/danielscheffler80-arch). Dummy Detector is an independent rewrite: its code, design and texts are new.

Third-party data and services are listed in [NOTICE.md](NOTICE.md).

## License

Copyright (C) 2026 the Dummy Detector authors.

This program is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. It is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See [LICENSE](LICENSE) for details.
