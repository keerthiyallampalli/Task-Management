using System.Net;
using TaskFlow.Core.Dtos;
using TaskFlow.Tests.Infrastructure;
using static TaskFlow.Tests.Infrastructure.ApiHelpers;

namespace TaskFlow.Tests;

public class WorkItemTests : IClassFixture<ApiFactory>
{
    private readonly ApiFactory _factory;
    public WorkItemTests(ApiFactory factory) => _factory = factory;

    private static object Entry(int issueId, string date, int minutes = 60, string type = "Development", string? description = null) =>
        new { issueId, workDate = date, durationMinutes = minutes, workType = type, description };

    private static async Task<WorkItemDto> LogAsync(HttpClient c, int issueId, string date, int minutes = 60, string type = "Development", string? desc = null)
    {
        var res = await c.PostJsonAsync("/api/workitems", Entry(issueId, date, minutes, type, desc));
        res.EnsureSuccessStatusCode();
        return await res.ReadAsync<WorkItemDto>();
    }

    private static async Task<List<WorkItemDto>> ListAsync(HttpClient c, string query) =>
        await (await c.GetAsync("/api/workitems" + query)).ReadAsync<List<WorkItemDto>>();

    // ---------- create ----------

    [Fact]
    public async Task Create_ReturnsEntryForCurrentUser_WithIssueInfo()
    {
        var client = await _factory.LoginAsync("asha");
        var item = await LogAsync(client, 3, "2031-01-05", 90, "Testing", "  checked login  ");

        Assert.Equal("ATHENA-3", item.IssueKey);
        Assert.Equal("Login page", item.IssueTitle);
        Assert.Equal(Asha, item.UserId);
        Assert.Equal("Asha Rao", item.UserName);
        Assert.Equal(new DateTime(2031, 1, 5), item.WorkDate);
        Assert.Equal(90, item.DurationMinutes);
        Assert.Equal("Testing", item.WorkType);
        Assert.Equal("checked login", item.Description);
    }

    [Fact]
    public async Task Create_IgnoresTimeOfDay_InWorkDate()
    {
        var client = await _factory.LoginAsync("asha");
        var item = await LogAsync(client, 3, "2031-01-06T23:45:00", 10);
        Assert.Equal(new DateTime(2031, 1, 6), item.WorkDate);
    }

