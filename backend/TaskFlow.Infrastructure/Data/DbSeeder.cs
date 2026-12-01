using Microsoft.EntityFrameworkCore;
using TaskFlow.Core.Entities;
using TaskFlow.Core.Enums;

namespace TaskFlow.Infrastructure.Data;

// Development seed data. All demo users share the same dev-only password (see DemoPassword).
public static class DbSeeder
{
    public const string DemoPassword = "Password123!";

    public static async Task SeedAsync(AppDbContext db)
    {
        if (await db.Users.AnyAsync()) return;

        string hash = BCrypt.Net.BCrypt.HashPassword(DemoPassword);
        var users = new[]
        {
            new User { Email = "admin@taskflow.local", Username = "admin", FullName = "Admin User", Role = UserRole.Admin, PasswordHash = hash },
            new User { Email = "asha@taskflow.local", Username = "asha", FullName = "Asha Rao", PasswordHash = hash },
            new User { Email = "ben@taskflow.local", Username = "ben", FullName = "Ben Carter", PasswordHash = hash },
            new User { Email = "chen@taskflow.local", Username = "chen", FullName = "Chen Li", PasswordHash = hash },
        };
        db.Users.AddRange(users);
        await db.SaveChangesAsync();

        var project = new Project { Key = "ATHENA", Name = "Athena Platform", Description = "Demo project", OwnerId = users[0].Id };
        foreach (var u in users) project.Members.Add(new ProjectMember { UserId = u.Id });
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
                AssigneeId = users[n % users.Length].Id, ReporterId = users[0].Id,
                EstimateMinutes = 120 * (1 + n % 4), Description = $"Demo issue {n}."
            });
            n++;
        }
        await db.SaveChangesAsync();
    }
}
