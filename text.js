// 网页上的全部文字
var TEXT = {
  cards: "我的卡", match: "换卡配对", share: "分享与备份",
  collected: "/ {n} 已收集", spareN: "{n} 张可换", missN: "缺 {n} 张",
  search: "搜索卡名、拼音或编号",
  all: "全部", top: "高卡位", rare: "中卡位", common: "普卡",
  owned: "已有", missing: "缺少", spare: "可换", unsure: "名字待确认",
  none: "没有找到卡片。",
  added: "{c}：{k} {v}", undo: "撤销", undone: "已撤销", close: "关闭",
  depositHint: "还在主播那里", shippedHint: "已寄给我",
  moveOne: "一张 寄存 → 发出", canTrade: "可换 {n} 张", noTrade: "没有可换的",
  guess: "图案难以辨认，名字是猜测。", unknown: "图案无法辨认，按外观命名。",
  pasteTitle: "打开对方的换卡链接", pastePh: "把对方的链接或消息粘贴到这里", compare: "开始配对",
  badLink: "链接不完整或不是换卡链接，请对方重新复制。", isBackup: "这是备份码，不是换卡链接。请到「分享与备份」恢复。",
  saved: "看过的人", someone: "对方", remove: "删除", removed: "已删除", openedOn: "{d} 打开的链接",
  emptyMine: "这个浏览器里还没有你的卡，无法配对。请先添加卡片；如果存在别的浏览器里，请用备份码恢复。",
  addCards: "添加卡片", restoreGo: "恢复备份",
  youGet: "你可以换到（{n}）", youGive: "你可以给出（{n}）", noGet: "对方没有你缺的卡。", noGive: "你没有对方缺的卡。",
  even: "同卡位一换一：{s}", noEven: "没有同卡位的一换一。",
  diffStreamer: "主播不同：你的是「{a}」，对方是「{b}」。寄存的卡可能无法交换。",
  snapshot: "根据对方链接里的数据配对。如果之后换过卡，请对方发新链接。",
  copyMsg: "复制换卡消息", theirSpare: "对方全部可换（{n}）",
  nick: "昵称", streamer: "寄存在哪个主播", optional: "可不填。两项都会显示在换卡链接里。",
  linkTitle: "你的换卡链接", linkWhat: "只显示你缺的卡和可换的寄存重复卡，不显示数量和存放位置。卡片变动后请重新发送。",
  copyLink: "复制换卡链接", copied: "已复制", copyFail: "复制失败，请手动选中复制。", localOnly: "这是本机版本，链接只能在这台电脑上打开。",
  backTitle: "备份", backWhat: "卡片只保存在这个浏览器里。请把备份码存好（比如发给自己），可以恢复全部卡片，也可以转到别的浏览器，例如微信内置浏览器。",
  copyBack: "复制备份码", never: "还没有备份", changed: "上次备份后有改动", safe: "备份是最新的",
  restTitle: "恢复", restPh: "粘贴备份码", restore: "恢复",
  badBack: "备份码不完整或有误，没有改动任何数据。", isTrade: "这是换卡链接，不是备份码，没有改动任何数据。",
  restAsk: "备份里有 {b} 种卡，会替换现在的 {a} 种。", replace: "替换", cancel: "取消", restored: "已恢复",
  shipTitle: "主播全部发货了？", shipWhat: "把全部 {n} 张寄存改成发出，之后不再拿来交换。", shipBtn: "全部改成发出", shipped: "已全部改成发出",
  noSave: "浏览器不允许保存，关闭前请复制备份码。", corrupt: "保存的数据无法读取，已保留副本，请用备份码恢复。",
  msg: "你好！可以换卡：\n我想要：{g}\n我可以给：{v}",
  skip: "跳过", back: "上一步", next: "下一步", start: "开始", done: "开始使用"
};

// 第一次打开时的使用说明。tab = 先切到哪一页，at = 圈出哪个位置
var GUIDE = [
  { title: "欢迎！", text: "记下你有哪些卡，打开别人的链接，就能看到你们可以换什么。花一分钟看看怎么用。" },
  { tab: "cards", at: '.card [data-add="in"]', title: "卡还在主播那里？点「寄存」", text: "点一下加一张。寄存的卡有重复，才会拿来和别人交换。" },
  { tab: "cards", at: '.card [data-add="out"]', title: "已经寄给你了？点「发出」", text: "这张卡算已收集，但不会拿来交换，因为寄回去太麻烦。" },
  { tab: "cards", at: ".card .pic", title: "点错了？点图片", text: "点开图片可以减少数量，也可以把一张寄存改成发出。" },
  { tab: "cards", at: ".tools", title: "快速找卡", text: "可以搜卡名、拼音或编号，打错字或只打一半也能找到。下面可以按卡位或「缺少」「可换」筛选。" },
  { tab: "share", at: "#linkbox", title: "把链接发给别人", text: "加好卡后，在这里复制你的换卡链接，发到群里或发给朋友。" },
  { tab: "match", at: "#pastebox", title: "看看能换什么", text: "点开别人的链接会自动配对，也可以把链接粘贴到这里。" },
  { tab: "share", at: "#backbox", title: "记得备份", text: "卡片只存在这个浏览器里。复制备份码发给自己，换手机或清了缓存也能恢复。" }
];