    [Fact]
    public async Task Create_IncreasesIssueSpentMinutes()
    {
        var client = await _factory.LoginAsync("asha");
        var before = (await (await client.GetAsync("/api/issues/4")).ReadAsync<IssueDetailDto>()).SpentMinutes;
        await LogAsync(client, 4, "2031-01-07", 45);
        await LogAsync(client, 4, "2031-01-08", 15);
        var after = (await (await client.GetAsync("/api/issues/4")).ReadAsync<IssueDetailDto>()).SpentMinutes;
        Assert.Equal(before + 60, after);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-5)]
    [InlineData(1441)]
    public async Task Create_InvalidDuration_Returns400(int minutes)
    {
        var client = await _factory.LoginAsync("asha");
        var res = await client.PostJsonAsync("/api/workitems", Entry(3, "2031-01-09", minutes));
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Theory]
    [InlineData(1)]
    [InlineData(1440)]
    public async Task Create_BoundaryDurations_AreAccepted(int minutes)
    {
        var client = await _factory.LoginAsync("asha");
        var res = await client.PostJsonAsync("/api/workitems", Entry(3, "2031-01-10", minutes));
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
    }

    [Fact]
    public async Task Create_BlankWorkType_Returns400()
    {
        var client = await _factory.LoginAsync("asha");
        var res = await client.PostJsonAsync("/api/workitems", Entry(3, "2031-01-11", 30, type: ""));
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task Create_UnknownIssue404_NonMember403()
    {
        var client = await _factory.LoginAsync("asha");
        Assert.Equal(HttpStatusCode.NotFound, (await client.PostJsonAsync("/api/workitems", Entry(99999, "2031-01-12"))).StatusCode);

        var (outsider, _) = await _factory.RegisterAsync("outsider_w1");
        Assert.Equal(HttpStatusCode.Forbidden, (await outsider.PostJsonAsync("/api/workitems", Entry(3, "2031-01-12"))).StatusCode);
    }

    // ---------- list ----------

    [Fact]
    public async Task List_RangeIsInclusive_AndOrderedByDate()
    {
        var client = await _factory.LoginAsync("asha");
        await LogAsync(client, 3, "2032-03-03", 30);
        await LogAsync(client, 3, "2032-03-01", 10);
        await LogAsync(client, 3, "2032-03-05", 20);
        await LogAsync(client, 3, "2032-03-06", 40); // outside the range below

        var items = await ListAsync(client, "?from=2032-03-01&to=2032-03-05");
        Assert.Equal(new[] { 10, 30, 20 }, items.Select(i => i.DurationMinutes));
    }

    [Fact]
    public async Task List_FilterByUser_Project_AndIssue()
    {
        var asha = await _factory.LoginAsync("asha");
        var ben = await _factory.LoginAsync("ben");
        await LogAsync(asha, 3, "2033-04-01", 10);
        await LogAsync(ben, 3, "2033-04-01", 20);
        await LogAsync(ben, 5, "2033-04-01", 30);

        var all = await ListAsync(asha, "?from=2033-04-01&to=2033-04-01");
        Assert.Equal(3, all.Count);
        Assert.Equal(2, (await ListAsync(asha, $"?from=2033-04-01&to=2033-04-01&userId={Ben}")).Count);
        Assert.Single(await ListAsync(asha, $"?from=2033-04-01&to=2033-04-01&userId={Asha}"));
        Assert.Equal(2, (await ListAsync(asha, "?from=2033-04-01&to=2033-04-01&issueId=3")).Count);
        Assert.Equal(3, (await ListAsync(asha, $"?from=2033-04-01&to=2033-04-01&projectId={AthenaProject}")).Count);
        Assert.Empty(await ListAsync(asha, "?from=2033-04-01&to=2033-04-01&projectId=99999"));
    }

    [Fact]
    public async Task List_RangeValidation()
    {
        var client = await _factory.LoginAsync("asha");
        Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync("/api/workitems?from=2034-02-10&to=2034-02-01")).StatusCode);
        // more than ~13 months without an issue filter is rejected...
        Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync("/api/workitems?from=2000-01-01&to=2100-01-01")).StatusCode);
        // ...but allowed when scoped to a single issue (issue page shows full history)
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/workitems?from=2000-01-01&to=2100-01-01&issueId=3")).StatusCode);
        // a single day (from == to) is fine
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/workitems?from=2034-02-01&to=2034-02-01")).StatusCode);
    }

    [Fact]
    public async Task List_NonMemberSeesNoEntries_AdminSeesAll()
    {
        var asha = await _factory.LoginAsync("asha");
        await LogAsync(asha, 3, "2035-05-01", 25);

        var (outsider, _) = await _factory.RegisterAsync("outsider_w2");
        Assert.Empty(await ListAsync(outsider, "?from=2035-05-01&to=2035-05-01"));

        var admin = await _factory.LoginAsync("admin");
        Assert.Single(await ListAsync(admin, "?from=2035-05-01&to=2035-05-01"));
    }

    // ---------- update ----------

    [Fact]
    public async Task Update_ByOwner_ChangesFields()
    {
        var client = await _factory.LoginAsync("asha");
        var item = await LogAsync(client, 3, "2036-06-01", 30);

        var res = await client.PutJsonAsync($"/api/workitems/{item.Id}", Entry(5, "2036-06-02", 75, "Code review", "edited"));
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        var updated = await res.ReadAsync<WorkItemDto>();

        Assert.Equal(5, updated.IssueId);
        Assert.Equal(new DateTime(2036, 6, 2), updated.WorkDate);
        Assert.Equal(75, updated.DurationMinutes);
        Assert.Equal("Code review", updated.WorkType);
        Assert.Equal("edited", updated.Description);
    }

    [Fact]
    public async Task Update_ByOtherUser_Returns403_ByAdminAllowed_Unknown404()
    {
        var asha = await _factory.LoginAsync("asha");
        var ben = await _factory.LoginAsync("ben");
        var admin = await _factory.LoginAsync("admin");
        var item = await LogAsync(asha, 3, "2036-07-01", 30);

        Assert.Equal(HttpStatusCode.Forbidden, (await ben.PutJsonAsync($"/api/workitems/{item.Id}", Entry(3, "2036-07-01", 5))).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await admin.PutJsonAsync($"/api/workitems/{item.Id}", Entry(3, "2036-07-01", 55))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await asha.PutJsonAsync("/api/workitems/99999", Entry(3, "2036-07-01", 5))).StatusCode);
    }

    [Fact]
    public async Task Update_InvalidDuration_Returns400()
    {
        var client = await _factory.LoginAsync("asha");
        var item = await LogAsync(client, 3, "2036-08-01", 30);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PutJsonAsync($"/api/workitems/{item.Id}", Entry(3, "2036-08-01", 0))).StatusCode);
    }

    // ---------- delete ----------

    [Fact]
    public async Task Delete_ByOwner_RemovesEntry_AndLowersIssueSpentTime()
    {
        var client = await _factory.LoginAsync("asha");
        var before = (await (await client.GetAsync("/api/issues/6")).ReadAsync<IssueDetailDto>()).SpentMinutes;
        var item = await LogAsync(client, 6, "2037-09-01", 50);
        Assert.Equal(before + 50, (await (await client.GetAsync("/api/issues/6")).ReadAsync<IssueDetailDto>()).SpentMinutes);

        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync($"/api/workitems/{item.Id}")).StatusCode);
        Assert.Empty(await ListAsync(client, "?from=2037-09-01&to=2037-09-01"));
        Assert.Equal(before, (await (await client.GetAsync("/api/issues/6")).ReadAsync<IssueDetailDto>()).SpentMinutes);
    }

    [Fact]
    public async Task Delete_ByOtherUser403_ByAdminAllowed_Unknown404()
    {
        var asha = await _factory.LoginAsync("asha");
        var ben = await _factory.LoginAsync("ben");
        var admin = await _factory.LoginAsync("admin");
        var item = await LogAsync(asha, 3, "2037-10-01", 30);

        Assert.Equal(HttpStatusCode.Forbidden, (await ben.DeleteAsync($"/api/workitems/{item.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await admin.DeleteAsync($"/api/workitems/{item.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await asha.DeleteAsync($"/api/workitems/{item.Id}")).StatusCode);
    }

    [Fact]
    public async Task DeletingAnIssue_RemovesItsWorkItems()
    {
        var client = await _factory.LoginAsync("asha");
        var issue = await client.CreateIssueAsync("has time");
        await LogAsync(client, issue.Id, "2038-11-01", 20);
        await client.DeleteAsync($"/api/issues/{issue.Id}");
        Assert.Empty(await ListAsync(client, "?from=2038-11-01&to=2038-11-01"));
    }
}
