using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Linq;

namespace ImoServer.Services
{
    public interface IUserPresenceTracker
    {
        bool UserConnected(int userId, string connectionId);
        bool UserDisconnected(int userId, string connectionId);
        List<string> GetConnectionsForUser(int userId);
        List<int> GetOnlineUsers();
        bool IsUserOnline(int userId);

        // Group call sessions: ChatRoomId -> Set of UserIds in the call
        void JoinGroupCall(int chatRoomId, int userId);
        void LeaveGroupCall(int chatRoomId, int userId);
        List<int> GetGroupCallParticipants(int chatRoomId);
    }

    public class UserPresenceTracker : IUserPresenceTracker
    {
        // UserId -> Set of ConnectionIds
        private readonly ConcurrentDictionary<int, HashSet<string>> _onlineUsers = new();
        // ChatRoomId -> Set of UserIds currently in group call
        private readonly ConcurrentDictionary<int, HashSet<int>> _activeGroupCalls = new();
        private readonly object _lock = new();

        public bool UserConnected(int userId, string connectionId)
        {
            lock (_lock)
            {
                if (!_onlineUsers.ContainsKey(userId))
                {
                    _onlineUsers[userId] = new HashSet<string>();
                }

                _onlineUsers[userId].Add(connectionId);
                // Return true if this is their first connection (transitioned to online)
                return _onlineUsers[userId].Count == 1;
            }
        }

        public bool UserDisconnected(int userId, string connectionId)
        {
            lock (_lock)
            {
                if (!_onlineUsers.ContainsKey(userId))
                {
                    return false;
                }

                _onlineUsers[userId].Remove(connectionId);

                if (_onlineUsers[userId].Count == 0)
                {
                    _onlineUsers.TryRemove(userId, out _);
                    // Return true if they have no connections left (transitioned to offline)
                    return true;
                }

                return false;
            }
        }

        public List<string> GetConnectionsForUser(int userId)
        {
            lock (_lock)
            {
                if (_onlineUsers.TryGetValue(userId, out var connections))
                {
                    return connections.ToList();
                }
                return new List<string>();
            }
        }

        public List<int> GetOnlineUsers()
        {
            lock (_lock)
            {
                return _onlineUsers.Keys.ToList();
            }
        }

        public bool IsUserOnline(int userId)
        {
            lock (_lock)
            {
                return _onlineUsers.ContainsKey(userId) && _onlineUsers[userId].Count > 0;
            }
        }

        public void JoinGroupCall(int chatRoomId, int userId)
        {
            lock (_lock)
            {
                if (!_activeGroupCalls.ContainsKey(chatRoomId))
                {
                    _activeGroupCalls[chatRoomId] = new HashSet<int>();
                }
                _activeGroupCalls[chatRoomId].Add(userId);
            }
        }

        public void LeaveGroupCall(int chatRoomId, int userId)
        {
            lock (_lock)
            {
                if (_activeGroupCalls.TryGetValue(chatRoomId, out var participants))
                {
                    participants.Remove(userId);
                    if (participants.Count == 0)
                    {
                        _activeGroupCalls.TryRemove(chatRoomId, out _);
                    }
                }
            }
        }

        public List<int> GetGroupCallParticipants(int chatRoomId)
        {
            lock (_lock)
            {
                if (_activeGroupCalls.TryGetValue(chatRoomId, out var participants))
                {
                    return participants.ToList();
                }
                return new List<int>();
            }
        }
    }
}
