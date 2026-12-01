using System;
using System.Linq;
using System.Security.Claims;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ImoServer.Data;
using ImoServer.DTOs;
using ImoServer.Models;

namespace ImoServer.Controllers
{
    [Authorize]
    [ApiController]
    [Route("api/[controller]")]
    public class CallController : ControllerBase
    {
        private readonly AppDbContext _dbContext;

        public CallController(AppDbContext dbContext)
        {
            _dbContext = dbContext;
        }

        private int GetCurrentUserId()
        {
            var claim = User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
            return int.TryParse(claim, out var id) ? id : 0;
        }

        [HttpGet("history")]
        public async Task<ActionResult> GetCallHistory([FromQuery] int limit = 50)
        {
            var userId = GetCurrentUserId();

            var logs = await _dbContext.CallLogs
                .Where(c => c.CallerId == userId || c.ReceiverId == userId)
                .Include(c => c.Caller)
                .Include(c => c.Receiver)
                .OrderByDescending(c => c.StartedAt)
                .Take(limit)
                .Select(c => new CallLogDto
                {
                    Id = c.Id,
                    CallerId = c.CallerId,
                    CallerName = c.Caller.DisplayName,
                    CallerAvatar = c.Caller.AvatarUrl,
                    ReceiverId = c.ReceiverId,
                    ReceiverName = c.Receiver != null ? c.Receiver.DisplayName : null,
                    ReceiverAvatar = c.Receiver != null ? c.Receiver.AvatarUrl : null,
                    ChatRoomId = c.ChatRoomId,
                    CallType = c.CallType,
                    Status = c.Status,
                    DurationSeconds = c.DurationSeconds,
                    StartedAt = c.StartedAt,
                    IsOutgoing = c.CallerId == userId
                })
                .ToListAsync();

            return Ok(logs);
        }

        [HttpPost("log")]
        public async Task<ActionResult<CallLogDto>> LogCall([FromBody] EndCallRequest request)
        {
            var userId = GetCurrentUserId();

            var log = new CallLog
            {
                CallerId = userId,
                ReceiverId = request.TargetUserId > 0 ? request.TargetUserId : null,
                ChatRoomId = request.ChatRoomId,
                CallType = request.CallType ?? "video",
                Status = request.Status ?? "completed",
                DurationSeconds = request.DurationSeconds,
                StartedAt = DateTime.UtcNow.AddSeconds(-request.DurationSeconds),
                EndedAt = DateTime.UtcNow
            };

            _dbContext.CallLogs.Add(log);
            await _dbContext.SaveChangesAsync();

            // Populate navigation
            var caller = await _dbContext.Users.FindAsync(userId);
            var receiver = request.TargetUserId.HasValue ? await _dbContext.Users.FindAsync(request.TargetUserId.Value) : null;

            return Ok(new CallLogDto
            {
                Id = log.Id,
                CallerId = log.CallerId,
                CallerName = caller?.DisplayName ?? "User",
                CallerAvatar = caller?.AvatarUrl,
                ReceiverId = log.ReceiverId,
                ReceiverName = receiver?.DisplayName,
                ReceiverAvatar = receiver?.AvatarUrl,
                ChatRoomId = log.ChatRoomId,
                CallType = log.CallType,
                Status = log.Status,
                DurationSeconds = log.DurationSeconds,
                StartedAt = log.StartedAt,
                IsOutgoing = true
            });
        }
    }
}
