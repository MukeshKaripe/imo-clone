using System;
using System.Collections.Generic;

namespace ImoServer.DTOs
{
    public class CreateGroupRequest
    {
        public string Name { get; set; } = string.Empty;
        public string? AvatarUrl { get; set; }
        public List<int> MemberIds { get; set; } = new();
    }

    public class SendMessageRequest
    {
        public int ChatRoomId { get; set; }
        public string Content { get; set; } = string.Empty;
        public string MessageType { get; set; } = "text"; // "text", "image", "audio", "video", "file", "call"
        public string? MediaUrl { get; set; }
        public int? DurationSeconds { get; set; }
        public int? ReplyToMessageId { get; set; }
    }

    public class MessageDto
    {
        public int Id { get; set; }
        public int ChatRoomId { get; set; }
        public int SenderId { get; set; }
        public string SenderName { get; set; } = string.Empty;
        public string? SenderAvatar { get; set; }
        public string Content { get; set; } = string.Empty;
        public string MessageType { get; set; } = "text";
        public string? MediaUrl { get; set; }
        public int? DurationSeconds { get; set; }
        public int? ReplyToMessageId { get; set; }
        public ReplyMessageDto? ReplyToMessage { get; set; }
        public bool IsDelivered { get; set; }
        public bool IsRead { get; set; }
        public DateTime CreatedAt { get; set; }
    }

    public class ReplyMessageDto
    {
        public int Id { get; set; }
        public string SenderName { get; set; } = string.Empty;
        public string Content { get; set; } = string.Empty;
        public string MessageType { get; set; } = "text";
    }

    public class ChatRoomDto
    {
        public int Id { get; set; }
        public string Name { get; set; } = string.Empty;
        public bool IsGroup { get; set; }
        public string? AvatarUrl { get; set; }
        public string? LastMessagePreview { get; set; }
        public DateTime? LastMessageAt { get; set; }
        public int UnreadCount { get; set; }
        public bool IsOnline { get; set; }
        public DateTime? LastSeenAt { get; set; }
        public int? DirectUserId { get; set; }
        public List<UserDto> Members { get; set; } = new();
    }
}
