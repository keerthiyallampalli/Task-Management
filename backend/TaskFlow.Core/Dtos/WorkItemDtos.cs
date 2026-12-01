using System.ComponentModel.DataAnnotations;

namespace TaskFlow.Core.Dtos;

public record WorkItemDto(
    int Id, int IssueId, string IssueKey, string IssueTitle, int ProjectId,
    int UserId, string UserName, DateTime WorkDate, int DurationMinutes, string WorkType, string? Description);

public record SaveWorkItemRequest(
    int IssueId,
    DateTime WorkDate,
    [Range(1, 1440, ErrorMessage = "Duration must be between 1 minute and 24 hours.")] int DurationMinutes,
    [Required, MaxLength(60)] string WorkType,
    [MaxLength(1000)] string? Description);
