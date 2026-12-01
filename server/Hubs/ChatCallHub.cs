using System;
using System.Collections.Generic;
using System.Linq;
using System.Security.Claims;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using ImoServer.Data;
using ImoServer.DTOs;
using ImoServer.Models;
using ImoServer.Services;

namespace ImoServer.Hubs
{
    [Authorize]
    public class ChatCallHub : Hub
    {
        private readonly AppDbContext _dbContext;
        private readonly IUserPresenceTracker _presenceTracker;

        public ChatCallHub(AppDbContext dbContext, IUserPresenceTracker presenceTracker)
        {
            _dbContext = dbContext;
            _presenceTracker = presenceTracker;
        }

        private int GetCurrentUserId()
        {
            var claim = Context.User?.FindFirst(ClaimTypes.NameIdentifier)?.Value
                ?? Context.User?.FindFirst("nameid")?.Value
                ?? Context.User?.FindFirst("sub")?.Value
                ?? Context.User?.FindFirst("id")?.Value;
            return int.TryParse(claim, out var id) ? id : 0;
        }

        private async Task SendToUserAsync(int targetUserId, string method, object payload)
        {
            var connections = _presenceTracker.GetConnectionsForUser(targetUserId);
            if (connections.Count > 0)
            {
                await Clients.Clients(connections).SendAsync(method, payload);
            }
            else
            {
                await Clients.Group($"user_{targetUserId}").SendAsync(method, payload);
            }
        }

        private async Task<int?> FindOrCreateDirectRoomIdAsync(int userA, int userB)
        {
            if (userA <= 0 || userB <= 0 || userA == userB) return null;

            var existingRoom = await _dbContext.ChatRooms
                .Where(r => !r.IsGroup)
                .Where(r => r.Members.Any(m => m.UserId == userA) && r.Members.Any(m => m.UserId == userB))
                .FirstOrDefaultAsync();

            if (existingRoom != null)
            {
                return existingRoom.Id;
            }

            var newRoom = new ChatRoom
            {
                IsGroup = false,
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow
            };
            newRoom.Members.Add(new ChatMember { UserId = userA, Role = "member" });
            newRoom.Members.Add(new ChatMember { UserId = userB, Role = "member" });

            _dbContext.ChatRooms.Add(newRoom);
            await _dbContext.SaveChangesAsync();

            // Add online connections of both users to the new room group
            foreach (var connId in _presenceTracker.GetConnectionsForUser(userA).Concat(_presenceTracker.GetConnectionsForUser(userB)))
            {
                await Groups.AddToGroupAsync(connId, $"room_{newRoom.Id}");
            }

            return newRoom.Id;
        }

