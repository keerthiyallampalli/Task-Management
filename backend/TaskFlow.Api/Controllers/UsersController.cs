using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using TaskFlow.Core;
using TaskFlow.Core.Dtos;
using TaskFlow.Core.Entities;
using TaskFlow.Core.Enums;
using TaskFlow.Infrastructure.Data;

namespace TaskFlow.Api.Controllers;

[Route("api/users")]
public class UsersController : ApiControllerBase
{
    public UsersController(AppDbContext db) : base(db) { }

    /// <summary>People who can be assigned work (used by pickers). HR accounts are not part of any project, so they are left out.</summary>
    [HttpGet]
    public async Task<ActionResult<List<UserSummaryDto>>> List() =>
        Ok(await Db.Users.Where(u => u.Role != UserRole.Hr)
            .OrderBy(u => u.FullName)
            .Select(u => new UserSummaryDto(u.Id, u.Username, u.FullName))
            .ToListAsync());

    // ---------- account management (HR and Admin) ----------

    [HttpGet("manage")]
    public async Task<ActionResult<List<ManagedUserDto>>> Manage()
    {
        if (!Permissions.CanManageUsers(CurrentRole)) return Forbid();
        var users = await Db.Users.OrderBy(u => u.FullName)
            .Select(u => new ManagedUserDto(u.Id, u.Username, u.Email, u.FullName, u.Role, u.MustChangePassword, u.CreatedAt))
            .ToListAsync();
        return Ok(users);
    }

    /// <summary>Creates an account with the chosen role and a temporary password the person must change at first sign-in.</summary>
    [HttpPost]
    public async Task<ActionResult<ManagedUserDto>> Create(CreateUserRequest req)
    {
        if (!Permissions.CanManageUsers(CurrentRole)) return Forbid();
        if (!Enum.IsDefined(req.Role)) return BadRequest(new { message = "Unknown role." });
        if (!Permissions.CanAssignRole(CurrentRole, req.Role)) return Forbid();

        var email = req.Email.Trim().ToLowerInvariant();
        var username = req.Username.Trim().ToLowerInvariant();
        if (await Db.Users.AnyAsync(u => u.Email == email)) return Conflict(new { message = "Email is already registered." });
        if (await Db.Users.AnyAsync(u => u.Username == username)) return Conflict(new { message = "Username is already taken." });

        var user = new User
        {
            Email = email, Username = username, FullName = req.FullName.Trim(), Role = req.Role,
            PasswordHash = BCrypt.Net.BCrypt.HashPassword(req.TemporaryPassword), MustChangePassword = true
        };
        Db.Users.Add(user);
        await Db.SaveChangesAsync();
        return CreatedAtAction(nameof(Manage), ToDto(user));
    }

    [HttpPut("{id:int}/role")]
    public async Task<ActionResult<ManagedUserDto>> ChangeRole(int id, ChangeRoleRequest req)
    {
        if (!Permissions.CanManageUsers(CurrentRole)) return Forbid();
        if (!Enum.IsDefined(req.Role)) return BadRequest(new { message = "Unknown role." });
        var target = await Db.Users.FindAsync(id);
        if (target is null) return NotFound();
        if (target.Id == CurrentUserId) return BadRequest(new { message = "You cannot change your own role." });
        if (!Permissions.CanModifyAccount(CurrentRole, target.Role) || !Permissions.CanAssignRole(CurrentRole, req.Role)) return Forbid();

        // HR accounts never belong to projects, so a person moving to HR leaves all of them.
        if (req.Role == UserRole.Hr)
            Db.ProjectMembers.RemoveRange(Db.ProjectMembers.Where(m => m.UserId == id));

        target.Role = req.Role;
        await Db.SaveChangesAsync();
        return Ok(ToDto(target));
    }

    [HttpPost("{id:int}/reset-password")]
    public async Task<IActionResult> ResetPassword(int id, ResetPasswordRequest req)
    {
        if (!Permissions.CanManageUsers(CurrentRole)) return Forbid();
        var target = await Db.Users.FindAsync(id);
        if (target is null) return NotFound();
        if (!Permissions.CanModifyAccount(CurrentRole, target.Role)) return Forbid();

        target.PasswordHash = BCrypt.Net.BCrypt.HashPassword(req.TemporaryPassword);
        target.MustChangePassword = true;
        await Db.SaveChangesAsync();
        return NoContent();
    }

    private static ManagedUserDto ToDto(User u) => new(u.Id, u.Username, u.Email, u.FullName, u.Role, u.MustChangePassword, u.CreatedAt);
}
