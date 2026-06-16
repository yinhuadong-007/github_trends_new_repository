# github-trending

GitHub AI 词根星数趋势榜。

## 流程图

```mermaid
flowchart TD
    A[读取配置<br/>root terms / scoring / .env] --> B[通过 opencli 搜索 GitHub 仓库]
    B --> C[遍历每个词根的分页结果]
    C --> D[提取仓库字段<br/>url / stargazers_count / description / created_at]
    D --> E{created_at 是否在 30 天内}
    E -- 否 --> F[丢弃该仓库]
    E -- 是 --> G[按仓库 URL 去重]
    G --> H[写入 SQLite 每日快照]
    H --> I{是否已有前一天数据}
    I -- 否 --> J[仅建档，不参与排名]
    I -- 是 --> K[计算 delta 和 growth rate]
    K --> L[按权重计算最终分数]
    L --> M[生成全局 Top20]
    M --> N[输出终端摘要]
    M --> O[导出 JSON 文件]
    M --> P[发送飞书 Webhook]
```

## 运行

```bash
npm install
npm run start -- init
npm run start -- run
```

## 配置

- `config/root-terms.json`：词根列表
- `config/scoring.json`：分数权重
- `.env`：运行时配置
- `OPENCLI_COMMAND`：`opencli` 可执行文件名或路径，默认 `opencli`
- `OPENCLI_SEARCH_LIMIT`：每个词根最多抓取的结果数，默认 `1000`
- `OPENCLI_SEARCH_DELAY_MS`：词根之间的延迟，默认 `2000`
- `FEISHU_WEBHOOK_URL`：飞书机器人 Webhook

> 运行前请先确认 `opencli gh auth status` 可用，或者本机已经完成 GitHub 授权。

## 输出

- `output/latest.json`
- 终端摘要
- 飞书机器人通知（可选）
