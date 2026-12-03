/* =========================================================
 * IIC 学生会工作台 · 主程序（纯 HTML / 原生 JS，无构建步骤）
 * ========================================================= */

const appEl = document.getElementById('app');
const CATEGORIES = ['功能建议', '界面体验', '流程问题', '权限相关', '其它'];

/* 体验模式下禁止的操作（云端写入需要登录） */
const DEMO_WRITE_ACTS = new Set([
  'checkin', 'leave-submit', 'leave-set',
  'act-create', 'act-photo', 'act-text', 'act-del-block', 'act-fb', 'tl-add',
  'arch-add-toggle', 'arch-add', 'arch-edit', 'arch-save', 'arch-del',
  'note-add-toggle', 'note-save', 'note-edit', 'note-del',
  'fb-submit', 'set-role',
]);

/* 安全存储：沙箱预览等禁用 localStorage 的环境里静默降级（刷新后记忆失效，不影响功能） */
const store = {
  get(k) { try { return window.localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { window.localStorage.setItem(k, v); } catch { /* 忽略 */ } },
};

const state = {
  stage: 'boot', // boot | intro | login | app
  bootMsg: '正在连接云端工作台…',
  session: null,
  me: null,
  demo: false, // 免登录体验模式：只可查看，不可修改
  homeScreen: false, // 首屏：GradientASCII 背景 + 居中文件夹
  members: [],
  records: [],
  section: 0,
  ui: {
    step: 0,
    role: null,
    name: '',
    pass: '',
    email: '',
    code: '',
    isNew: false,
    pending: null,
    err: '',
    busy: false,
    attView: 0,
    attMeeting: '',
    attReason: '',
    actId: null,
    actCreating: false,
    actRating: 5,
    actFb: '',
    actNew: { title: '', date: '', desc: '', dept: 'activity' },
    tl: { time: '', label: '' },
    journalSel: null,
    journalEdit: null,
    archKind: 'attendance',
    archAdding: false,
    archEdit: null,
    archNew: { week: '', title: '', content: '' },
    archDraft: { week: '', title: '', content: '' },
    noteId: null,
    noteAdding: false,
    noteEdit: null,
    noteForm: { title: '', date: '', attendees: '', content: '', decisions: '' },
    setPane: 'account',
    fbCategory: CATEGORIES[0],
    fbText: '',
    mineOnly: false,
    open: {}, // branched menu 展开状态
  },
};

/* ------------------------------------------------------------------ */
/* 工具                                                                */
/* ------------------------------------------------------------------ */

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

function setPath(obj, path, val) {
  const parts = path.split('.');
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) cur = cur[parts[i]];
  cur[parts[parts.length - 1]] = val;
}
function getPath(obj, path) {
  return path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);
}

let toastTimer = null;
function notify(msg, isErr = false) {
  let t = $('.toast');
  if (!t) {
    t = document.createElement('div');
    t.className = 'toast';
    document.body.appendChild(t);
  }
  t.textContent = msg;
  t.className = 'toast toast--on' + (isErr ? ' toast--err' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.className = 'toast' + (isErr ? ' toast--err' : '')), 2600);
}

const recs = (kind) => state.records.filter((r) => r.kind === kind);
const meetingsSorted = () => recs('meeting').map((r) => ({ ...r.data, _id: r.id })).sort((a, b) => a.start - b.start);
const activities = () => recs('activity').map((r) => ({ ...r.data, _id: r.id }));
const archives = () => recs('archive').map((r) => ({ ...r.data, _id: r.id }));
const notes = () => recs('note').map((r) => ({ ...r.data, _id: r.id })).sort((a, b) => b.date - a.date);
const feedbacks = () => recs('feedback').map((r) => ({ ...r.data, _id: r.id })).sort((a, b) => b.createdAt - a.createdAt);

const roleFields = (roleId) => {
  const r = roleOf(roleId);
  if (!r) return { role_id: null, role_name: null, dept: null, level: 'member' };
  return { role_id: r.id, role_name: r.name, dept: r.dept, level: r.level };
};

/* ------------------------------------------------------------------ */
/* 渲染入口                                                            */
/* ------------------------------------------------------------------ */

function render() {
  if (state.stage === 'boot') appEl.innerHTML = bootHtml();
  else if (state.stage === 'intro') {
    appEl.innerHTML = introHtml();
    mountIntro();
  } else if (state.stage === 'login') {
    appEl.innerHTML = loginHtml();
    const f = $('#login-focus');
    if (f) f.focus();
  } else if (state.stage === 'app') {
    appEl.innerHTML = shellHtml();
    afterRender();
  }
}

function renderContent() {
  const c = $('#content');
  if (!c) return;
  c.innerHTML = `<div class="page-in">${sectionHtml()}</div>`;
  const t = $('#topbar-section');
  if (t) t.textContent = SECTIONS[state.section].name;
  afterRender();
}

function afterRender() {
  if (state.homeScreen) {
    mountHome();
    return;
  }
  mountFolderNav();
  mountFlowing();
  mountBranched();
  hydratePhotos();
}

/* ------------------------------------------------------------------ */
/* 开场页（TechText 风格）                                             */
/* ------------------------------------------------------------------ */

function introHtml() {
  return `
  <div class="intro">
    <div class="intro__line intro__line--top"></div>
    <div class="intro__kicker fade-up">IIC · STUDENT UNION</div>
    <div class="tech-text tech-text--draggable fade-up" id="techText" style="animation-delay:.06s"></div>
    <div class="intro__sub fade-up" style="animation-delay:.12s">学生会工作台 · 考勤 / 活动 / 存档 / 会议记录</div>
    <div class="intro__cta fade-up" style="animation-delay:.18s">
      <button class="btn btn-primary" data-act="enter">进入工作台 →</button>
    </div>
    <div class="intro__line intro__line--bottom"></div>
  </div>`;
}

function mountIntro() {
  const wrap = $('#techText');
  if (!wrap || !window.mountTechText) return;
  mountTechText(wrap, {
    text: 'IIC Student Union',
    fontWeight: 600,
    fontSize: 150,
    letterSpacing: -0.05,
    dashLength: 4,
    dashGap: 2,
    specks: 15,
    clickKick: true,
    draggable: true,
    sweep: true,
    labels: true,
  });
}

/* ------------------------------------------------------------------ */
/* 登录页（三步：职位 → 名字 → 密码）                                  */
/* ------------------------------------------------------------------ */

function bootHtml() {
  return `<div class="boot"><div class="boot__spin"></div><div>${esc(state.bootMsg)}</div></div>`;
}

function loginHtml() {
  const u = state.ui;
  const pill = (n, label) =>
    `<div class="step-pill${u.step === n ? ' step-pill--on' : ''}"><span class="step-pill__n">${n + 1}</span>${label}</div>`;
  const steps = `
    <div class="steps">
      ${pill(0, '选择职位')}<span class="step-arrow"></span>
      ${pill(1, '填写名字')}<span class="step-arrow"></span>
      ${pill(2, '设置密码')}
    </div>`;

  let body = '';
  if (u.step === 0) {
    body = `
      <div class="role-grid">
        ${ROLES.map(
          (r) => `<button class="role-card${u.role === r.id ? ' role-card--active' : ''}" data-act="pick-role" data-role="${r.id}">
            <div class="role-card__name">${esc(r.name)}</div>
            <div class="role-card__dept">${esc(r.dept)}</div>
          </button>`
        ).join('')}
      </div>`;
  } else if (u.step === 1) {
    body = `
      <div class="field">
        <label>你的名字</label>
        <input id="login-focus" data-bind="name" value="${esc(u.name)}" placeholder="如：李明" autocomplete="off"/>
      </div>
      <div class="login__preview">
        账号：${esc(roleOf(u.role)?.name || '未选职位')}${u.name ? ' - ' + esc(u.name) : ''}
        <span class="dim"> · ${u.role ? '' : '请先在第一步选择职位'}</span>
      </div>`;
  } else {
    const roleName = roleOf(u.role)?.name || '';
    body = `
      <div class="login__preview">账号：${esc(roleName)}${u.name ? ' - ' + esc(u.name) : ''}</div>
      <div class="field">
        <label>密码${u.isNew ? '（首次登录即设置密码）' : ''}</label>
        <input id="login-focus" type="password" data-bind="pass" value="${esc(u.pass)}" placeholder="至少 4 位" autocomplete="new-password"/>
      </div>
      ${
        u.isNew
          ? `<div class="block" style="border-top:1px solid var(--line);padding-top:16px">
              <div class="block__title">首次使用 · 绑定邮箱</div>
              <div class="dim small" style="margin-bottom:10px;line-height:1.7">
                「${esc(u.name)}」还没有账号。云端账号需要用邮箱做一次验证（防止冒用），验证后即可用「名字 + 密码」登录。
              </div>
              <div class="field">
                <label>邮箱</label>
                <div class="row">
                  <input data-bind="email" value="${esc(u.email)}" placeholder="你的常用邮箱" autocomplete="off"/>
                  <button class="btn btn-sm" data-act="send-code">${u.pending ? '重新发送' : '获取验证码'}</button>
                </div>
              </div>
              <div class="field">
                <label>邮箱验证码</label>
                <input data-bind="code" value="${esc(u.code)}" placeholder="6 位验证码" autocomplete="off"/>
              </div>
              ${u.pending ? '<div class="dim small">验证码已发送，请查收邮件后填入。</div>' : ''}
            </div>`
          : ''
      }`;
  }

  return `
  <div class="login">
    <div class="login__title">登录工作台</div>
    <div class="login__desc">学生会成员共用一份云端数据 · 三步即可进入</div>
    <div class="login__panel">
      ${steps}
      ${body}
      ${u.err ? `<div class="login__err">${esc(u.err)}</div>` : ''}
      <div class="row" style="margin-top:16px;justify-content:space-between">
        <button class="btn btn-ghost" data-act="login-back">${u.step === 0 ? '← 返回首页' : '← 上一步'}</button>
        ${u.step < 2
          ? `<button class="btn btn-primary" data-act="login-next">下一步 →</button>`
          : `<button class="btn btn-primary" data-act="login-submit"${u.busy ? ' disabled' : ''}>${u.isNew ? '注册并登录' : '登录'}</button>`}
      </div>
      <div class="login__hint">忘记密码请联系管理人员重置 · 登录后可在「设置」里更改职位</div>
      <button class="login__demo" data-act="demo-enter">先逛逛 · 免登录查看工作台内容 →</button>
    </div>
  </div>`;
}

