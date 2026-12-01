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
    public async Task PublicRegistration_NoLongerExists()
    {
        var res = await _factory.CreateClient().PostJsonAsync("/api/auth/register",
            new { email = "new@test.local", username = "newuser", fullName = "New User", password = "secret123" });
        Assert.Equal(HttpStatusCode.NotFound, res.StatusCode);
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
        var auth = await res.ReadAsync<AuthResponse>();
        Assert.Equal("asha", auth.User.Username);
        Assert.Equal("Owner", auth.User.Role);
        Assert.False(auth.User.MustChangePassword);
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
        Assert.Equal("Manager", me.Role);
    }

    [Theory]
    [InlineData("/api/issues")]
    [InlineData("/api/projects")]
    [InlineData("/api/users")]
    [InlineData("/api/users/manage")]
    [InlineData("/api/sprints/2/board")]
    [InlineData("/api/workitems?from=2026-01-01&to=2026-01-07")]
    public async Task ProtectedEndpoints_RequireAuthentication(string url)
    {
        var res = await _factory.CreateClient().GetAsync(url);
        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
    }
}
