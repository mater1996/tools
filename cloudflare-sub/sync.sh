#!/usr/bin/env bash
# 通用订阅工具：读 nodes.local.yaml -> 生成模板 -> 更新 Cloudflare Worker Secrets -> 部署 -> 自检
# 新增一台 VPS：在 nodes.local.yaml 追加一条节点后，直接运行本脚本。
set -euo pipefail
cd "$(dirname "$0")"

WORKER="${WORKER:-unified-subscription-test}"
NODES_FILE="${NODES_FILE:-nodes.local.yaml}"
NODES_JSON_FILE="$(mktemp -t nodes.XXXXXX.json)"

cleanup() { rm -f "$NODES_JSON_FILE"; }
trap cleanup EXIT

if [ ! -f "$NODES_FILE" ]; then
  echo "缺少 $NODES_FILE —— 请从 nodes.example.yaml 复制并填入真实值，然后 chmod 600。"
  exit 1
fi

echo "[1/5] 校验 nodes 与 token"
TOKEN="$(ruby -ryaml -e 'v=YAML.load_file(ARGV[0])["token"].to_s; abort("token 少于 32 字符") if v.length<32; print v' "$NODES_FILE")"
ruby -ryaml -rjson -e '
n=YAML.load_file(ARGV[0])["nodes"]
abort("nodes 为空或格式不对") unless n.is_a?(Array) && !n.empty?
File.write(ARGV[1], JSON.generate(n))
puts "  nodes = " + n.map{|x| x["name"]}.inspect
' "$NODES_FILE" "$NODES_JSON_FILE"

echo "[2/5] 生成模板 template.mjs"
ruby generate-template.rb

echo "[3/5] 写入 Worker Secrets（NODES_JSON / SUBSCRIPTION_TOKEN）"
cat "$NODES_JSON_FILE" | npx --no-install wrangler secret put NODES_JSON --name "$WORKER"
printf '%s' "$TOKEN" | npx --no-install wrangler secret put SUBSCRIPTION_TOKEN --name "$WORKER"

echo "[4/5] 部署 Worker"
npx --no-install wrangler deploy --config wrangler.toml

echo "[5/5] 自检（本机直连不通时请设置 HTTPS_PROXY 或到可直连环境执行）"
BASE="${BASE:-https://sub.materonix.top}"
PROXY_ARGS=()
if [ -n "${HTTPS_PROXY:-}" ]; then PROXY_ARGS=(--proxy "$HTTPS_PROXY"); elif [ -n "${https_proxy:-}" ]; then PROXY_ARGS=(--proxy "$https_proxy"); fi
curl -s -o /dev/null -w "  correct token: %{http_code}\n" --max-time 25 "${PROXY_ARGS[@]}" -A "Clash Verge" "$BASE/subscription?token=$TOKEN" || true
curl -s -o /dev/null -w "  wrong token  : %{http_code}\n" --max-time 25 "${PROXY_ARGS[@]}" -A "Clash Verge" "$BASE/subscription?token=wrong" || true

echo "完成。客户端刷新订阅即可看到最新节点。"
