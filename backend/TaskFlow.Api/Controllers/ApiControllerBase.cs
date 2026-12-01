using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using TaskFlow.Core;
using TaskFlow.Core.Enums;
using TaskFlow.Infrastructure.Data;

namespace TaskFlow.Api.Controllers;

[ApiController]
[Authorize]
public abstract class ApiControllerBase : ControllerBase
{
    protected readonly AppDbContext Db;
    protected ApiControllerBase(AppDbContext db) => Db = db;

    protected int CurrentUserId => int.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);

    /// <summary>
    /// The caller's current role. It is re-read from the database on every request (see Program.cs), so a role
    /// change by HR applies immediately instead of waiting for the user's token to expire.
    /// </summary>
    protected UserRole CurrentRole =>
        Enum.TryParse<UserRole>(User.FindFirstValue(ClaimTypes.Role), out var role) ? role : UserRole.Developer;

    protected bool IsAdmin => CurrentRole == UserRole.Admin;
    protected bool SeesAllProjects => Permissions.SeesAllProjects(CurrentRole);

    /// <summary>
    /// Admins and Owners can open every project; others only the ones they belong to.
    /// HR works with accounts only and never has access to project data.
    /// </summary>
    protected async Task<bool> CanAccessProjectAsync(int projectId)
    {
        if (!Permissions.CanUseProjects(CurrentRole)) return false;
        return SeesAllProjects || await Db.ProjectMembers.AnyAsync(m => m.ProjectId == projectId && m.UserId == CurrentUserId);
    }

    protected async Task<bool> IsProjectMemberAsync(int projectId, int userId) =>
        await Db.ProjectMembers.AnyAsync(m => m.ProjectId == projectId && m.UserId == userId);
}
