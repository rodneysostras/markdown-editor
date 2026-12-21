export const EMOJIS = {
  smile: "😄",
  grin: "😁",
  joy: "😂",
  wink: "😉",
  heart: "❤️",
  "+1": "👍",
  "-1": "👎",
  thumbsup: "👍",
  thumbsdown: "👎",
  tada: "🎉",
  rocket: "🚀",
  fire: "🔥",
  bug: "🐛",
  sparkles: "✨",
  white_check_mark: "✅",
  x: "❌",
  warning: "⚠️",
  bulb: "💡",
  memo: "📝",
  book: "📖",
  link: "🔗",
  lock: "🔒",
  unlock: "🔓",
  star: "⭐",
  eyes: "👀",
  clap: "👏",
  pray: "🙏",
  thinking: "🤔",
  sob: "😭",
  cry: "😢",
  sunglasses: "😎",
  coffee: "☕",
  pizza: "🍕",
  shipit: "🐿️",
  laugh: "😆",
  heart_eyes: "😍",
  ok_hand: "👌",
  wave: "👋",
  100: "💯",
  zap: "⚡",
  boom: "💥",
  question: "❓",
  exclamation: "❗",
};

export function emojiFor(shortcode) {
  return Object.hasOwn(EMOJIS, shortcode) ? EMOJIS[shortcode] : null;
}

export const emojiExtension = {
  parseInline: [
    {
      name: "EmojiPlus",
      parse(cx, next, pos) {
        if (next !== 58) return -1;
        const match = /^[+-][a-zA-Z_0-9]+:/.exec(cx.slice(pos + 1, cx.end));
        if (!match) return -1;
        return cx.addElement(cx.elt("Emoji", pos, pos + 1 + match[0].length));
      },
    },
  ],
};
