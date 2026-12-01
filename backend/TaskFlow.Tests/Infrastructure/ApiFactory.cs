using System.Data;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Hosting;
using TaskFlow.Infrastructure.Data;

namespace TaskFlow.Tests.Infrastructure;

/// <summary>
/// Boots the real API in-process against a private in-memory SQLite database (seeded with the
/// same demo data as development), so tests exercise controllers, auth and EF queries end to end.
/// </summary>
public class ApiFactory : WebApplicationFactory<Program>
{
    private readonly SqliteConnection _connection = new("DataSource=:memory:");

    /// <summary>Lets a test subclass add configuration (e.g. CORS origins) before the app starts.</summary>
    protected virtual void ConfigureExtra(IWebHostBuilder builder) { }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing"); // skips the MySQL migrate+seed that Program runs in Development
        ConfigureExtra(builder);
        builder.ConfigureServices(services =>
        {
            services.RemoveAll<DbContextOptions<AppDbContext>>();
            // EF Core 9 registers the provider (UseMySql) via an internal IDbContextOptionsConfiguration<AppDbContext>
            // service; drop it too so only SQLite is configured. Matched by name because the type is internal API.
            foreach (var d in services.Where(d =>
                         d.ServiceType.IsGenericType &&
                         d.ServiceType.Name.StartsWith("IDbContextOptionsConfiguration") &&
                         d.ServiceType.GenericTypeArguments[0] == typeof(AppDbContext)).ToList())
                services.Remove(d);
            if (_connection.State != ConnectionState.Open) _connection.Open();
            services.AddDbContext<AppDbContext>(o => o.UseSqlite(_connection));
        });
    }

    protected override IHost CreateHost(IHostBuilder builder)
    {
        var host = base.CreateHost(builder);
        using var scope = host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.Database.EnsureCreated();
        DbSeeder.SeedAsync(db).GetAwaiter().GetResult();
        return host;
    }

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        if (disposing) _connection.Dispose();
    }
}
