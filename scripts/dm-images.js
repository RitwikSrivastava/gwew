export function isDmImageUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password
      && (/^\/adobe\/assets\/[^/]+\/as\/[^/]+\.(avif|webp|png|jpe?g|gif|tiff?|svg)$/i.test(url.pathname)
        || /^\/is\/image\/.+/.test(url.pathname));
  } catch {
    return false;
  }
}

export function pictureFromLink(link) {
  const href = link.getAttribute('href');
  const url = new URL(href);
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new Error('An HTTPS image delivery URL without credentials is required.');
  }
  const picture = document.createElement('picture');
  const img = document.createElement('img');
  const title = link.getAttribute('title')?.trim();
  const text = title && title !== href && title !== url.href ? title : link.textContent.trim();
  img.alt = text === href || text === url.href ? '' : text;
  img.loading = 'lazy';
  img.decoding = 'async';
  [...link.attributes].filter(({ name }) => name.startsWith('data-image-'))
    .forEach(({ name, value }) => img.setAttribute(name, value));
  if (link.dataset.editAs === 'image') img.dataset.editAs = 'image';
  img.src = href;
  picture.append(img);
  return picture;
}

export function decorateDmImages(root) {
  root.querySelectorAll('a[href]').forEach((link) => {
    if (link.closest('.dm-set')) return;
    if (link.querySelector('img')) return;
    // Explicit editor images and bare delivery URLs are images, not ordinary CTAs.
    if (link.dataset.editAs !== 'image'
      && (!isDmImageUrl(link.href) || link.textContent.trim() !== link.href)) return;
    link.replaceWith(pictureFromLink(link));
  });
  root.querySelectorAll('img[src]').forEach((img) => {
    if (img.dataset.editAs !== 'image' && !isDmImageUrl(img.getAttribute('src'))) return;
    if (img.closest('picture')?.dataset.dmResponsive === 'true') return;
    img.removeAttribute('srcset');
    let picture = img.closest('picture');
    if (!picture) {
      picture = document.createElement('picture');
      img.replaceWith(picture);
      picture.append(img);
    }
    // Backend-generated responsive sources must not override the selected DM rendition.
    picture.querySelectorAll('source').forEach((source) => source.remove());
  });
}
