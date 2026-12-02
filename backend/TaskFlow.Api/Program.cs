using System.Security.Claims;
using System.Text;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using TaskFlow.Api;
using TaskFlow.Core.Enums;
using TaskFlow.Infrastructure.Data;
using TaskFlow.Infrastructure.Services;

// Optional .env file (see .env.example): loaded before the host reads its configuration.
DotEnv.Load(Directory.GetCurrentDirectory());

var builder = WebApplication.CreateBuilder(args);

// Hosting platforms (containers on Vercel, Render, etc.) tell the app which port to listen on via PORT.
var port = Environment.GetEnvironmentVariable("PORT");
if (!string.IsNullOrWhiteSpace(port)) builder.WebHost.UseUrls($"http://+:{port}");

// Outside Development/Testing the placeholder secrets from appsettings.json must never be used.
var relaxedSecrets = builder.Environment.IsDevelopment() || builder.Environment.IsEnvironment("Testing");

builder.Services.AddControllers()
    .AddJsonOptions(o => o.JsonSerializerOptions.Converters.Add(new System.Text.Json.Serialization.JsonStringEnumConverter()));
builder.Services.AddOpenApi();

var connectionString = builder.Configuration.GetConnectionString("Default");
if (string.IsNullOrWhiteSpace(connectionString) || (!relaxedSecrets && connectionString.Contains("CHANGE_ME", StringComparison.OrdinalIgnoreCase)))
    throw new InvalidOperationException("ConnectionStrings:Default must be set (environment variable ConnectionStrings__Default).");
builder.Services.AddDbContext<AppDbContext>(o =>
    o.UseMySql(connectionString, new MySqlServerVersion(new Version(8, 0, 36)),
        // hosted databases can be briefly unreachable (cold starts, failovers), so retry transient errors
        my => my.EnableRetryOnFailure()));

builder.Services.AddScoped<IJwtTokenService, JwtTokenService>();

var jwtKey = builder.Configuration["Jwt:Key"];
if (string.IsNullOrWhiteSpace(jwtKey) || (!relaxedSecrets && (jwtKey.StartsWith("CHANGE_ME", StringComparison.OrdinalIgnoreCase) || jwtKey.Length < 32)))
    throw new InvalidOperationException("Jwt:Key must be set to a random secret of at least 32 characters (environment variable Jwt__Key).");
builder.Services
    .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(o =>
    {
        o.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidateAudience = true,
            ValidateLifetime = true,
            ValidateIssuerSigningKey = true,
            ValidIssuer = builder.Configuration["Jwt:Issuer"],
            ValidAudience = builder.Configuration["Jwt:Audience"],
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtKey)),
            ClockSkew = TimeSpan.FromMinutes(1)
        };

        // The token proves who the caller is, but their role and "must change password" state are read fresh
        // from the database on every request. That way a role change by HR (or a password reset) takes effect
        // immediately, and a token for a deleted user stops working.
        o.Events = new JwtBearerEvents
        {
            OnTokenValidated = async ctx =>
            {
                var idText = ctx.Principal?.FindFirstValue(ClaimTypes.NameIdentifier);
                if (!int.TryParse(idText, out var userId)) { ctx.Fail("Invalid token."); return; }

                var db = ctx.HttpContext.RequestServices.GetRequiredService<AppDbContext>();
                var current = await db.Users.AsNoTracking().Where(u => u.Id == userId)
                    .Select(u => new { u.Role, u.MustChangePassword }).FirstOrDefaultAsync();
                if (current is null) { ctx.Fail("User no longer exists."); return; }

                var identity = (ClaimsIdentity)ctx.Principal!.Identity!;
                foreach (var claim in identity.FindAll(ClaimTypes.Role).ToList()) identity.RemoveClaim(claim);
                foreach (var claim in identity.FindAll(JwtTokenService.PasswordChangeClaim).ToList()) identity.RemoveClaim(claim);
                identity.AddClaim(new Claim(ClaimTypes.Role, current.Role.ToString()));
                if (current.MustChangePassword) identity.AddClaim(new Claim(JwtTokenService.PasswordChangeClaim, "1"));
            }
        };
    });
builder.Services.AddAuthorization();

