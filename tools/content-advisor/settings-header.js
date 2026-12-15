export default function settingsHeader(title, onClose) {
  const header = document.createElement('header');
  header.className = 'configurator-header';
  const heading = document.createElement('h2');
  heading.className = 'configurator-heading';
  heading.textContent = title;
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'configurator-close';
  close.setAttribute('aria-label', `Close ${title.toLowerCase()}`);
  close.title = 'Close settings';
  close.textContent = '\u00d7';
  close.addEventListener('click', onClose);
  header.append(heading, close);
  return header;
}
