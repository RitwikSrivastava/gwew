import { createOptimizedPicture } from '../../scripts/aem.js';
import { isDmImageUrl } from '../../scripts/dm-images.js';

export default function decorate(block) {
  /* change to ul, li */
  const ul = document.createElement('ul');
  [...block.children].forEach((row) => {
    const li = document.createElement('li');
    while (row.firstElementChild) li.append(row.firstElementChild);
    [...li.children].forEach((div) => {
      if (div.children.length === 1 && div.querySelector('picture')) div.className = 'cards-card-image';
      else div.className = 'cards-card-body';
    });
    ul.append(li);
  });
  ul.querySelectorAll('picture > img').forEach((img) => {
    if (img.dataset.editAs === 'image' || isDmImageUrl(img.src)) return;
    const optimized = createOptimizedPicture(img.src, img.alt, false, [{ width: '750' }]);
    [...img.attributes].filter(({ name }) => name.startsWith('data-image-'))
      .forEach(({ name, value }) => optimized.querySelector('img').setAttribute(name, value));
    img.closest('picture').replaceWith(optimized);
  });
  block.replaceChildren(ul);
}
