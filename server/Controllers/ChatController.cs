using System;
using System.IO;
using System.Linq;
using System.Security.Claims;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using ImoServer.Data;
using ImoServer.DTOs;
using ImoServer.Hubs;
using ImoServer.Models;
using ImoServer.Services;

namespace ImoServer.Controllers
{
    [Authorize]
    [ApiController]
    [Route("api/[controller]")]
    public class ChatController : ControllerBase
    {
        private readonly AppDbContext _dbContext;
        private readonly IUserPresenceTracker _presenceTracker;
        private readonly IWebHostEnvironment _env;
        private readonly IHubContext<ChatCallHub> _hubContext;

        public ChatController(
            AppDbContext dbContext,
            IUserPresenceTracker presenceTracker,
            IWebHostEnvironment env,
            IHubContext<ChatCallHub> hubContext)
        {
            _dbContext = dbContext;
            _presenceTracker = presenceTracker;
            _env = env;
            _hubContext = hubContext;
        }

        private async Task EnrollAndNotifyRoomMembersAsync(ChatRoom room, int creatorId)
        {
            foreach (var member in room.Members)
            {
                var connections = _presenceTracker.GetConnectionsForUser(member.UserId);
                foreach (var connId in connections)
                {
                    await _hubContext.Groups.AddToGroupAsync(connId, $"room_{room.Id}");
                }

                if (member.UserId != creatorId && connections.Count > 0)
                {
                    await _hubContext.Clients.Clients(connections).SendAsync("ChatRoomCreated", new
                    {
                        ChatRoomId = room.Id,
                        IsGroup = room.IsGroup
                    });
                }
            }
        }

        private int GetCurrentUserId()
        {
            var claim = User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
            return int.TryParse(claim, out var id) ? id : 0;
        }

        [HttpGet("rooms")]
        public async Task<ActionResult> GetUserRooms()
        {
            var userId = GetCurrentUserId();

            var memberships = await _dbContext.ChatMembers
                .Where(cm => cm.UserId == userId)
                .Include(cm => cm.ChatRoom)
                    .ThenInclude(cr => cr.Members)
                        .ThenInclude(m => m.User)
                .OrderByDescending(cm => cm.ChatRoom.LastMessageAt ?? cm.ChatRoom.UpdatedAt)
                .ToListAsync();

            var result = new List<ChatRoomDto>();

            foreach (var m in memberships)
            {
                var room = m.ChatRoom;
                var otherMembers = room.Members
                    .Where(member => member.UserId != userId)
                    .Select(member => member.User)
                    .ToList();

                string roomName = room.Name ?? string.Empty;
                string? roomAvatar = room.AvatarUrl;
                bool isOnline = false;
                DateTime? lastSeen = null;
                int? directUserId = null;

                if (!room.IsGroup && otherMembers.Count > 0)
                {
                    var peer = otherMembers.First();
                    roomName = peer.DisplayName;
                    roomAvatar = peer.AvatarUrl;
                    isOnline = _presenceTracker.IsUserOnline(peer.Id);
                    lastSeen = peer.LastSeenAt;
                    directUserId = peer.Id;
                }

                // Calculate unread count
                var lastReadId = m.LastReadMessageId ?? 0;
                var unreadCount = await _dbContext.Messages
                    .CountAsync(msg => msg.ChatRoomId == room.Id && msg.SenderId != userId && msg.Id > lastReadId);

                result.Add(new ChatRoomDto
                {
                    Id = room.Id,
                    Name = roomName,
                    IsGroup = room.IsGroup,
                    AvatarUrl = roomAvatar,
                    LastMessagePreview = room.LastMessagePreview,
                    LastMessageAt = room.LastMessageAt,
                    UnreadCount = unreadCount,
                    IsOnline = isOnline,
                    LastSeenAt = lastSeen,
                    DirectUserId = directUserId,
                    Members = room.Members.Select(mem => new UserDto
                    {
                        Id = mem.User.Id,
                        DisplayName = mem.User.DisplayName,
                        PhoneNumber = mem.User.PhoneNumber,
                        AvatarUrl = mem.User.AvatarUrl,
                        IsOnline = _presenceTracker.IsUserOnline(mem.User.Id),
                        LastSeenAt = mem.User.LastSeenAt
                    }).ToList()
                });
            }

            return Ok(result);
        }