async function loginNext() {
  const u = state.ui;
  if (u.step === 0) {
    if (!u.role) return (u.err = '请先选择你的职位'), render();
    u.step = 1;
    u.err = '';
    return render();
  }
  if (u.step === 1) {
    if (!u.name.trim()) return (u.err = '请填写你的名字'), render();
    const name = u.name.trim();
    const exist = state.members.find((m) => m.username === name);
    u.isNew = !exist;
    if (exist && exist.role_id) u.role = exist.role_id;
    u.step = 2;
    u.err = '';
    return render();
  }
}

async function sendCode() {
  const u = state.ui;
  const email = (u.email || '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return (u.err = '请填写正确的邮箱'), render();
  u.err = '';
  u.busy = true;
  render();
  const r = await DB.sendCode(email);
  u.busy = false;
  if (r.error) {
    u.err = r.error;
    return render();
  }
  u.pending = { email, verificationId: r.info?.verificationId, isExistingUser: !!r.info?.isExistingUser };
  notify('验证码已发送，请查收邮件');
  render();
}

async function doLogin() {
  const u = state.ui;
  if (u.pass.length < 4) return (u.err = '密码至少 4 位'), render();
  u.err = '';
  u.busy = true;
  render();
  try {
    if (!u.isNew) {
      const m = state.members.find((x) => x.username === u.name.trim());
      if (!m) {
        u.busy = false;
        u.err = '找不到这个账号，请检查名字';
        return render();
      }
      const r = await DB.signIn(m.auth_email, u.pass);
      if (r.error) {
        u.busy = false;
        u.err = r.error;
        return render();
      }
      state.session = r.session;
      let me = await DB.myMember(r.session.user.id);
      if (!me) {
        me = await DB.createMember({
          username: u.name.trim(),
          real_name: u.name.trim(),
          auth_email: m.auth_email,
          ...roleFields(u.role),
        });
      } else if (u.role && me.role_id !== u.role) {
        me = await DB.updateMember(me.id, roleFields(u.role));
      }
      state.me = me;
    } else {
      if (!u.pending) {
        u.busy = false;
        u.err = '请先获取邮箱验证码';
        return render();
      }
      const r = await DB.verifyCode(u.pending, (u.code || '').trim(), u.pass);
      if (r.error) {
        u.busy = false;
        u.err = r.error;
        return render();
      }
      state.session = r.session;
      let me = await DB.myMember(r.session.user.id);
      const base = {
        username: u.name.trim(),
        real_name: u.name.trim(),
        auth_email: u.pending.email,
        ...roleFields(u.role),
      };
      if (!me) me = await DB.createMember(base);
      else me = await DB.updateMember(me.id, base);
      state.me = me;
    }
    await enterApp();
  } catch (e) {
    u.busy = false;
    u.err = e.message || '登录失败';
    render();
  }
}

/* ------------------------------------------------------------------ */
/* 工作台外壳                                                          */
/* ------------------------------------------------------------------ */

function shellHtml() {
  const me = state.me || {};
  const r = roleOf(me.role_id);
  return `
  <div class="shell">
    <header class="topbar">
      <div class="brand">
        <span class="brand__dot"></span>
        <span class="brand__name">IIC 学生会工作台</span>
        <span class="topbar__sep"></span>
        <span class="dim small" id="topbar-section">${esc(SECTIONS[state.section].name)}</span>
      </div>
      <div class="row">
        ${
          state.demo
            ? `<button class="tag tag-warn" data-act="logout">体验模式 · 点此退出</button>`
            : me.role_id
              ? `<span class="tag tag-muted">${esc(r ? r.name : '')}</span>`
              : `<button class="tag tag-warn" data-act="goto-settings">未设置职位 · 去设置</button>`
        }
        <div class="user-chip">
          <span class="avatar">${esc((me.real_name || me.username || 'U').slice(0, 1))}</span>
          <span style="font-size:14px;font-weight:500">${esc(me.username || '')}</span>
        </div>
      </div>
    </header>

    <div class="content scroll" id="content"><div class="page-in">${sectionHtml()}</div></div>

    <div class="dock" id="dock">
      <div class="dock__inner" style="justify-content:center">
        <div id="folder-nav"></div>
      </div>
    </div>
  </div>

  <div class="home-layer${state.homeScreen ? '' : ' home-layer--off'}" id="home-layer">
    <div class="home-bg" id="home-bg"></div>
    <div class="home-folder" id="home-folder"></div>
  </div>`;
}

/* ---------- 底部文件夹导航 ---------- */

function goSection(i) {
  const n = SECTIONS.length;
  state.section = ((i % n) + n) % n;
  store.set('iic-su-section', String(state.section));
  hideDockNow();
  renderContent();
}

/* 文件夹自动隐藏：使用内容 7 秒后下沉隐藏，鼠标移到页面最下方时弹出 */
let dockHideTimer = 0;
function setDock(show) {
  const el = $('#dock');
  if (el) el.classList.toggle('dock--hidden', !show);
}
function armDockHide() {
  clearTimeout(dockHideTimer);
  dockHideTimer = setTimeout(() => setDock(false), 7000);
}
function showDock() {
  setDock(true);
  armDockHide();
}
function hideDockNow() {
  clearTimeout(dockHideTimer);
  setDock(false);
}
window.addEventListener('mousemove', (e) => {
  if (state.stage !== 'app' || state.homeScreen) return;
  if (e.clientY > window.innerHeight - 80) {
    const el = $('#dock');
    if (el && el.classList.contains('dock--hidden')) showDock();
    else if (el) armDockHide();
  }
});

/* ---------- 首屏：GradientASCII 背景 + 居中文件夹 ---------- */

function zoomHome(targetSection) {
  const layer = $('#home-layer');
  if (!layer || layer.classList.contains('home-layer--zoom')) return;
  if (targetSection != null) {
    const n = SECTIONS.length;
    state.section = ((targetSection % n) + n) % n;
    store.set('iic-su-section', String(state.section));
  }
  layer.classList.add('home-layer--zoom');
  setTimeout(() => {
    state.homeScreen = false;
    render();
    showDock();
  }, 660);
}

function mountHome() {
  const bg = $('#home-bg');
  const host = $('#home-folder');
  if (!bg || !host) return;
  if (window.mountGradientASCII) {
    mountGradientASCII(bg, {
      colors: ['#1e3fd8', '#f6f8ff', '#a5d8ff', '#38bdf8'],
      shape: 'horizon',
      characters: ' =+xX0S8#@',
      cellSize: 18,
      density: 0.8,
    });
  } else {
    bg.classList.add('home-bg--fallback');
  }
  host.innerHTML = '';
  delete host.dataset.mounted;
  mountFolder(host, {
    label: '工作台模块',
    width: 280,
    height: 180,
    spread: 240,
    lift: 34,
    onSelect: (v) => zoomHome(Number(v)),
  });
  /* 长按或双击文件夹：放大动画进入工作台 */
  const f = $('.folder-float', host);
  if (f) {
    let holdTimer = 0;
    const cancel = () => {
      if (holdTimer) {
        clearTimeout(holdTimer);
        holdTimer = 0;
      }
    };
    f.addEventListener('pointerdown', () => {
      cancel();
      holdTimer = setTimeout(() => {
        holdTimer = 0;
        zoomHome(null);
      }, 600);
    });
    f.addEventListener('pointerup', cancel);
    f.addEventListener('pointerleave', cancel);
    f.addEventListener('pointercancel', cancel);
    f.addEventListener('dblclick', () => zoomHome(null));
  }
}

function mountFolderNav() {
  const host = $('#folder-nav');
  if (!host || !window.mountFolder) return;
  mountFolder(host, {
    label: '工作台模块',
    items: SECTIONS.map((sec, i) => ({ label: sec.name, value: String(i) })),
    onSelect: (v) => goSection(Number(v)),
  });
}


/* ------------------------------------------------------------------ */
/* 各模块                                                              */
/* ------------------------------------------------------------------ */

function sectionHtml() {
  switch (state.section) {
    case 0:
      return attendanceHtml();
    case 1:
      return activitiesHtml();
    case 2:
      return archivesHtml();
    case 3:
      return notesHtml();
    default:
      return settingsHtml();
  }
}

const STATUS_MAP = {
  pending: { label: '待审批', cls: 'tag tag-warn' },
  approved: { label: '已批准', cls: 'tag' },
  rejected: { label: '已驳回', cls: 'tag tag-danger' },
};

const ATT_VIEWS = [
  { text: '例会签到', marquee: '例会签到 · 准时到达请自行签到 · 例会签到 · 准时到达请自行签到 · ', meta: 'CHECK IN' },
  { text: '提交请假', marquee: '提交请假 · 缘由仅三位主席与管理人员可见 · 提交请假 · ', meta: 'LEAVE' },
  { text: '请假名单与审批', marquee: '请假名单与审批 · 主席团可查看缘由并审批 · 请假名单与审批 · ', meta: 'APPROVE' },
];

/* ---------- 一、考勤与请假 ---------- */
function attendanceHtml() {
  const me = state.me || {};
  const view = state.ui.attView;
  const ms = meetingsSorted();
  const upcoming = ms.filter((m) => m.start > Date.now());
  const sel = ms.find((m) => m.id === state.ui.attMeeting) || upcoming[0] || ms[ms.length - 1];
  const myCheckin = recs('checkin').find((r) => r.data.userId === me.username && r.data.meetingId === sel?.id);
  const myLeave = recs('leave').find((r) => r.data.userId === me.username && r.data.meetingId === sel?.id);
  const weekLeaves = recs('leave').filter((r) => r.data.meetingId === sel?.id);
  const weekCheckins = recs('checkin').filter((r) => r.data.meetingId === sel?.id);
  const canSee = canSeeReason(me);
  const canAppr = canApprove(me);

  const flowing = `
    <div class="flowing-menu" id="flowing" style="--fm-border:rgba(94,234,212,.18)">
      <ul class="flowing-menu__list">
        ${ATT_VIEWS.map(
          (v, i) => `<li class="flowing-menu__item" data-i="${i}" data-act="att-view">
            ${i > 0 ? '<div class="flowing-menu__divider"></div>' : ''}
            <button class="flowing-menu__link" type="button">
              <span>${esc(v.text)}</span><span class="flowing-menu__meta">${esc(v.meta)}</span>
            </button>
          </li>`
        ).join('')}
      </ul>
    </div>`;

  let body = '';
  if (view === 0) {
    body = `
      <div class="meeting-hero">
        <div class="row-between">
          <div>
            <div class="meeting-hero__title">${esc(sel?.title || '暂无例会')}</div>
            <div class="meeting-hero__meta">
              <span> ${esc(fmtDateTime(sel?.start))}</span><span> ${esc(sel?.place || '—')}</span>
            </div>
          </div>
          <div style="text-align:right">
            ${
              myCheckin
                ? `<div class="tag">已签到 · ${myCheckin.data.status === 'ontime' ? '准时' : '迟到'}</div>
                   <div class="dim small" style="margin-top:8px">${esc(fmtTime(myCheckin.data.at))} 签到</div>`
                : myLeave
                ? `<div class="${STATUS_MAP[myLeave.data.status].cls}">已请假 · ${STATUS_MAP[myLeave.data.status].label}</div>
                   <div class="dim small" style="margin-top:8px">提交于 ${esc(fmtDateTime(myLeave.data.createdAt))}</div>`
                : `<button class="btn btn-primary" data-act="checkin">准时到达 · 自行签到</button>
                   <div class="dim small" style="margin-top:8px">会议开始前签到记为「准时」</div>`
            }
          </div>
        </div>
        <div class="meeting-hero__meta" style="margin-top:14px">
          <span style="white-space:pre-wrap"> ${esc(sel?.agenda || '')}</span>
        </div>
      </div>

      <div class="stat-row">
        <div class="stat"><div class="stat__v">${weekCheckins.filter((c) => c.data.status === 'ontime').length}/${HEADCOUNT}</div><div class="stat__k">准时到场</div></div>
        <div class="stat"><div class="stat__v">${weekCheckins.filter((c) => c.data.status === 'late').length}</div><div class="stat__k">迟到</div></div>
        <div class="stat"><div class="stat__v">${weekLeaves.filter((l) => l.data.status === 'approved').length}</div><div class="stat__k">已批准请假</div></div>
      </div>

      <div class="block">
        <div class="block__title">近期例会 · 我的考勤</div>
        <div class="stack" style="gap:8px">
          ${[...ms]
            .reverse()
            .map((m) => {
              const c = recs('checkin').find((x) => x.data.userId === me.username && x.data.meetingId === m.id);
              const lv = recs('leave').find((x) => x.data.userId === me.username && x.data.meetingId === m.id);
              return `<div class="list-item row-between">
                <div>
                  <div style="font-weight:500">${esc(fmtDate(m.start))} · ${esc(m.title)}</div>
                  <div class="dim small">${esc(m.place || '')}</div>
                </div>
                <div class="row">
                  ${
                    c
                      ? `<span class="tag">${c.data.status === 'ontime' ? '准时' : '迟到'}</span><span class="dim small">${esc(fmtTime(c.data.at))}</span>`
                      : lv
                      ? `<span class="${STATUS_MAP[lv.data.status].cls}">请假 · ${STATUS_MAP[lv.data.status].label}</span>`
                      : `<span class="tag tag-muted">未签到</span>`
                  }
                </div>
              </div>`;
            })
            .join('')}
        </div>
      </div>`;
  } else if (view === 1) {
    body = `
      <div class="block">
        <div class="block__title">提交请假</div>
        <div class="field" style="max-width:460px">
          <label>选择会议</label>
          <select data-bind="attMeeting">
            ${ms.map(
              (m) =>
                `<option value="${esc(m.id)}"${m.id === sel?.id ? ' selected' : ''}>${esc(fmtDate(m.start))} ${esc(m.title)}</option>`
            ).join('')}
          </select>
        </div>
        <div class="field" style="max-width:620px">
          <label>请假缘由（仅三位主席与管理人员可见）</label>
          <textarea rows="5" data-bind="attReason" placeholder="请说明无法参会的原因、已交接的工作…">${esc(state.ui.attReason)}</textarea>
        </div>
        <button class="btn btn-primary" data-act="leave-submit">提交请假</button>
        <div class="dim small" style="margin-top:10px">提交后需主席团审批，结果同步在「请假名单与审批」。</div>
      </div>`;
  } else {
    body = `
      <div class="block">
        <div class="row-between" style="margin-bottom:12px">
          <div class="block__title" style="margin:0">${esc(fmtDate(sel?.start))} 例会 · 请假名单</div>
          <span class="dim small">${canSee ? '你有权查看缘由' : '缘由仅三位主席与管理人员可见'}</span>
        </div>
        ${weekLeaves.length === 0 ? '<div class="empty">暂无请假申请</div>' : ''}
        <div class="stack" style="gap:10px">
          ${weekLeaves
            .map((l) => {
              const st = STATUS_MAP[l.data.status];
              return `<div class="list-item">
                <div class="row-between">
                  <div class="row">
                    <span style="font-weight:600">${esc(l.data.userName)}</span>
                    <span class="${st.cls}">${st.label}</span>
                  </div>
                  <span class="dim small">${esc(fmtDateTime(l.data.createdAt))}</span>
                </div>
                <div style="margin-top:8px;font-size:13.5px;color:var(--text-2);line-height:1.65">
                  ${canSee ? esc(l.data.reason) : '<span class="dim">该缘由仅三位主席与管理人员可见</span>'}
                </div>
                ${
                  canAppr && l.data.status === 'pending'
                    ? `<div class="row" style="margin-top:12px">
                        <button class="btn btn-sm btn-primary" data-act="leave-set" data-id="${l.id}" data-status="approved">批准</button>
                        <button class="btn btn-sm" data-act="leave-set" data-id="${l.id}" data-status="rejected">驳回</button>
                      </div>`
                    : ''
                }
              </div>`;
            })
            .join('')}
        </div>
      </div>`;
  }

  return `<div class="stack">${flowing}${body}</div>`;
}

/* ---------- 二、活动记录 ---------- */
function currentActivity() {
  const list = activities();
  return list.find((a) => a.id === state.ui.actId) || list[0] || null;
}

function activitiesHtml() {
  const me = state.me || {};
  const canManage = canManageActivity(me);
  const list = activities();
  if (!state.ui.actId && list[0]) state.ui.actId = list[0].id;
  const act = currentActivity();

  const groups = [
    { label: '全体 / 主席团', dept: 'all' },
    ...DEPTS.map((d) => ({ label: d.name, dept: d.id })),
  ];
  const menu = groups
    .map((g) => ({
      label: g.label,
      children: list
        .filter((a) => (g.dept === 'all' ? a.id === 'act-photo' : a.dept === g.dept))
        .map((a) => ({ value: a.id, label: a.title })),
    }))
    .filter((g) => g.children.length > 0);

  const left = `
    ${branchedHtml('bm-act', menu, state.ui.actId, [0, 1])}
    ${
      canManage
        ? '<button class="btn btn-sm" style="margin-top:8px" data-act="act-new-toggle">+ 新建活动</button>'
        : ''
    }`;

  if (!act) return `<div class="split"><div class="stack">${left}</div><div class="empty">还没有活动记录</div></div>`;

  const blocks = act.blocks || [];
  const right = `
    <div class="stack">
      <div class="pane-head">
        <div class="pane-head__title">${esc(act.title)}</div>
        <div class="pane-head__sub">${esc(dateLabel(act.date))} · ${esc(DEPTS.find((d) => d.id === act.dept)?.name || '全体')} · ${esc(act.desc)}</div>
      </div>

      ${
        state.ui.actCreating && canManage
          ? `<div class="block">
              <div class="block__title">新建活动</div>
              <div class="row" style="gap:14px;flex-wrap:wrap">
                <div class="field" style="flex:1;min-width:180px"><label>活动名称</label><input data-bind="actNew.title" value="${esc(state.ui.actNew.title)}"/></div>
                <div class="field" style="width:180px"><label>负责部门</label>
                  <select data-bind="actNew.dept">${DEPTS.map((d) => `<option value="${d.id}"${state.ui.actNew.dept === d.id ? ' selected' : ''}>${esc(d.name)}</option>`).join('')}</select>
                </div>
                <div class="field" style="width:180px"><label>日期</label><input type="date" data-bind="actNew.date" value="${esc(state.ui.actNew.date)}"/></div>
              </div>
              <div class="field"><label>说明</label><input data-bind="actNew.desc" value="${esc(state.ui.actNew.desc)}"/></div>
              <button class="btn btn-primary" data-act="act-create">创建活动</button>
            </div>`
          : ''
      }

      <div class="block">
        <div class="row-between" style="margin-bottom:12px">
          <div class="block__title" style="margin:0">活动手账 · 照片墙</div>
          ${
            canManage
              ? `<div class="row">
                  <button class="btn btn-sm btn-primary" data-act="act-photo">+ 照片</button>
                  <button class="btn btn-sm" data-act="act-text">+ 文字</button>
                  <button class="btn btn-sm" data-act="act-del-block"${state.ui.journalSel ? '' : ' disabled'}>删除</button>
                  <input type="file" accept="image/*" id="photo-input" hidden/>
                </div>`
              : ''
          }
        </div>
        <div class="journal" id="journal">
          ${blocks
            .map(
              (b) => `<div class="journal__block${state.ui.journalSel === b.id ? ' journal__block--sel' : ''}"
                data-id="${esc(b.id)}" style="left:${b.x}px;top:${b.y}px;width:${b.w}px;transform:rotate(${b.rot || 0}deg)">
                <span class="journal__tape"></span>
                ${
                  b.type === 'photo'
                    ? `<div class="journal__photo"><img ${b.path ? `data-path="${esc(b.path)}"` : `src="${esc(b.src || '')}"`} alt=""/></div>`
                    : state.ui.journalEdit === b.id
                    ? `<textarea class="note-edit" data-edit-id="${esc(b.id)}">${esc(b.text)}</textarea>`
                    : `<div class="journal__note">${esc(b.text)}</div>`
                }
                ${
                  state.ui.journalSel === b.id && canManage
                    ? '<button class="journal__del" data-act="act-del-block">×</button>'
                    : ''
                }
              </div>`
            )
            .join('')}
          ${
            blocks.length === 0
              ? `<div class="empty" style="margin:90px;border:none">${canManage ? '点击「+ 照片」或「+ 文字」自由拼贴这个活动的手账' : '还没有人添加内容'}</div>`
              : ''
          }
        </div>
        ${canManage ? '<div class="dim small" style="margin-top:10px">拖动可自由摆放 · 双击文字便签可编辑</div>' : ''}
      </div>

      <div class="split" style="grid-template-columns:1fr 1fr;gap:20px">
        <div class="block">
          <div class="block__title">活动时间线</div>
          <div class="timeline">
            ${(act.timeline || [])
              .map(
                (t) => `<div class="tl-item${t.done ? ' tl-item--done' : ''}">
                  <span class="tl-item__dot"></span>
                  <div class="tl-item__time">${esc(t.time)}</div>
                  ${
                    canManage
                      ? springCheckHtml({ label: t.label, checked: t.done, act: 'tl-toggle', dataId: t.id, play: state.ui.scAnim === t.id })
                      : `<div class="tl-item__label">${esc(t.label)}</div>`
                  }
                </div>`
              )
              .join('')}
          </div>
          ${
            canManage
              ? `<div class="field" style="margin-top:14px"><input placeholder="时间点，如 10.23 12:50" data-bind="tl.time" value="${esc(state.ui.tl.time)}"/></div>
                 <div class="field"><input placeholder="事项，如 一楼穿衣镜集合" data-bind="tl.label" value="${esc(state.ui.tl.label)}"/></div>
                 <button class="btn btn-sm" data-act="tl-add">添加节点</button>`
              : ''
          }
        </div>

        <div class="block">
          <div class="block__title">活动反馈</div>
          <div class="stack" style="gap:12px;margin-bottom:14px">
            ${(act.feedback || []).length === 0 ? '<div class="empty">还没有反馈</div>' : ''}
            ${(act.feedback || [])
              .map(
                (f) => `<div class="list-item">
                  <div class="row-between">
                    <div class="row">
                      <span style="font-weight:600">${esc(f.user)}</span>
                      <span class="stars">${[1, 2, 3, 4, 5]
                        .map((n) => `<span class="star${n <= f.rating ? ' star--on' : ''}"></span>`)
                        .join('')}</span>
                    </div>
                    <span class="dim small">${esc(fmtDate(f.createdAt))}</span>
                  </div>
                  <div class="muted small" style="margin-top:6px;line-height:1.65">${esc(f.text)}</div>
                </div>`
              )
              .join('')}
          </div>
          <div class="row" style="margin-bottom:10px">
            <span class="small dim" style="margin-right:6px">我的评分</span>
            <span class="stars">${[1, 2, 3, 4, 5]
              .map(
                (n) =>
                  `<button class="star${n <= state.ui.actRating ? ' star--on' : ''}" data-act="act-rate" data-n="${n}"></button>`
              )
              .join('')}</span>
          </div>
          <textarea rows="3" data-bind="actFb" placeholder="这次活动哪里做得好？下次可以怎么改进？">${esc(state.ui.actFb)}</textarea>
          <button class="btn btn-primary btn-sm" style="margin-top:10px" data-act="act-fb">提交反馈</button>
        </div>
      </div>
    </div>`;

  return `<div class="split"><div class="stack">${left}</div>${right}</div>`;
}

/* ---------- 三、日常工作存档 ---------- */
const ARCH_KINDS = [
  { id: 'attendance', label: '考勤表' },
  { id: 'reward', label: '奖惩制度与积分表' },
  { id: 'todo', label: '部门待办清单' },
];

function archivesHtml() {
  const me = state.me || {};
  const canEdit = canEditArchive(me);
  const kind = state.ui.archKind;
  const list = archives().filter((a) => a.kind === kind).sort((a, b) => b.updatedAt - a.updatedAt);
  const meta = ARCH_KINDS.find((k) => k.id === kind);

  const left = branchedHtml(
    'bm-arch',
    [{ label: '每周更新 · 全员可查看', children: ARCH_KINDS.map((k) => ({ value: k.id, label: k.label })) }],
    kind,
    [0]
  );

  const right = `
    <div class="stack">
      <div class="pane-head">
        <div class="pane-head__title">${esc(meta?.label)}</div>
        <div class="pane-head__sub">每周更新 · 所有人可查看${canEdit ? '（你有权更新）' : '（仅三位主席与管理人员可更新）'}</div>
      </div>
      ${canEdit ? '<div class="row"><button class="btn btn-sm btn-primary" data-act="arch-add-toggle">+ 新增一条</button></div>' : ''}
      ${
        state.ui.archAdding && canEdit
          ? `<div class="block">
              <div class="block__title">新增记录</div>
              <div class="field"><label>周次（如 第 9 周 · 10.19 - 10.25）</label><input data-bind="archNew.week" value="${esc(state.ui.archNew.week)}"/></div>
              <div class="field"><label>标题</label><input data-bind="archNew.title" value="${esc(state.ui.archNew.title)}"/></div>
              <div class="field"><label>内容（支持多行）</label><textarea rows="6" data-bind="archNew.content">${esc(state.ui.archNew.content)}</textarea></div>
              <div class="row"><button class="btn btn-primary" data-act="arch-add">保存</button>
                <button class="btn btn-ghost" data-act="arch-add-toggle">取消</button></div>
            </div>`
          : ''
      }
      ${list.length === 0 ? '<div class="empty">暂无记录</div>' : ''}
      ${list
        .map((a) => {
          if (state.ui.archEdit === a._id) {
            return `<div class="block">
              <div class="field"><label>周次</label><input data-bind="archDraft.week" value="${esc(state.ui.archDraft.week)}"/></div>
              <div class="field"><label>标题</label><input data-bind="archDraft.title" value="${esc(state.ui.archDraft.title)}"/></div>
              <div class="field"><label>内容</label><textarea rows="8" data-bind="archDraft.content">${esc(state.ui.archDraft.content)}</textarea></div>
              <div class="row"><button class="btn btn-primary btn-sm" data-act="arch-save" data-id="${a._id}">保存</button>
                <button class="btn btn-ghost btn-sm" data-act="arch-cancel">取消</button></div>
            </div>`;
          }
          return `<div class="block">
            <div class="row-between">
              <div>
                <div style="font-size:17px;font-weight:600">${esc(a.title)}</div>
                <div class="dim small" style="margin-top:3px">${esc(a.week)} · 更新于 ${esc(fmtDateTime(a.updatedAt))}</div>
              </div>
              ${
                canEdit
                  ? `<div class="row">
                      <button class="btn btn-sm" data-act="arch-edit" data-id="${a._id}">编辑</button>
                      <button class="btn btn-sm btn-ghost" data-act="arch-del" data-id="${a._id}">删除</button>
                    </div>`
                  : ''
              }
            </div>
            <div class="muted" style="margin-top:12px;white-space:pre-wrap;font-size:14px;line-height:1.8">${esc(a.content)}</div>
          </div>`;
        })
        .join('')}
    </div>`;

  return `<div class="split"><div class="stack">${left}</div>${right}</div>`;
}

/* ---------- 四、干部会议记录存档 ---------- */
function notesHtml() {
  const me = state.me || {};
  const canEdit = canEditMeeting(me);
  const list = notes();
  if (!state.ui.noteId && list[0]) state.ui.noteId = list[0].id;
  const note = list.find((n) => n.id === state.ui.noteId) || null;

  const groups = {};
  list.forEach((m) => {
    const d = new Date(m.date);
    const key = `${d.getFullYear()} 年 ${d.getMonth() + 1} 月`;
    (groups[key] || (groups[key] = [])).push({ value: m.id, label: m.title });
  });
  const menu = Object.entries(groups).map(([label, children]) => ({ label, children }));

  const left = `
    ${branchedHtml('bm-note', menu, state.ui.noteId || '', [0])}
    ${
      canEdit
        ? '<button class="btn btn-sm" style="margin-top:8px" data-act="note-add-toggle">+ 新增会议记录</button>'
        : ''
    }`;

  let right = '';
  const f = state.ui.noteForm;
  if ((state.ui.noteAdding || state.ui.noteEdit) && canEdit) {
    right = `<div class="stack"><div class="block">
      <div class="block__title">${state.ui.noteEdit ? '编辑会议记录' : '新增会议记录'}</div>
      <div class="row" style="gap:14px;flex-wrap:wrap">
        <div class="field" style="flex:1;min-width:200px"><label>会议主题</label><input data-bind="noteForm.title" value="${esc(f.title)}"/></div>
        <div class="field" style="width:200px"><label>日期</label><input type="date" data-bind="noteForm.date" value="${esc(f.date)}"/></div>
      </div>
      <div class="field"><label>参会人员</label><input data-bind="noteForm.attendees" value="${esc(f.attendees)}" placeholder="如：三位主席 + 六部门负责人（应到 9 人）"/></div>
      <div class="field"><label>会议内容 / 各部门汇报</label><textarea rows="8" data-bind="noteForm.content">${esc(f.content)}</textarea></div>
      <div class="field"><label>决议与待办</label><textarea rows="5" data-bind="noteForm.decisions">${esc(f.decisions)}</textarea></div>
      <div class="row"><button class="btn btn-primary" data-act="note-save">保存记录</button>
        <button class="btn btn-ghost" data-act="note-cancel">取消</button></div>
    </div></div>`;
  } else if (note) {
    right = `<div class="stack">
      <div class="pane-head">
        <div class="pane-head__title">${esc(note.title)}</div>
        <div class="pane-head__sub">${esc(fmtDate(note.date))} · ${esc(note.attendees)} · 更新于 ${esc(fmtDateTime(note.updatedAt))}</div>
      </div>
      <div class="block">
        <div class="row-between" style="margin-bottom:12px">
          <div class="block__title" style="margin:0">会议内容</div>
          ${
            canEdit
              ? `<div class="row">
                  <button class="btn btn-sm" data-act="note-edit" data-id="${note._id}">编辑</button>
                  <button class="btn btn-sm btn-ghost" data-act="note-del" data-id="${note._id}">删除</button>
                </div>`
              : ''
          }
        </div>
        <div class="muted" style="white-space:pre-wrap;font-size:14px;line-height:1.85">${esc(note.content)}</div>
      </div>
      <div class="block">
        <div class="block__title">决议与待办</div>
        <div class="muted" style="white-space:pre-wrap;font-size:14px;line-height:1.85">${esc(note.decisions)}</div>
      </div>
    </div>`;
  } else {
    right = '<div class="empty">还没有会议记录</div>';
  }

  return `<div class="split"><div class="stack">${left}</div>${right}</div>`;
}

/* ---------- 五、设置 ---------- */
function settingsHtml() {
  const me = state.me || {};
  const pane = state.ui.setPane;
  const menu = branchedHtml(
    'bm-set',
    [
      {
        label: '设置',
        children: [
          { value: 'account', label: '账号与职位' },
          { value: 'feedback', label: '改进反馈' },
          { value: 'data', label: '数据与关于' },
        ],
      },
    ],
    pane,
    [0]
  );

  let right = '';
  if (pane === 'account') {
    right = `
      <div class="pane-head">
        <div class="row" style="gap:14px">
          <span class="avatar" style="width:48px;height:48px;font-size:19px">${esc((me.real_name || 'U').slice(0, 1))}</span>
          <div>
            <div class="pane-head__title">${esc(me.username || '')}</div>
            <div class="pane-head__sub">${me.role_id ? `${esc(roleOf(me.role_id)?.name)} · ${esc(me.dept)}` : '尚未设置职位'}</div>
          </div>
        </div>
      </div>
      <div class="block">
        <div class="block__title">我的职位</div>
        <div class="dim small" style="margin-bottom:14px">选择你在学生会中的职位，权限会随之变化（请假缘由仅三位主席与管理人员可见）。</div>
        <div class="stack" style="gap:10px">
          ${['主席团', ...DEPTS.map((d) => d.name)]
            .map((dept) => {
              const rs = ROLES.filter((r) => r.dept.startsWith(dept));
              if (!rs.length) return '';
              return `<div>
                <div class="small dim" style="margin-bottom:6px">${esc(dept)}</div>
                <div class="row" style="flex-wrap:wrap">
                  ${rs
                    .map(
                      (r) =>
                        `<button class="btn btn-sm${me.role_id === r.id ? ' btn-primary' : ''}" data-act="set-role" data-role="${r.id}">${esc(r.name)}</button>`
                    )
                    .join('')}
                </div>
              </div>`;
            })
            .join('')}
        </div>
      </div>
      <div class="block">
        <div class="block__title">当前权限</div>
        <div class="row" style="flex-wrap:wrap;gap:8px">
          <span class="tag tag-muted">查看活动记录 </span>
          <span class="tag tag-muted">查看日常工作存档 </span>
          <span class="tag tag-muted">查看会议纪要 </span>
          <span class="tag tag-muted">提交请假 </span>
          <span class="tag tag-muted">提交改进反馈 </span>
          ${
            isPrivileged(me)
              ? '<span class="tag">查看请假缘由 </span><span class="tag">审批请假 </span><span class="tag">更新存档 / 会议记录 </span>'
              : '<span class="tag tag-danger">请假缘由不可见</span>'
          }
        </div>
      </div>`;
  } else if (pane === 'feedback') {
    const list = (state.ui.mineOnly ? feedbacks().filter((f) => f.user === me.username) : feedbacks());
    right = `
      <div class="pane-head">
        <div class="pane-head__title">工作台改进反馈</div>
        <div class="pane-head__sub">这个工作台还缺什么？哪里不顺手？写下你的想法</div>
      </div>
      <div class="block">
        <div class="field"><label>反馈类别</label>
          <div class="row" style="flex-wrap:wrap">
            ${CATEGORIES.map(
              (c) =>
                `<button class="btn btn-sm${state.ui.fbCategory === c ? ' btn-primary' : ''}" data-act="fb-cat" data-cat="${esc(c)}">${esc(c)}</button>`
            ).join('')}
          </div>
        </div>
        <div class="field"><label>具体说明</label>
          <textarea rows="5" data-bind="fbText" placeholder="例如：希望能把考勤导出成表格 / 活动照片墙想支持批量上传…">${esc(state.ui.fbText)}</textarea>
        </div>
        <button class="btn btn-primary" data-act="fb-submit">提交反馈</button>
      </div>
      <div class="block">
        <div class="row-between" style="margin-bottom:12px">
          <div class="block__title" style="margin:0">反馈列表（${list.length}）</div>
          <button class="btn btn-sm btn-ghost" data-act="fb-mine">${state.ui.mineOnly ? '查看全部' : '只看我的'}</button>
        </div>
        ${list.length === 0 ? '<div class="empty">还没有反馈</div>' : ''}
        <div class="stack" style="gap:10px">
          ${list
            .map(
              (f) => `<div class="list-item">
                <div class="row-between">
                  <div class="row"><span style="font-weight:600">${esc(f.user)}</span><span class="tag tag-muted">${esc(f.category)}</span></div>
                  <span class="dim small">${esc(fmtDateTime(f.createdAt))}</span>
                </div>
                <div class="muted small" style="margin-top:6px;line-height:1.65">${esc(f.text)}</div>
              </div>`
            )
            .join('')}
        </div>
      </div>`;
  } else {
    right = `
      <div class="pane-head">
        <div class="pane-head__title">数据与关于</div>
        <div class="pane-head__sub">IIC 学生会工作台 · 云端版 v2</div>
      </div>
      <div class="block">
        <div class="block__title">账号</div>
        <div class="row">
          <button class="btn" data-act="switch-account">切换账号</button>
          <button class="btn btn-ghost" data-act="logout">退出登录</button>
        </div>
      </div>
      <div class="block">
        <div class="block__title">云端数据</div>
        <div class="dim small" style="line-height:1.8">
          所有内容保存在云端，学生会成员在任何设备上登录都能看到同一份数据。<br/>
          当前记录数：例会 ${recs('meeting').length} · 活动 ${recs('activity').length} · 存档 ${recs('archive').length} · 会议记录 ${recs('note').length} · 反馈 ${recs('feedback').length}
        </div>
      </div>`;
  }

  return `<div class="split"><div class="stack">${menu}</div><div class="stack">${right}</div></div>`;
}

/* ------------------------------------------------------------------ */
/* BranchedMenu（线条树分区导航）                                      */
/* ------------------------------------------------------------------ */

function branchedHtml(key, items, active, defaultOpen = [0]) {
  const open = state.ui.open[key] || (state.ui.open[key] = new Set(defaultOpen));
  const trunk = 14;
  const indent = 42;
  const rowH = 38;
  const r = 10;
  const PAD = 6;
  const endX = indent - 8;
  const rowY = (k) => PAD + k * rowH + rowH / 2;
  const branch = (k) => `M ${trunk} ${rowY(k) - r} A ${r} ${r} 0 0 0 ${trunk + r} ${rowY(k)} H ${endX}`;
  const reach = (k) => `M ${trunk} 0 V ${rowY(k) - r} A ${r} ${r} 0 0 0 ${trunk + r} ${rowY(k)} H ${endX}`;
  const len = (k) => rowY(k) - r + (Math.PI * r) / 2 + (endX - trunk - r);

  return `<nav class="branched-menu" data-bm="${key}">
    <span class="branched-menu__marker"></span>
    ${items
      .map((item, i) => {
        const kids = item.children || [];
        const isOpen = open.has(i);
        const bodyH = PAD * 2 + kids.length * rowH;
        return `<div class="branched-menu__section"${isOpen ? ' data-open' : ''}>
          <button type="button" class="branched-menu__head" data-act="bm-toggle" data-bm="${key}" data-i="${i}">${esc(item.label)}</button>
          <div class="branched-menu__body"><div class="branched-menu__fold">
            <div class="branched-menu__tree" style="height:${bodyH}px">
              <svg class="branched-menu__lines" width="${indent}" height="${bodyH}">
                <path class="branched-menu__base" d="M ${trunk} 0 V ${rowY(kids.length - 1) - r}"/>
                ${kids.map((k, j) => `<path class="branched-menu__base" d="${branch(j)}"/>`).join('')}
                ${kids
                  .map(
                    (k, j) =>
                      `<path class="branched-menu__reach" d="${reach(j)}" data-value="${esc(k.value)}"
                        style="stroke-dasharray:${len(j)};stroke-dashoffset:${k.value === active ? 0 : len(j)}"/>`
                  )
                  .join('')}
              </svg>
              ${kids
                .map(
                  (k) =>
                    `<button type="button" class="branched-menu__item"${k.value === active ? ' data-active' : ''}
                      data-act="bm-select" data-bm="${key}" data-value="${esc(k.value)}">${esc(k.label)}</button>`
                )
                .join('')}
            </div>
          </div></div>
        </div>`;
      })
      .join('')}
  </nav>`;
}

function mountBranched() {
  $$('.branched-menu').forEach((nav) => {
    const marker = $('.branched-menu__marker', nav);
    const activeItem = $('.branched-menu__item[data-active]', nav);
    if (!marker || !activeItem) return;
    const section = activeItem.closest('.branched-menu__section');
    const head = $('.branched-menu__head', section);
    if (!head) return;
    marker.style.top = `${head.offsetTop + (head.offsetHeight - 16) / 2}px`;
    marker.setAttribute('data-on', '');
  });
}

/* ------------------------------------------------------------------ */
/* FlowingMenu（考勤三行切换，点击选择，高亮当前项）                    */
/* ------------------------------------------------------------------ */

function mountFlowing() {
  const root = $('#flowing');
  if (!root) return;
  const items = $$('.flowing-menu__item', root);
  const view = state.ui.attView;
  items.forEach((it, i) => {
    if (i === view) it.removeAttribute('data-dimmed');
    else it.setAttribute('data-dimmed', '');
  });
}

/* ------------------------------------------------------------------ */
/* 照片（云端存储 → 签名地址）                                         */
/* ------------------------------------------------------------------ */

async function hydratePhotos() {
  const imgs = $$('img[data-path]');
  for (const img of imgs) {
    const p = img.dataset.path;
    if (!p || img.dataset.loaded) continue;
    const url = await DB.photoUrl(p);
    if (url) {
      img.src = url;
      img.dataset.loaded = '1';
    }
  }
}

/* ------------------------------------------------------------------ */
/* 事件                                                                */
/* ------------------------------------------------------------------ */

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const act = el.dataset.act;
  const u = state.ui;

  if (state.demo && DEMO_WRITE_ACTS.has(act)) {
    return notify('体验模式仅可查看，登录后才能修改', true);
  }

  switch (act) {
    /* 开场 / 登录 */
    case 'enter':
      state.stage = 'login';
      u.step = 0;
      u.err = '';
      render();
      break;
    case 'demo-enter':
      enterDemo();
      break;
    case 'login-back':
      if (u.step > 0) {
        u.step -= 1;
        u.err = '';
        render();
      } else {
        state.stage = 'intro';
        render();
      }
      break;
    case 'login-next':
      loginNext();
      break;
    case 'login-submit':
      doLogin();
      break;
    case 'send-code':
      sendCode();
      break;
    case 'pick-role':
      u.role = el.dataset.role;
      u.err = '';
      render();
      break;

    /* 导航 */
    case 'pick-section':
      goSection(Number(el.dataset.i));
      break;
    case 'goto-settings':
      goSection(4);
      break;
    case 'logout':
      doLogout();
      break;
    case 'switch-account':
      doLogout();
      break;

    /* 考勤 */
    case 'att-view': {
      const i = Number(el.closest('.flowing-menu__item').dataset.i);
      if (i !== u.attView) {
        u.attView = i;
        renderContent();
      }
      break;
    }
    case 'checkin':
      doCheckin();
      break;
    case 'leave-submit':
      doLeave();
      break;
    case 'leave-set':
      setLeaveStatus(el.dataset.id, el.dataset.status);
      break;

    /* 活动 */
    case 'bm-toggle': {
      const s = state.ui.open[el.dataset.bm] || (state.ui.open[el.dataset.bm] = new Set());
      const i = Number(el.dataset.i);
      if (s.has(i)) s.delete(i);
      else s.add(i);
      renderContent();
      break;
    }
    case 'bm-select': {
      const key = el.dataset.bm;
      const v = el.dataset.value;
      if (key === 'bm-act') {
        u.actId = v;
        u.journalSel = null;
        u.journalEdit = null;
      } else if (key === 'bm-arch') {
        u.archKind = v;
        u.archEdit = null;
        u.archAdding = false;
      } else if (key === 'bm-note') {
        u.noteId = v;
        u.noteAdding = false;
        u.noteEdit = null;
      } else if (key === 'bm-set') {
        u.setPane = v;
      }
      renderContent();
      break;
    }
    case 'act-new-toggle':
      u.actCreating = !u.actCreating;
      renderContent();
      break;
    case 'act-create':
      createActivity();
      break;
    case 'act-photo':
      $('#photo-input')?.click();
      break;
    case 'act-text':
      addTextBlock();
      break;
    case 'act-del-block':
      deleteBlock();
      break;
    case 'act-rate':
      u.actRating = Number(el.dataset.n);
      renderContent();
      break;
    case 'act-fb':
      addFeedback();
      break;
    case 'tl-add':
      addTimeline();
      break;
    case 'tl-toggle': {
      state.ui.scAnim = el.dataset.id;
      toggleTimeline(el.dataset.id).then(() => {
        state.ui.scAnim = null;
      });
      break;
    }

    /* 存档 */
    case 'arch-add-toggle':
      u.archAdding = !u.archAdding;
      renderContent();
      break;
    case 'arch-add':
      addArchive();
      break;
    case 'arch-edit': {
      const a = archives().find((x) => x._id === Number(el.dataset.id));
      u.archEdit = Number(el.dataset.id);
      u.archDraft = { week: a.week, title: a.title, content: a.content };
      renderContent();
      break;
    }
    case 'arch-cancel':
      u.archEdit = null;
      renderContent();
      break;
    case 'arch-save':
      saveArchive(Number(el.dataset.id));
      break;
    case 'arch-del':
      delRecord(Number(el.dataset.id));
      break;

    /* 会议记录 */
    case 'note-add-toggle':
      u.noteAdding = true;
      u.noteEdit = null;
      u.noteId = null;
      u.noteForm = { title: '', date: '', attendees: '', content: '', decisions: '' };
      renderContent();
      break;
    case 'note-cancel':
      u.noteAdding = false;
      u.noteEdit = null;
      u.noteId = notes()[0]?.id || null;
      renderContent();
      break;
    case 'note-edit': {
      const n = notes().find((x) => x._id === Number(el.dataset.id));
      const d = new Date(n.date);
      u.noteEdit = Number(el.dataset.id);
      u.noteAdding = false;
      u.noteForm = {
        title: n.title,
        date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
        attendees: n.attendees,
        content: n.content,
        decisions: n.decisions,
      };
      renderContent();
      break;
    }
    case 'note-save':
      saveNote();
      break;
    case 'note-del':
      delRecord(Number(el.dataset.id));
      break;

    /* 设置 */
    case 'set-role':
      pickRole(el.dataset.role);
      break;
    case 'fb-cat':
      u.fbCategory = el.dataset.cat;
      renderContent();
      break;
    case 'fb-mine':
      u.mineOnly = !u.mineOnly;
      renderContent();
      break;
    case 'fb-submit':
      submitFeedback();
      break;
  }
});

