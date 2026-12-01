using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using Microsoft.Extensions.Configuration;
using TaskFlow.Core.Entities;
using TaskFlow.Core.Enums;
using TaskFlow.Infrastructure.Services;

namespace TaskFlow.Tests;

public class JwtTokenServiceTests
{
    private static JwtTokenService Create(int expiryMinutes = 60) =>
        new(new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["Jwt:Key"] = "unit-test-secret-key-that-is-long-enough-0123456789",
            ["Jwt:Issuer"] = "TestIssuer",
            ["Jwt:Audience"] = "TestAudience",
            ["Jwt:ExpiryMinutes"] = expiryMinutes.ToString(),
        }).Build());

    private static User SampleUser(UserRole role = UserRole.Developer, bool mustChangePassword = false) =>
        new() { Id = 42, Email = "u@test.local", Username = "uuser", FullName = "U User", Role = role, MustChangePassword = mustChangePassword };

    [Theory]
    [InlineData(UserRole.Developer)]
    [InlineData(UserRole.Manager)]
    [InlineData(UserRole.Owner)]
    [InlineData(UserRole.Hr)]
    [InlineData(UserRole.Admin)]
    public void Create_CarriesTheUsersRole(UserRole role)
    {
        var (token, _) = Create().Create(SampleUser(role));
        var jwt = new JwtSecurityTokenHandler().ReadJwtToken(token);
        Assert.Equal(role.ToString(), jwt.Claims.First(c => c.Type == ClaimTypes.Role || c.Type == "role").Value);
    }

    [Fact]
    public void Create_FlagsUsersWhoMustChangeTheirPassword()
    {
        var service = Create();
        var flagged = new JwtSecurityTokenHandler().ReadJwtToken(service.Create(SampleUser(mustChangePassword: true)).Token);
        var normal = new JwtSecurityTokenHandler().ReadJwtToken(service.Create(SampleUser()).Token);

        Assert.Contains(flagged.Claims, c => c.Type == JwtTokenService.PasswordChangeClaim && c.Value == "1");
        Assert.DoesNotContain(normal.Claims, c => c.Type == JwtTokenService.PasswordChangeClaim);
    }

    [Fact]
    public void Create_ContainsExpectedClaims()
    {
        var (token, _) = Create().Create(SampleUser(UserRole.Admin));
        var jwt = new JwtSecurityTokenHandler().ReadJwtToken(token);

        Assert.Equal("TestIssuer", jwt.Issuer);
        Assert.Contains("TestAudience", jwt.Audiences);
        Assert.Equal("42", jwt.Claims.First(c => c.Type == JwtRegisteredClaimNames.Sub).Value);
        Assert.Equal("uuser", jwt.Claims.First(c => c.Type == ClaimTypes.Name || c.Type == "unique_name" || c.Type == "name").Value);
        Assert.Equal("Admin", jwt.Claims.First(c => c.Type == ClaimTypes.Role || c.Type == "role").Value);
    }

    [Fact]
    public void Create_ExpiresAfterConfiguredMinutes()
    {
        var (_, expires) = Create(expiryMinutes: 30).Create(SampleUser());
        var delta = expires - DateTime.UtcNow;
        Assert.InRange(delta.TotalMinutes, 29, 30.1);
    }

    [Fact]
    public void Create_TokenIsSignedAndCannotBeTamperedWith()
    {
        var (token, _) = Create().Create(SampleUser());
        var parts = token.Split('.');
        var tampered = $"{parts[0]}.{parts[1]}.{new string('A', parts[2].Length)}";

        var parameters = new Microsoft.IdentityModel.Tokens.TokenValidationParameters
        {
            ValidIssuer = "TestIssuer",
            ValidAudience = "TestAudience",
            IssuerSigningKey = new Microsoft.IdentityModel.Tokens.SymmetricSecurityKey(
                System.Text.Encoding.UTF8.GetBytes("unit-test-secret-key-that-is-long-enough-0123456789")),
        };
        var handler = new JwtSecurityTokenHandler();
        handler.ValidateToken(token, parameters, out _); // valid token passes
        Assert.ThrowsAny<Exception>(() => handler.ValidateToken(tampered, parameters, out _));
    }
}
