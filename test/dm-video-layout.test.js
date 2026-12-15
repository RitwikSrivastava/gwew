const assert = (condition, message) => { if (!condition) throw new Error(message); };

export default async function checkVideoLayout() {
  const stage = document.createElement('div');
  stage.className = 'video-layout-check';
  stage.style.cssText = 'position:fixed;left:0;top:0;height:1100px;visibility:hidden;';
  stage.innerHTML = `
    <style>
      .video-layout-check .video-js { position: relative; width: 100%; height: 100%; }
      .video-layout-check button {
        position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%);
        width: 90px; height: 50px; margin: 0;
      }
      .video-layout-check .video-js.vjs-fullscreen {
        position: fixed; inset: 0; width: 100vw; height: 100vh;
      }
    </style>
    <div class="dm-video" data-mode="smartcrop">
      <dm-video-player class="dm-video-player">
        <div class="video-js"><button type="button">Play</button></div>
      </dm-video-player>
    </div>
  `;
  document.body.append(stage);
  const frame = stage.querySelector('.dm-video-player');
  const player = stage.querySelector('.video-js');
  const button = stage.querySelector('button');
  const settle = () => new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(resolve));
  });
  const sizes = [[480, 1], [599, 1], [600, 4 / 3], [899, 4 / 3], [900, 16 / 9], [1100, 16 / 9]];
  try {
    await sizes.reduce(async (previous, [width, ratio]) => {
      await previous;
      stage.style.width = `${width}px`;
      await settle();
      const bounds = frame.getBoundingClientRect();
      const inner = player.getBoundingClientRect();
      const play = button.getBoundingClientRect();
      assert(
        Math.abs(bounds.height - width / ratio) < 1,
        `Smart Crop frame must follow its aspect ratio at ${width}px, not its ancestor's height.`,
      );
      assert(
        Math.abs(inner.width - bounds.width) < 1 && Math.abs(inner.height - bounds.height) < 1,
        'The percentage-height player must fill, not stretch, the aspect-ratio frame.',
      );
      assert(
        Math.abs(play.y + play.height / 2 - bounds.y - bounds.height / 2) < 1
          && Math.abs(play.x + play.width / 2 - bounds.x - bounds.width / 2) < 1,
        'The play button must be centered in the visible frame.',
      );
    }, Promise.resolve());
    player.classList.add('vjs-fullscreen');
    await settle();
    const fullscreen = player.getBoundingClientRect();
    assert(
      Math.abs(fullscreen.width - window.innerWidth) < 1
        && Math.abs(fullscreen.height - window.innerHeight) < 1
        && fullscreen.x === 0 && fullscreen.y === 0,
      'Smart Crop positioning must not constrain the fullscreen player to its inline frame.',
    );
  } finally {
    stage.remove();
  }
}
