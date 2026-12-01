namespace TaskFlow.Core.Enums;

public enum UserRole { Member = 0, Admin = 1 }
public enum IssueType { Task = 0, Bug = 1, Story = 2, Spike = 3 }
public enum IssuePriority { Minor = 0, Normal = 1, Major = 2, Critical = 3 }
public enum IssueState { Open = 0, InProgress = 1, ReadyForBuild = 2, Resolved = 3, Closed = 4, Impeded = 5 }
public enum SprintStatus { Planned = 0, Active = 1, Completed = 2 }
