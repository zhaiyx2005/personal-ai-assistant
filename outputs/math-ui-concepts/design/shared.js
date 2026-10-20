(() => {
  "use strict";
  const $ = (q, root = document) => root.querySelector(q);
  const $$ = (q, root = document) => [...root.querySelectorAll(q)];
  const concept = document.body.dataset.concept;
  const initial = [
    {id:"t1", title:"Agent 面试准备", minutes:90, q:"q1", tag:"求职 · 项目表达", detail:"围绕项目背景、架构选择、工具调用与失败恢复，准备一个 3 分钟版本和一个 10 分钟版本。", steps:["画出 Agent 调用链与关键状态。","用一次真实失败案例说明重试、降级与日志设计。","录制一轮口述，检查结论是否先于细节。"]},
    {id:"t2", title:"笔试练习", minutes:60, q:"q1", tag:"求职 · 算法训练", detail:"完成一组与目标岗位相关的算法练习，留出复盘时间。", steps:["限时完成 2 道题。","说明时间与空间复杂度。","整理一个容易遗漏的边界条件。"]},
    {id:"t3", title:"完善 RAG 评测", minutes:60, q:"q2", tag:"项目 · 工程能力", detail:"为现有 RAG 项目补齐一组可复现的评测样本。", steps:["收集 10 个有代表性的问题及参考答案。","分别记录检索命中与回答质量。","用相同数据比较一次改动前后的表现。"]},
    {id:"t4", title:"六级听力", minutes:30, q:"q2", tag:"学习 · 英语", detail:"精听一篇短文，定位听不懂的原因。", steps:["独立听一遍并做题。","对照原文标记连读与生词。","重听并复述关键内容。"]},
    {id:"t5", title:"Python 练习", minutes:30, q:"q2", tag:"学习 · 编程", detail:"练习异步任务的超时与取消，联系项目中的实际场景。", steps:["编写两个并发协程。","加入超时处理。","记录取消任务时资源如何释放。"]},
    {id:"t6", title:"力量训练", minutes:30, q:"q2", tag:"生活 · 运动", detail:"按自己的训练经验与身体状态，完成今天已安排的活动。", steps:["热身与活动关节。","按既定训练安排完成动作。","记录完成情况与身体感受。"]}
  ];
  console.assert(initial.reduce((s,t)=>s+t.minutes,0)===300,"演示任务时长应为 300 分钟");
  let tasks = structuredClone(initial);
  let done = new Set();
  let accepted = new Set();
  let focusEnd = null, focusPaused = 0;
  const qNames={q1:"重要且紧急",q2:"重要不紧急",q3:"紧急不重要",q4:"不紧急不重要"};
  const suggestions=[
    {id:"s1",title:"补充项目 README 的评测结果",minutes:20,q:"q2",tag:"项目 · 建议",detail:"在 README 中加入一个评测结果表和复现步骤。",steps:["展示评测样本与指标。","写清环境、命令及结果。"]},
    {id:"s2",title:"复盘最近一次面试",minutes:25,q:"q2",tag:"求职 · 建议",detail:"记录回答卡顿的地方，提炼下一次的练习重点。",steps:["记录 3 个关键问题。","找出一个最需要改进的知识点。"]}
  ];
  const news=[
    {title:"从「能运行」到「可评测」，重新看待你的 RAG 项目",summary:"这是一条演示摘要：把检索质量与回答质量分开观察，固定一组测试问题，对每次修改保留前后结果。",reason:"你的求职目标是 AI 应用 / Agent 开发；可复现的评测记录能让项目介绍更具体。",link:"https://docs.langchain.com/oss/python/langchain/rag",source:"延伸阅读：LangChain 官方 RAG 文档"},
    {title:"当游戏角色开始拥有记忆，Agent 能带来什么？",summary:"这是一条主题探索示例：从角色记忆、目标管理和工具调用三个角度，思考游戏 Agent 的设计，同时关注延迟与成本。",reason:"结合你对游戏领域的兴趣与 Agent 开发方向，提供一个可继续研究的交叉话题。",link:"https://arxiv.org/abs/2304.03442",source:"延伸阅读：Generative Agents 论文"},
    {title:"从点、线、面开始，理解数学可视化的美",summary:"此处演示短视频摘要的阅读方式。未生成视频内容摘要；你可以打开提供的数学建模参考视频观看。",reason:"你提供的前端风格参考，可用于比较线条、参数几何和黑白层次。",link:"https://www.bilibili.com/video/BV1KhaE62EVc",source:"原视频：数学建模宣传片"}
  ];
  const dialog = $("#detail-dialog");
  function show(title, html){
    $("#dialog-title").textContent=title;
    $("#dialog-content").innerHTML=html;
    if (!dialog.open) dialog.showModal();
  }
  function toast(message){
    const el=$("#toast"); el.textContent=message;el.classList.add("show");
    clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.classList.remove("show"),2600);
  }
  function total(){return tasks.reduce((s,t)=>s+t.minutes,0)}
  function fmt(minutes){return minutes%60===0?`${minutes/60} 小时`:`${Math.floor(minutes/60)?Math.floor(minutes/60)+" 小时 ":""}${minutes%60} 分钟`}
  function hours(minutes){return Number((minutes/60).toFixed(2)).toString()}
  function taskRow(t){
    return `<div class="task-row${done.has(t.id)?" done":""}" draggable="true" data-id="${t.id}"><button class="task-check" role="checkbox" aria-checked="${done.has(t.id)}" aria-label="${done.has(t.id)?"取消完成":"完成"} ${t.title}" data-check="${t.id}"></button><button class="task-info" data-task="${t.id}"><span class="task-name">${t.title}</span><span class="task-sub">${t.tag} · ${qNames[t.q]}</span></button><span class="task-time">${t.minutes} <span>分钟</span></span></div>`;
  }
  function render(){
    $$("[data-list]").forEach(list=>{
      const rows=tasks.filter(t=>list.dataset.list==="all"||t.q===list.dataset.list);
      list.innerHTML=rows.length?rows.map(taskRow).join(""):`<div class="empty-quadrant"><span>—</span> 暂无已确认任务<br>为重要的事保留空间</div>`;
    });
    $$("[data-total-hours]").forEach(el=>el.textContent=hours(total()));
    $$("[data-task-count]").forEach(el=>el.textContent=tasks.length);
    $$("[data-done-count]").forEach(el=>el.textContent=done.size);
    $$("[data-suggestion-count]").forEach(el=>el.textContent=suggestions.length-accepted.size);
    $$("[data-free]").forEach(el=>el.textContent=total()<=360?`预留 ${fmt(360-total())}`:`超出预算 ${fmt(total()-360)}`);
    renderOrbit();renderTimeStrip();
  }
  function renderOrbit(){
    const g=$(".orbit-budget-segments");if(!g)return;
    let start=-90;
    g.innerHTML=tasks.map((t,i)=>{
      const span=t.minutes/360*360;
      const a=(start+1)*Math.PI/180,b=(start+span-1)*Math.PI/180;
      start+=span;
      return `<path d="M${260+170*Math.cos(a)} ${215+170*Math.sin(a)} A170 170 0 ${span>180?1:0} 1 ${260+170*Math.cos(b)} ${215+170*Math.sin(b)}" fill="none" stroke="${done.has(t.id)?"var(--accent)":i===0?"var(--text)":"var(--wire)"}" stroke-width="${done.has(t.id)?3:1.6}"><title>${t.title}：${t.minutes} 分钟${done.has(t.id)?"，已完成":""}</title></path>`;
    }).join("");
    $(".orbit-svg").setAttribute("aria-label",`今日计划 ${fmt(total())}，预算 6 小时`);
  }
  function renderTimeStrip(){
    const strip=$(".time-strip");if(!strip)return;
    strip.innerHTML=tasks.map(t=>`<span style="width:${t.minutes/Math.max(total(),360)*100}%" title="${t.title} ${t.minutes} 分钟"></span>`).join("")+
      (total()<360?`<span class="time-free" style="width:${(360-total())/360*100}%" title="弹性时间 ${360-total()} 分钟"></span>`:"");
  }
  function taskDetail(id){
    const t=tasks.find(t=>t.id===id);if(!t)return;
    show(t.title,`<p>${t.minutes} 分钟 · ${t.tag}</p><p>${t.detail}</p><h3>完成时，你会得到</h3><ol>${t.steps.map(s=>`<li>${s}</li>`).join("")}</ol><label class="field">手动调整四象限<select id="task-quadrant" data-task-id="${t.id}">${Object.entries(qNames).map(([k,v])=>`<option value="${k}"${k===t.q?" selected":""}>${v}</option>`).join("")}</select></label><div class="dialog-actions"><button data-complete="${t.id}" class="primary">${done.has(t.id)?"标记为未完成":"标记为完成"}</button></div>`);
  }
  function view(name){
    if(name==="today"){dialog.close();window.scrollTo({top:0,behavior:"smooth"});return}
    if(name==="quadrants"){show("今日四象限",`<p>点击任务可查看要点、调整象限。桌面上也可拖动任务到另一个象限。</p><div class="dialog-quads"><div class="quadrants">${["q2","q1","q4","q3"].map(q=>`<section class="quadrant ${q}" data-q="${q}"><div class="quadrant-heading"><h3>${qNames[q]}</h3></div><div data-list="${q}"></div></section>`).join("")}</div></div>`);render();return}
    if(name==="suggestions"){show("先选择，再加入今天",`<p>以下为演示建议。确认后才会进入今日任务；已安排 ${fmt(total())}，预算 6 小时。</p>${suggestions.map(s=>`<div class="suggestion-row"><div><h3>${s.title}</h3><p>${s.minutes} 分钟 · ${qNames[s.q]}</p></div><button data-accept="${s.id}"${accepted.has(s.id)?" disabled":""}>${accepted.has(s.id)?"已加入":"加入今天 +"}</button></div>`).join("")}`);return}
    if(name==="brief"){show("精选简报",`<p>演示阅读流程：先看标题，感兴趣再展开摘要、推荐理由与来源。以下 3 条为样例内容，不代表实时新闻。</p>${news.map((n,i)=>`<div class="modal-list-row"><div>${n.title}</div><button data-news="${i}">展开 ↗</button></div>`).join("")}`);return}
    if(name==="career"){show("求职中心",`<p>方向：AI 应用 / Agent 开发 · 接受 Python、Java 后端 · 城市不限</p><div class="modal-list-row"><div>AI 应用 / Agent 开发面试<small style="display:block;color:var(--muted)">演示安排 · 2026.10.21 14:00</small></div><span>待准备</span></div><h3>面试前的三个检查点</h3><ol><li>用 3 分钟讲清项目的问题、方案与结果。</li><li>准备工具调用、RAG 评测与失败恢复案例。</li><li>检查简历上的每项技术是否都有真实经历支撑。</li></ol><div class="dialog-actions"><button class="primary" data-task="t1">查看面试准备任务 ↗</button></div>`);return}
    if(name==="goals"){show("把远处的目标，落在今天",`<p>以下为月、周、日计划的交互示例。正式应用会依据实际进度重新评估。</p><h3>月目标 / 获取 AI 应用开发面试机会</h3><p>完善一个可展示的 Agent 项目，形成有依据的简历描述。</p><h3>本周 / 完成评测闭环与项目表达</h3><div class="modal-list-row"><span>项目评测体系</span><span>2 / 4</span></div><div class="modal-list-row"><span>面试表达练习</span><span>1 / 3</span></div><div class="modal-list-row"><span>英语听力</span><span>90 / 150 分钟</span></div><h3>今日 / 从最重要的一件事开始</h3><p>先讲清 Agent 项目，再完成评测与笔试练习。</p><div class="dialog-actions"><button class="primary" data-task="t3">查看 RAG 评测任务 ↗</button></div>`);return}
    if(name==="practice"){show("面试练习",`<p>试着回答下面的问题，再展开思路自查。此参考稿只展示交互，不录音、不发送给 AI。</p><h3>如果 Agent 连续调用工具失败，你会如何设计恢复流程？</h3><details><summary>展开回答思路</summary><ol><li>区分网络超时、参数错误和工具本身的失败。</li><li>设置重试上限、退避、超时与幂等机制。</li><li>必要时降级、请求人工确认，并保留可追踪日志。</li><li>用测试案例验证恢复流程，而不是只演示成功路径。</li></ol></details><div class="dialog-actions"><button class="primary" data-view="suggestions">查看后续练习建议 ↗</button></div>`);return}
    if(name==="settings"){show("阅读与显示偏好",`<p>当前为 ${concept.toUpperCase()} 方案。昼夜主题会在本机浏览器保存。</p><div class="modal-list-row"><span>外观模式</span><button class="theme-toggle">切换昼夜</button></div><div class="modal-list-row"><span>每日任务预算</span><span>6 小时</span></div><div class="modal-list-row"><span>资讯兴趣</span><span>国内外 / AI / 游戏</span></div><div class="dialog-actions"><button id="reset-demo">重置本页演示</button></div>`);return}
  }
  function theme(value){
    document.documentElement.dataset.theme=value;
    $$(".theme-label").forEach(el=>el.textContent=value==="dark"?"切换日间":"切换夜间");
    try{localStorage.setItem("math-concept-theme-"+concept,value)}catch{}
  }
  try{const saved=new URLSearchParams(location.search).get("theme")||localStorage.getItem("math-concept-theme-"+concept);if(saved==="dark"||saved==="light")theme(saved)}catch{}
  theme(document.documentElement.dataset.theme);
  document.addEventListener("click",e=>{
    const b=e.target.closest("button");if(!b)return;
    if(b.classList.contains("theme-toggle")){theme(document.documentElement.dataset.theme==="dark"?"light":"dark");return}
    if(b.id==="close-dialog"){dialog.close();return}
    if(b.dataset.view){view(b.dataset.view);return}
    if(b.dataset.check){const id=b.dataset.check;done.has(id)?done.delete(id):done.add(id);render();return}
    if(b.dataset.task){taskDetail(b.dataset.task);return}
    if(b.dataset.complete){const id=b.dataset.complete;done.has(id)?done.delete(id):done.add(id);render();dialog.close();toast(done.has(id)?"已完成，今天又向前一步。":"已恢复为待完成");return}
    if(b.dataset.accept){const s=suggestions.find(s=>s.id===b.dataset.accept);if(!s||accepted.has(s.id))return;tasks.push(structuredClone(s));accepted.add(s.id);render();view("suggestions");toast("建议已确认，已加入今日四象限");return}
    if(b.dataset.news){const n=news[Number(b.dataset.news)];show(n.title,`<p class="meta">内容展示示例</p><h3>摘要</h3><p>${n.summary}</p><h3>为什么推荐给你</h3><p>${n.reason}</p><h3>继续阅读</h3><a class="dialog-link" href="${n.link}" target="_blank" rel="noopener noreferrer">${n.source} ↗</a>`);return}
    if(b.classList.contains("focus-button")){if(focusEnd){focusPaused=Math.max(0,focusEnd-Date.now());focusEnd=null;toast("已暂停专注")}else{focusEnd=Date.now()+(focusPaused||90*60*1000);focusPaused=0;toast("专注计时已开始，可随时暂停")}updateTimer();return}
    if(b.classList.contains("motion-toggle")){const moving=$(".orbit-visual").classList.toggle("moving");b.setAttribute("aria-pressed",String(moving));b.textContent=moving?"暂停轨道运动":"开启轨道运动";return}
    if(b.id==="reset-demo"){tasks=structuredClone(initial);done=new Set();accepted=new Set();focusEnd=null;focusPaused=0;render();updateTimer();dialog.close();toast("已重置演示任务");return}
  });
  function updateTimer(){
    if(focusEnd&&focusEnd<=Date.now()){focusEnd=null;focusPaused=0;toast("本轮专注时间结束")}
    const left=focusEnd?Math.ceil((focusEnd-Date.now())/1000):0;
    $$(".focus-button").forEach(el=>el.innerHTML=focusEnd?`暂停专注 <span>${String(Math.floor(left/60)).padStart(2,"0")}:${String(left%60).padStart(2,"0")}</span>`:`${focusPaused?"继续专注":"开始专注"} <span>↗</span>`);
  }
  setInterval(updateTimer,1000);
  document.addEventListener("change",e=>{
    if(e.target.id==="task-quadrant"){const t=tasks.find(t=>t.id===e.target.dataset.taskId);t.q=e.target.value;render();toast(`已调整为：${qNames[t.q]}`)}
  });
  let dragging=null;
  document.addEventListener("dragstart",e=>{const row=e.target.closest(".task-row");if(!row)return;dragging=row.dataset.id;e.dataTransfer.setData("text/plain",dragging);e.dataTransfer.effectAllowed="move";row.classList.add("dragging")});
  document.addEventListener("dragover",e=>{const q=e.target.closest("[data-q]");if(!q||!dragging)return;e.preventDefault();e.dataTransfer.dropEffect="move";q.classList.add("drag-over")});
  document.addEventListener("dragleave",e=>{const q=e.target.closest("[data-q]");if(q&&!q.contains(e.relatedTarget))q.classList.remove("drag-over")});
  document.addEventListener("drop",e=>{const q=e.target.closest("[data-q]");if(!q||!dragging)return;e.preventDefault();const t=tasks.find(t=>t.id===dragging);if(t){t.q=q.dataset.q;render();toast(`已移动到：${qNames[t.q]}`)}dragging=null;$$(".drag-over").forEach(el=>el.classList.remove("drag-over"))});
  document.addEventListener("dragend",()=>{dragging=null;$$(".dragging,.drag-over").forEach(el=>el.classList.remove("dragging","drag-over"))});
  dialog.addEventListener("click",e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close()}});
  function surface(angle=0){
    const target=$("#surface-art");if(!target)return;
    const theta=(-.42+angle/180*Math.PI), tilt=.62;
    function point(u,v){
      const z=.55*Math.sin(u*1.3)*Math.cos(v*.65)+.13*(u*u-v*v);
      const xx=u*Math.cos(theta)-v*Math.sin(theta), yy=u*Math.sin(theta)+v*Math.cos(theta);
      return [260+xx*66,165+yy*66*Math.sin(tilt)-z*66*Math.cos(tilt)];
    }
    const line=pts=>"M"+pts.map(p=>p.map(v=>v.toFixed(2)).join(",")).join("L");
    const paths=[];
    for(let i=0;i<=24;i++){
      const t=-2+i/6;
      paths.push(`<path d="${line(Array.from({length:65},(_,j)=>point(t,-2+j/16)))}"/>`);
      paths.push(`<path d="${line(Array.from({length:65},(_,j)=>point(-2+j/16,t)))}"/>`);
    }
    $(".surface-grid").innerHTML=`<g fill="none" stroke="var(--wire)" stroke-width=".65" opacity=".8">${paths.join("")}</g>`;
    const route=Array.from({length:70},(_,i)=>{const u=-1.65+i/69*3.3;return point(u,.55*Math.sin(u*1.4))});
    const endpoint=route[48];
    $(".surface-route").innerHTML=`<path d="${line(route)}" fill="none" stroke="var(--accent)" stroke-width="1.8"/><circle cx="${endpoint[0]}" cy="${endpoint[1]}" r="4" fill="var(--accent)" stroke="var(--bg)" stroke-width="2"/>`;
  }
  $("#surface-angle")?.addEventListener("input",e=>surface(Number(e.target.value)));
  render();surface();
  window.conceptDemo={snapshot:()=>({total:total(),tasks:tasks.length,completed:done.size,accepted:accepted.size,theme:document.documentElement.dataset.theme,quadrants:Object.fromEntries(tasks.map(t=>[t.id,t.q]))})};
})();