document.addEventListener('input', (e) => {
  const bind = e.target.dataset && e.target.dataset.bind;
  if (!bind) return;
  setPath(state.ui, bind, e.target.value);
  if (bind === 'actNew.title' || bind === 'actNew.desc' || bind === 'actNew.date') return;
  if (bind.startsWith('noteForm') || bind.startsWith('archNew') || bind.startsWith('archDraft') || bind === 'fbText' || bind === 'attReason' || bind.startsWith('tl.')) return;
  // 其余（如名字 / 密码 / 邮箱 / 验证码）不重绘，避免输入中断
});

document.addEventListener('change', (e) => {
  const bind = e.target.dataset && e.target.dataset.bind;
  if (bind === 'attMeeting') {
    state.ui.attMeeting = e.target.value;
    renderContent();
  }
  if (bind === 'actNew.dept') {
    state.ui.actNew.dept = e.target.value;
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && state.stage === 'login') {
    if (state.ui.step < 2) loginNext();
    else doLogin();
  }
});

/* 文件选择：上传照片到云端 */
document.addEventListener('change', async (e) => {
  if (e.target.id !== 'photo-input') return;
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  try {
    notify('正在上传照片…');
    const url = await compressImage(file);
    const path = await DB.uploadPhoto(state.session.user.id, url);
    await addBlock({
      id: uid(),
      type: 'photo',
      path,
      x: 30 + Math.random() * 200,
      y: 70 + Math.random() * 160,
      w: 240,
      rot: Math.round((Math.random() - 0.5) * 8),
    });
    notify('照片已上传');
  } catch (err) {
    notify(err.message || '上传失败', true);
  }
});

