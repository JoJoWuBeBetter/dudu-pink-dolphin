import { access, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const DEFAULT_BASE_URL = 'https://aihubmix.com/gemini';
const DEFAULT_MODEL = 'gemini-nano-banana-2.1';
const DEFAULT_ASPECT = '3:4';
const DEFAULT_SIZE = '1K';
const ALLOWED_SIZES = new Set(['0.5K', '1K', '2K', '4K']);
const ALLOWED_ASPECTS = new Set(['1:1', '2:3', '3:2', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9']);
const MIME_BY_EXT = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};
const EXT_BY_MIME = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
};

const requireThat = (condition, message) => { if (!condition) throw new Error(message); };
const exists = async file => access(file).then(() => true, () => false);

export function parseDotEnv(content) {
  const vars = {};
  for (const rawLine of content.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (key) vars[key] = value;
  }
  return vars;
}

export async function loadLocalEnv(startDirs = [process.cwd(), dirname(fileURLToPath(import.meta.url))]) {
  const seen = new Set();
  for (const start of startDirs) {
    let dir = resolve(start);
    for (let depth = 0; depth < 6; depth++) {
      if (!seen.has(dir)) {
        seen.add(dir);
        const envPath = join(dir, '.env');
        if (await exists(envPath)) {
          const parsed = parseDotEnv(await readFile(envPath, 'utf8'));
          return { envPath, vars: parsed };
        }
      }
      const parent = dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  }
  return { envPath: null, vars: {} };
}

export function resolveRuntimeConfig(fileEnv = {}, processEnv = process.env) {
  const pick = key => (processEnv[key]?.trim() || fileEnv[key]?.trim() || '');
  const apiKey = pick('AIHUBMIX_API_KEY') || pick('GEMINI_API_KEY');
  const baseUrl = (pick('AIHUBMIX_GEMINI_BASE_URL') || DEFAULT_BASE_URL).replace(/\/+$/, '');
  const model = pick('AIHUBMIX_IMAGE_MODEL') || DEFAULT_MODEL;
  return { apiKey, baseUrl, model };
}

export function safeError(error, secrets = []) {
  let message = String(error?.message ?? error);
  for (const secret of secrets) {
    if (secret && secret.length >= 6) {
      message = message.split(secret).join('[KEY 已隐藏]');
    }
  }
  return message.slice(0, 2000);
}

export async function buildRequestPayload({ prompt, refs = [], aspectRatio = DEFAULT_ASPECT, imageSize = DEFAULT_SIZE }) {
  requireThat(typeof prompt === 'string' && prompt.trim().length > 0, 'prompt 不能为空');
  requireThat(ALLOWED_ASPECTS.has(aspectRatio), `不支持的 aspectRatio：${aspectRatio}`);
  requireThat(ALLOWED_SIZES.has(imageSize), `不支持的 imageSize：${imageSize}`);

  const parts = [];
  for (const refPath of refs) {
    const abs = resolve(refPath);
    const st = await stat(abs);
    requireThat(st.isFile(), `参考图不存在：${abs}`);
    const ext = extname(abs).toLowerCase();
    const mime = MIME_BY_EXT[ext];
    requireThat(Boolean(mime), `参考图仅支持 PNG/JPEG/WebP：${abs}`);
    const data = (await readFile(abs)).toString('base64');
    parts.push({ inline_data: { mime_type: mime, data } });
  }
  parts.push({ text: prompt.trim() });

  return {
    contents: [{ role: 'user', parts }],
    generationConfig: {
      responseModalities: ['TEXT', 'IMAGE'],
      imageConfig: { aspectRatio, imageSize },
    },
  };
}

export function extractGeneratedImage(responseJson) {
  const candidates = responseJson?.candidates;
  requireThat(Array.isArray(candidates) && candidates.length > 0, '接口未返回任何候选结果');
  const parts = candidates[0]?.content?.parts ?? [];
  const textNotes = [];
  let imagePart = null;
  for (const part of parts) {
    if (typeof part.text === 'string' && part.text.trim()) textNotes.push(part.text.trim());
    const inline = part.inlineData ?? part.inline_data;
    if (inline?.data && !imagePart) {
      imagePart = {
        mimeType: inline.mimeType ?? inline.mime_type ?? 'image/png',
        data: inline.data,
      };
    }
  }
  requireThat(Boolean(imagePart), `接口未返回图像数据${textNotes.length ? `（模型文字回复：${textNotes.join(' / ').slice(0, 300)}）` : ''}`);
  return { ...imagePart, textNotes };
}

export async function generateImage({
  prompt,
  refs = [],
  outputPath,
  aspectRatio = DEFAULT_ASPECT,
  imageSize = DEFAULT_SIZE,
  model,
  baseUrl,
  apiKey,
}) {
  const localEnv = await loadLocalEnv();
  const runtime = resolveRuntimeConfig(localEnv.vars);
  const effectiveKey = apiKey ?? runtime.apiKey;
  const effectiveBaseUrl = (baseUrl ?? runtime.baseUrl).replace(/\/+$/, '');
  const effectiveModel = model ?? runtime.model;

  requireThat(Boolean(effectiveKey), '缺少 AIHUBMIX_API_KEY：请在仓库根目录 .env 或本机环境变量中配置，勿发在聊天中');
  requireThat(Boolean(outputPath), '必须指定输出文件路径 --out');

  const payload = await buildRequestPayload({ prompt, refs, aspectRatio, imageSize });
  const endpoint = `${effectiveBaseUrl}/v1beta/models/${encodeURIComponent(effectiveModel)}:generateContent`;

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': effectiveKey,
        Authorization: `Bearer ${effectiveKey}`,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(180_000),
    });

    const rawText = await response.text();
    let json;
    try {
      json = JSON.parse(rawText);
    } catch {
      requireThat(false, `AIHubMix HTTP ${response.status}（非 JSON 响应）：${rawText.slice(0, 400)}`);
    }
    requireThat(
      response.ok,
      `AIHubMix HTTP ${response.status}：${json?.error?.message ?? json?.message ?? rawText.slice(0, 400)}`,
    );

    const extracted = extractGeneratedImage(json);
    const trueExt = EXT_BY_MIME[extracted.mimeType] ?? '.png';
    const resolvedOut = resolve(outputPath);
    const requestedExt = extname(resolvedOut).toLowerCase();
    // 严格保留真实扩展名，避免格式与扩展名不符
    const finalPath = requestedExt && requestedExt !== trueExt && !(requestedExt === '.jpeg' && trueExt === '.jpg')
      ? `${resolvedOut.slice(0, -requestedExt.length)}${trueExt}`
      : (requestedExt ? resolvedOut : `${resolvedOut}${trueExt}`);

    await mkdir(dirname(finalPath), { recursive: true });
    const buf = Buffer.from(extracted.data, 'base64');
    requireThat(buf.length > 0, '解码后的图像数据为空');
    await writeFile(finalPath, buf);

    return {
      output_path: finalPath,
      mime_type: extracted.mimeType,
      bytes: buf.length,
      model: effectiveModel,
      aspect_ratio: aspectRatio,
      image_size: imageSize,
      ref_count: refs.length,
      usage: json.usageMetadata ?? null,
      notes: extracted.textNotes,
    };
  } catch (error) {
    throw new Error(safeError(error, [effectiveKey]));
  }
}

