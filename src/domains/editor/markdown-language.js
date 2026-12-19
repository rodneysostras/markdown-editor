import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { emojiExtension } from "./emojis.js";

export const githubMarkdown = markdown({
  base: markdownLanguage,
  extensions: [emojiExtension],
  addKeymap: false,
  pasteURLAsLink: false,
});
export const githubParser = githubMarkdown.language.parser;
