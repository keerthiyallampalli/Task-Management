using System.Text;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using TaskFlow.Infrastructure.Data;
using TaskFlow.Infrastructure.Services;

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
    });
builder.Services.AddAuthorization();

// Only needed when the Angular app is served from a different origin than the API.
// Same-origin deployments (everything behind one domain) do not use CORS at all.
var allowedOrigins = builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? new[] { "http://localhost:4200" };
builder.Services.AddCors(o => o.AddPolicy("frontend", p =>
    p.WithOrigins(allowedOrigins).AllowAnyHeader().AllowAnyMethod()));

var app = builder.Build();

if (app.Environment.IsDevelopment()) app.MapOpenApi();

// Development always migrates and seeds. Elsewhere it is opt-in:
//   Database__MigrateOnStartup=true   apply EF migrations when the app starts
//   Database__SeedDemoData=true       create the demo users/project (shared demo password; do not enable on a public site)
var migrate = app.Environment.IsDevelopment() || app.Configuration.GetValue<bool>("Database:MigrateOnStartup");
var seed = app.Environment.IsDevelopment() || app.Configuration.GetValue<bool>("Database:SeedDemoData");
if (migrate || seed)
{
    using var scope = app.Services.CreateScope();
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    if (migrate) await db.Database.MigrateAsync();
    if (seed) await DbSeeder.SeedAsync(db);
}

app.UseCors("frontend");
app.UseAuthentication();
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
