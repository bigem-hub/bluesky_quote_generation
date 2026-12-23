const crypto = require("crypto");
const { isRequestAuthenticated } = require("./_lib");

/**
 * Bluesky Queue endpoint (additive).
 *
 * Queue items live as individual JSON files in `post_queue/<id>.json` and any
 * visual media in `queue_media/<id>.<ext>` in the GitHub repo, committed via
 * the GitHub Git Data API. The existing scheduled workflow (post.yml ->
 * scripts/post_due.py -> main.py -> posters/bluesky.py) picks up due queue
 * items before generating a fresh automatic quote, so there is only ONE queue
 * and ONE posting mechanism. No database schema changes are required.
 */

const REPO = process.env.GITHUB_REPO || "bigem-hub/bluesky_quote_generation";
const BRANCH = "main";
const QUEUE_DIR = "post_queue";
const MEDIA_DIR = "queue_media";
const MAX_TEXT_LENGTH = 300;
const MAX_ALT_LENGTH = 1000;
const MAX_IMAGE_BYTES = 950000; // matches posters/bluesky.py BLUESKY_MAX_IMAGE_BYTES
const ALLOWED_IMAGE_MIMES = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
const SOURCE_LABELS = {
  create: "Create",
  "ai-studio": "AI Studio",
  chat: "AI Studio",
  designer: "Designer Studio",
};
const ACTIVE_STATUSES = new Set(["pending", "scheduled", "posting"]);

/* ------------------------------ Helpers ------------------------------ */

function getTokens() {
  const candidates = [
    (process.env.GITHUB_CONTENT_TOKEN || "").trim(),
    (process.env.GITHUB_TOKEN || "").trim(),
    (process.env.GITHUB_ACTION_TOKEN || "").trim(),
  ].filter(Boolean);
  return Array.from(new Set(candidates));
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function makeError(message, status) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function rawMediaUrl(path) {
  return `https://raw.githubusercontent.com/${REPO}/${BRANCH}/${path}`;
}

function normalizeItem(raw) {
  if (!raw || typeof raw !== "object" || !raw.id) return null;
  const item = Object.assign({}, raw);
  item.kind = item.kind === "image" ? "image" : "text";
  item.text = String(item.text || "");
  item.alt = String(item.alt || "");
  item.source = String(item.source || "create");
  item.sourceLabel = item.sourceLabel || SOURCE_LABELS[item.source] || "Create";
  item.status = String(item.status || "pending");
  item.createdAt = item.createdAt || new Date().toISOString();
  item.updatedAt = item.updatedAt || item.createdAt;
  item.scheduledAt = item.scheduledAt || null;
  item.publishedAt = item.publishedAt || null;
  item.uri = item.uri || "";
  item.error = item.error || "";
  if (item.kind === "image" && item.media && item.media.path) {
    item.media = Object.assign({}, item.media, { url: rawMediaUrl(item.media.path) });
  } else if (item.kind === "image") {
    item.media = null;
  }
  return item;
}

function normalizeForDedupe(text) {
  return String(text || "").toLowerCase().replace(/\s+/g, " ").trim();
}

function computeDedupeKey(kind, text, mediaSha) {
  return crypto
    .createHash("sha256")
    .update([kind, normalizeForDedupe(text), mediaSha || ""].join("|"))
    .digest("hex");
}

function itemDedupeKey(item) {
  if (item.dedupeKey) return String(item.dedupeKey);
  const mediaSha = item.kind === "image" && item.media ? item.media.sha256 || "" : "";
  return computeDedupeKey(item.kind, item.text, mediaSha);
}

function sanitizeId(value) {
  const id = String(value || "").trim();
  return /^[A-Za-z0-9_-]{4,80}$/.test(id) ? id : "";
}

function newId() {
  return "q_" + Date.now().toString(36) + "_" + crypto.randomBytes(5).toString("hex");
}

function normalizeScheduledAt(value) {
  if (value === null || value === undefined || value === "") return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw makeError("Invalid scheduled time.", 400);
  return date.toISOString();
}

function normalizeText(value, { required, max }) {
  let text = String(value == null ? "" : value);
  text = text.replace(/\r\n/g, "\n").trim();
  if (required && !text) throw makeError("Post text cannot be empty.", 400);
  if (text.length > max) {
    throw makeError(`Text is too long (${text.length}/${max} characters).`, 400);
  }
  return text;
}

function normalizeAlt(value) {
  return String(value == null ? "" : value).replace(/\s+/g, " ").trim().slice(0, MAX_ALT_LENGTH);
}

function normalizeSource(value) {
  const raw = String(value || "").trim().toLowerCase();
  if (SOURCE_LABELS[raw]) return raw === "chat" ? "ai-studio" : raw;
  return "create";
}

function decodeImage(media) {
  if (!media || typeof media !== "object") throw makeError("Missing image data.", 400);
  let mime = String(media.mime || "").trim().toLowerCase();
  let base64 = "";
  const dataUrl = String(media.dataUrl || "").trim();
  if (dataUrl) {
    const match = dataUrl.match(/^data:(image\/[a-z0-9.+-]+);base64,([\s\S]+)$/i);
    if (!match) throw makeError("Invalid image data URL.", 400);
    mime = match[1].toLowerCase();
    base64 = match[2];
  } else {
    base64 = String(media.base64 || "").trim();
  }
  if (mime === "image/jpg") mime = "image/jpeg";
  const ext = ALLOWED_IMAGE_MIMES[mime];
  if (!ext) {
    throw makeError("Unsupported image format. Use JPEG, PNG or WebP.", 400);
  }
  if (!base64) throw makeError("Missing image data.", 400);
  if (base64.length > Math.ceil((MAX_IMAGE_BYTES * 4) / 3) + 64) {
    throw makeError("Image is too large for Bluesky (max 950 KB).", 413);
  }
  base64 = base64.replace(/\s+/g, "");
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
    throw makeError("Invalid image encoding.", 400);
  }
  const bytes = Buffer.from(base64, "base64");
  if (!bytes.length) throw makeError("Image is empty.", 400);
  if (bytes.length > MAX_IMAGE_BYTES) {
    throw makeError("Image is too large for Bluesky (max 950 KB).", 413);
  }

  // Validate magic bytes match the declared type so only real images get stored.
  const isJpeg = bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const isPng =
    bytes.length > 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a;
  const isWebp =
    bytes.length > 12 &&
    bytes.slice(0, 4).toString("ascii") === "RIFF" &&
    bytes.slice(8, 12).toString("ascii") === "WEBP";
  const valid =
    (mime === "image/jpeg" && isJpeg) ||
    (mime === "image/png" && isPng) ||
    (mime === "image/webp" && isWebp);
  if (!valid) throw makeError("Image file does not match its format.", 400);

  const sha256 = crypto.createHash("sha256").update(bytes).digest("hex");
  const width = Number(media.width);
  const height = Number(media.height);
  return {
    bytes,
    mime,
    ext,
    sha256,
    width: Number.isFinite(width) && width > 0 ? Math.round(width) : null,
    height: Number.isFinite(height) && height > 0 ? Math.round(height) : null,
  };
}