/* 手账拖拽 */
let drag = null;
document.addEventListener('pointerdown', (e) => {
  const blk = e.target.closest('.journal__block');
  if (!blk || !canManageActivity(state.me)) return;
  const canvas = blk.closest('.journal');
  const cr = canvas.getBoundingClientRect();
  const br = blk.getBoundingClientRect();
  drag = { id: blk.dataset.id, canvas, ox: e.clientX - br.left, oy: e.clientY - br.top, x: 0, y: 0, moved: false };
  state.ui.journalSel = blk.dataset.id;
  $$('.journal__block', canvas).forEach((b) => b.classList.toggle('journal__block--sel', b.dataset.id === blk.dataset.id));
  e.preventDefault();
});
document.addEventListener('pointermove', (e) => {
  if (!drag) return;
  drag.moved = true;
  const r = drag.canvas.getBoundingClientRect();
  drag.x = Math.max(4, Math.min(r.width - 120, e.clientX - r.left - drag.ox));
  drag.y = Math.max(36, Math.min(r.height - 80, e.clientY - r.top - drag.oy));
  const blk = drag.canvas.querySelector(`.journal__block[data-id="${drag.id}"]`);
  if (blk) {
    blk.style.left = drag.x + 'px';
    blk.style.top = drag.y + 'px';
  }
});
document.addEventListener('pointerup', async () => {
  if (!drag) return;
  const act = currentActivity();
  const id = drag.id;
  const x = Math.round(drag.x);
  const y = Math.round(drag.y);
  const moved = drag.moved;
  drag = null;
  if (!act) return;
  if (!moved) {
    renderContent(); // 只是选中，刷新一下工具条状态
    return;
  }
  try {
    await saveActivity({
      ...act,
      blocks: (act.blocks || []).map((b) => (b.id === id ? { ...b, x, y } : b)),
    });
  } catch (err) {
    notify(err.message, true);
  }
});

