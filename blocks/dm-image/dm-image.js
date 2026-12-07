export default function decorate(block) {
  const link = block.querySelector('a[href]');
  if (!link) {
    throw new Error('DM Image requires a link to an HTTPS image delivery URL.');
  }

  const url = new URL(link.getAttribute('href'));
  if (url.protocol !== 'https:') {
    throw new Error('DM Image requires an HTTPS image delivery URL.');
  }

  const text = link.textContent.trim();
  const title = link.getAttribute('title')?.trim();
  const img = document.createElement('img');
  img.alt = title && title !== url.href ? title : text;
  if (img.alt === url.href || img.alt === link.getAttribute('href')) img.alt = '';
  img.loading = 'lazy';
  img.decoding = 'async';
  img.addEventListener('error', () => {
    // eslint-disable-next-line no-console
    console.error('DM Image failed to load the authored delivery URL.');
    const message = document.createElement('p');
    message.setAttribute('role', 'alert');
    message.textContent = 'This image could not be loaded. Check its delivery URL and access permissions.';
    block.append(message);
  }, { once: true });
  img.src = url.href;

  const picture = document.createElement('picture');
  picture.append(img);
  block.replaceChildren(picture);
}
