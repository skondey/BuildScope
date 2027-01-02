// Edge function: check an uploaded profile picture and, only if it passes, make it the person's picture.
// The browser uploads to <user>/incoming/. This function reads that file as the user, checks its structure,
// stores a validated copy at a path clients cannot write to, and is the only thing allowed to set avatar_path.
// Send { path } to set a picture, or { remove: true } to go back to initials.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { begin } from '../_shared/context.ts';
import { checkAvatarImage, extensionFor, ImageRejected } from '../_shared/avatarImage.ts';
import { json, readJson } from '../_shared/http.ts';
declare const Deno: { serve(handler: (req: Request) => Response | Promise<Response>): void };
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';
Deno.serve(async (req) => {
  const ctx = await begin(req);
  if (ctx instanceof Response) return ctx;
  const { cors, user, asUser, admin } = ctx;
  const body = (await readJson(req, 2_000)) as { path?: unknown; remove?: unknown } | null;
  const bucket = (client: SupabaseClient) => client.storage.from('avatars');
  const current = async () => {
    const { data } = await admin.from('profiles').select('avatar_path').eq('user_id', user.id).maybeSingle();
    return typeof data?.avatar_path === 'string' ? data.avatar_path : '';
  };
  const store = async (avatarPath: string) => {
    const { error } = await admin.from('profiles').upsert({ user_id: user.id, avatar_path: avatarPath }, { onConflict: 'user_id' });
    return !error;
  };
  if (body?.remove === true) {
    const previous = await current();
    if (!(await store(''))) return json({ error: 'server', message: 'The picture could not be removed. Try again.' }, 500, cors);
    if (previous) await bucket(admin).remove([previous]);
    return json({ path: '' }, 200, cors);
  }
  const path = typeof body?.path === 'string' ? body.path : '';
  if (!new RegExp(`^${user.id}/incoming/${UUID}\\.(webp|jpg)$`, 'i').test(path)) return json({ error: 'bad_request', message: 'That upload is not valid.' }, 400, cors);
  // Read as the user: storage policies guarantee this is their own file.
  const download = await bucket(asUser).download(path);
  if (download.error || !download.data) return json({ error: 'not_found', message: 'We could not find the uploaded picture. Try again.' }, 404, cors);
  const bytes = new Uint8Array(await download.data.arrayBuffer());
  let checked;
  try { checked = checkAvatarImage(bytes); }
  catch (e) {
    await bucket(admin).remove([path]);      // an image that failed the check is not kept
    if (e instanceof ImageRejected) return json({ error: 'bad_file', message: e.message }, 422, cors);
    return json({ error: 'server', message: 'Something went wrong. Try again.' }, 500, cors);
  }
  const previous = await current();
  const final = `${user.id}/${crypto.randomUUID()}.${extensionFor(checked.kind)}`;
  const put = await bucket(admin).upload(final, bytes, { contentType: checked.kind, upsert: false, cacheControl: '3600' });
  if (put.error) return json({ error: 'server', message: 'The picture could not be saved. Try again.' }, 500, cors);
  if (!(await store(final))) { await bucket(admin).remove([final]); return json({ error: 'server', message: 'The picture could not be saved. Try again.' }, 500, cors); }
  await bucket(admin).remove([path, ...(previous ? [previous] : [])]);
  return json({ path: final }, 200, cors);
});
