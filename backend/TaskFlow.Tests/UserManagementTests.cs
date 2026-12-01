using System.Net;
using System.Net.Http.Headers;
using TaskFlow.Core.Dtos;
using TaskFlow.Core.Enums;
using TaskFlow.Tests.Infrastructure;
using static TaskFlow.Tests.Infrastructure.ApiHelpers;

namespace TaskFlow.Tests;

/// <summary>HR creates accounts with roles, people choose their own password, HR can change roles and reset passwords.</summary>
public class UserManagementTests : IClassFixture<ApiFactory>
{
    private readonly ApiFactory _factory;
    public UserManagementTests(ApiFactory factory) => _factory = factory;

    private static object NewUser(string username, UserRole role = UserRole.Developer, string? email = null, string password = TemporaryPassword) =>
        new { email = email ?? $"{username}@test.local", username, fullName = $"User {username}", role, temporaryPassword = password };

    private static async Task<ManagedUserDto> CreateAsync(HttpClient hr, string username, UserRole role = UserRole.Developer)
    {
        var res = await hr.PostJsonAsync("/api/users", NewUser(username, role));
        res.EnsureSuccessStatusCode();
        return await res.ReadAsync<ManagedUserDto>();
    }

    private static async Task<List<ManagedUserDto>> ManageAsync(HttpClient c) =>
        await (await c.GetAsync("/api/users/manage")).ReadAsync<List<ManagedUserDto>>();

    private async Task<HttpClient> LoginWithAsync(string username, string password)
    {
        var client = _factory.CreateClient();
        var res = await client.PostJsonAsync("/api/auth/login", new { emailOrUsername = username, password });
        res.EnsureSuccessStatusCode();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", (await res.ReadAsync<AuthResponse>()).Token);
        return client;
    }

    // ---------- who can manage accounts ----------

    [Theory]
    [InlineData("hr", HttpStatusCode.OK)]
    [InlineData("admin", HttpStatusCode.OK)]
    [InlineData("asha", HttpStatusCode.Forbidden)]  // Owner
    [InlineData("ben", HttpStatusCode.Forbidden)]   // Manager
    [InlineData("chen", HttpStatusCode.Forbidden)]  // Developer
    public async Task OnlyHrAndAdminCanListAccounts(string user, HttpStatusCode expected)
    {
        var client = await _factory.LoginAsync(user);
        Assert.Equal(expected, (await client.GetAsync("/api/users/manage")).StatusCode);
    }

