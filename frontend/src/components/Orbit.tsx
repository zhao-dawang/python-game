import { useEffect, useRef } from "react";

// A low-resolution panorama behind the board. Keep game coordinates on the foreground canvas.
export function Orbit() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    const sky = ctx.createLinearGradient(0, 0, 0, 100);
    sky.addColorStop(0, "#111944");
    sky.addColorStop(0.54, "#544da4");
    sky.addColorStop(0.84, "#ed8896");
    sky.addColorStop(1, "#ffcf83");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 300, 110);
    for (let i = 1; i <= 145; i++) {
      const x = (i * 197) % 300;
      const y = (i * i * 17 + i * 31) % 81;
      ctx.fillStyle = ["#fffad8", "#8988db", "#6edbe4"][i % 3];
      ctx.fillRect(x, y, 1, 1);
      if (i % 19 === 0) {
        ctx.fillRect(x - 1, y, 3, 1);
        ctx.fillRect(x, y - 2, 1, 5);
      }
    }

    // Ringed planet with stepped colour bands.
    for (let y = -14; y <= 14; y++) {
      const radius = Math.round(Math.sqrt(210 - y * y));
      ctx.fillStyle = y < -8 ? "#ffe895" : y < -4 || y === 1 ? "#ffb469" : y < 6 ? "#f58174" : "#c75e96";
      ctx.fillRect(37 - radius, 31 + y, radius * 2, 1);
      ctx.fillStyle = "#ffdead";
      ctx.fillRect(37 - radius, 31 + y, 2, 1);
    }
    for (let x = -24; x <= 24; x++) {
      const arc = Math.round(Math.sqrt(576 - x * x) / 5);
      const y = 31 - Math.round(x / 3);
      ctx.fillStyle = "#ffe8b9";
      ctx.fillRect(37 + x, y + arc, 1, 2);
      if (Math.abs(x) > 13) ctx.fillRect(37 + x, y - arc, 1, 1);
    }

    // Distant ridges and illuminated relay towers.
    for (const [layer, color] of ["#875a9f", "#493d80", "#21244e"].entries()) {
      ctx.fillStyle = color;
      for (let x = 0; x < 300; x += 2) {
        const y = 75 + layer * 10 + Math.round(6 * Math.sin(x / 9 + layer * 5) + 3 * Math.cos(x / 4));
        ctx.fillRect(x, y, 2, 110 - y);
      }
    }
    for (const [x, y, width] of [[6, 82, 10], [17, 91, 18], [255, 72, 14], [270, 52, 9], [280, 79, 19]]) {
      ctx.fillStyle = "#131b3a";
      ctx.fillRect(x, y, width, 110 - y);
      ctx.fillRect(x + 2, y - 4, width - 4, 4);
      ctx.fillRect(x + 3, y - 16, 1, 14);
      ctx.fillStyle = "#ff9069";
      ctx.fillRect(x + 2, y - 17, 3, 2);
      for (let row = y + 3; row < 100; row += 6) {
        ctx.fillStyle = row % 4 ? "#63ead6" : "#ffd67a";
        ctx.fillRect(x + 2, row, width - 5, 2);
      }
    }
  }, []);
  return <canvas ref={ref} width={300} height={110} className="orbit" aria-hidden="true" />;
}
