// The public retailer directory. Anyone, signed in or not, may read the active entries and their public columns.
// If the live list cannot be loaded, the built-in copy is used so the landing page never shows an empty directory by mistake.
import { RETAILER_SOURCES, RetailerSource, SourceStatus } from '../landing/retailers';
import { getSupabase } from './supabase';
export interface SourcesService { list(): Promise<RetailerSource[]> }
const STATUSES: SourceStatus[] = ['directory-only', 'pending', 'connected', 'blocked'];
/** Only https links are ever rendered as links. */
const isHttps = (value: unknown): value is string => { try { return typeof value === 'string' && new URL(value).protocol === 'https:'; } catch { return false; } };
export function createSupabaseSources(): SourcesService {
  return {
    async list() {
      try {
        const { data, error } = await getSupabase().from('retailer_sources').select('id, name, monogram, country, url, note, connection_status').order('name');
        if (error || !data) return RETAILER_SOURCES;
        return data.filter((r) => isHttps(r.url)).map((r) => ({
          id: String(r.id), name: String(r.name), monogram: String(r.monogram), country: String(r.country), url: r.url as string, note: String(r.note ?? ''),
          status: STATUSES.includes(r.connection_status) ? (r.connection_status as SourceStatus) : 'directory-only',
        }));
      } catch { return RETAILER_SOURCES; }
    },
  };
}
export const createDemoSources = (): SourcesService => ({ list: async () => RETAILER_SOURCES });