/* 双击编辑文字便签 */
document.addEventListener('dblclick', (e) => {
  const blk = e.target.closest('.journal__block');
  if (!blk || !canManageActivity(state.me)) return;
  state.ui.journalEdit = blk.dataset.id;
  renderContent();
});
document.addEventListener('focusout', async (e) => {
  const ta = e.target;
  if (!ta || !ta.classList || !ta.classList.contains('note-edit')) return;
  const act = currentActivity();
  const id = ta.dataset.editId;
  const text = ta.value;
  state.ui.journalEdit = null;
  if (!act) return;
  try {
    await saveActivity({ ...act, blocks: (act.blocks || []).map((b) => (b.id === id ? { ...b, text } : b)) });
  } catch (err) {
    notify(err.message, true);
  }
});

/* ------------------------------------------------------------------ */
/* 业务动作                                                            */
/* ------------------------------------------------------------------ */

async function doCheckin() {
  const me = state.me;
  const ms = meetingsSorted();
  const sel = ms.find((m) => m.id === state.ui.attMeeting) || ms.filter((m) => m.start > Date.now())[0] || ms[ms.length - 1];
  if (!sel) return;
  if (recs('checkin').some((r) => r.data.userId === me.username && r.data.meetingId === sel.id)) return;
  const at = Date.now();
  try {
    const row = await DB.add('checkin', {
      userId: me.username,
      userName: me.username,
      meetingId: sel.id,
      at,
      status: at <= sel.start ? 'ontime' : 'late',
      createdAt: at,
    });
    state.records.push(row);
    notify(at <= sel.start ? '签到成功 · 准时' : '签到成功 · 迟到');
    renderContent();
  } catch (e) {
    notify(e.message, true);
  }
}

