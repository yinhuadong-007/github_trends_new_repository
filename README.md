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

## 输出

- `output/latest.json`
- 终端摘要
- 飞书机器人通知（可选）
