# IIC 学生会工作台

黑底薄荷蓝主题的学生会工作台：考勤与请假、活动记录、日常工作存档、干部会议记录、设置五大模块，支持云端账号登录与多设备同步。

## 访问入口

**登录请使用正式站**（云端账号系统绑定正式域名）：

> https://iic-union.app.workbuddy.host/?sharecode=Z7WINBPQCA

GitHub Pages 上的首页会自动跳转到上述正式链接。

## 目录结构

```
├── index.html    # 首页：自动跳转到正式登录站
├── app.html      # 应用完整入口（源码预览用）
├── css/style.css # 全部样式
└── js/
    ├── data.js   # 种子数据（10.18 会议记录等）
    ├── cloud.js  # 云端数据库 / 账号 / 存储封装
    ├── fx.js     # 动效组件（TechText / FolderFloat / SpringCheck / GradientASCII）
    └── app.js    # 主应用逻辑（登录、五大模块、文件夹导航）
```

## 部署到 GitHub Pages

1. 新建一个 repository（名称随意，如 `iic-union-hub`）
2. 把本目录全部文件上传到仓库根目录
3. Settings → Pages → Source 选 `main` 分支 / `(root)`，保存
4. 访问 `https://<用户名>.github.io/<仓库名>` 即会自动跳转到正式站

## 重要说明：云端登录

WorkBuddy 云端账号系统（邮箱验证码 / 密码登录）**只在自己的正式域名上生效**。
GitHub Pages 版本仅用于代码托管与公开展示——如需在 GitHub Pages 上直接登录而不跳转，
需要更换支持自定义域名的登录后端（如 Supabase / Firebase），并迁移全部账号数据。
