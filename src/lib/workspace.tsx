// workspace icons (the names are stored in settings)
import { Book, Briefcase, Code, GameController, Heart, House, MusicNotes, Palette, Rocket, Star, type Icon } from "@phosphor-icons/react";

export const WS_ICONS: Record<string, Icon> = {
  house: House,
  book: Book,
  game: GameController,
  work: Briefcase,
  music: MusicNotes,
  code: Code,
  heart: Heart,
  star: Star,
  rocket: Rocket,
  art: Palette,
};

export function WsIcon({ name, size = 16, weight }: { name: string; size?: number; weight?: "regular" | "fill" | "bold" }) {
  const I = WS_ICONS[name] ?? House;
  return <I size={size} weight={weight} />;
}
