import { Orbit } from "./Orbit";
import { useEffect, useRef } from "react";
import type { Direction, LevelSpec, RobotMood, TraceFrame } from "../types/game";

interface PixelStageProps {
  level: LevelSpec;
  currentFrame: TraceFrame | null;
  allFrames: TraceFrame[];
  currentIndex: number;
  showCoords: boolean;
  isError: boolean;
  mood?: RobotMood;
  reactionSpeech?: string | null;
  compact?: boolean;
}

export function PixelStage({
  level,
  currentFrame,
  allFrames,
  currentIndex,
  showCoords,
  isError,
  mood = "idle",
  reactionSpeech = null,
  compact = false,
}: PixelStageProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Compute live world state up to currentIndex
  const collectedIds = new Set<string>(currentFrame?.bot.collected ?? []);
  const repairedIds = new Set<string>(currentFrame?.bot.repaired ?? []);
  const routedCrates: Record<string, boolean> = {};
  let latestSpeech: string | null = currentFrame?.speech ?? null;

  for (let i = 0; i <= currentIndex && i < allFrames.length; i++) {
    const f = allFrames[i];
    if (f.world_delta?.crateId && typeof f.world_delta.accepted === "boolean") {
      routedCrates[String(f.world_delta.crateId)] = f.world_delta.accepted;
    }
    if (i === currentIndex && f.speech) {
      latestSpeech = f.speech;
    }
  }

  const activeSpeech = latestSpeech ?? reactionSpeech;
  const usingReactionSpeech = !latestSpeech && Boolean(reactionSpeech);

  const botX = currentFrame?.bot.x ?? level.botStart.x;
  const botY = currentFrame?.bot.y ?? level.botStart.y;
  const botDir: Direction = currentFrame?.bot.dir ?? level.botStart.dir;
  const botEnergy = currentFrame?.bot.energy ?? level.botStart.energy;
  const botAction = currentFrame?.action ?? "start";

  const rawCrates = level.scenarioData?.crates;
  const crates = Array.isArray(rawCrates)
    ? rawCrates.filter(
        (c): c is { id: string; item?: string; qty?: unknown } =>
          Boolean(c) && typeof c === "object" && typeof (c as { id?: unknown }).id === "string"
      )
    : [];

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const cols = level.grid.width;
    const rows = level.grid.height;
    const tile = compact
      ? Math.min(48, Math.floor(295 / Math.max(cols, rows + 0.35)))
      : Math.min(72, Math.floor(420 / Math.max(cols, rows + 0.5)));
    const pad = compact ? 12 : 20;
    const logicalW = cols * tile + pad * 2;
    const logicalH = rows * tile + pad * 2;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = logicalW * dpr;
    canvas.height = logicalH * dpr;
    canvas.style.maxWidth = `${logicalW}px`;
    canvas.style.aspectRatio = `${logicalW} / ${logicalH}`;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;

    // Brushed metal bezel
    ctx.fillStyle = "#95a4cc";
    ctx.fillRect(0, 0, logicalW, logicalH);

    // Outer pixel bezel around grid
    ctx.fillStyle = "#1E242B";
    ctx.fillRect(pad - 4, pad - 4, cols * tile + 8, rows * tile + 8);

    const wallSet = new Set(level.grid.walls.map(([wx, wy]) => `${wx},${wy}`));

    // Draw floor tiles & walls
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const px = pad + x * tile;
        const py = pad + y * tile;
        const isWall = wallSet.has(`${x},${y}`);

        if (isWall) {
          // Hazard industrial block
          ctx.fillStyle = "#3A424D";
          ctx.fillRect(px, py, tile, tile);
          ctx.fillStyle = "#4D5765";
          ctx.fillRect(px + 3, py + 3, tile - 6, tile - 6);
          // Subtle warning stripe
          ctx.fillStyle = "#DC5342";
          ctx.fillRect(px + 6, py + Math.floor(tile / 2) - 3, tile - 12, 6);
          ctx.fillStyle = "#1E242B";
          ctx.fillRect(px + 6, py + 6, 4, 4);
          ctx.fillRect(px + tile - 10, py + tile - 10, 4, 4);
        } else {
          // Checkerboard sunlit metal floor
          ctx.fillStyle = (x + y) % 2 === 0 ? "#ecf6ff" : "#d7e6fa";
          ctx.fillRect(px, py, tile, tile);
          ctx.strokeStyle = "#b2c5e2";
          ctx.lineWidth = 1;
          ctx.strokeRect(px + 0.5, py + 0.5, tile - 1, tile - 1);
          // Tiny corner bolt
          ctx.fillStyle = "#98abc9";
          ctx.fillRect(px + 4, py + 4, 2, 2);
          ctx.fillRect(px + tile - 6, py + tile - 6, 2, 2);

          if (showCoords) {
            ctx.fillStyle = "#586b91";
            ctx.font = "10px monospace";
            ctx.fillText(`${x},${y}`, px + 5, py + tile - 6);
          }
        }
      }
    }

    // Draw chargers
    for (const ch of level.entities.chargers ?? []) {
      const px = pad + ch.x * tile;
      const py = pad + ch.y * tile;
      ctx.fillStyle = "#D9F5EC";
      ctx.fillRect(px + 6, py + 6, tile - 12, tile - 12);
      ctx.strokeStyle = "#1F9D8B";
      ctx.lineWidth = 2;
      ctx.strokeRect(px + 6, py + 6, tile - 12, tile - 12);
      // Pixel lightning bolt
      const cx = px + tile / 2;
      const cy = py + tile / 2;
      ctx.fillStyle = "#1F9D8B";
      ctx.fillRect(cx - 2, cy - 10, 6, 6);
      ctx.fillRect(cx - 6, cy - 4, 12, 5);
      ctx.fillRect(cx - 1, cy + 1, 6, 9);
    }

    // Draw beacons
    for (const b of level.entities.beacons ?? []) {
      const px = pad + b.x * tile;
      const py = pad + b.y * tile;
      const cx = px + tile / 2;
      const cy = py + tile / 2;
      ctx.fillStyle = "#2A3342";
      ctx.fillRect(cx - 10, cy + 4, 20, 8);
      ctx.fillStyle = "#E89B2D";
      ctx.fillRect(cx - 3, cy - 10, 6, 14);
      ctx.fillStyle = "#1F9D8B";
      ctx.fillRect(cx - 6, cy - 14, 12, 5);
      ctx.fillStyle = "#1E242B";
      ctx.font = "bold 10px monospace";
      ctx.fillText(b.id, px + 6, py + 13);
    }

    // Draw crystals (remaining)
    for (const c of level.entities.crystals ?? []) {
      if (collectedIds.has(c.id)) continue;
      const px = pad + c.x * tile;
      const py = pad + c.y * tile;
      const cx = Math.floor(px + tile / 2);
      const cy = Math.floor(py + tile / 2);
      const mainColor = c.kind === "teal" ? "#1F9D8B" : "#E89B2D";
      const hiColor = c.kind === "teal" ? "#7FE7D5" : "#FCD581";

      // Shadow
      ctx.fillStyle = "rgba(30,36,43,0.18)";
      ctx.fillRect(cx - 10, cy + 11, 20, 4);
      // Pixel diamond crystal
      ctx.fillStyle = "#1E242B";
      ctx.fillRect(cx - 6, cy - 13, 12, 26);
      ctx.fillRect(cx - 11, cy - 7, 22, 14);
      ctx.fillStyle = mainColor;
      ctx.fillRect(cx - 4, cy - 11, 8, 22);
      ctx.fillRect(cx - 9, cy - 5, 18, 10);
      ctx.fillStyle = hiColor;
      ctx.fillRect(cx - 5, cy - 7, 4, 8);
    }

    // Draw broken/repaired circuit nodes
    for (const n of level.entities.brokenNodes ?? []) {
      const fixed = repairedIds.has(n.id);
      const px = pad + n.x * tile;
      const py = pad + n.y * tile;
      const cx = Math.floor(px + tile / 2);
      const cy = Math.floor(py + tile / 2);

      ctx.fillStyle = "#1E242B";
      ctx.fillRect(cx - 14, cy - 14, 28, 28);
      ctx.fillStyle = fixed ? "#1F9D8B" : "#DC5342";
      ctx.fillRect(cx - 11, cy - 11, 22, 22);
      ctx.fillStyle = "#FFFDF8";
      if (fixed) {
        // Pixel checkmark
        ctx.fillRect(cx - 6, cy + 1, 4, 4);
        ctx.fillRect(cx - 2, cy + 4, 4, 4);
        ctx.fillRect(cx + 2, cy - 3, 4, 7);
        ctx.fillRect(cx + 5, cy - 6, 3, 4);
      } else {
        // Pixel spark X
        ctx.fillRect(cx - 6, cy - 6, 4, 4);
        ctx.fillRect(cx + 2, cy - 6, 4, 4);
        ctx.fillRect(cx - 2, cy - 2, 4, 4);
        ctx.fillRect(cx - 6, cy + 2, 4, 4);
        ctx.fillRect(cx + 2, cy + 2, 4, 4);
      }
    }

    // Draw PyBot sprite
    const bx = pad + botX * tile;
    const by = pad + botY * tile;
    const cx = Math.floor(bx + tile / 2);
    const cy = Math.floor(by + tile / 2);
    const isHappy = !isError && botAction !== "error" && mood === "happy";
    const isConfused = !isError && botAction !== "error" && mood === "confused";
    const shakeX = isError || botAction === "error" ? 3 : isConfused ? 2 : 0;
    const bounceY = isHappy ? -3 : 0;

    // Ground shadow
    ctx.fillStyle = "rgba(30,36,43,0.22)";
    ctx.fillRect(cx - 14 + shakeX, cy + 15, 28, 5);

    // Antenna
    ctx.fillStyle = "#1E242B";
    ctx.fillRect(cx - 1 + shakeX, cy - 22 + bounceY, 3, 7);
    ctx.fillStyle =
      botAction === "error" || isError
        ? "#DC5342"
        : isHappy || botAction === "collect" || botAction === "repair"
          ? "#1F9D8B"
          : "#E89B2D";
    ctx.fillRect(cx - 4 + shakeX, cy - 25 + bounceY, 9, 5);

    // Tiny pixel "?" above antenna when confused
    if (isConfused) {
      ctx.fillStyle = "#B83828";
      ctx.font = "bold 12px monospace";
      ctx.fillText("?", cx + 8 + shakeX, cy - 19);
    }

    // Chassis body
    ctx.fillStyle = "#1E242B";
    ctx.fillRect(cx - 16 + shakeX, cy - 15 + bounceY, 32, 27);
    ctx.fillStyle = "#FFFDF8";
    ctx.fillRect(cx - 13 + shakeX, cy - 12 + bounceY, 26, 21);

    // Visor screen
    ctx.fillStyle = "#122348";
    ctx.fillRect(cx - 10 + shakeX, cy - 8 + bounceY, 20, 12);

    ctx.fillStyle = "#2dbdab";
    ctx.fillRect(cx - 13 + shakeX, cy + 6 + bounceY, 26, 3);
    ctx.fillStyle = "#ffab38";
    ctx.fillRect(cx - 19 + shakeX, cy - 10 + bounceY, 4, 7);
    ctx.fillRect(cx + 15 + shakeX, cy - 10 + bounceY, 4, 7);

    // Directional eyes / emotional expressions
    const eyeOffsetX = botDir === "E" ? 2 : botDir === "W" ? -2 : 0;
    const eyeOffsetY = botDir === "S" ? 2 : botDir === "N" ? -2 : 0;
    if (isHappy) {
      // Cheerful ^ ^ eyes + pixel smile
      ctx.fillStyle = "#5CE1CD";
      ctx.fillRect(cx - 7 + shakeX, cy - 4 + bounceY, 2, 2);
      ctx.fillRect(cx - 5 + shakeX, cy - 6 + bounceY, 2, 2);
      ctx.fillRect(cx - 3 + shakeX, cy - 4 + bounceY, 2, 2);
      ctx.fillRect(cx + 1 + shakeX, cy - 4 + bounceY, 2, 2);
      ctx.fillRect(cx + 3 + shakeX, cy - 6 + bounceY, 2, 2);
      ctx.fillRect(cx + 5 + shakeX, cy - 4 + bounceY, 2, 2);
      ctx.fillStyle = "#FDECC8";
      ctx.fillRect(cx - 4 + shakeX, cy + 1 + bounceY, 8, 2);
    } else if (isConfused) {
      // One wide eye + one squinted eye
      ctx.fillStyle = "#FCD581";
      ctx.fillRect(cx - 6 + shakeX, cy - 5 + bounceY, 4, 4);
      ctx.fillRect(cx + 2 + shakeX, cy - 3 + bounceY, 4, 2);
    } else {
      ctx.fillStyle = botAction === "error" || isError ? "#DC5342" : "#5CE1CD";
      ctx.fillRect(cx - 6 + eyeOffsetX + shakeX, cy - 4 + eyeOffsetY + bounceY, 4, 4);
      ctx.fillRect(cx + 2 + eyeOffsetX + shakeX, cy - 4 + eyeOffsetY + bounceY, 4, 4);
    }

    // Facing pointer nose
    ctx.fillStyle = "#E89B2D";
    if (botDir === "E") ctx.fillRect(cx + 15 + shakeX, cy - 3 + bounceY, 5, 6);
    if (botDir === "W") ctx.fillRect(cx - 20 + shakeX, cy - 3 + bounceY, 5, 6);
    if (botDir === "N") ctx.fillRect(cx - 3 + shakeX, cy - 19 + bounceY, 6, 4);
    if (botDir === "S") ctx.fillRect(cx - 3 + shakeX, cy + 12 + bounceY, 6, 4);

    // Treads / wheels
    ctx.fillStyle = "#1E242B";
    ctx.fillRect(cx - 13 + shakeX, cy + 12 + Math.floor(bounceY / 2), 8, 5);
    ctx.fillRect(cx + 5 + shakeX, cy + 12 + Math.floor(bounceY / 2), 8, 5);

    // Speech bubble above PyBot
    if (activeSpeech) {
      ctx.font = "bold 11px 'Microsoft YaHei', sans-serif";
      const label = activeSpeech.length > 18 ? `${activeSpeech.slice(0, 17)}…` : activeSpeech;
      const tw = ctx.measureText(label).width;
      const bw = Math.max(46, tw + 14);
      const bh = 22;
      const bubbleX = Math.max(6, Math.min(logicalW - bw - 6, cx - bw / 2));
      const bubbleY = Math.max(4, cy - 50 + bounceY);

      ctx.fillStyle = "#1E242B";
      ctx.fillRect(bubbleX + 2, bubbleY + 2, bw, bh);
      ctx.fillStyle =
        usingReactionSpeech && isHappy
          ? "#D9F5EC"
          : usingReactionSpeech && isConfused
            ? "#FDECC8"
            : "#FFFDF8";
      ctx.fillRect(bubbleX, bubbleY, bw, bh);
      ctx.strokeStyle = usingReactionSpeech && isHappy ? "#1F9D8B" : "#1E242B";
      ctx.lineWidth = 2;
      ctx.strokeRect(bubbleX, bubbleY, bw, bh);
      ctx.fillStyle = "#1E242B";
      ctx.fillText(label, bubbleX + 7, bubbleY + 15);
    }
  }, [
    level,
    botX,
    botY,
    botDir,
    botAction,
    activeSpeech,
    usingReactionSpeech,
    showCoords,
    isError,
    mood,
    compact,
    currentIndex,
    collectedIds,
    repairedIds,
  ]);

  return (
    <div className="flex flex-col items-center gap-2">
      <div className="starfield w-full flex items-center justify-center">
        <Orbit />
        <canvas
          ref={canvasRef}
          aria-label="PyBot 像素工坊舞台"
          className="board relative rounded-lg border-2 border-[#1E242B] w-full h-auto block"
        />
      </div>

      {/* Live telemetry strip */}
      <div className="w-full flex flex-wrap items-center justify-between gap-2 text-xs font-mono px-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="px-2.5 py-1 rounded-md bg-[#EAE1CE] border border-[#1E242B]/30 font-semibold">
            坐标 ({botX}, {botY}) · 朝向 {botDir}
          </span>
          <span
            className={`px-2.5 py-1 rounded-md border border-[#1E242B]/30 font-bold ${
              botEnergy <= 20
                ? "bg-[#DC5342]/15 text-[#DC5342]"
                : "bg-[#1F9D8B]/15 text-[#146E61]"
            }`}
          >
            ⚡ 电量 {botEnergy}%
            <span className="energy-meter" aria-hidden="true"><i style={{ width: `${Math.min(100, Math.max(0, botEnergy))}%` }} /></span>
          </span>
        </div>
        {crates.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[#5C6672]">传送带:</span>
            {crates.map((c) => {
              const status = routedCrates[c.id];
              const cls =
                status === true
                  ? "bg-[#1F9D8B] text-white"
                  : status === false
                    ? "bg-[#DC5342] text-white"
                    : "bg-[#EAE1CE] text-[#1E242B]";
              return (
                <span
                  key={c.id}
                  className={`px-1.5 py-0.5 rounded border border-[#1E242B] text-[11px] font-bold ${cls}`}
                >
                  {c.id}
                  {status === true ? "✓" : status === false ? "✕" : ""}
                </span>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
