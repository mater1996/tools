# RED / GREEN 验证记录

本地执行，未部署。命令从仓库根目录运行，输出节录不含节点凭据。

第一次 RED：`node --test cloudflare-sub/test/worker.test.mjs`

```text
Error [ERR_MODULE_NOT_FOUND]: Cannot find module '.../cloudflare-sub/worker.mjs'
ℹ tests 1
ℹ pass 0
ℹ fail 1
```

实现后 GREEN：相同命令。

```text
✔ only authorized subscription endpoint returns generated YAML
ℹ tests 1
ℹ pass 1
ℹ fail 0
```

新增对额外查询参数的检查后 RED：相同命令。

```text
✖ rejects ambiguous query parameters
AssertionError: 200 !== 403
ℹ tests 3
ℹ pass 2
ℹ fail 1
```

修正后 GREEN：相同命令。

```text
✔ only authorized subscription endpoint returns generated YAML
✔ rejects ambiguous query parameters
✔ rejects invalid secrets and unsafe node entries without exposing details
ℹ tests 3
ℹ pass 3
ℹ fail 0
```

Mihomo 和原模板对照测试 RED：`node --test cloudflare-sub/test/mihomo.test.mjs`，缺少审计脚本：

```text
✖ synthetic multi-node output preserves all rules and groups and passes mihomo offline
ruby: No such file or directory -- .../cloudflare-sub/test/audit.rb
ℹ tests 1
ℹ pass 0
ℹ fail 1
```

添加审计脚本后 GREEN；最终全套验证：`ruby cloudflare-sub/generate-template.rb && node --test cloudflare-sub/test/*.test.mjs`。

```text
generated sanitized template: 28 groups, 9732 rules, 28 references
synthetic generation: 450377 bytes, 8.43 ms (Node, not Worker CPU)
audit passed: 9732 rules, 28 groups, 28 replaced references, legacy credential fields absent
mihomo configuration test successful
ℹ tests 4
ℹ pass 4
ℹ fail 0
```

Mihomo：Clash Verge 自带 `Mihomo Meta v1.19.33 darwin arm64`，使用本地 Country.mmdb。此记录只证明离线合成配置解析；不证明真实节点连通性或线上资源限制。
