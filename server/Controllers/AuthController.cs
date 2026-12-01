using System;
using System.IO;
using System.Linq;
using System.Security.Claims;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ImoServer.Data;
using ImoServer.DTOs;
using ImoServer.Models;
using ImoServer.Services;

namespace ImoServer.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    public class AuthController : ControllerBase
    {
        private readonly AppDbContext _dbContext;
        private readonly IJwtService _jwtService;
        private readonly IUserPresenceTracker _presenceTracker;
        private readonly IWebHostEnvironment _env;

        public AuthController(AppDbContext dbContext, IJwtService jwtService, IUserPresenceTracker presenceTracker, IWebHostEnvironment env)
        {
            _dbContext = dbContext;
            _jwtService = jwtService;
            _presenceTracker = presenceTracker;
            _env = env;
        }

        private int GetCurrentUserId()
        {
            var claim = User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
            return int.TryParse(claim, out var id) ? id : 0;
        }

        [HttpPost("login")]
        public async Task<ActionResult<AuthResponse>> Login([FromBody] LoginRequest request)
        {
            if (string.IsNullOrWhiteSpace(request.PhoneNumber))
            {
                return BadRequest(new { message = "Phone number is required." });
            }

            // Normalize phone number (strip whitespace and common dashes)
            var cleanPhone = request.PhoneNumber.Trim().Replace(" ", "").Replace("-", "");

            var user = await _dbContext.Users.FirstOrDefaultAsync(u => u.PhoneNumber == cleanPhone);

            if (user == null)
            {
                // New user: auto-create account (Zero-OTP)
                var displayName = !string.IsNullOrWhiteSpace(request.DisplayName)
                    ? request.DisplayName.Trim()
                    : $"User {cleanPhone[^Math.Min(4, cleanPhone.Length)..]}";

                user = new User
                {
                    PhoneNumber = cleanPhone,
                    DisplayName = displayName,
                    AvatarUrl = request.AvatarUrl,
                    IsOnline = true,
                    CreatedAt = DateTime.UtcNow,
                    LastSeenAt = DateTime.UtcNow
                };

                _dbContext.Users.Add(user);
                await _dbContext.SaveChangesAsync();
            }
            else
            {
                // Update display name or avatar if provided during login
                if (!string.IsNullOrWhiteSpace(request.DisplayName))
                {
                    user.DisplayName = request.DisplayName.Trim();
                }
                if (!string.IsNullOrWhiteSpace(request.AvatarUrl))
                {
                    user.AvatarUrl = request.AvatarUrl;
                }
                user.IsOnline = true;
                await _dbContext.SaveChangesAsync();
            }

            var token = _jwtService.GenerateToken(user);

            var userDto = new UserDto
            {
                Id = user.Id,
                PhoneNumber = user.PhoneNumber,
                DisplayName = user.DisplayName,
                AvatarUrl = user.AvatarUrl,
                Bio = user.Bio,
                IsOnline = true,
                LastSeenAt = user.LastSeenAt
            };

            return Ok(new AuthResponse
            {
                Token = token,
                User = userDto
            });
        }

        [Authorize]
        [HttpGet("me")]
        public async Task<ActionResult<UserDto>> GetMe()
        {
            var userId = GetCurrentUserId();
            var user = await _dbContext.Users.FindAsync(userId);
            if (user == null) return NotFound();

            return Ok(new UserDto
            {
                Id = user.Id,
                PhoneNumber = user.PhoneNumber,
                DisplayName = user.DisplayName,
                AvatarUrl = user.AvatarUrl,
                Bio = user.Bio,
                IsOnline = _presenceTracker.IsUserOnline(user.Id),
                LastSeenAt = user.LastSeenAt
            });
        }

        [Authorize]
        [HttpPut("profile")]
        public async Task<ActionResult<UserDto>> UpdateProfile([FromBody] UpdateProfileRequest request)
        {
            var userId = GetCurrentUserId();
            var user = await _dbContext.Users.FindAsync(userId);
            if (user == null) return NotFound();

            if (!string.IsNullOrWhiteSpace(request.DisplayName))
            {
                user.DisplayName = request.DisplayName.Trim();
            }
            if (request.AvatarUrl != null)
            {
                user.AvatarUrl = request.AvatarUrl;
            }
            if (request.Bio != null)
            {
                user.Bio = request.Bio.Trim();
            }

            await _dbContext.SaveChangesAsync();

            return Ok(new UserDto
            {
                Id = user.Id,
                PhoneNumber = user.PhoneNumber,
                DisplayName = user.DisplayName,
                AvatarUrl = user.AvatarUrl,
                Bio = user.Bio,
                IsOnline = _presenceTracker.IsUserOnline(user.Id),
                LastSeenAt = user.LastSeenAt
            });
        }

        [Authorize]
        [HttpPost("avatar")]
        public async Task<ActionResult<UserDto>> UploadAvatar(IFormFile file)
        {
            var userId = GetCurrentUserId();
            var user = await _dbContext.Users.FindAsync(userId);
            if (user == null) return NotFound();

            if (file == null || file.Length == 0)
            {
                return BadRequest(new { message = "No file uploaded." });
            }

            var webRoot = _env.WebRootPath ?? Path.Combine(Directory.GetCurrentDirectory(), "wwwroot");
            var uploadsDir = Path.Combine(webRoot, "uploads");
            if (!Directory.Exists(uploadsDir))
            {
                Directory.CreateDirectory(uploadsDir);
            }

            var ext = Path.GetExtension(file.FileName);
            var uniqueFileName = $"avatar_{userId}_{Guid.NewGuid():N}{ext}";
            var filePath = Path.Combine(uploadsDir, uniqueFileName);

            using (var stream = new FileStream(filePath, FileMode.Create))
            {
                await file.CopyToAsync(stream);
            }

            user.AvatarUrl = $"/uploads/{uniqueFileName}";
            await _dbContext.SaveChangesAsync();

            return Ok(new UserDto
            {
                Id = user.Id,
                PhoneNumber = user.PhoneNumber,
                DisplayName = user.DisplayName,
                AvatarUrl = user.AvatarUrl,
                Bio = user.Bio,
                IsOnline = _presenceTracker.IsUserOnline(user.Id),
                LastSeenAt = user.LastSeenAt
            });
        }

        [Authorize]
        [HttpGet("users")]
        public async Task<ActionResult> SearchUsers([FromQuery] string? search)
        {
            var currentUserId = GetCurrentUserId();
            var query = _dbContext.Users.Where(u => u.Id != currentUserId);

            if (!string.IsNullOrWhiteSpace(search))
            {
                var s = search.Trim().ToLower();
                query = query.Where(u => u.DisplayName.ToLower().Contains(s) || u.PhoneNumber.Contains(s));
            }

            var users = await query
                .OrderBy(u => u.DisplayName)
                .Take(50)
                .Select(u => new UserDto
                {
                    Id = u.Id,
                    PhoneNumber = u.PhoneNumber,
                    DisplayName = u.DisplayName,
                    AvatarUrl = u.AvatarUrl,
                    Bio = u.Bio,
                    IsOnline = u.IsOnline,
                    LastSeenAt = u.LastSeenAt
                })
                .ToListAsync();

            // Overlay active in-memory presence
            foreach (var u in users)
            {
                u.IsOnline = _presenceTracker.IsUserOnline(u.Id);
            }

            return Ok(users);
        }
    }
}
