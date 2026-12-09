import test from 'ava';
import fs from 'fs';
import path from 'path';
import tempy from 'tempy';
import execa from 'execa';
import delay from 'delay';
import {estimateGifSize, getGifSamples} from '../main/utils/gif-size-estimate';
import {mockImport} from './helpers/mocks';
import {Format} from '../main/common/types';

mockImport('../common/analytics', 'analytics');
const {settings} = mockImport('../common/settings', 'settings');
import converters from '../main/converters/h264';

const ffmpegPath = process.env.KAP_TEST_FFMPEG ?? require('ffmpeg-static');
const encoder = {ffmpegPath, gifsiclePath: require('gifsicle'), loop: true, lossy: false};
const options = {startTime: 0, endTime: 2, width: 128, height: 96, fps: 10};
let source: string;
let sourceDirectory: string;

test.before(async () => {
  sourceDirectory = tempy.directory();
  source = path.join(sourceDirectory, 'input.mp4');
  await execa(ffmpegPath, [
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    'testsrc2=size=256x192:rate=30',
    '-t',
    '8',
    '-pix_fmt',
    'yuv420p',
    source
  ]);
});

test.after.always(async () => {
  await fs.promises.rm(sourceDirectory, {recursive: true, force: true});
});

test('short selections are sampled completely, including nonzero trim', t => {
  t.deepEqual(getGifSamples({...options, startTime: 4, endTime: 6}), [{startTime: 4, duration: 2}]);
});

test('long selections sample beginning, middle and end within trim', t => {
  t.deepEqual(getGifSamples({...options, startTime: 2, endTime: 10}), [
    {startTime: 2, duration: 1}, {startTime: 5.5, duration: 1}, {startTime: 9, duration: 1}
  ]);
});

test('invalid or excessively expensive options reject before spawning', t => {
  for (const invalid of [
    {startTime: -1},
    {endTime: 0},
    {endTime: Number.NaN},
    {fps: Number.POSITIVE_INFINITY},
    {fps: 0},
    {fps: 241},
    {width: 0},
    {height: 0.5},
    {width: 8192, height: 8192}
  ]) {
    t.throws(() => getGifSamples({...options, ...invalid}));
  }
});

test('real encoding produces bytes and removes every temporary file', async t => {
  const directory = tempy.directory();
  try {
    const bytes = await estimateGifSize(source, options, {...encoder, temporaryRoot: directory});
    t.true(bytes > 1000);
    t.deepEqual(await fs.promises.readdir(directory), []);
  } finally {
    await fs.promises.rm(directory, {recursive: true, force: true});
  }
});

test('dimensions, FPS and trim affect actual encoded estimates', async t => {
  const small = await estimateGifSize(source, {...options, width: 64, height: 48, fps: 5}, encoder);
  const large = await estimateGifSize(source, options, encoder);
  const trimmed = await estimateGifSize(source, {...options, startTime: 1, endTime: 1.5}, encoder);
  t.true(large > small);
  t.true(large > trimmed);
});

test('long motion clip estimate is comparable to a complete encode', async t => {
  const longOptions = {...options, endTime: 8};
  const estimate = await estimateGifSize(source, longOptions, encoder);
  const directory = tempy.directory();
  const output = path.join(directory, 'full.gif');
  try {
    await execa(ffmpegPath, [
      '-v',
      'error',
      '-i',
      source,
      '-filter_complex_threads',
      '1',
      '-filter_complex',
      'fps=10,scale=128:96:flags=lanczos,split[a][b];[a]palettegen[p];[b][p]paletteuse',
      '-an',
      '-loop',
      '0',
      output
    ]);
    await execa(encoder.gifsiclePath, ['--batch', output]);
    const actual = (await fs.promises.stat(output)).size;
    t.true(estimate / actual > 0.5 && estimate / actual < 2, `${estimate} estimated, ${actual} actual`);
  } finally {
    await fs.promises.rm(directory, {recursive: true, force: true});
  }
});

test('encoder failure cleans up temporary files', async t => {
  const directory = tempy.directory();
  try {
    await t.throwsAsync(estimateGifSize(path.join(directory, 'missing.mp4'), options, {...encoder, temporaryRoot: directory}));
    t.deepEqual(await fs.promises.readdir(directory), []);
  } finally {
    await fs.promises.rm(directory, {recursive: true, force: true});
  }
});

test('lossy and non-looping estimates use real compression successfully', async t => {
  const bytes = await estimateGifSize(source, options, {...encoder, loop: false, lossy: true});
  t.true(bytes > 0);
});

test('estimate is comparable to Kap own GIF export pipeline', async t => {
  const selected = {...options, startTime: 1, endTime: 7};
  const estimate = await estimateGifSize(source, selected, encoder);
  const directory = tempy.directory();
  const outputPath = path.join(directory, 'kap.gif');
  settings.setMock('loopExports', true);
  try {
    await converters.get(Format.gif)!({
      ...selected,
      inputPath: source,
      outputPath,
      shouldCrop: true,
      shouldMute: true,
      onCancel() {},
      onProgress() {}
    });
    const actual = (await fs.promises.stat(outputPath)).size;
    t.true(estimate / actual > 0.5 && estimate / actual < 2, `${estimate} estimated, ${actual} exported by Kap`);
  } finally {
    await fs.promises.rm(directory, {recursive: true, force: true});
  }
});

test('cancellation rejects and eventually removes the active sample', async t => {
  const directory = tempy.directory();
  try {
    const job = estimateGifSize(source, {...options, width: 1024, height: 768, fps: 60}, {...encoder, temporaryRoot: directory});
    const rejected = t.throwsAsync(job, {name: 'CancelError'});
    await delay(50);
    job.cancel();
    await rejected;
    for (let attempt = 0; attempt < 100 && (await fs.promises.readdir(directory)).length > 0; attempt++) {
      await delay(20);
    }

    t.deepEqual(await fs.promises.readdir(directory), []);
  } finally {
    await fs.promises.rm(directory, {recursive: true, force: true});
  }
});
