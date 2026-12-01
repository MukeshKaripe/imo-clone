using System;
using System.Collections.Generic;

namespace ImoServer.Models
{
    public class User
    {
        public int Id { get; set; }
        public string PhoneNumber { get; set; } = string.Empty;
        public string DisplayName { get; set; } = string.Empty;
        public string? AvatarUrl { get; set; }
        public string? Bio { get; set; }
        public bool IsOnline { get; set; }
        public DateTime? LastSeenAt { get; set; }
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

        // Navigation properties
        public ICollection<ChatMember> ChatMemberships { get; set; } = new List<ChatMember>();
        public ICollection<Message> SentMessages { get; set; } = new List<Message>();
        public ICollection<CallLog> OutgoingCalls { get; set; } = new List<CallLog>();
        public ICollection<CallLog> IncomingCalls { get; set; } = new List<CallLog>();
    }
}
