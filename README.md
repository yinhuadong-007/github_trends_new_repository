# github-trending

GitHub AI 词根星数趋势工具。

## 流程图

```mermaid
flowchart TD
    A[读取配置<br/>root terms / .env] --> B[通过 opencli 搜索 GitHub 仓库]
    B --> C[每个词根只抓 1 页<br/>每页 20 条]
    C --> D[提取仓库字段<br/>url / stargazers_count / description / created_at]
    D --> E{是否在 30 天内且未见过}
    E -- 否 --> F[丢弃该仓库]
    E -- 是 --> G[按词根写入 SQLite 基线]
    G --> H{首次出现该词根?}
    H -- 是 --> I[只更新基线，不输出仓库]
    H -- 否 --> J[把新增仓库加入本次增量]
    I --> K[按日期+时间写 JSON 报告]
    J --> K[按日期+时间写 JSON 报告]
```

## 运行

```bash
npm install
npm run start -- init
npm run start -- run
```

## 配置

- `config/root-terms.json`：词根列表
- `.env`：运行时配置
- `OPENCLI_COMMAND`：`opencli` 可执行文件名或路径，默认 `opencli`
- `OPENCLI_SEARCH_LIMIT`：每个词根最多保留的新增结果数，默认 `1000`
- `OPENCLI_SEARCH_DELAY_MS`：词根之间的延迟，默认 `2000`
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