        private async Task LogAndBroadcastCallEventAsync(
            int callerId,
            int? receiverId,
            int? chatRoomId,
            string callType,
            string status,
            int durationSeconds)
        {
            var normalizedType = (callType ?? "video").ToLower() == "audio" ? "audio" : "video";
            var normalizedStatus = (status ?? "completed").ToLower();
            var endedAt = DateTime.UtcNow;
            var startedAt = durationSeconds > 0 ? endedAt.AddSeconds(-durationSeconds) : endedAt;

            int? targetRoomId = chatRoomId.HasValue && chatRoomId.Value > 0 ? chatRoomId.Value : null;
            if (!targetRoomId.HasValue && receiverId.HasValue && receiverId.Value > 0)
            {
                targetRoomId = await FindOrCreateDirectRoomIdAsync(callerId, receiverId.Value);
            }

            var log = new CallLog
            {
                CallerId = callerId,
                ReceiverId = receiverId.HasValue && receiverId.Value > 0 ? receiverId.Value : null,
                ChatRoomId = targetRoomId,
                CallType = normalizedType,
                Status = normalizedStatus,
                DurationSeconds = durationSeconds,
                StartedAt = startedAt,
                EndedAt = endedAt
            };
            _dbContext.CallLogs.Add(log);

            if (targetRoomId.HasValue)
            {
                var caller = await _dbContext.Users.FindAsync(callerId);
                var mins = durationSeconds / 60;
                var secs = durationSeconds % 60;
                var durationStr = $"{mins:D2}:{secs:D2}";
                var label = normalizedType == "audio" ? "Voice Call" : "Video Call";
                var icon = normalizedType == "audio" ? "📞" : "📹";

                string content = normalizedStatus switch
                {
                    "completed" => $"{icon} {label} • {durationStr}",
                    "canceled" => $"📵 {label} • Canceled",
                    "rejected" => $"❌ {label} • Declined",
                    "missed" => $"⚠️ Missed {label}",
                    "started" => $"{icon} Group {label} started",
                    _ => $"{icon} {label}"
                };

                var callMsg = new Message
                {
                    ChatRoomId = targetRoomId.Value,
                    SenderId = callerId,
                    Content = content,
                    MessageType = "call",
                    MediaUrl = $"{normalizedType}:{normalizedStatus}",
                    DurationSeconds = durationSeconds,
                    CreatedAt = endedAt,
                    IsRead = false
                };
                _dbContext.Messages.Add(callMsg);

                var room = await _dbContext.ChatRooms.FindAsync(targetRoomId.Value);
                if (room != null)
                {
                    room.LastMessagePreview = content;
                    room.LastMessageAt = endedAt;
                    room.UpdatedAt = endedAt;
                }

                await _dbContext.SaveChangesAsync();

                var messageDto = new MessageDto
                {
                    Id = callMsg.Id,
                    ChatRoomId = callMsg.ChatRoomId,
                    SenderId = callMsg.SenderId,
                    SenderName = caller?.DisplayName ?? "Family Member",
                    SenderAvatar = caller?.AvatarUrl,
                    Content = callMsg.Content,
                    MessageType = callMsg.MessageType,
                    MediaUrl = callMsg.MediaUrl,
                    DurationSeconds = callMsg.DurationSeconds,
                    IsRead = false,
                    CreatedAt = callMsg.CreatedAt
                };

                await Clients.Group($"room_{targetRoomId.Value}").SendAsync("ReceiveMessage", messageDto);

                var memberUserIds = await _dbContext.ChatMembers
                    .Where(cm => cm.ChatRoomId == targetRoomId.Value)
                    .Select(cm => cm.UserId)
                    .ToListAsync();

                foreach (var memberId in memberUserIds)
                {
                    await Clients.Group($"user_{memberId}").SendAsync("ReceiveMessage", messageDto);
                }
            }
            else
            {
                await _dbContext.SaveChangesAsync();
            }
        }

        public override async Task OnConnectedAsync()
        {
            var userId = GetCurrentUserId();
            Console.WriteLine($"[ChatCallHub] OnConnectedAsync: userId={userId}, connId={Context.ConnectionId}");
            if (userId > 0)
            {
                // Add to user-specific group
                await Groups.AddToGroupAsync(Context.ConnectionId, $"user_{userId}");

                // Track presence
                var isFirstConnection = _presenceTracker.UserConnected(userId, Context.ConnectionId);
                if (isFirstConnection)
                {
                    var user = await _dbContext.Users.FindAsync(userId);
                    if (user != null)
                    {
                        user.IsOnline = true;
                        await _dbContext.SaveChangesAsync();
                    }

                    // Notify all users about presence update
                    await Clients.Others.SendAsync("UserPresenceChanged", new
                    {
                        UserId = userId,
                        IsOnline = true,
                        LastSeenAt = (DateTime?)null
                    });
                }

                // Add to all chat rooms user belongs to
                var roomIds = await _dbContext.ChatMembers
                    .Where(cm => cm.UserId == userId)
                    .Select(cm => cm.ChatRoomId)
                    .ToListAsync();

                foreach (var roomId in roomIds)
                {
                    await Groups.AddToGroupAsync(Context.ConnectionId, $"room_{roomId}");
                }

                // Mark any undelivered messages in this user's rooms as delivered and notify senders
                if (roomIds.Count > 0)
                {
                    var undelivered = await _dbContext.Messages
                        .Where(m => roomIds.Contains(m.ChatRoomId) && m.SenderId != userId && !m.IsDelivered)
                        .ToListAsync();

                    if (undelivered.Count > 0)
                    {
                        foreach (var msg in undelivered)
                        {
                            msg.IsDelivered = true;
                        }
                        await _dbContext.SaveChangesAsync();

                        var groupedBySender = undelivered
                            .GroupBy(m => new { m.ChatRoomId, m.SenderId });

                        foreach (var grp in groupedBySender)
                        {
                            await SendToUserAsync(grp.Key.SenderId, "MessageDelivered", new
                            {
                                ChatRoomId = grp.Key.ChatRoomId,
                                MessageIds = grp.Select(m => m.Id).ToList()
                            });
                        }
                    }
                }
            }

            await base.OnConnectedAsync();
        }

