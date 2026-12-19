const MERMAID_URL =
  "https://cdn.jsdelivr.net/npm/mermaid@13.0.0/dist/mermaid.esm.min.mjs";
let mermaidPromise = null;
let lastMermaidTheme = null;
let mermaidSeq = 0;
let mermaidEpoch = 0;

export function getMermaidEpoch() {
  return mermaidEpoch;
}

export function bumpMermaidEpoch() {
  mermaidEpoch++;
}

export function loadMermaid() {
  if (!mermaidPromise) {
    mermaidPromise = import(/* @vite-ignore */ MERMAID_URL)
      .then((mod) => mod.default ?? mod)
      .catch((error) => {
        mermaidPromise = null;
        throw error;
      });
  }
  return mermaidPromise;
}

export function mermaidTheme() {
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "default";
}

export async function ensureMermaid(theme) {
  const mermaid = await loadMermaid();
  if (theme !== lastMermaidTheme) {
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: "strict",
      suppressErrorRendering: true,
      theme,
    });
    lastMermaidTheme = theme;
  }
  return mermaid;
}

export function buildCodeBlock(info, code) {
  const pre = document.createElement("pre");
  pre.className = "cm-code-block";
  if (info) {
    const lang = document.createElement("span");
    lang.className = "cm-code-lang";
    lang.textContent = info;
    pre.appendChild(lang);
  }
  const codeEl = document.createElement("code");
  codeEl.textContent = code;
  pre.appendChild(codeEl);
  return pre;
}

export async function renderMermaidInto(wrap, code, epoch, info) {
  try {
    const mermaid = await ensureMermaid(mermaidTheme());
    const id = `cm-mermaid-${++mermaidSeq}`;
    const res = await mermaid.render(id, code);
    const svg = typeof res === "string" ? res : res?.svg;
    const parsed = new DOMParser().parseFromString(
      String(svg),
      "image/svg+xml",
    );
    const svgEl = parsed.documentElement;
    if (
      svgEl?.nodeName.toLowerCase() !== "svg" ||
      parsed.querySelector("parsererror")
    ) {
      throw new Error("invalid svg");
    }
    if (!wrap.isConnected || epoch !== mermaidEpoch) return;
    wrap.replaceChildren(document.importNode(svgEl, true));
  } catch {
    if (!wrap.isConnected || epoch !== mermaidEpoch) return;
    wrap.classList.add("cm-mermaid-fallback");
    wrap.replaceChildren(buildCodeBlock(info, code));
  }
}
