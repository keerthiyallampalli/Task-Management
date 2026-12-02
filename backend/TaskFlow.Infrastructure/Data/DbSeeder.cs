using Microsoft.EntityFrameworkCore;
using TaskFlow.Core.Entities;
using TaskFlow.Core.Enums;

namespace TaskFlow.Infrastructure.Data;

/// <summary>
/// Development seed data and first-admin bootstrap. All demo users share the same dev-only password (see DemoPassword).
/// Demo accounts: admin (Admin), hr (Hr), asha (Owner), ben (Manager), chen (Developer).
/// </summary>
public static class DbSeeder
{
    public const string DemoPassword = "Password123!";

    public static async Task SeedAsync(AppDbContext db)
    {
        if (await db.Users.AnyAsync())
        {
            await EnsureHrAsync(db); // older databases may not have an HR account yet
            return;
        }

        string hash = BCrypt.Net.BCrypt.HashPassword(DemoPassword);
        var admin = new User { Email = "admin@taskflow.local", Username = "admin", FullName = "Admin User", Role = UserRole.Admin, PasswordHash = hash };
        var asha = new User { Email = "asha@taskflow.local", Username = "asha", FullName = "Asha Rao", Role = UserRole.Owner, PasswordHash = hash };
        var ben = new User { Email = "ben@taskflow.local", Username = "ben", FullName = "Ben Carter", Role = UserRole.Manager, PasswordHash = hash };
        var chen = new User { Email = "chen@taskflow.local", Username = "chen", FullName = "Chen Li", Role = UserRole.Developer, PasswordHash = hash };
        var hr = new User { Email = "hr@taskflow.local", Username = "hr", FullName = "Hana Rivera", Role = UserRole.Hr, PasswordHash = hash };

        // HR is added last so the ids of the project users stay 1..4; HR never belongs to a project.
        var workers = new[] { admin, asha, ben, chen };
        db.Users.AddRange(workers);
        db.Users.Add(hr);
        await db.SaveChangesAsync();

        var project = new Project { Key = "ATHENA", Name = "Athena Platform", Description = "Demo project", OwnerId = admin.Id };
        foreach (var u in workers) project.Members.Add(new ProjectMember { UserId = u.Id });
        var board = new Board { Name = "Athena Board" };
        project.Boards.Add(board);
        db.Projects.Add(project);
        await db.SaveChangesAsync();

        var today = DateTime.UtcNow.Date;
        var start = today.AddDays(-(((int)today.DayOfWeek + 6) % 7)); // this Monday
        var s1 = new Sprint { BoardId = board.Id, Name = "Sprint 1", StartDate = start.AddDays(-14), EndDate = start.AddDays(-1), Status = SprintStatus.Completed };
        var s2 = new Sprint { BoardId = board.Id, Name = "Sprint 2", StartDate = start, EndDate = start.AddDays(13), Status = SprintStatus.Active };
        var s3 = new Sprint { BoardId = board.Id, Name = "Sprint 3", StartDate = start.AddDays(14), EndDate = start.AddDays(27), Status = SprintStatus.Planned };
        db.Sprints.AddRange(s1, s2, s3);
        db.Tags.AddRange(
            new Tag { Name = "backend", Color = "#2563eb" },
            new Tag { Name = "frontend", Color = "#db2777" },
            new Tag { Name = "spike", Color = "#f59e0b" });
        await db.SaveChangesAsync();

        var seed = new (string Title, IssueType Type, IssuePriority Prio, IssueState State, Sprint Sprint)[]
        {
            ("Set up CI pipeline", IssueType.Task, IssuePriority.Major, IssueState.Closed, s1),
            ("Design database schema", IssueType.Story, IssuePriority.Major, IssueState.Closed, s1),
            ("Login page", IssueType.Story, IssuePriority.Normal, IssueState.InProgress, s2),
            ("Fix token refresh bug", IssueType.Bug, IssuePriority.Critical, IssueState.Open, s2),
            ("Spike: evaluate delivery points", IssueType.Spike, IssuePriority.Normal, IssueState.InProgress, s2),
            ("Create issue dialog", IssueType.Story, IssuePriority.Major, IssueState.Open, s2),
            ("Timesheet week view", IssueType.Story, IssuePriority.Normal, IssueState.ReadyForBuild, s2),
            ("Board drag and drop", IssueType.Story, IssuePriority.Major, IssueState.Resolved, s2),
            ("Vulnerability fix in API", IssueType.Bug, IssuePriority.Major, IssueState.Impeded, s2),
            ("Add monthly report", IssueType.Task, IssuePriority.Minor, IssueState.Open, s3),
        };
        int n = 1;
        foreach (var s in seed)
        {
            db.Issues.Add(new Issue
            {
                ProjectId = project.Id, Number = n, Title = s.Title, Type = s.Type, Priority = s.Prio, State = s.State,
                SprintId = s.Sprint.Id,
                AssigneeId = workers[n % workers.Length].Id, ReporterId = admin.Id,
                EstimateMinutes = 120 * (1 + n % 4), Description = $"Demo issue {n}."
            });
            n++;
        }
        await db.SaveChangesAsync();
    }

    /// <summary>Adds the demo HR account to an existing database that has users but no HR account.</summary>
    private static async Task EnsureHrAsync(AppDbContext db)
    {
        if (await db.Users.AnyAsync(u => u.Role == UserRole.Hr)) return;
        if (await db.Users.AnyAsync(u => u.Username == "hr" || u.Email == "hr@taskflow.local")) return;
        db.Users.Add(new User
        {
            Email = "hr@taskflow.local", Username = "hr", FullName = "Hana Rivera", Role = UserRole.Hr,
            PasswordHash = BCrypt.Net.BCrypt.HashPassword(DemoPassword)
        });
        await db.SaveChangesAsync();
    }

    /// <summary>
    /// Creates the first Admin account when the database has no users at all (there is no public sign-up).
    /// The admin must choose a new password at first sign-in. Returns true if an account was created.
    /// </summary>
    public static async Task<bool> BootstrapAdminAsync(AppDbContext db, string username, string email, string password, UserRole role = UserRole.Admin)
    {
        if (await db.Users.AnyAsync()) return false;
        db.Users.Add(new User
        {
            Username = username.Trim().ToLowerInvariant(), Email = email.Trim().ToLowerInvariant(), FullName = role == UserRole.Hr ? "HR" : "Administrator",
            Role = role, PasswordHash = BCrypt.Net.BCrypt.HashPassword(password), MustChangePassword = true
        });
        await db.SaveChangesAsync();
        return true;
    }
}
