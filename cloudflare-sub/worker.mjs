import template, { groupNames } from './template.mjs';

const headers = { 'Cache-Control': 'no-store, private', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };
const fail = (status) => new Response('Unavailable', { status, headers });

async function equalToken(a, b) {
  const encoder = new TextEncoder();
  const [left, right] = await Promise.all([a, b].map(s => crypto.subtle.digest('SHA-256', encoder.encode(s))));
  return new Uint8Array(left).reduce((diff, byte, i) => diff | (byte ^ new Uint8Array(right)[i]), 0) === 0;
}

function safeNodes(value) {
  const nodes = JSON.parse(value);
  if (!Array.isArray(nodes) || !nodes.length || nodes.length > 100) throw Error();
  const reserved = new Set([...groupNames, 'DIRECT', 'REJECT', 'PASS', 'GLOBAL']);
  for (const node of nodes) {
    if (!node || typeof node !== 'object' || Array.isArray(node) || typeof node.name !== 'string' || !node.name.trim() || node.name.length > 128 || reserved.has(node.name) || typeof node.type !== 'string' || typeof node.server !== 'string' || !Number.isInteger(node.port) || node.port < 1 || node.port > 65535) throw Error();
    reserved.add(node.name);
    const inspect = (v) => {
      if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) {
        if (/^(private[-_]?key|secret[-_]?key)$/i.test(k)) throw Error();
        inspect(x);
      }
    };
    inspect(node);
  }
  return nodes;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method !== 'GET' || url.pathname !== '/subscription') return fail(404);
    const tokens = url.searchParams.getAll('token');
    if (tokens.length !== 1 || [...url.searchParams.keys()].some(key => key !== 'token') || typeof env.SUBSCRIPTION_TOKEN !== 'string' || env.SUBSCRIPTION_TOKEN.length < 32 || !(await equalToken(tokens[0], env.SUBSCRIPTION_TOKEN))) return fail(403);
    try {
      const nodes = safeNodes(env.NODES_JSON);
      const yamlJson = value => JSON.stringify(value).replace(/[\u0085\u2028\u2029]/g, character => `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`);
      const names = nodes.map(node => yamlJson(node.name)).join('\n  - ');
      const body = template.replaceAll('__NODES_LIST__', () => names).replace('proxies: __NODES_CONFIG__', () => 'proxies: ' + yamlJson(nodes));
      return new Response(body, { headers: { ...headers, 'Content-Type': 'text/yaml; charset=utf-8', 'Content-Disposition': 'attachment; filename="MaterOnix.yaml"; filename*=UTF-8\'\'MaterOnix.yaml' } });
    } catch {
      return fail(503);
    }
  }
};
