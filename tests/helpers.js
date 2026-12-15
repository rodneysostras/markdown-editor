import path from "node:path";
import { pathToFileURL } from "node:url";

export const fileUrl = pathToFileURL(path.resolve("index.html")).href;

export async function openEditor(page) {
  await page.goto(fileUrl);
  await page.locator(".cm-content").click();
}

export async function replaceDoc(page, text) {
  await page.keyboard.press("Control+A");
  await page.keyboard.insertText(text);
}

export async function readClipboard(page) {
  return (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, "\n");
}
