# TaskFlow

A small Jira / YouTrack-style project management app: create and track issues, run sprints on a
drag-and-drop board, and log time on a timesheet. Built with **ASP.NET Core 9**, **Angular 22** and **MySQL 8**.

| Issues | Sprint board |
|---|---|
| ![Issue list](docs/screenshots/issues.jpg) | ![Sprint board](docs/screenshots/board.jpg) |
| **Timesheets** | **Issue detail** |
| ![Timesheets](docs/screenshots/timesheets.jpg) | ![Issue detail](docs/screenshots/issue-detail.jpg) |

## Features

- **Accounts:** register and sign in with JWT; the app shell and every page are behind a route guard.
- **Projects:** create one from the Issues page (**+ New**). Each project has a key (e.g. `ATHENA`), members, a board
  and sprints; issue IDs are per project (`ATHENA-12`). A newly registered user starts with no project and is guided to
  create one. Adding other people to a project is currently API-only (`POST /api/projects/{id}/members/{userId}`).
- **Issues:** create (dialog), edit, comment, star and delete. The list has saved searches
  (*Assigned to me*, *Reported by me*, *Commented by me*, *Starred*), project and state filters, text/ID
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

All endpoints except register and login require `Authorization: Bearer <token>`. Project data is only visible
to project members (admins see everything).

| Area | Endpoints |
|---|---|
| Auth | `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me` |
| Health | `GET /api/health` (anonymous; checks the database connection) |
| Users | `GET /api/users` |
| Projects | `GET/POST /api/projects`, `GET /api/projects/{id}/members`, `POST /api/projects/{id}/members/{userId}`, `GET /api/projects/{id}/sprints` |
| Issues | `GET /api/issues` (filters: `projectId state assignee reporter sprintId commentedByMe starred q sort page pageSize`), `POST /api/issues`, `GET/PUT/DELETE /api/issues/{id}`, `PATCH /api/issues/{id}/state`, `PATCH /api/issues/{id}/board`, `POST /api/issues/{id}/star` |
| Bulk | `POST /api/issues/bulk/assign`, `POST /api/issues/bulk/move-sprint` |
| Comments | `GET/POST /api/issues/{id}/comments`, `DELETE /api/issues/{id}/comments/{commentId}` |
| Sprints | `GET /api/sprints/{id}/board`, `GET /api/sprints/{id}/burndown`, `POST /api/boards/{boardId}/sprints`, `POST /api/sprints/{id}/start`, `POST /api/sprints/{id}/complete` |
| Time | `GET /api/workitems?from&to&userId&projectId&issueId`, `POST /api/workitems`, `PUT/DELETE /api/workitems/{id}` |

Errors: `400` validation, `401` not signed in, `403` not a project member / not the owner, `404` not found,
`409` conflict (duplicate key or email, sprint state rules).

## Getting started

Prerequisites: .NET 9 SDK, a current Node LTS (built and tested with Node 24), Docker (for MySQL).

```
# 1. Database (MySQL 8 on localhost:3306)
docker compose up -d

# 2. API: applies migrations and seeds demo data when ASPNETCORE_ENVIRONMENT=Development
cd backend
$env:ASPNETCORE_ENVIRONMENT="Development"     # PowerShell; use `export ASPNETCORE_ENVIRONMENT=Development` in bash
dotnet run --project TaskFlow.Api --urls http://localhost:5000

# 3. Frontend
cd frontend
npm install
npm start                                       # http://localhost:4200
```

If you created the container earlier with `docker run`, start it with `docker start taskflow-mysql` instead of
`docker compose up` (the names would clash).

**Demo data:** users `admin`, `asha`, `ben` and `chen`, the project `ATHENA` with three sprints and ten
issues. The shared dev-only password is the constant `DemoPassword` in
`backend/TaskFlow.Infrastructure/Data/DbSeeder.cs`. You can also register your own account.

**Configuration:** the connection string and JWT key for development live in
`backend/TaskFlow.Api/appsettings.Development.json`. The values in `appsettings.json` are placeholders
(`CHANGE_ME`); supply real ones through environment variables or a secrets store anywhere outside your machine.
In development the frontend talks to `http://localhost:5000/api` (`frontend/src/environments/environment.ts`);
production builds call `/api` on their own origin (`environment.production.ts`).

## Tests

```
cd backend  && dotnet test TaskFlow.Tests          # 132 tests, ~15 s, no MySQL needed
cd frontend && npm test -- --watch=false           # 126 tests, ~5 s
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
   | `Database__SeedDemoData` | optional: `true` creates the demo users (shared demo password; demo/private sites only) |

4. **Deploy**, then open `https://<your-app>.vercel.app/api/health`. It should return `{"status":"ok"}`. Then
   open the site root, register, and create a project.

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

- The burndown is approximate: there is no state-change history, so an issue counts as done on the day it was
  last updated while Resolved or Closed.
- The JWT is kept in `localStorage` and there are no refresh tokens (acceptable for a demo; a production app
  would use short-lived tokens with refresh or httpOnly cookies).
- Card order inside a board cell is by priority and is not saved. There is no project delete or rename yet.
- Tags, workgroups and server-side saved searches are not built (the saved searches in the UI are fixed presets).
- No browser end-to-end tests; the board is verified through component tests and manual runs.
- Controllers query `AppDbContext` directly; a service layer would be the next step if the logic grows.

More background for explaining the project: [docs/INTERVIEW_NOTES.md](docs/INTERVIEW_NOTES.md).
