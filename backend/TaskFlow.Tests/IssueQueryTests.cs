using System.Net;
using TaskFlow.Core.Dtos;
using TaskFlow.Core.Enums;
using TaskFlow.Tests.Infrastructure;
using static TaskFlow.Tests.Infrastructure.ApiHelpers;

namespace TaskFlow.Tests;

/// <summary>Read-only tests over the seeded demo data (10 issues in ATHENA), so counts are stable.</summary>
public class IssueQueryTests : IClassFixture<ApiFactory>
{
    private readonly ApiFactory _factory;
    public IssueQueryTests(ApiFactory factory) => _factory = factory;

    private static string[] Keys(PagedResult<IssueListItemDto> r) => r.Items.Select(i => i.Key).OrderBy(k => k).ToArray();

    [Fact]
    public async Task List_All_ReturnsSeededIssuesWithProjectKeys()
    {
        var client = await _factory.LoginAsync("asha");
        var result = await client.ListIssuesAsync();
        Assert.Equal(10, result.Total);
        Assert.All(result.Items, i => Assert.StartsWith("ATHENA-", i.Key));
        Assert.Equal(1, result.Page);
    }

    [Fact]
    public async Task List_AssigneeMe_ReturnsOnlyMyIssues()
    {
        var client = await _factory.LoginAsync("asha"); // seeded: issues 1, 5, 9
        var result = await client.ListIssuesAsync("?assignee=me");
        Assert.Equal(new[] { "ATHENA-1", "ATHENA-5", "ATHENA-9" }, Keys(result));
    }

    [Fact]
    public async Task List_AssigneeByUserId_AndNone()
    {
        var client = await _factory.LoginAsync("asha");
        Assert.Equal(3, (await client.ListIssuesAsync($"?assignee={Ben}")).Total); // 2, 6, 10
        Assert.Equal(0, (await client.ListIssuesAsync("?assignee=none")).Total);
    }

    [Fact]
    public async Task List_ReporterMe_ReturnsIssuesIReported()
    {
        var admin = await _factory.LoginAsync("admin");
        var asha = await _factory.LoginAsync("asha");
        Assert.Equal(10, (await admin.ListIssuesAsync("?reporter=me")).Total);
        Assert.Equal(0, (await asha.ListIssuesAsync("?reporter=me")).Total);
    }

    [Fact]
    public async Task List_FilterByState()
    {
        var client = await _factory.LoginAsync("asha");
        var result = await client.ListIssuesAsync("?state=InProgress");
        Assert.Equal(new[] { "ATHENA-3", "ATHENA-5" }, Keys(result));
        Assert.All(result.Items, i => Assert.Equal(IssueState.InProgress, i.State));
    }

    [Fact]
    public async Task List_FilterBySprint()
    {
        var client = await _factory.LoginAsync("asha");
        var result = await client.ListIssuesAsync($"?sprintId={PlannedSprint}");
        Assert.Equal(new[] { "ATHENA-10" }, Keys(result));
    }

    [Fact]
    public async Task List_SearchByTitleText_IsCaseInsensitive()
    {
        var client = await _factory.LoginAsync("asha");
        Assert.Equal(new[] { "ATHENA-3" }, Keys(await client.ListIssuesAsync("?q=login")));
    }

    [Fact]
    public async Task List_SearchByIssueKey()
    {
        var client = await _factory.LoginAsync("asha");
        Assert.Equal(new[] { "ATHENA-4" }, Keys(await client.ListIssuesAsync("?q=ATHENA-4")));
        // "ATHENA-1" matches both ATHENA-1 and ATHENA-10
        Assert.Equal(new[] { "ATHENA-1", "ATHENA-10" }, Keys(await client.ListIssuesAsync("?q=ATHENA-1")));
    }

    [Fact]
    public async Task List_Search_NoMatch_ReturnsEmpty()
    {
        var client = await _factory.LoginAsync("asha");
        var result = await client.ListIssuesAsync("?q=zzzz-no-such-thing");
        Assert.Equal(0, result.Total);
        Assert.Empty(result.Items);
    }

    [Fact]
    public async Task List_Paging_ReturnsRequestedSlice()
    {
        var client = await _factory.LoginAsync("asha");
        var page2 = await client.ListIssuesAsync("?pageSize=3&page=2");
        Assert.Equal(10, page2.Total);
        Assert.Equal(3, page2.Items.Count);
        Assert.Equal(2, page2.Page);

        var last = await client.ListIssuesAsync("?pageSize=3&page=4");
        Assert.Single(last.Items);

        var beyond = await client.ListIssuesAsync("?pageSize=3&page=99");
        Assert.Empty(beyond.Items);
        Assert.Equal(10, beyond.Total);
    }

