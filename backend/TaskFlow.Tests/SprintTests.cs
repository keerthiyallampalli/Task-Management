using System.Net;
using TaskFlow.Core.Dtos;
using TaskFlow.Core.Enums;
using TaskFlow.Tests.Infrastructure;
using static TaskFlow.Tests.Infrastructure.ApiHelpers;

namespace TaskFlow.Tests;

public class SprintTests : IClassFixture<ApiFactory>
{
    private readonly ApiFactory _factory;
    private static int _projectCounter;
    public SprintTests(ApiFactory factory) => _factory = factory;

    /// <summary>Creates an isolated project (own board) so lifecycle tests never touch the seeded sprints.</summary>
    private static async Task<ProjectDto> NewProjectAsync(HttpClient client)
    {
        var n = Interlocked.Increment(ref _projectCounter);
        var key = "SP" + n;
        return await (await client.PostJsonAsync("/api/projects", new { key, name = $"Sprint project {n}" })).ReadAsync<ProjectDto>();
    }

    private static async Task<SprintDto> NewSprintAsync(HttpClient client, ProjectDto p, string name, string start, string end) =>
        await (await client.PostJsonAsync($"/api/boards/{p.BoardId}/sprints", new { name, startDate = start, endDate = end })).ReadAsync<SprintDto>();

    private static async Task<IssueDetailDto> NewIssueInAsync(HttpClient client, ProjectDto p, SprintDto sprint, string title) =>
        await (await client.PostJsonAsync("/api/issues", NewIssue(title, projectId: p.Id, sprintId: sprint.Id))).ReadAsync<IssueDetailDto>();

    // ---------- board ----------

    [Fact]
    public async Task Board_ReturnsSprintCardsAndMembers()
    {
        var client = await _factory.LoginAsync("asha");
        var board = await (await client.GetAsync($"/api/sprints/{ActiveSprint}/board")).ReadAsync<BoardDto>();

        Assert.Equal("Sprint 2", board.Sprint.Name);
        Assert.Equal(SprintStatus.Active, board.Sprint.Status);
        Assert.Equal("ATHENA", board.ProjectKey);
        Assert.Equal(7, board.Cards.Count); // seeded issues 3..9
        Assert.All(board.Cards, c => Assert.Equal(ActiveSprint, c.SprintId));
        Assert.Equal(4, board.Members.Count);
    }

    [Fact]
    public async Task Board_CardsAreOrderedByPriorityRank_ThenNumber()
    {
        var client = await _factory.LoginAsync("asha");
        var cards = (await (await client.GetAsync($"/api/sprints/{ActiveSprint}/board")).ReadAsync<BoardDto>()).Cards;
        var ranks = cards.Select(c => c.Priority switch { IssuePriority.Critical => 3, IssuePriority.Major => 2, IssuePriority.Normal => 1, _ => 0 }).ToList();

        Assert.Equal(ranks.OrderByDescending(r => r), ranks);
        Assert.Equal("ATHENA-4", cards[0].Key); // the only Critical card
    }

