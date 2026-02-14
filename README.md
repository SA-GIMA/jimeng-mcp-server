# Jimeng MCP Server (即梦4.0 图像生成)

一个用于在 Cursor 中调用即梦 4.0 AI 图像生成 API 的 MCP 服务器。

## 功能

- **文生图**: 通过文字描述生成图像（中英文均可）
- **图像编辑**: 上传参考图 + 文字描述进行编辑
- **多图组合**: 最多输入 10 张图，生成最多 15 张关联图像
- **智能比例**: 模型自动判断最优宽高比
- **4K 支持**: 支持 1K ~ 4K 超高清输出

## 安装

### 常规安装（海外环境）

```bash
cd jimeng-video-mcp-server
npm install
npm run build
```

### 国内环境安装（解决 SSL 证书/网络问题）

如果在国内使用时遇到 SSL 证书错误、安装缓慢或连接超时问题，请使用以下命令：

```bash
cd jimeng-video-mcp-server
npm install --registry=https://registry.npmmirror.com --verbose --unsafe-perm --strict-ssl=false
npm run build
```

## 配置 Cursor

在 Cursor 的 MCP 设置中（Settings → MCP → Add new MCP server）添加：

```json
{
  "mcpServers": {
    "jimeng": {
      "command": "node",
      "args": ["/你的绝对路径/jimeng-mcp-server/dist/index.js"],
      "env": {
        "VOLC_ACCESS_KEY_ID": "你的AccessKeyID",
        "VOLC_SECRET_ACCESS_KEY": "你的SecretAccessKey",
        "NODE_TLS_REJECT_UNAUTHORIZED": "0"

      }
    }
  }
}
```

> ⚠️ 请将 `/你的绝对路径/` 替换为项目实际路径。

> ⚠️ 将路径替换为实际路径。`NODE_TLS_REJECT_UNAUTHORIZED` 仅在有代理/VPN 时需要。

## 排查问题

### "fetch failed" 错误

如果调用时报 `fetch failed`，请先运行诊断工具：

```bash
cd jimeng-mcp-server

# 运行连通性诊断（替换为你的密钥）
VOLC_ACCESS_KEY_ID=你的AK \
VOLC_SECRET_ACCESS_KEY=你的SK \
npm run test-connection
```

它会逐步测试 DNS 解析 → TCP 连接 → HTTPS 签名请求，并给出具体提示。

### 常见原因

| 症状 | 原因 | 解决方案 |
|------|------|---------|
| DNS 解析失败 | 不在中国大陆网络 | 使用中国大陆服务器或 VPN |
| TCP 超时 | 防火墙拦截 | 检查代理/防火墙设置 |
| HTTP 100014 | AccessKey 错误 | 检查 env 中的密钥 |
| HTTP 50411-50413 | 内容审核不过 | 正常现象，换个 prompt |
| HTTPS 连接失败 | Node.js 版本太低 | 升级到 Node.js ≥ 16 |

### 手动测试网络

```bash
# 测试 DNS
nslookup visual.volcengineapi.com

# 测试连通性
curl -v https://visual.volcengineapi.com/
```

## 提供的工具

### 1. `jimeng_generate_image`
提交图像生成任务，返回 task_id。

### 2. `jimeng_query_task`
根据 task_id 查询任务状态和结果。

### 3. `jimeng_generate_and_wait`
一站式工具：提交任务并自动轮询等待结果，直接返回图片 URL。**推荐使用此工具。**

## 使用示例

在 Cursor 中直接对话：

- "用即梦生成一只在月球上弹吉他的猫"
- "Generate a cyberpunk cityscape at sunset, 4K resolution"
- "帮我生成一张 16:9 的山水画"

## 参数说明

| 参数 | 说明 |
|------|------|
| `prompt` | 图像描述，中英文均可，最长 800 字符 |
| `image_urls` | 参考图 URL 数组（0-10 张） |
| `width` / `height` | 输出宽高（需成对使用） |
| `size` | 输出面积，默认 4194304（2K） |
| `scale` | 文本影响度 0-1，默认 0.5 |
| `force_single` | 强制单图输出，默认 false |

## 推荐分辨率

- **2K**: 2048×2048, 2304×1728 (4:3), 2560×1440 (16:9)
- **4K**: 4096×4096, 4694×3520 (4:3), 5404×3040 (16:9)
