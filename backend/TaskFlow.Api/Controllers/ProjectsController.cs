using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using TaskFlow.Core;
using TaskFlow.Core.Dtos;
using TaskFlow.Core.Entities;
using TaskFlow.Infrastructure.Data;

namespace TaskFlow.Api.Controllers;

[Route("api/projects")]
public class ProjectsController : ApiControllerBase
{
    public ProjectsController(AppDbContext db) : base(db) { }

    [HttpGet]
    public async Task<ActionResult<List<ProjectDto>>> List()
    {
        var uid = CurrentUserId;
        var seesAll = SeesAllProjects;
        var projects = await Db.Projects
            .Where(p => seesAll || p.Members.Any(m => m.UserId == uid))
            .OrderBy(p => p.Name)
            .Select(p => new ProjectDto(
                p.Id, p.Key, p.Name, p.Description,
                p.Members.Count,
                Db.Issues.Count(i => i.ProjectId == p.Id),
                p.Boards.OrderBy(b => b.Id).Select(b => (int?)b.Id).FirstOrDefault()))
            .ToListAsync();
        return Ok(projects);
    }

    [HttpPost]
    public async Task<ActionResult<ProjectDto>> Create(CreateProjectRequest req)
    {
        if (!Permissions.CanCreateProjects(CurrentRole)) return Forbid(); // Managers, Owners and Admins only
        var key = req.Key.Trim().ToUpperInvariant();
        if (await Db.Projects.AnyAsync(p => p.Key == key))
            return Conflict(new { message = $"Project key '{key}' is already in use." });

        var project = new Project { Key = key, Name = req.Name.Trim(), Description = req.Description?.Trim(), OwnerId = CurrentUserId };
        project.Members.Add(new ProjectMember { UserId = CurrentUserId });
        project.Boards.Add(new Board { Name = $"{project.Name} Board" });
        Db.Projects.Add(project);
        await Db.SaveChangesAsync();

        return CreatedAtAction(nameof(List), new ProjectDto(project.Id, project.Key, project.Name, project.Description, 1, 0, project.Boards[0].Id));
    }

    [HttpGet("{id:int}/members")]
    public async Task<ActionResult<List<UserSummaryDto>>> Members(int id)
    {
        if (!await CanAccessProjectAsync(id)) return Forbid();
        var members = await Db.ProjectMembers
            .Where(m => m.ProjectId == id)
            .OrderBy(m => m.User!.FullName)
            .Select(m => new UserSummaryDto(m.User!.Id, m.User.Username, m.User.FullName))
            .ToListAsync();
        return Ok(members);
    }

    [HttpPost("{id:int}/members/{userId:int}")]
    public async Task<IActionResult> AddMember(int id, int userId)
    {
        var project = await Db.Projects.FindAsync(id);
        if (project is null) return NotFound();
        // The project's owner, or an Owner/Admin account (who can manage every project), may add people.
        if (!SeesAllProjects && project.OwnerId != CurrentUserId) return Forbid();
        var newMember = await Db.Users.Where(u => u.Id == userId).Select(u => new { u.Role }).FirstOrDefaultAsync();
        if (newMember is null) return NotFound(new { message = "User not found." });
        if (!Permissions.CanUseProjects(newMember.Role)) return BadRequest(new { message = "HR accounts cannot be added to projects." });
        if (!await IsProjectMemberAsync(id, userId))
        {
            Db.ProjectMembers.Add(new ProjectMember { ProjectId = id, UserId = userId });
            await Db.SaveChangesAsync();
        }
        return NoContent();
    }

    [HttpGet("{id:int}/sprints")]
    public async Task<ActionResult<List<SprintDto>>> Sprints(int id)
    {
        if (!await CanAccessProjectAsync(id)) return Forbid();
        var sprints = await Db.Sprints
            .Where(s => s.Board!.ProjectId == id)
            .OrderBy(s => s.StartDate)
            .Select(s => new SprintDto(s.Id, s.BoardId, s.Name, s.StartDate, s.EndDate, s.Status))
            .ToListAsync();
        return Ok(sprints);
    }
}