        public override async Task OnDisconnectedAsync(Exception? exception)
        {
            var userId = GetCurrentUserId();
            if (userId > 0)
            {
                var isLastConnection = _presenceTracker.UserDisconnected(userId, Context.ConnectionId);
                if (isLastConnection)
                {
                    var lastSeen = DateTime.UtcNow;
                    var user = await _dbContext.Users.FindAsync(userId);
                    if (user != null)
                    {
                        user.IsOnline = false;
                        user.LastSeenAt = lastSeen;
                        await _dbContext.SaveChangesAsync();
                    }

                    // Broadcast offline presence
                    await Clients.Others.SendAsync("UserPresenceChanged", new
                    {
                        UserId = userId,
                        IsOnline = false,
                        LastSeenAt = lastSeen
                    });
                }
            }

            await base.OnDisconnectedAsync(exception);
        }

        // --- Real-Time Messaging & Chat Operations ---

        public async Task<MessageDto?> SendMessage(SendMessageRequest request)
        {
            var userId = GetCurrentUserId();
            if (userId <= 0) return null;

            // Verify membership
            var isMember = await _dbContext.ChatMembers
                .AnyAsync(cm => cm.ChatRoomId == request.ChatRoomId && cm.UserId == userId);
            if (!isMember) return null;

            var user = await _dbContext.Users.FindAsync(userId);
            if (user == null) return null;

            // Ensure current connection is in room group
            await Groups.AddToGroupAsync(Context.ConnectionId, $"room_{request.ChatRoomId}");

            // Determine if any recipient in this room is currently online
            var recipientIds = await _dbContext.ChatMembers
                .Where(cm => cm.ChatRoomId == request.ChatRoomId && cm.UserId != userId)
                .Select(cm => cm.UserId)
                .ToListAsync();
            var anyRecipientOnline = recipientIds.Any(id => _presenceTracker.IsUserOnline(id));

            var message = new Message
            {
                ChatRoomId = request.ChatRoomId,
                SenderId = userId,
                Content = request.Content ?? string.Empty,
                MessageType = request.MessageType ?? "text",
                MediaUrl = request.MediaUrl,
                DurationSeconds = request.DurationSeconds,
                ReplyToMessageId = request.ReplyToMessageId,
                CreatedAt = DateTime.UtcNow,
                IsDelivered = anyRecipientOnline,
                IsRead = false
            };

            _dbContext.Messages.Add(message);

            // Update chat room preview
            var room = await _dbContext.ChatRooms.FindAsync(request.ChatRoomId);
            if (room != null)
            {
                string preview = request.MessageType switch
                {
                    "image" => "📷 Photo",
                    "audio" => "🎤 Voice message",
                    "video" => "📹 Video",
                    "file" => "📎 Document",
                    "call" => "📞 Call",
                    _ => request.Content ?? string.Empty
                };
                room.LastMessagePreview = preview;
                room.LastMessageAt = message.CreatedAt;
                room.UpdatedAt = message.CreatedAt;
            }

            await _dbContext.SaveChangesAsync();

            // Populate reply preview if present
            ReplyMessageDto? replyDto = null;
            if (message.ReplyToMessageId.HasValue)
            {
                var replyMsg = await _dbContext.Messages
                    .Include(m => m.Sender)
                    .FirstOrDefaultAsync(m => m.Id == message.ReplyToMessageId.Value);

                if (replyMsg != null)
                {
                    replyDto = new ReplyMessageDto
                    {
                        Id = replyMsg.Id,
                        SenderName = replyMsg.Sender.DisplayName,
                        Content = replyMsg.Content,
                        MessageType = replyMsg.MessageType
                    };
                }
            }

            var messageDto = new MessageDto
            {
                Id = message.Id,
                ChatRoomId = message.ChatRoomId,
                SenderId = message.SenderId,
                SenderName = user.DisplayName,
                SenderAvatar = user.AvatarUrl,
                Content = message.Content,
                MessageType = message.MessageType,
                MediaUrl = message.MediaUrl,
                DurationSeconds = message.DurationSeconds,
                ReplyToMessageId = message.ReplyToMessageId,
                ReplyToMessage = replyDto,
                IsDelivered = message.IsDelivered,
                IsRead = false,
                CreatedAt = message.CreatedAt
            };

            // Broadcast to room group
            await Clients.Group($"room_{request.ChatRoomId}").SendAsync("ReceiveMessage", messageDto);

            // Also broadcast directly to all member user channels and ensure room group membership
            var memberUserIds = await _dbContext.ChatMembers
                .Where(cm => cm.ChatRoomId == request.ChatRoomId)
                .Select(cm => cm.UserId)
                .ToListAsync();

            foreach (var memberId in memberUserIds)
            {
                foreach (var connId in _presenceTracker.GetConnectionsForUser(memberId))
                {
                    await Groups.AddToGroupAsync(connId, $"room_{request.ChatRoomId}");
                }
                await Clients.Group($"user_{memberId}").SendAsync("ReceiveMessage", messageDto);
            }

            if (anyRecipientOnline)
            {
                await SendToUserAsync(userId, "MessageDelivered", new
                {
                    ChatRoomId = request.ChatRoomId,
                    MessageIds = new[] { message.Id }
                });
            }

            return messageDto;
        }

