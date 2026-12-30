"use strict";

const STORAGE_KEY = "akram-chat-state-v1";
const THEME_KEY = "akram-chat-theme";

const elements = {
  shell: document.querySelector("#appShell"),
  conversationList: document.querySelector("#conversationList"),
  searchInput: document.querySelector("#searchInput"),
  newChatButton: document.querySelector("#newChatButton"),
  newChatDialog: document.querySelector("#newChatDialog"),
  newChatForm: document.querySelector("#newChatForm"),
  newChatName: document.querySelector("#newChatName"),
  newChatStatus: document.querySelector("#newChatStatus"),
  activeAvatar: document.querySelector("#activeAvatar"),
  activeName: document.querySelector("#activeName"),
  activeStatus: document.querySelector("#activeStatus"),
  messages: document.querySelector("#messages"),
  typingIndicator: document.querySelector("#typingIndicator"),
  composer: document.querySelector("#composer"),
  messageInput: document.querySelector("#messageInput"),
  sendButton: document.querySelector("#sendButton"),
  backButton: document.querySelector("#backButton"),
  clearChatButton: document.querySelector("#clearChatButton"),
  deleteChatButton: document.querySelector("#deleteChatButton"),
  resetButton: document.querySelector("#resetButton"),
  themeButton: document.querySelector("#themeButton"),
  toast: document.querySelector("#toast")
};

const avatarColors = ["#0f766e", "#2563eb", "#7c3aed", "#db2777", "#ea580c", "#0891b2"];
let toastTimer = null;
let replyTimer = null;

