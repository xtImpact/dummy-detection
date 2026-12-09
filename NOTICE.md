# Third-party data and services

| What | Where it is used | Terms |
|---|---|---|
| [SimulationCraft](https://github.com/simulationcraft/simc) action priority lists and spell data, branch `midnight`, commit `81cc2a0fcfcd09394d6a192ce26fd84a14c110ae` (game version 12.1.7.71319) | Read by `tools/simc` to generate the rule files in `src/compare/rules/data/`, which ship with this program | GPL-3.0. The generated rule files are derived from SimulationCraft and are distributed under the same license |
| [Warcraft Logs](https://www.warcraftlogs.com) API v2 | All log data, fetched at run time with your own API keys | Warcraft Logs terms of service. No log data ships with this program |
| [Raidbots](https://www.raidbots.com) talent data | Fetched at run time by Compare to name talents | Not redistributed |
| [Wowhead](https://www.wowhead.com) tooltip script (`wow.zamimg.com/js/tooltips.js`) and icons | Spell, talent and item tooltips and icons, loaded in your browser at run time | Not redistributed |
| [Caddy](https://caddyserver.com) | HTTPS front door of the hosting setup (`compose.yaml`), pulled as a Docker image when you deploy | Apache 2.0 license; not redistributed |
| [lucide-react](https://lucide.dev) icons | Throughout the interface | ISC license |
| [React](https://react.dev), [Vite](https://vite.dev), [Tailwind CSS](https://tailwindcss.com) | Build and runtime | MIT license |

World of Warcraft and Blizzard Entertainment are trademarks or registered trademarks of Blizzard Entertainment, Inc. This project is not affiliated with or endorsed by Blizzard Entertainment or Warcraft Logs.
