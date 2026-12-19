/// <reference types="vite/client" />
import { CURRICULUM_LEVELS } from "./levels";

export const isPages = import.meta.env.MODE === "pages";
export const studioUrl = "https://www.modelscope.cn/studios/zyynoah/Python-Game";
// The official full app is the public entry, not the separately protected iframe host.
export function getStudioTutorUrl(levelId: string): string {
  if (!CURRICULUM_LEVELS.some((level) => level.id === levelId)) return studioUrl;
  const url = new URL(studioUrl);
  url.searchParams.set("mode", "full");
  // Forward a fixed, same-app path through ModelScope; never include user code or save data.
  url.searchParams.set("app_path", "/?" + new URLSearchParams({ view: "tutor", level: levelId }));
  return url.href;
}

export function getStudioTutorLevel(search: string) {
  const params = new URLSearchParams(search);
  const views = params.getAll("view");
  const levels = params.getAll("level");
  if (views.length !== 1 || views[0] !== "tutor" || levels.length !== 1) return null;
  return CURRICULUM_LEVELS.find((level) => level.id === levels[0]) ?? null;
}

export function clearStudioTutorLocation() {
  const url = new URL(window.location.href);
  if (!getStudioTutorLevel(url.search)) return;
  url.searchParams.delete("view");
  url.searchParams.delete("level");
  window.history.replaceState(window.history.state, "", url);
}

export function openStudio() {
  window.open(studioUrl, "_blank", "noopener,noreferrer");
}