        [HttpPost("rooms/direct/{targetUserId}")]
        public async Task<ActionResult<ChatRoomDto>> GetOrCreateDirectRoom(int targetUserId)
        {
            var userId = GetCurrentUserId();
            if (userId == targetUserId)
            {
                return BadRequest(new { message = "Cannot start a direct chat with yourself." });
            }

            var targetUser = await _dbContext.Users.FindAsync(targetUserId);
            if (targetUser == null) return NotFound(new { message = "User not found." });

            // Check if direct room already exists
            var existingRoomId = await _dbContext.ChatMembers
                .Where(cm => cm.UserId == userId && !cm.ChatRoom.IsGroup)
                .Select(cm => cm.ChatRoomId)
                .Where(roomId => _dbContext.ChatMembers.Any(cm2 => cm2.ChatRoomId == roomId && cm2.UserId == targetUserId))
                .FirstOrDefaultAsync();

            ChatRoom room;

            if (existingRoomId > 0)
            {
                room = await _dbContext.ChatRooms
                    .Include(r => r.Members)
                        .ThenInclude(m => m.User)
                    .FirstAsync(r => r.Id == existingRoomId);
            }
            else
            {
                // Create new direct room
                room = new ChatRoom
                {
                    IsGroup = false,
                    CreatedAt = DateTime.UtcNow,
                    UpdatedAt = DateTime.UtcNow
                };

                room.Members.Add(new ChatMember { UserId = userId, Role = "member" });
                room.Members.Add(new ChatMember { UserId = targetUserId, Role = "member" });

                _dbContext.ChatRooms.Add(room);
                await _dbContext.SaveChangesAsync();

                // Reload to include navigation
                room = await _dbContext.ChatRooms
                    .Include(r => r.Members)
                        .ThenInclude(m => m.User)
                    .FirstAsync(r => r.Id == room.Id);

                await EnrollAndNotifyRoomMembersAsync(room, userId);
            }

            return Ok(new ChatRoomDto
            {
                Id = room.Id,
                Name = targetUser.DisplayName,
                IsGroup = false,
                AvatarUrl = targetUser.AvatarUrl,
                LastMessagePreview = room.LastMessagePreview,
                LastMessageAt = room.LastMessageAt,
                UnreadCount = 0,
                IsOnline = _presenceTracker.IsUserOnline(targetUser.Id),
                LastSeenAt = targetUser.LastSeenAt,
                DirectUserId = targetUser.Id,
                Members = room.Members.Select(m => new UserDto
                {
                    Id = m.User.Id,
                    DisplayName = m.User.DisplayName,
                    PhoneNumber = m.User.PhoneNumber,
                    AvatarUrl = m.User.AvatarUrl,
                    IsOnline = _presenceTracker.IsUserOnline(m.User.Id),
                    LastSeenAt = m.User.LastSeenAt
                }).ToList()
            });
        }

