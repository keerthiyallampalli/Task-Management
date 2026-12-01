using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using TaskFlow.Core.Dtos;
using TaskFlow.Core.Entities;
using TaskFlow.Core.Enums;
using TaskFlow.Infrastructure.Data;

namespace TaskFlow.Api.Controllers;

[Route("api/issues")]
public class IssuesController : ApiControllerBase
{
    public IssuesController(AppDbContext db) : base(db) { }

    /// <summary>
    /// List/search issues. assignee and reporter accept a user id or "me".
    /// </summary>
    [HttpGet]
    public async Task<ActionResult<PagedResult<IssueListItemDto>>> List(
        int? projectId, IssueState? state, string? assignee, string? reporter, int? sprintId,
        bool commentedByMe = false, bool starred = false, string? q = null, string sort = "updated",
        int page = 1, int pageSize = 25)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 100);
        var uid = CurrentUserId;

        IQueryable<Issue> query = Db.Issues.AsNoTracking();
        if (!SeesAllProjects)
            query = query.Where(i => Db.ProjectMembers.Any(m => m.ProjectId == i.ProjectId && m.UserId == uid));

        if (projectId is not null) query = query.Where(i => i.ProjectId == projectId);
        if (state is not null) query = query.Where(i => i.State == state);
        if (sprintId is not null) query = query.Where(i => i.SprintId == sprintId);
        if (starred) query = query.Where(i => i.IsStarred);
        if (!string.IsNullOrWhiteSpace(assignee))
        {
            if (assignee == "me") query = query.Where(i => i.AssigneeId == uid);
            else if (assignee == "none") query = query.Where(i => i.AssigneeId == null);
            else if (int.TryParse(assignee, out var aid)) query = query.Where(i => i.AssigneeId == aid);
        }
        if (!string.IsNullOrWhiteSpace(reporter))
        {
            if (reporter == "me") query = query.Where(i => i.ReporterId == uid);
            else if (int.TryParse(reporter, out var rid)) query = query.Where(i => i.ReporterId == rid);
        }
        if (commentedByMe) query = query.Where(i => i.Comments.Any(c => c.AuthorId == uid));
        if (!string.IsNullOrWhiteSpace(q))
        {
            // LIKE is case-insensitive on every provider we use; wildcards in the user's text are escaped.
            var pattern = "%" + IssueOrdering.EscapeLike(q.Trim()) + "%";
            query = query.Where(i => EF.Functions.Like(i.Title, pattern, "\\")
                                     || (i.Description != null && EF.Functions.Like(i.Description, pattern, "\\"))
                                     || EF.Functions.Like(i.Project!.Key + "-" + i.Number, pattern, "\\"));
        }

        query = sort switch
        {
            "created" => query.OrderByDescending(i => i.CreatedAt),
            "priority" => query.OrderByDescending(IssueOrdering.PriorityRank).ThenByDescending(i => i.UpdatedAt),
            "state" => query.OrderBy(IssueOrdering.StateRank).ThenByDescending(i => i.UpdatedAt),
            _ => query.OrderByDescending(i => i.UpdatedAt),
        };

        var total = await query.CountAsync();
        var items = await query
            .Skip((page - 1) * pageSize).Take(pageSize)
            .Select(i => new IssueListItemDto(
                i.Id, i.Project!.Key + "-" + i.Number, i.ProjectId, i.Project.Key, i.Number, i.Title,
                i.Type, i.Priority, i.State,
                i.AssigneeId, i.Assignee != null ? i.Assignee.FullName : null,
                i.SprintId, i.Sprint != null ? i.Sprint.Name : null,
                i.EstimateMinutes, i.DueDate, i.IsStarred, i.UpdatedAt))
            .ToListAsync();

        return Ok(new PagedResult<IssueListItemDto>(items, total, page, pageSize));
    }

    [HttpGet("{id:int}")]
    public async Task<ActionResult<IssueDetailDto>> Get(int id)
    {
        var dto = await ProjectDetail(Db.Issues.AsNoTracking().Where(i => i.Id == id)).FirstOrDefaultAsync();
        if (dto is null) return NotFound();
        if (!await CanAccessProjectAsync(dto.ProjectId)) return Forbid();
        return Ok(dto);
    }

    [HttpPost]
    public async Task<ActionResult<IssueDetailDto>> Create(CreateIssueRequest req)
    {
        if (!await CanAccessProjectAsync(req.ProjectId)) return Forbid();
        var error = await ValidateRefsAsync(req.ProjectId, req.AssigneeId, req.SprintId, req.EstimateMinutes);
        if (error is not null) return BadRequest(new { message = error });

        // Per-project sequence: next = max + 1. The unique (ProjectId, Number) index guards against races; retry once.
        for (var attempt = 0; ; attempt++)
        {
            var next = (await Db.Issues.Where(i => i.ProjectId == req.ProjectId).MaxAsync(i => (int?)i.Number) ?? 0) + 1;
            var issue = new Issue
            {
                ProjectId = req.ProjectId, Number = next, Title = req.Title.Trim(), Description = req.Description,
                Type = req.Type, Priority = req.Priority, State = IssueState.Open,
                AssigneeId = req.AssigneeId, ReporterId = CurrentUserId, SprintId = req.SprintId,
                EstimateMinutes = req.EstimateMinutes, DueDate = req.DueDate?.Date
            };
            Db.Issues.Add(issue);
            try
            {
                await Db.SaveChangesAsync();
                var dto = await ProjectDetail(Db.Issues.AsNoTracking().Where(i => i.Id == issue.Id)).FirstAsync();
                return CreatedAtAction(nameof(Get), new { id = issue.Id }, dto);
            }
            catch (DbUpdateException) when (attempt < 2)
            {
                Db.Entry(issue).State = EntityState.Detached;
            }
        }
    }

    [HttpPut("{id:int}")]
    public async Task<ActionResult<IssueDetailDto>> Update(int id, UpdateIssueRequest req)
    {
        var issue = await Db.Issues.FindAsync(id);
        if (issue is null) return NotFound();
        if (!await CanAccessProjectAsync(issue.ProjectId)) return Forbid();
        var error = await ValidateRefsAsync(issue.ProjectId, req.AssigneeId, req.SprintId, req.EstimateMinutes);
        if (error is not null) return BadRequest(new { message = error });

        issue.Title = req.Title.Trim();
        issue.Description = req.Description;
        issue.Type = req.Type;
        issue.Priority = req.Priority;
        issue.State = req.State;
        issue.AssigneeId = req.AssigneeId;
        issue.SprintId = req.SprintId;
        issue.EstimateMinutes = req.EstimateMinutes;
        issue.DueDate = req.DueDate?.Date;
        issue.UpdatedAt = DateTime.UtcNow;
        await Db.SaveChangesAsync();

        return Ok(await ProjectDetail(Db.Issues.AsNoTracking().Where(i => i.Id == id)).FirstAsync());
    }

    [HttpPatch("{id:int}/state")]
    public async Task<IActionResult> ChangeState(int id, ChangeStateRequest req)
    {
        var issue = await Db.Issues.FindAsync(id);
        if (issue is null) return NotFound();
        if (!await CanAccessProjectAsync(issue.ProjectId)) return Forbid();
        issue.State = req.State;
        issue.UpdatedAt = DateTime.UtcNow;
        await Db.SaveChangesAsync();
        return NoContent();
    }

    [HttpPost("{id:int}/star")]
    public async Task<ActionResult<object>> ToggleStar(int id)
    {
        var issue = await Db.Issues.FindAsync(id);
        if (issue is null) return NotFound();
        if (!await CanAccessProjectAsync(issue.ProjectId)) return Forbid();
        issue.IsStarred = !issue.IsStarred;
        await Db.SaveChangesAsync();
        return Ok(new { isStarred = issue.IsStarred });
    }

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Delete(int id)
    {
        var issue = await Db.Issues.FindAsync(id);
        if (issue is null) return NotFound();
        if (!await CanAccessProjectAsync(issue.ProjectId)) return Forbid();
        Db.Issues.Remove(issue);
        await Db.SaveChangesAsync();
        return NoContent();
    }

    // ---- board / bulk ----

    /// <summary>Drag-and-drop on the board: change state and optionally the assignee (swimlane) in one call.</summary>
    [HttpPatch("{id:int}/board")]
    public async Task<IActionResult> BoardMove(int id, BoardMoveRequest req)
    {
        var issue = await Db.Issues.FindAsync(id);
        if (issue is null) return NotFound();
        if (!await CanAccessProjectAsync(issue.ProjectId)) return Forbid();
        if (req.ChangeAssignee && req.AssigneeId is not null && !await IsProjectMemberAsync(issue.ProjectId, req.AssigneeId.Value))
            return BadRequest(new { message = "Assignee must be a member of the project." });

        issue.State = req.State;
        if (req.ChangeAssignee) issue.AssigneeId = req.AssigneeId;
        issue.UpdatedAt = DateTime.UtcNow;
        await Db.SaveChangesAsync();
        return NoContent();
    }

    [HttpPost("bulk/assign")]
    public async Task<ActionResult<BulkResult>> BulkAssign(BulkAssignRequest req)
    {
        var issues = await Db.Issues.Where(i => req.IssueIds.Contains(i.Id)).ToListAsync();
        if (issues.Count != req.IssueIds.Distinct().Count()) return NotFound(new { message = "Some issues were not found." });
        foreach (var projectId in issues.Select(i => i.ProjectId).Distinct())
        {
            if (!await CanAccessProjectAsync(projectId)) return Forbid();
            if (req.AssigneeId is not null && !await IsProjectMemberAsync(projectId, req.AssigneeId.Value))
                return BadRequest(new { message = "Assignee must be a member of the project." });
        }
        foreach (var i in issues) { i.AssigneeId = req.AssigneeId; i.UpdatedAt = DateTime.UtcNow; }
        await Db.SaveChangesAsync();
        return Ok(new BulkResult(issues.Count));
    }

    [HttpPost("bulk/move-sprint")]
    public async Task<ActionResult<BulkResult>> BulkMoveSprint(BulkMoveSprintRequest req)
    {
        var issues = await Db.Issues.Where(i => req.IssueIds.Contains(i.Id)).ToListAsync();
        if (issues.Count != req.IssueIds.Distinct().Count()) return NotFound(new { message = "Some issues were not found." });
        foreach (var projectId in issues.Select(i => i.ProjectId).Distinct())
        {
            if (!await CanAccessProjectAsync(projectId)) return Forbid();
            if (req.SprintId is not null && !await Db.Sprints.AnyAsync(s => s.Id == req.SprintId && s.Board!.ProjectId == projectId))
                return BadRequest(new { message = "Sprint does not belong to this project." });
        }
        foreach (var i in issues) { i.SprintId = req.SprintId; i.UpdatedAt = DateTime.UtcNow; }
        await Db.SaveChangesAsync();
        return Ok(new BulkResult(issues.Count));
    }

    // ---- comments ----

    [HttpGet("{id:int}/comments")]
    public async Task<ActionResult<List<CommentDto>>> Comments(int id)
    {
        var projectId = await Db.Issues.Where(i => i.Id == id).Select(i => (int?)i.ProjectId).FirstOrDefaultAsync();
        if (projectId is null) return NotFound();
        if (!await CanAccessProjectAsync(projectId.Value)) return Forbid();
        var comments = await Db.Comments.Where(c => c.IssueId == id).OrderBy(c => c.CreatedAt)
            .Select(c => new CommentDto(c.Id, c.AuthorId, c.Author!.FullName, c.Body, c.CreatedAt))
            .ToListAsync();
        return Ok(comments);
    }

    [HttpPost("{id:int}/comments")]
    public async Task<ActionResult<CommentDto>> AddComment(int id, CreateCommentRequest req)
    {
        var projectId = await Db.Issues.Where(i => i.Id == id).Select(i => (int?)i.ProjectId).FirstOrDefaultAsync();
        if (projectId is null) return NotFound();
        if (!await CanAccessProjectAsync(projectId.Value)) return Forbid();
        if (string.IsNullOrWhiteSpace(req.Body)) return BadRequest(new { message = "Comment cannot be empty." });

        var comment = new Comment { IssueId = id, AuthorId = CurrentUserId, Body = req.Body.Trim() };
        Db.Comments.Add(comment);
        await Db.SaveChangesAsync();
        var author = await Db.Users.Where(u => u.Id == CurrentUserId).Select(u => u.FullName).FirstAsync();
        return Ok(new CommentDto(comment.Id, comment.AuthorId, author, comment.Body, comment.CreatedAt));
    }

    [HttpDelete("{id:int}/comments/{commentId:int}")]
    public async Task<IActionResult> DeleteComment(int id, int commentId)
    {
        var comment = await Db.Comments.FirstOrDefaultAsync(c => c.Id == commentId && c.IssueId == id);
        if (comment is null) return NotFound();
        if (comment.AuthorId != CurrentUserId && !IsAdmin) return Forbid();
        Db.Comments.Remove(comment);
        await Db.SaveChangesAsync();
        return NoContent();
    }

    // ---- helpers ----

    private async Task<string?> ValidateRefsAsync(int projectId, int? assigneeId, int? sprintId, int? estimate)
    {
        if (!await Db.Projects.AnyAsync(p => p.Id == projectId)) return "Project not found.";
        if (assigneeId is not null && !await IsProjectMemberAsync(projectId, assigneeId.Value))
            return "Assignee must be a member of the project.";
        if (sprintId is not null && !await Db.Sprints.AnyAsync(s => s.Id == sprintId && s.Board!.ProjectId == projectId))
            return "Sprint does not belong to this project.";
        if (estimate is < 0) return "Estimate cannot be negative.";
        return null;
    }

    private static IQueryable<IssueDetailDto> ProjectDetail(IQueryable<Issue> q) =>
        q.Select(i => new IssueDetailDto(
            i.Id, i.Project!.Key + "-" + i.Number, i.ProjectId, i.Project.Key, i.Number, i.Title, i.Description,
            i.Type, i.Priority, i.State,
            i.AssigneeId, i.Assignee != null ? i.Assignee.FullName : null,
            i.ReporterId, i.Reporter!.FullName,
            i.SprintId, i.Sprint != null ? i.Sprint.Name : null,
            i.EstimateMinutes, i.DueDate, i.IsStarred, i.CreatedAt, i.UpdatedAt,
            i.WorkItems.Sum(w => (int?)w.DurationMinutes) ?? 0));
}