    [Fact]
    public async Task Board_UnknownSprint404_NonMember403()
    {
        var client = await _factory.LoginAsync("asha");
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync("/api/sprints/99999/board")).StatusCode);

        var (outsider, _) = await _factory.RegisterAsync("outsider_s1");
        Assert.Equal(HttpStatusCode.Forbidden, (await outsider.GetAsync($"/api/sprints/{ActiveSprint}/board")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await outsider.GetAsync($"/api/sprints/{ActiveSprint}/burndown")).StatusCode);
    }

    // ---------- burndown ----------

    [Fact]
    public async Task Burndown_HasOnePointPerDay_WithIdealLineFromTotalToZero()
    {
        var client = await _factory.LoginAsync("asha");
        var sprint = (await (await client.GetAsync($"/api/projects/{AthenaProject}/sprints")).ReadAsync<List<SprintDto>>()).First(s => s.Id == ActiveSprint);
        var bd = await (await client.GetAsync($"/api/sprints/{ActiveSprint}/burndown")).ReadAsync<BurndownDto>();

        Assert.Equal(7, bd.Total);
        Assert.Equal(1, bd.Done); // seeded issue 8 is Resolved
        Assert.Equal((sprint.EndDate.Date - sprint.StartDate.Date).Days + 1, bd.Points.Count);
        Assert.Equal(7, bd.Points.First().Ideal);
        Assert.Equal(0, bd.Points.Last().Ideal);
    }

    [Fact]
    public async Task Burndown_FutureDaysHaveNoActualValue_PastDaysNeverExceedTotal()
    {
        var client = await _factory.LoginAsync("asha");
        var bd = await (await client.GetAsync($"/api/sprints/{ActiveSprint}/burndown")).ReadAsync<BurndownDto>();
        var today = DateTime.UtcNow.Date;

        Assert.All(bd.Points.Where(p => p.Date > today), p => Assert.Null(p.Remaining));
        Assert.All(bd.Points.Where(p => p.Date <= today), p => Assert.InRange(p.Remaining!.Value, 0, bd.Total));
    }

    [Fact]
    public async Task Burndown_EmptySprint_HasZeroTotals()
    {
        var client = await _factory.LoginAsync("asha");
        var p = await NewProjectAsync(client);
        var s = await NewSprintAsync(client, p, "Empty", "2030-01-01", "2030-01-14");
        var bd = await (await client.GetAsync($"/api/sprints/{s.Id}/burndown")).ReadAsync<BurndownDto>();
        Assert.Equal(0, bd.Total);
        Assert.Equal(0, bd.Done);
    }

    // ---------- create ----------

    [Fact]
    public async Task CreateSprint_StartsAsPlanned()
    {
        var client = await _factory.LoginAsync("asha");
        var p = await NewProjectAsync(client);
        var res = await client.PostJsonAsync($"/api/boards/{p.BoardId}/sprints", new { name = "  S1  ", startDate = "2030-02-01", endDate = "2030-02-14" });
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        var sprint = await res.ReadAsync<SprintDto>();
        Assert.Equal("S1", sprint.Name);
        Assert.Equal(SprintStatus.Planned, sprint.Status);
    }

    [Fact]
    public async Task CreateSprint_EndBeforeStart_Returns400()
    {
        var client = await _factory.LoginAsync("asha");
        var p = await NewProjectAsync(client);
        var res = await client.PostJsonAsync($"/api/boards/{p.BoardId}/sprints", new { name = "Bad", startDate = "2030-02-14", endDate = "2030-02-01" });
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task CreateSprint_SameDayIsAllowed_BlankNameRejected()
    {
        var client = await _factory.LoginAsync("asha");
        var p = await NewProjectAsync(client);
        Assert.Equal(HttpStatusCode.OK, (await client.PostJsonAsync($"/api/boards/{p.BoardId}/sprints", new { name = "One day", startDate = "2030-02-01", endDate = "2030-02-01" })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostJsonAsync($"/api/boards/{p.BoardId}/sprints", new { name = "", startDate = "2030-02-01", endDate = "2030-02-02" })).StatusCode);
    }

    [Fact]
    public async Task CreateSprint_UnknownBoard404_NonMember403()
    {
        var client = await _factory.LoginAsync("asha");
        Assert.Equal(HttpStatusCode.NotFound, (await client.PostJsonAsync("/api/boards/99999/sprints", new { name = "x", startDate = "2030-01-01", endDate = "2030-01-02" })).StatusCode);

        var (outsider, _) = await _factory.RegisterAsync("outsider_s2");
        Assert.Equal(HttpStatusCode.Forbidden, (await outsider.PostJsonAsync($"/api/boards/{AthenaBoard}/sprints", new { name = "x", startDate = "2030-01-01", endDate = "2030-01-02" })).StatusCode);
    }

    // ---------- start ----------

    [Fact]
    public async Task Start_WhenAnotherSprintIsActive_Returns409()
    {
        var client = await _factory.LoginAsync("asha");
        var res = await client.PostAsync($"/api/sprints/{PlannedSprint}/start", null); // seeded Sprint 2 is active
        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
    }

    [Fact]
    public async Task Start_PlannedSprint_BecomesActive_AndCannotBeStartedTwice()
    {
        var client = await _factory.LoginAsync("asha");
        var p = await NewProjectAsync(client);
        var s = await NewSprintAsync(client, p, "S1", "2030-03-01", "2030-03-14");

        Assert.Equal(HttpStatusCode.NoContent, (await client.PostAsync($"/api/sprints/{s.Id}/start", null)).StatusCode);
        var sprints = await (await client.GetAsync($"/api/projects/{p.Id}/sprints")).ReadAsync<List<SprintDto>>();
        Assert.Equal(SprintStatus.Active, sprints.Single().Status);

        Assert.Equal(HttpStatusCode.Conflict, (await client.PostAsync($"/api/sprints/{s.Id}/start", null)).StatusCode);
    }

    [Fact]
    public async Task Start_NonMember403_Unknown404()
    {
        var (outsider, _) = await _factory.RegisterAsync("outsider_s3");
        Assert.Equal(HttpStatusCode.Forbidden, (await outsider.PostAsync($"/api/sprints/{PlannedSprint}/start", null)).StatusCode);
        var client = await _factory.LoginAsync("asha");
        Assert.Equal(HttpStatusCode.NotFound, (await client.PostAsync("/api/sprints/99999/start", null)).StatusCode);
    }

    // ---------- complete ----------

    [Fact]
    public async Task Complete_PlannedSprint_Returns409()
    {
        var client = await _factory.LoginAsync("asha");
        var p = await NewProjectAsync(client);
        var s = await NewSprintAsync(client, p, "S1", "2030-04-01", "2030-04-14");
        Assert.Equal(HttpStatusCode.Conflict, (await client.PostAsync($"/api/sprints/{s.Id}/complete", null)).StatusCode);
    }

    [Fact]
    public async Task Complete_MovesUnfinishedIssuesToNextSprint_KeepsFinishedOnes()
    {
        var client = await _factory.LoginAsync("asha");
        var p = await NewProjectAsync(client);
        var a = await NewSprintAsync(client, p, "A", "2030-05-01", "2030-05-14");
        var b = await NewSprintAsync(client, p, "B", "2030-05-15", "2030-05-28");

        var open = await NewIssueInAsync(client, p, a, "unfinished open");
        var inProgress = await NewIssueInAsync(client, p, a, "unfinished in progress");
        var resolved = await NewIssueInAsync(client, p, a, "resolved");
        var closed = await NewIssueInAsync(client, p, a, "closed");
        await client.PatchJsonAsync($"/api/issues/{inProgress.Id}/state", new { state = "InProgress" });
        await client.PatchJsonAsync($"/api/issues/{resolved.Id}/state", new { state = "Resolved" });
        await client.PatchJsonAsync($"/api/issues/{closed.Id}/state", new { state = "Closed" });

        await client.PostAsync($"/api/sprints/{a.Id}/start", null);
        var res = await client.PostAsync($"/api/sprints/{a.Id}/complete", null);
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        var result = await res.ReadAsync<CompleteSprintResult>();

        Assert.Equal(2, result.MovedCount);
        Assert.Equal(b.Id, result.MovedToSprintId);
        Assert.Equal("B", result.MovedToSprintName);

        Assert.Equal(b.Id, (await (await client.GetAsync($"/api/issues/{open.Id}")).ReadAsync<IssueDetailDto>()).SprintId);
        Assert.Equal(b.Id, (await (await client.GetAsync($"/api/issues/{inProgress.Id}")).ReadAsync<IssueDetailDto>()).SprintId);
        Assert.Equal(a.Id, (await (await client.GetAsync($"/api/issues/{resolved.Id}")).ReadAsync<IssueDetailDto>()).SprintId);
        Assert.Equal(a.Id, (await (await client.GetAsync($"/api/issues/{closed.Id}")).ReadAsync<IssueDetailDto>()).SprintId);

        var sprints = await (await client.GetAsync($"/api/projects/{p.Id}/sprints")).ReadAsync<List<SprintDto>>();
        Assert.Equal(SprintStatus.Completed, sprints.First(s => s.Id == a.Id).Status);

        // a completed sprint cannot be completed again, and B can now be started
        Assert.Equal(HttpStatusCode.Conflict, (await client.PostAsync($"/api/sprints/{a.Id}/complete", null)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await client.PostAsync($"/api/sprints/{b.Id}/start", null)).StatusCode);
    }

    [Fact]
    public async Task Complete_WithNoNextSprint_SendsUnfinishedIssuesToBacklog()
    {
        var client = await _factory.LoginAsync("asha");
        var p = await NewProjectAsync(client);
        var only = await NewSprintAsync(client, p, "Only", "2030-06-01", "2030-06-14");
        var issue = await NewIssueInAsync(client, p, only, "will go to backlog");

        await client.PostAsync($"/api/sprints/{only.Id}/start", null);
        var result = await (await client.PostAsync($"/api/sprints/{only.Id}/complete", null)).ReadAsync<CompleteSprintResult>();

        Assert.Equal(1, result.MovedCount);
        Assert.Null(result.MovedToSprintId);
        Assert.Null((await (await client.GetAsync($"/api/issues/{issue.Id}")).ReadAsync<IssueDetailDto>()).SprintId);
    }

    [Fact]
    public async Task Complete_IgnoresEarlierSprints_WhenPickingNextSprint()
    {
        var client = await _factory.LoginAsync("asha");
        var p = await NewProjectAsync(client);
        var earlier = await NewSprintAsync(client, p, "Earlier", "2030-07-01", "2030-07-14");
        var current = await NewSprintAsync(client, p, "Current", "2030-07-15", "2030-07-28");
        var issue = await NewIssueInAsync(client, p, current, "stays out of earlier");

        await client.PostAsync($"/api/sprints/{current.Id}/start", null);
        var result = await (await client.PostAsync($"/api/sprints/{current.Id}/complete", null)).ReadAsync<CompleteSprintResult>();

        Assert.Null(result.MovedToSprintId); // "Earlier" started before "Current", so it is not the next sprint
        Assert.Null((await (await client.GetAsync($"/api/issues/{issue.Id}")).ReadAsync<IssueDetailDto>()).SprintId);
        Assert.NotEqual(earlier.Id, result.MovedToSprintId);
    }
}
