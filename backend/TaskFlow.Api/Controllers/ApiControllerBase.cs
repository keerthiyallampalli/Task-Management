using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using TaskFlow.Infrastructure.Data;

namespace TaskFlow.Api.Controllers;

[ApiController]
[Authorize]
public abstract class ApiControllerBase : ControllerBase
{
    protected readonly AppDbContext Db;
    protected ApiControllerBase(AppDbContext db) => Db = db;

    protected int CurrentUserId => int.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);
    protected bool IsAdmin => User.IsInRole("Admin");

    /// <summary>Admins can access every project; others only the ones they belong to.</summary>
    protected async Task<bool> CanAccessProjectAsync(int projectId) =>
        IsAdmin || await Db.ProjectMembers.AnyAsync(m => m.ProjectId == projectId && m.UserId == CurrentUserId);

    protected async Task<bool> IsProjectMemberAsync(int projectId, int userId) =>
        await Db.ProjectMembers.AnyAsync(m => m.ProjectId == projectId && m.UserId == userId);
}
