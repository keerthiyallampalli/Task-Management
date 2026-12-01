using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using TaskFlow.Core.Dtos;
using TaskFlow.Core.Enums;
using TaskFlow.Infrastructure.Data;

namespace TaskFlow.Tests.Infrastructure;

public static class ApiHelpers
{
    public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter() }
    };

    // Seeded users (see DbSeeder): admin=1 (Admin), asha=2 (Owner), ben=3 (Manager), chen=4 (Developer), hr=5 (Hr).
    // Project ATHENA=1, board=1, sprints: 1 completed, 2 active, 3 planned. Issues 1..10.
    public const int Admin = 1, Asha = 2, Ben = 3, Chen = 4, Hr = 5;
    public const int AthenaProject = 1, ActiveSprint = 2, PlannedSprint = 3, AthenaBoard = 1;

    public const string TemporaryPassword = "Temp-Pass-1";
    public const string ChosenPassword = "secret123";

    public static async Task<HttpClient> LoginAsync(this ApiFactory factory, string username)
    {
        var client = factory.CreateClient();
        var res = await client.PostAsJsonAsync("/api/auth/login", new { emailOrUsername = username, password = DbSeeder.DemoPassword }, Json);
        res.EnsureSuccessStatusCode();
        var auth = await res.ReadAsync<AuthResponse>();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", auth.Token);
        return client;
    }

    /// <summary>
    /// Has HR create a brand-new account with the given role (not a member of any project), signs in with the
    /// temporary password and chooses a real one, like a new colleague would. Returns a ready-to-use client.
    /// </summary>
    public static async Task<(HttpClient Client, UserDto User)> RegisterAsync(this ApiFactory factory, string username, UserRole role = UserRole.Developer)
    {
        var hr = await factory.LoginAsync("hr");
        var create = await hr.PostJsonAsync("/api/users",
            new { email = $"{username}@test.local", username, fullName = $"User {username}", role, temporaryPassword = TemporaryPassword });
        create.EnsureSuccessStatusCode();

        var client = factory.CreateClient();
        var login = await client.PostJsonAsync("/api/auth/login", new { emailOrUsername = username, password = TemporaryPassword });
        login.EnsureSuccessStatusCode();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", (await login.ReadAsync<AuthResponse>()).Token);

        var change = await client.PostJsonAsync("/api/auth/change-password", new { currentPassword = TemporaryPassword, newPassword = ChosenPassword });
        change.EnsureSuccessStatusCode();
        var auth = await change.ReadAsync<AuthResponse>();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", auth.Token);
        return (client, auth.User);
    }

    public static async Task<T> ReadAsync<T>(this HttpResponseMessage response)
    {
        var value = await response.Content.ReadFromJsonAsync<T>(Json);
        return value ?? throw new InvalidOperationException("Empty response body.");
    }

    public static Task<HttpResponseMessage> PostJsonAsync(this HttpClient c, string url, object body) => c.PostAsJsonAsync(url, body, Json);
    public static Task<HttpResponseMessage> PutJsonAsync(this HttpClient c, string url, object body) => c.PutAsJsonAsync(url, body, Json);
    public static Task<HttpResponseMessage> PatchJsonAsync(this HttpClient c, string url, object body) =>
        c.PatchAsync(url, JsonContent.Create(body, options: Json));

    public static object NewIssue(string title = "A test issue", int projectId = AthenaProject, int? assigneeId = null, int? sprintId = null,
        string type = "Task", string priority = "Normal") =>
        new { projectId, title, type, priority, assigneeId, sprintId };

    public static async Task<IssueDetailDto> CreateIssueAsync(this HttpClient c, string title = "A test issue", int? assigneeId = null, int? sprintId = null)
    {
        var res = await c.PostJsonAsync("/api/issues", NewIssue(title, assigneeId: assigneeId, sprintId: sprintId));
        res.EnsureSuccessStatusCode();
        return await res.ReadAsync<IssueDetailDto>();
    }

    public static async Task<PagedResult<IssueListItemDto>> ListIssuesAsync(this HttpClient c, string query = "")
    {
        var res = await c.GetAsync("/api/issues" + query);
        res.EnsureSuccessStatusCode();
        return await res.ReadAsync<PagedResult<IssueListItemDto>>();
    }
}
