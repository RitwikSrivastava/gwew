import { validateCropRectangle } from '../../scripts/smart-crops.js';

export default function resizeCrop(crop, width, height, ratio, center = false) {
  const maxWidth = center ? crop.sourceWidth : crop.sourceWidth - crop.x;
  const maxHeight = center ? crop.sourceHeight : crop.sourceHeight - crop.y;
  let w = Math.max(1, Math.min(maxWidth, Math.round(width)));
  let h = Math.max(1, Math.min(maxHeight, Math.round(height)));
  if (ratio) {
    h = Math.max(1, Math.round(w / ratio));
    if (h > maxHeight) {
      h = maxHeight;
      w = Math.max(1, Math.min(maxWidth, Math.round(h * ratio)));
    }
  }
  const x = Math.round(crop.x + (crop.width - w) / 2);
  const y = Math.round(crop.y + (crop.height - h) / 2);
  return validateCropRectangle({
    ...crop,
    width: w,
    height: h,
    x: center ? Math.max(0, Math.min(crop.sourceWidth - w, x)) : crop.x,
    y: center ? Math.max(0, Math.min(crop.sourceHeight - h, y)) : crop.y,
  });
}
