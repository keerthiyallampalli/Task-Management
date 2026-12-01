using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using TaskFlow.Core.Dtos;
using TaskFlow.Infrastructure.Data;

namespace TaskFlow.Api.Controllers;

[Route("api/users")]
public class UsersController : ApiControllerBase
{
    public UsersController(AppDbContext db) : base(db) { }

    [HttpGet]
    public async Task<ActionResult<List<UserSummaryDto>>> List() =>
        Ok(await Db.Users.OrderBy(u => u.FullName)
            .Select(u => new UserSummaryDto(u.Id, u.Username, u.FullName))
            .ToListAsync());
}
