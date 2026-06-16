# github-trending

GitHub AI 词根星数趋势榜。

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
- `OPENCLI_COMMAND`：opencli 可执行文件名或路径，默认 `opencli`
- `OPENCLI_SEARCH_LIMIT`：每个词根最多抓取的结果数，默认 `1000`
- `OPENCLI_SEARCH_DELAY_MS`：词根之间的延迟，默认 `2000`
- `FEISHU_WEBHOOK_URL`：飞书机器人 Webhook

> 运行前请先确保 `opencli gh auth status` 可用，或者本机已经完成 GitHub CLI 授权。

## 输出

- `output/latest.json`
- 终端摘要
- 飞书机器人通知（可选）
