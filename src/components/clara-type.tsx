import { PixelWordmark } from "@/components/pixel-wordmark";

/** Nome do assistente (Niko) no topo do chat, em pixel art como o "monevo". */
export function ClaraType({ className }: { className?: string }) {
  return (
    <PixelWordmark
      word="niko"
      scale={2}
      className={`${className ?? ""} niko-wordmark`}
      decorative
    />
  );
}
