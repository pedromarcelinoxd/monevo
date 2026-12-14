/** Palavras em pixel art, no mesmo traço do gato do Monevo. */
const GLYPHS: Record<string, string[]> = {
  m: ["####.", "#.#.#", "#.#.#", "#.#.#", "#.#.#"],
  o: [".##.", "#..#", "#..#", "#..#", ".##."],
  n: ["###.", "#..#", "#..#", "#..#", "#..#"],
  e: [".##.", "#..#", "####", "#...", ".###"],
  v: ["#...#", "#...#", "#...#", ".#.#.", "..#.."],
  i: ["#", ".", "#", "#", "#", "#", "#"],
  k: ["#...", "#...", "#..#", "#.#.", "##..", "#.#.", "#..#"],
};

function layout(word: string) {
  const glyphs = [...word.toLowerCase()].map((ch) => GLYPHS[ch] ?? [" "]);
  const rows = Math.max(...glyphs.map((g) => g.length));
  let x = 0;
  let d = "";
  for (const glyph of glyphs) {
    const offset = rows - glyph.length;
    glyph.forEach((line, y) => {
      [...line].forEach((cell, cx) => {
        if (cell === "#") d += `M${x + cx} ${y + offset}h1v1h-1z`;
      });
    });
    x += Math.max(...glyph.map((l) => l.length)) + 1;
  }
  return { d, cols: x - 1, rows };
}

export function PixelWordmark({
  word,
  scale = 3,
  className,
  decorative = false,
}: {
  word: string;
  /** Tamanho de cada pixel em px. */
  scale?: number;
  className?: string;
  decorative?: boolean;
}) {
  const { d, cols, rows } = layout(word);
  return (
    <svg
      className={className}
      viewBox={`0 0 ${cols} ${rows}`}
      width={cols * scale}
      height={rows * scale}
      fill="currentColor"
      shapeRendering="crispEdges"
      {...(decorative
        ? { "aria-hidden": true }
        : { role: "img", "aria-label": word })}
    >
      <path d={d} />
    </svg>
  );
}
