/* =========================================================
 * 云端数据层（WorkBuddy Cloud Service）
 * 数据库 / 账号登录 / 照片存储 全部走云端，所有成员共享同一份数据
 * ========================================================= */

const cloud = WorkBuddyCloud.createWorkBuddyCloud({
  endpoint: CLOUD_CONFIG.endpoint,
  oauthRelayBaseUrl: CLOUD_CONFIG.oauthRelayBaseUrl,
  publishableKey: CLOUD_CONFIG.publishableKey,
});

const DB = {
  /* ---------- 账号 / 登录 ---------- */

  async session() {
    const { data, error } = await cloud.auth.getSession();
    if (error) return null;
    return data || null;
  },

  /** 已有成员登录：名字 → 取出绑定邮箱 → 邮箱 + 密码登录 */
  async signIn(email, password) {
    const { data, error } = await cloud.auth.signInWithPassword({ email, password });
    if (error) return { error: friendlyAuthError(error) };
    return { session: data };
  },

  /** 首次使用：给邮箱发验证码（注册 / 登录都靠它做一次验证） */
  async sendCode(email) {
    const { data, error } = await cloud.auth.sendOtp({ email });
    if (error) return { error: friendlyAuthError(error) };
    return { info: data };
  },

  /** 校验验证码；新账号同时带着密码完成注册并登录 */
  async verifyCode(pending, code, password) {
    const { data, error } = await cloud.auth.verifyOtp({
      email: pending.email,
      verificationId: pending.verificationId,
      isExistingUser: pending.isExistingUser,
      token: code,
      password: pending.isExistingUser ? undefined : password,
    });
    if (error) return { error: friendlyAuthError(error) };
    return { session: data };
  },

  async signOut() {
    await cloud.auth.signOut();
  },

  /* ---------- 成员（姓名 / 职位 / 权限） ---------- */

  async members() {
    const { data, error } = await cloud.database.from('members').select('*').order('created_at', { ascending: true });
    if (error) throw new Error('读取成员失败：' + error.message);
    return data || [];
  },

  async myMember(uid) {
    const { data, error } = await cloud.database.from('members').select('*').eq('owner_id', uid).maybeSingle();
    if (error) throw new Error('读取我的资料失败：' + error.message);
    return data || null;
  },

  async createMember(row) {
    const { data, error } = await cloud.database.from('members').insert(row).select();
    if (error) throw new Error('创建成员资料失败：' + error.message);
    return data?.[0] || null;
  },

  async updateMember(id, patch) {
    const { data, error } = await cloud.database.from('members').update(patch).eq('id', id).select();
    if (error) throw new Error('更新资料失败：' + error.message);
    if (!data || data.length === 0) throw new Error('没有权限修改这份资料');
    return data[0];
  },

  /* ---------- 业务记录（例会 / 活动 / 存档 / 会议记录 / 反馈） ---------- */

  async records() {
    const { data, error } = await cloud.database.from('records').select('*').order('id', { ascending: true });
    if (error) throw new Error('读取工作台数据失败：' + error.message);
    return data || [];
  },

  /** kind: meeting | checkin | leave | activity | archive | note | feedback */
  async add(kind, payload) {
    const { data, error } = await cloud.database
      .from('records')
      .insert({ kind, data: payload })
      .select();
    if (error) throw new Error('保存失败：' + error.message);
    return data?.[0] || null;
  },

  async patch(id, payload) {
    const { data, error } = await cloud.database
      .from('records')
      .update({ data: payload, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select();
    if (error) throw new Error('保存失败：' + error.message);
    if (!data || data.length === 0) throw new Error('这条记录不可修改（可能不是你创建的）');
    return data[0];
  },

  async remove(id) {
    const { data, error } = await cloud.database.from('records').delete().eq('id', id).select();
    if (error) throw new Error('删除失败：' + error.message);
    if (!data || data.length === 0) throw new Error('这条记录不可删除（可能不是你创建的）');
    return true;
  },

  /* ---------- 照片（云端存储，所有成员可见） ---------- */

  async uploadPhoto(ownerId, dataUrl, contentType = 'image/jpeg') {
    const blob = dataURLtoBlob(dataUrl);
    const name = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
    const path = cloud.storage.sharedPath(ownerId, `journal/${name}`);
    const { data, error } = await cloud.storage.upload(path, blob, { contentType, upsert: false });
    if (error) throw new Error('照片上传失败：' + error.message);
    return path;
  },

  async photoUrl(path) {
    const { data, error } = await cloud.storage.createSignedUrl(path, 3600);
    if (error) return null;
    return typeof data === 'string' ? data : data?.url || null;
  },
};

function dataURLtoBlob(dataUrl) {
  const [head, body] = dataUrl.split(',');
  const mime = /:(.*?);/.exec(head)?.[1] || 'image/jpeg';
  const bin = atob(body);
  const buf = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
  return new Blob([buf], { type: mime });
}

function friendlyAuthError(error) {
  const kind = error?.kind || '';
  if (kind === 'invalid_grant' || kind === 'unauthenticated') return '账号或密码不正确';
  if (kind === 'network' || kind === 'backend-unavailable') return '网络异常，请稍后再试';
  return error?.message || '操作失败，请稍后再试';
}
