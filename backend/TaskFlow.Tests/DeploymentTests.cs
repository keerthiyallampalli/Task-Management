using System.Net;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using TaskFlow.Tests.Infrastructure;

namespace TaskFlow.Tests;

/// <summary>Behaviour that matters when the API is deployed: health check, CORS config and secret guards.</summary>
public class DeploymentTests : IClassFixture<ApiFactory>
{
    private readonly ApiFactory _factory;
    public DeploymentTests(ApiFactory factory) => _factory = factory;

    private sealed class VercelOriginFactory : ApiFactory
    {
        protected override void ConfigureExtra(IWebHostBuilder builder) =>
            builder.UseSetting("Cors:AllowedOrigins:0", "https://taskflow-demo.vercel.app");
    }

    private static async Task<HttpResponseMessage> PreflightAsync(HttpClient client, string origin)
    {
        var req = new HttpRequestMessage(HttpMethod.Options, "/api/auth/login");
        req.Headers.Add("Origin", origin);
        req.Headers.Add("Access-Control-Request-Method", "POST");
        req.Headers.Add("Access-Control-Request-Headers", "content-type");
        return await client.SendAsync(req);
    }

    private static string AllMessages(Exception e)
    {
        var parts = new List<string>();
        for (var cur = e; cur is not null; cur = cur.InnerException!) { parts.Add(cur.Message); if (cur.InnerException is null) break; }
        return string.Join(" | ", parts);
    }

    // ---------- health ----------

    [Fact]
    public async Task Health_IsAnonymous_AndReportsOk()
    {
        var res = await _factory.CreateClient().GetAsync("/api/health");
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        Assert.Contains("\"status\":\"ok\"", await res.Content.ReadAsStringAsync());
    }

    // ---------- CORS ----------

    [Fact]
    public async Task Cors_DefaultAllowsLocalAngularDevServer_AndRejectsOthers()
    {
        var client = _factory.CreateClient();
        var allowed = await PreflightAsync(client, "http://localhost:4200");
        Assert.Equal("http://localhost:4200", allowed.Headers.GetValues("Access-Control-Allow-Origin").Single());

        var other = await PreflightAsync(client, "https://evil.example.com");
        Assert.False(other.Headers.Contains("Access-Control-Allow-Origin"));
    }

    [Fact]
    public async Task Cors_AllowedOriginsAreConfigurable()
    {
        using var factory = new VercelOriginFactory();
        var client = factory.CreateClient();

        var configured = await PreflightAsync(client, "https://taskflow-demo.vercel.app");
        Assert.Equal("https://taskflow-demo.vercel.app", configured.Headers.GetValues("Access-Control-Allow-Origin").Single());

        var replaced = await PreflightAsync(client, "http://localhost:4200"); // the default was replaced, not extended
        Assert.False(replaced.Headers.Contains("Access-Control-Allow-Origin"));
    }

    // ---------- production safety ----------

    [Fact]
    public void Production_RefusesToStart_WithPlaceholderSecrets()
    {
        using var factory = new WebApplicationFactory<Program>().WithWebHostBuilder(b => b.UseEnvironment("Production"));
        var ex = Assert.ThrowsAny<Exception>(() => factory.CreateClient());
        Assert.Contains("must be set", AllMessages(ex));
    }

    [Fact]
    public void Production_RefusesToStart_WithShortJwtKey()
    {
        using var factory = new WebApplicationFactory<Program>().WithWebHostBuilder(b =>
        {
            b.UseEnvironment("Production");
            b.UseSetting("ConnectionStrings:Default", "Server=db.example.com;Database=taskflow;User=app;Password=real-secret");
            b.UseSetting("Jwt:Key", "too-short");
        });
        var ex = Assert.ThrowsAny<Exception>(() => factory.CreateClient());
        Assert.Contains("Jwt:Key", AllMessages(ex));
    }

    [Fact]
    public async Task Production_StartsWithRealSecrets_WithoutTouchingTheDatabase()
    {
        // MigrateOnStartup/SeedDemoData default to false outside Development, so no DB connection is attempted at startup.
        using var factory = new WebApplicationFactory<Program>().WithWebHostBuilder(b =>
        {
            b.UseEnvironment("Production");
            b.UseSetting("ConnectionStrings:Default", "Server=unreachable.invalid;Database=taskflow;User=app;Password=real-secret");
            b.UseSetting("Jwt:Key", new string('k', 48));
        });
        var res = await factory.CreateClient().GetAsync("/api/auth/me");
        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
    }
}
