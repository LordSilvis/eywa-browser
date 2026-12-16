// the chatbots the sidebar assistant can be, and their marks (also in the address bar's "ask" row)
import { SiGooglegemini, SiPerplexity } from "react-icons/si";
import { RiOpenaiFill as SiOpenai } from "react-icons/ri";
import type { IconType } from "react-icons";
import { Favicon } from "./ui";

/** chatbots the sidebar assistant can be (each opens its own site in the panel; you sign in there) */
export const ASSISTANTS = [
  // eywa's own: 4how searches the web or reads the page you have open, and answers with sources
  { id: "4how", name: "4how", url: "https://eywa.lol/ask?panel=1", by: "eywa" },
  { id: "chatgpt", name: "ChatGPT", url: "https://chatgpt.com/", by: "OpenAI" },
  { id: "gemini", name: "Gemini", url: "https://gemini.google.com/app", by: "Google" },
  { id: "copilot", name: "Copilot", url: "https://copilot.microsoft.com/", by: "Microsoft" },
  { id: "perplexity", name: "Perplexity", url: "https://www.perplexity.ai/", by: "Perplexity" },
  { id: "mistral", name: "Le Chat", url: "https://chat.mistral.ai/chat", by: "Mistral AI" },
  { id: "deepseek", name: "DeepSeek", url: "https://chat.deepseek.com/", by: "DeepSeek" },
];

/** an assistant's own mark (bundled, so it shows even before its site was ever opened), else its site's icon */
const AI_MARK: Record<string, [IconType, string | undefined]> = { chatgpt: [SiOpenai, undefined], gemini: [SiGooglegemini, "#8E75B2"], perplexity: [SiPerplexity, "#20B8CD"] };
export function AiIcon({ a, size }: { a: (typeof ASSISTANTS)[number]; size: number }) {
  if (a.id === "4how") return <FourhowMark size={size} />;
  const m = AI_MARK[a.id];
  if (!m) return <Favicon url={a.url} size={size} />;
  const [I, color] = m;
  return <I size={size} color={color} className="shrink-0" />;
}


/** 4how's mark: a planet like comet's profile planets, in the colours of eywa's installer sky (teal, deep green,
 * olive, a burnt orange), lit from the top left, with a thin orbit and his spark. bundled (public/4how-mark.svg) */
export function FourhowMark({ size }: { size: number }) {
  return <img src="/4how-mark.svg" alt="" width={size} height={size} draggable={false} className="shrink-0 select-none" style={{ width: size, height: size }} />;
}
