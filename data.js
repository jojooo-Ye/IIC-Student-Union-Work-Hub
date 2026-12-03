/* =========================================================
 * IIC 学生会工作台 · 静态数据 / 工具
 * 纯 HTML 版：无构建步骤，直接用浏览器打开即可
 * ========================================================= */

/* ---------- 云端配置（由云端环境提供，可公开放在前端） ---------- */
const CLOUD_CONFIG = {
  endpoint: 'https://iic-union.app.workbuddy.host',
  oauthRelayBaseUrl: 'https://www.workbuddy.cn/v2/as/genie-baas/oauth',
  publishableKey: 'wbpk_mtPkNq5vnDzYojXZzo7fd7_mR2tmtCRe8vTsiucikarf5ARFpBRub6o',
};

/* ---------- 组织架构 ---------- */

/* 六个部门 */
const DEPTS = [
  { id: 'activity', name: '活动部' },
  { id: 'publicity', name: '宣传部' },
  { id: 'study', name: '学习部' },
  { id: 'media', name: '新媒体运营部' },
  { id: 'ambassador', name: '大使团' },
  { id: 'discipline', name: '纪检部' },
];

/* 职位：主席团（三位主席 + 管理人员） + 六部门负责人 */
const ROLES = [
  { id: 'chair', name: '学生会主席', dept: '主席团', level: 'admin' },
  { id: 'vice', name: '学生会副主席', dept: '主席团', level: 'admin' },
  { id: 'vice2', name: '学生会副主席2', dept: '主席团', level: 'admin' },
  { id: 'admin', name: '管理人员', dept: '主席团', level: 'admin' },
  { id: 'activity', name: '活动部部长', dept: '活动部', level: 'minister' },
  { id: 'publicity', name: '宣传部部长', dept: '宣传部', level: 'minister' },
  { id: 'study', name: '学习部部长', dept: '学习部', level: 'minister' },
  { id: 'media', name: '新媒体运营部部长', dept: '新媒体运营部', level: 'minister' },
  { id: 'ambassador', name: '大使团团长', dept: '大使团', level: 'minister' },
  { id: 'discipline', name: '纪检部部长', dept: '纪检部', level: 'minister' },
];

/* 五大模块（底部文件夹导航） */
const SECTIONS = [
  { name: '考勤与请假', sub: '例会签到 · 请假申请与审批' },
  { name: '活动记录', sub: '手账照片墙 · 时间线 · 活动反馈' },
  { name: '日常工作存档', sub: '考勤表 · 奖惩制度 · 部门待办' },
  { name: '干部会议记录存档', sub: '会议纪要 · 决议与待办' },
  { name: '设置', sub: '职位 · 账号 · 改进反馈' },
];

/* 应到人数：三位主席 + 六部门负责人 */
const HEADCOUNT = 9;

const roleOf = (id) => ROLES.find((r) => r.id === id) || null;
const isPrivileged = (me) => !!me && me.level === 'admin';
const canSeeReason = (me) => isPrivileged(me);
const canApprove = (me) => isPrivileged(me);
const canEditArchive = (me) => isPrivileged(me);
const canEditMeeting = (me) => isPrivileged(me);
const canManageActivity = (me) => isPrivileged(me) || !!me?.role_id;

/* ---------- 工具函数 ---------- */

const uid = () => Math.random().toString(36).slice(2, 10);

const pad = (n) => String(n).padStart(2, '0');

