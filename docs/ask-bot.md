# 站内问答机器人 · 部署说明

一个只回答「本站 + 《南行》」问题的问答挂件。前端已接好，**只差把云函数部署上去**。

## 组成

| 文件 | 作用 |
|---|---|
| `lib/ask-widget.js` | 右下角「问」按钮 + 对话框（已挂到 memory.html / story.html） |
| `supabase/functions/ask/index.ts` | Supabase Edge Function：检索 + 调模型 |
| `supabase/functions/ask/corpus.json` | 《南行》全文分块（82 段 / 1.8 万字） |

## 它怎么回答

```
问题 → 2-gram 重合度检索 corpus（取最相关 5 段）
     → 拼成【站内资料】+ 规则，交给模型
     → 回答 + 标注引用的段落
```

资料里没有的，它会直说「站里没写到这块」，不会编。当前语料只有《南行》全文；
班级故事/留言在 Supabase 表里若将来建好，可以在 `index.ts` 里加一段 runtime 拉取。

## 部署（3 步）

### 1. 装 CLI 并登录

```bash
npm i -g supabase
supabase login
supabase link --project-ref clgkifcfjesvgmsvexkm
```

### 2. 配密钥（服务端环境变量，不要放前端）

```bash
# 用 DeepSeek（国内快、便宜）
supabase secrets set DEEPSEEK_API_KEY=sk-你的key

# 或者用 OpenAI
supabase secrets set OPENAI_API_KEY=sk-你的key
# 可选：supabase secrets set ASK_MODEL=gpt-4o-mini
```

### 3. 部署（关掉 JWT 校验，让匿名访客也能用）

```bash
supabase functions deploy ask --no-verify-jwt
```

部署完地址是：

```
https://clgkifcfjesvgmsvexkm.supabase.co/functions/v1/ask
```

> 这个地址已经写在 `lib/ask-widget.js` 顶部的 `ASK_ENDPOINT` 里。
> 前端在页面加载时会先发一个 `OPTIONS` 探活：**函数没部署就不显示按钮**，所以不会出现"点了报错"。

## 本地调试

```bash
supabase functions serve ask --no-verify-jwt --env-file ./supabase/.env.local
# 然后临时把 ASK_ENDPOINT 指到 http://127.0.0.1:54321/functions/v1/ask
```

## 成本与防护

- 模型：`deepseek-chat` 一次问答约 ¥0.0005；`gpt-4o-mini` 约 ¥0.001
- 限流：函数内按 **IP + 日期** 计数，默认每人每天 40 次（`LIMIT` 常量）
- 输入截断：问题最长 300 字
- 只带 5 段上下文，单次 token 约 1500，跑不飞

## 想让它答得更准

`corpus.json` 是唯一的知识来源。以后补班级故事，两种做法：

1. 简单：把新内容按 260 字切块追加进 `corpus.json`，重新部署
2. 完整：在 `index.ts` 里查 Supabase 的 `story_entries` / `guestbook_messages`，和本地语料一起参与检索

## 不想装 CLI？用控制台粘贴版

`supabase/functions/ask/index.single.ts` 是把语料内联好的单文件版本，
可以直接复制到 Supabase 控制台 → Edge Functions → 新建 → 编辑区，保存即可。
（记得在 Secrets 里加 `DEEPSEEK_API_KEY`，并在函数设置里关掉 `Verify JWT`）
