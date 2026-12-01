using System.Net;
using System.Net.Http.Headers;
using TaskFlow.Core.Dtos;
using TaskFlow.Infrastructure.Data;
using TaskFlow.Tests.Infrastructure;
using static TaskFlow.Tests.Infrastructure.ApiHelpers;

namespace TaskFlow.Tests;

public class AuthTests : IClassFixture<ApiFactory>
{
    private readonly ApiFactory _factory;
    public AuthTests(ApiFactory factory) => _factory = factory;

    [Fact]
    public async Task Register_NewUser_ReturnsTokenAndUser()
    {
        var client = _factory.CreateClient();
        var res = await client.PostJsonAsync("/api/auth/register",
            new { email = "New.User@Test.local", username = "NewUser", fullName = "New User", password = "secret123" });

        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        var auth = await res.ReadAsync<AuthResponse>();
        Assert.False(string.IsNullOrWhiteSpace(auth.Token));
        Assert.Equal("new.user@test.local", auth.User.Email); // normalised to lower case
        Assert.Equal("newuser", auth.User.Username);
        Assert.Equal("Member", auth.User.Role);
    }

    [Fact]
    public async Task Register_DuplicateEmail_Returns409()
    {
        var client = _factory.CreateClient();
        var res = await client.PostJsonAsync("/api/auth/register",
            new { email = "asha@taskflow.local", username = "someoneelse", fullName = "X", password = "secret123" });
        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
    }

    [Fact]
    public async Task Register_DuplicateUsername_Returns409()
    {
        var client = _factory.CreateClient();
        var res = await client.PostJsonAsync("/api/auth/register",
            new { email = "fresh@test.local", username = "ASHA", fullName = "X", password = "secret123" });
        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
    }

    [Theory]
    [InlineData("not-an-email", "validuser", "secret123")]
    [InlineData("ok@test.local", "ab", "secret123")]      // username too short
    [InlineData("ok2@test.local", "validuser2", "123")]   // password too short
    public async Task Register_InvalidInput_Returns400(string email, string username, string password)
    {
        var client = _factory.CreateClient();
        var res = await client.PostJsonAsync("/api/auth/register", new { email, username, fullName = "X", password });
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Theory]
    [InlineData("asha")]
    [InlineData("asha@taskflow.local")]
    [InlineData("ASHA")]
    public async Task Login_WithUsernameOrEmail_ReturnsToken(string identifier)
    {
        var client = _factory.CreateClient();
        var res = await client.PostJsonAsync("/api/auth/login", new { emailOrUsername = identifier, password = DbSeeder.DemoPassword });
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        Assert.Equal("asha", (await res.ReadAsync<AuthResponse>()).User.Username);
    }

    [Fact]
    public async Task Login_WrongPassword_Returns401()
    {
        var client = _factory.CreateClient();
        var res = await client.PostJsonAsync("/api/auth/login", new { emailOrUsername = "asha", password = "wrong" });
        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
    }

    [Fact]
    public async Task Login_UnknownUser_Returns401()
    {
        var client = _factory.CreateClient();
        var res = await client.PostJsonAsync("/api/auth/login", new { emailOrUsername = "ghost", password = "whatever1" });
        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
    }

    [Fact]
    public async Task Login_MissingFields_Returns400()
    {
        var client = _factory.CreateClient();
        var res = await client.PostJsonAsync("/api/auth/login", new { });
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task Me_WithoutToken_Returns401()
    {
        var res = await _factory.CreateClient().GetAsync("/api/auth/me");
        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
    }

    [Fact]
    public async Task Me_WithInvalidToken_Returns401()
    {
        var client = _factory.CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", "not.a.jwt");
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/auth/me")).StatusCode);
    }

    [Fact]
    public async Task Me_WithToken_ReturnsCurrentUser()
    {
        var client = await _factory.LoginAsync("ben");
        var me = await (await client.GetAsync("/api/auth/me")).ReadAsync<UserDto>();
        Assert.Equal("ben", me.Username);
        Assert.Equal(Ben, me.Id);
    }

    [Theory]
    [InlineData("/api/issues")]
    [InlineData("/api/projects")]
    [InlineData("/api/users")]
    [InlineData("/api/sprints/2/board")]
    [InlineData("/api/workitems?from=2026-01-01&to=2026-01-07")]
    public async Task ProtectedEndpoints_RequireAuthentication(string url)
    {
        var res = await _factory.CreateClient().GetAsync(url);
        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
    }
}