function parseCliArgs(argv) {
  const args = { refs: [], aspectRatio: DEFAULT_ASPECT, imageSize: DEFAULT_SIZE };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === '--check-env') args.checkEnv = true;
    else if (token === '--out') args.outputPath = argv[++i];
    else if (token === '--prompt') args.prompt = argv[++i];
    else if (token === '--prompt-file') args.promptFile = argv[++i];
    else if (token === '--ref') args.refs.push(argv[++i]);
    else if (token === '--aspect') args.aspectRatio = argv[++i];
    else if (token === '--size') args.imageSize = argv[++i];
    else if (token === '--model') args.model = argv[++i];
    else if (token === '--base-url') args.baseUrl = argv[++i];
    else throw new Error(`未知参数：${token}`);
  }
  return args;
}

async function main() {
  const args = parseCliArgs(process.argv.slice(2));
  if (args.checkEnv) {
    const localEnv = await loadLocalEnv();
    const runtime = resolveRuntimeConfig(localEnv.vars);
    console.log(JSON.stringify({
      has_api_key: Boolean(runtime.apiKey),
      dotenv_found: Boolean(localEnv.envPath),
      base_url: runtime.baseUrl,
      default_model: runtime.model,
    }, null, 2));
    return;
  }

  let prompt = args.prompt ?? '';
  if (args.promptFile) {
    prompt = (await readFile(resolve(args.promptFile), 'utf8')).replace(/^\uFEFF/, '');
  }
  const result = await generateImage({
    prompt,
    refs: args.refs,
    outputPath: args.outputPath,
    aspectRatio: args.aspectRatio,
    imageSize: args.imageSize,
    model: args.model,
    baseUrl: args.baseUrl,
  });
  console.log(JSON.stringify(result, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
