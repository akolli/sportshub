# SportsHub

A fast, minimalist, mobile-first multi-sport command center — **zero logins, zero paid API keys, zero build step**.

Built as a personal one-stop hub for **Detroit Pistons (NBA)**, **Golden State Warriors (NBA)**, **Detroit Lions (NFL)**, **San Francisco 49ers (NFL)**, **Manchester United (EPL / UCL / FA Cup)**, **India Men's Cricket**, and **Sunrisers Hyderabad (IPL)** — and structured so anyone can fork it and swap or add their own favorite teams in minutes.

---

## Try the Live App

- **Live App:** [ak-sportshub.cloud.run](https://ak-sportshub.cloud.run)
- **Interactive Walkthrough & Customization Guide:** [ak-sportshub.cloud.run/guide](https://ak-sportshub.cloud.run/guide)
- **2×2 Android Home-Screen Live Widget:** [ak-sportshub.cloud.run/widget](https://ak-sportshub.cloud.run/widget)

### Quick Ways to Test & Share It
1. **All Teams Hub (`/`):** View all **7 teams** above the fold, toggle **Matches** between `Upcoming` and `Recent`, tap any finished/live game for an in-app box score or full batting & bowling cricket scorecard, and filter breaking **Headlines** by team.
2. **Team 7-Tab Deep Dives:** Tap any team (`Pistons`, `Warriors`, `Lions`, `49ers`, `Man Utd`, `India`, `SRH`) — or share a direct link like `/?team=warriors` or `/?team=niners` — to explore `Overview`, `Games` (`Recent` / `Upcoming` + standings), `Markets` (sportsbook line movement + Polymarket futures), `Stats / Squad` (with interactive Playing XI / Impact XII builders), `Media` (filtered YouTube highlights + in-app podcast player with timestamp chapter jumps), `Buzz` (beat news + Reddit), and `Cap / Wages / Contracts`.
3. **One-Tap Watch Links (USA):** Tap any `▶ NBA App ↗`, `▶ NFL App ↗`, `▶ Peacock ↗`, `▶ Cricbuzz ↗`, `▶ ESPN ↗`, `▶ FOX Sports ↗`, or `▶ Paramount+ ↗` pill on an upcoming/live match — on Android it hands off directly to your installed streaming app.
4. **Install on Your Phone:** Open [ak-sportshub.cloud.run](https://ak-sportshub.cloud.run) in Chrome (Android) or Safari (iOS) → **Add to Home Screen** for a full-screen PWA with the custom icon.
5. **Test the 2×2 Widget (with Per-Team Filters):** Tap **2×2 Widget** in the top header to preview Card Snap, Compact List, Live-Only, and Transparent modes live — or filter to specific teams with `/widget?team=warriors,niners&mode=list&bg=transparent`.

---

## Run Locally (10 Seconds, No Database Setup Needed)

Requires **Node.js 20+**. Firestore is completely optional — without credentials, SportsHub automatically runs in fast in-memory mode with all live feeds working out of the box.

```bash
git clone https://github.com/akolli/sportshub.git
cd sportshub
npm install
npm start
```

Then open **http://localhost:8080** (and **http://localhost:8080/guide** for the interactive customization walkthrough).

---

## Swap or Add Your Own Teams

SportsHub uses **100% free public feeds** (ESPN public JSON, Cricbuzz SSR JSON, Polymarket Gamma API, Apple iTunes Podcast Lookup + RSS, YouTube Search/RSS, Google News RSS, and Reddit). The NBA (`lib/espn.js`) and NFL (`lib/lionsEspn.js`) engines and frontend renderers (`renderNbaTeam`, `renderNflTeam`) are parameterized — see `lib/bayArea.js` for a complete template showing how **Warriors** and **49ers** plug in with zero duplicated ESPN or UI code:

| Sport | Where to Swap / Add Team Config | Where to Swap Podcasts, Subreddit & Keywords |
| --- | --- | --- |
| **NBA** | Pass a `{ id, abbr, conference, ... }` config to `lib/espn.js` (or edit `DEFAULT_NBA_CFG` / `WARRIORS_CFG`) | `lib/feeds.js` (Pistons) or `lib/bayArea.js` (Warriors template) |
| **NFL** | Pass a `{ id, abbr, conference, ... }` config to `lib/lionsEspn.js` (or edit `DEFAULT_NFL_CFG` / `NINERS_CFG`) | `lib/lionsFeeds.js` (Lions) or `lib/bayArea.js` (49ers template) |
| **Soccer** | `MAN_UTD_ID` & `leagues` in `lib/manutd.js` + `lib/hub.js` | `MUFC_KEYWORDS`, `MUFC_PODCASTS`, Guardian RSS, subreddit in `lib/manutd.js` |
| **Cricket** | `fetchCricbuzzTeamMatches('<slug>', <id>)` in `lib/cricket.js` | `INDIA_KEYWORDS` / `SRH_KEYWORDS`, subreddits & squads in `lib/cricket.js` |

Then update your branding & theme colors:
- **App name & icons:** `public/manifest.json`, `public/index.html`, `public/sportshub-icon-192.png` & `512.png`
- **Team labels & logos:** `TEAM_META` & `ROUTE_MAP` in `public/app.js` and `#teamSwitch` in `public/index.html`
- **Team accent colors:** `[data-theme="..."]` CSS variables at the top of `public/styles.css`
- **Watch app links:** `getUsWatchInfo()` in `public/app.js`

For step-by-step copy-paste snippets per sport, see the interactive guide at [/guide](https://ak-sportshub.cloud.run/guide#customize).

---

## Repository Structure

```text
sportshub/
├── server.js             # Express API routes (all 7 teams), SWR cache guard & static serving
├── lib/
│   ├── hub.js            # Unified 7-team Hub calendar, results & headlines
│   ├── espn.js           # Parameterized NBA engine (scores, schedule, standings, box scores, roster)
│   ├── lionsEspn.js      # Parameterized NFL engine (scores, schedule, standings, box scores, stats)
│   ├── bayArea.js        # Warriors & 49ers configs, markets, feeds, podcasts, socials & cap data
│   ├── manutd.js         # Soccer (EPL/UCL/FA Cup) fixtures, stats & feeds
│   ├── cricket.js        # Cricbuzz live matches, full scorecards & cricket feeds
│   ├── markets.js        # Pistons sportsbook line progression & Polymarket futures
│   ├── lionsMarkets.js   # Lions sportsbook line progression & Polymarket futures
│   ├── feeds.js          # Pistons YouTube highlights, podcasts & Reddit
│   ├── lionsFeeds.js     # Lions YouTube highlights, podcasts & Reddit
│   ├── capData.js        # Pistons salary cap & draft picks
│   ├── lionsCapData.js   # Lions salary cap & restructure simulator data
│   └── firestore.js      # Optional Firestore persistence (falls back to RAM)
└── public/
    ├── index.html        # App shell, 7-team switcher, modals & audio dock
    ├── styles.css        # Minimalist dark theme, team accents & mobile layout
    ├── app.js            # Router, Hub, shared NBA/NFL renderers, charts, scorecards & Watch links
    ├── teams.js          # Soccer & Cricket 7-tab renderers + XI builders
    ├── widget.html       # 2×2 scrollable Android home-screen live widget (supports ?team= filter)
    ├── guide.html        # Interactive walkthrough & fork guide (/guide)
    └── manifest.json     # PWA manifest & home-screen icons
```

---

## Deploy Your Own Fork (Google Cloud Run)

No `Dockerfile` required — deploy straight from source:

```bash
gcloud run deploy my-sportshub \
  --source . \
  --region us-west2 \
  --allow-unauthenticated
```

---

## License

[MIT](LICENSE)
