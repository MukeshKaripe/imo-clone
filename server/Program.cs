using System.Text;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using ImoServer.Data;
using ImoServer.Hubs;
using ImoServer.Services;

var builder = WebApplication.CreateBuilder(args);

// Listen on Render PORT if provided, otherwise ASPNETCORE_URLS or default 0.0.0.0:5000
var renderPort = Environment.GetEnvironmentVariable("PORT");
if (!string.IsNullOrWhiteSpace(renderPort))
{
    builder.WebHost.UseUrls($"http://0.0.0.0:{renderPort}");
}
else if (string.IsNullOrEmpty(Environment.GetEnvironmentVariable("ASPNETCORE_URLS")))
{
    builder.WebHost.UseUrls("http://0.0.0.0:5000");
}

// Add Database Context (PostgreSQL for Neon/Render, SQLite fallback for local dev)
var rawConnectionString = Environment.GetEnvironmentVariable("DATABASE_URL")
    ?? builder.Configuration.GetConnectionString("DefaultConnection")
    ?? "Data Source=imo_clone.db";

static string ConvertPostgresUriToNpgsql(string uriString)
{
    if (!uriString.StartsWith("postgres://", StringComparison.OrdinalIgnoreCase) &&
        !uriString.StartsWith("postgresql://", StringComparison.OrdinalIgnoreCase))
    {
        return uriString;
    }

    var uri = new Uri(uriString);
    var userInfo = uri.UserInfo.Split(':', 2);
    var username = Uri.UnescapeDataString(userInfo[0]);
    var password = userInfo.Length > 1 ? Uri.UnescapeDataString(userInfo[1]) : string.Empty;
    var database = uri.AbsolutePath.TrimStart('/');
    var port = uri.Port > 0 ? uri.Port : 5432;

    return $"Host={uri.Host};Port={port};Database={database};Username={username};Password={password};SSL Mode=Require;Trust Server Certificate=true";
}

var isPostgres = rawConnectionString.StartsWith("postgres://", StringComparison.OrdinalIgnoreCase)
    || rawConnectionString.StartsWith("postgresql://", StringComparison.OrdinalIgnoreCase)
    || rawConnectionString.Contains("Host=", StringComparison.OrdinalIgnoreCase);

builder.Services.AddDbContext<AppDbContext>(options =>
{
    if (isPostgres)
    {
        options.UseNpgsql(ConvertPostgresUriToNpgsql(rawConnectionString));
    }
    else
    {
        options.UseSqlite(rawConnectionString);
    }
});

// Add Custom Services
builder.Services.AddSingleton<IUserPresenceTracker, UserPresenceTracker>();
builder.Services.AddScoped<IJwtService, JwtService>();

// Add SignalR
builder.Services.AddSignalR(options =>
{
    options.EnableDetailedErrors = true;
    options.MaximumReceiveMessageSize = 1024 * 1024; // 1MB for signaling payloads
});

// Configure JWT Authentication
var secretKey = builder.Configuration["Jwt:Secret"] ?? "IMO_UltraSecure_DefaultSecretKey_2026_FamilyCommunicationPlatform_987654321";
var key = Encoding.UTF8.GetBytes(secretKey);

builder.Services.AddAuthentication(options =>
{
    options.DefaultAuthenticateScheme = JwtBearerDefaults.AuthenticationScheme;
    options.DefaultChallengeScheme = JwtBearerDefaults.AuthenticationScheme;
})
.AddJwtBearer(options =>
{
    options.RequireHttpsMetadata = false;
    options.SaveToken = true;
    options.TokenValidationParameters = new TokenValidationParameters
    {
        ValidateIssuerSigningKey = true,
        IssuerSigningKey = new SymmetricSecurityKey(key),
        ValidateIssuer = false,
        ValidateAudience = false,
        ClockSkew = TimeSpan.Zero
    };

    // Support token passing for SignalR Hub WebSockets
    options.Events = new JwtBearerEvents
    {
        OnMessageReceived = context =>
        {
            var accessToken = context.Request.Query["access_token"];
            var path = context.HttpContext.Request.Path;
            if (!string.IsNullOrEmpty(accessToken) && path.StartsWithSegments("/hubs"))
            {
                context.Token = accessToken;
            }
            return Task.CompletedTask;
        }
    };
});

// Configure CORS for Vite client (Vercel production CLIENT_URL, localhost, and LAN devices)
var clientUrlsEnv = Environment.GetEnvironmentVariable("CLIENT_URL") ?? string.Empty;
var allowedOrigins = clientUrlsEnv
    .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);

builder.Services.AddCors(options =>
{
    options.AddPolicy("AllowViteClient", policy =>
    {
        if (allowedOrigins.Length > 0)
        {
            policy.WithOrigins(allowedOrigins)
                  .SetIsOriginAllowed(_ => true)
                  .AllowAnyHeader()
                  .AllowAnyMethod()
                  .AllowCredentials();
        }
        else
        {
            policy.SetIsOriginAllowed(_ => true)
                  .AllowAnyHeader()
                  .AllowAnyMethod()
                  .AllowCredentials();
        }
    });
});

builder.Services.AddControllers();

var app = builder.Build();

// Ensure DB is created & migrations applied automatically on startup
using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    db.Database.EnsureCreated();

    // Ensure IsDelivered column exists on existing SQLite databases
    if (db.Database.IsSqlite())
    {
        try
        {
            db.Database.ExecuteSqlRaw("ALTER TABLE Messages ADD COLUMN IsDelivered INTEGER NOT NULL DEFAULT 0;");
        }
        catch
        {
            // Column already exists
        }
    }
}

app.UseCors("AllowViteClient");

// Serve uploaded files statically
app.UseStaticFiles();

app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();
app.MapHub<ChatCallHub>("/hubs/chatcall");

app.Run();