    [Fact]
    public async Task List_PagesDoNotOverlap()
    {
        var client = await _factory.LoginAsync("asha");
        var p1 = await client.ListIssuesAsync("?pageSize=5&page=1&sort=created");
        var p2 = await client.ListIssuesAsync("?pageSize=5&page=2&sort=created");
        Assert.Empty(p1.Items.Select(i => i.Id).Intersect(p2.Items.Select(i => i.Id)));
        Assert.Equal(10, p1.Items.Count + p2.Items.Count);
    }

    [Fact]
    public async Task List_PageSizeAndPageAreClamped()
    {
        var client = await _factory.LoginAsync("asha");
        var result = await client.ListIssuesAsync("?pageSize=100000&page=-5");
        Assert.Equal(100, result.PageSize);
        Assert.Equal(1, result.Page);
    }

    [Fact]
    public async Task List_SortByPriority_PutsCriticalFirst()
    {
        var client = await _factory.LoginAsync("asha");
        var result = await client.ListIssuesAsync("?sort=priority");
        Assert.Equal(IssuePriority.Critical, result.Items[0].Priority);
        Assert.Equal("ATHENA-4", result.Items[0].Key);
    }

    [Fact]
    public async Task List_SortByPriority_IsByRankNotAlphabetical()
    {
        var client = await _factory.LoginAsync("asha");
        var ranks = (await client.ListIssuesAsync("?sort=priority")).Items
            .Select(i => i.Priority switch { IssuePriority.Critical => 3, IssuePriority.Major => 2, IssuePriority.Normal => 1, _ => 0 })
            .ToList();
        Assert.Equal(ranks.OrderByDescending(r => r), ranks); // never ascends: Critical, Major, Normal, Minor
        Assert.Contains(3, ranks);
        Assert.Contains(0, ranks);
    }

    [Fact]
    public async Task List_SortByState_FollowsWorkflowOrder()
    {
        var client = await _factory.LoginAsync("asha");
        var ranks = (await client.ListIssuesAsync("?sort=state")).Items
            .Select(i => (int)i.State) // enum order: Open, InProgress, ReadyForBuild, Resolved, Closed, Impeded
            .ToList();
        Assert.Equal(ranks.OrderBy(r => r), ranks);
    }

    [Theory]
    [InlineData("%")]
    [InlineData("_")]
    [InlineData("\\")]
    public async Task List_Search_TreatsWildcardsAsLiteralText(string term)
    {
        var client = await _factory.LoginAsync("asha");
        var result = await client.ListIssuesAsync($"?q={Uri.EscapeDataString(term)}");
        Assert.Equal(0, result.Total); // no seeded title contains these characters
    }

    [Fact]
    public async Task List_StarredAndCommentedByMe_StartEmpty()
    {
        var client = await _factory.LoginAsync("asha");
        Assert.Equal(0, (await client.ListIssuesAsync("?starred=true")).Total);
        Assert.Equal(0, (await client.ListIssuesAsync("?commentedByMe=true")).Total);
    }

    [Fact]
    public async Task List_AsNonMember_ReturnsNothing()
    {
        var (outsider, _) = await _factory.RegisterAsync("outsider_q1");
        Assert.Equal(0, (await outsider.ListIssuesAsync()).Total);
    }

    [Fact]
    public async Task List_AsAdmin_SeesEverything()
    {
        var admin = await _factory.LoginAsync("admin");
        Assert.Equal(10, (await admin.ListIssuesAsync()).Total);
    }

    [Fact]
    public async Task Get_ReturnsFullDetail()
    {
        var client = await _factory.LoginAsync("asha");
        var issue = await (await client.GetAsync("/api/issues/3")).ReadAsync<IssueDetailDto>();
        Assert.Equal("ATHENA-3", issue.Key);
        Assert.Equal("Login page", issue.Title);
        Assert.Equal("Admin User", issue.ReporterName);
        Assert.Equal(IssueState.InProgress, issue.State);
        Assert.Equal(0, issue.SpentMinutes);
    }

    [Fact]
    public async Task Get_Unknown_Returns404()
    {
        var client = await _factory.LoginAsync("asha");
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync("/api/issues/99999")).StatusCode);
    }

    [Fact]
    public async Task Get_AsNonMember_Returns403()
    {
        var (outsider, _) = await _factory.RegisterAsync("outsider_q2");
        Assert.Equal(HttpStatusCode.Forbidden, (await outsider.GetAsync("/api/issues/3")).StatusCode);
    }
}