        public async Task SendTyping(int chatRoomId, bool isTyping)
        {
            var userId = GetCurrentUserId();
            if (userId <= 0) return;

            var user = await _dbContext.Users.FindAsync(userId);
            if (user == null) return;

            var typingPayload = new
            {
                ChatRoomId = chatRoomId,
                UserId = userId,
                UserName = user.DisplayName,
                IsTyping = isTyping
            };

            await Clients.OthersInGroup($"room_{chatRoomId}").SendAsync("UserTyping", typingPayload);

            var memberUserIds = await _dbContext.ChatMembers
                .Where(cm => cm.ChatRoomId == chatRoomId && cm.UserId != userId)
                .Select(cm => cm.UserId)
                .ToListAsync();

            foreach (var memberId in memberUserIds)
            {
                await Clients.Group($"user_{memberId}").SendAsync("UserTyping", typingPayload);
            }
        }

        public async Task MarkMessagesRead(int chatRoomId, int messageId)
        {
            var userId = GetCurrentUserId();
            if (userId <= 0) return;

            var member = await _dbContext.ChatMembers
                .FirstOrDefaultAsync(cm => cm.ChatRoomId == chatRoomId && cm.UserId == userId);

            if (member != null)
            {
                member.LastReadMessageId = messageId;

                // Update unread messages sent by others
                var unreadMessages = await _dbContext.Messages
                    .Where(m => m.ChatRoomId == chatRoomId && m.SenderId != userId && !m.IsRead && m.Id <= messageId)
                    .ToListAsync();

                foreach (var msg in unreadMessages)
                {
                    msg.IsDelivered = true;
                    msg.IsRead = true;
                }

                await _dbContext.SaveChangesAsync();

                var readPayload = new
                {
                    ChatRoomId = chatRoomId,
                    ReaderId = userId,
                    UserId = userId,
                    LastReadMessageId = messageId,
                    MessageId = messageId
                };

                await Clients.OthersInGroup($"room_{chatRoomId}").SendAsync("MessagesRead", readPayload);

                var memberUserIds = await _dbContext.ChatMembers
                    .Where(cm => cm.ChatRoomId == chatRoomId && cm.UserId != userId)
                    .Select(cm => cm.UserId)
                    .ToListAsync();

                foreach (var memberId in memberUserIds)
                {
                    await Clients.Group($"user_{memberId}").SendAsync("MessagesRead", readPayload);
                }
            }
        }

