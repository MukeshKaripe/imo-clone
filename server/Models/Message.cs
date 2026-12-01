using System;

namespace ImoServer.Models
{
    public class Message
    {
        public int Id { get; set; }
        public int ChatRoomId { get; set; }
        public ChatRoom ChatRoom { get; set; } = null!;

        public int SenderId { get; set; }
        public User Sender { get; set; } = null!;

        public string Content { get; set; } = string.Empty;
        public string MessageType { get; set; } = "text"; // "text", "image", "audio", "video", "file", "call"
        public string? MediaUrl { get; set; }
        public int? DurationSeconds { get; set; } // For voice notes

        public int? ReplyToMessageId { get; set; }
        public Message? ReplyToMessage { get; set; }

        public bool IsDelivered { get; set; } = false;
        public bool IsRead { get; set; }
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    }
}
