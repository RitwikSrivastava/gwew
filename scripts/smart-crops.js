export function validateCropRectangle(rectangle) {
  const keys = ['x', 'y', 'width', 'height', 'sourceWidth', 'sourceHeight'];
  if (!rectangle || keys.some((key) => !Number.isSafeInteger(rectangle[key]))
    || rectangle.x < 0 || rectangle.y < 0 || rectangle.width <= 0 || rectangle.height <= 0
    || rectangle.sourceWidth <= 0 || rectangle.sourceHeight <= 0
    || rectangle.x + rectangle.width > rectangle.sourceWidth
    || rectangle.y + rectangle.height > rectangle.sourceHeight) {
    throw new Error('Crop coordinates must be whole original-image pixels inside the image, with positive dimensions.');
  }
  return Object.fromEntries(keys.map((key) => [key, rectangle[key]]));
}

export function validateSmartCrops(items) {
  if (!Array.isArray(items)) throw new Error('Smart Crops must be an array.');
  const names = new Set();
  return items.map((item) => {
    const {
      name, width, height, aspectRatio = { width, height },
    } = item ?? {};
    if (typeof name !== 'string' || !name.trim() || names.has(name)
      || !Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0
      || !Number.isFinite(aspectRatio?.width) || aspectRatio.width <= 0
      || !Number.isFinite(aspectRatio?.height) || aspectRatio.height <= 0) {
      throw new Error('Each Smart Crop needs a unique name and positive dimensions and aspect ratio.');
    }
    names.add(name);
    return {
      name,
      width,
      height,
      aspectRatio: { width: aspectRatio.width, height: aspectRatio.height },
      ...(item.crop === undefined ? {} : { crop: validateCropRectangle(item.crop) }),
    };
  });
}

export function readSmartCrops(block) {
  const rows = [...block.children].filter((row) => row.children.length === 2
    && row.firstElementChild.textContent.trim().toLowerCase() === 'smart crops');
  if (rows.length > 1) throw new Error('DM Image has duplicate Smart Crops rows.');
  if (!rows.length) return [];
  const crops = validateSmartCrops(JSON.parse(rows[0].lastElementChild.textContent));
  rows[0].remove();
  return crops;
}