        [HttpPost("rooms/group")]
        public async Task<ActionResult<ChatRoomDto>> CreateGroupRoom([FromBody] CreateGroupRequest request)
        {
            var userId = GetCurrentUserId();
            if (string.IsNullOrWhiteSpace(request.Name))
            {
                return BadRequest(new { message = "Group name is required." });
            }

            var group = new ChatRoom
            {
                Name = request.Name.Trim(),
                IsGroup = true,
                AvatarUrl = request.AvatarUrl,
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow,
                LastMessagePreview = "Group created"
            };

            // Add creator as admin
            group.Members.Add(new ChatMember
            {
                UserId = userId,
                Role = "admin"
            });

            // Add other members
            if (request.MemberIds != null)
            {
                foreach (var memberId in request.MemberIds.Distinct().Where(id => id != userId))
                {
                    var exists = await _dbContext.Users.AnyAsync(u => u.Id == memberId);
                    if (exists)
                    {
                        group.Members.Add(new ChatMember
                        {
                            UserId = memberId,
                            Role = "member"
                        });
                    }
                }
            }

            _dbContext.ChatRooms.Add(group);
            await _dbContext.SaveChangesAsync();

            // Reload group
            var created = await _dbContext.ChatRooms
                .Include(r => r.Members)
                    .ThenInclude(m => m.User)
                .FirstAsync(r => r.Id == group.Id);

            await EnrollAndNotifyRoomMembersAsync(created, userId);

            return Ok(new ChatRoomDto
            {
                Id = created.Id,
                Name = created.Name ?? "Group",
                IsGroup = true,
                AvatarUrl = created.AvatarUrl,
                LastMessagePreview = created.LastMessagePreview,
                LastMessageAt = created.LastMessageAt,
                UnreadCount = 0,
                IsOnline = false,
                Members = created.Members.Select(m => new UserDto
                {
                    Id = m.User.Id,
                    DisplayName = m.User.DisplayName,
                    PhoneNumber = m.User.PhoneNumber,
                    AvatarUrl = m.User.AvatarUrl,
                    IsOnline = _presenceTracker.IsUserOnline(m.User.Id),
                    LastSeenAt = m.User.LastSeenAt
                }).ToList()
            });
        }

        [HttpGet("rooms/{roomId}/messages")]
        public async Task<ActionResult> GetRoomMessages(int roomId, [FromQuery] int limit = 50, [FromQuery] int beforeId = 0)
        {
            var userId = GetCurrentUserId();
            var isMember = await _dbContext.ChatMembers.AnyAsync(cm => cm.ChatRoomId == roomId && cm.UserId == userId);
            if (!isMember) return Forbid();

            var query = _dbContext.Messages
                .Where(m => m.ChatRoomId == roomId)
                .Include(m => m.Sender)
                .Include(m => m.ReplyToMessage)
                    .ThenInclude(r => r!.Sender);

            var filteredQuery = beforeId > 0
                ? query.Where(m => m.Id < beforeId)
                : query;

            var messages = await filteredQuery
                .OrderByDescending(m => m.Id)
                .Take(limit)
                .Select(m => new MessageDto
                {
                    Id = m.Id,
                    ChatRoomId = m.ChatRoomId,
                    SenderId = m.SenderId,
                    SenderName = m.Sender.DisplayName,
                    SenderAvatar = m.Sender.AvatarUrl,
                    Content = m.Content,
                    MessageType = m.MessageType,
                    MediaUrl = m.MediaUrl,
                    DurationSeconds = m.DurationSeconds,
                    ReplyToMessageId = m.ReplyToMessageId,
                    ReplyToMessage = m.ReplyToMessage != null ? new ReplyMessageDto
                    {
                        Id = m.ReplyToMessage.Id,
                        SenderName = m.ReplyToMessage.Sender.DisplayName,
                        Content = m.ReplyToMessage.Content,
                        MessageType = m.ReplyToMessage.MessageType
                    } : null,
                    IsDelivered = m.IsDelivered,
                    IsRead = m.IsRead,
                    CreatedAt = m.CreatedAt
                })
                .ToListAsync();

            // Order ascending chronologically for chat flow
            messages.Reverse();
            return Ok(messages);
        }

        [HttpPost("upload")]
        public async Task<ActionResult> UploadMedia(IFormFile file)
        {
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
            var uniqueFileName = $"{Guid.NewGuid():N}{ext}";
            var filePath = Path.Combine(uploadsDir, uniqueFileName);

            using (var stream = new FileStream(filePath, FileMode.Create))
            {
                await file.CopyToAsync(stream);
            }

            var mediaUrl = $"/uploads/{uniqueFileName}";
            return Ok(new { url = mediaUrl, fileName = file.FileName, size = file.Length });
        }
    }
}
