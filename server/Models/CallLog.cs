using System;

namespace ImoServer.Models
{
    public class CallLog
    {
        public int Id { get; set; }

        public int CallerId { get; set; }
        public User Caller { get; set; } = null!;

        public int? ReceiverId { get; set; }
        public User? Receiver { get; set; }

        public int? ChatRoomId { get; set; }
        public ChatRoom? ChatRoom { get; set; }

        public string CallType { get; set; } = "video"; // "audio", "video"
        public string Status { get; set; } = "completed"; // "completed", "missed", "rejected", "busy"
        public int DurationSeconds { get; set; }
        public DateTime StartedAt { get; set; } = DateTime.UtcNow;
        public DateTime? EndedAt { get; set; }
    }
}
