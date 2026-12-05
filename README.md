# Lemon 柠檬 ACG 网站导航站

一个 ACG 网站导航与交流项目，支持分类浏览、搜索、收藏、站点评分和评论、话题讨论、个人资料与头像管理。

项目采用渐进式维护。此次更新后端头像存储及评论逻辑，保留原有页面、样式和交互。

## 技术与结构

- 前端：多页面 HTML / CSS / JavaScript；首页、站点和话题页使用 Vue 2.7.16，登录页使用原生 JavaScript。Vue 和 Axios 1.7.7 通过 CDN 加载，无构建步骤。
- 后端：Node.js、Express 4、MySQL 8；JWT 认证、bcrypt 密码哈希、Multer 头像上传。
- 测试：Node.js 内置测试工具，无额外测试依赖。

```text
frontend/
  index.html / main.js       首页、分类搜索、收藏和个人资料
  login.html / login.js      登录与注册
  site.html / site.js        站点详情、评分与评论
  topics.html / topics.js    话题列表、详情与回复
  shared.js                 登录存储、主题、401 处理、日期与评论树工具
  styles.css / ind.css       原有样式
  src/uploads/              编号图片及旧版上传文件（继续按原地址提供）
backend/
  src/server.js             API 与前端静态文件服务入口
  src/db.js                 数据库初始化与连接池
  src/middleware/auth.js    登录与管理员权限检查
  src/routes/               auth、sites、topics、users 接口
  sql/schema.sql            7 张业务表，含新版头像表 user_avatars
  test/integration.mjs      独立数据库上的 HTTP 集成测试
  sql/seed.sql              站点初始数据
  .env.example              本地配置示例
tests/                     前端行为回归测试
```

Git 仓库根目录是原项目中的「源代码」文件夹；外层答辩 PPT 和网站图片不属于此仓库。

## 本地运行

建议 Node.js 22 或更新版本、npm，以及可连接的 MySQL 8。本轮实际验证环境为 Node.js 25.0.0、MySQL 8.4。

1. 在仓库根目录安装后端依赖：

   ```sh
   npm ci --prefix backend
   ```

2. 首次配置时复制示例，然后修改 `backend/.env`。已有 `.env` 时直接检查配置，不要覆盖：

   ```sh
   cp backend/.env.example backend/.env
   ```

   填写 MySQL 地址、端口、账户、密码、数据库名和 JWT 密钥。可以用下面的命令生成随机密钥：

   ```sh
   node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
   ```

3. 启动 MySQL，再启动网站：

   ```sh
   npm start
   ```

4. 打开 <http://localhost:5173>。API 健康检查地址为 <http://localhost:5173/api/health>。

`npm run dev` 与 `npm start` 当前行为相同，均不包含热重载。也可以进入 `backend` 执行 `npm start`。端口由 `PORT` 配置；示例配置使用 `HOST=127.0.0.1`，需要局域网访问时可设置为 `0.0.0.0`。

服务启动时会创建数据库（如不存在），执行 `schema.sql`，并在 `sites` 表为空时导入站点种子数据。因此数据库账户需具备相应建库、建表和读写权限。现有数据表不会因重启而被清空；`CREATE TABLE IF NOT EXISTS` 也不会自动迁移旧表结构。仓库包含表结构和站点种子，不包含现有 MySQL 用户数据的导出。

Vue 和 Axios 需要浏览器能访问 jsDelivr。此项目需要 Node.js 服务与 MySQL，不能仅通过 GitHub Pages 运行完整功能。

## 检查与回归

在仓库根目录执行：

```sh
npm test
```

测试从实际 HTML 中按顺序加载本地脚本，在模拟浏览器存储、Vue 和 Axios 的环境中检查：登录存储的持久/临时切换、退出登录、401 跳转、主题切换、日期格式、评论树查找/删除、登录表单错误与注册行为。该测试不连接数据库，也不替代真实浏览器和后端集成检查。

要在原始代码上复跑原有的 28 项兼容性测试，可使用保留的 Git 标签（macOS/Linux）；新增的边界测试针对修复后的行为：

```sh
LEMON_SOURCE_REF=baseline-v0.1.0 node --test tests/frontend.test.mjs
```

该命令需要本地存在完整基线提交及标签；普通 `npm test` 不依赖 Git 历史。

要验证后端，先用独立的本地测试库启动服务，再运行 `LEMON_TEST_URL=http://127.0.0.1:<测试端口> node backend/test/integration.mjs`（替换端口）。脚本创建测试账号及讨论数据。可选回滚测试要求该服务使用本地 MySQL 8 的 `lemon_qa` 数据库，并设置 `LEMON_QA_MYSQL_PORT`、`LEMON_QA_MYSQL_USER`、`LEMON_QA_MYSQL_PASSWORD`；测试临时添加并移除一个仅约束本次账号的 CHECK，需要 ALTER 权限。

## 头像升级与回退

首次启动新版前，备份原数据库、配置和旧上传目录。启动时自动创建 `user_avatars`，无需移动旧图片。新上传由 Multer 2 接收、Sharp 解码重编码；SVG 转为 PNG，GIF/WebP 支持动画。新头像内容与资料地址在同一数据库事务中更新。

`backup/pre-backend-hardening-20261119` 是修改前的代码标签，不含数据库、本地配置或未纳入 Git 的图片。旧代码可以读取旧图片，但无法提供新版 `/api/auth/avatars/` 地址。若升级后已有上传，完整还原升级前状态需在停写后同时恢复对应数据备份；若要保留升级后的数据，须先另存数据、迁移新版头像及地址，再切换代码和依赖。

## 维护约定与版本管理

- 每次修改同步更新 [开发记录](开发记录.md)，记录目的、涉及文件、验证结果、版本定位和后续事项；历史详细验证见 [VALIDATION.md](VALIDATION.md)。
- `baseline-v0.1.0` 保存重构前原始代码。`main` 保存当前维护版本。
- 可用 `git diff baseline-v0.1.0 -- frontend` 查看本轮逻辑变化。
- 需要单独查看原版时，先确认当前工作已提交，再执行 `git switch --detach baseline-v0.1.0`；返回当前版本执行 `git switch main`。
- 新修改使用独立分支、小步提交；代码修改提交前运行 `npm test` 并检查差异，纯文档修改检查内容、链接及差异即可。
- `.env`、依赖、系统文件和按当前规则生成的头像文件由 `.gitignore` 排除；原有编号图片仍受版本管理。
- `shared.js` 必须先于各页面脚本加载。登录页保留原有图标处理和更严格的表单数据校验，话题页保留 `login.html#login` 的失效跳转。
- 切换后端版本后，使用该版本的锁文件执行 `npm ci --prefix backend`，再重启服务。
