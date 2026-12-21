const HEX = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const RGB =
  /^rgb\([ \t]*(\d{1,3})[ \t]*,[ \t]*(\d{1,3})[ \t]*,[ \t]*(\d{1,3})[ \t]*\)$/;
const HSL =
  /^hsl\([ \t]*(\d{1,3})[ \t]*,[ \t]*(\d{1,3})%[ \t]*,[ \t]*(\d{1,3})%[ \t]*\)$/;

export function colorFromCode(text) {
  if (HEX.test(text)) return text;
  const rgb = RGB.exec(text);
  if (rgb) {
    const channels = rgb.slice(1).map(Number);
    return channels.every((value) => value <= 255) ? text : null;
  }
  const hsl = HSL.exec(text);
  if (hsl) {
    const [h, s, l] = hsl.slice(1).map(Number);
    return h <= 360 && s <= 100 && l <= 100 ? text : null;
  }
  return null;
}
