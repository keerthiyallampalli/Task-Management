# TaskFlow

A small Jira / YouTrack-style project management app: create and track issues, run sprints on a
drag-and-drop board, and log time on a timesheet. Built with **ASP.NET Core 9**, **Angular 22** and **MySQL 8**.

| Issues | Sprint board |
|---|---|
| ![Issue list](docs/screenshots/issues.jpg) | ![Sprint board](docs/screenshots/board.jpg) |
| **Timesheets** | **Issue detail** |
| ![Timesheets](docs/screenshots/timesheets.jpg) | ![Issue detail](docs/screenshots/issue-detail.jpg) |

## Features

- **Accounts and roles:** there is no public sign-up. **HR creates accounts** (full name, username, email, role and a
  temporary password) from the **Users** page, and can later change a person's role or reset their password. People sign in
  with JWT, and anyone on a temporary password must choose their own before they can use the app. See [Roles](#roles).
- **Projects:** Managers, Owners and Admins create one from the Issues page (**+ New**). Each project has a key
  (e.g. `ATHENA`), members, a board and sprints; issue IDs are per project (`ATHENA-12`). A Developer with no project is
  told to ask a Manager or Owner. Adding people to a project is currently API-only
  (`POST /api/projects/{id}/members/{userId}`).
- **Issues:** create (dialog), edit, comment, star and delete. The list has saved searches
  (*All my issues* = issues you created, *Assigned to me*, *Reported by me*, *Commented by me*, *Starred*), project and state filters, text/ID
  search, sorting and paging.
- **Sprint board:**
  - Pick a sprint and see its dates, days left and a burndown mini-chart.
  - State columns with counts and collapsible assignee swimlanes.
  - Drag a card between columns to change its state, or between lanes to reassign it.
  - Filter cards, change card size, multi-select for bulk assign and *Move to next sprint*.
  - Start, complete and create sprints (unfinished cards roll into the next sprint).
- **Timesheets:** People and Projects tabs, week and month views, per-day "Xh of 6h" totals, add/edit/delete
  spent time (`1h 30m` style input), and a *Log time* panel on every issue.

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | Angular 22 (standalone components, signals), Angular CDK drag-drop, RxJS, Vitest |
| API | ASP.NET Core 9 Web API, JWT bearer auth, BCrypt password hashing |
| Data | EF Core 9 (code-first migrations) with Pomelo MySQL provider, MySQL 8 |
| Tests | xUnit + `WebApplicationFactory` on in-memory SQLite (backend), Vitest + jsdom (frontend) |

## Architecture

```
Angular app (localhost:4200)
  core/      auth service, JWT interceptor, route guards, app shell
  features/  auth, issues, board, timesheets
        │  HTTPS/JSON + Authorization: Bearer <jwt>
        ▼
TaskFlow.Api              controllers, auth setup, CORS, DI wiring
TaskFlow.Infrastructure   AppDbContext (EF Core), migrations, JWT service, dev seeder
TaskFlow.Core             entities, enums, DTOs (no dependencies)
        │  EF Core (Pomelo)
        ▼
MySQL 8
```

```
taskflow/
├─ backend/
│  ├─ TaskFlow.Api/             Program.cs, Controllers/ (Auth, Projects, Users, Issues, Sprints, WorkItems)
│  ├─ TaskFlow.Infrastructure/  Data/ (AppDbContext, DbSeeder), Migrations/, Services/JwtTokenService.cs
│  ├─ TaskFlow.Core/            Entities/, Enums/, Dtos/
│  └─ TaskFlow.Tests/           integration + unit tests
├─ frontend/src/app/            core/, features/{auth,issues,board,timesheets}
├─ docs/                        screenshots, interview notes
└─ docker-compose.yml           MySQL for local development
```

### Data model

```mermaid
erDiagram
    User ||--o{ ProjectMember : "belongs to"
    Project ||--o{ ProjectMember : has
    Project ||--o{ Board : has
    Board ||--o{ Sprint : has
    Project ||--o{ Issue : has
    Sprint |o--o{ Issue : contains
    User |o--o{ Issue : "assigned to"
    User ||--o{ Issue : reports
    Issue ||--o{ Comment : has
    Issue ||--o{ WorkItem : "time logged on"
    User ||--o{ WorkItem : logs
    User ||--o{ Comment : writes
```

Key constraints: `Issue (ProjectId, Number)` is unique (per-project numbering); `Project.Key`, `User.Email` and
`User.Username` are unique; indexes on `Issue (SprintId, State)`, `Issue (AssigneeId)` and `WorkItem (UserId, WorkDate)`.
The `Tag`, `IssueTag` and `SavedSearch` tables exist in the schema but have no API or UI yet.

## API

All endpoints except login and health require `Authorization: Bearer <token>`. Project data is only visible
to project members (Admins and Owners see every project, HR sees none). Who may call what is set out in [Roles](#roles).

| Area | Endpoints |
|---|---|
| Auth | `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/change-password` |
| Health | `GET /api/health` (anonymous; checks the database connection) |
| Users | `GET /api/users` (people pickers) |
| Accounts (HR/Admin) | `GET /api/users/manage`, `POST /api/users`, `PUT /api/users/{id}/role`, `POST /api/users/{id}/reset-password` |
| Projects | `GET/POST /api/projects`, `GET /api/projects/{id}/members`, `POST /api/projects/{id}/members/{userId}`, `GET /api/projects/{id}/sprints` |
| Issues | `GET /api/issues` (filters: `projectId state assignee reporter sprintId commentedByMe starred q sort page pageSize`), `POST /api/issues`, `GET/PUT/DELETE /api/issues/{id}`, `PATCH /api/issues/{id}/state`, `PATCH /api/issues/{id}/board`, `POST /api/issues/{id}/star` |
| Bulk | `POST /api/issues/bulk/assign`, `POST /api/issues/bulk/move-sprint` |
| Comments | `GET/POST /api/issues/{id}/comments`, `DELETE /api/issues/{id}/comments/{commentId}` |
| Sprints | `GET /api/sprints/{id}/board`, `GET /api/sprints/{id}/burndown`, `POST /api/boards/{boardId}/sprints`, `POST /api/sprints/{id}/start`, `POST /api/sprints/{id}/complete` |
| Time | `GET /api/workitems?from&to&userId&projectId&issueId`, `POST /api/workitems`, `PUT/DELETE /api/workitems/{id}` |

Errors: `400` validation, `401` not signed in, `403` not a project member / not the owner, `404` not found,
`409` conflict (duplicate key or email, sprint state rules).

## Roles

A person's role is chosen by HR when the account is created and can be changed later on the **Users** page.
The role is read from the database on every request, so a change takes effect immediately, even for someone who is
already signed in. Every rule lives in one place, `backend/TaskFlow.Core/Permissions.cs`, and is enforced by the API (the
screens only hide buttons you cannot use).

| | Developer | Manager | Owner | HR | Admin |
|---|---|---|---|---|---|
| Work on issues, comment, log time (in projects they belong to) | ✓ | ✓ | ✓ | | ✓ |
| Create projects (they become the project's owner) | | ✓ | ✓ | | ✓ |
| Create, start and complete sprints | | ✓ | ✓ | | ✓ |
| See every project without being a member | | | ✓ | | ✓ |
| Add people to a project | | own projects | any project | | any project |
| Create accounts, change roles, reset passwords | | | | ✓ | ✓ |
| Hand out the Admin role / change Admin accounts | | | | | ✓ |
| See project data (issues, boards, time) | ✓ | ✓ | ✓ | **no** | ✓ |

Notes: a Manager can also own projects (the person who creates a project is its owner). HR never belongs to a project
and cannot be added to one. Nobody can change their own role. New accounts and password resets use a **temporary
password**: the person can only change it (`POST /api/auth/change-password`) until they have chosen their own.

## Database schema

MySQL, created from EF Core migrations (`backend/TaskFlow.Infrastructure/Migrations`). Enums are stored as text.

| Table | Key columns | Relationships and rules |
|---|---|---|
| `Users` | Id, Email (unique), Username (unique), FullName, PasswordHash, **Role**, MustChangePassword, CreatedAt | Role is Developer, Manager, Owner, Hr or Admin |
| `Projects` | Id, Key (unique, max 10), Name, Description, OwnerId | Owner is a user (restrict delete) |
| `ProjectMembers` | (ProjectId, UserId) composite key | Many-to-many users to projects; cascades |
| `Boards` | Id, ProjectId, Name | A project has boards (cascade) |
| `Sprints` | Id, BoardId, Name, StartDate, EndDate, Status | Status is Planned, Active or Completed |
| `Issues` | Id, ProjectId, **Number** (unique per project), Title, Description, Type, Priority, State, AssigneeId, ReporterId, SprintId, EstimateMinutes, DueDate, IsStarred, CreatedAt, UpdatedAt | Assignee and Sprint are set null when deleted; Reporter is restrict. Indexes: (ProjectId, Number) unique, (SprintId, State), AssigneeId |
| `Comments` | Id, IssueId, AuthorId, Body, CreatedAt | Cascade with the issue |
| `WorkItems` | Id, IssueId, UserId, WorkDate, DurationMinutes, WorkType, Description | Time log entries; index (UserId, WorkDate) |
| `Tags`, `IssueTags` | Tag: Name (unique), Color. IssueTag: (IssueId, TagId) | Tables exist; no screen uses tags yet |
| `SavedSearches` | Id, UserId, Name, QueryJson | Table exists; saved searches are not built yet |

```
Users 1──* Projects (owner)        Projects 1──* Boards 1──* Sprints
Users *──* Projects (ProjectMembers)   Projects 1──* Issues *──1 Sprints (optional)
Issues 1──* Comments               Issues 1──* WorkItems *──1 Users
Issues *──* Tags (IssueTags)       Issues: reporter, assignee (optional) -> Users
```

## Getting started (after you clone)

> **Brand new to this, or on a fresh Windows computer?** Follow the step-by-step guide in [docs/SETUP.md](docs/SETUP.md). It starts
> from nothing installed and has a check after every step. The summary below is for people who already have the tools.

Prerequisites: Git, the .NET 9 SDK, a current Node LTS (built and tested with Node 24) and MySQL 8, either through
Docker Desktop (easiest) or installed directly (step 2b).
No table setup is needed: the API creates the tables and your first account on its first start.

**1. Get the code**

```
git clone https://github.com/keerthiyallampalli/Task-Management.git
cd Task-Management
```

**2. Choose your first account** (pick one)

- *Your own HR account (recommended):* copy the template and fill in the four fields.

  ```
  Copy-Item .env.example .env          # PowerShell; use `cp .env.example .env` in bash
  ```

  ```
  Bootstrap__Role=Hr
  Bootstrap__AdminUsername=your_username
  Bootstrap__AdminEmail=you@example.com
  Bootstrap__AdminPassword=at-least-8-characters
  ```

  `.env` is git-ignored, so your password is never committed. Real environment variables override it.
- *Demo accounts:* skip this step. Without a `.env` file, Development mode seeds five demo accounts and a sample
  project (see **Demo data** below).

**2b. No Docker? Use your own MySQL 8.** Install MySQL Community Server 8.x (the Windows MySQL Installer, "Server only")
and remember the root password you set. Then open a MySQL shell (`mysql -u root -p`) and create an **empty** database and a
user for the app:

```
CREATE DATABASE taskflow CHARACTER SET utf8mb4;
CREATE USER 'taskflow'@'localhost' IDENTIFIED BY 'choose_a_password';
GRANT ALL PRIVILEGES ON taskflow.* TO 'taskflow'@'localhost';
EXIT;
```

**You do not create any tables.** The database stays empty until the API starts (see "How the tables get created" below).

Then add this line to `.env` (it overrides the Docker default in `appsettings.Development.json`). The password must be the
one you chose above:

```
ConnectionStrings__Default=Server=localhost;Port=3306;Database=taskflow;User=taskflow;Password=choose_a_password
```

Skip `docker compose up -d` in the next step.

**How the tables get created:** nobody runs schema SQL by hand. When the API starts in Development mode it connects to the
empty `taskflow` database and applies the EF Core migrations that are in the repo
(`backend/TaskFlow.Infrastructure/Migrations`). That creates every table, key and index (see **Database schema**), and
then creates your first account from `.env`. It only does this work once; later starts see the tables already exist.
To check, run `USE taskflow; SHOW TABLES;` in MySQL after the first start.

**3. Start MySQL, the API and the frontend** (three terminals, from the repo root)

```
# MySQL 8 on localhost:3306
docker compose up -d

# API on http://localhost:5000 (first start: creates all the tables, then your first account)
cd backend
$env:ASPNETCORE_ENVIRONMENT="Development"     # PowerShell; use `export ASPNETCORE_ENVIRONMENT=Development` in bash
dotnet run --project TaskFlow.Api --urls http://localhost:5000

# Frontend on http://localhost:4200
cd frontend
npm install
npm start
```

If you created the container earlier with `docker run`, start it with `docker start taskflow-mysql` instead of
`docker compose up` (the names would clash).

**4. Sign in and set up your team** at http://localhost:4200

1. Sign in with your first account (the `.env` values, or a demo account). You are asked to choose a new password.
2. An **HR** account lands on **Users**. Click **New user**, give the person a name, username, email, a **role** and a
   temporary password (the dialog can generate one; copy it, it is shown once). They choose their own at first sign-in.
3. To work on tickets, sign in as a **Manager** (or Owner): **New project**, then **Agile Boards** to plan sprints,
   **New issue** to create tickets, and **Timesheets** to log time. Developers work on issues in projects they belong to.
4. HR can later change a person's role or reset their password from the same Users page.

HR only manages accounts and sees no project data, so create a Manager or Developer account for yourself if you also
want to try the boards. Adding a person to a project is currently done through the API
(`POST /api/projects/{id}/members/{userId}`); the demo project already has its members.

**Troubleshooting**

| Problem | Fix |
|---|---|
| "Invalid credentials" | Use the username and the real password value, not a constant's name. With `.env`, use the values from your file. |
| No account exists / nothing to sign in with | The API ran outside Development with no `.env`. Set `ASPNETCORE_ENVIRONMENT=Development` or fill in `.env`, then restart the API. |
| `.env` changed but nothing happened | The first account is only created when the database has no users. Reset it with `docker compose down -v`, then start again. |
| Port 3306 already in use | Stop the other MySQL, or change the port mapping in `docker-compose.yml` (and the port in the connection string). |
| Using your own MySQL, not Docker | Set `ConnectionStrings__Default` (a commented line in `.env.example`); the API creates the tables itself. |

**Demo data:** five demo accounts, one per role, plus the project `ATHENA` with three sprints and ten issues. Sign in
with the username or `<name>@taskflow.local`:

| Username | Role | Lands on |
|---|---|---|
| `admin` | Admin | Issues (also has Users) |
| `asha` | Owner | Issues |
| `ben` | Manager | Issues |
| `chen` | Developer | Issues |
| `hr` | HR | Users |

They all share the dev-only password `Password123!` (the value of the `DemoPassword` constant in
`backend/TaskFlow.Infrastructure/Data/DbSeeder.cs`; type the value, not the constant's name). Demo accounts exist only
when seeding is on (in Development unless a `.env` first account is set). To add real people, sign in as `hr` and use **Users → New user**.

**Configuration:** the connection string and JWT key for development live in
`backend/TaskFlow.Api/appsettings.Development.json`. The values in `appsettings.json` are placeholders
(`CHANGE_ME`); supply real ones through environment variables or a secrets store anywhere outside your machine.
In development the frontend talks to `http://localhost:5000/api` (`frontend/src/environments/environment.ts`);
production builds call `/api` on their own origin (`environment.production.ts`).

## Tests

```
cd backend  && dotnet test TaskFlow.Tests          # 226 tests, ~35 s, no MySQL needed
cd frontend && npm test -- --watch=false           # 207 tests, ~6 s
```

- **Backend:** integration tests start the real API in-process against an in-memory SQLite database seeded
  with the demo data. They cover auth, projects, issues (filters, search, paging, sorting, bulk actions,
  comments), sprint rules (start/complete, burndown, board), time entries (validation, ownership), and
  deployment behaviour (health check, configurable CORS, refusing to start with placeholder secrets), plus JWT unit tests.
  GitHub Actions (`.github/workflows/ci.yml`) runs both suites and a production build on every push.
- **Frontend:** helpers (duration and date parsing), auth service, interceptor and guards, API query
  building, and component tests for Login, the log-time dialog, Timesheets and the Board (including
  drag-and-drop and rollback when the server rejects a move).

## Deploying to Vercel

Vercel has no .NET runtime of its own, so this repo is set up for Vercel's **Services** feature plus its
**Container runtime** (both in Beta at the time of writing): one Vercel project, one domain, with the
Angular app as a static service and the .NET API as a container service. The root `vercel.json` routes
`/api/*` to the API and everything else to the app, so the browser never needs CORS.

> **Status: prepared but not deployed.** I could not run a Vercel deployment from here, and Vercel's docs do not
> mention .NET explicitly (they say the container runtime runs "any code" from an OCI image). The Dockerfile's
> build stage was verified locally; the Vercel side is untested. Use the checklist and the fallback below.

**Steps**

1. **Database.** Create a MySQL 8-compatible database that supports foreign keys (a Vercel Marketplace
   integration such as TiDB Cloud or PlanetScale, or Azure Database for MySQL, Aiven, etc.). Copy its connection
   string and add `SslMode=Required;MaximumPoolSize=5` (serverless functions have a limited number of open
   connections).
2. **GitHub.** Push this repo to GitHub, then import it in Vercel with the **repository root** as the root directory
   (so Vercel reads the root `vercel.json`).
3. **Environment variables** (Project Settings → Environment Variables):

   | Variable | Value |
   |---|---|
   | `ConnectionStrings__Default` | your MySQL connection string |
   | `Jwt__Key` | a random secret, 32+ characters (the API refuses to start with a placeholder or short key) |
   | `Database__MigrateOnStartup` | `true` for the first deploy (creates the tables), then remove it |
   | `Bootstrap__AdminUsername`, `Bootstrap__AdminEmail`, `Bootstrap__AdminPassword` | creates the **first Admin** when the database has no users (needed because there is no public sign-up; password 8+ characters). The admin must choose a new password at first sign-in. Remove these after the first deploy. |
   | `Database__SeedDemoData` | optional: `true` creates the demo accounts instead (shared demo password; demo/private sites only) |

4. **Deploy**, then open `https://<your-app>.vercel.app/api/health`. It should return `{"status":"ok"}`. Then
   open the site root and sign in as the bootstrap admin, create an HR account from **Users** (or create people
   directly), and let HR create everyone else.

**If the all-in-one setup does not work**

- *Container/Services not available for .NET, or the API will not start:* host the API container
  (`backend/Dockerfile`) on any container host (Render, Azure Container Apps, Fly.io, Railway). Then deploy only
  the frontend to Vercel with **Root Directory = `frontend`** and the environment variable
  `API_URL=https://<api-host>/api`, and give the API `Cors__AllowedOrigins__0=https://<your-app>.vercel.app`.
- *`/api/...` returns 404 on Vercel but works locally:* check whether the platform strips the `/api` prefix before
  forwarding. The API's routes all start with `/api`, so a stripped prefix would need `app.UsePathBase`.
- *Slow first request:* idle containers scale down and need a cold start (and, with `MigrateOnStartup`, a migration
  check). Remove `MigrateOnStartup` after the first successful deploy.
- Deep links use hash URLs (`/#/issues/7`) in production so no server-side rewrite is needed.

Run the API container locally to check it: `docker build -t taskflow-api backend`, then
`docker run -p 8080:80 -e ConnectionStrings__Default="<conn>" -e Jwt__Key="<32+ chars>" taskflow-api`.

## Design decisions

- **Layers:** `Core` holds entities and DTOs and depends on nothing; `Infrastructure` owns EF Core and JWT; `Api`
  wires it together. Controllers return DTOs, never entities.
- **Per-project issue numbers:** next number is `max + 1`, protected by a unique index and a short retry loop, so
  two simultaneous creates cannot produce the same `ATHENA-n`.
- **Authorization by project membership:** a shared base controller checks membership on every project-scoped
  call; non-members get `403` (and an empty list in searches) rather than learning an issue exists.
- **Enums stored as strings:** readable data in MySQL, but ordering by the column would be alphabetical, so
  priority and state sorting use explicit rank expressions (`IssueOrdering`). A test locks this in.
- **Search uses `LIKE ... ESCAPE`:** behaves the same on MySQL and SQLite, and treats `%` and `_` in the
  user's text literally.
- **Optimistic board:** a dragged card updates immediately and rolls back with an error banner if the API refuses.
- **Migrations only run automatically in Development.**

## Known limitations

- Roles are system-wide, not per project: a Developer has the same rights in every project they belong to. There is no
  screen yet for adding people to a project (API only), and accounts cannot be deactivated, only have their role or
  password changed.

- The burndown is approximate: there is no state-change history, so an issue counts as done on the day it was
  last updated while Resolved or Closed.
- The JWT is kept in `localStorage` and there are no refresh tokens (acceptable for a demo; a production app
  would use short-lived tokens with refresh or httpOnly cookies).
- Card order inside a board cell is by priority and is not saved. There is no project delete or rename yet.
- Tags, workgroups and server-side saved searches are not built (the saved searches in the UI are fixed presets).
- No browser end-to-end tests; the board is verified through component tests and manual runs.
- Controllers query `AppDbContext` directly; a service layer would be the next step if the logic grows.

More background for explaining the project: [docs/INTERVIEW_NOTES.md](docs/INTERVIEW_NOTES.md).