        // --- 1-on-1 WebRTC Signaling ---

        public async Task<bool> CallUser(int targetUserId, string callType, object offer, int? chatRoomId)
        {
            var callerId = GetCurrentUserId();
            var targetConnections = _presenceTracker.GetConnectionsForUser(targetUserId);
            Console.WriteLine($"[ChatCallHub] CallUser: callerId={callerId}, targetUserId={targetUserId}, callType={callType}, chatRoomId={chatRoomId}, targetConnections={targetConnections.Count}");

            if (callerId <= 0) return false;

            var caller = await _dbContext.Users.FindAsync(callerId);
            if (caller == null) return false;

            var payload = new
            {
                CallerId = callerId,
                CallerName = caller.DisplayName,
                CallerAvatar = caller.AvatarUrl,
                CallerPhone = caller.PhoneNumber,
                CallType = callType, // "audio" or "video"
                Offer = offer,
                ChatRoomId = chatRoomId
            };

            // Route incoming call signal directly to all active ConnectionIds for the receiver
            await SendToUserAsync(targetUserId, "IncomingCall", payload);
            return targetConnections.Count > 0;
        }

        public async Task AcceptCall(int callerUserId, object answer)
        {
            var receiverId = GetCurrentUserId();
            Console.WriteLine($"[ChatCallHub] AcceptCall: receiverId={receiverId}, callerUserId={callerUserId}");
            if (receiverId <= 0) return;

            var receiver = await _dbContext.Users.FindAsync(receiverId);
            if (receiver == null) return;

            await SendToUserAsync(callerUserId, "CallAccepted", new
            {
                ReceiverId = receiverId,
                ReceiverName = receiver.DisplayName,
                ReceiverAvatar = receiver.AvatarUrl,
                Answer = answer
            });
        }

        public async Task RejectCall(int callerUserId, string reason, string? callType = null, int? chatRoomId = null)
        {
            var receiverId = GetCurrentUserId();
            Console.WriteLine($"[ChatCallHub] RejectCall: receiverId={receiverId}, callerUserId={callerUserId}, reason={reason}");
            if (receiverId <= 0) return;

            var status = string.Equals(reason, "missed", StringComparison.OrdinalIgnoreCase)
                ? "missed"
                : "rejected";

            await LogAndBroadcastCallEventAsync(
                callerUserId,
                receiverId,
                chatRoomId,
                callType ?? "audio",
                status,
                0
            );

            await SendToUserAsync(callerUserId, "CallRejected", new
            {
                ReceiverId = receiverId,
                Reason = reason
            });
        }

        public async Task EndCall(int targetUserId, int durationSeconds, string callType, int? chatRoomId, string? status = null)
        {
            var currentUserId = GetCurrentUserId();
            Console.WriteLine($"[ChatCallHub] EndCall: currentUserId={currentUserId}, targetUserId={targetUserId}, duration={durationSeconds}, callType={callType}, status={status}");
            if (currentUserId <= 0) return;

            var resolvedStatus = !string.IsNullOrWhiteSpace(status)
                ? status.ToLower()
                : (durationSeconds > 0 ? "completed" : "canceled");

            await LogAndBroadcastCallEventAsync(
                currentUserId,
                targetUserId > 0 ? targetUserId : null,
                chatRoomId,
                callType ?? "video",
                resolvedStatus,
                durationSeconds
            );

            // Notify peer
            if (targetUserId > 0)
            {
                await SendToUserAsync(targetUserId, "CallEnded", new
                {
                    UserId = currentUserId,
                    DurationSeconds = durationSeconds,
                    Status = resolvedStatus
                });
            }
        }