function fmtDateTime(ts) {
  if (!ts) return '—';
  const d = new Date(ts);
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function fmtDate(ts) {
  if (!ts) return '—';
  const d = new Date(ts);
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}`;
}
function fmtTime(ts) {
  const d = new Date(ts);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function dateLabel(d) {
  if (!d) return '时间待定';
  if (/^\d{4}-\d{2}-\d{2}$/.test(d)) return fmtDate(Date.parse(d));
  if (/^\d{4}-\d{2}$/.test(d)) return `${d.slice(5)} 月（${d.slice(0, 4)}）`;
  return '时间待定';
}
function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
/** 图片压缩为 jpeg dataURL，减少上传体积 */
function compressImage(file, maxSize = 1000, quality = 0.75) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        c.getContext('2d').drawImage(img, 0, 0, w, h);
        resolve(c.toDataURL('image/jpeg', quality));
      };
      img.onerror = reject;
      img.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

/* ---------- 例会固定议程（来自 10.18 会议记录） ---------- */
const AGENDA =
  '1) 10.23（周五）12:50 一楼穿衣镜集合拍集体照，统一棒球服、注意仪容仪表，通知各自部门部员\n' +
  '2) 下次会议记得带好记录本\n' +
  '3) 各部门把三位主席拉进部门群，方便消息同步\n' +
  '4) 继续完善奖惩制度：整理成表格，奖惩制度 + 积分表 10.23 前发送到大群';

/* ---------- 初始数据（10.18 学生会会议记录） ---------- */
/* 10.18 记录固定 id：关联的活动与存档在会议记录修改时会自动同步 */
const NOTE_1018_ID = 'note-1018-fixed';
/* 首次使用时若云端为空，会把这些内容写入云端，之后所有成员共享 */

const SEED_MEETINGS = [
  { id: 'mt-1011', title: '学生会例会', start: new Date(2026, 9, 11, 19, 0).getTime(), place: '地点见大群通知', agenda: AGENDA },
  { id: 'mt-1018', title: '学生会例会', start: new Date(2026, 9, 18, 19, 0).getTime(), place: '地点见大群通知', agenda: AGENDA },
  { id: 'mt-1025', title: '学生会例会', start: new Date(2026, 9, 25, 19, 0).getTime(), place: '地点见大群通知', agenda: AGENDA },
  { id: 'mt-1101', title: '学生会例会', start: new Date(2026, 10, 1, 19, 0).getTime(), place: '地点见大群通知', agenda: AGENDA },
];

const SEED_ACTIVITIES = [
  {
    id: 'act-photo',
    noteId: NOTE_1018_ID,
    keys: ["集体照", "穿衣镜", "棒球服"],
    title: '学生会集体照拍摄',
    date: '2026-10-23',
    cover: '',
    dept: 'media',
    desc: '10.23（周五）12:50 一楼穿衣镜集合，统一棒球服；新媒体部安排两位同学拍摄，注意构图与色调统一。',
    blocks: [
      { id: uid(), type: 'text', x: 24, y: 62, w: 210, rot: -2, text: ' 12:50 一楼穿衣镜集合\n千万别迟到！' },
      { id: uid(), type: 'text', x: 268, y: 40, w: 200, rot: 3, text: ' 统一棒球服\n注意仪容仪表' },
      { id: uid(), type: 'text', x: 500, y: 78, w: 210, rot: -1, text: ' 新媒体部：两位同学拍摄\n构图 + 色调统一' },
      { id: uid(), type: 'text', x: 140, y: 220, w: 230, rot: 2, text: ' 记得通知各自部门部员' },
    ],
    timeline: [
      { id: uid(), time: '10.18 例会', label: '确定拍摄时间、地点与着装要求', done: true },
      { id: uid(), time: '10.23 12:50', label: '一楼穿衣镜集合 · 清点人数', done: false },
      { id: uid(), time: '10.23 13:10', label: '正式拍摄 · 构图与色调统一', done: false },
      { id: uid(), time: '拍摄后', label: '新媒体部挑选照片并出图', done: false },
    ],
    feedback: [],
  },
  {
    id: 'act-speech',
    noteId: NOTE_1018_ID,
    keys: ["Speech Fest", "speech fest", "SPEECH"],
    title: 'Speech Fest',
    date: '待定',
    cover: '',
    dept: 'media',
    desc: '新媒体运营部：继续完善 Speech Fest 方案。',
    blocks: [
      { id: uid(), type: 'text', x: 40, y: 60, w: 220, rot: 2, text: '新媒体部：完善 Speech Fest 方案' },
      { id: uid(), type: 'text', x: 300, y: 110, w: 200, rot: -3, text: '流程 / 评委 / 场地 待确认' },
    ],
    timeline: [
      { id: uid(), time: '10.18 例会', label: '新媒体部汇报：方案完善中', done: true },
      { id: uid(), time: '待定', label: '与主席团确认流程与场地', done: false },
      { id: uid(), time: '待定', label: '正式举办', done: false },
    ],
    feedback: [],
  },
  {
    id: 'act-sports',
    noteId: NOTE_1018_ID,
    keys: ["运动会"],
    title: '秋季运动会宣传',
    date: '待定',
    cover: '',
    dept: 'media',
    desc: '新媒体运营部：运动会宣传保持质量，至少量要保证。',
    blocks: [{ id: uid(), type: 'text', x: 60, y: 70, w: 240, rot: -2, text: '运动会宣传：保持质量\n至少「量」要保证' }],
    timeline: [
      { id: uid(), time: '10.18 例会', label: '明确运动会宣传产出要求', done: true },
      { id: uid(), time: '待定', label: '赛事期间素材采集与发布', done: false },
    ],
    feedback: [],
  },
  {
    id: 'act-award',
    noteId: NOTE_1018_ID,
    keys: ["月度集会", "颁奖", "访校"],
    title: '11 月月度集会颁奖',
    date: '2026-11',
    cover: '',
    dept: 'ambassador',
    desc: '大使团：准备 11 月份月度集会颁奖，并组织分组培训（颁奖组 / 访校组）。',
    blocks: [
      { id: uid(), type: 'text', x: 40, y: 60, w: 220, rot: 3, text: '大使团：11 月月度集会颁奖准备' },
      { id: uid(), type: 'text', x: 290, y: 100, w: 210, rot: -2, text: '分组培训：\n① 颁奖 ② 访校' },
    ],
    timeline: [
      { id: uid(), time: '10.18 例会', label: '大使团汇报：启动颁奖准备', done: true },
      { id: uid(), time: '10 月下旬', label: '分组培训（颁奖 / 访校）', done: false },
      { id: uid(), time: '11 月', label: '月度集会颁奖', done: false },
    ],
    feedback: [],
  },
  {
    id: 'act-thanks',
    noteId: NOTE_1018_ID,
    keys: ["感恩节"],
    title: '感恩节活动',
    date: '待定',
    cover: '',
    dept: 'activity',
    desc: '活动部：感恩节筹划中，可与宣传部沟通感恩节海报。',
    blocks: [
      { id: uid(), type: 'text', x: 50, y: 60, w: 220, rot: -3, text: '活动部：感恩节筹划' },
      { id: uid(), type: 'text', x: 300, y: 90, w: 220, rot: 2, text: ' 可与宣传部沟通\n感恩节海报' },
    ],
    timeline: [
      { id: uid(), time: '10.18 例会', label: '活动部提出感恩节筹划', done: true },
      { id: uid(), time: '待定', label: '与宣传部对接海报', done: false },
      { id: uid(), time: '待定', label: '活动方案定稿并提交主席团', done: false },
    ],
    feedback: [],
  },
  {
    id: 'act-board',
    noteId: NOTE_1018_ID,
    keys: ["板报"],
    title: '各班板报评比',
    date: '待定',
    cover: '',
    dept: 'publicity',
    desc: '宣传部：各班板报发给 yoyo，并完成板报评分。',
    blocks: [
      { id: uid(), type: 'text', x: 40, y: 60, w: 230, rot: 2, text: '各班板报发给 yoyo' },
      { id: uid(), type: 'text', x: 300, y: 100, w: 200, rot: -2, text: '板报评分标准待统一' },
    ],
    timeline: [
      { id: uid(), time: '10.18 例会', label: '宣传部：板报收集与评分安排', done: true },
      { id: uid(), time: '待定', label: '各班板报汇总', done: false },
      { id: uid(), time: '待定', label: '完成评分并公示', done: false },
    ],
    feedback: [],
  },
  {
    id: 'act-midterm',
    noteId: NOTE_1018_ID,
    keys: ["期中", "每月产出"],
    title: '期中考试鼓励活动',
    date: '2026-11',
    cover: '',
    dept: 'study',
    desc: '学习部提案；新媒体运营部 11 月起每月产出可与此联动。',
    blocks: [
      { id: uid(), type: 'text', x: 40, y: 60, w: 230, rot: -2, text: '学习部：期中考试鼓励活动提案' },
      { id: uid(), type: 'text', x: 300, y: 110, w: 220, rot: 3, text: ' 11 月起可与新媒体部\n月度产出联动' },
    ],
    timeline: [
      { id: uid(), time: '10.18 例会', label: '学习部提出活动提案', done: true },
      { id: uid(), time: '11 月', label: '与新媒体部沟通产出形式', done: false },
    ],
    feedback: [],
  },
  {
    id: 'act-challenge',
    noteId: NOTE_1018_ID,
    keys: ["挑战板"],
    title: '挑战板提案改进',
    date: '待定',
    cover: '',
    dept: 'study',
    desc: '学习部：现有挑战板提案需要改进。',
    blocks: [{ id: uid(), type: 'text', x: 60, y: 70, w: 240, rot: 2, text: '挑战板：提案改进中\n规则 / 展示形式待优化' }],
    timeline: [
      { id: uid(), time: '10.18 例会', label: '学习部汇报：挑战板提案改进', done: true },
      { id: uid(), time: '待定', label: '改进方案提交主席团', done: false },
    ],
    feedback: [],
  },
];

const SEED_ARCHIVES = [
  {
    id: uid(),
    kind: 'attendance',
    week: '第 8 周（10.12 - 10.18）',
    title: '10.18 学生会例会考勤表',
    content:
      '应到 9 人（三位主席 + 六部门负责人）\n实到 8 人\n请假 1 人（待主席团审批）\n备注：会议记录已同步至各部门群',
    updatedAt: new Date(2026, 9, 18, 21, 0).getTime(),
  },
  {
    id: uid(),
    kind: 'reward',
    week: '第 8 周（10.12 - 10.18）',
    title: '奖惩制度 + 积分表（ddl 10.23）',
    content:
      '【纪检部】继续强调扣分原则和要求，特殊情况酌情扣分。\n\n【主席团要求】\n1. 奖惩制度整理成表格\n2. 奖惩制度 + 积分表 一并发送到大群\n3. 截止时间：本周五（10.23）',
    updatedAt: new Date(2026, 9, 18, 21, 0).getTime(),
  },
  {
    id: uid(),
    kind: 'todo',
    noteId: NOTE_1018_ID,
    week: '第 8 周（10.12 - 10.18）',
    title: '各部门待办清单（10.18 会议）',
    content:
      '【全体】\n· 10.23（周五）12:50 一楼穿衣镜集合拍照，统一棒球服，注意仪容仪表，通知各自部门部员\n· 下次会议记得带好记录本\n· 各部门把三位主席拉进部门群\n· 奖惩制度 + 积分表 10.23 前发大群\n\n【新媒体运营部】\n· 安排两位同学本周五拍学生会集体照（注意构图、色调统一）\n· 完善 Speech Fest\n· 运动会宣传保持质量，至少量要保证\n· 每月产出（11 月开始，可与学习部沟通期中考试鼓励等）\n\n【大使团】\n· 准备 11 月份月度集会颁奖\n· 分组培训（颁奖 / 访校）\n\n【纪检部】\n· 继续强调扣分原则和要求（特殊情况酌情扣分）\n\n【宣传部】\n· 各班板报发给 yoyo\n· 板报评分\n\n【活动部】\n· 感恩节筹划（可与宣传部沟通感恩节海报）\n\n【学习部】\n· 通知会议改时间\n· 期中考试鼓励活动提案\n· 挑战板提案改进',
    updatedAt: new Date(2026, 9, 18, 21, 0).getTime(),
  },
];

const SEED_NOTES = [
  {
    id: NOTE_1018_ID,
    title: '10.18 学生会会议',
    date: new Date(2026, 9, 18, 19, 0).getTime(),
    attendees: '三位主席 + 六部门负责人（应到 9 人）',
    content:
      '【全体事项】\n1. 本周五（10.23）中午 12:50 一楼穿衣镜集合拍照 统一棒球服，注意仪容仪表 通知各自部门部员\n2. 下次会议记得带好小本本 记录\n3. 记得各部门把三位主席 拉到群里（方便消息同步）\n4. 继续完善奖惩制度 （整理成表格，并且将奖惩制度 + 积分表发送到大群，ddl：本周五 10.23）\n\n【各部门汇报】\n 新媒体部：\n1. 安排两位同学在本周五拍学生会集体照（注意构图，色调统一）\n2. 完善 Speech Fest\n3. 运动会保持质量，至少量要保证\n4. 每月产出（11 月开始，可以和学习部沟通期中考试鼓励等）\n\n 大使团：\n1. 准备 11 月份月度集会颁奖\n2. 分组培训（颁奖和访校）\n\n 纪检部：\n1. 继续强调扣分原则和要求（特殊情况酌情扣分）\n\n 宣传部：\n1. 各班板报发给 yoyo\n2. 板报评分\n\n 活动部：\n1. 感恩节筹划（可以和宣传部沟通感恩节海报）\n\n 学习部：\n1. 通知会议改时间\n2. 期中考试鼓励活动提案\n3. 挑战板提案改进',
    decisions:
      '· 集体照：10.23（周五）12:50，一楼穿衣镜，统一棒球服 —— 各部门负责人通知到每一位部员\n· 奖惩制度表格化 + 积分表，10.23 前由纪检部发送到大群\n· 各部门本周内把三位主席拉进部门群\n· 下次例会携带记录本，会议时间以学习部通知为准',
    updatedAt: new Date(2026, 9, 18, 21, 30).getTime(),
  },
];
