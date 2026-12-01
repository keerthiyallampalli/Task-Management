using System.Net;
using TaskFlow.Core.Dtos;
using TaskFlow.Core.Enums;
using TaskFlow.Tests.Infrastructure;
using static TaskFlow.Tests.Infrastructure.ApiHelpers;

namespace TaskFlow.Tests;

public class IssueCommandTests : IClassFixture<ApiFactory>
{
    private readonly ApiFactory _factory;
    public IssueCommandTests(ApiFactory factory) => _factory = factory;

    // ---------- create ----------

    [Fact]
    public async Task Create_SetsDefaults_AndReporterIsCaller()
    {
        var client = await _factory.LoginAsync("asha");
        var issue = await client.CreateIssueAsync("Brand new");

        Assert.Equal(IssueState.Open, issue.State);
        Assert.Equal(Asha, issue.ReporterId);
        Assert.Equal($"ATHENA-{issue.Number}", issue.Key);
        Assert.Null(issue.AssigneeId);
    }

    [Fact]
    public async Task Create_AssignsConsecutiveNumbersPerProject()
    {
        var client = await _factory.LoginAsync("asha");
        var a = await client.CreateIssueAsync("first");
        var b = await client.CreateIssueAsync("second");
        Assert.Equal(a.Number + 1, b.Number);
        Assert.True(a.Number > 10); // seeded issues are 1..10
    }

    [Fact]
    public async Task Create_NumbersAreIndependentPerProject()
    {
        var client = await _factory.LoginAsync("asha");
        var project = await (await client.PostJsonAsync("/api/projects", new { key = "NUM", name = "Numbers" })).ReadAsync<ProjectDto>();
        var res = await client.PostJsonAsync("/api/issues", NewIssue("in new project", projectId: project.Id));
        var issue = await res.ReadAsync<IssueDetailDto>();
        Assert.Equal(1, issue.Number);
        Assert.Equal("NUM-1", issue.Key);
    }