/* ------------------------------ GitHub API ------------------------------ */

async function ghRequest(token, method, apiPath, body, { allow404 = false } = {}) {
  const res = await fetch(`https://api.github.com${apiPath}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json",
      "User-Agent": "lemoquote-queue/1.0",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const raw = await res.text();
  let data = null;
  if (raw) {
    try {
      data = JSON.parse(raw);
    } catch (_) {
      data = null;
    }
  }
  if (allow404 && res.status === 404) return { status: 404, data: null };
  if (!res.ok) {
    const detail =
      (data && data.message) ||
      (res.status === 403 ? "GitHub rate limit or permission denied." : raw.slice(0, 160));
    const err = makeError(`GitHub API HTTP ${res.status}: ${detail}`, res.status);
    err.github = true;
    if (res.status === 403 && /rate limit/i.test(String(data && data.message))) err.rateLimited = true;
    throw err;
  }
  return { status: res.status, data };
}

async function withTokens(fn) {
  const tokens = getTokens();
  if (!tokens.length) {
    throw makeError(
      "Set GITHUB_CONTENT_TOKEN (or GITHUB_TOKEN) with repository contents write access to use the Bluesky Queue.",
      503
    );
  }
  const errors = [];
  for (const token of tokens) {
    try {
      return await fn(token);
    } catch (err) {
      errors.push(err.message || String(err));
      const status = err && err.status;
      if (err && err.github && (status === 401 || status === 403 || status === 404)) continue;
      throw err;
    }
  }
  throw makeError(errors.join(" | ") || "GitHub request failed.", 502);
}

async function getHead(token) {
  const { data } = await ghRequest(token, "GET", `/repos/${REPO}/commits/${BRANCH}`);
  return { commitSha: data.sha, treeSha: data.commit.tree.sha };
}

async function getFile(token, ref, path) {
  const { status, data } = await ghRequest(
    token,
    "GET",
    `/repos/${REPO}/contents/${path}?ref=${encodeURIComponent(ref)}`,
    undefined,
    { allow404: true }
  );
  if (status === 404 || !data || Array.isArray(data)) return null;
  return {
    sha: data.sha,
    path: data.path,
    content: Buffer.from(String(data.content || "").replace(/\s+/g, ""), "base64").toString("utf8"),
  };
}

async function listQueueItems(token, ref) {
  const { status, data } = await ghRequest(
    token,
    "GET",
    `/repos/${REPO}/contents/${QUEUE_DIR}?ref=${encodeURIComponent(ref)}`,
    undefined,
    { allow404: true }
  );
  if (status === 404 || !Array.isArray(data)) return [];
  const files = data.filter((entry) => entry && entry.type === "file" && /\.json$/i.test(entry.name));
  const items = await Promise.all(
    files.map(async (entry) => {
      try {
        const file = await getFile(token, ref, `${QUEUE_DIR}/${entry.name}`);
        if (!file) return null;
        return normalizeItem(JSON.parse(file.content));
      } catch (_) {
        return null;
      }
    })
  );
  return items.filter(Boolean);
}

async function createCommit(token, head, files, message) {
  const tree = [];
  for (const [path, value] of Object.entries(files)) {
    if (value === null) {
      tree.push({ path, mode: "100644", type: "blob", sha: null });
      continue;
    }
    const blob = await ghRequest(token, "POST", `/repos/${REPO}/git/blobs`, {
      content: value,
      encoding: "base64",
    });
    tree.push({ path, mode: "100644", type: "blob", sha: blob.data.sha });
  }
  const treeRes = await ghRequest(token, "POST", `/repos/${REPO}/git/trees`, {
    base_tree: head.treeSha,
    tree,
  });
  const commitRes = await ghRequest(token, "POST", `/repos/${REPO}/git/commits`, {
    message,
    tree: treeRes.data.sha,
    parents: [head.commitSha],
  });
  await ghRequest(token, "PATCH", `/repos/${REPO}/git/refs/heads/${BRANCH}`, {
    sha: commitRes.data.sha,
    force: false,
  });
  return commitRes.data.sha;
}

/**
 * Run `build(head)` against the latest main head and commit the returned files.
 * Retries when another commit (queue add, workflow commit, etc.) moved main.
 * `build` is called again on retry so duplicate checks see fresh state.
 */
async function commitWithRetry(token, build, message) {
  let lastErr = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    const head = await getHead(token);
    const plan = await build(head);
    if (!plan || !plan.files || !Object.keys(plan.files).length) {
      return plan;
    }
    try {
      await createCommit(token, head, plan.files, message);
      return plan;
    } catch (err) {
      lastErr = err;
      const status = err && err.status;
      if (status === 422 || status === 409) {
        // Ref moved (422) or another commit landed first (409) — retry.
        await sleep(180 * (attempt + 1));
        continue;
      }
      throw err;
    }
  }
  throw lastErr || makeError("Could not update the queue after several attempts. Try again.", 502);
}

/* ------------------------------ Actions ------------------------------ */

async function handleAdd(body) {
  const input = body && body.item && typeof body.item === "object" ? body.item : body;
  const kind = input.kind === "image" ? "image" : "text";
  const source = normalizeSource(input.source);
  const scheduledAt = normalizeScheduledAt(input.scheduledAt);
  const alt = normalizeAlt(input.alt);
  let text;
  let image = null;

  if (kind === "text") {
    text = normalizeText(input.text, { required: true, max: MAX_TEXT_LENGTH });
  } else {
    text = normalizeText(input.text, { required: false, max: MAX_TEXT_LENGTH });
    image = decodeImage(input.media);
  }

  const dedupeKey = computeDedupeKey(kind, text, image ? image.sha256 : "");
  const now = new Date().toISOString();

  return withTokens((token) =>
    commitWithRetry(
      token,
      async (head) => {
        const existing = await listQueueItems(token, head.commitSha);
        const duplicate = existing.find(
          (item) => ACTIVE_STATUSES.has(item.status) && itemDedupeKey(item) === dedupeKey
        );
        if (duplicate) {
          return { duplicate: true, item: duplicate, files: {} };
        }

        const id = newId();
        const files = {};
        const item = {
          id,
          kind,
          text,
          alt,
          source,
          sourceLabel: SOURCE_LABELS[source] || "Create",
          scheduledAt,
          status: scheduledAt ? "scheduled" : "pending",
          createdAt: now,
          updatedAt: now,
          publishedAt: null,
          uri: "",
          error: "",
          attempts: 0,
          dedupeKey,
          media: null,
        };
        if (image) {
          const mediaPath = `${MEDIA_DIR}/${id}.${image.ext}`;
          item.media = {
            path: mediaPath,
            mime: image.mime,
            size: image.bytes.length,
            sha256: image.sha256,
            width: image.width,
            height: image.height,
          };
          files[mediaPath] = image.bytes.toString("base64");
        }
        files[`${QUEUE_DIR}/${id}.json`] = Buffer.from(
          JSON.stringify(item, null, 2) + "\n",
          "utf8"
        ).toString("base64");
        return { duplicate: false, item: normalizeItem(item), files };
      },
      `Add queued Bluesky post ${kind} [skip ci] [vercel skip]`
    )
  );
}

async function handleUpdate(body) {
  const id = sanitizeId(body && body.id);
  if (!id) throw makeError("Missing queue item id.", 400);
  const patch = body && body.patch && typeof body.patch === "object" ? body.patch : body;

  return withTokens((token) =>
    commitWithRetry(
      token,
      async (head) => {
        const result = await listQueueItems(token, head.commitSha);
        const existing = result.find((item) => item.id === id);
        if (!existing) throw makeError("Queue item not found.", 404);
        if (existing.status === "published") {
          throw makeError("Published posts can no longer be edited.", 409);
        }
        if (existing.status === "posting") {
          throw makeError("This post is currently publishing. Try again in a moment.", 409);
        }

        const updated = Object.assign({}, existing);
        if (patch.text !== undefined) {
          updated.text = normalizeText(
            patch.text,
            existing.kind === "text"
              ? { required: true, max: MAX_TEXT_LENGTH }
              : { required: false, max: MAX_TEXT_LENGTH }
          );
        }
        if (patch.alt !== undefined) {
          updated.alt = normalizeAlt(patch.alt);
        }
        if (patch.scheduledAt !== undefined) {
          updated.scheduledAt = normalizeScheduledAt(patch.scheduledAt);
        }
        if (existing.status !== "failed") {
          updated.status = updated.scheduledAt ? "scheduled" : "pending";
        }
        updated.updatedAt = new Date().toISOString();
        delete updated.media;
        if (existing.kind === "image") {
          const m = existing.media || {};
          updated.media = {
            path: m.path,
            mime: m.mime,
            size: m.size,
            sha256: m.sha256,
            width: m.width,
            height: m.height,
          };
        }
        updated.dedupeKey = computeDedupeKey(
          updated.kind,
          updated.text,
          updated.kind === "image" && updated.media ? updated.media.sha256 : ""
        );

        const duplicate = result.find(
          (item) =>
            item.id !== id &&
            ACTIVE_STATUSES.has(item.status) &&
            itemDedupeKey(item) === updated.dedupeKey
        );
        if (duplicate) throw makeError("An identical active post is already in the queue.", 409);

        const path = `${QUEUE_DIR}/${id}.json`;
        const files = {
          [path]: Buffer.from(JSON.stringify(updated, null, 2) + "\n", "utf8").toString("base64"),
        };
        return { duplicate: false, item: normalizeItem(updated), files };
      },
      `Update queued Bluesky post ${id} [skip ci] [vercel skip]`
    )
  );
}

async function handleRemove(body) {
  const id = sanitizeId(body && body.id);
  if (!id) throw makeError("Missing queue item id.", 400);

  return withTokens((token) =>
    commitWithRetry(
      token,
      async (head) => {
        const result = await listQueueItems(token, head.commitSha);
        const existing = result.find((item) => item.id === id);
        if (!existing) throw makeError("Queue item not found.", 404);
        if (existing.status === "posting") {
          throw makeError("This post is currently publishing. Try again in a moment.", 409);
        }
        const files = { [`${QUEUE_DIR}/${id}.json`]: null };
        if (existing.media && existing.media.path) {
          const mediaPath = sanitizeMediaPath(existing.media.path);
          if (mediaPath) {
            const mediaFile = await getFile(token, head.commitSha, mediaPath);
            if (mediaFile) files[mediaPath] = null;
          }
        }
        return { removed: normalizeItem(existing), files };
      },
      `Remove queued Bluesky post ${id} [skip ci] [vercel skip]`
    )
  );
}

function sanitizeMediaPath(path) {
  const p = String(path || "").trim();
  return /^queue_media\/[A-Za-z0-9_.-]+$/.test(p) ? p : "";
}

async function handleRetry(body) {
  const id = sanitizeId(body && body.id);
  if (!id) throw makeError("Missing queue item id.", 400);

  return withTokens((token) =>
    commitWithRetry(
      token,
      async (head) => {
        const result = await listQueueItems(token, head.commitSha);
        const existing = result.find((item) => item.id === id);
        if (!existing) throw makeError("Queue item not found.", 404);
        if (existing.status === "posting") {
          throw makeError("This post is currently publishing.", 409);
        }
        const updated = Object.assign({}, existing);
        updated.status = updated.scheduledAt ? "scheduled" : "pending";
        updated.error = "";
        updated.attempts = Number(updated.attempts) || 0;
        updated.updatedAt = new Date().toISOString();
        delete updated.claimedAt;
        delete updated.media;
        if (existing.kind === "image") {
          const m = existing.media || {};
          updated.media = {
            path: m.path,
            mime: m.mime,
            size: m.size,
            sha256: m.sha256,
            width: m.width,
            height: m.height,
          };
        }
        const path = `${QUEUE_DIR}/${id}.json`;
        const files = {
          [path]: Buffer.from(JSON.stringify(updated, null, 2) + "\n", "utf8").toString("base64"),
        };
        return { item: normalizeItem(updated), files };
      },
      `Retry queued Bluesky post ${id} [skip ci] [vercel skip]`
    )
  );
}

async function handleList() {
  return withTokens(async (token) => {
    const head = await getHead(token);
    const items = await listQueueItems(token, head.commitSha);
    items.sort((a, b) => {
      const ta = Date.parse(a.createdAt) || 0;
      const tb = Date.parse(b.createdAt) || 0;
      return tb - ta;
    });
    return { items, head: head.commitSha };
  });
}

/* ------------------------------ Handler ------------------------------ */

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");

  if (!["GET", "POST"].includes(req.method)) {
    return res.status(405).json({ error: "Method not allowed" });
  }

  if (!isRequestAuthenticated(req)) {
    return res.status(401).json({ error: "Session expired. Please sign in again." });
  }

  let body = req.body;
  if (Buffer.isBuffer(body)) body = body.toString("utf8");
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      body = {};
    }
  }
  if (!body || typeof body !== "object") body = {};

  try {
    if (req.method === "GET") {
      const result = await handleList();
      return res.status(200).json({
        ok: true,
        backend: "github",
        items: result.items,
        limits: {
          maxTextLength: MAX_TEXT_LENGTH,
          maxAltLength: MAX_ALT_LENGTH,
          maxImageBytes: MAX_IMAGE_BYTES,
          imageMimes: Object.keys(ALLOWED_IMAGE_MIMES),
        },
      });
    }

    const action = String(body.action || "add").trim().toLowerCase();
    let result;
    if (action === "add") result = await handleAdd(body);
    else if (action === "update") result = await handleUpdate(body);
    else if (action === "remove") result = await handleRemove(body);
    else if (action === "retry") result = await handleRetry(body);
    else return res.status(400).json({ error: "Unknown queue action." });

    if (result && result.duplicate) {
      return res.status(200).json({
        ok: true,
        duplicate: true,
        item: normalizeItem(result.item),
        message: "Already in the Bluesky queue.",
      });
    }
    if (result && result.removed) {
      return res.status(200).json({ ok: true, removed: result.removed.id });
    }
    return res.status(200).json({
      ok: true,
      duplicate: false,
      item: normalizeItem(result.item || result),
    });
  } catch (err) {
    const status = Number(err && err.status) || 502;
    const safeStatus = [400, 401, 403, 404, 409, 413, 422, 429, 502, 503].includes(status)
      ? status
      : 502;
    if (err && err.rateLimited) {
      return res.status(429).json({
        error: "GitHub API rate limit reached. Please wait a bit and try again.",
      });
    }
    return res.status(safeStatus).json({ error: (err && err.message) || "Queue request failed." });
  }
};

module.exports._private = {
  normalizeForDedupe,
  computeDedupeKey,
  normalizeItem,
  MAX_TEXT_LENGTH,
  MAX_IMAGE_BYTES,
};
