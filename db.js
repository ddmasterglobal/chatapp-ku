// Penyimpanan data sederhana berbasis file JSON.
// Cukup untuk demo / penggunaan skala kecil. Untuk produksi skala besar,
// ganti dengan database sungguhan (Postgres, MySQL, dll).
const fs = require("fs");
const path = require("path");

const DATA_DIR = path.join(__dirname, "data");
const USERS_FILE = path.join(DATA_DIR, "users.json");
const MESSAGES_FILE = path.join(DATA_DIR, "messages.json");

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(USERS_FILE)) fs.writeFileSync(USERS_FILE, "[]");
if (!fs.existsSync(MESSAGES_FILE)) fs.writeFileSync(MESSAGES_FILE, "[]");

function readJson(file) {
  try {
    const raw = fs.readFileSync(file, "utf-8");
    return raw.trim() ? JSON.parse(raw) : [];
  } catch (e) {
    return [];
  }
}
function writeJson(file, data) {
  fs.writeFileSync(file, JSON.stringify(data, null, 2));
}

const COLORS = ["#7f9cf5", "#f97583", "#f6ad55", "#68d391", "#4fd1c5", "#b794f4", "#f687b3", "#63b3ed"];
function colorFor(name) {
  let h = 0;
  for (const c of name) h = c.charCodeAt(0) + ((h << 5) - h);
  return COLORS[Math.abs(h) % COLORS.length];
}

// ---------- Users ----------
function getUsers() {
  return readJson(USERS_FILE);
}
function saveUsers(users) {
  writeJson(USERS_FILE, users);
}
function findUserByUsername(username) {
  return getUsers().find((u) => u.username.toLowerCase() === username.toLowerCase());
}
function findUserById(id) {
  return getUsers().find((u) => u.id === id);
}
function createUser({ username, passwordHash, avatarUrl }) {
  const users = getUsers();
  const id = users.length ? Math.max(...users.map((u) => u.id)) + 1 : 1;
  const user = {
    id,
    username,
    passwordHash,
    color: colorFor(username),
    avatarUrl: avatarUrl || null,
    createdAt: Date.now(),
    lastSeen: Date.now(),
  };
  users.push(user);
  saveUsers(users);
  return user;
}
function touchLastSeen(id) {
  const users = getUsers();
  const u = users.find((x) => x.id === id);
  if (u) {
    u.lastSeen = Date.now();
    saveUsers(users);
  }
}
function setAvatar(id, avatarUrl) {
  const users = getUsers();
  const u = users.find((x) => x.id === id);
  if (!u) return null;
  u.avatarUrl = avatarUrl || null;
  saveUsers(users);
  return u;
}

// ---------- Messages ----------
function getMessages() {
  return readJson(MESSAGES_FILE);
}
function saveMessages(messages) {
  writeJson(MESSAGES_FILE, messages);
}
function addMessage({ senderId, receiverId, text, image }) {
  const messages = getMessages();
  const id = messages.length ? Math.max(...messages.map((m) => m.id)) + 1 : 1;
  const msg = {
    id,
    senderId,
    receiverId,
    text: text || "",
    image: image || null,
    createdAt: Date.now(),
    status: "sent",
  };
  messages.push(msg);
  saveMessages(messages);
  return msg;
}
function updateMessageStatus(ids, status) {
  const idSet = new Set(ids);
  const messages = getMessages();
  let changed = false;
  for (const m of messages) {
    if (idSet.has(m.id) && m.status !== status) {
      // don't downgrade read -> delivered
      if (!(m.status === "read" && status === "delivered")) {
        m.status = status;
        changed = true;
      }
    }
  }
  if (changed) saveMessages(messages);
}
function getConversation(userA, userB) {
  return getMessages()
    .filter(
      (m) =>
        (m.senderId === userA && m.receiverId === userB) ||
        (m.senderId === userB && m.receiverId === userA)
    )
    .sort((a, b) => a.createdAt - b.createdAt);
}
function markConversationRead(fromUserId, toUserId) {
  // pesan yang dikirim `fromUserId` ke `toUserId` yang belum 'read'
  const messages = getMessages();
  const ids = [];
  for (const m of messages) {
    if (m.senderId === fromUserId && m.receiverId === toUserId && m.status !== "read") {
      m.status = "read";
      ids.push(m.id);
    }
  }
  if (ids.length) saveMessages(messages);
  return ids;
}
function getConversationsSummary(userId) {
  const users = getUsers().filter((u) => u.id !== userId);
  const messages = getMessages();
  return users.map((u) => {
    const convo = messages
      .filter(
        (m) =>
          (m.senderId === userId && m.receiverId === u.id) ||
          (m.senderId === u.id && m.receiverId === userId)
      )
      .sort((a, b) => a.createdAt - b.createdAt);
    const last = convo[convo.length - 1] || null;
    const unread = convo.filter((m) => m.senderId === u.id && m.receiverId === userId && m.status !== "read").length;
    return {
      id: u.id,
      username: u.username,
      color: u.color,
      avatarUrl: u.avatarUrl || null,
      lastSeen: u.lastSeen,
      lastMessage: last ? { text: last.text, image: !!last.image, out: last.senderId === userId, createdAt: last.createdAt } : null,
      unread,
    };
  });
}

module.exports = {
  findUserByUsername,
  findUserById,
  createUser,
  touchLastSeen,
  setAvatar,
  addMessage,
  updateMessageStatus,
  getConversation,
  markConversationRead,
  getConversationsSummary,
};
