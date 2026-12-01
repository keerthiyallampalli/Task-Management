namespace TaskFlow.Core.Enums;

/// <summary>
/// System-wide role, chosen by HR when the account is created. Stored as text in the database.
/// Developer: works on issues. Manager: also creates projects and runs sprints. Owner: like a Manager who
/// can also see and manage every project. Hr: manages user accounts only (no project data). Admin: everything.
/// </summary>
public enum UserRole { Developer = 0, Manager = 1, Owner = 2, Hr = 3, Admin = 4 }
public enum IssueType { Task = 0, Bug = 1, Story = 2, Spike = 3 }
public enum IssuePriority { Minor = 0, Normal = 1, Major = 2, Critical = 3 }
public enum IssueState { Open = 0, InProgress = 1, ReadyForBuild = 2, Resolved = 3, Closed = 4, Impeded = 5 }
public enum SprintStatus { Planned = 0, Active = 1, Completed = 2 }
