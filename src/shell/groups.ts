// tab groups: the colours (comet-tuned versions of the usual ones)
export const GROUP_COLORS: Record<string, string> = {
  teal: "#22b8cf",
  blue: "#5b8cff",
  violet: "#9b7bff",
  pink: "#ff6fb1",
  red: "#ff6b6b",
  orange: "#ff9f43",
  yellow: "#f7d154",
  green: "#3ddc97",
  grey: "#9aa4ad",
};
export const groupHex = (c: string) => GROUP_COLORS[c] ?? GROUP_COLORS.teal;