function createId(prefix) {
  if (window.crypto && typeof window.crypto.randomUUID === "function") {
    return `${prefix}-${window.crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function minutesAgo(minutes) {
  return new Date(Date.now() - minutes * 60 * 1000).toISOString();
}

function seedState() {
  const supportId = createId("chat");
  const familyId = createId("chat");
  const workId = createId("chat");

  return {
    activeChatId: supportId,
    conversations: [
      {
        id: supportId,
        name: "مساعد Akram Chat",
        status: "متصل الآن",
        color: avatarColors[0],
        unread: 0,
        messages: [
          {
            id: createId("msg"),
            sender: "other",
            text: "مرحباً بك في Akram Chat 👋\nهذا التطبيق جاهز للتجربة. اكتب أي رسالة وسأرد عليك هنا.",
            createdAt: minutesAgo(12)
          },
          {
            id: createId("msg"),
            sender: "other",
            text: "تقدر تنشئ محادثات جديدة، تبحث فيها، تبدّل المظهر، وكل بياناتك تبقى محفوظة في جهازك.",
            createdAt: minutesAgo(11)
          }
        ]
      },
      {
        id: familyId,
        name: "العائلة",
        status: "آخر ظهور قبل ساعة",
        color: avatarColors[3],
        unread: 2,
        messages: [
          {
            id: createId("msg"),
            sender: "other",
            text: "السلام عليكم، كيف حالكم اليوم؟",
            createdAt: minutesAgo(64)
          },
          {
            id: createId("msg"),
            sender: "other",
            text: "لا تنسوا موعدنا في نهاية الأسبوع.",
            createdAt: minutesAgo(62)
          }
        ]
      },
      {
        id: workId,
        name: "فريق العمل",
        status: "متصل الآن",
        color: avatarColors[1],
        unread: 0,
        messages: [
          {
            id: createId("msg"),
            sender: "other",
            text: "تم تحديث خطة المشروع. راجعوا آخر نسخة عندما تستطيعون.",
            createdAt: minutesAgo(180)
          }
        ]
      }
    ]
  };
}

function isValidState(value) {
  return Boolean(
    value &&
    Array.isArray(value.conversations) &&
    value.conversations.every((conversation) =>
      conversation &&
      typeof conversation.id === "string" &&
      typeof conversation.name === "string" &&
      Array.isArray(conversation.messages)
    )
  );
}

function loadState() {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (!saved) return seedState();
    const parsed = JSON.parse(saved);
    return isValidState(parsed) ? parsed : seedState();
  } catch (error) {
    console.warn("تعذر تحميل البيانات المحفوظة، سيتم استخدام بيانات البداية.", error);
    return seedState();
  }
}

let state = loadState();

function saveState() {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (error) {
    console.warn("تعذر حفظ البيانات في المتصفح.", error);
    showToast("تعذر حفظ البيانات في هذا المتصفح");
  }
}

function getActiveConversation() {
  return state.conversations.find((conversation) => conversation.id === state.activeChatId) || null;
}

function getInitial(name) {
  const trimmed = String(name || "").trim();
  return trimmed ? Array.from(trimmed)[0].toUpperCase() : "؟";
}

function formatTime(isoDate) {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("ar-DZ", {
    hour: "2-digit",
    minute: "2-digit"
  }).format(date);
}

function formatListTime(isoDate) {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return "";

  const now = new Date();
  const sameDay = date.toDateString() === now.toDateString();
  if (sameDay) return formatTime(isoDate);

  return new Intl.DateTimeFormat("ar-DZ", {
    day: "numeric",
    month: "short"
  }).format(date);
}

function lastMessage(conversation) {
  return conversation.messages[conversation.messages.length - 1] || null;
}

function showToast(message) {
  elements.toast.textContent = message;
  elements.toast.hidden = false;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    elements.toast.hidden = true;
  }, 2600);
}

function renderConversationList() {
  const query = elements.searchInput.value.trim().toLocaleLowerCase("ar");
  const conversations = [...state.conversations]
    .sort((a, b) => {
      const aTime = lastMessage(a)?.createdAt || "";
      const bTime = lastMessage(b)?.createdAt || "";
      return bTime.localeCompare(aTime);
    })
    .filter((conversation) => {
      if (!query) return true;
      const preview = lastMessage(conversation)?.text || "";
      return `${conversation.name} ${preview}`.toLocaleLowerCase("ar").includes(query);
    });

  elements.conversationList.replaceChildren();

  if (conversations.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = query
      ? "ما لقينا حتى محادثة تطابق البحث."
      : "ما كاش محادثات بعد. أنشئ أول محادثة من الزر اللي فوق.";
    elements.conversationList.append(empty);
    return;
  }

  conversations.forEach((conversation) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "conversation-item";
    button.classList.toggle("active", conversation.id === state.activeChatId);
    button.setAttribute("aria-label", `فتح محادثة ${conversation.name}`);

    const avatar = document.createElement("span");
    avatar.className = "conversation-avatar";
    avatar.style.background = conversation.color || avatarColors[0];
    avatar.textContent = getInitial(conversation.name);

    const main = document.createElement("span");
    main.className = "conversation-main";

    const name = document.createElement("span");
    name.className = "conversation-name";
    name.textContent = conversation.name;

    const preview = document.createElement("span");
    preview.className = "conversation-preview";
    const latest = lastMessage(conversation);
    preview.textContent = latest
      ? `${latest.sender === "me" ? "أنت: " : ""}${latest.text.replace(/\s+/g, " ")}`
      : "ابدأ المحادثة الآن";

    main.append(name, preview);

    const meta = document.createElement("span");
    meta.className = "conversation-meta";
    const time = document.createElement("span");
    time.textContent = latest ? formatListTime(latest.createdAt) : "";
    meta.append(time);

    if (conversation.unread > 0) {
      const badge = document.createElement("span");
      badge.className = "unread-badge";
      badge.textContent = String(conversation.unread);
      meta.append(document.createElement("br"), badge);
    }

    button.append(avatar, main, meta);
    button.addEventListener("click", () => selectConversation(conversation.id, true));
    elements.conversationList.append(button);
  });
}

function renderMessages() {
  const conversation = getActiveConversation();
  elements.messages.replaceChildren();

  if (!conversation) {
    elements.activeAvatar.textContent = "؟";
    elements.activeAvatar.style.background = avatarColors[0];
    elements.activeName.textContent = "اختر محادثة";
    elements.activeStatus.textContent = "ابدأ من القائمة الجانبية";
    elements.messageInput.disabled = true;
    elements.sendButton.disabled = true;

    const empty = document.createElement("div");
    empty.className = "no-messages";
    const title = document.createElement("strong");
    title.textContent = "مرحباً بك في Akram Chat";
    const text = document.createElement("span");
    text.textContent = "اختر محادثة موجودة أو أنشئ محادثة جديدة باش تبدأ.";
    empty.append(title, text);
    elements.messages.append(empty);
    return;
  }

  elements.activeAvatar.textContent = getInitial(conversation.name);
  elements.activeAvatar.style.background = conversation.color || avatarColors[0];
  elements.activeName.textContent = conversation.name;
  elements.activeStatus.textContent = conversation.status || "متصل الآن";
  elements.messageInput.disabled = false;
  elements.sendButton.disabled = elements.messageInput.value.trim().length === 0;

  if (conversation.messages.length === 0) {
    const empty = document.createElement("div");
    empty.className = "no-messages";
    const title = document.createElement("strong");
    title.textContent = `ابدأ محادثتك مع ${conversation.name}`;
    const text = document.createElement("span");
    text.textContent = "اكتب أول رسالة في الأسفل واضغط إرسال.";
    empty.append(title, text);
    elements.messages.append(empty);
    return;
  }

  conversation.messages.forEach((message) => {
    const row = document.createElement("div");
    row.className = `message-row ${message.sender === "me" ? "me" : "other"}`;

    const bubble = document.createElement("div");
    bubble.className = "message-bubble";
    bubble.append(document.createTextNode(message.text));

    const time = document.createElement("time");
    time.className = "message-time";
    time.dateTime = message.createdAt;
    time.textContent = formatTime(message.createdAt);
    bubble.append(time);

    row.append(bubble);
    elements.messages.append(row);
  });

  elements.messages.scrollTop = elements.messages.scrollHeight;
}

function render() {
  renderConversationList();
  renderMessages();
}

function selectConversation(id, openOnMobile) {
  const conversation = state.conversations.find((item) => item.id === id);
  if (!conversation) return;

  state.activeChatId = id;
  conversation.unread = 0;
  saveState();
  render();

  if (openOnMobile) {
    elements.shell.classList.add("chat-open");
  }
  elements.messageInput.focus();
}

function autoResizeComposer() {
  elements.messageInput.style.height = "auto";
  elements.messageInput.style.height = `${Math.min(elements.messageInput.scrollHeight, 150)}px`;
  elements.sendButton.disabled = !getActiveConversation() || elements.messageInput.value.trim().length === 0;
}

function buildReply(messageText, conversation) {
  const text = messageText.toLocaleLowerCase("ar");

  if (/(سلام|مرحب|أهلا|اهلا|صباح|مساء)/.test(text)) {
    return `وعليكم السلام ورحمة الله 👋\nأنا ${conversation.name}. كيف نقدر نعاونك اليوم؟`;
  }
  if (/(شكرا|بارك الله|يعطيك الصحة)/.test(text)) {
    return "العفو، مرحباً بيك في أي وقت 🌿";
  }
  if (/(سعر|ثمن|بشحال|كم)/.test(text)) {
    return "وصلتني رسالتك. ابعث لي اسم المنتج أو الخدمة اللي تسأل عليها، ونرد عليك بالتفاصيل.";
  }
  if (/(وين|أين|مكان|عنوان)/.test(text)) {
    return "وصلتني رسالتك. حدّد لي المكان أو العنوان اللي تقصده باش نجاوبك بدقة.";
  }
  if (text.includes("؟") || text.includes("?")) {
    return "سؤال مليح. وصلتني رسالتك، ونراجع التفاصيل ونرد عليك في أقرب وقت.";
  }
  return "وصلتني رسالتك ✅\nشكراً لتواصلك، نرد عليك هنا في أقرب وقت.";
}

function scheduleReply(conversationId, messageText) {
  window.clearTimeout(replyTimer);
  elements.typingIndicator.hidden = false;

  replyTimer = window.setTimeout(() => {
    const conversation = state.conversations.find((item) => item.id === conversationId);
    elements.typingIndicator.hidden = true;
    if (!conversation) return;

    conversation.messages.push({
      id: createId("msg"),
      sender: "other",
      text: buildReply(messageText, conversation),
      createdAt: new Date().toISOString()
    });

    if (state.activeChatId !== conversationId) {
      conversation.unread = (conversation.unread || 0) + 1;
    }

    saveState();
    render();
  }, 1100);
}

function sendMessage() {
  const conversation = getActiveConversation();
  const text = elements.messageInput.value.trim();
  if (!conversation || !text) return;

  conversation.messages.push({
    id: createId("msg"),
    sender: "me",
    text,
    createdAt: new Date().toISOString()
  });
  conversation.unread = 0;

  elements.messageInput.value = "";
  autoResizeComposer();
  saveState();
  render();
  scheduleReply(conversation.id, text);
  elements.messageInput.focus();
}

function applyTheme(theme) {
  const selected = theme === "dark" ? "dark" : "light";
  document.body.dataset.theme = selected;
  try {
    window.localStorage.setItem(THEME_KEY, selected);
  } catch (error) {
    console.warn("تعذر حفظ المظهر المختار.", error);
  }
}

function loadTheme() {
  let saved = null;
  try {
    saved = window.localStorage.getItem(THEME_KEY);
  } catch (error) {
    console.warn("تعذر قراءة المظهر المحفوظ.", error);
  }

  if (saved === "dark" || saved === "light") {
    applyTheme(saved);
    return;
  }

  const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  applyTheme(prefersDark ? "dark" : "light");
}

elements.composer.addEventListener("submit", (event) => {
  event.preventDefault();
  sendMessage();
});

elements.messageInput.addEventListener("input", autoResizeComposer);
elements.messageInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    sendMessage();
  }
});

elements.searchInput.addEventListener("input", renderConversationList);

elements.newChatButton.addEventListener("click", () => {
  elements.newChatForm.reset();
  if (typeof elements.newChatDialog.showModal === "function") {
    elements.newChatDialog.showModal();
    elements.newChatName.focus();
  } else {
    const name = window.prompt("اسم الشخص أو المجموعة:");
    if (name && name.trim()) createConversation(name.trim(), "متصل الآن");
  }
});

elements.newChatForm.addEventListener("submit", (event) => {
  const submitter = event.submitter;
  if (submitter && submitter.value === "cancel") return;

  event.preventDefault();
  const name = elements.newChatName.value.trim();
  const status = elements.newChatStatus.value.trim() || "متصل الآن";
  if (!name) {
    elements.newChatName.focus();
    return;
  }

  createConversation(name, status);
  elements.newChatDialog.close();
});

function createConversation(name, status) {
  const conversation = {
    id: createId("chat"),
    name,
    status,
    color: avatarColors[state.conversations.length % avatarColors.length],
    unread: 0,
    messages: []
  };

  state.conversations.unshift(conversation);
  state.activeChatId = conversation.id;
  saveState();
  render();
  elements.shell.classList.add("chat-open");
  elements.messageInput.focus();
  showToast("تم إنشاء المحادثة");
}

elements.backButton.addEventListener("click", () => {
  elements.shell.classList.remove("chat-open");
});

elements.clearChatButton.addEventListener("click", () => {
  const conversation = getActiveConversation();
  if (!conversation || conversation.messages.length === 0) {
    showToast("المحادثة فارغة أصلاً");
    return;
  }
  if (!window.confirm(`هل تريد مسح كل رسائل محادثة «${conversation.name}»؟`)) return;

  conversation.messages = [];
  conversation.unread = 0;
  saveState();
  render();
  showToast("تم مسح الرسائل");
});

elements.deleteChatButton.addEventListener("click", () => {
  const conversation = getActiveConversation();
  if (!conversation) return;
  if (!window.confirm(`هل تريد حذف محادثة «${conversation.name}» نهائياً؟`)) return;

  state.conversations = state.conversations.filter((item) => item.id !== conversation.id);
  state.activeChatId = state.conversations[0]?.id || null;
  saveState();
  render();
  elements.shell.classList.remove("chat-open");
  showToast("تم حذف المحادثة");
});

elements.resetButton.addEventListener("click", () => {
  if (!window.confirm("هل تريد حذف كل البيانات المحلية والعودة إلى محادثات البداية؟")) return;
  window.clearTimeout(replyTimer);
  elements.typingIndicator.hidden = true;
  state = seedState();
  saveState();
  render();
  elements.shell.classList.remove("chat-open");
  showToast("تمت إعادة تعيين البيانات");
});

elements.themeButton.addEventListener("click", () => {
  applyTheme(document.body.dataset.theme === "dark" ? "light" : "dark");
});

loadTheme();
saveState();
render();
autoResizeComposer();
