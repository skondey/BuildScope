// Edge function: read an uploaded architectural plan and SUGGEST answers for the questionnaire.
// The file is fetched as the signed-in user, so storage policies decide whether it may be read at all.
import { claude, toBase64, UpstreamError } from '../_shared/clients.ts';
import { begin, secret, takeQuota } from '../_shared/context.ts';
import { isUuid, MAX_IMAGE_BYTES, sniffKind } from '../_shared/files.ts';
import { intFromEnv, json, QUOTA, readJson } from '../_shared/http.ts';
import { isEmptyReading, PLAN_PROMPT, PLAN_SYSTEM, validatePlanReading } from '../_shared/planReading.ts';
import { parseJsonLoose } from '../_shared/text.ts';

declare const Deno: { serve(handler: (req: Request) => Response | Promise<Response>): void };

Deno.serve(async (req) => {
  const ctx = await begin(req);
  if (ctx instanceof Response) return ctx;
  const { cors } = ctx;

  const body = (await readJson(req, 2_000)) as { documentId?: unknown } | null;
  if (!isUuid(body?.documentId)) return json({ error: 'bad_request', message: 'Choose a plan to read.' }, 400, cors);

  // RLS: another user's document is indistinguishable from one that does not exist.
  const { data: doc } = await ctx.asUser.from('project_documents').select('id,name,mime_type,size_bytes,storage_path').eq('id', body.documentId).maybeSingle();
  if (!doc) return json({ error: 'not_found', message: 'That plan was not found.' }, 404, cors);

  const maxBytes = intFromEnv(secret('MAX_PLAN_MB'), 20, 1, 30) * 1024 * 1024;
  if (Number(doc.size_bytes) > maxBytes) return json({ error: 'too_large', message: `This file is too large to read automatically (limit ${Math.round(maxBytes / 1048576)} MB). Use a smaller export, or answer the questions yourself.` }, 413, cors);

  const anthropicKey = secret('ANTHROPIC_API_KEY'), model = secret('ANTHROPIC_PLAN_MODEL') || 'claude-sonnet-5-6';
  if (!anthropicKey) return json({ error: 'not_configured', message: 'Plan reading is not set up yet.' }, 503, cors);

  const limit = intFromEnv(secret('PLAN_READS_PER_DAY'), QUOTA.planReadPerDay, 1, 500);
  if (!(await takeQuota(ctx, 'plan_read', 1, limit))) return json({ error: 'quota', message: 'You reached today\'s limit for plan reading. Try again tomorrow, or answer the questions yourself.' }, 429, cors);

  const { data: file, error: dlError } = await ctx.asUser.storage.from('drawings').download(doc.storage_path as string);
  if (dlError || !file) return json({ error: 'not_found', message: 'We could not open that plan.' }, 404, cors);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = sniffKind(bytes);
  if (!kind) return json({ error: 'bad_file', message: 'That file is not a readable PDF, PNG or JPEG.' }, 415, cors);
  if (kind !== 'application/pdf' && bytes.length > MAX_IMAGE_BYTES) return json({ error: 'too_large', message: 'This image is over 5 MB. Save a smaller copy or use a PDF.' }, 413, cors);

  const data = toBase64(bytes);
  const block = kind === 'application/pdf'
    ? { type: 'document' as const, source: { type: 'base64' as const, media_type: 'application/pdf' as const, data } }
    : { type: 'image' as const, source: { type: 'base64' as const, media_type: kind, data } };

  try {
    const reply = await claude({ key: anthropicKey, model, system: PLAN_SYSTEM, content: [block, { type: 'text', text: PLAN_PROMPT }], maxTokens: 8000, timeoutMs: 110_000 });
    const reading = validatePlanReading(parseJsonLoose(reply));
    if (isEmptyReading(reading) && reading.notes.length === 0) reading.notes.push('Nothing could be read with confidence from this file.');
    return json({ documentId: doc.id, reading }, 200, cors);
  } catch (e) {
    if (e instanceof UpstreamError) return json({ error: e.status === 429 ? 'busy' : 'upstream', message: e.status === 429 ? 'The reading service is busy. Wait a minute and try again.' : 'The reading service had a problem. Try again later.' }, e.status === 429 ? 429 : 502, cors);
    return json({ error: 'server', message: 'Something went wrong while reading the plan.' }, 500, cors);
  }
});
