using Microsoft.EntityFrameworkCore;
using ImoServer.Models;

namespace ImoServer.Data
{
    public class AppDbContext : DbContext
    {
        public AppDbContext(DbContextOptions<AppDbContext> options) : base(options)
        {
        }

        public DbSet<User> Users => Set<User>();
        public DbSet<ChatRoom> ChatRooms => Set<ChatRoom>();
        public DbSet<ChatMember> ChatMembers => Set<ChatMember>();
        public DbSet<Message> Messages => Set<Message>();
        public DbSet<CallLog> CallLogs => Set<CallLog>();

        protected override void OnModelCreating(ModelBuilder modelBuilder)
        {
            base.OnModelCreating(modelBuilder);

            // User configuration
            modelBuilder.Entity<User>(entity =>
            {
                entity.HasIndex(u => u.PhoneNumber).IsUnique();
            });

            // ChatMember unique composite key
            modelBuilder.Entity<ChatMember>(entity =>
            {
                entity.HasIndex(cm => new { cm.ChatRoomId, cm.UserId }).IsUnique();

                entity.HasOne(cm => cm.ChatRoom)
                    .WithMany(cr => cr.Members)
                    .HasForeignKey(cm => cm.ChatRoomId)
                    .OnDelete(DeleteBehavior.Cascade);

                entity.HasOne(cm => cm.User)
                    .WithMany(u => u.ChatMemberships)
                    .HasForeignKey(cm => cm.UserId)
                    .OnDelete(DeleteBehavior.Cascade);
            });

            // Message relationships
            modelBuilder.Entity<Message>(entity =>
            {
                entity.HasOne(m => m.ChatRoom)
                    .WithMany(cr => cr.Messages)
                    .HasForeignKey(m => m.ChatRoomId)
                    .OnDelete(DeleteBehavior.Cascade);

                entity.HasOne(m => m.Sender)
                    .WithMany(u => u.SentMessages)
                    .HasForeignKey(m => m.SenderId)
                    .OnDelete(DeleteBehavior.Restrict);

                entity.HasOne(m => m.ReplyToMessage)
                    .WithMany()
                    .HasForeignKey(m => m.ReplyToMessageId)
                    .OnDelete(DeleteBehavior.SetNull);
            });

            // CallLog relationships
            modelBuilder.Entity<CallLog>(entity =>
            {
                entity.HasOne(cl => cl.Caller)
                    .WithMany(u => u.OutgoingCalls)
                    .HasForeignKey(cl => cl.CallerId)
                    .OnDelete(DeleteBehavior.Restrict);

                entity.HasOne(cl => cl.Receiver)
                    .WithMany(u => u.IncomingCalls)
                    .HasForeignKey(cl => cl.ReceiverId)
                    .OnDelete(DeleteBehavior.Restrict);

                entity.HasOne(cl => cl.ChatRoom)
                    .WithMany(cr => cr.CallLogs)
                    .HasForeignKey(cl => cl.ChatRoomId)
                    .OnDelete(DeleteBehavior.SetNull);
            });
        }
    }
}