    [Theory]
    [InlineData("asha")]
    [InlineData("ben")]
    [InlineData("chen")]
    public async Task OthersCannotCreateAccountsChangeRolesOrResetPasswords(string user)
    {
        var client = await _factory.LoginAsync(user);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostJsonAsync("/api/users", NewUser("sneaky_" + user))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PutJsonAsync($"/api/users/{Chen}/role", new { role = "Admin" })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostJsonAsync($"/api/users/{Chen}/reset-password", new { temporaryPassword = "Whatever123" })).StatusCode);
    }

    [Fact]
    public async Task ManageList_ShowsRolesAndPasswordState()
    {
        var hr = await _factory.LoginAsync("hr");
        var users = await ManageAsync(hr);

        Assert.Equal(UserRole.Admin, users.Single(u => u.Username == "admin").Role);
        Assert.Equal(UserRole.Owner, users.Single(u => u.Username == "asha").Role);
        Assert.Equal(UserRole.Manager, users.Single(u => u.Username == "ben").Role);
        Assert.Equal(UserRole.Developer, users.Single(u => u.Username == "chen").Role);
        Assert.Equal(UserRole.Hr, users.Single(u => u.Username == "hr").Role);
        // the seeded demo accounts are ready to use (accounts created by other tests in this class do have to change it)
        Assert.All(users.Where(u => u.Id <= Hr), u => Assert.False(u.MustChangePassword));
    }

    [Fact]
    public async Task PersonPickerList_LeavesHrAccountsOut()
    {
        var client = await _factory.LoginAsync("ben");
        var users = await (await client.GetAsync("/api/users")).ReadAsync<List<UserSummaryDto>>();
        Assert.DoesNotContain(users, u => u.Username == "hr");
        Assert.Contains(users, u => u.Username == "chen");
    }

    // ---------- creating accounts ----------

    [Theory]
    [InlineData(UserRole.Developer)]
    [InlineData(UserRole.Manager)]
    [InlineData(UserRole.Owner)]
    [InlineData(UserRole.Hr)]
    public async Task Hr_CanCreateAccountsWithEachNonAdminRole(UserRole role)
    {
        var hr = await _factory.LoginAsync("hr");
        var user = await CreateAsync(hr, $"made_{role}".ToLowerInvariant(), role);
        Assert.Equal(role, user.Role);
        Assert.True(user.MustChangePassword);
        Assert.Contains(await ManageAsync(hr), u => u.Id == user.Id && u.Role == role);
    }

    [Fact]
    public async Task Hr_CannotCreateAnAdmin_ButAdminCan()
    {
        var hr = await _factory.LoginAsync("hr");
        var admin = await _factory.LoginAsync("admin");
        Assert.Equal(HttpStatusCode.Forbidden, (await hr.PostJsonAsync("/api/users", NewUser("wannabe_admin", UserRole.Admin))).StatusCode);
        Assert.Equal(HttpStatusCode.Created, (await admin.PostJsonAsync("/api/users", NewUser("second_admin", UserRole.Admin))).StatusCode);
    }

    [Fact]
    public async Task Create_NormalisesEmailAndUsername()
    {
        var hr = await _factory.LoginAsync("hr");
        var res = await hr.PostJsonAsync("/api/users", NewUser("MixedCase", email: "Mixed.Case@Test.LOCAL"));
        var user = await res.ReadAsync<ManagedUserDto>();
        Assert.Equal("mixedcase", user.Username);
        Assert.Equal("mixed.case@test.local", user.Email);
    }

    [Fact]
    public async Task Create_DuplicateEmailOrUsername_Returns409()
    {
        var hr = await _factory.LoginAsync("hr");
        await CreateAsync(hr, "dup_one");
        Assert.Equal(HttpStatusCode.Conflict, (await hr.PostJsonAsync("/api/users", NewUser("dup_two", email: "dup_one@test.local"))).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await hr.PostJsonAsync("/api/users", NewUser("DUP_ONE", email: "another@test.local"))).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await hr.PostJsonAsync("/api/users", NewUser("x_asha", email: "asha@taskflow.local"))).StatusCode);
    }

    [Theory]
    [InlineData("not-an-email", "valid_user", "Temp-Pass-1")]
    [InlineData("ok@test.local", "ab", "Temp-Pass-1")]          // username too short
    [InlineData("ok2@test.local", "valid_user2", "short")]       // temporary password too short
    public async Task Create_InvalidInput_Returns400(string email, string username, string password)
    {
        var hr = await _factory.LoginAsync("hr");
        var res = await hr.PostJsonAsync("/api/users", NewUser(username, email: email, password: password));
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task Create_UnknownRole_Returns400()
    {
        var hr = await _factory.LoginAsync("hr");
        var res = await hr.PostJsonAsync("/api/users", new { email = "r@test.local", username = "badrole", fullName = "Bad Role", role = 99, temporaryPassword = TemporaryPassword });
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    // ---------- temporary password -> own password ----------

    [Fact]
    public async Task NewAccount_MustChangePasswordBeforeDoingAnythingElse()
    {
        var hr = await _factory.LoginAsync("hr");
        await CreateAsync(hr, "newcomer1");
        var client = await LoginWithAsync("newcomer1", TemporaryPassword);

        var me = await (await client.GetAsync("/api/auth/me")).ReadAsync<UserDto>();
        Assert.True(me.MustChangePassword);

        var blocked = await client.GetAsync("/api/issues");
        Assert.Equal(HttpStatusCode.Forbidden, blocked.StatusCode);
        Assert.Contains("PASSWORD_CHANGE_REQUIRED", await blocked.Content.ReadAsStringAsync());
        Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync("/api/projects")).StatusCode);
    }

    [Fact]
    public async Task ChangePassword_UnlocksTheAccount_AndOldPasswordStopsWorking()
    {
        var hr = await _factory.LoginAsync("hr");
        await CreateAsync(hr, "newcomer2");
        var client = await LoginWithAsync("newcomer2", TemporaryPassword);

        var res = await client.PostJsonAsync("/api/auth/change-password", new { currentPassword = TemporaryPassword, newPassword = "My-Own-Pass-9" });
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        var auth = await res.ReadAsync<AuthResponse>();
        Assert.False(auth.User.MustChangePassword);

        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", auth.Token);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/projects")).StatusCode);

        var anon = _factory.CreateClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await anon.PostJsonAsync("/api/auth/login", new { emailOrUsername = "newcomer2", password = TemporaryPassword })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await anon.PostJsonAsync("/api/auth/login", new { emailOrUsername = "newcomer2", password = "My-Own-Pass-9" })).StatusCode);
    }

    [Fact]
    public async Task ChangePassword_UnlocksTheOldTokenToo_BecauseTheFlagIsReadFromTheDatabase()
    {
        var hr = await _factory.LoginAsync("hr");
        await CreateAsync(hr, "newcomer3");
        var client = await LoginWithAsync("newcomer3", TemporaryPassword); // token issued while the flag was set

        await client.PostJsonAsync("/api/auth/change-password", new { currentPassword = TemporaryPassword, newPassword = "My-Own-Pass-9" });
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/projects")).StatusCode); // same, old token
    }

    [Fact]
    public async Task ChangePassword_Validation()
    {
        var hr = await _factory.LoginAsync("hr");
        await CreateAsync(hr, "newcomer4");
        var client = await LoginWithAsync("newcomer4", TemporaryPassword);

        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostJsonAsync("/api/auth/change-password", new { currentPassword = "wrong-one", newPassword = "My-Own-Pass-9" })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostJsonAsync("/api/auth/change-password", new { currentPassword = TemporaryPassword, newPassword = TemporaryPassword })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostJsonAsync("/api/auth/change-password", new { currentPassword = TemporaryPassword, newPassword = "short" })).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await _factory.CreateClient().PostJsonAsync("/api/auth/change-password", new { currentPassword = "a", newPassword = "bbbbbbbb" })).StatusCode);
    }

    // ---------- changing roles ----------

    [Fact]
    public async Task ChangedRole_AppliesImmediately_EvenToTheUsersExistingToken()
    {
        var (dev, user) = await _factory.RegisterAsync("promotee"); // Developer
        var hr = await _factory.LoginAsync("hr");

        Assert.Equal(HttpStatusCode.Forbidden, (await dev.PostJsonAsync("/api/projects", new { key = "PRM1", name = "Promoted" })).StatusCode);

        var promote = await hr.PutJsonAsync($"/api/users/{user.Id}/role", new { role = "Manager" });
        Assert.Equal(HttpStatusCode.OK, promote.StatusCode);
        Assert.Equal(UserRole.Manager, (await promote.ReadAsync<ManagedUserDto>()).Role);
        Assert.Equal(HttpStatusCode.Created, (await dev.PostJsonAsync("/api/projects", new { key = "PRM1", name = "Promoted" })).StatusCode); // same token

        await hr.PutJsonAsync($"/api/users/{user.Id}/role", new { role = "Developer" });
        Assert.Equal(HttpStatusCode.Forbidden, (await dev.PostJsonAsync("/api/projects", new { key = "PRM2", name = "Demoted" })).StatusCode);
    }

    [Fact]
    public async Task Hr_CannotChangeOwnRole_OrTouchAdmins_OrMakeAdmins()
    {
        var hr = await _factory.LoginAsync("hr");
        Assert.Equal(HttpStatusCode.BadRequest, (await hr.PutJsonAsync($"/api/users/{Hr}/role", new { role = "Owner" })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await hr.PutJsonAsync($"/api/users/{Admin}/role", new { role = "Developer" })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await hr.PutJsonAsync($"/api/users/{Chen}/role", new { role = "Admin" })).StatusCode);
    }

    [Fact]
    public async Task Admin_CanChangeAnyRole_IncludingHrAndAdmins()
    {
        var admin = await _factory.LoginAsync("admin");
        var hr = await CreateAsync(admin, "temp_hr", UserRole.Hr);
        Assert.Equal(HttpStatusCode.OK, (await admin.PutJsonAsync($"/api/users/{hr.Id}/role", new { role = "Admin" })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await admin.PutJsonAsync($"/api/users/{hr.Id}/role", new { role = "Developer" })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutJsonAsync($"/api/users/{Admin}/role", new { role = "Developer" })).StatusCode); // not yourself
    }

    [Fact]
    public async Task ChangeRole_UnknownUser404_UnknownRole400()
    {
        var hr = await _factory.LoginAsync("hr");
        Assert.Equal(HttpStatusCode.NotFound, (await hr.PutJsonAsync("/api/users/99999/role", new { role = "Developer" })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await hr.PutJsonAsync($"/api/users/{Chen}/role", new { role = 42 })).StatusCode);
    }

    [Fact]
    public async Task MovingSomeoneToHr_RemovesThemFromEveryProject()
    {
        var admin = await _factory.LoginAsync("admin");
        var hr = await _factory.LoginAsync("hr");
        var (_, user) = await _factory.RegisterAsync("moves_to_hr");
        await admin.PostAsync($"/api/projects/{AthenaProject}/members/{user.Id}", null);
        Assert.Contains(await (await admin.GetAsync($"/api/projects/{AthenaProject}/members")).ReadAsync<List<UserSummaryDto>>(), m => m.Id == user.Id);

        await hr.PutJsonAsync($"/api/users/{user.Id}/role", new { role = "Hr" });
        Assert.DoesNotContain(await (await admin.GetAsync($"/api/projects/{AthenaProject}/members")).ReadAsync<List<UserSummaryDto>>(), m => m.Id == user.Id);
    }

    // ---------- resetting passwords ----------

    [Fact]
    public async Task ResetPassword_ForcesAChangeAtNextSignIn()
    {
        var (_, user) = await _factory.RegisterAsync("forgetful");
        var hr = await _factory.LoginAsync("hr");

        Assert.Equal(HttpStatusCode.NoContent, (await hr.PostJsonAsync($"/api/users/{user.Id}/reset-password", new { temporaryPassword = "Brand-New-Temp-1" })).StatusCode);
        Assert.True((await ManageAsync(hr)).Single(u => u.Id == user.Id).MustChangePassword);

        var anon = _factory.CreateClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await anon.PostJsonAsync("/api/auth/login", new { emailOrUsername = "forgetful", password = ChosenPassword })).StatusCode);

        var client = await LoginWithAsync("forgetful", "Brand-New-Temp-1");
        Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync("/api/projects")).StatusCode);
    }

    [Fact]
    public async Task ResetPassword_AlsoLocksTheUsersCurrentSession()
    {
        var (session, user) = await _factory.RegisterAsync("locked_out");
        Assert.Equal(HttpStatusCode.OK, (await session.GetAsync("/api/projects")).StatusCode);

        var hr = await _factory.LoginAsync("hr");
        await hr.PostJsonAsync($"/api/users/{user.Id}/reset-password", new { temporaryPassword = "Brand-New-Temp-1" });

        Assert.Equal(HttpStatusCode.Forbidden, (await session.GetAsync("/api/projects")).StatusCode); // must change it first
    }

    [Fact]
    public async Task ResetPassword_Rules()
    {
        var hr = await _factory.LoginAsync("hr");
        Assert.Equal(HttpStatusCode.Forbidden, (await hr.PostJsonAsync($"/api/users/{Admin}/reset-password", new { temporaryPassword = "Whatever-123" })).StatusCode); // HR cannot touch Admin
        Assert.Equal(HttpStatusCode.BadRequest, (await hr.PostJsonAsync($"/api/users/{Chen}/reset-password", new { temporaryPassword = "short" })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await hr.PostJsonAsync("/api/users/99999/reset-password", new { temporaryPassword = "Whatever-123" })).StatusCode);

        var admin = await _factory.LoginAsync("admin");
        var temp = await CreateAsync(admin, "admin_resets_me");
        Assert.Equal(HttpStatusCode.NoContent, (await admin.PostJsonAsync($"/api/users/{temp.Id}/reset-password", new { temporaryPassword = "Whatever-123" })).StatusCode);
    }

    // ---------- accounts created by HR work like any other ----------

    [Fact]
    public async Task AccountCreatedByHr_GetsExactlyTheRolesPermissions()
    {
        var (manager, _) = await _factory.RegisterAsync("fresh_manager", UserRole.Manager);
        var (developer, _) = await _factory.RegisterAsync("fresh_developer", UserRole.Developer);

        Assert.Equal(HttpStatusCode.Created, (await manager.PostJsonAsync("/api/projects", new { key = "FRM", name = "Fresh Manager Project" })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await developer.PostJsonAsync("/api/projects", new { key = "FRD", name = "Fresh Developer Project" })).StatusCode);
    }
}
