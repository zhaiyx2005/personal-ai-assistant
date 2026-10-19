import { parentPort, workerData } from 'node:worker_threads';
import fs from 'node:fs';
try {
  const { pipeline, env } = await import('@huggingface/transformers');
  env.cacheDir = workerData.cache;
  env.localModelPath = workerData.cache;
  env.allowLocalModels = true;
  env.allowRemoteModels = false;
  env.remoteHost = workerData.mirror.replace(/\/$/, '') + '/';
  const pipe = await pipeline('automatic-speech-recognition', workerData.model, {
    dtype: 'q8',
    device: 'cpu',
    progress_callback: (x) => {
      if (x.status === 'progress')
        parentPort.postMessage({ progress: Math.round(x.progress || 0), file: x.file });
    },
  });
  const bytes = fs.readFileSync(workerData.pcm);
  const audio = new Float32Array(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  );
  const output = await pipe(audio, {
    chunk_length_s: 30,
    stride_length_s: 5,
    return_timestamps: true,
    task: 'transcribe',
    ...(workerData.language ? { language: workerData.language } : {}),
  });
  parentPort.postMessage({ result: output });
  await pipe.dispose();
} catch (e) {
  parentPort.postMessage({ error: String(e.message || e) });
}
