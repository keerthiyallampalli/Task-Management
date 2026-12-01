using TaskFlow.Core.Enums;

namespace TaskFlow.Core.Entities;

public class User
{
    public int Id { get; set; }
    public string Email { get; set; } = "";
    public string Username { get; set; } = "";
    public string FullName { get; set; } = "";
    public string PasswordHash { get; set; } = "";
    public UserRole Role { get; set; } = UserRole.Developer;
    /// <summary>True after HR creates the account or resets the password: the user must choose their own password first.</summary>
    public bool MustChangePassword { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class Project
{
    public int Id { get; set; }
    public string Key { get; set; } = "";
    public string Name { get; set; } = "";
    public string? Description { get; set; }
    public int OwnerId { get; set; }
    public User? Owner { get; set; }
    public List<ProjectMember> Members { get; set; } = new();
    public List<Board> Boards { get; set; } = new();
}

public class ProjectMember
{
    public int ProjectId { get; set; }
    public Project? Project { get; set; }
    public int UserId { get; set; }
    public User? User { get; set; }
}

public class Board
{
    public int Id { get; set; }
    public int ProjectId { get; set; }
    public Project? Project { get; set; }
    public string Name { get; set; } = "";
    public List<Sprint> Sprints { get; set; } = new();
}

public class Sprint
{
    public int Id { get; set; }
    public int BoardId { get; set; }
    public Board? Board { get; set; }
    public string Name { get; set; } = "";
    public DateTime StartDate { get; set; }
    public DateTime EndDate { get; set; }
    public SprintStatus Status { get; set; } = SprintStatus.Planned;
}

public class Issue
{
    public int Id { get; set; }
    public int ProjectId { get; set; }
    public Project? Project { get; set; }
    public int Number { get; set; }
    public string Title { get; set; } = "";
    public string? Description { get; set; }
    public IssueType Type { get; set; } = IssueType.Task;
    public IssuePriority Priority { get; set; } = IssuePriority.Normal;
    public IssueState State { get; set; } = IssueState.Open;
    public int? AssigneeId { get; set; }
    public User? Assignee { get; set; }
    public int ReporterId { get; set; }
    public User? Reporter { get; set; }
    public int? SprintId { get; set; }
    public Sprint? Sprint { get; set; }
    public int? EstimateMinutes { get; set; }
    public DateTime? DueDate { get; set; }
    public bool IsStarred { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public List<Comment> Comments { get; set; } = new();
    public List<IssueTag> IssueTags { get; set; } = new();
    public List<WorkItem> WorkItems { get; set; } = new();
}

public class Comment
{
    public int Id { get; set; }
    public int IssueId { get; set; }
    public Issue? Issue { get; set; }
    public int AuthorId { get; set; }
    public User? Author { get; set; }
    public string Body { get; set; } = "";
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class Tag
{
    public int Id { get; set; }
    public string Name { get; set; } = "";
    public string Color { get; set; } = "#7c3aed";
}

public class IssueTag
{
    public int IssueId { get; set; }
    public Issue? Issue { get; set; }
    public int TagId { get; set; }
    public Tag? Tag { get; set; }
}

public class WorkItem
{
    public int Id { get; set; }
    public int IssueId { get; set; }
    public Issue? Issue { get; set; }
    public int UserId { get; set; }
    public User? User { get; set; }
    public DateTime WorkDate { get; set; }
    public int DurationMinutes { get; set; }
    public string WorkType { get; set; } = "Development";
    public string? Description { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class SavedSearch
{
    public int Id { get; set; }
    public int UserId { get; set; }
    public User? User { get; set; }
    public string Name { get; set; } = "";
    public string QueryJson { get; set; } = "{}";
}
