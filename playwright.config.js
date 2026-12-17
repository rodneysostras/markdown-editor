export default {
  testDir: "./tests",
  use: {
    channel: "msedge",
    headless: true,
    permissions: ["clipboard-read", "clipboard-write"],
  },
  reporter: "line",
};
