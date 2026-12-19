const MENTION_BODY =
  "[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?(?:\\/[A-Za-z0-9][A-Za-z0-9_.-]*)?";

export const FOOTNOTE_DEF = /^ {0,3}\[\^([^\s\]]+)\]:[ \t]*/;
export const FOOTNOTE_REF_SOURCE = /^\[\^[^\s\]]+\]$/;

export const EDITOR_TOKEN = new RegExp(
  `\\[\\^([^\\s\\]]+)\\]|@(${MENTION_BODY})|#(\\d+)`,
  "g",
);
export const INLINE_TOKEN = new RegExp(`@(${MENTION_BODY})|#(\\d+)`, "g");

const MENTION_BEFORE = /[A-Za-z0-9_/]/;
const MENTION_AFTER = /[A-Za-z0-9-]/;
const ISSUE_BEFORE = /[A-Za-z0-9_/\\]/;
const ISSUE_AFTER = /[A-Za-z0-9_]/;

export function mentionBoundariesOk(before, after) {
  return !MENTION_BEFORE.test(before) && !MENTION_AFTER.test(after);
}

export function issueBoundariesOk(before, after) {
  return !ISSUE_BEFORE.test(before) && !ISSUE_AFTER.test(after);
}
