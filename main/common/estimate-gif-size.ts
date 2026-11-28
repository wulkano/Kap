// Rough estimate of the output GIF size in bytes.
//
// Calibrated against GIFs produced with the same ffmpeg pipeline Kap uses
// (fps + scale + palettegen/paletteuse) for typical screen-recording content:
//
//   content                        bytes per pixel per frame
//   moving text/patterns (typical) ~0.10
//   noise (worst case)             ~0.9
//   static content                 ~0
//
// Screen recordings are usually dominated by text and UI elements, so we use
// 0.1 bytes per pixel per frame. The result is an approximation: mostly-static
// recordings will be much smaller, while very complex content can be several
// times larger.
const BYTES_PER_PIXEL_PER_FRAME = 0.1;

// Fixed container overhead: GIF header, logical screen descriptor, global
// color table and per-frame palettes. Measured at a few kilobytes.
const FIXED_OVERHEAD_BYTES = 2048;

export interface GifSizeEstimateInput {
  width: number;
  height: number;
  fps: number;
  durationSeconds: number;
}

export const estimateGifSizeBytes = ({width, height, fps, durationSeconds}: GifSizeEstimateInput): number => {
  if (width <= 0 || height <= 0 || fps <= 0 || durationSeconds <= 0) {
    return 0;
  }

  const frames = fps * durationSeconds;
  return Math.round((width * height * frames * BYTES_PER_PIXEL_PER_FRAME) + FIXED_OVERHEAD_BYTES);
};
