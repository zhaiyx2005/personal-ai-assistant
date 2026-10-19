import { useEffect, useRef, useState } from 'react';
import {
  Plus,
  Send,
  Mic,
  Square,
  Volume2,
  MessageSquare,
  Headphones,
  ArrowRight,
} from 'lucide-react';
import { useApp } from './App.jsx';
import {
  Button,
  IconButton,
  PageHead,
  Field,
  Empty,
  Modal,
  Tabs,
  Analysis,
  dateText,
} from './ui.jsx';
export function PracticePage() {
  const { state, act, pending, toast, system } = useApp();
  const [tab, setTab] = useState('练习'),
    [selected, setSelected] = useState(''),
    [starting, setStarting] = useState(false),
    [form, setForm] = useState({
      kind: '面试',
      topic: 'Agent工具调用、项目设计与工程取舍',
      jobId: '',
    }),
    [answer, setAnswer] = useState(''),
    [recording, setRecording] = useState(false),
    [transcribing, setTranscribing] = useState(false),
    [elapsed, setElapsed] = useState(0);
  const recorder = useRef(),
    stream = useRef(),
    timer = useRef(),
    chunks = useRef([]),
    alive = useRef(true),
    chatEnd = useRef();
  const session = state.practices.find((s) => s.id === selected) || state.practices[0];
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      clearInterval(timer.current);
      if (recorder.current?.state === 'recording') recorder.current.stop();
      stream.current?.getTracks().forEach((t) => t.stop());
      speechSynthesis?.cancel();
    };
  }, []);
  useEffect(() => {
    chatEnd.current?.scrollIntoView({ block: 'nearest' });
  }, [session?.messages?.length]);
  async function startRecording() {
    try {
      if (!navigator.mediaDevices?.getUserMedia)
        throw Error('当前环境无法使用麦克风，请在Windows客户端中打开');
      const audio = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      stream.current = audio;
      chunks.current = [];
      const rec = new MediaRecorder(audio);
      recorder.current = rec;
      rec.ondataavailable = (e) => {
        if (e.data.size) chunks.current.push(e.data);
      };
      rec.onstop = async () => {
        clearInterval(timer.current);
        audio.getTracks().forEach((t) => t.stop());
        if (!alive.current) {
          chunks.current = [];
          return;
        }
        setRecording(false);
        setTranscribing(true);
        try {
          const blob = new Blob(chunks.current, { type: rec.mimeType });
          chunks.current = [];
          const bytes = Array.from(new Uint8Array(await blob.arrayBuffer()));
          const result = await act('media.transcribe', { bytes });
          if (result && alive.current) setAnswer((a) => (a ? a + '\n' : '') + result.text);
        } finally {
          if (alive.current) setTranscribing(false);
        }
      };
      setElapsed(0);
      let seconds = 0;
      timer.current = setInterval(() => {
        seconds++;
        setElapsed(seconds);
        if (seconds >= 180 && rec.state === 'recording') rec.stop();
      }, 1000);
      rec.start(1000);
      setRecording(true);
    } catch (e) {
      toast(e.message);
    }
  }
  const submit = async () => {
    const r = await act('practice.answer', { id: session.id, text: answer });
    if (r) setAnswer('');
  };
  const speak = (text) => {
    speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'zh-CN';
    utterance.rate = 1;
    const voices = speechSynthesis.getVoices();
    const voice = voices.find((v) => v.lang.startsWith('zh'));
    if (voice) utterance.voice = voice;
    speechSynthesis.speak(utterance);
  };
  return (
    <>
      <PageHead
        eyebrow="练习 / 反馈 / 补弱"
        title="面试练习与复盘"
        description="围绕岗位与项目追问，记录有依据的表现和下一步建议。"
      >
        <Button primary icon={Plus} onClick={() => setStarting(true)}>
          开始新练习
        </Button>
      </PageHead>
      <Tabs items={['练习', '薄弱点']} value={tab} onChange={setTab} />
      {tab === '薄弱点' ? (
        state.weaknesses.length ? (
          <div className="weakness-list">
            {state.weaknesses.map((w) => (
              <article key={w.id}>
                <div className="section-heading">
                  <h2>{w.topic}</h2>
                  <span>出现在 {w.count} 次复盘中</span>
                </div>
                <blockquote>{w.evidence}</blockquote>
                <p>{w.suggestion}</p>
                <small>最近记录 {dateText(w.lastAt)}</small>
                <Button
                  onClick={() => {
                    setForm((f) => ({ ...f, topic: w.topic }));
                    setStarting(true);
                  }}
                >
                  针对性练习 <ArrowRight size={15} />
                </Button>
              </article>
            ))}
          </div>
        ) : (
          <Empty title="还没有薄弱点记录">完成练习并生成复盘后，会在这里合并反复出现的问题。</Empty>
        )
      ) : (
        <div className="practice-layout">
          <aside className="practice-history">
            <h2>练习记录</h2>
            {state.practices.length ? (
              state.practices.map((p) => (
                <button
                  key={p.id}
                  className={`material-row ${p.id === session?.id ? 'selected' : ''}`}
                  onClick={() => {
                    if (recording || transcribing) {
                      toast('请先结束录音与转写');
                      return;
                    }
                    setSelected(p.id);
                    setAnswer('');
                  }}
                >
                  <MessageSquare size={17} />
                  <span>
                    <strong>{p.topic}</strong>
                    <small>
                      {dateText(p.createdAt)} · {p.status === 'reviewed' ? '已复盘' : '练习中'}
                    </small>
                  </span>
                </button>
              ))
            ) : (
              <p className="muted">你的每一次进步，都会留在这里。</p>
            )}
            <div className="privacy-note">
              <Headphones size={18} />
              <p>语音仅保留转写文字与分析。原始录音处理结束后清理。</p>
            </div>
          </aside>
          <section className="practice-workspace">
            {session ? (
              <>
                <div className="section-heading">
                  <div>
                    <h2>{session.topic}</h2>
                    <p className="muted">
                      {session.kind} · {session.messages.filter((m) => m.role === 'user').length}
                      次作答
                    </p>
                  </div>
                  {session.messages.some((m) => m.role === 'user') && (
                    <Button
                      busy={pending['practice.review']}
                      onClick={() => act('practice.review', { id: session.id }, '复盘已保存')}
                    >
                      {session.review ? '查看最新复盘' : '结束并生成复盘'}
                    </Button>
                  )}
                </div>
                <div className="conversation">
                  {session.messages.map((m, i) => (
                    <article key={i} className={`message ${m.role}`}>
                      <div className="message-label">
                        <span>{m.role === 'assistant' ? '面试官' : '我的回答'}</span>
                        {m.role === 'assistant' && (
                          <IconButton
                            icon={Volume2}
                            label="朗读问题"
                            onClick={() => speak(m.text)}
                          />
                        )}
                      </div>
                      <p className="preserve">{m.text}</p>
                    </article>
                  ))}
                  <div ref={chatEnd} />
                </div>
                {session.status !== 'reviewed' && (
                  <div className="answer-composer">
                    <Field label="我的回答">
                      <textarea
                        rows={5}
                        value={answer}
                        onChange={(e) => setAnswer(e.target.value)}
                        placeholder="先组织思路，再提交回答。语音转写后也可以先修正。"
                        disabled={transcribing}
                      />
                    </Field>
                    <div className="composer-actions">
                      <Button
                        icon={recording ? Square : Mic}
                        disabled={transcribing}
                        onClick={() => (recording ? recorder.current.stop() : startRecording())}
                      >
                        {recording
                          ? `结束录音 · ${elapsed}秒`
                          : transcribing
                            ? '正在本地转写…'
                            : '语音回答'}
                      </Button>
                      <small>
                        {transcribing
                          ? `首次可能下载本地模型${system.asrProgress?.progress ? ` · ${system.asrProgress.progress}%` : ''}`
                          : '每段最多3分钟 · 转写后可编辑'}
                      </small>
                      <Button
                        primary
                        icon={Send}
                        busy={pending['practice.answer']}
                        disabled={!answer.trim() || recording || transcribing}
                        onClick={submit}
                      >
                        提交回答
                      </Button>
                    </div>
                  </div>
                )}
                {session.review && (
                  <Analysis
                    result={session.review}
                    onTasks={(tasks) =>
                      act(
                        'suggestions.add',
                        { tasks, origin: '面试薄弱点' },
                        '已保存为待确认学习任务',
                      )
                    }
                  />
                )}
              </>
            ) : (
              <Empty
                title="从一道问题开始"
                action={
                  <Button primary onClick={() => setStarting(true)}>
                    开始新练习
                  </Button>
                }
              >
                支持文字问答、语音回答和本机朗读。笔试练习保留题目、作答与复盘。
              </Empty>
            )}
          </section>
        </div>
      )}
      {starting && (
        <Modal title="开始新的练习" onClose={() => setStarting(false)}>
          <Field label="练习类型">
            <select
              value={form.kind}
              onChange={(e) => setForm((f) => ({ ...f, kind: e.target.value }))}
            >
              <option>面试</option>
              <option>笔试</option>
            </select>
          </Field>
          <Field label="主题或希望练习的薄弱点">
            <textarea
              rows={3}
              value={form.topic}
              onChange={(e) => setForm((f) => ({ ...f, topic: e.target.value }))}
            />
          </Field>
          <Field label="关联岗位">
            <select
              value={form.jobId}
              onChange={(e) => setForm((f) => ({ ...f, jobId: e.target.value }))}
            >
              <option value="">按个人求职方向</option>
              {state.jobs.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.company} · {j.title}
                </option>
              ))}
            </select>
          </Field>
          <p className="muted small">使用DeepSeek生成题目与追问，所有调用计入月度预算。</p>
          <div className="form-actions">
            <Button onClick={() => setStarting(false)}>取消</Button>
            <Button
              primary
              busy={pending['practice.start']}
              disabled={!form.topic.trim()}
              onClick={async () => {
                const r = await act('practice.start', form);
                if (r) {
                  setSelected(r.id);
                  setStarting(false);
                  setAnswer('');
                }
              }}
            >
              开始练习
            </Button>
          </div>
        </Modal>
      )}
    </>
  );
}
