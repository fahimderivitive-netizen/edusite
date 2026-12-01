import type { MetadataRoute } from 'next';
import { createClient } from '@supabase/supabase-js';
import { connection } from 'next/server';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection();
  const base = (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000').replace(/\/$/, '');
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
  const { data } = await supabase.from('courses').select('slug').eq('published', true);
  return [
    { url: base },
    { url: `${base}/courses` },
    ...(data ?? []).map((c) => ({ url: `${base}/courses/${c.slug}` })),
  ];
}
