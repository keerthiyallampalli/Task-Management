using System.Net;
using TaskFlow.Core.Dtos;
using TaskFlow.Core.Enums;
using TaskFlow.Tests.Infrastructure;
using static TaskFlow.Tests.Infrastructure.ApiHelpers;

namespace TaskFlow.Tests;

/// <summary>What each role can and cannot do with projects, sprints and issues.</summary>
public class RoleAccessTests : IClassFixture<ApiFactory>
{
    private readonly ApiFactory _factory;
    private static int _counter;
    public RoleAccessTests(ApiFactory factory) => _factory = factory;

    private static async Task<ProjectDto> NewProjectAsync(HttpClient client)
    {
        var n = Interlocked.Increment(ref _counter);
        var res = await client.PostJsonAsync("/api/projects", new { key = "RA" + n, name = "Role project " + n });
        res.EnsureSuccessStatusCode();
        return await res.ReadAsync<ProjectDto>();
    }

    private static object NewSprint(string name = "S", string start = "2031-01-01", string end = "2031-01-14") => new { name, startDate = start, endDate = end };

    // ---------- Developer ----------

    [Fact]
    public async Task Developer_WorksOnIssues_ButCannotCreateProjectsOrManageSprintsAndMembers()
    {
        var chen = await _factory.LoginAsync("chen"); // Developer and a member of ATHENA

        var issue = await chen.CreateIssueAsync("developer's issue", assigneeId: Chen, sprintId: ActiveSprint);
        Assert.Equal(HttpStatusCode.NoContent, (await chen.PatchJsonAsync($"/api/issues/{issue.Id}/state", new { state = "InProgress" })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await chen.PostJsonAsync("/api/workitems", new { issueId = issue.Id, workDate = "2031-02-01", durationMinutes = 30, workType = "Development" })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await chen.PostJsonAsync($"/api/issues/{issue.Id}/comments", new { body = "on it" })).StatusCode);

        Assert.Equal(HttpStatusCode.Forbidden, (await chen.PostJsonAsync("/api/projects", new { key = "DEVP", name = "Not allowed" })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await chen.PostJsonAsync($"/api/boards/{AthenaBoard}/sprints", NewSprint())).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await chen.PostAsync($"/api/sprints/{PlannedSprint}/start", null)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await chen.PostAsync($"/api/sprints/{ActiveSprint}/complete", null)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await chen.PostAsync($"/api/projects/{AthenaProject}/members/{Ben}", null)).StatusCode);
    }

    [Fact]
    public async Task Developer_OnlySeesProjectsTheyBelongTo()
    {
        var (dev, _) = await _factory.RegisterAsync("lonely_dev");
        Assert.Empty(await (await dev.GetAsync("/api/projects")).ReadAsync<List<ProjectDto>>());
        Assert.Equal(0, (await dev.ListIssuesAsync()).Total);
        Assert.Equal(HttpStatusCode.Forbidden, (await dev.GetAsync("/api/issues/3")).StatusCode);
    }

    // ---------- Manager ----------

    [Fact]
    public async Task Manager_CreatesProjects_AndManagesTheirOwnProjectAndSprints()
    {
        var ben = await _factory.LoginAsync("ben");
        var project = await NewProjectAsync(ben);
        var board = project.BoardId!.Value;

        var (_, teammate) = await _factory.RegisterAsync("ben_teammate");
        Assert.Equal(HttpStatusCode.NoContent, (await ben.PostAsync($"/api/projects/{project.Id}/members/{teammate.Id}", null)).StatusCode);

        var sprint = await (await ben.PostJsonAsync($"/api/boards/{board}/sprints", NewSprint())).ReadAsync<SprintDto>();
        Assert.Equal(HttpStatusCode.NoContent, (await ben.PostAsync($"/api/sprints/{sprint.Id}/start", null)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await ben.PostAsync($"/api/sprints/{sprint.Id}/complete", null)).StatusCode);
    }

    [Fact]
    public async Task Manager_CannotManageMembersOfProjectsTheyDoNotOwn_OrSeeProjectsTheyAreNotIn()
    {
        var ben = await _factory.LoginAsync("ben");   // Manager, member of ATHENA but not its owner
        var asha = await _factory.LoginAsync("asha");
        var ashasProject = await NewProjectAsync(asha);

        Assert.Equal(HttpStatusCode.Forbidden, (await ben.PostAsync($"/api/projects/{AthenaProject}/members/{Chen}", null)).StatusCode);
        Assert.DoesNotContain(await (await ben.GetAsync("/api/projects")).ReadAsync<List<ProjectDto>>(), p => p.Id == ashasProject.Id);
        Assert.Equal(HttpStatusCode.Forbidden, (await ben.PostJsonAsync($"/api/boards/{ashasProject.BoardId}/sprints", NewSprint())).StatusCode); // not a member
    }

    [Fact]
    public async Task Manager_CanRunSprintsInProjectsTheyAreAMemberOf()
    {
        var ben = await _factory.LoginAsync("ben"); // member of ATHENA
        var res = await ben.PostJsonAsync($"/api/boards/{AthenaBoard}/sprints", NewSprint("Manager sprint"));
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
    }

    // ---------- Owner ----------

    [Fact]
    public async Task Owner_SeesEveryProject_AndCanManageThemWithoutBeingAMember()
    {
        var ben = await _factory.LoginAsync("ben");
        var asha = await _factory.LoginAsync("asha"); // Owner role
        var bensProject = await NewProjectAsync(ben);
        var issue = await ben.PostJsonAsync("/api/issues", NewIssue("ben's issue", projectId: bensProject.Id));
        var issueDto = await issue.ReadAsync<IssueDetailDto>();

        Assert.Contains(await (await asha.GetAsync("/api/projects")).ReadAsync<List<ProjectDto>>(), p => p.Id == bensProject.Id);
        Assert.Equal(HttpStatusCode.OK, (await asha.GetAsync($"/api/issues/{issueDto.Id}")).StatusCode);
        Assert.Contains((await asha.ListIssuesAsync($"?projectId={bensProject.Id}")).Items, i => i.Id == issueDto.Id);

        var sprint = await (await asha.PostJsonAsync($"/api/boards/{bensProject.BoardId}/sprints", NewSprint("Owner sprint"))).ReadAsync<SprintDto>();
        Assert.Equal(HttpStatusCode.OK, (await asha.GetAsync($"/api/sprints/{sprint.Id}/board")).StatusCode);

        var (_, newcomer) = await _factory.RegisterAsync("added_by_owner");
        Assert.Equal(HttpStatusCode.NoContent, (await asha.PostAsync($"/api/projects/{bensProject.Id}/members/{newcomer.Id}", null)).StatusCode);
    }

    // ---------- Admin ----------

    [Fact]
    public async Task Admin_CanDoEverythingOnProjects()
    {
        var admin = await _factory.LoginAsync("admin");
        var ben = await _factory.LoginAsync("ben");
        var bensProject = await NewProjectAsync(ben);

        Assert.Contains(await (await admin.GetAsync("/api/projects")).ReadAsync<List<ProjectDto>>(), p => p.Id == bensProject.Id);
        Assert.Equal(HttpStatusCode.OK, (await admin.PostJsonAsync($"/api/boards/{bensProject.BoardId}/sprints", NewSprint("Admin sprint"))).StatusCode);
        Assert.Equal(HttpStatusCode.Created, (await admin.PostJsonAsync("/api/projects", new { key = "ADMP", name = "Admin project" })).StatusCode);
    }

    // ---------- HR ----------

    [Fact]
    public async Task Hr_HasNoAccessToProjectData()
    {
        var hr = await _factory.LoginAsync("hr");

        Assert.Empty(await (await hr.GetAsync("/api/projects")).ReadAsync<List<ProjectDto>>());
        Assert.Equal(0, (await hr.ListIssuesAsync()).Total);
        Assert.Equal(HttpStatusCode.Forbidden, (await hr.GetAsync("/api/issues/3")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await hr.PostJsonAsync("/api/issues", NewIssue("hr issue"))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await hr.GetAsync($"/api/sprints/{ActiveSprint}/board")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await hr.GetAsync($"/api/projects/{AthenaProject}/members")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await hr.PostJsonAsync("/api/projects", new { key = "HRP", name = "HR project" })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await hr.PostJsonAsync("/api/workitems", new { issueId = 3, workDate = "2031-03-01", durationMinutes = 10, workType = "Meeting" })).StatusCode);
        var times = await (await hr.GetAsync("/api/workitems?from=2031-03-01&to=2031-03-07")).ReadAsync<List<WorkItemDto>>();
        Assert.Empty(times);
    }

    [Fact]
    public async Task Hr_CannotBeAddedToAProject()
    {
        var admin = await _factory.LoginAsync("admin");
        var res = await admin.PostAsync($"/api/projects/{AthenaProject}/members/{Hr}", null);
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    // ---------- seeded accounts match the documented roles ----------

    [Theory]
    [InlineData("admin", "Admin")]
    [InlineData("asha", "Owner")]
    [InlineData("ben", "Manager")]
    [InlineData("chen", "Developer")]
    [InlineData("hr", "Hr")]
    public async Task SeededAccounts_HaveTheirDocumentedRoles(string username, string role)
    {
        var client = await _factory.LoginAsync(username);
        var me = await (await client.GetAsync("/api/auth/me")).ReadAsync<UserDto>();
        Assert.Equal(role, me.Role);
    }
}
