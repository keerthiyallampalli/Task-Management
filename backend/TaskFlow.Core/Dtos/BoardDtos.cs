using System.ComponentModel.DataAnnotations;
using TaskFlow.Core.Enums;

namespace TaskFlow.Core.Dtos;

public record BoardDto(SprintDto Sprint, int ProjectId, string ProjectKey, List<IssueListItemDto> Cards, List<UserSummaryDto> Members);

public record BurndownPoint(DateTime Date, int? Remaining, double Ideal);

public record BurndownDto(int Total, int Done, List<BurndownPoint> Points);

public record CreateSprintRequest(
    [Required, MaxLength(120)] string Name,
    DateTime StartDate,
    DateTime EndDate);

public record CompleteSprintResult(int MovedCount, int? MovedToSprintId, string? MovedToSprintName);

public record BoardMoveRequest(IssueState State, int? AssigneeId, bool ChangeAssignee);

public record BulkAssignRequest([Required, MinLength(1)] List<int> IssueIds, int? AssigneeId);

public record BulkMoveSprintRequest([Required, MinLength(1)] List<int> IssueIds, int? SprintId);

public record BulkResult(int Updated);
