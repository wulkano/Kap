import {useEffect, useRef, useState} from 'react';
import {ipcRenderer as ipc} from 'electron-better-ipc';
import prettyBytes from 'pretty-bytes';
import OptionsContainer from '../options-container';
import VideoTimeContainer from '../video-time-container';

const GifSize = () => {
  const {format, width, height, fps, editPlugin} = OptionsContainer.useContainer();
  const {startTime, endTime} = VideoTimeContainer.useContainer();
  const sequence = useRef(0);
  const [settingsRevision, setSettingsRevision] = useState(0);
  const [estimate, setEstimate] = useState<{key: string; bytes?: number; failed?: boolean}>();
  const key = JSON.stringify([format, width, height, fps, startTime, endTime, Boolean(editPlugin), settingsRevision]);
  const enabled = format === 'gif' && !editPlugin && width > 0 && height > 0 && fps > 0 && endTime > startTime;

  useEffect(() => ipc.answerMain('gif-estimate-settings-changed', () => {
    setSettingsRevision(revision => revision + 1);
  }), []);

  useEffect(() => {
    if (!enabled) {
      return;
    }

    const id = ++sequence.current;
    let current = true;
    const timer = setTimeout(() => {
      ipc.callMain('estimate-gif-size', {id, options: {width, height, fps, startTime, endTime}}).then((bytes: number) => {
        if (current) {
          setEstimate({key, bytes});
        }
      }).catch(() => {
        if (current) {
          setEstimate({key, failed: true});
        }
      });
    }, 500);

    return () => {
      current = false;
      clearTimeout(timer);
      ipc.callMain('cancel-gif-size-estimate', id).catch(() => undefined);
    };
  }, [key, enabled]);

  if (!enabled) {
    return null;
  }

  const result = estimate?.key === key ? estimate : undefined;
  const text = result?.bytes ? `GIF ~${prettyBytes(result.bytes)}` : (result?.failed ? 'GIF size unavailable' : 'Estimating GIF size...');
  return (
    <span className="gif-size" title={text} role="status" aria-live="polite">
      {text}
      <style jsx>{`
        .gif-size {
          position: absolute;
          right: 16px;
          bottom: calc(100% + 8px);
          width: 180px;
          max-width: calc(100vw - 32px);
          min-width: 0;
          overflow: hidden;
          white-space: nowrap;
          text-overflow: ellipsis;
          text-align: right;
          text-shadow: 0 1px 2px #000;
        }
      `}</style>
    </span>
  );
};

export default GifSize;
