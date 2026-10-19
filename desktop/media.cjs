const fs = require('node:fs/promises');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { Worker } = require('node:worker_threads');
const { publicUrl, videoPolicy } = require('./core.cjs');
function run(exe, args, { signal, timeout = 120000, maxBytes = 12_000_000 } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(exe, args, {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      signal,
      timeout,
    });
    let out = [],
      err = [],
      size = 0;
    child.stdout.on('data', (d) => {
      size += d.length;
      if (size > maxBytes) child.kill();
      else out.push(d);
    });
    child.stderr.on('data', (d) => {
      if (Buffer.concat(err).length < 4000) err.push(d);
    });
    child.on('error', reject);
    child.on('close', (code) =>
      code === 0
        ? resolve(Buffer.concat(out))
        : reject(
            Error(
              `媒体读取未完成（${code}）。可能需要登录、平台暂不支持或已超时。${Buffer.concat(err).toString().slice(-350)}`,
            ),
          ),
    );
  });
}
class Media {
  constructor(store, { vendor, cookies, notify }) {
    Object.assign(this, { store, vendor, cookies, notify });
    this.temp = path.join(store.folder, 'temporary-media');
  }
  ffmpeg() {
    return require('ffmpeg-static').replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep);
  }
  async prepareModel(signal) {
    const settings = this.store.state.settings;
    const repo = 'onnx-community/whisper-tiny';
    const root = path.join(this.store.folder, 'models');
    const files = [
      'config.json',
      'generation_config.json',
      'tokenizer.json',
      'tokenizer_config.json',
      'preprocessor_config.json',
      'special_tokens_map.json',
      'onnx/encoder_model_quantized.onnx',
      'onnx/decoder_model_merged_quantized.onnx',
    ];
    for (const name of files) {
      const file = path.join(root, repo, ...name.split('/'));
      try {
        if ((await fs.stat(file)).size > 10) continue;
      } catch {}
      this.notify?.({
        type: 'asr-progress',
        progress: 0,
        file: name,
        stage: '首次下载本地转写模型',
      });
      await fs.mkdir(path.dirname(file), { recursive: true });
      const response = await fetch(`${settings.asrMirror}/${repo}/resolve/main/${name}`, {
        signal: signal
          ? AbortSignal.any([signal, AbortSignal.timeout(180000)])
          : AbortSignal.timeout(180000),
      });
      if (!response.ok)
        throw Error(`转写模型下载失败（${response.status}），可在设置中切换模型下载来源后重试`);
      const total = Number(response.headers.get('content-length')) || 0;
      if (total > 120_000_000) throw Error('模型文件大小异常');
      let count = 0;
      const handle = await fs.open(file + '.part', 'w');
      try {
        for await (const chunk of response.body) {
          count += chunk.length;
          if (count > 120_000_000) throw Error('模型文件超过读取限制');
          await handle.write(chunk);
          this.notify?.({
            type: 'asr-progress',
            progress: total ? Math.min(100, Math.floor((count / total) * 100)) : 0,
            file: name,
            stage: '首次下载本地转写模型',
          });
        }
      } finally {
        await handle.close();
      }
      await fs.rename(file + '.part', file);
    }
    return root;
  }
  async tempJob(fn) {
    await fs.mkdir(this.temp, { recursive: true });
    const dir = await fs.mkdtemp(path.join(this.temp, 'audio-'));
    try {
      return await fn(dir);
    } finally {
      const actual = path.resolve(dir);
      if (actual.startsWith(path.resolve(this.temp) + path.sep))
        await fs.rm(actual, { recursive: true, force: true });
    }
  }
  async cleanup() {
    await fs.mkdir(this.temp, { recursive: true });
    for (const e of await fs.readdir(this.temp)) {
      if (!/^audio-[\w-]+$/.test(e)) continue;
      const p = path.resolve(this.temp, e);
      if (p.startsWith(path.resolve(this.temp) + path.sep))
        await fs.rm(p, { recursive: true, force: true });
    }
  }
  async transcribe(file, dir, signal, language) {
    const pcm = path.join(dir, 'voice.f32');
    await run(
      this.ffmpeg(),
      [
        '-nostdin',
        '-y',
        '-i',
        file,
        '-t',
        '1800',
        '-f',
        'f32le',
        '-acodec',
        'pcm_f32le',
        '-ar',
        '16000',
        '-ac',
        '1',
        pcm,
      ],
      { signal, timeout: 90000 },
    );
    const s = this.store.state.settings;
    if (!/^https:\/\/(huggingface\.co|hf-mirror\.com)\/?$/.test(s.asrMirror))
      throw Error('转写模型来源仅支持huggingface.co或hf-mirror.com');
    const modelRoot = await this.prepareModel(signal);
    return new Promise((resolve, reject) => {
      const worker = new Worker(path.join(__dirname, 'asr-worker.mjs'), {
        workerData: { pcm, cache: modelRoot, model: s.asrModel, mirror: s.asrMirror, language },
      });
      let ended = false;
      const stop = (e, value) => {
        if (ended) return;
        ended = true;
        clearTimeout(timer);
        signal?.removeEventListener('abort', abort);
        worker.terminate();
        e ? reject(e) : resolve(value);
      };
      const abort = () => stop(Error('转写已取消或超时'));
      const timer = setTimeout(abort, 540000);
      signal?.addEventListener('abort', abort, { once: true });
      if (signal?.aborted) abort();
      worker.on('message', (m) => {
        if (m.result) stop(null, m.result);
        else if (m.error) stop(Error(m.error));
        else this.notify?.({ type: 'asr-progress', ...m });
      });
      worker.on('error', (e) => stop(e));
      worker.on('exit', (code) => {
        if (!ended) stop(Error(`本地转写进程退出（${code}）`));
      });
    });
  }
  async voice(bytes, signal) {
    return this.tempJob(async (dir) => {
      const f = path.join(dir, 'recording.webm');
      const buffer = Buffer.from(bytes);
      if (buffer.length > 30_000_000) throw Error('录音过大，请缩短练习');
      await fs.writeFile(f, buffer);
      const r = await this.transcribe(f, dir, signal, 'chinese');
      return { text: r.text, chunks: r.chunks || [], basis: '本地音频转写，原始录音已清理' };
    });
  }
  async video(item, ai, signal) {
    return this.tempJob(async (dir) => {
      let tool = path.join(this.store.folder, 'tools', 'yt-dlp.exe');
      try {
        await fs.access(tool);
      } catch {
        tool = path.join(this.vendor, 'yt-dlp.exe');
      }
      try {
        await fs.access(tool);
      } catch {
        throw Error('视频读取组件尚未安装，请在设置中安装媒体组件');
      }
      const cookieFile = path.join(dir, 'cookies.txt');
      const cookies = await this.cookies(item.url);
      if (cookies) await fs.writeFile(cookieFile, cookies);
      const common = [
        '--ignore-config',
        '--no-playlist',
        '--no-warnings',
        '--socket-timeout',
        '20',
        '--retries',
        '1',
        '--fragment-retries',
        '1',
        ...(cookies ? ['--cookies', cookieFile] : []),
      ];
      const metadata = JSON.parse(
        (
          await run(
            tool,
            [...common, '--dump-single-json', '--skip-download', '--', publicUrl(item.url)],
            { signal },
          )
        ).toString(),
      );
      item.duration = Number(metadata.duration);
      item.title = metadata.title || item.title;
      item.preview = String(metadata.description || '').slice(0, 3000);
      let policy = videoPolicy(item.duration);
      if (policy.action === 'decide') {
        const result = await ai.json(
          '视频选择',
          `判断10至30分钟视频是否值得分析。资料${ai.context()}。返回JSON {analyze:boolean,reason:string}。仅根据这些元数据决定，不能当作看过视频：${JSON.stringify({ title: item.title, description: item.preview, comments: (metadata.comments || []).slice(0, 8) })}`,
          { signal, maxTokens: 300 },
        );
        policy = videoPolicy(item.duration, result.analyze === true);
        item.decisionReason = result.reason;
      }
      if (policy.action !== 'analyze')
        return { ...item, status: 'link', basis: '仅元数据', analysisReason: policy.reason };
      const subs = { ...metadata.automatic_captions, ...metadata.subtitles };
      let transcript = '';
      for (const lang of Object.keys(subs || {}).sort(
        (a, b) => Number(/^zh/.test(b)) - Number(/^zh/.test(a)),
      )) {
        const candidate =
          subs[lang]?.find((x) => x.ext === 'json3') || subs[lang]?.find((x) => x.ext === 'vtt');
        if (!candidate) continue;
        try {
          const { readUrl } = require('./sources.cjs');
          const r = await readUrl(candidate.url, signal);
          if (candidate.ext === 'json3') {
            const d = JSON.parse(r.text);
            transcript =
              d.events
                ?.map(
                  (e) =>
                    `[${Math.floor((e.tStartMs || 0) / 1000)}秒] ${(e.segs || []).map((s) => s.utf8 || '').join('')}`,
                )
                .join('\n') || '';
          } else transcript = r.text;
          if (transcript) break;
        } catch {}
      }
      let basis = '字幕';
      if (!transcript) {
        await run(
          tool,
          [
            ...common,
            '-f',
            'bestaudio/best',
            '--max-filesize',
            '45M',
            '-o',
            path.join(dir, 'media.%(ext)s'),
            '--',
            item.url,
          ],
          { signal, timeout: 180000 },
        );
        const mediaFile = (await fs.readdir(dir)).find(
          (x) => x.startsWith('media.') && !x.endsWith('.part'),
        );
        if (!mediaFile) throw Error('没有获取到音频');
        const output = await this.transcribe(path.join(dir, mediaFile), dir, signal);
        transcript = output.text;
        basis = '本地音频转写，未分析画面';
      }
      if (!transcript.trim()) throw Error('没有可用字幕或转写内容，未完成视频分析');
      const output = await ai.json(
        '视频知识点',
        `根据实际${basis}提炼知识点，保留可找到的时间点，不编造画面。返回JSON {summary:string,points:[{time:string,text:string}],reason:string,uncertainties:[string]}。用户资料${ai.context()}。标题${item.title}，内容：${transcript.slice(0, 24000)}`,
        { signal, maxTokens: 1800 },
      );
      if (typeof output.summary !== 'string' || !Array.isArray(output.points))
        throw Error('视频分析结果字段不完整');
      return {
        ...item,
        ...output,
        body: transcript.slice(0, 40000),
        status: 'analyzed',
        basis,
        analysisReason: policy.reason,
      };
    });
  }
}
module.exports = { Media, run };
