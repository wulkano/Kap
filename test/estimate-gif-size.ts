import test from 'ava';
import {estimateGifSizeBytes} from '../main/common/estimate-gif-size';

test('estimate scales with dimensions, fps and duration', t => {
  const base = estimateGifSizeBytes({width: 480, height: 480, fps: 30, durationSeconds: 5});
  const doubleWidth = estimateGifSizeBytes({width: 960, height: 480, fps: 30, durationSeconds: 5});
  const doubleFps = estimateGifSizeBytes({width: 480, height: 480, fps: 60, durationSeconds: 5});
  const doubleDuration = estimateGifSizeBytes({width: 480, height: 480, fps: 30, durationSeconds: 10});

  t.true(doubleWidth > base);
  t.true(doubleFps > base);
  t.true(doubleDuration > base);
});

test('estimate is in a realistic range for typical content', t => {
  // Calibration: a 480x480 30fps 5s testsrc2 GIF measured 3623473 bytes.
  const estimate = estimateGifSizeBytes({width: 480, height: 480, fps: 30, durationSeconds: 5});
  const measured = 3623473;
  t.true(Math.abs(estimate - measured) / measured < 0.3, `estimate ${estimate} should be within 30% of ${measured}`);
});

test('estimate handles invalid inputs', t => {
  t.is(estimateGifSizeBytes({width: 0, height: 480, fps: 30, durationSeconds: 5}), 0);
  t.is(estimateGifSizeBytes({width: 480, height: 480, fps: 0, durationSeconds: 5}), 0);
  t.is(estimateGifSizeBytes({width: 480, height: 480, fps: 30, durationSeconds: 0}), 0);
});
