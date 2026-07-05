(function () {
  const $ = (sel) => document.querySelector(sel);

  // ---------- Elements ----------
  const authScreen = $("#authScreen");
  const appEl = $("#app");
  const loginForm = $("#loginForm");
  const registerForm = $("#registerForm");
  const loginError = $("#loginError");
  const registerError = $("#registerError");
  const myAvatar = $("#myAvatar");
  const myName = $("#myName");
  const chatList = $("#chatList");
  const messagesArea = $("#messagesArea");
  const chatHeader = $("#chatHeader");
  const inputBar = $("#inputBar");
  const emptyState = $("#emptyState");
  const headerAvatar = $("#headerAvatar");
  const headerName = $("#headerName");
  const headerStatus = $("#headerStatus");
  const msgInput = $("#msgInput");
  const sendBtn = $("#sendBtn");
  const emojiBtn = $("#emojiBtn");
  const emojiPicker = $("#emojiPicker");
  const attachBtn = $("#attachBtn");
  const fileInput = $("#fileInput");
  const sidebar = $("#sidebar");
  const chatPanel = $("#chatPanel");
  const backBtn = $("#backBtn");
  const themeToggle = $("#themeToggle");
  const logoutBtn = $("#logoutBtn");
  const searchInput = $("#searchInput");
  const avatarPickerWrap = $("#avatarPickerWrap");
  const avatarFileInput = $("#avatarFileInput");
  const avatarPreview = $("#avatarPreview");
  const myAvatarWrap = $("#myAvatarWrap");
  const myAvatarFileInput = $("#myAvatarFileInput");

  // ---------- State ----------
  let token = localStorage.getItem("chat_token");
  let me = null;
  let socket = null;
  let conversations = [];
  let currentContactId = null;
  let messagesCache = {}; // userId -> [messages]
  let typingTimeout = null;
  let pendingRegisterAvatar = null;

  function initials(name) { return name.slice(0, 2).toUpperCase(); }
  function avatarInner(entity) {
    if (entity && entity.avatarUrl) return `<img src="${entity.avatarUrl}" alt="">`;
    return initials((entity && entity.username) || "?");
  }
  function applyAvatar(el, entity) {
    el.innerHTML = "";
    if (entity && entity.avatarUrl) {
      el.style.background = "transparent";
      const img = document.createElement("img");
      img.src = entity.avatarUrl;
      el.appendChild(img);
    } else {
      el.style.background = (entity && entity.color) || "#7f9cf5";
      el.textContent = initials((entity && entity.username) || "?");
    }
  }
  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (ev) => resolve(ev.target.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }
  function escapeHtml(s) {
    const d = document.createElement("div");
    d.innerText = s;
    return d.innerHTML;
  }
  function fmtTime(ts) {
    const d = new Date(ts);
    let h = d.getHours(), m = d.getMinutes();
    const ampm = h >= 12 ? "PM" : "AM";
    h = h % 12; if (h === 0) h = 12;
    return `${h}:${m.toString().padStart(2, "0")} ${ampm}`;
  }
  function fmtDay(ts) {
    const d = new Date(ts), t = new Date();
    const diffDays = Math.floor((new Date(t.toDateString()) - new Date(d.toDateString())) / 86400000);
    if (diffDays === 0) return "Hari ini";
    if (diffDays === 1) return "Kemarin";
    return d.toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });
  }
  function tickSvg(status) {
    if (status === "read") {
      return `<svg viewBox="0 0 18 11" class="tick-read" fill="none"><path d="M12.6 1L6.1 7.5 3.4 4.8" stroke="currentColor" stroke-width="1.3"/><path d="M16 1L9.5 7.5" stroke="currentColor" stroke-width="1.3"/></svg>`;
    }
    if (status === "delivered") {
      return `<svg viewBox="0 0 18 11" class="tick-sent" fill="none"><path d="M12.6 1L6.1 7.5 3.4 4.8" stroke="currentColor" stroke-width="1.3"/><path d="M16 1L9.5 7.5" stroke="currentColor" stroke-width="1.3"/></svg>`;
    }
    return `<svg viewBox="0 0 16 11" class="tick-sent" fill="none"><path d="M11.1 1L4.6 7.5 1.9 4.8" stroke="currentColor" stroke-width="1.3"/></svg>`;
  }

  async function api(path, opts) {
    opts = opts || {};
    opts.headers = Object.assign({ "Content-Type": "application/json" }, opts.headers || {});
    if (token) opts.headers["Authorization"] = "Bearer " + token;
    const res = await fetch("/api" + path, opts);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Terjadi kesalahan");
    return data;
  }

  // ---------- Auth ----------
  document.querySelectorAll(".auth-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      document.querySelectorAll(".auth-tab").forEach((t) => t.classList.remove("active"));
      tab.classList.add("active");
      const isLogin = tab.dataset.tab === "login";
      loginForm.style.display = isLogin ? "flex" : "none";
      registerForm.style.display = isLogin ? "none" : "flex";
    });
  });

  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    loginError.textContent = "";
    try {
      const data = await api("/login", {
        method: "POST",
        body: JSON.stringify({
          username: $("#loginUsername").value.trim(),
          password: $("#loginPassword").value,
        }),
      });
      onAuthSuccess(data);
    } catch (err) {
      loginError.textContent = err.message;
    }
  });

  avatarPickerWrap.addEventListener("click", () => avatarFileInput.click());
  avatarFileInput.addEventListener("change", async () => {
    const file = avatarFileInput.files[0];
    if (!file) return;
    if (file.size > 1.5 * 1024 * 1024) {
      alert("Ukuran foto maksimal 1.5MB");
      avatarFileInput.value = "";
      return;
    }
    const dataUrl = await readFileAsDataUrl(file);
    pendingRegisterAvatar = dataUrl;
    avatarPreview.innerHTML = `<img src="${dataUrl}" alt="">`;
  });

  registerForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    registerError.textContent = "";
    try {
      const data = await api("/register", {
        method: "POST",
        body: JSON.stringify({
          username: $("#registerUsername").value.trim(),
          password: $("#registerPassword").value,
          avatar: pendingRegisterAvatar,
        }),
      });
      onAuthSuccess(data);
    } catch (err) {
      registerError.textContent = err.message;
    }
  });

  function onAuthSuccess(data) {
    token = data.token;
    me = data.user;
    localStorage.setItem("chat_token", token);
    localStorage.setItem("chat_user", JSON.stringify(me));
    startApp();
  }

  logoutBtn.addEventListener("click", () => {
    localStorage.removeItem("chat_token");
    localStorage.removeItem("chat_user");
    if (socket) socket.disconnect();
    token = null; me = null; currentContactId = null; messagesCache = {};
    appEl.style.display = "none";
    authScreen.style.display = "flex";
  });

  // ---------- App bootstrap ----------
  async function tryAutoLogin() {
    if (!token) return;
    try {
      const data = await api("/me");
      me = data.user;
      startApp();
    } catch (e) {
      token = null;
      localStorage.removeItem("chat_token");
    }
  }

  function startApp() {
    authScreen.style.display = "none";
    appEl.style.display = "flex";
    applyAvatar(myAvatar, me);
    myName.textContent = me.username;
    connectSocket();
    loadConversations();
  }

  myAvatarWrap.addEventListener("click", () => myAvatarFileInput.click());
  myAvatarFileInput.addEventListener("change", async () => {
    const file = myAvatarFileInput.files[0];
    if (!file) return;
    if (file.size > 1.5 * 1024 * 1024) {
      alert("Ukuran foto maksimal 1.5MB");
      myAvatarFileInput.value = "";
      return;
    }
    const dataUrl = await readFileAsDataUrl(file);
    try {
      const data = await api("/profile/avatar", { method: "POST", body: JSON.stringify({ avatar: dataUrl }) });
      me = data.user;
      localStorage.setItem("chat_user", JSON.stringify(me));
      applyAvatar(myAvatar, me);
    } catch (err) {
      alert(err.message || "Gagal mengubah foto profil");
    }
    myAvatarFileInput.value = "";
  });

  function connectSocket() {
    socket = io({ auth: { token } });

    socket.on("receive_message", (msg) => {
      const otherId = msg.senderId;
      if (!messagesCache[otherId]) messagesCache[otherId] = [];
      messagesCache[otherId].push(msg);
      if (currentContactId === otherId) {
        renderMessages(otherId);
        socket.emit("mark_read", { fromUserId: otherId });
      }
      loadConversations();
    });

    socket.on("status_update", ({ ids, status }) => {
      let changed = false;
      for (const key of Object.keys(messagesCache)) {
        for (const m of messagesCache[key]) {
          if (ids.includes(m.id)) { m.status = status; changed = true; }
        }
      }
      if (changed && currentContactId) renderMessages(currentContactId);
    });

    socket.on("presence", ({ userId, online, lastSeen }) => {
      const c = conversations.find((c) => c.id === userId);
      if (c) { c.online = online; c.lastSeen = lastSeen || c.lastSeen; }
      renderChatList(searchInput.value);
      if (currentContactId === userId) updateHeaderStatus(userId);
    });

    socket.on("typing", ({ fromUserId }) => {
      if (currentContactId !== fromUserId) return;
      headerStatus.textContent = "sedang mengetik...";
      headerStatus.classList.add("typing-indicator");
      clearTimeout(typingTimeout);
      typingTimeout = setTimeout(() => {
        headerStatus.classList.remove("typing-indicator");
        updateHeaderStatus(fromUserId);
      }, 1800);
    });
  }

  async function loadConversations() {
    const data = await api("/conversations");
    conversations = data.conversations;
    renderChatList(searchInput.value);
  }

  function renderChatList(filter) {
    filter = (filter || "").toLowerCase();
    const sorted = [...conversations].sort((a, b) => {
      const at = a.lastMessage ? a.lastMessage.createdAt : 0;
      const bt = b.lastMessage ? b.lastMessage.createdAt : 0;
      if (at !== bt) return bt - at;
      return a.username.localeCompare(b.username);
    });
    chatList.innerHTML = "";
    for (const c of sorted) {
      if (filter && !c.username.toLowerCase().includes(filter)) continue;
      const div = document.createElement("div");
      div.className = "chat-item" + (c.id === currentContactId ? " active" : "");
      const preview = c.lastMessage
        ? (c.lastMessage.out ? "Anda: " : "") + (c.lastMessage.image ? "📷 Foto" : escapeHtml(c.lastMessage.text))
        : "Belum ada percakapan";
      const time = c.lastMessage ? fmtTime(c.lastMessage.createdAt) : "";
      const badge = c.unread ? `<div class="unread-badge">${c.unread}</div>` : "";
      const bgStyle = c.avatarUrl ? "" : ` style="background:${c.color}"`;
      div.innerHTML = `
        <div class="avatar ${c.online ? "online" : ""}"${bgStyle}>${avatarInner(c)}<span class="dot"></span></div>
        <div class="chat-info">
          <div class="chat-info-top">
            <span class="chat-name">${escapeHtml(c.username)}</span>
            <span class="chat-time ${c.unread ? "unread" : ""}">${time}</span>
          </div>
          <div class="chat-info-bottom">
            <span class="chat-preview">${preview}</span>
            ${badge}
          </div>
        </div>`;
      div.addEventListener("click", () => openChat(c.id));
      chatList.appendChild(div);
    }
    if (!sorted.length) {
      chatList.innerHTML = `<div style="padding:24px;color:var(--text-secondary);font-size:13.5px;text-align:center;">Belum ada pengguna lain yang terdaftar. Minta temanmu untuk membuat akun juga di alamat web ini.</div>`;
    }
  }

  function updateHeaderStatus(userId) {
    const c = conversations.find((c) => c.id === userId);
    if (!c) return;
    headerStatus.textContent = c.online ? "online" : (c.lastSeen ? "terakhir dilihat " + fmtTime(c.lastSeen) : "offline");
  }

  async function openChat(userId) {
    currentContactId = userId;
    const c = conversations.find((c) => c.id === userId);
    chatHeader.style.display = "flex";
    inputBar.style.display = "flex";
    emptyState.style.display = "none";
    applyAvatar(headerAvatar, c);
    headerName.textContent = c.username;
    updateHeaderStatus(userId);

    const data = await api("/messages/" + userId);
    messagesCache[userId] = data.messages;
    renderMessages(userId);
    if (c) c.unread = 0;
    renderChatList(searchInput.value);

    if (window.innerWidth <= 760) {
      sidebar.classList.add("hide-mobile");
      chatPanel.classList.remove("hide-mobile");
    }
  }

  function renderMessages(userId) {
    const msgs = messagesCache[userId] || [];
    messagesArea.innerHTML = "";
    let lastDay = null;
    for (const m of msgs) {
      const day = fmtDay(m.createdAt);
      if (day !== lastDay) {
        const chip = document.createElement("div");
        chip.className = "date-chip";
        chip.textContent = day;
        messagesArea.appendChild(chip);
        lastDay = day;
      }
      const out = m.senderId === me.id;
      const row = document.createElement("div");
      row.className = "bubble-row " + (out ? "out" : "in");
      const bubble = document.createElement("div");
      bubble.className = "bubble " + (out ? "out" : "in");
      let inner = "";
      if (m.image) inner += `<img class="attachment" src="${m.image}">`;
      if (m.text) inner += `<span>${escapeHtml(m.text)}</span>`;
      inner += `<span class="bubble-meta">${fmtTime(m.createdAt)}${out ? `<span class="ticks">${tickSvg(m.status)}</span>` : ""}</span><div style="clear:both"></div>`;
      bubble.innerHTML = inner;
      row.appendChild(bubble);
      messagesArea.appendChild(row);
    }
    messagesArea.scrollTop = messagesArea.scrollHeight;
  }

  function sendMessage(text, image) {
    if (!currentContactId) return;
    if (!text && !image) return;
    socket.emit("send_message", { toUserId: currentContactId, text: text || "", image: image || null }, (res) => {
      if (!res || !res.ok) {
        alert((res && res.error) || "Gagal mengirim pesan");
        return;
      }
      if (!messagesCache[currentContactId]) messagesCache[currentContactId] = [];
      messagesCache[currentContactId].push(res.message);
      renderMessages(currentContactId);
      loadConversations();
    });
  }

  msgInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      const val = msgInput.value.trim();
      if (val) { sendMessage(val); msgInput.value = ""; }
    } else {
      if (currentContactId) socket.emit("typing", { toUserId: currentContactId });
    }
  });
  sendBtn.addEventListener("click", () => {
    const val = msgInput.value.trim();
    if (val) { sendMessage(val); msgInput.value = ""; }
  });

  // ---------- Emoji ----------
  const emojiList = ["😀","😁","😂","🤣","😊","😍","😘","😜","🤔","😎","😢","😭","😡","👍","👎","🙏","👏","🎉","❤️","🔥","💯","😴","🥳","😇","😅","🙌","💪","👀","✨","🤝","🍕","☕","🎂","🌟","😆","😉","🤗","🙈","😱","🥰"];
  emojiPicker.innerHTML = emojiList.map((e) => `<span>${e}</span>`).join("");
  emojiPicker.querySelectorAll("span").forEach((span) => {
    span.addEventListener("click", () => { msgInput.value += span.textContent; msgInput.focus(); });
  });
  emojiBtn.addEventListener("click", (e) => { e.stopPropagation(); emojiPicker.classList.toggle("show"); });
  document.addEventListener("click", (e) => {
    if (!emojiPicker.contains(e.target) && e.target !== emojiBtn) emojiPicker.classList.remove("show");
  });

  // ---------- Attach image ----------
  attachBtn.addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", () => {
    const file = fileInput.files[0];
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
      alert("Ukuran gambar maksimal 3MB");
      fileInput.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = (ev) => {
      sendMessage(msgInput.value.trim(), ev.target.result);
      msgInput.value = "";
    };
    reader.readAsDataURL(file);
    fileInput.value = "";
  });

  // ---------- Search ----------
  searchInput.addEventListener("input", (e) => renderChatList(e.target.value));

  // ---------- Mobile back ----------
  backBtn.addEventListener("click", () => {
    sidebar.classList.remove("hide-mobile");
    chatPanel.classList.add("hide-mobile");
  });

  // ---------- Theme ----------
  let dark = localStorage.getItem("chat_theme") === "dark";
  function setTheme(d) {
    dark = d;
    document.documentElement.classList.toggle("dark", d);
    themeToggle.textContent = d ? "☀️" : "🌙";
    localStorage.setItem("chat_theme", d ? "dark" : "light");
  }
  themeToggle.addEventListener("click", () => setTheme(!dark));
  setTheme(dark);

  tryAutoLogin();

  // ---------- PWA: daftarkan service worker supaya bisa diinstal sebagai app ----------
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    });
  }
})();
