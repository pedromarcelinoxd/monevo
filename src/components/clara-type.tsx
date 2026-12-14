/** Nome do assistente (Niko) no topo do chat, no mesmo estilo do "monevo". */
export function ClaraType({ className }: { className?: string }) {
  return (
    <span className={`${className ?? ""} niko-wordmark`} aria-hidden="true">
      niko
    </span>
  );
}
