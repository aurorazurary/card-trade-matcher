// 网页上的全部文字
var TEXT = {
  cards: "我的卡", match: "换卡配对", share: "分享与备份",
  collected: "/ {n}", spareN: "可换 {n}", missN: "缺 {n}",
  search: "搜索", all: "全部", top: "高卡位", rare: "中卡位", common: "普卡",
  owned: "已有", missing: "缺少", spare: "可换", none: "无匹配结果",
  zoomTip: "两指捏合可以缩放", reset: "清空", resetAsk: "清空全部记录？", resetSafe: "可以在「分享与备份」找回", oldTitle: "清空前的记录", kinds: "{n} 种",
  edit: "修改", forTrade: "用于交换", history: "历史记录", noHistory: "暂无记录",
  close: "关闭", cancel: "取消", remove: "删除",

  pasteTitle: "粘贴链接", compare: "打开", badLink: "链接不完整", isBackup: "这是备份码，请确认使用的是换卡链接",
  fillStart: "帮对方填", fillSpare: "对方用于交换的", fillNeed: "对方缺的", onlyMine: "只看我缺的", onlySpare: "只看我可换的", showAll: "显示全部", fillDone: "配对", fillEdit: "修改", fillNone: "未选卡",
  saved: "看过的人", someone: "对方", me: "我",
  emptyMine: "还没有你的记录", addCards: "添加卡片", restoreGo: "恢复备份",
  youGet: "可以换到（{n}）", youGive: "可以给出（{n}）", nobody: "没有", even: "一换一：{s}",
  theirSpare: "对方可换（{n}）",

  deal: "换卡单", deals: "我的换卡单", from: "{a} 想和你换卡",
  myNick: "我的昵称", theirNick: "对方昵称", make: "生成换卡单", pickFirst: "未选卡",
  picked: "给 {a} 张，换 {b} 张", pickGive: "换 {b} 张，{a} 张给对方挑选", pickGet: "给 {a} 张，从 {b} 张里挑选",
  offerTitle: "我的换卡图", canGive: "我可以给出（{n}）", want: "我想要（{n}）",
  side: "{a} 给 {b}（{n}）", sideOpen: "{a} 给 {b}，可以挑（{n}）", choosing: "等对方挑", settle: "确定", onlyKept: "{c} 没有多的，自己留着 {n} 张", noneLeft: "{c} 你没有", useIt: "拿来换", toList: "返回", uneven: "不对等：{a} ⇄ {b}", nothing: "0 张",
  record: "记录换卡", recGive: "我给出的", recGet: "我换到的", date: "日期", recSave: "保存", noted: "已记录", with: "和{a}换卡",
  iGive: "我给出（{n}）", iGet: "我换到（{n}）",
  sendCopy: "复制链接", apply: "更新我的卡", applied: "已更新", waiting: "未更新", alreadyDone: "已经更新过了",
  takeBack: "撤回", off: "已撤回", again: "重新更新", stuck: "{c} 已经换走，不能撤回",
  valid: "有效", invalid: "已失效",
  clash: "{c} 也在另一张换卡单里", already: "你已经有 {c}", notSaved: "未保存成功",
  flip: "对调双方", picture: "保存图片", download: "下载", noPicture: "图片生成失败",
  dealMsg: "{a} 想和你换卡\n{l}",

  linkTitle: "换卡链接", nick: "昵称", copyLink: "复制链接", copied: "已复制", copyFail: "复制失败，请手动复制",
  backTitle: "备份", copyBack: "复制备份码", savePic: "下载图片记录", withPic: "连图一起转发", noShare: "这个浏览器不能转发", send: "转发", shareFail: "转发失败", mailTitle: "换卡匹配备份码", never: "未备份", changed: "有改动，还未备份", safe: "已备份",
  restTitle: "恢复", restPh: "粘贴备份码", restore: "恢复", badBack: "备份码错误", isTrade: "这是换卡链接",
  restAsk: "用备份的 {b} 种卡，替换现在的 {a} 种？", replace: "替换", restored: "已恢复",
  noSave: "浏览器无保存权限，请先复制备份码", corrupt: "数据损坏无法读取，请用备份码恢复",

  skip: "跳过", back: "上一步", next: "下一步", done: "完成"
};

// 第一次打开时的使用说明。tab = 先切到哪一页，at = 圈出哪个位置
var GUIDE = [
  { tab: "cards", at: ".card .count", title: "调整卡牌数量" },
  { tab: "cards", at: ".card .more", title: "修改可交换的卡牌张数" },
  { tab: "share", at: "#linkbox", title: "复制链接发给别人" },
  { tab: "match", at: "#pastebox", title: "粘贴别人的链接，自动配对" },
  { tab: "share", at: "#backbox", title: "存好备份码，换设备也能恢复" }
];
