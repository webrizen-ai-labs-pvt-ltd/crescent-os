![Crescent OS](public/brand/sign.webp)

# Crescent OS

A self-hosted HR system for startups and companies. One installation serves one company, and all of its data stays on your server.

## What it does today

- **People:** directory, departments, managers, private personal details, joining and leaving
- **Attendance:** clock in and out, breaks (paid or unpaid), weekly view, corrections with a reason, CSV export
- **Work:** weekly plans, tasks with a clear result and due date, projects, and who is responsible for what
- **Meetings:** any schedule and any group, an agenda that fills itself from the tasks, notes, decisions and action points
- **Leave:** requests, approvals, yearly allowances, public holidays, who's away
- **Onboarding:** a checklist for each new person, shared between them, their manager and HR, with due dates
- **Documents:** contracts, IDs and certificates on each person's page, plus company policies for everyone
- **Access:** passkeys and one-time email links (no passwords), three roles, and an audit log

Planned next: appreciation and feedback, performance reviews and payroll preparation.

## Deploy on Vercel

The easiest way to run it: no server to look after, and HTTPS is included.

1. **Import the project.** Push this repository to your GitHub account, then import it at [vercel.com/new](https://vercel.com/new). Keep the build settings as they are.
2. **Add the settings** under Environment Variables, for the Production environment:

   | Name | Value |
   | --- | --- |
   | `AUTH_SECRET` | A long random text, at least 32 characters |
   | `SETUP_TOKEN` | Another random text, at least 16 characters. You type it once to claim the installation |
   | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` | From your email provider. Use port 587 or 465 |
   | `MAIL_FROM` | For example `Acme HR <hr@acme.com>` |

   A password manager can generate the two random texts, or run `openssl rand -hex 32`.
3. **Connect a database.** In the project's Storage tab, add a Postgres database such as Neon or Supabase. Its address is added for you. Pick the region closest to your team, and set the same region under Settings > Functions.
4. **Deploy** (or redeploy, if the first try stopped because a setting was missing; the build log says which one). Open the address and enter your `SETUP_TOKEN`.

**Using your own domain?** Add it in Vercel, set `APP_URL` to it (for example `https://hr.acme.com`) and redeploy *before* inviting people, because passkeys are tied to the domain.

Documents are stored in the database, so there is no file storage to set up and one backup covers everything. Files can be up to 4 MB each. Free database plans are small (often 0.5 GB), so keep an eye on the space if you upload many scans.

Each production deploy updates the database structure automatically. Preview deploys never do, but they can read and change live data if they share the production database, so connect the database to Production only or give previews their own. Turn on backups with your database provider.

## Install with Docker

You need Docker with Compose, a domain name and an SMTP account for email.

1. Copy the settings file and fill it in. Every value is explained inside.

   ```sh
   cp .env.example .env
   ```

2. Start it. The database is created and updated automatically.

   ```sh
   docker compose up -d --build
   ```

3. Point a reverse proxy with HTTPS (Caddy, nginx, Traefik) at `127.0.0.1:3000`. With Caddy that is:

   ```
   hr.example.com {
       reverse_proxy 127.0.0.1:3000 {
           header_up X-Real-IP {remote_host}
       }
   }
   ```

   Then set `CLIENT_IP_HEADER=x-real-ip` in `.env`.

4. Open your address and enter the `SETUP_TOKEN` from `.env` to create the company and the first admin.

Passkeys only work over HTTPS (or on `localhost`) and are tied to the domain in `APP_URL`. If you change the domain, people sign in with an email link and add a new passkey.

### Back up and update

```sh
docker compose exec -T db pg_dump -U crescent -Fc crescent > crescent.dump   # back up
git pull && docker compose up -d --build                                     # update
```

Back up before each update, and keep the copy on another machine.

To go back to a backup, or to move to another server (start Crescent OS there once first). This replaces everything in the database:

```sh
docker compose stop app
docker compose exec -T db pg_restore -U crescent -d crescent --clean --if-exists --single-transaction < crescent.dump
docker compose start app
```

Try this once on a spare machine, so you know your backups work before you need one.

### Locked out?

While `SMTP_HOST` is empty, sign-in links are printed to the server log. On Vercel these are the project's runtime logs. Clear it, restart (or redeploy), ask for a link on the sign-in page, and read it with `docker compose logs app`. Anyone who can read the server log can use those links, so set SMTP up again afterwards.

## Who can see and do what

| | Employee | Manager | HR | Admin |
| --- | --- | --- | --- | --- |
| See the directory and who's away | Yes | Yes | Yes | Yes |
| See attendance and leave | Own | Own and their reports | Everyone | Everyone |
| See tasks | Own | Own and their reports | Everyone | Everyone |
| Give work to others | No* | Their reports* | Everyone | Everyone |
| Set up meetings | No* | With their reports* | With anyone | With anyone |
| Open a meeting and its notes | If invited | If invited | If invited | If invited |
| Follow onboarding | Own | Their reports | Everyone | Everyone |
| Open personal documents | Own, except ones marked "Only HR" | Own | Everyone | Everyone |
| Company documents | Read | Read | Add and delete | Add and delete |
| Approve leave, correct time | No | Their reports | Everyone but themselves | Everyone |
| See and edit personal details | Own | Own | Everyone (view only for admins) | Everyone |
| Add, edit and invite people | No | No | Everyone but admins | Everyone |
| Leave types, holidays, departments | No | No | Yes | Yes |
| Company settings, roles, audit log | No | No | No | Yes |

\* Admins can change this under Settings, Company: only HR, managers for their team, or everyone. They can also let one person give work to anyone. Whoever can give someone work can also see their tasks.

A manager is anyone with people reporting to them, including through other managers. Rules live in [`src/lib/permissions.ts`](src/lib/permissions.ts).

Laws on employee records differ by country. Tell your team what you store and why, and check how long you may keep it.

## Develop

You need Node.js 22 or newer. Docker isn't needed: `db:dev` runs a real Postgres and keeps its data in your home folder.

```sh
npm install
cp .env.example .env     # then fill in AUTH_SECRET and SETUP_TOKEN
npm run db:dev           # leave running
npm run dev              # in a second terminal
```

| Command | What it does |
| --- | --- |
| `npm test` | Runs all tests. Needs `db:dev` running. |
| `npm run typecheck` | Checks types |
| `npm run db:generate` | Creates a migration after you change `src/db/schema.ts` |

## Licence

Copyright (C) 2026 Crescent OS contributors

Crescent OS is free software under the [GNU Affero General Public License, version 3](LICENSE). You can use, change and sell it. If you change it and let other people use it over a network, you must offer them the source code of your version. Set `SOURCE_URL` to add that link to the app.

It comes without any warranty. Third-party code keeps its own licence, listed in [THIRD_PARTY.md](THIRD_PARTY.md).

Built with Next.js, Postgres, Drizzle, Better Auth, Nodemailer, Tailwind CSS, three.js and [Untitled UI React](https://www.untitledui.com/react).