    [Fact]
    public async Task Create_WithAllFields_PersistsThem()
    {
        var client = await _factory.LoginAsync("asha");
        var res = await client.PostJsonAsync("/api/issues", new
        {
            projectId = AthenaProject, title = "  Full issue  ", description = "details", type = "Bug", priority = "Critical",
            assigneeId = Ben, sprintId = ActiveSprint, estimateMinutes = 90, dueDate = "2030-05-17T00:00:00"
        });
        Assert.Equal(HttpStatusCode.Created, res.StatusCode);
        var issue = await res.ReadAsync<IssueDetailDto>();

        Assert.Equal("Full issue", issue.Title); // trimmed
        Assert.Equal(IssueType.Bug, issue.Type);
        Assert.Equal(IssuePriority.Critical, issue.Priority);
        Assert.Equal(Ben, issue.AssigneeId);
        Assert.Equal(ActiveSprint, issue.SprintId);
        Assert.Equal(90, issue.EstimateMinutes);
        Assert.Equal(new DateTime(2030, 5, 17), issue.DueDate);
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    public async Task Create_BlankTitle_Returns400(string title)
    {
        var client = await _factory.LoginAsync("asha");
        var res = await client.PostJsonAsync("/api/issues", NewIssue(title));
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task Create_TitleTooLong_Returns400()
    {
        var client = await _factory.LoginAsync("asha");
        var res = await client.PostJsonAsync("/api/issues", NewIssue(new string('x', 251)));
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task Create_NegativeEstimate_Returns400()
    {
        var client = await _factory.LoginAsync("asha");
        var res = await client.PostJsonAsync("/api/issues", new { projectId = AthenaProject, title = "neg", type = "Task", priority = "Normal", estimateMinutes = -5 });
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task Create_AssigneeNotInProject_Returns400()
    {
        var client = await _factory.LoginAsync("asha");
        var (_, stranger) = await _factory.RegisterAsync("stranger_c1");
        var res = await client.PostJsonAsync("/api/issues", NewIssue("x", assigneeId: stranger.Id));
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task Create_SprintFromAnotherProject_Returns400()
    {
        var client = await _factory.LoginAsync("asha");
        var other = await (await client.PostJsonAsync("/api/projects", new { key = "OTH", name = "Other" })).ReadAsync<ProjectDto>();
        var sprint = await (await client.PostJsonAsync($"/api/boards/{other.BoardId}/sprints",
            new { name = "Other sprint", startDate = "2030-01-01", endDate = "2030-01-14" })).ReadAsync<SprintDto>();

        var res = await client.PostJsonAsync("/api/issues", NewIssue("wrong sprint", sprintId: sprint.Id));
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task Create_AsNonMember_Returns403()
    {
        var (outsider, _) = await _factory.RegisterAsync("outsider_c1");
        var res = await outsider.PostJsonAsync("/api/issues", NewIssue("sneaky"));
        Assert.Equal(HttpStatusCode.Forbidden, res.StatusCode);
    }

    // ---------- update / state / star / delete ----------

    [Fact]
    public async Task Update_ChangesAllEditableFields()
    {
        var client = await _factory.LoginAsync("asha");
        var issue = await client.CreateIssueAsync("to edit");

        var res = await client.PutJsonAsync($"/api/issues/{issue.Id}", new
        {
            title = "edited", description = "new desc", type = "Story", priority = "Major", state = "InProgress",
            assigneeId = Chen, sprintId = ActiveSprint, estimateMinutes = 45, dueDate = (string?)null
        });
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        var updated = await res.ReadAsync<IssueDetailDto>();

        Assert.Equal("edited", updated.Title);
        Assert.Equal("new desc", updated.Description);
        Assert.Equal(IssueType.Story, updated.Type);
        Assert.Equal(IssueState.InProgress, updated.State);
        Assert.Equal(Chen, updated.AssigneeId);
        Assert.Equal(45, updated.EstimateMinutes);
        Assert.True(updated.UpdatedAt >= issue.UpdatedAt);
    }

    [Fact]
    public async Task Update_CanUnassign()
    {
        var client = await _factory.LoginAsync("asha");
        var issue = await client.CreateIssueAsync("assigned", assigneeId: Ben);
        var res = await client.PutJsonAsync($"/api/issues/{issue.Id}", new
        {
            title = issue.Title, type = "Task", priority = "Normal", state = "Open", assigneeId = (int?)null
        });
        Assert.Null((await res.ReadAsync<IssueDetailDto>()).AssigneeId);
    }

    [Fact]
    public async Task Update_UnknownIssue_Returns404_AndNonMember403()
    {
        var client = await _factory.LoginAsync("asha");
        var body = new { title = "t", type = "Task", priority = "Normal", state = "Open" };
        Assert.Equal(HttpStatusCode.NotFound, (await client.PutJsonAsync("/api/issues/99999", body)).StatusCode);

        var (outsider, _) = await _factory.RegisterAsync("outsider_c2");
        Assert.Equal(HttpStatusCode.Forbidden, (await outsider.PutJsonAsync("/api/issues/3", body)).StatusCode);
    }

    [Fact]
    public async Task ChangeState_PersistsNewState()
    {
        var client = await _factory.LoginAsync("asha");
        var issue = await client.CreateIssueAsync("state me");
        var res = await client.PatchJsonAsync($"/api/issues/{issue.Id}/state", new { state = "Resolved" });
        Assert.Equal(HttpStatusCode.NoContent, res.StatusCode);

        var reloaded = await (await client.GetAsync($"/api/issues/{issue.Id}")).ReadAsync<IssueDetailDto>();
        Assert.Equal(IssueState.Resolved, reloaded.State);
    }

    [Fact]
    public async Task ToggleStar_FlipsAndFlipsBack()
    {
        var client = await _factory.LoginAsync("asha");
        var issue = await client.CreateIssueAsync("star me");

        var on = await (await client.PostAsync($"/api/issues/{issue.Id}/star", null)).Content.ReadAsStringAsync();
        Assert.Contains("true", on);
        var off = await (await client.PostAsync($"/api/issues/{issue.Id}/star", null)).Content.ReadAsStringAsync();
        Assert.Contains("false", off);
    }

    [Fact]
    public async Task Delete_RemovesIssue()
    {
        var client = await _factory.LoginAsync("asha");
        var issue = await client.CreateIssueAsync("delete me");
        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync($"/api/issues/{issue.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync($"/api/issues/{issue.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.DeleteAsync($"/api/issues/{issue.Id}")).StatusCode);
    }

    [Fact]
    public async Task Delete_AsNonMember_Returns403()
    {
        var (outsider, _) = await _factory.RegisterAsync("outsider_c3");
        Assert.Equal(HttpStatusCode.Forbidden, (await outsider.DeleteAsync("/api/issues/3")).StatusCode);
    }

    // ---------- board move ----------

    [Fact]
    public async Task BoardMove_ChangesStateAndAssignee()
    {
        var client = await _factory.LoginAsync("asha");
        var issue = await client.CreateIssueAsync("drag me", assigneeId: Ben);

        var res = await client.PatchJsonAsync($"/api/issues/{issue.Id}/board", new { state = "ReadyForBuild", assigneeId = Chen, changeAssignee = true });
        Assert.Equal(HttpStatusCode.NoContent, res.StatusCode);

        var reloaded = await (await client.GetAsync($"/api/issues/{issue.Id}")).ReadAsync<IssueDetailDto>();
        Assert.Equal(IssueState.ReadyForBuild, reloaded.State);
        Assert.Equal(Chen, reloaded.AssigneeId);
    }

    [Fact]
    public async Task BoardMove_WithoutChangeAssignee_KeepsAssignee()
    {
        var client = await _factory.LoginAsync("asha");
        var issue = await client.CreateIssueAsync("keep owner", assigneeId: Ben);
        await client.PatchJsonAsync($"/api/issues/{issue.Id}/board", new { state = "Closed", assigneeId = Chen, changeAssignee = false });

        var reloaded = await (await client.GetAsync($"/api/issues/{issue.Id}")).ReadAsync<IssueDetailDto>();
        Assert.Equal(IssueState.Closed, reloaded.State);
        Assert.Equal(Ben, reloaded.AssigneeId);
    }

    [Fact]
    public async Task BoardMove_ToUncategorizedLane_Unassigns()
    {
        var client = await _factory.LoginAsync("asha");
        var issue = await client.CreateIssueAsync("unassign via board", assigneeId: Ben);
        await client.PatchJsonAsync($"/api/issues/{issue.Id}/board", new { state = "Open", assigneeId = (int?)null, changeAssignee = true });
        var reloaded = await (await client.GetAsync($"/api/issues/{issue.Id}")).ReadAsync<IssueDetailDto>();
        Assert.Null(reloaded.AssigneeId);
    }

    [Fact]
    public async Task BoardMove_InvalidAssignee_Returns400_AndLeavesIssueUntouched()
    {
        var client = await _factory.LoginAsync("asha");
        var issue = await client.CreateIssueAsync("stay put");
        var res = await client.PatchJsonAsync($"/api/issues/{issue.Id}/board", new { state = "Closed", assigneeId = 99999, changeAssignee = true });
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);

        var reloaded = await (await client.GetAsync($"/api/issues/{issue.Id}")).ReadAsync<IssueDetailDto>();
        Assert.Equal(IssueState.Open, reloaded.State);
    }

    // ---------- bulk ----------

    [Fact]
    public async Task BulkAssign_UpdatesAllIssues()
    {
        var client = await _factory.LoginAsync("asha");
        var a = await client.CreateIssueAsync("bulk a");
        var b = await client.CreateIssueAsync("bulk b");

        var res = await client.PostJsonAsync("/api/issues/bulk/assign", new { issueIds = new[] { a.Id, b.Id }, assigneeId = Chen });
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        Assert.Equal(2, (await res.ReadAsync<BulkResult>()).Updated);

        foreach (var id in new[] { a.Id, b.Id })
            Assert.Equal(Chen, (await (await client.GetAsync($"/api/issues/{id}")).ReadAsync<IssueDetailDto>()).AssigneeId);
    }

    [Fact]
    public async Task BulkAssign_UnknownIssue_Returns404_InvalidAssignee400_EmptyList400()
    {
        var client = await _factory.LoginAsync("asha");
        var a = await client.CreateIssueAsync("bulk c");

        Assert.Equal(HttpStatusCode.NotFound, (await client.PostJsonAsync("/api/issues/bulk/assign", new { issueIds = new[] { a.Id, 99999 }, assigneeId = Chen })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostJsonAsync("/api/issues/bulk/assign", new { issueIds = new[] { a.Id }, assigneeId = 99999 })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostJsonAsync("/api/issues/bulk/assign", new { issueIds = Array.Empty<int>(), assigneeId = Chen })).StatusCode);
    }

    [Fact]
    public async Task BulkMoveSprint_MovesIssues_AndRejectsForeignSprint()
    {
        var client = await _factory.LoginAsync("asha");
        var a = await client.CreateIssueAsync("move a", sprintId: ActiveSprint);
        var b = await client.CreateIssueAsync("move b", sprintId: ActiveSprint);

        var ok = await client.PostJsonAsync("/api/issues/bulk/move-sprint", new { issueIds = new[] { a.Id, b.Id }, sprintId = PlannedSprint });
        Assert.Equal(HttpStatusCode.OK, ok.StatusCode);
        Assert.Equal(PlannedSprint, (await (await client.GetAsync($"/api/issues/{a.Id}")).ReadAsync<IssueDetailDto>()).SprintId);

        // moving to "no sprint" (backlog) is allowed
        await client.PostJsonAsync("/api/issues/bulk/move-sprint", new { issueIds = new[] { a.Id }, sprintId = (int?)null });
        Assert.Null((await (await client.GetAsync($"/api/issues/{a.Id}")).ReadAsync<IssueDetailDto>()).SprintId);

        var other = await (await client.PostJsonAsync("/api/projects", new { key = "FRN", name = "Foreign" })).ReadAsync<ProjectDto>();
        var foreign = await (await client.PostJsonAsync($"/api/boards/{other.BoardId}/sprints",
            new { name = "F1", startDate = "2030-01-01", endDate = "2030-01-14" })).ReadAsync<SprintDto>();
        var bad = await client.PostJsonAsync("/api/issues/bulk/move-sprint", new { issueIds = new[] { b.Id }, sprintId = foreign.Id });
        Assert.Equal(HttpStatusCode.BadRequest, bad.StatusCode);
    }

    [Fact]
    public async Task Bulk_AsNonMember_Returns403()
    {
        var (outsider, _) = await _factory.RegisterAsync("outsider_c4");
        var res = await outsider.PostJsonAsync("/api/issues/bulk/assign", new { issueIds = new[] { 3 }, assigneeId = (int?)null });
        Assert.Equal(HttpStatusCode.Forbidden, res.StatusCode);
    }

    // ---------- comments ----------

    [Fact]
    public async Task Comments_AddAndList_InOrder_WithAuthor()
    {
        var asha = await _factory.LoginAsync("asha");
        var ben = await _factory.LoginAsync("ben");
        var issue = await asha.CreateIssueAsync("discuss");

        await asha.PostJsonAsync($"/api/issues/{issue.Id}/comments", new { body = "  first  " });
        await ben.PostJsonAsync($"/api/issues/{issue.Id}/comments", new { body = "second" });

        var list = await (await asha.GetAsync($"/api/issues/{issue.Id}/comments")).ReadAsync<List<CommentDto>>();
        Assert.Equal(new[] { "first", "second" }, list.Select(c => c.Body));
        Assert.Equal(new[] { "Asha Rao", "Ben Carter" }, list.Select(c => c.AuthorName));
    }

    [Fact]
    public async Task Comments_EmptyBody_Returns400_UnknownIssue404()
    {
        var client = await _factory.LoginAsync("asha");
        var issue = await client.CreateIssueAsync("empty comment");
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostJsonAsync($"/api/issues/{issue.Id}/comments", new { body = "" })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostJsonAsync($"/api/issues/{issue.Id}/comments", new { body = "   " })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.PostJsonAsync("/api/issues/99999/comments", new { body = "x" })).StatusCode);
    }

    [Fact]
    public async Task Comments_OnlyAuthorOrAdminCanDelete()
    {
        var asha = await _factory.LoginAsync("asha");
        var ben = await _factory.LoginAsync("ben");
        var admin = await _factory.LoginAsync("admin");
        var issue = await asha.CreateIssueAsync("delete comments");

        var c1 = await (await asha.PostJsonAsync($"/api/issues/{issue.Id}/comments", new { body = "mine" })).ReadAsync<CommentDto>();
        var c2 = await (await asha.PostJsonAsync($"/api/issues/{issue.Id}/comments", new { body = "also mine" })).ReadAsync<CommentDto>();

        Assert.Equal(HttpStatusCode.Forbidden, (await ben.DeleteAsync($"/api/issues/{issue.Id}/comments/{c1.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await asha.DeleteAsync($"/api/issues/{issue.Id}/comments/{c1.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await admin.DeleteAsync($"/api/issues/{issue.Id}/comments/{c2.Id}")).StatusCode);

        var left = await (await asha.GetAsync($"/api/issues/{issue.Id}/comments")).ReadAsync<List<CommentDto>>();
        Assert.Empty(left);
    }

    [Fact]
    public async Task Comments_NonMemberCannotReadOrWrite()
    {
        var (outsider, _) = await _factory.RegisterAsync("outsider_c5");
        Assert.Equal(HttpStatusCode.Forbidden, (await outsider.GetAsync("/api/issues/3/comments")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await outsider.PostJsonAsync("/api/issues/3/comments", new { body = "hi" })).StatusCode);
    }

    [Fact]
    public async Task List_CommentedByMe_ReturnsIssuesIcommentedOn()
    {
        var client = await _factory.LoginAsync("chen");
        var issue = await client.CreateIssueAsync("chen comments here");
        await client.PostJsonAsync($"/api/issues/{issue.Id}/comments", new { body = "hello" });

        var result = await client.ListIssuesAsync("?commentedByMe=true");
        Assert.Contains(result.Items, i => i.Id == issue.Id);

        var ben = await _factory.LoginAsync("ben");
        Assert.DoesNotContain((await ben.ListIssuesAsync("?commentedByMe=true")).Items, i => i.Id == issue.Id);
    }
}
