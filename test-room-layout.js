const fs = require("fs");

const html = fs.readFileSync("index.html", "utf8");
const css = fs.readFileSync("styles.css", "utf8");
const js = fs.readFileSync("app.js", "utf8");

for (const id of [
  "roomOwnerProfileButton", "roomFollowButton", "roomPrivateButton", "shareRoomButton",
  "roomSettingsToggle", "exitRoomButton", "sideGamesButton", "roomMusicButton",
  "sidePrivateButton", "sideGiftButton", "giftButton", "toolbarGamesButton",
  "toolbarMenuButton", "emojiToggleButton", "toolbarChatButton", "enableMicButton",
  "soundToggleButton", "chatForm", "chatInput", "chatMessages", "seatMenu"
]) {
  if (!html.includes(`id="${id}"`)) throw new Error(`Missing room control #${id}`);
}

for (const needle of [
  'class="room-scene-art"',
  'viewBox="0 0 430 932"',
  'preserveAspectRatio="xMidYMid slice"',
  'class="room-side-rail"',
  '<form id="chatForm" class="chat-form" hidden>'
]) {
  if (!html.includes(needle)) throw new Error(`Missing immersive room markup: ${needle}`);
}
if (html.includes('class="chat-head"') || html.includes("دردشة الغرفة</span>")) {
  throw new Error("Room chat title returned");
}
if (html.includes('class="room-social-bar"')) throw new Error("Crowded social row returned");

for (const needle of [
  'body[data-screen="room"] .topbar{display:none!important}',
  'body[data-screen="room"] #room{position:fixed;inset:0',
  'border:0;border-radius:0;background:#0a1230',
  '.room-side-rail{position:absolute',
  'body[data-screen="room"] .chat-messages{flex:1 1 auto',
  'background:transparent',
  'body[data-screen="room"] .room-toolbar{position:relative',
  'grid-template-columns:repeat(7,minmax(0,1fr))',
  'body[data-screen="room"] .room-toolbar>button{width:44px;height:44px',
  'border-radius:50%'
]) {
  if (!css.includes(needle)) throw new Error(`Missing immersive room CSS: ${needle}`);
}

const seats = js.slice(js.indexOf("function renderSeats()"), js.indexOf("function renderChat()"));
if (seats.includes("seat-role") || seats.includes('"فارغ"') || seats.includes('"مقفل"')) {
  throw new Error("Repeated seat status text returned");
}
if (!seats.includes('class="seat-number">${num}</span>')) throw new Error("Seat numbers missing");
for (const needle of [
  "function setChatComposer(open, focus = false)",
  "elements.sideGames?.addEventListener",
  "elements.sidePrivate?.addEventListener",
  "elements.sideGift?.addEventListener",
  "setChatComposer(open, open)"
]) {
  if (!js.includes(needle)) throw new Error(`Missing room interaction: ${needle}`);
}

// Layout arithmetic for the two requested phone sizes. Values mirror the
// appended room CSS: compact header, two seat rows, transparent chat,
// optional composer, and a seven-icon circular bottom toolbar.
for (const { width, height } of [{ width: 360, height: 740 }, { width: 390, height: 844 }]) {
  const compact = width <= 380;
  const headerMargin = compact ? 8 : 10;
  const headerPadding = compact ? 6 : 8;
  const headerInner = width - headerMargin * 2 - headerPadding * 2;
  const actionSize = 38;
  const actionsWidth = actionSize * 5 + 3 * 4;
  const headingWidth = headerInner - actionsWidth - (compact ? 6 : 8);
  if (headingWidth < 104) throw new Error(`Room heading too narrow at ${width}: ${headingWidth}`);

  const seatsPadding = compact ? 8 : 12;
  const seatGap = compact ? 4 : 6;
  const seatColumn = (width - seatsPadding * 2 - seatGap * 4) / 5;
  const avatar = compact ? 54 : 56;
  const currentAvatar = compact ? 60 : 62;
  if (avatar > seatColumn || currentAvatar > seatColumn + 1) {
    throw new Error(`Seat overflow at ${width}: column=${seatColumn}`);
  }

  const toolbarPadding = compact ? 8 : 12;
  const toolbarGap = compact ? 2 : 4;
  const toolbarButton = compact ? 42 : 44;
  const toolbarWidth = toolbarButton * 7 + toolbarGap * 6;
  if (toolbarWidth > width - toolbarPadding * 2) {
    throw new Error(`Toolbar overflow at ${width}: ${toolbarWidth}`);
  }

  const headerHeight = 8 + 52; // top margin + compact pill
  const mainTopPadding = compact ? 13 : 16;
  const seatRowHeight = compact ? 73 : 76;
  const seatRowsGap = compact ? 11 : 13;
  const seatsHeight = seatRowHeight * 2 + seatRowsGap;
  const toolbarHeight = 6 + toolbarButton + 8;
  const chatHeight = height - headerHeight - mainTopPadding - seatsHeight - toolbarHeight;
  const chatWithComposer = chatHeight - 56;
  if (chatHeight < 390 || chatWithComposer < 330) {
    throw new Error(`Chat area too short at ${width}x${height}: ${chatHeight}/${chatWithComposer}`);
  }

  const railTop = mainTopPadding + seatsHeight + 18;
  const railButton = compact ? 42 : 44;
  const railHeight = railButton * 4 + 7 * 3;
  const railBottomFromMainTop = railTop + railHeight;
  const mainHeight = height - headerHeight;
  if (railBottomFromMainTop > mainHeight - toolbarHeight - 24) {
    throw new Error(`Side rail overlaps toolbar at ${width}x${height}`);
  }
}

console.log("Dream immersive room layout checks passed (360x740, 390x844)");