async function doLeave() {
  const me = state.me;
  const reason = (state.ui.attReason || '').trim();
  const ms = meetingsSorted();
  const sel = ms.find((m) => m.id === state.ui.attMeeting) || ms.filter((m) => m.start > Date.now())[0] || ms[ms.length - 1];
  if (!sel || !reason) return notify('请填写请假缘由', true);
  try {
    const row = await DB.add('leave', {
      userId: me.username,
      userName: me.username,
      meetingId: sel.id,
      reason,
      status: 'pending',
      createdAt: Date.now(),
    });
    state.records.push(row);
    state.ui.attReason = '';
    state.ui.attView = 2;
    notify('请假已提交，等待主席团审批');
    renderContent();
  } catch (e) {
    notify(e.message, true);
  }
}

async function setLeaveStatus(id, status) {
  const rec = state.records.find((r) => r.id === Number(id));
  if (!rec) return;
  try {
    const row = await DB.patch(rec.id, { ...rec.data, status });
    const i = state.records.findIndex((r) => r.id === rec.id);
    state.records[i] = row;
    notify(status === 'approved' ? '已批准' : '已驳回');
    renderContent();
  } catch (e) {
    notify(e.message, true);
  }
}

async function saveActivity(next) {
  const rec = state.records.find((r) => r.kind === 'activity' && r.data.id === next.id);
  if (!rec) return;
  const row = await DB.patch(rec.id, next);
  const i = state.records.findIndex((r) => r.id === rec.id);
  state.records[i] = row;
  renderContent();
}

