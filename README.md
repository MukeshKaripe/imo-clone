# IMO Video & Audio Calling App (100% Ad-Free Family Communication)

A modern, production-grade, 100% ad-free clone of the **IMO Video & Audio Calling App**, built specifically for smooth, crystal-clear family communication.

---

## 🌟 Highlights & Features

### 1. Zero-OTP Phone Number Authentication
- **Frictionless Onboarding:** Enter phone number with country code picker (`+1`, `+44`, `+91`, `+971`, etc.) and optional display name/avatar.
- **Instant Login:** `POST /api/auth/login` checks the database. If existing, returns user + JWT; if new, automatically provisions the account and returns user + JWT. No SMS OTP or password required.

### 2. Dark & Light Theme System
- **IMO Signature Styling:**
  - **Light Mode:** Crisp white and light blue surfaces with IMO signature blue (`#0088FF`).
  - **Dark Mode:** Deep slate (`#0F172A` / `#1E293B`) designed for battery-saving and night calling.
- **Persistence:** Saved in `localStorage` and toggled with one click from the header.

### 3. 1-on-1 & Group Video/Audio Calling (WebRTC + SignalR)
- **WebRTC Engine & Signaling:** Built via `useWebRTC` hook and ASP.NET Core SignalR `ChatCallHub`.
- **STUN Servers:** Uses Google STUN servers with ICE candidate queuing for fast, reliable NAT traversal.
- **Front & Rear Camera Switching:**
  - Dynamic `switchCamera()` toggles between `facingMode: 'user'` and `'environment'`.
  - Replaces active video track seamlessly using `RTCRtpSender.replaceTrack()` without reconnecting or dropping the call.
- **Group Calling (Mesh Topology):**
  - Multi-participant video/audio calls in any group chat.
  - SignalR room coordination with responsive participant video grid.
- **Comprehensive Call Controls:**
  - Mute/Unmute Mic
  - Toggle Video On/Off
  - Flip Front/Back Camera
  - Picture-in-Picture (PiP) floating local video preview
  - Live Call Duration Timer
  - Incoming Call Modal with synthetic Web Audio API ringtone

### 4. Groups & Real-Time Messaging
- **Navigation Tabs:** `Chats`, `Calls` (call history log), and `Contacts` (search users by phone number or name).
- **Group Rooms:** Create group chats, select multiple family members, set group subject and avatar.
- **Chat Features:** Real-time messages, online/offline presence tracking, typing indicators, read receipts, reply-to quotes, photo/document sharing, and built-in voice note recorder (`MediaRecorder`) with live recording timer.
- **Strictly 100% Ad-Free:** Zero third-party ads, promo banners, or public live streams.

---

## 📂 Project Structure

```
├── server/                    # .NET 8 Web API & SignalR Backend
│   ├── Controllers/
│   │   ├── AuthController.cs  # Zero-OTP login, profile, user search
│   │   ├── ChatController.cs  # Chat rooms, messages, file upload
│   │   └── CallController.cs  # Call history logging
│   ├── Data/
│   │   └── AppDbContext.cs    # EF Core SQLite DbContext & relationships
│   ├── DTOs/
│   │   ├── AuthDTOs.cs
│   │   ├── ChatDTOs.cs
│   │   └── CallDTOs.cs
│   ├── Hubs/
│   │   └── ChatCallHub.cs     # Realtime chat & WebRTC signaling hub
│   ├── Models/
│   │   ├── User.cs
│   │   ├── ChatRoom.cs
│   │   ├── ChatMember.cs
│   │   ├── Message.cs
│   │   └── CallLog.cs
│   ├── Services/
│   │   ├── JwtService.cs          # Token generation & validation
│   │   └── UserPresenceTracker.cs # In-memory presence & group call sessions
│   ├── wwwroot/uploads/       # Uploaded photos and voice notes
│   ├── Program.cs             # DI, SignalR, JWT, CORS configuration
│   └── ImoServer.csproj
│
└── client/                    # React 18 + TypeScript + Vite Frontend
    ├── src/
    │   ├── components/
    │   │   ├── auth/AuthScreen.tsx              # Zero-OTP login screen
    │   │   ├── call/CallModal.tsx               # Fullscreen 1-on-1 & mesh group call
    │   │   ├── call/IncomingCallModal.tsx       # Incoming call popup + ringtone
    │   │   ├── calls/CallsScreen.tsx            # Call history & redial
    │   │   ├── chat/ChatConversation.tsx        # Active chat, voice notes, calls
    │   │   ├── chat/ChatList.tsx                # Chat conversations list
    │   │   ├── chat/GroupCreateModal.tsx        # Multi-member group creation
    │   │   ├── contacts/ContactsScreen.tsx      # Contact directory & phone search
    │   │   ├── layout/AppLayout.tsx             # Header, tabs, responsive layout
    │   │   └── profile/ProfileModal.tsx         # Profile settings & logout
    │   ├── context/
    │   │   ├── AuthContext.tsx                  # User & JWT session state
    │   │   ├── SignalRContext.tsx               # SignalR hub listeners & dispatchers
    │   │   └── ThemeContext.tsx                 # Dark/light mode persistence
    │   ├── hooks/
    │   │   ├── useMediaDevices.ts               # Camera & mic hardware detection
    │   │   └── useWebRTC.ts                     # WebRTC call engine & camera switcher
    │   ├── services/api.ts                      # REST API client
    │   ├── utils/audioRingTone.ts               # Web Audio API ringtone synthesizer
    │   ├── types/index.ts                       # Strict TypeScript models
    │   ├── App.tsx
    │   ├── main.tsx
    │   └── index.css
    ├── tailwind.config.js
    ├── vite.config.ts
    └── package.json
```

---

## 🚀 Getting Started

### Prerequisites
- [.NET 8 SDK or newer](https://dotnet.microsoft.com/download)
- [Node.js (v18+) and npm](https://nodejs.org/)

### 1. Run the Backend (.NET 8 Web API)
```bash
cd server
dotnet run --urls "http://localhost:5000"
```
The server will start on `http://localhost:5000`, automatically creating SQLite database `imo_clone.db` with all tables, and serving SignalR hub at `/hubs/chatcall`.

### 2. Run the Frontend (React + Vite)
In a separate terminal:
```bash
cd client
npm run dev
```
Open your browser at `http://localhost:5173`.

### 3. Test 1-on-1 & Group Calling
1. Open one browser window (or standard window):
   - Login with phone number: `+15551234567` (Alice)
2. Open another browser window (or Incognito):
   - Login with phone number: `+15557654321` (Bob)
3. Navigate to **Contacts**, click the chat or **Video Call** / **Audio Call** button next to the other user.
4. Test **Flip Camera** button (`switchCamera()`), mic mute, voice notes, and group conferences!
