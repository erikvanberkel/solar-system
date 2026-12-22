import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deviceLimits } from '../src/device.js';

const IPAD = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
const OLD_IPAD = 'Mozilla/5.0 (iPad; CPU OS 16_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1';
const PHONE = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36';
const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';

test('tablets and phones start on small maps, stop at 4096 pixels and draw without smoothing', () => {
  for (const [userAgent, maxTouchPoints] of [[IPAD, 5], [OLD_IPAD, 5], [PHONE, 5]]) {
    assert.deepEqual(deviceLimits({ userAgent, maxTouchPoints }), { maxTextureSize: 4096, startTextureSize: 1024, loadsAtOnce: 2, maxPixelRatio: 1.5, smoothing: 0 });
  }
});

test('computers are not limited and smooth edges and lines, with or without a touch screen', () => {
  for (const [userAgent, maxTouchPoints] of [[IPAD, 0], [WINDOWS, 0], [WINDOWS, 10]]) {
    assert.deepEqual(deviceLimits({ userAgent, maxTouchPoints }), { maxTextureSize: Infinity, startTextureSize: Infinity, loadsAtOnce: Infinity, maxPixelRatio: 2, smoothing: 4 });
  }
});

test('the address can override the guess', () => {
  assert.equal(deviceLimits({ userAgent: WINDOWS }, '?lite').maxTextureSize, 4096);
  assert.equal(deviceLimits({ userAgent: IPAD, maxTouchPoints: 5 }, '?full').maxTextureSize, Infinity);
});