async function addBlock(block) {
  const act = currentActivity();
  if (!act) return;
  await saveActivity({ ...act, blocks: [...(act.blocks || []), block] });
}

async function addTextBlock() {
  await addBlock({
    id: uid(),
    type: 'text',
    x: 40 + Math.random() * 220,
    y: 90 + Math.random() * 200,
    w: 210,
    rot: Math.round((Math.random() - 0.5) * 8),
    text: '双击编辑这段文字…',
  });
}

async function deleteBlock() {
  const act = currentActivity();
  const id = state.ui.journalSel;
  if (!act || !id) return;
  state.ui.journalSel = null;
  await saveActivity({ ...act, blocks: (act.blocks || []).filter((b) => b.id !== id) });
}

async function createActivity() {
  const n = state.ui.actNew;
  if (!n.title.trim()) return notify('请填写活动名称', true);
  const item = {
    id: uid(),
    title: n.title.trim(),
    date: n.date || '待定',
    dept: n.dept,
    desc: n.desc.trim() || '暂无说明',
    blocks: [],
    timeline: [],
    feedback: [],
  };
  try {
    const row = await DB.add('activity', item);
    state.records.push(row);
    state.ui.actNew = { title: '', date: '', desc: '', dept: 'activity' };
    state.ui.actCreating = false;
    state.ui.actId = item.id;
    notify('活动已创建');
    renderContent();
  } catch (e) {
    notify(e.message, true);
  }
}

