# Interview notes: explaining TaskFlow

Use this to talk through the project. Everything here points at code that exists in the repo, so you can open
the file while you answer. Say "I would" for things that are not built (see the end).

## 1. The 60-second pitch

> TaskFlow is a small Jira/YouTrack-style tool I built with ASP.NET Core, Angular and MySQL. Users sign in,
> create and search issues, plan work on a sprint board with drag-and-drop and swimlanes, and log time on a
> weekly timesheet. The API is layered (Core, Infrastructure, Api), uses EF Core code-first migrations and JWT
> auth, and every project's data is limited to its members. I wrote 226 backend and 207 frontend tests, and the
> tests caught a real sorting bug, which I can walk you through.

## 2. Architecture in one minute

- **`TaskFlow.Core`**: entities, enums and DTOs. No dependencies, so it is easy to reason about and test.
- **`TaskFlow.Infrastructure`**: `AppDbContext` (EF Core), migrations, `JwtTokenService`, the development seeder.
- **`TaskFlow.Api`**: controllers, authentication/CORS setup, dependency injection in `Program.cs`.
- **Angular**: `core/` (auth service, interceptor, guards, shell) and `features/` (auth, issues, board, timesheets).
  Standalone components, signals for state, `HttpClient` + RxJS for calls, template-driven forms.

Why DTOs? The API never returns entities, so I control exactly what leaves the server (for example, the password
hash can never be serialised) and the database shape can change without breaking the client.

## 3. Flows to be able to narrate

**Sign in:** the login form posts to `POST /api/auth/login`. The controller looks the user up by email or
username and checks the password with BCrypt. `JwtTokenService` signs a token (HMAC-SHA256) containing the user id,
name, email and role, valid for 8 hours by default. The Angular `AuthService` stores it, the interceptor adds
`Authorization: Bearer ...` to every request, and a 401 from a protected call signs the user out. Route guards
(`authGuard`, `guestGuard`, `workGuard`, `usersGuard`) keep signed-out users on the login page and send each role
to where it belongs (HR lands on Users).

**Onboarding a colleague (roles):** there is no public sign-up. HR opens **Users → New user**, picks a role and a
temporary password, and the API (`POST /api/users`) creates the account flagged `MustChangePassword`. When the new person
signs in, a middleware lets them call only `/api/auth/change-password` and `/api/auth/me` (everything else returns
`403 PASSWORD_CHANGE_REQUIRED`), and the frontend routes them to a "choose your own password" page. HR can later change
the role or reset the password; both take effect on the person's very next request, because the role is re-read from
the database on every call (in `OnTokenValidated`) instead of being trusted from the token.

**Create an issue:** the dialog posts to `POST /api/issues`. The controller checks the caller is a project member,
validates that the assignee is a member and the sprint belongs to the project, then assigns the next number for
that project (`max + 1`). A unique index on `(ProjectId, Number)` plus a small retry loop means two simultaneous
creates cannot produce the same `ATHENA-12`.

**Drag a card on the board:** the board page calls `GET /api/sprints/{id}/board` once. Dropping a card updates the
screen immediately, then sends `PATCH /api/issues/{id}/board` with the new state and, if the lane changed, the new
assignee. If the server rejects it, the card goes back and an error banner shows.

**Log time:** the dialog parses `1h 30m` into minutes on the client, the API validates 1 to 1440 minutes and checks
project membership, and the issue's spent time is a `SUM` over its work items.

## 4. Likely questions and answers

### .NET / ASP.NET Core

- **How does dependency injection work here?** `AddDbContext<AppDbContext>` and `AddScoped<IJwtTokenService, JwtTokenService>`
  in `Program.cs`; controllers take them through their constructors. Scoped means one instance per HTTP request.
- **How is authentication set up?** `AddAuthentication().AddJwtBearer(...)` validates issuer, audience, lifetime and
  the signing key. `[Authorize]` sits on `ApiControllerBase`, which every controller except `AuthController` inherits, so
  those endpoints are protected by default. In `AuthController` `/me` and `/change-password` have `[Authorize]`; login is open.
- **How do roles work?** Five roles (Developer, Manager, Owner, HR, Admin), stored as text on the user. Every rule is in one
  static class, `Permissions.cs` (for example `CanCreateProjects`, `CanManageUsers`), and controllers call it, so the matrix
  is easy to read, change and unit-test. Project access is checked server-side on every call; the frontend only hides
  buttons. HR deliberately has no access to project data (separation of duties).
- **Why re-read the role from the database instead of trusting the token?** A token lives for hours. If HR demotes someone,
  trusting the token would let them keep the old permissions until it expires. One small indexed lookup per request
  makes changes immediate and also kills tokens of deleted users. The trade-off is one extra query per request, which
  could be cached for a few seconds if load ever mattered.
- **Why async/await everywhere?** Database calls are I/O; `await` frees the request thread while waiting, so the
  server handles more concurrent requests.
- **What do the status codes mean in your API?** 400 validation, 401 not signed in, 403 signed in but not allowed,
  404 not found, 409 conflict (duplicate email, project key, or an invalid sprint state change), 204 for successful
  updates with no body.
