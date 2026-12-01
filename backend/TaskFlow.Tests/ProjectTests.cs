using System.Net;
using TaskFlow.Core.Dtos;
using TaskFlow.Core.Enums;
using TaskFlow.Tests.Infrastructure;
using static TaskFlow.Tests.Infrastructure.ApiHelpers;

namespace TaskFlow.Tests;

public class ProjectTests : IClassFixture<ApiFactory>
{
    private readonly ApiFactory _factory;
    public ProjectTests(ApiFactory factory) => _factory = factory;

    [Fact]
    public async Task List_ReturnsOnlyProjectsTheUserBelongsTo()
    {
        var (outsider, _) = await _factory.RegisterAsync("outsider1");
        var asha = await _factory.LoginAsync("asha");

        var mine = await (await asha.GetAsync("/api/projects")).ReadAsync<List<ProjectDto>>();
        var theirs = await (await outsider.GetAsync("/api/projects")).ReadAsync<List<ProjectDto>>();

        Assert.Contains(mine, p => p.Key == "ATHENA");
        Assert.Empty(theirs);
    }

    [Fact]
    public async Task Create_UppercasesKey_AddsCreatorAsMember_AndCreatesBoard()
    {
        var (client, _) = await _factory.RegisterAsync("creator1", UserRole.Manager);
        var res = await client.PostJsonAsync("/api/projects", new { key = "abc", name = "Alpha", description = "d" });

        Assert.Equal(HttpStatusCode.Created, res.StatusCode);
        var project = await res.ReadAsync<ProjectDto>();
        Assert.Equal("ABC", project.Key);
        Assert.Equal(1, project.MemberCount);
        Assert.NotNull(project.BoardId);

        var listed = await (await client.GetAsync("/api/projects")).ReadAsync<List<ProjectDto>>();
        Assert.Single(listed);
    }

    [Fact]
    public async Task Create_DuplicateKey_IsCaseInsensitive_Returns409()
    {
        var client = await _factory.LoginAsync("asha");
        var res = await client.PostJsonAsync("/api/projects", new { key = "athena", name = "Dup" });
        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
    }

    [Theory]
    [InlineData("1")]        // too short
    [InlineData("9ABC")]     // must start with a letter
    [InlineData("AB-CD")]    // only letters/digits
    [InlineData("ABCDEFGHIJK")] // 11 chars
    public async Task Create_InvalidKey_Returns400(string key)
    {
        var client = await _factory.LoginAsync("asha");
        var res = await client.PostJsonAsync("/api/projects", new { key, name = "Bad" });
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task Members_AndSprints_AreForbiddenToNonMembers()
    {
        var (outsider, _) = await _factory.RegisterAsync("outsider2");
        Assert.Equal(HttpStatusCode.Forbidden, (await outsider.GetAsync($"/api/projects/{AthenaProject}/members")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await outsider.GetAsync($"/api/projects/{AthenaProject}/sprints")).StatusCode);
    }

    [Fact]
    public async Task Members_ReturnsSeededMembers_SortedByName()
    {
        var client = await _factory.LoginAsync("ben");
        var members = await (await client.GetAsync($"/api/projects/{AthenaProject}/members")).ReadAsync<List<UserSummaryDto>>();
        // other tests in this class may add members, so only require the seeded four
        Assert.True(members.Count >= 4);
        Assert.All(new[] { Admin, Asha, Ben, Chen }, id => Assert.Contains(members, m => m.Id == id));
        Assert.Equal(members.OrderBy(m => m.FullName).Select(m => m.Id), members.Select(m => m.Id));
    }

    [Fact]
    public async Task AddMember_OnlyOwnerOrAdmin()
    {
        var (outsider, outsiderUser) = await _factory.RegisterAsync("outsider3");
        var ben = await _factory.LoginAsync("ben");   // member but not owner
        var admin = await _factory.LoginAsync("admin"); // owner

        Assert.Equal(HttpStatusCode.Forbidden, (await ben.PostAsync($"/api/projects/{AthenaProject}/members/{outsiderUser.Id}", null)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await admin.PostAsync($"/api/projects/{AthenaProject}/members/{outsiderUser.Id}", null)).StatusCode);
        // adding twice is idempotent
        Assert.Equal(HttpStatusCode.NoContent, (await admin.PostAsync($"/api/projects/{AthenaProject}/members/{outsiderUser.Id}", null)).StatusCode);

        // the former outsider can now see the project
        Assert.Equal(HttpStatusCode.OK, (await outsider.GetAsync($"/api/projects/{AthenaProject}/members")).StatusCode);
    }

    [Fact]
    public async Task Sprints_AreOrderedByStartDate()
    {
        var client = await _factory.LoginAsync("asha");
        var sprints = await (await client.GetAsync($"/api/projects/{AthenaProject}/sprints")).ReadAsync<List<SprintDto>>();
        Assert.Equal(3, sprints.Count);
        Assert.Equal(sprints.OrderBy(s => s.StartDate).Select(s => s.Id), sprints.Select(s => s.Id));
    }
}