async function addTimeline() {
  const act = currentActivity();
  const { time, label } = state.ui.tl;
  if (!act || !label.trim()) return notify('请填写时间线事项', true);
  await saveActivity({
    ...act,
    timeline: [...(act.timeline || []), { id: uid(), time: time.trim() || '待定', label: label.trim(), done: false }],
  });
  state.ui.tl = { time: '', label: '' };
}

async function toggleTimeline(id) {
  const act = currentActivity();
  if (!act) return;
  await saveActivity({
    ...act,
    timeline: (act.timeline || []).map((t) => (t.id === id ? { ...t, done: !t.done } : t)),
  });
}

async function addFeedback() {
  const act = currentActivity();
  const text = (state.ui.actFb || '').trim();
  if (!act || !text) return notify('请填写反馈内容', true);
  await saveActivity({
    ...act,
    feedback: [
      ...(act.feedback || []),
      { id: uid(), user: state.me.username, rating: state.ui.actRating, text, createdAt: Date.now() },
    ],
  });
  state.ui.actFb = '';
  state.ui.actRating = 5;
}

async function addArchive() {
  const n = state.ui.archNew;
  if (!n.title.trim()) return notify('请填写标题', true);
  const row = await DB.add('archive', { kind: state.ui.archKind, ...n, updatedAt: Date.now() });
  state.records.push(row);
  state.ui.archNew = { week: '', title: '', content: '' };
  state.ui.archAdding = false;
  notify('已新增');
  renderContent();
}

async function saveArchive(id) {
  const rec = state.records.find((r) => r.id === id);
  if (!rec) return;
  const row = await DB.patch(id, { ...rec.data, ...state.ui.archDraft, updatedAt: Date.now() });
  const i = state.records.findIndex((r) => r.id === id);
  state.records[i] = row;
  state.ui.archEdit = null;
  notify('已保存');
  renderContent();
}

/* 会议记录联动：把记录内容同步到关联的活动记录与工作存档 */
async function syncFromNote(note) {
  const synced = [];
  for (const r of [...state.records]) {
    if (r.kind !== 'activity' && r.kind !== 'archive') continue;
    const d = r.data;
    if (d.noteId !== note.id) continue;
    try {
      if (r.kind === 'activity' && Array.isArray(d.keys) && d.keys.length) {
        /* 从会议内容中找出与该活动相关的行，同步到活动说明 */
        const lines = String(note.content || '')
          .split('\n')
          .map((l) => l.trim())
          .filter((l) => d.keys.some((k) => l.toLowerCase().includes(k.toLowerCase())));
        if (!lines.length) continue;
        const desc = lines.join('  ');
        const row = await DB.patch(r.id, { ...d, desc, syncedAt: Date.now() });
        state.records[state.records.indexOf(r)] = row;
        synced.push(d.title);
      } else if (r.kind === 'archive' && d.kind === 'todo') {
        /* 部门待办清单 = 会议内容 + 决议与待办 */
        const content = `${note.content || ''}\n\n【决议与待办】\n${note.decisions || ''}`;
        const row = await DB.patch(r.id, { ...d, content, updatedAt: Date.now() });
        state.records[state.records.indexOf(r)] = row;
        synced.push(d.title);
      }
    } catch (e) {
      console.warn('同步失败', d.title, e);
    }
  }
  return synced;
}

async function saveNote() {
  const f = state.ui.noteForm;
  if (!f.title.trim()) return notify('请填写会议主题', true);
  const payload = {
    ...f,
    date: f.date ? new Date(f.date).getTime() : Date.now(),
    updatedAt: Date.now(),
  };
  if (!state.ui.noteEdit) payload.id = uid();
  try {
    if (state.ui.noteEdit) {
      const rec = state.records.find((r) => r.id === state.ui.noteEdit);
      const row = await DB.patch(rec.id, { ...rec.data, ...payload });
      const i = state.records.findIndex((r) => r.id === rec.id);
      state.records[i] = row;
    } else {
      const row = await DB.add('note', payload);
      state.records.push(row);
      state.ui.noteId = payload.id;
    }
    const savedNote = { ...(state.records.find((r) => r.id === (state.ui.noteEdit ?? -1))?.data || {}), ...payload };
    state.ui.noteAdding = false;
    state.ui.noteEdit = null;
    state.ui.noteForm = { title: '', date: '', attendees: '', content: '', decisions: '' };
    const synced = await syncFromNote(savedNote);
    notify(synced.length ? '已保存 · 已同步：' + synced.join('、') : '已保存');
    renderContent();
  } catch (e) {
    notify(e.message, true);
  }
}

async function delRecord(id) {
  if (!confirm('确定删除这条记录吗？')) return;
  try {
    await DB.remove(id);
    state.records = state.records.filter((r) => r.id !== id);
    if (state.ui.noteId && !notes().some((n) => n.id === state.ui.noteId)) state.ui.noteId = notes()[0]?.id || null;
    notify('已删除');
    renderContent();
  } catch (e) {
    notify(e.message, true);
  }
}

async function pickRole(roleId) {
  try {
    const me = await DB.updateMember(state.me.id, roleFields(roleId));
    state.me = me;
    notify('职位已更新：' + (roleOf(roleId)?.name || ''));
    render();
  } catch (e) {
    notify(e.message, true);
  }
}

async function submitFeedback() {
  const text = (state.ui.fbText || '').trim();
  if (!text) return notify('请填写反馈内容', true);
  try {
    const row = await DB.add('feedback', {
      user: state.me.username,
      category: state.ui.fbCategory,
      text,
      createdAt: Date.now(),
    });
    state.records.push(row);
    state.ui.fbText = '';
    notify('感谢你的反馈');
    renderContent();
  } catch (e) {
    notify(e.message, true);
  }
}

async function doLogout() {
  if (!state.demo) {
    try {
      await DB.signOut();
    } catch (e) {
      /* ignore */
    }
  }
  state.session = null;
  state.me = null;
  state.demo = false;
  state.records = [];
  state.stage = 'intro';
  state.ui.step = 0;
  state.ui.pass = '';
  render();
}

/* ------------------------------------------------------------------ */
/* 启动                                                                */
/* ------------------------------------------------------------------ */

/* 体验模式身份：管理员视角，可查看全部内容（含请假缘由），但不能修改 */
const DEMO_ME = {
  id: -1,
  username: '体验访客',
  real_name: '体验访客',
  role_id: 'vice',
  role_name: '学生会副主席',
  dept: '主席团',
  level: 'admin',
  auth_email: '',
};

function seedRecords() {
  const mk = (kind, list) =>
    list.map((data, i) => ({
      id: `demo-${kind}-${i}`,
      kind,
      data,
      owner_id: 'demo',
      created_at: new Date().toISOString(),
    }));
  return [
    ...mk('meeting', SEED_MEETINGS),
    ...mk('activity', SEED_ACTIVITIES),
    ...mk('archive', SEED_ARCHIVES),
    ...mk('note', SEED_NOTES),
  ];
}

async function enterDemo() {
  state.demo = true;
  state.me = DEMO_ME;
  state.stage = 'boot';
  state.bootMsg = '体验模式 · 正在加载数据…';
  render();
  try {
    state.records = await DB.records();
  } catch (e) {
    state.records = [];
  }
  if (!state.records.length) state.records = seedRecords();
  state.section = 0;
  state.homeScreen = true;
  state.stage = 'app';
  render();
}

async function enterApp() {
  state.stage = 'boot';
  state.bootMsg = '正在同步工作台数据…';
  render();
  try {
    state.records = await DB.records();
    if (state.records.length === 0) {
      state.bootMsg = '首次使用，正在写入 10.18 会议记录…';
      render();
      for (const m of SEED_MEETINGS) state.records.push(await DB.add('meeting', m));
      for (const a of SEED_ACTIVITIES) state.records.push(await DB.add('activity', a));
      for (const a of SEED_ARCHIVES) state.records.push(await DB.add('archive', a));
      for (const n of SEED_NOTES) state.records.push(await DB.add('note', n));
    }
    const saved = Number(store.get('iic-su-section') || 0);
    state.section = saved >= 0 && saved < SECTIONS.length ? saved : 0;
    state.homeScreen = true;
    state.stage = 'app';
    render();
  } catch (e) {
    state.stage = 'login';
    state.ui.err = e.message || '数据加载失败';
    render();
  }
}

async function boot() {
  render();
  try {
    state.members = await DB.members();
  } catch (e) {
    console.warn('读取成员列表失败', e);
  }
  try {
    const s = await DB.session();
    if (s?.user?.id) {
      state.session = s;
      state.me = await DB.myMember(s.user.id);
      if (state.me) {
        await enterApp();
        return;
      }
    }
  } catch (e) {
    console.warn('读取登录状态失败', e);
  }
  state.stage = 'intro';
  render();
}

boot();