        public async Task SendIceCandidate(int targetUserId, object candidate)
        {
            var senderId = GetCurrentUserId();
            Console.WriteLine($"[ChatCallHub] SendIceCandidate: senderId={senderId}, targetUserId={targetUserId}");
            if (senderId <= 0) return;

            await SendToUserAsync(targetUserId, "ReceiveIceCandidate", new
            {
                SenderId = senderId,
                Candidate = candidate
            });
        }

        // --- Group WebRTC Mesh Calling ---

        public async Task JoinGroupCall(int chatRoomId, string callType)
        {
            var userId = GetCurrentUserId();
            if (userId <= 0) return;

            var user = await _dbContext.Users.FindAsync(userId);
            if (user == null) return;

            // Add to room's active call group in SignalR
            await Groups.AddToGroupAsync(Context.ConnectionId, $"groupcall_{chatRoomId}");

            // Fetch existing participants in the call
            var existingUserIds = _presenceTracker.GetGroupCallParticipants(chatRoomId)
                .Where(id => id != userId)
                .ToList();

            var existingParticipants = await _dbContext.Users
                .Where(u => existingUserIds.Contains(u.Id))
                .Select(u => new
                {
                    UserId = u.Id,
                    DisplayName = u.DisplayName,
                    AvatarUrl = u.AvatarUrl
                })
                .ToListAsync();

            // Register current user as active in this group call
            _presenceTracker.JoinGroupCall(chatRoomId, userId);

            if (existingUserIds.Count == 0)
            {
                await LogAndBroadcastCallEventAsync(userId, null, chatRoomId, callType, "started", 0);
            }

            // Notify existing participants that a new peer joined
            await Clients.OthersInGroup($"groupcall_{chatRoomId}").SendAsync("UserJoinedGroupCall", new
            {
                ChatRoomId = chatRoomId,
                UserId = userId,
                DisplayName = user.DisplayName,
                AvatarUrl = user.AvatarUrl,
                CallType = callType
            });

            // Send caller the list of existing participants to initiate mesh peer connections
            await Clients.Caller.SendAsync("ExistingGroupCallParticipants", new
            {
                ChatRoomId = chatRoomId,
                Participants = existingParticipants
            });
        }

        public async Task SendGroupSignal(int chatRoomId, int targetUserId, object signal)
        {
            var senderId = GetCurrentUserId();
            if (senderId <= 0) return;

            var sender = await _dbContext.Users.FindAsync(senderId);
            if (sender == null) return;

            // Target user receives signal directly with sender info
            await Clients.Group($"user_{targetUserId}").SendAsync("ReceiveGroupSignal", new
            {
                ChatRoomId = chatRoomId,
                SenderId = senderId,
                SenderName = sender.DisplayName,
                SenderAvatar = sender.AvatarUrl,
                Signal = signal
            });
        }

        public async Task LeaveGroupCall(int chatRoomId, int durationSeconds = 0, string callType = "video")
        {
            var userId = GetCurrentUserId();
            if (userId <= 0) return;

            _presenceTracker.LeaveGroupCall(chatRoomId, userId);
            await Groups.RemoveFromGroupAsync(Context.ConnectionId, $"groupcall_{chatRoomId}");

            await Clients.OthersInGroup($"groupcall_{chatRoomId}").SendAsync("UserLeftGroupCall", new
            {
                ChatRoomId = chatRoomId,
                UserId = userId
            });

            if (_presenceTracker.GetGroupCallParticipants(chatRoomId).Count == 0)
            {
                await LogAndBroadcastCallEventAsync(userId, null, chatRoomId, callType, "completed", durationSeconds);
            }
        }
    }
}