- **How do you validate input?** Data annotations on the request records (`[Required]`, `[Range]`, `[MinLength]`),
  checked automatically by `[ApiController]`, plus business rules in the controller (member checks, sprint belongs
  to the project).
- **How are passwords stored?** Hashed with BCrypt (salted, slow by design); never stored or returned in plain text.

### SQL / EF Core / MySQL

- **Code-first migrations?** The model lives in C#; `dotnet ef migrations add` generates the SQL schema changes. In
  Development the app applies migrations and seeds demo data on startup.
- **Which indexes and why?** Unique on `(ProjectId, Number)` for issue numbering, `(SprintId, State)` for loading a
  board, `AssigneeId` for "assigned to me", and `(UserId, WorkDate)` for timesheets.
- **Relationships?** Project to Issues (one to many), Users to Projects (many to many via `ProjectMember`), Issue to
  Comments and WorkItems (one to many). Delete behaviour is chosen per relationship: cascade for owned data (an
  issue's comments and time entries), `SET NULL` for optional links (assignee, sprint), `RESTRICT` where deleting
  would orphan history (the reporter of an issue).
- **How do you avoid N+1 queries?** List and board endpoints project straight to DTOs with `Select`, so EF builds
  one SQL query with the joins instead of loading entities and then lazily loading related rows.
- **Pagination?** `Skip/Take` after the filters and sort, with a separate `COUNT` for the total; page size is capped
  at 100.
- **What is SQL injection and are you exposed?** EF Core parameterises every query. The search box builds a `LIKE`
  pattern, but it is passed as a parameter and `%`, `_` and `\` are escaped so they match literally.

### Angular / RxJS

- **Signals vs RxJS?** Component state (selected sprint, filters, loading flags) is in signals with `computed()`
  for derived data such as the board lanes and the week's day totals. HTTP stays in RxJS observables because it is a
  stream of one value with error handling.
- **What is an interceptor and what does yours do?** A function that wraps every HTTP request: it attaches the JWT
  and signs the user out on a 401 from a protected call.
- **What is a route guard?** A function that decides whether a route can activate; mine redirect to `/login` or `/`.
- **How is the drag-and-drop built?** Angular CDK: each lane/column cell is a `cdkDropList`, cards are `cdkDrag`,
  and all lists share a `cdkDropListGroup`. The drop handler reads the target cell's lane and state.
- **How do you stop a click after a drag from opening the card?** A `dragging` flag is set on drag start and cleared
  shortly after drag end; the card's click handler ignores clicks while it is set.

## 5. Bugs I found and fixed (good stories)

1. **Sorting by priority was alphabetical.** Enums are stored as strings, so `ORDER BY priority` put "Normal" before
   "Critical". The test `List_SortByPriority_PutsCriticalFirst` failed, I replaced the sort with a `CASE`-style rank
   expression (`IssueOrdering`), applied the same fix to state sorting and the board's card order, and added tests.
2. **A members endpoint returned 500.** I had called `OrderBy` after projecting into a DTO, which EF could not
   translate to SQL. Moving `OrderBy` before `Select` fixed it. Lesson: test every endpoint, not just the main path.
3. **Login and register returned 500.** Validation attributes were attached to the record's properties instead of its
   constructor parameters, which ASP.NET rejects at runtime. Moved them to the parameters.
4. **Search case sensitivity depended on the database.** MySQL's collation ignores case but SQLite does not, which
   the tests exposed. I made the search an explicit `LIKE`, which behaves the same everywhere.

## 6. Trade-offs to be honest about

- Controllers talk to `DbContext` directly. That is fine at this size; with more logic I would add a service layer.
- The JWT is in `localStorage` (readable by any XSS), and there are no refresh tokens. I would use short-lived tokens
  with refresh, or httpOnly cookies.
- The burndown is approximate because I do not store state history; I would add an activity table.
- Backend tests run on SQLite for speed and isolation; I verified query-sensitive fixes directly against MySQL. I
  would add a few tests against real MySQL in CI (Testcontainers).
- Tags, workgroups and server-side saved searches are not built.

## 7. A five-minute demo script

0. Sign in as `hr` (demo password in `DbSeeder.cs`): you land on **Users**. Create an account with the Manager role, copy its
   temporary password, sign out, sign in as that person and choose a new password. Then show that a Developer has no
   *New project* or sprint buttons.
1. Sign in as `asha` (Owner). Show **Issues**: click *Assigned to me*, search `login`, sort by priority.
2. **New issue**: create a bug, assigned to a teammate, estimate `1h 30m`. Open it, change state, add a comment.
3. **Agile Boards**: point out the sprint dates, days left and burndown; drag a card to *In Progress*, then into
   another person's lane to reassign it; select two cards and *Move to next sprint*.
4. **Timesheets**: week view, *Add spent time* with `2h`, watch the day badge turn green at 6h; switch to Month and to the Projects tab.
5. Show the tests passing (`dotnet test`, `npm test`) and mention the sorting bug they caught.

## 8. Not built yet (say "I would...")

Refresh tokens, a service layer, audit/activity history, project settings (rename, delete), per-project roles and a
screen for adding people to a project, deactivating accounts, tags and
workgroups, end-to-end browser tests, and CI that runs both test suites.
