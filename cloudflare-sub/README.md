# 统一订阅 Worker（本地实现）

模板随 Worker 代码打包，不配置静态资源或 assets binding。只有 `GET /subscription?token=...` 且令牌正确才生成配置，其余路径不可读取订阅；响应禁止缓存，不返回 `subscription-userinfo`。默认 `allow-lan: false`，避免局域网无认证访问；Clash Verge 的实际运行设置可能覆盖订阅模板，需以客户端状态为准。不查询 VPS、供应商或 GitHub。节点直接由客户端连接，服务器私钥和 SSH 凭据留在 VPS。

`xray-sub-server/template.yaml` 的旧示例节点已改成不可路由的占位数据，保留旧服务使用的节点名和结构；它曾存在于 Git 历史中，本次没有改写历史。`template.mjs` 是从该模板生成的 Worker 内嵌副本：去除节点和外部控制器，保留 28 个策略组、9732 条规则及组中的原有其他配置；节点引用在运行时替换。规则来源与许可证尚未核实，公开发布前必须核实。

## Secret 约定

将以下两项分别通过 Cloudflare Workers Secrets 的交互方式提供；不要在命令行参数、终端输出、静态资源、Git、日志或聊天中放真实值：

- `SUBSCRIPTION_TOKEN`：至少 32 字符的高熵随机字符串。长度检查不能保证随机性；应通过安全随机生成并妥善保存。
- `NODES_JSON`：JSON 数组，每个元素为完整的 Mihomo 客户端代理对象，至少包含 `name`、`type`、`server`、整数 `port`，其余字段按协议填写（例如 VLESS Reality 的客户端 UUID、SNI、Reality 公钥和 short-id）。不得包含服务器私钥。名称必须唯一，不能与策略组或内置策略重名。具体协议字段、节点可用性和证书由 Mihomo 及端到端测试验证；Worker 仅做基本结构检查。Cloudflare 每项 Secret 的大小限制可能约束节点数量，应在部署前核实当前额度，超过时需设计分片，不能改为公开静态资源。

`.gitignore` 仅防止常见本地文件名误提交，不是秘密保险箱。建议把私有数据及其加密备份保存在仓库之外，限制文件权限；提交前检查暂存内容。token 位于 URL 查询参数，可能进入客户端、代理或 Cloudflare 边缘日志；请在实际环境核对所有相关日志及追踪设置，避免记录完整 URL，泄漏后轮换。配置显式关闭 Worker observability，但不能证明其他产品或上游日志不会记录。该文件不配置域名路由、静态资源或可公开访问的 workers.dev 地址。

## 本地重建与验证

需要 Node.js（含 Web Crypto）、Ruby/Psych 和本地 Mihomo 二进制及 Country.mmdb（避免 GEOIP 测试时下载）。测试只生成 `.invalid` 合成节点，临时文件放在 `$TMPDIR` 下并清理；不会发请求到旧订阅。默认寻找 Clash Verge 的应用及数据库，可通过 `MIHOMO_BIN` 和 `MIHOMO_COUNTRY_MMDB` 覆盖。

```sh
ruby cloudflare-sub/generate-template.rb
node --test cloudflare-sub/test/*.test.mjs
```

生成器只接受已脱敏的原模板，遇到不同的占位值会停止；调整模板后应审查生成结果并运行测试。测试覆盖鉴权、其他路径、错误配置、缓存与用量头、双节点、全部规则和策略组比对、旧节点字段检查及 Mihomo `-t`。时延数字仅为本机 Node 合成数据结果，不代表 Cloudflare CPU 用量。

本目录不包含部署动作。后续应先在独立测试地址进行线上授权、缓存、日志、资源限制及真实节点连通性测试，客户端验证后再切换正式域名；旧订阅清理须等端到端验证完成。不得因清理旧订阅而停止承载其他入口的共享隧道。

## 作为通用工具使用：新增一台 VPS

本目录就是可复用的通用工具：节点清单集中在 `nodes.local.yaml`，一条命令完成「生成模板 → 更新 Cloudflare Worker Secrets → 部署 → 自检」。

1. `cp nodes.example.yaml nodes.local.yaml && chmod 600 nodes.local.yaml`，填入 `token` 和每台节点的真实值（uuid / reality 公钥 / short-id 等）。
2. 在 `nodes` 列表里**追加一条**（照抄一段，改 `name` / `server` / `port` 等）。
3. 运行 `./sync.sh`（可用 `WORKER=` 指定 Worker 名；`HTTPS_PROXY=` 指定代理跑自检）。
4. 客户端刷新订阅即出现新节点。

要点：
- `nodes.local.yaml`、`template.mjs`、`nodes.json` 均在 `.gitignore`，不入库；**真实节点凭据只留本地**，通过 `wrangler secret put` 注入 Cloudflare Secrets。
- 模板源是同仓库的 `../xray-sub-server/template.yaml`，`generate-template.rb` 生成 `template.mjs`（构建产物，不提交）。
- 订阅由 Cloudflare Worker 提供，**现有 VPS 无需随节点变更而改动**；新增 VPS 只需在其上装好 xray 后把节点信息追加进来。
