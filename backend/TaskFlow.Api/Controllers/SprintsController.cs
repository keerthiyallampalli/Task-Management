using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using TaskFlow.Core;
using TaskFlow.Core.Dtos;
using TaskFlow.Core.Entities;
using TaskFlow.Core.Enums;
using TaskFlow.Infrastructure.Data;

namespace TaskFlow.Api.Controllers;

[Route("api")]
public class SprintsController : ApiControllerBase
{
    public SprintsController(AppDbContext db) : base(db) { }

    private static SprintDto ToDto(Sprint s) => new(s.Id, s.BoardId, s.Name, s.StartDate, s.EndDate, s.Status);

    private async Task<(Sprint? Sprint, int ProjectId)> LoadSprintAsync(int id)
    {
        var s = await Db.Sprints.Include(x => x.Board).FirstOrDefaultAsync(x => x.Id == id);
        return (s, s?.Board?.ProjectId ?? 0);
    }

    /// <summary>All data the board page needs for one sprint.</summary>
    [HttpGet("sprints/{id:int}/board")]
    public async Task<ActionResult<BoardDto>> Board(int id)
    {
        var (sprint, projectId) = await LoadSprintAsync(id);
        if (sprint is null) return NotFound();
        if (!await CanAccessProjectAsync(projectId)) return Forbid();

        var key = await Db.Projects.Where(p => p.Id == projectId).Select(p => p.Key).FirstAsync();
        var cards = await Db.Issues.AsNoTracking()
            .Where(i => i.SprintId == id)
            .OrderByDescending(IssueOrdering.PriorityRank).ThenBy(i => i.Number)
            .Select(i => new IssueListItemDto(
                i.Id, i.Project!.Key + "-" + i.Number, i.ProjectId, i.Project.Key, i.Number, i.Title,
                i.Type, i.Priority, i.State,
                i.AssigneeId, i.Assignee != null ? i.Assignee.FullName : null,
                i.SprintId, i.Sprint != null ? i.Sprint.Name : null,
                i.EstimateMinutes, i.DueDate, i.IsStarred, i.UpdatedAt))
            .ToListAsync();
        var members = await Db.ProjectMembers.Where(m => m.ProjectId == projectId)
            .OrderBy(m => m.User!.FullName)
            .Select(m => new UserSummaryDto(m.User!.Id, m.User.Username, m.User.FullName))
            .ToListAsync();

        return Ok(new BoardDto(ToDto(sprint), projectId, key, cards, members));
    }

    /// <summary>
    /// Burndown by issue count. We do not store state history, so an issue counts as finished on the
    /// date it was last updated while in Resolved/Closed. Good enough for a trend line.
    /// </summary>
    [HttpGet("sprints/{id:int}/burndown")]
    public async Task<ActionResult<BurndownDto>> Burndown(int id)
    {
        var (sprint, projectId) = await LoadSprintAsync(id);
        if (sprint is null) return NotFound();
        if (!await CanAccessProjectAsync(projectId)) return Forbid();

        var issues = await Db.Issues.AsNoTracking().Where(i => i.SprintId == id)
            .Select(i => new { i.State, i.UpdatedAt }).ToListAsync();
        var total = issues.Count;
        var doneDates = issues.Where(i => i.State is IssueState.Resolved or IssueState.Closed)
            .Select(i => i.UpdatedAt.Date).ToList();

        var start = sprint.StartDate.Date;
        var end = sprint.EndDate.Date;
        var days = Math.Max(1, (end - start).Days);
        var today = DateTime.UtcNow.Date;
        var points = new List<BurndownPoint>();
        for (var d = start; d <= end; d = d.AddDays(1))
        {
            var ideal = total * (1 - (double)(d - start).Days / days);
            int? remaining = d <= today ? total - doneDates.Count(x => x <= d) : null;
            points.Add(new BurndownPoint(d, remaining, Math.Round(ideal, 2)));
        }
        return Ok(new BurndownDto(total, doneDates.Count, points));
    }

    [HttpPost("boards/{boardId:int}/sprints")]
    public async Task<ActionResult<SprintDto>> CreateSprint(int boardId, CreateSprintRequest req)
    {
        if (!Permissions.CanManageSprints(CurrentRole)) return Forbid(); // Managers, Owners and Admins only
        var projectId = await Db.Boards.Where(b => b.Id == boardId).Select(b => (int?)b.ProjectId).FirstOrDefaultAsync();
        if (projectId is null) return NotFound();
        if (!await CanAccessProjectAsync(projectId.Value)) return Forbid();
        if (req.EndDate.Date < req.StartDate.Date) return BadRequest(new { message = "End date must be on or after the start date." });

        var sprint = new Sprint { BoardId = boardId, Name = req.Name.Trim(), StartDate = req.StartDate.Date, EndDate = req.EndDate.Date, Status = SprintStatus.Planned };
        Db.Sprints.Add(sprint);
        await Db.SaveChangesAsync();
        return Ok(ToDto(sprint));
    }

    [HttpPost("sprints/{id:int}/start")]
    public async Task<IActionResult> Start(int id)
    {
        if (!Permissions.CanManageSprints(CurrentRole)) return Forbid();
        var (sprint, projectId) = await LoadSprintAsync(id);
        if (sprint is null) return NotFound();
        if (!await CanAccessProjectAsync(projectId)) return Forbid();
        if (sprint.Status != SprintStatus.Planned) return Conflict(new { message = "Only a planned sprint can be started." });
        if (await Db.Sprints.AnyAsync(s => s.BoardId == sprint.BoardId && s.Status == SprintStatus.Active))
            return Conflict(new { message = "Another sprint is already active. Complete it first." });

        sprint.Status = SprintStatus.Active;
        await Db.SaveChangesAsync();
        return NoContent();
    }

    /// <summary>Completes the sprint; unfinished issues roll into the next sprint (by start date), or the backlog if there is none.</summary>
    [HttpPost("sprints/{id:int}/complete")]
    public async Task<ActionResult<CompleteSprintResult>> Complete(int id)
    {
        if (!Permissions.CanManageSprints(CurrentRole)) return Forbid();
        var (sprint, projectId) = await LoadSprintAsync(id);
        if (sprint is null) return NotFound();
        if (!await CanAccessProjectAsync(projectId)) return Forbid();
        if (sprint.Status != SprintStatus.Active) return Conflict(new { message = "Only an active sprint can be completed." });

        var next = await Db.Sprints
            .Where(s => s.BoardId == sprint.BoardId && s.Status != SprintStatus.Completed && s.Id != id && s.StartDate >= sprint.StartDate)
            .OrderBy(s => s.StartDate).FirstOrDefaultAsync();

        var unfinished = await Db.Issues
            .Where(i => i.SprintId == id && i.State != IssueState.Resolved && i.State != IssueState.Closed)
            .ToListAsync();
        foreach (var i in unfinished)
        {
            i.SprintId = next?.Id;
            i.UpdatedAt = DateTime.UtcNow;
        }
        sprint.Status = SprintStatus.Completed;
        await Db.SaveChangesAsync();
        return Ok(new CompleteSprintResult(unfinished.Count, next?.Id, next?.Name));
    }
}
