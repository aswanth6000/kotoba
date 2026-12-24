import type { TileMark } from "@/lib/game";

export type ShareResultInput = {
  puzzleDate: string;
  puzzleMode: "daily" | "archive";
  status: "won" | "lost";
  guesses: ReadonlyArray<{ marks: readonly TileMark[] }>;
  origin: string;
};

export type ShareCardTheme = "light" | "dark";

const CARD_WIDTH = 1080;
const CARD_HEIGHT = 1350;
const SHARE_EMOJI: Record<TileMark, string> = {
  correct: "🟩",
  present: "🟨",
  absent: "⬛",
};

const CARD_PALETTES = {
  light: {
    background: "#f4f2ec",
    surface: "#fbfaf6",
    foreground: "#292a24",
    muted: "#73756c",
    border: "#d7d5cb",
    accent: "#896a43",
    correct: "#5e7f5c",
    present: "#a67c3d",
    absent: "#9a9d94",
  },
  dark: {
    background: "#11130f",
    surface: "#191b17",
    foreground: "#f0eee7",
    muted: "#a2a399",
    border: "#353831",
    accent: "#c5a36c",
    correct: "#587955",
    present: "#8c6d3a",
    absent: "#454a43",
  },
} as const;

function formattedDate(date: string) {
  return new Intl.DateTimeFormat("en", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(date + "T12:00:00.000Z"));
}

function getPlayUrl(origin: string) {
  return new URL("/", origin).toString();
}

function getResultLabel(input: ShareResultInput) {
  return `${input.puzzleMode === "archive" ? "Archive · " : ""}${formattedDate(input.puzzleDate)}`;
}

function getScore(input: ShareResultInput) {
  return input.status === "won" ? `${input.guesses.length}/6` : "X/6";
}

export function createShareResultText(input: ShareResultInput) {
  const rows = input.guesses
    .map(({ marks }) => marks.map((mark) => SHARE_EMOJI[mark]).join(""))
    .join("\n");

  return [
    `Kotoba · ${getResultLabel(input)} · ${getScore(input)}`,
    "",
    rows,
    "",
    `Play: ${getPlayUrl(input.origin)}`,
  ].join("\n");
}

export async function copyShareResultText(text: string) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // Try the selection-based fallback when clipboard permission is unavailable.
    }
  }

  const activeElement = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.setAttribute("aria-hidden", "true");
  textarea.tabIndex = -1;
  textarea.style.position = "fixed";
  textarea.style.left = "-9999px";
  textarea.style.opacity = "0";
  textarea.style.pointerEvents = "none";
  document.body.appendChild(textarea);

  let copied = false;
  try {
    textarea.focus({ preventScroll: true });
    textarea.select();
    copied = typeof document.execCommand === "function" && document.execCommand("copy");
  } finally {
    textarea.remove();
    activeElement?.focus({ preventScroll: true });
  }

  if (!copied) throw new Error("Clipboard access is unavailable.");
}

function loadLogo(theme: ShareCardTheme) {
  return new Promise<HTMLImageElement | null>((resolve) => {
    const logo = new window.Image();
    logo.onload = () => resolve(logo);
    logo.onerror = () => resolve(null);
    logo.src = theme === "dark" ? "/kotoba-mark-light.png" : "/kotoba-mark-dark.png";
  });
}

function roundRect(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  context.beginPath();
  context.roundRect(x, y, width, height, radius);
}

export async function createShareResultCard(input: ShareResultInput, theme: ShareCardTheme) {
  if (!input.puzzleDate || input.guesses.length < 1 || input.guesses.length > 6) {
    throw new Error("A completed Kotoba result is required to create a share card.");
  }
  if (input.guesses.some(({ marks }) => marks.length !== 5)) {
    throw new Error("Each shared guess must contain five tile results.");
  }

  const canvas = document.createElement("canvas");
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Your browser could not prepare the share card.");

  const palette = CARD_PALETTES[theme];
  context.fillStyle = palette.background;
  context.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  roundRect(context, 34, 34, CARD_WIDTH - 68, CARD_HEIGHT - 68, 32);
  context.fillStyle = palette.surface;
  context.fill();
  context.strokeStyle = palette.border;
  context.lineWidth = 2;
  context.stroke();

  const logo = await loadLogo(theme);
  if (logo) {
    context.drawImage(logo, (CARD_WIDTH - 420) / 2, 70, 420, 140);
  } else {
    context.fillStyle = palette.foreground;
    context.font = '600 78px Georgia, "Times New Roman", serif';
    context.textAlign = "center";
    context.fillText("kotoba", CARD_WIDTH / 2, 168);
  }

  context.textAlign = "center";
  context.fillStyle = palette.muted;
  context.font = '700 25px system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
  context.fillText(getResultLabel(input).toUpperCase(), CARD_WIDTH / 2, 300, 900);

  context.fillStyle = palette.foreground;
  context.font = 'normal 150px Georgia, "Times New Roman", serif';
  context.fillText(getScore(input), CARD_WIDTH / 2, 450);

  context.fillStyle = palette.accent;
  context.font = '700 23px system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
  const resultDescription = input.status === "won"
    ? `SOLVED IN ${input.guesses.length} ${input.guesses.length === 1 ? "GUESS" : "GUESSES"}`
    : "THE WORD GOT AWAY";
  context.fillText(resultDescription, CARD_WIDTH / 2, 502);

  const tileSize = 84;
  const tileGap = 14;
  const gridHeight = 6 * tileSize + 5 * tileGap;
  const resultHeight = input.guesses.length * tileSize + (input.guesses.length - 1) * tileGap;
  const gridTop = 535 + (gridHeight - resultHeight) / 2;
  const gridWidth = 5 * tileSize + 4 * tileGap;
  const gridLeft = (CARD_WIDTH - gridWidth) / 2;

  input.guesses.forEach(({ marks }, rowIndex) => {
    marks.forEach((mark, columnIndex) => {
      const x = gridLeft + columnIndex * (tileSize + tileGap);
      const y = gridTop + rowIndex * (tileSize + tileGap);
      roundRect(context, x, y, tileSize, tileSize, 12);
      context.fillStyle = palette[mark];
      context.fill();
    });
  });

  context.strokeStyle = palette.border;
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(112, 1164);
  context.lineTo(CARD_WIDTH - 112, 1164);
  context.stroke();

  context.fillStyle = palette.foreground;
  context.font = '700 24px system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
  context.fillText("PLAY KOTOBA", CARD_WIDTH / 2, 1220);

  let site = input.origin;
  try {
    site = new URL(input.origin).host;
  } catch {
    // Keep the provided origin if it cannot be parsed as a URL.
  }
  context.fillStyle = palette.muted;
  context.font = '400 24px system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
  context.fillText(site, CARD_WIDTH / 2, 1267, 820);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Your browser could not export the share card."));
    }, "image/png");
  });
}
