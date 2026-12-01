using System;

namespace ImoServer.Models
{
    public class ChatMember
    {
        public int Id { get; set; }
        public int ChatRoomId { get; set; }
        public ChatRoom ChatRoom { get; set; } = null!;

        public int UserId { get; set; }
        public User User { get; set; } = null!;

        public string Role { get; set; } = "member"; // "admin", "member"
        public int? LastReadMessageId { get; set; }
        public DateTime JoinedAt { get; set; } = DateTime.UtcNow;
    }
}
