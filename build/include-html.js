import { readFile } from "node:fs/promises";
import path from "node:path";

const INCLUDE_PATTERN = /<!--\s*@include\s+["']?([^\s"']+)["']?\s*-->/g;

async function expandIncludes(html, sourceFile, stack) {
  const matches = [...html.matchAll(INCLUDE_PATTERN)];
  if (matches.length === 0) return html;

  let result = "";
  let cursor = 0;
  for (const match of matches) {
    const includePath = path.resolve(path.dirname(sourceFile), match[1]);
    if (stack.includes(includePath)) {
      throw new Error(
        `@include circular: ${path.relative(process.cwd(), includePath)}`,
      );
    }
    let content;
    try {
      content = await readFile(includePath, "utf8");
    } catch {
      throw new Error(
        `@include não encontrado: ${match[1]} (referenciado em ${path.relative(process.cwd(), sourceFile)})`,
      );
    }
    const expanded = await expandIncludes(content, includePath, [
      ...stack,
      includePath,
    ]);
    result += html.slice(cursor, match.index) + expanded;
    cursor = match.index + match[0].length;
  }
  return result + html.slice(cursor);
}

export function includeHtml() {
  return {
    name: "include-html",
    transformIndexHtml: {
      order: "pre",
      async handler(html, ctx) {
        const sourceFile =
          ctx.filename ?? path.resolve(process.cwd(), "index.html");
        return expandIncludes(html, sourceFile, [sourceFile]);
      },
    },
  };
}
