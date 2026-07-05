const fs = require("fs");
const path = require("path");
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const db = require("./db");

// Simpan JWT secret secara persisten supaya token tidak invalid tiap restart server.
const SECRET_FILE = path.join(__dirname, "data", ".secret");
let JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  if (fs.existsSync(SECRET_FILE)) {
    JWT_SECRET = fs.readFileSync(SECRET_FILE, "utf-8").trim();
  } else {
    JWT_SECRET = require("crypto").randomBytes(32).toString("hex");
    fs.writeFileSync(SECRET_FILE, JWT_SECRET);
  }
}

const PORT = process.env.PORT || 3000;
const MAX_IMAGE_BYTES = 3 * 1024 * 1024; // batas ~3MB per gambar chat (base64)
const MAX_AVATAR_BYTES = 1.5 * 1024 * 1024; // batas ~1.5MB untuk foto profil

const app = express();
app.use(express.json({ limit: "6mb" }));
app.use(express.static(path.join(__dirname, "public")));

const server = http.createServer(app);
const io = new Server(server);

function signToken(user) {
  return jwt.sign({ id: user.id, username: user.username }, JWT_SECRET, { expiresIn: "30d" });
}
function safeUser(user) {
  return { id: user.id, username: user.username, color: user.color, avatarUrl: user.avatarUrl || null };
}

// ---------- Middleware auth untuk REST ----------
function authMiddleware(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: "Belum login" });
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    req.userId = payload.id;
    req.username = payload.username;
    next();
  } catch (e) {
    return res.status(401).json({ error: "Token tidak valid" });
  }
}

// ---------- Auth routes ----------
app.post("/api/register", (req, res) => {
  const { username, password, avatar } = req.body || {};
  if (!username || !password || username.trim().length < 3 || password.length < 4) {
    return res.status(400).json({ error: "Username minimal 3 karakter, password minimal 4 karakter" });
  }
  const clean = username.trim();
  if (db.findUserByUsername(clean)) {
    return res.status(400).json({ error: "Username sudah dipakai" });
  }
  let avatarUrl = null;
  if (avatar && typeof avatar === "string" && avatar.length <= MAX_AVATAR_BYTES) {
    avatarUrl = avatar;
  }
  const passwordHash = bcrypt.hashSync(password, 10);
  const user = db.createUser({ username: clean, passwordHash, avatarUrl });
  const token = signToken(user);
  res.json({ token, user: safeUser(user) });
});

app.post("/api/login", (req, res) => {
  const { username, password } = req.body || {};
  const user = db.findUserByUsername(username || "");
  if (!user || !bcrypt.compareSync(password || "", user.passwordHash)) {
    return res.status(401).json({ error: "Username atau password salah" });
  }
  const token = signToken(user);
  res.json({ token, user: safeUser(user) });
});

app.get("/api/me", authMiddleware, (req, res) => {
  const user = db.findUserById(req.userId);
  if (!user) return res.status(404).json({ error: "User tidak ditemukan" });
  res.json({ user: safeUser(user) });
});

app.post("/api/profile/avatar", authMiddleware, (req, res) => {
  const { avatar } = req.body || {};
  if (avatar && (typeof avatar !== "string" || avatar.length > MAX_AVATAR_BYTES)) {
    return res.status(400).json({ error: "Ukuran foto terlalu besar (maks ~1.5MB)" });
  }
  const updated = db.setAvatar(req.userId, avatar || null);
  if (!updated) return res.status(404).json({ error: "User tidak ditemukan" });
  res.json({ user: safeUser(updated) });
});

// ---------- Data routes ----------
app.get("/api/conversations", authMiddleware, (req, res) => {
  const list = db.getConversationsSummary(req.userId).map((c) => ({
    ...c,
    online: onlineUsers.has(c.id),
  }));
  res.json({ conversations: list });
});

app.get("/api/messages/:otherId", authMiddleware, (req, res) => {
  const otherId = parseInt(req.params.otherId, 10);
  const other = db.findUserById(otherId);
  if (!other) return res.status(404).json({ error: "User tidak ditemukan" });
  const conversation = db.getConversation(req.userId, otherId);
  const readIds = db.markConversationRead(otherId, req.userId);
  if (readIds.length) {
    notifyStatus(otherId, readIds, "read");
    for (const m of conversation) if (readIds.includes(m.id)) m.status = "read";
  }
  res.json({ messages: conversation, other: safeUser(other) });
});

// ---------- Realtime presence ----------
const onlineUsers = new Map(); // userId -> Set<socketId>

function notifyStatus(toUserId, ids, status) {
  const sockets = onlineUsers.get(toUserId);
  if (!sockets) return;
  for (const sid of sockets) io.to(sid).emit("status_update", { ids, status });
}
function emitToUser(userId, event, payload) {
  const sockets = onlineUsers.get(userId);
  if (!sockets) return false;
  for (const sid of sockets) io.to(sid).emit(event, payload);
  return true;
}

io.use((socket, next) => {
  const token = socket.handshake.auth && socket.handshake.auth.token;
  if (!token) return next(new Error("no_token"));
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    socket.userId = payload.id;
    socket.username = payload.username;
    next();
  } catch (e) {
    next(new Error("bad_token"));
  }
});

io.on("connection", (socket) => {
  const uid = socket.userId;
  if (!onlineUsers.has(uid)) onlineUsers.set(uid, new Set());
  onlineUsers.get(uid).add(socket.id);
  io.emit("presence", { userId: uid, online: true });

  socket.on("send_message", (payload, ack) => {
    try {
      const toUserId = parseInt(payload && payload.toUserId, 10);
      const text = (payload && payload.text ? String(payload.text) : "").slice(0, 4000);
      let image = payload && payload.image ? String(payload.image) : null;
      if (image && image.length > MAX_IMAGE_BYTES) image = null; // tolak gambar terlalu besar
      if (!toUserId || (!text && !image)) {
        if (ack) ack({ ok: false, error: "Pesan kosong atau tujuan tidak valid" });
        return;
      }
      if (!db.findUserById(toUserId)) {
        if (ack) ack({ ok: false, error: "Penerima tidak ditemukan" });
        return;
      }
      const msg = db.addMessage({ senderId: uid, receiverId: toUserId, text, image });
      if (ack) ack({ ok: true, message: msg });

      const delivered = emitToUser(toUserId, "receive_message", msg);
      if (delivered) {
        db.updateMessageStatus([msg.id], "delivered");
        emitToUser(uid, "status_update", { ids: [msg.id], status: "delivered" });
      }
    } catch (e) {
      if (ack) ack({ ok: false, error: "Gagal mengirim pesan" });
    }
  });

  socket.on("mark_read", (payload) => {
    const fromUserId = parseInt(payload && payload.fromUserId, 10);
    if (!fromUserId) return;
    const ids = db.markConversationRead(fromUserId, uid);
    if (ids.length) emitToUser(fromUserId, "status_update", { ids, status: "read" });
  });

  socket.on("typing", (payload) => {
    const toUserId = parseInt(payload && payload.toUserId, 10);
    if (!toUserId) return;
    emitToUser(toUserId, "typing", { fromUserId: uid });
  });

  socket.on("disconnect", () => {
    const set = onlineUsers.get(uid);
    if (set) {
      set.delete(socket.id);
      if (set.size === 0) {
        onlineUsers.delete(uid);
        db.touchLastSeen(uid);
        io.emit("presence", { userId: uid, online: false, lastSeen: Date.now() });
      }
    }
  });
});

server.listen(PORT, () => {
  console.log(`ChatApp jalan di http://localhost:${PORT}`);
});
