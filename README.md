# github-trending

GitHub AI 词根趋势工具。

## 项目逻辑流程图

```mermaid
flowchart LR
    A[读取配置<br/>.env / root terms / opencli 命令] --> B[遍历词根]
    B --> C[通过 opencli 搜索 GitHub 仓库]
    C --> D[按 created_at 过滤最近 30 天结果]
    D --> E{是否有新增仓库?}
    E -- 否 --> F[记录本次结果<br/>写入 JSON 报告]
    E -- 是 --> G[按 fullName 去重<br/>按 stars 排序]
    G --> H[写入 SQLite 基线 / 快照]
    H --> F
    F --> I{Feishu Webhook 是否启用?}
    I -- 否 --> J[结束]
    I -- 是 --> K[发送 Feishu 通知]
    K --> J
```

## 启动命令

### `npm run start -- init`

初始化默认配置文件：

- `.env.example`
- 运行目录所需的基础目录

### `npm run start -- run`

执行一次完整抓取并生成一份 JSON 报告。

- 默认命令
- 如果不显式传子命令，`npm run start` 也会等价于 `run`

### `npm run start -- watch`

持续运行模式。

- 启动后先执行一次
- 然后按 `WATCH_INTERVAL_MINUTES` 的间隔重复执行
- 默认间隔是 `1440` 分钟，也就是 24 小时

### `npm run daily`

每日定时模式。

- 启动后立即执行一次
- 然后从次日起每天早上 `10:00` 再执行一次
- 适合长期常驻运行

也可以显式使用 `npm run start -- daily`，效果相同。

### `npm run dev`

开发模式。

- 使用 `tsx watch src/cli.ts`
- 适合本地修改代码时自动重启 CLI

## 配置

- `config/root-terms.json`：词根列表
- `.env`：运行时配置
- `OPENCLI_COMMAND`：`opencli` 可执行文件名或路径，默认 `opencli`
- `OPENCLI_SEARCH_LIMIT`：每个词根最多保留的新增结果数，默认 `1000`
- `OPENCLI_SEARCH_DELAY_MS`：词根之间的延迟，默认 `2000`
- `WATCH_INTERVAL_MINUTES`：`watch` 模式的执行间隔，默认 `1440`
- `DATABASE_URL`：SQLite 数据库路径
- `OUTPUT_PATH`：输出目录的基准路径，实际报告会写成同目录下的 `YYYY-MM-DD-HH-mm-ss.json`
- `ROOT_TERMS_PATH`：词根配置文件路径
- `FEISHU_WEBHOOK_URL`：可选。配置后，每次写完 JSON 报告都会同步发送飞书消息

> 运行前请先确认 `opencli gh auth status` 可用，或者本机已经完成 GitHub 授权。

## 输出

- `output/YYYY-MM-DD-HH-mm-ss.json`
- 终端摘要
- 飞书机器人通知（如果配置了 `FEISHU_WEBHOOK_URL`）
- JSON 报告中包含本次抓到的新增仓库、总抓取数、基线种子词根和错误信息