// Only needed when the Angular app is served from a different origin than the API.
// Same-origin deployments (everything behind one domain) do not use CORS at all.
var allowedOrigins = builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? new[] { "http://localhost:4200" };
builder.Services.AddCors(o => o.AddPolicy("frontend", p =>
    p.WithOrigins(allowedOrigins).AllowAnyHeader().AllowAnyMethod()));

var app = builder.Build();

if (app.Environment.IsDevelopment()) app.MapOpenApi();

// Development always migrates. Elsewhere it is opt-in:
//   Database__MigrateOnStartup=true   apply EF migrations when the app starts
//   Database__SeedDemoData=true       create the demo users/project (shared demo password; do not enable on a public site)
//   Bootstrap__AdminUsername / Bootstrap__AdminEmail / Bootstrap__AdminPassword / Bootstrap__Role (Hr or Admin)
//                                     creates the first account when the database has no users (there is no public
//                                     sign-up); that person must choose a new password at first sign-in
// In Development the demo data is seeded unless a Bootstrap password is set, so a .env file gives you only your own account.
var bootstrapPassword = app.Configuration["Bootstrap:AdminPassword"];
var hasBootstrap = !string.IsNullOrWhiteSpace(bootstrapPassword);
var migrate = app.Environment.IsDevelopment() || app.Configuration.GetValue<bool>("Database:MigrateOnStartup");
var seed = (app.Environment.IsDevelopment() && !hasBootstrap) || app.Configuration.GetValue<bool>("Database:SeedDemoData");
if (migrate || seed || hasBootstrap)
{
    using var scope = app.Services.CreateScope();
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    if (migrate) await db.Database.MigrateAsync();
    if (hasBootstrap)
    {
        if (bootstrapPassword!.Length < 8) throw new InvalidOperationException("Bootstrap:AdminPassword must be at least 8 characters.");
        var roleText = app.Configuration["Bootstrap:Role"];
        var role = string.IsNullOrWhiteSpace(roleText) ? UserRole.Admin
            : Enum.TryParse<UserRole>(roleText.Trim(), ignoreCase: true, out var parsed) && parsed is UserRole.Admin or UserRole.Hr ? parsed
            : throw new InvalidOperationException("Bootstrap:Role must be Hr or Admin.");
        var created = await DbSeeder.BootstrapAdminAsync(db,
            app.Configuration["Bootstrap:AdminUsername"] ?? (role == UserRole.Hr ? "hr" : "admin"),
            app.Configuration["Bootstrap:AdminEmail"] ?? "admin@example.com",
            bootstrapPassword, role);
        if (created) app.Logger.LogInformation("Created the first {Role} account from Bootstrap settings.", role);
    }
    if (seed) await DbSeeder.SeedAsync(db);
}

app.UseCors("frontend");
app.UseAuthentication();

// A user who still has a temporary password may only change it (or read their own profile) until they do.
app.Use(async (ctx, next) =>
{
    if (ctx.User.Identity?.IsAuthenticated == true && ctx.User.HasClaim(JwtTokenService.PasswordChangeClaim, "1"))
    {
        var path = ctx.Request.Path.Value ?? "";
        var allowed = path.Equals("/api/auth/change-password", StringComparison.OrdinalIgnoreCase)
                      || path.Equals("/api/auth/me", StringComparison.OrdinalIgnoreCase);
        if (!allowed)
        {
            ctx.Response.StatusCode = StatusCodes.Status403Forbidden;
            await ctx.Response.WriteAsJsonAsync(new { code = "PASSWORD_CHANGE_REQUIRED", message = "You must change your temporary password first." });
            return;
        }
    }
    await next();
});

app.UseAuthorization();
app.MapControllers();

// Anonymous liveness/readiness check for hosting platforms and for debugging a deployment.
app.MapGet("/api/health", async (AppDbContext db, CancellationToken ct) =>
        await db.Database.CanConnectAsync(ct)
            ? Results.Ok(new { status = "ok" })
            : Results.Json(new { status = "database unavailable" }, statusCode: StatusCodes.Status503ServiceUnavailable))
    .AllowAnonymous();

app.Run();

// Exposed so integration tests can use WebApplicationFactory<Program>.
public partial class Program { }
