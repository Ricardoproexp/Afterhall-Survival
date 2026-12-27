// Preloads the native pixel-art sprite pack once at start-up.
import { preloadPx } from "./px";
let done = false;
export function prewarmArt() {
  if (done) return;
  done = true;
  preloadPx();
}
