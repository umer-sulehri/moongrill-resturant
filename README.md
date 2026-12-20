# Moon Grill

Website, online ordering and staff system for Moon Grill Family Restaurant.

## Start it (first time)

You need [Node.js 22 or newer](https://nodejs.org), [pnpm](https://pnpm.io/installation) and PostgreSQL.

1. Install: `pnpm install`
2. Make your settings file: `cp .env.example .env`, then set `SESSION_SECRET` (make one with `openssl rand -hex 32`)
3. New computer only, make the database: `createdb moon_grill`, then `pnpm --filter @workspace/db run push`
4. Start: `pnpm dev`
5. Stop it with Ctrl+C, then add the menu: `pnpm import-menu`
6. Make staff passwords: `pnpm staff-password --all`. They are shown once, so write them down.

Next time you only need `pnpm dev`.

| Open | Address |
|---|---|
| Website | http://localhost:5173 |
| Staff | http://localhost:5173/admin |

## Who does what

Each person signs in and sees only their own pages. Every page shows its steps at the top.

| Job | Starts with |
|---|---|
| Cashier | **Take an order**: choose the table, tap dishes, press *Send to kitchen* |
| Chef | **Kitchen**: press *Start cooking*, then *All ready* |
| Manager | **Home**: big buttons for each job, with today's numbers |
| Stock keeper | **Stock**: record what comes in, goes out or is wasted |
| HR | **Staff and salaries** |
| Accountant | **Money in and out**, **Bills** |
| Owner | Everything for their own branch |
| Super Admin | Everything, both branches, and staff logins |

## Common jobs

- **Change a price or add a photo:** Menu, pencil, Save.
- **Dish finished for today:** Menu, pencil, switch it off for your branch. The website shows "Sold out".
- **Stop online orders:** Branches, switch off *Accepting orders*.
- **Take QR payments:** Branches, Edit, upload the QR picture from your bank app. QR payment stays hidden until you do.
- **Approve a review:** Website, Reviews, *Approve & publish*.
- **New staff member:** Staff logins, *Add staff login*.

## Desktop app

The app is a window to this same live system, so it needs this server to be running.

1. Make the installers once, on a Mac: `cd desktop && npm run package`. They go in `desktop/release`, which Git ignores.
2. The Super Admin downloads them from **Desktop and phone app** and adds a desktop login for each person.
3. On first open, type the server address shown on that page.

Desktop logins work only in the app and website logins only in a browser. The installers are not signed, so Windows and Mac show a warning the first time.

## Phone app

One Android app for guests and staff. It is a window to this same live system. People get it from the public page `/app`, which also has the iPhone steps (Apple allows no downloads from a website).

1. Make it on a Mac with Android Studio: `SERVER=192.168.1.104:5173 MOON_GRILL_KEYS="../keys" mobile/build.sh`. It goes in `mobile/release`, which Git ignores.
2. `SERVER` is the address the app opens the first time. Make the app again when Moon Grill gets a real web address.
3. Raise `versionCode` in `mobile/AndroidManifest.xml` for every new version.

Keep a safe copy of the `keys` folder. Phones accept an update only if it is signed with the same key. Staff use their website login in the phone app.

## Commands

| Command | What it does |
|---|---|
| `pnpm dev` | Runs the website and API |
| `pnpm import-menu --dry-run` | Shows what the menu import would change |
| `pnpm import-menu` | Adds the menu once. Running it again adds only missing dishes |
| `pnpm staff-password <username>` | Gives one person a new password |
| `pnpm build` | Checks the code and builds for production |
| `TEST_DATABASE_URL=postgres://localhost/moon_grill_test pnpm test` | Runs the tests on a separate test database |
| `pg_dump -Fc moon_grill > backup.dump` | Backs up the database |

Never commit `.env`, backups or uploads. Git already ignores them.

What is finished and what is not: [docs/PROGRESS.md](docs/PROGRESS.md).
