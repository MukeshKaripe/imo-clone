using System;

namespace ImoServer.DTOs
{
    public class InitiateCallRequest
    {
        public int? TargetUserId { get; set; }
        public int? ChatRoomId { get; set; }
        public string CallType { get; set; } = "video"; // "audio", "video"
    }

    public class EndCallRequest
    {
        public int? CallLogId { get; set; }
        public int? TargetUserId { get; set; }
        public int? ChatRoomId { get; set; }
        public string CallType { get; set; } = "video";
        public string Status { get; set; } = "completed"; // "completed", "missed", "rejected"
        public int DurationSeconds { get; set; }
    }

    public class CallLogDto
    {
        public int Id { get; set; }
        public int CallerId { get; set; }
        public string CallerName { get; set; } = string.Empty;
        public string? CallerAvatar { get; set; }
        public int? ReceiverId { get; set; }
        public string? ReceiverName { get; set; }
        public string? ReceiverAvatar { get; set; }
        public int? ChatRoomId { get; set; }
        public string CallType { get; set; } = "video";
        public string Status { get; set; } = "completed";
        public int DurationSeconds { get; set; }
        public DateTime StartedAt { get; set; }
        public bool IsOutgoing { get; set; }
    }
}
