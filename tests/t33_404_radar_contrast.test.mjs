// T28's timed screenshots can miss the brief radar sweep behind "Back to home".
// Step through a full turn and apply T28's pixel check whenever the raw beam
// crosses the text, even when the button background masks it in the screenshot.
import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { makeSite, sleep, waitForJsReady } from './helpers/site.mjs';
import { composite, contrastRatio } from './helpers/color.mjs';

const site = makeSite();
after(() => site.close());

const VIEWPORTS = [{ width: 1280, height: 800 }, { width: 1920, height: 1080 }];
const TURN_MS = 1000 * 2 * Math.PI / 0.9;

// Keep the pixel reads and PNG decoding in the browser while the clock is paused.
function prepare(button) {
  const s = getComputedStyle(button);
  const r = button.getBoundingClientRect();
  const left = r.left + parseFloat(s.borderLeftWidth) + parseFloat(s.paddingLeft);
  const right = r.right - parseFloat(s.borderRightWidth) - parseFloat(s.paddingRight);
  const top = r.top + parseFloat(s.borderTopWidth) + parseFloat(s.paddingTop);
  const bottom = r.bottom - parseFloat(s.borderBottomWidth) - parseFloat(s.paddingBottom);
  const radar = document.querySelector('canvas[data-radar]');
  const rect = radar.getBoundingClientRect();
  const sx = radar.width / rect.width, sy = radar.height / rect.height;
  const x = Math.ceil((left - rect.left) * sx), y = Math.ceil((top - rect.top) * sy);
  const w = Math.floor((right - rect.left) * sx) - x;
  const h = Math.floor((bottom - rect.top) * sy) - y;
  // Screenshots use one pixel per CSS pixel. Round inward, then inset by 1.
  const clip = { x: Math.ceil(left) + 1, y: Math.ceil(top) + 1 };
  clip.width = Math.floor(right) - 1 - clip.x;
  clip.height = Math.floor(bottom) - 1 - clip.y;
  if (Math.min(w, h, clip.width, clip.height) <= 0) throw new Error('Empty button content box');

  const ctx = new OffscreenCanvas(clip.width, clip.height).getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = s.color;
  ctx.fillRect(0, 0, 1, 1);
  const [red, green, blue, alpha] = ctx.getImageData(0, 0, 1, 1).data;
  const fg = [red, green, blue, alpha / 255];
  button.style.cssText += ';color: transparent !important; -webkit-text-fill-color: transparent !important; text-shadow: none !important; text-decoration-color: transparent !important';

  const linear = Array.from({ length: 256 }, (_, i) => {
    const c = i / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  function pixels({ data, width, height }, step) {
    const samples = [];
    for (let row = 0; row < height; row += step) {
      for (let col = 0; col < width; col += step) {
        const i = (row * width + col) * 4;
        const l = 0.2126 * linear[data[i]] + 0.7152 * linear[data[i + 1]] + 0.0722 * linear[data[i + 2]];
        samples.push({ l, i });
      }
    }
    samples.sort((a, b) => a.l - b.l);
    return (p) => samples[Math.ceil(p * samples.length) - 1];
  }
  return {
    fg, clip,
    crossing() {
      const raw = radar.getContext('2d').getImageData(x, y, w, h);
      return pixels(raw, 1)(0.95).l >= 0.3;
    },
    async backgrounds(base64) {
      const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
      if (bitmap.width !== clip.width || bitmap.height !== clip.height) throw new Error('Unexpected screenshot size');
      ctx.drawImage(bitmap, 0, 0);
      bitmap.close();
      const image = ctx.getImageData(0, 0, clip.width, clip.height);
      const at = pixels(image, 2);
      return [0.05, 0.95].map(p => Array.from(image.data.slice(at(p).i, at(p).i + 3)));
    },
  };
}

describe('T33 404 radar contrast', { concurrency: 4 }, () => {
  for (const viewport of VIEWPORTS) {
    for (const hover of [false, true]) {
      const label = `${viewport.width}x${viewport.height} ${hover ? 'hover' : 'normal'}`;
      test(label, { timeout: 120000 }, async () => {
        const { page, context } = await site.open({
          path: '/404.html', viewport,
          beforeGoto: async (p) => {
            await p.clock.install({ time: 0 });
            await p.addInitScript(() => { Math.random = () => 0; });
          },
        });
        try {
          await waitForJsReady(page);
          await page.evaluate(() => document.fonts.ready.then(() => true));
          // Leave room for a busy machine: a target already in the past makes pauseAt throw.
          await page.clock.pauseAt(await page.evaluate(() => Date.now() + 5000));
          const button = page.locator('#not-found-page .ghost');
          if (hover) {
            const box = await button.boundingBox();
            await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
            await sleep(300); // The .2s CSS transition uses real time.
            const bg = await button.evaluate(el => getComputedStyle(el).backgroundColor);
            await sleep(50);
            assert.equal(await button.evaluate(el => getComputedStyle(el).backgroundColor), bg, `${label}: unstable background`);
          }
          assert.equal(await button.evaluate(el => el.matches(':hover')), hover, label);
          const probe = await button.evaluateHandle(prepare);
          const { fg, clip } = await probe.evaluate(({ fg, clip }) => ({ fg, clip }));
          let worst;
          for (let ms = 0; ms < TURN_MS + 200; ms += 16) {
            await page.clock.runFor(16);
            if (!await probe.evaluate(p => p.crossing())) continue;
            const png = await page.screenshot({ clip, scale: 'css' });
            const backgrounds = await probe.evaluate((p, b64) => p.backgrounds(b64), png.toString('base64'));
            for (const rgb of backgrounds) {
              const ratio = contrastRatio(composite(fg, rgb), rgb);
              if (!worst || ratio < worst.ratio) worst = { ratio, rgb };
            }
          }
          assert.ok(worst, `${label}: precondition failed (no radar crossing with p95 luminance >= 0.3)`);
          assert.ok(worst.ratio >= 4.5, `${label}: contrast ${worst.ratio.toFixed(3)} < 4.5 on rgb(${worst.rgb.join(', ')})`);
        } finally {
          await context.close();
        }
      });
    }
  }
});
