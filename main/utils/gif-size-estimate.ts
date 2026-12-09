import fs from 'fs';
import os from 'os';
import path from 'path';
import execa, {ExecaChildProcess} from 'execa';
import PCancelable from 'p-cancelable';
import {ConversionOptions} from '../common/types';

export type GifEstimateOptions = Pick<ConversionOptions, 'startTime' | 'endTime' | 'width' | 'height' | 'fps'>;

export const getGifSamples = (options: GifEstimateOptions) => {
  const {startTime, endTime, width, height, fps} = options;
  if (![startTime, endTime, width, height, fps].every(value => Number.isFinite(value)) ||
    startTime < 0 || endTime <= startTime ||
    ![width, height, fps].every(value => Number.isInteger(value) && value > 0) ||
    width * height > 16_777_216 || fps > 240) {
    throw new Error('Invalid GIF estimate options');
  }

  const duration = endTime - startTime;
  if (duration <= 3) {
    return [{startTime, duration}];
  }

  return [0, 0.5, 1].map(position => ({startTime: startTime + ((duration - 1) * position), duration: 1}));
};

type EncoderOptions = {
  ffmpegPath: string;
  gifsiclePath: string;
  loop: boolean;
  lossy: boolean;
  temporaryRoot?: string;
};

// eslint-disable-next-line @typescript-eslint/promise-function-async
export const estimateGifSize = (inputPath: string, options: GifEstimateOptions, encoder: EncoderOptions) => new PCancelable<number>((resolve, reject, onCancel) => {
  let canceled = false;
  let activeProcess: ExecaChildProcess | undefined;
  onCancel(() => {
    canceled = true;
    activeProcess?.kill();
  });

  const run = async () => {
    const samples = getGifSamples(options);
    const directory = await fs.promises.mkdtemp(path.join(encoder.temporaryRoot ?? os.tmpdir(), 'kap-gif-estimate-'));
    try {
      let bytes = 0;
      let sampledDuration = 0;
      for (const [index, sample] of samples.entries()) {
        if (canceled) {
          throw new Error('GIF estimate canceled');
        }

        const outputPath = path.join(directory, `${index}.gif`);
        const filter = `fps=${options.fps},scale=${options.width}:${options.height}:flags=lanczos,split[a][b];[a]palettegen[p];[b][p]paletteuse`;
        activeProcess = execa(encoder.ffmpegPath, [
          '-v',
          'error',
          '-nostdin',
          '-ss',
          String(sample.startTime),
          '-t',
          String(sample.duration),
          '-i',
          inputPath,
          '-filter_complex_threads',
          '1',
          '-filter_complex',
          filter,
          '-an',
          '-loop',
          encoder.loop ? '0' : '-1',
          outputPath
        ], {timeout: 15_000});
        await activeProcess;
        if (canceled) {
          throw new Error('GIF estimate canceled');
        }

        activeProcess = execa(encoder.gifsiclePath, [
          '--batch', ...(encoder.lossy ? ['--lossy=50'] : []), outputPath
        ], {timeout: 15_000});
        await activeProcess;
        bytes += (await fs.promises.stat(outputPath)).size;
        sampledDuration += sample.duration;
      }

      if (!canceled) {
        const estimate = Math.round(bytes * (options.endTime - options.startTime) / sampledDuration);
        if (!Number.isSafeInteger(estimate) || estimate <= 0) {
          throw new Error('Invalid GIF size estimate');
        }

        return estimate;
      }

      throw new Error('GIF estimate canceled');
    } finally {
      activeProcess = undefined;
      await fs.promises.rm(directory, {recursive: true, force: true});
    }
  };

  run().then(resolve, reject);
});
