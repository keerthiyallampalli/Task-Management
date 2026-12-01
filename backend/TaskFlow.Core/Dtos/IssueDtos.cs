using System.ComponentModel.DataAnnotations;
using TaskFlow.Core.Enums;

namespace TaskFlow.Core.Dtos;

public record PagedResult<T>(IReadOnlyList<T> Items, int Total, int Page, int PageSize);

public record ProjectDto(int Id, string Key, string Name, string? Description, int MemberCount, int IssueCount, int? BoardId);

public record CreateProjectRequest(
    [Required, RegularExpression("^[A-Za-z][A-Za-z0-9]{1,9}$", ErrorMessage = "Key must be 2-10 letters/digits, starting with a letter.")] string Key,
    [Required, MaxLength(120)] string Name,
    [MaxLength(2000)] string? Description);

public record SprintDto(int Id, int BoardId, string Name, DateTime StartDate, DateTime EndDate, SprintStatus Status);

public record IssueListItemDto(
    int Id, string Key, int ProjectId, string ProjectKey, int Number, string Title,
    IssueType Type, IssuePriority Priority, IssueState State,
    int? AssigneeId, string? AssigneeName, int? SprintId, string? SprintName,
    int? EstimateMinutes, DateTime? DueDate, bool IsStarred, DateTime UpdatedAt);

public record IssueDetailDto(
    int Id, string Key, int ProjectId, string ProjectKey, int Number, string Title, string? Description,
    IssueType Type, IssuePriority Priority, IssueState State,
    int? AssigneeId, string? AssigneeName, int ReporterId, string ReporterName,
    int? SprintId, string? SprintName, int? EstimateMinutes, DateTime? DueDate,
    bool IsStarred, DateTime CreatedAt, DateTime UpdatedAt, int SpentMinutes);

public record CreateIssueRequest(
    int ProjectId,
    [Required, MaxLength(250)] string Title,
    string? Description,
    IssueType Type,
    IssuePriority Priority,
    int? AssigneeId,
    int? SprintId,
    int? EstimateMinutes,
    DateTime? DueDate);

public record UpdateIssueRequest(
    [Required, MaxLength(250)] string Title,
    string? Description,
    IssueType Type,
    IssuePriority Priority,
    IssueState State,
    int? AssigneeId,
    int? SprintId,
    int? EstimateMinutes,
    DateTime? DueDate);

public record ChangeStateRequest(IssueState State);

public record CommentDto(int Id, int AuthorId, string AuthorName, string Body, DateTime CreatedAt);

public record CreateCommentRequest([Required, MinLength(1)] string Body);

public record UserSummaryDto(int Id, string Username, string FullName);
