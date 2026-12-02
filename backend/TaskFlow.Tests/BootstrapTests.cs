using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using TaskFlow.Core.Enums;
using TaskFlow.Infrastructure.Data;

namespace TaskFlow.Tests;

/// <summary>With no public sign-up, a brand-new database needs a way to get its first Admin.</summary>
public class BootstrapTests : IDisposable
{
    private readonly SqliteConnection _connection = new("DataSource=:memory:");
    private readonly AppDbContext _db;

    public BootstrapTests()
    {
        _connection.Open();
        _db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseSqlite(_connection).Options);
        _db.Database.EnsureCreated();
    }

    public void Dispose()
    {
        _db.Dispose();
        _connection.Dispose();
    }

    [Fact]
    public async Task CreatesTheFirstAdmin_WhoMustChangeThePassword()
    {
        var created = await DbSeeder.BootstrapAdminAsync(_db, " Root ", " Root@Example.COM ", "first-password-1");

        Assert.True(created);
        var admin = await _db.Users.SingleAsync();
        Assert.Equal("root", admin.Username);
        Assert.Equal("root@example.com", admin.Email);
        Assert.Equal(UserRole.Admin, admin.Role);
        Assert.True(admin.MustChangePassword);
        Assert.True(BCrypt.Net.BCrypt.Verify("first-password-1", admin.PasswordHash));
    }

    [Fact]
    public async Task CanBootstrapAnHrAccount_ThatCanSignInAndMustChangeThePassword()
    {
        var created = await DbSeeder.BootstrapAdminAsync(_db, "hr", "hr@example.com", "first-password-1", UserRole.Hr);

        Assert.True(created);
        var hr = await _db.Users.SingleAsync();
        Assert.Equal(UserRole.Hr, hr.Role);
        Assert.Equal("HR", hr.FullName);
        Assert.True(hr.MustChangePassword);
    }

    [Fact]
    public async Task DoesNothing_WhenUsersAlreadyExist()
    {
        await DbSeeder.BootstrapAdminAsync(_db, "root", "root@example.com", "first-password-1");
        var second = await DbSeeder.BootstrapAdminAsync(_db, "another", "another@example.com", "second-password-2");

        Assert.False(second);
        Assert.Equal(1, await _db.Users.CountAsync());
    }

    [Fact]
    public async Task DemoSeed_AddsAnHrAccount_ToADatabaseThatHasNone()
    {
        await DbSeeder.BootstrapAdminAsync(_db, "root", "root@example.com", "first-password-1"); // users exist, but no HR
        await DbSeeder.SeedAsync(_db);

        var hr = await _db.Users.SingleAsync(u => u.Role == UserRole.Hr);
        Assert.Equal("hr", hr.Username);
        Assert.False(hr.MustChangePassword);

        await DbSeeder.SeedAsync(_db); // running again must not duplicate it
        Assert.Equal(1, await _db.Users.CountAsync(u => u.Role == UserRole.Hr));
    }
}
