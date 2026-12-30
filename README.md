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

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fwebrizen-ai-labs-pvt-ltd%2Fcrescent-os&project-name=crescent-os&repository-name=crescent-os&env=SETUP_TOKEN&envDescription=Choose%20a%20setup%20code%20of%20at%20least%2016%20characters%20and%20keep%20it%20safe.%20You%20type%20it%20once%20to%20claim%20your%20installation.&envLink=https%3A%2F%2Fgithub.com%2Fwebrizen-ai-labs-pvt-ltd%2Fcrescent-os%23deploy-on-vercel&products=%5B%7B%22type%22%3A%22integration%22%2C%22group%22%3A%22postgres%22%7D%5D)

1. **Choose the button.** Vercel copies the code to your GitHub account.
2. **Add a database** when it asks. Neon and Supabase both work, and so do their free plans. Pick the region closest to your team.
3. **Choose a setup code** (`SETUP_TOKEN`), at least 16 characters. Use a password manager to make one and keep it: it also protects sessions and your email password.
4. **Open the address** when it's ready, enter your setup code and answer a few questions. Then choose **Connect email** on Home. It sends you a test before it saves.

Something missing? The app opens a page that says what to fix.

Set the same region under Settings > Functions as you chose for the database, or every page has to travel between them.

**Using your own domain?** Add it in Vercel, set `APP_URL` to it (for example `https://hr.acme.com`) and redeploy *before* inviting people, because passkeys are tied to the domain.

Documents are stored in the database, so there is no file storage to set up and one backup covers everything. Files can be up to 4 MB each. Free database plans are small (often 0.5 GB), so keep an eye on the space if you upload many scans.

Each production deploy updates the database structure automatically. Preview deploys never do, but they can read and change live data if they share the production database, so connect the database to Production only or give previews their own. Turn on backups with your database provider.

## Install with Docker

You need Docker with Compose, a domain name and an email account that can send mail.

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

4. Open your address and enter the `SETUP_TOKEN` from `.env` to create the company and the first admin. Then choose **Connect email** on Home.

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

### Settings you may need later

| Name | What it does |
| --- | --- |
| `SETUP_TOKEN` | Your setup code. If you change it, everyone signs in again and you connect email again |
| `APP_URL` | The address people open. Needed for your own domain |
| `AUTH_SECRET` | Optional. A separate key for sessions, at least 32 characters. If you already have one, keep it |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM` | Optional. Email set here is used instead of the one connected in the app |

### Locked out?

If email stopped working and you have no passkey, set `SMTP_HOST` to `log` and restart (on Vercel, redeploy). Ask for a link on the sign-in page, and read it with `docker compose logs app` or in your Vercel project's runtime logs. Anyone who can read the server log can use those links, so remove the setting again afterwards.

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
cp .env.example .env     # then fill in SETUP_TOKEN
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
