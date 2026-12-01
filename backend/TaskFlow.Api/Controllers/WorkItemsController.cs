using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using TaskFlow.Core.Dtos;
using TaskFlow.Core.Entities;
using TaskFlow.Infrastructure.Data;

namespace TaskFlow.Api.Controllers;

[Route("api/workitems")]
public class WorkItemsController : ApiControllerBase
{
    public WorkItemsController(AppDbContext db) : base(db) { }

    /// <summary>
    /// Time entries in a date range (inclusive). Optional filters: userId, projectId, issueId.
    /// Only entries on issues in projects the caller can access are returned.
    /// </summary>
    [HttpGet]
    public async Task<ActionResult<List<WorkItemDto>>> List(DateTime from, DateTime to, int? userId, int? projectId, int? issueId)
    {
        if (to.Date < from.Date) return BadRequest(new { message = "'to' must be on or after 'from'." });
        // Wide ranges are only allowed when scoped to a single issue (issue page lists its whole history).
        if (issueId is null && (to.Date - from.Date).TotalDays > 400) return BadRequest(new { message = "Range is too large (max ~13 months)." });

        var uid = CurrentUserId;
        var seesAll = SeesAllProjects;
        var q = Db.WorkItems.AsNoTracking()
            .Where(w => w.WorkDate >= from.Date && w.WorkDate <= to.Date);
        if (!seesAll) q = q.Where(w => Db.ProjectMembers.Any(m => m.ProjectId == w.Issue!.ProjectId && m.UserId == uid));
        if (userId is not null) q = q.Where(w => w.UserId == userId);
        if (projectId is not null) q = q.Where(w => w.Issue!.ProjectId == projectId);
        if (issueId is not null) q = q.Where(w => w.IssueId == issueId);

        var items = await q.OrderBy(w => w.WorkDate).ThenBy(w => w.CreatedAt)
            .Select(w => new WorkItemDto(
                w.Id, w.IssueId, w.Issue!.Project!.Key + "-" + w.Issue.Number, w.Issue.Title, w.Issue.ProjectId,
                w.UserId, w.User!.FullName, w.WorkDate, w.DurationMinutes, w.WorkType, w.Description))
            .ToListAsync();
        return Ok(items);
    }

    [HttpPost]
    public async Task<ActionResult<WorkItemDto>> Create(SaveWorkItemRequest req)
    {
        var projectId = await Db.Issues.Where(i => i.Id == req.IssueId).Select(i => (int?)i.ProjectId).FirstOrDefaultAsync();
        if (projectId is null) return NotFound(new { message = "Issue not found." });
        if (!await CanAccessProjectAsync(projectId.Value)) return Forbid();

        var item = new WorkItem
        {
            IssueId = req.IssueId, UserId = CurrentUserId, WorkDate = req.WorkDate.Date,
            DurationMinutes = req.DurationMinutes, WorkType = req.WorkType.Trim(), Description = req.Description?.Trim()
        };
        Db.WorkItems.Add(item);
        await Db.SaveChangesAsync();
        return Ok(await Load(item.Id));
    }

    [HttpPut("{id:int}")]
    public async Task<ActionResult<WorkItemDto>> Update(int id, SaveWorkItemRequest req)
    {
        var item = await Db.WorkItems.Include(w => w.Issue).FirstOrDefaultAsync(w => w.Id == id);
        if (item is null) return NotFound();
        if (item.UserId != CurrentUserId && !IsAdmin) return Forbid();
        if (req.IssueId != item.IssueId)
        {
            var projectId = await Db.Issues.Where(i => i.Id == req.IssueId).Select(i => (int?)i.ProjectId).FirstOrDefaultAsync();
            if (projectId is null) return NotFound(new { message = "Issue not found." });
            if (!await CanAccessProjectAsync(projectId.Value)) return Forbid();
            item.IssueId = req.IssueId;
        }
        item.WorkDate = req.WorkDate.Date;
        item.DurationMinutes = req.DurationMinutes;
        item.WorkType = req.WorkType.Trim();
        item.Description = req.Description?.Trim();
        await Db.SaveChangesAsync();
        return Ok(await Load(id));
    }

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Delete(int id)
    {
        var item = await Db.WorkItems.FindAsync(id);
        if (item is null) return NotFound();
        if (item.UserId != CurrentUserId && !IsAdmin) return Forbid();
        Db.WorkItems.Remove(item);
        await Db.SaveChangesAsync();
        return NoContent();
    }

    private Task<WorkItemDto> Load(int id) =>
        Db.WorkItems.AsNoTracking().Where(w => w.Id == id)
            .Select(w => new WorkItemDto(
                w.Id, w.IssueId, w.Issue!.Project!.Key + "-" + w.Issue.Number, w.Issue.Title, w.Issue.ProjectId,
                w.UserId, w.User!.FullName, w.WorkDate, w.DurationMinutes, w.WorkType, w.Description))
            .FirstAsync();
}
