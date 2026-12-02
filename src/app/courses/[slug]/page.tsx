import Link from 'next/link';
import { BookOpen, CheckCircle2, ChevronDown, Lock, PlayCircle, UserRound, Users } from 'lucide-react';
import { CourseThumb, discountPct } from '@/components/course/CourseCard';
import { notFound, redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getCurriculum } from '@/lib/curriculum';
import { connection } from 'next/server';
import { getT } from '@/lib/i18n/server';
import { fmt, money, pick } from '@/lib/i18n/dict';
import { sslConfigured } from '@/lib/sslcommerz';
import { startPayment, previewCoupon } from './actions';
import CheckoutForm from '@/components/course/CheckoutForm';
import { thumbUrl } from '@/lib/thumb';
import { parseYouTubeId } from '@/lib/youtube';
import type { Metadata } from 'next';
export const instant = false
const lines = (v?: string | null) => (v ?? '').split('\n').map((x) => x.trim()).filter(Boolean);
const faqs = (v?: string | null) => (v ?? '').split(/\n\s*\n/).map((b) => b.trim().split('\n')).filter((b) => b[0]).map(([q, ...a]) => ({ q, a: a.join('\n').trim() }));

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  await connection();
  const { slug } = await params;
  const { lang } = await getT();
  const supabase = await createClient();
  const { data: c } = await supabase.from('courses').select('title, title_bn, description, description_bn, thumbnail_path').eq('slug', slug).eq('published', true).maybeSingle();
  if (!c) return {};
  const title = pick(lang, c.title, c.title_bn);
  const description = (pick(lang, c.description, c.description_bn) ?? '').slice(0, 160) || undefined;
  const images = c.thumbnail_path ? [thumbUrl(c.thumbnail_path)] : undefined;
  return { title, description, alternates: { canonical: `/courses/${slug}` }, openGraph: { title, description, images }, twitter: { card: 'summary_large_image', title, description, images } };
}
export default async function CoursePage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ pay?: string; coupon?: string }> }) {
  await connection();
  const { slug } = await params;
  const { pay, coupon } = await searchParams;
  const { lang, t } = await getT();
  const supabase = await createClient();

  const { data: course } = await supabase
    .from('courses')
    .select('id, title, title_bn, description, description_bn, price, category, thumbnail_path, instructor_name, original_price, outcomes, outcomes_bn, requirements, requirements_bn, instructor_bio, instructor_bio_bn, faq, faq_bn, trailer_url')
    .eq('slug', slug)
    .eq('published', true)
    .maybeSingle();
  if (!course) notFound();
  const title = pick(lang, course.title, course.title_bn);
  const paid = Number(course.price) > 0;
  const off = discountPct(Number(course.price), course.original_price);

  const { data: { user } } = await supabase.auth.getUser();
  const [modules, enrollment] = await Promise.all([
    getCurriculum(supabase, course.id),
    user
      ? supabase.from('enrollments').select('id').eq('course_id', course.id).eq('user_id', user.id).maybeSingle()
      : null,
  ]);
  const enrolled = !!enrollment?.data;
  const { data: students } = await supabase.rpc('course_student_count', { p_course: course.id });
  const outcomes = lines(pick(lang, course.outcomes, course.outcomes_bn));
  const reqs = lines(pick(lang, course.requirements, course.requirements_bn));
  const bio = pick(lang, course.instructor_bio, course.instructor_bio_bn);
  const faq = faqs(pick(lang, course.faq, course.faq_bn));
  const trailer = parseYouTubeId(course.trailer_url);

  async function enroll() {
    'use server';
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) redirect('/login');
    const { error } = await supabase.from('enrollments').insert({ user_id: user.id, course_id: course!.id, source: 'free' });
    if (error && error.code !== '23505') throw new Error(error.message);
    redirect('/dashboard');
  }

  return (
    <div>
      {coupon && (
        <p className="bg-amber-400/10 px-4 py-3 text-center text-sm text-amber-200">{t.course.coupon[coupon] ?? t.course.coupon.invalid}</p>
      )}
      {(pay === 'success' || pay === 'review' || pay === 'fail' || pay === 'cancel') && (
        <p className={`px-4 py-3 text-center text-sm ${pay === 'success' ? 'bg-emerald-400/10 text-emerald-300' : 'bg-amber-400/10 text-amber-200'}`}>
          {pay === 'success' ? t.course.payOk : pay === 'review' ? t.course.payReview : pay === 'fail' ? t.course.payFail : t.course.payCancel}
        </p>
      )}
      <section className="relative overflow-hidden border-b border-white/10">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_60%_70%_at_50%_-10%,rgba(92,225,230,0.16),transparent_70%)]" />
        <div className="relative mx-auto grid max-w-6xl gap-10 px-4 py-14 lg:grid-cols-[1fr_360px] lg:py-20">
          <div>
            <nav className="mb-6 flex items-center gap-2 text-sm text-zinc-500">
              <Link href="/courses" className="transition hover:text-zinc-100">{t.nav.courses}</Link>
              <span>/</span>
              <span className="text-zinc-300">{title}</span>
            </nav>
            <h1 className="text-4xl leading-tight sm:text-5xl">{title}</h1>
            <p className="mt-4 max-w-2xl text-lg leading-relaxed text-zinc-400">{pick(lang, course.description, course.description_bn)}</p>
            {course.instructor_name && (
              <p className="mt-5 flex items-center gap-2 text-sm text-zinc-300"><UserRound size={16} className="text-emerald-400" /> {t.card.by} <span className="font-medium text-zinc-100">{course.instructor_name}</span></p>
            )}
            <div className="mt-6 flex items-center gap-4 text-sm text-zinc-400">
              <span className="inline-flex items-center gap-1.5"><BookOpen size={16} /> {fmt(t.course.modules, modules.length, lang)}</span>
              <span className="inline-flex items-center gap-1.5"><PlayCircle size={16} /> {fmt(t.course.lessons, modules.reduce((n, m) => n + m.lessons.length, 0), lang)}</span>
              {(students ?? 0) >= 10 && <span className="inline-flex items-center gap-1.5"><Users size={16} /> {fmt(t.course.students, students, lang)}</span>}
            </div>
          </div>

          <div className="h-fit overflow-hidden rounded-2xl border border-white/10 bg-white/[0.04] shadow-[0_8px_40px_rgba(0,0,0,0.5)] backdrop-blur-xl">
            <div className="aspect-video overflow-hidden bg-zinc-900"><CourseThumb course={course} /></div>
            <div className="p-6">
            <div className="flex items-baseline gap-3">
              <p className="font-[family-name:var(--font-heading)] text-3xl font-bold tracking-[-0.02em]">
                {paid ? money(course.price, lang) : t.card.free}
              </p>
              {paid && off > 0 && (
                <>
                  <span className="text-base text-zinc-500 line-through">{money(Number(course.original_price), lang)}</span>
                  <span className="rounded-full bg-emerald-400 px-2 py-0.5 text-xs font-bold text-zinc-950">{fmt(t.card.off, off, lang)}</span>
                </>
              )}
            </div>
            <div className="mt-5">
              {enrolled ? (
                <span className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-emerald-400/20 bg-emerald-400/10 px-4 py-3 text-sm font-medium text-emerald-300">
                  <CheckCircle2 size={16} /> {t.course.enrolled}
                </span>
              ) : paid ? (
                sslConfigured() ? (
                  <CheckoutForm courseId={course.id} price={Number(course.price)} lang={lang} loggedIn={!!user} startPayment={startPayment} previewCoupon={previewCoupon} />
                ) : (
                  <span className="block rounded-lg border border-white/10 bg-white/5 px-4 py-3 text-center text-sm text-zinc-400">{t.course.paidSoon}</span>
                )
              ) : (
                <form action={enroll}>
                  <button className="w-full rounded-lg bg-emerald-400 px-4 py-3 text-sm font-semibold text-zinc-950 shadow-[0_0_24px_rgba(92,225,230,0.3)] transition hover:bg-emerald-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#09090B] active:scale-[0.98]">
                    {t.course.enroll}
                  </button>
                </form>
              )}
            </div>
            <p className="mt-4 text-center text-xs text-zinc-500">{t.course.lifetime}</p>
            </div>
          </div>
        </div>
      </section>

      {(outcomes.length > 0 || reqs.length > 0 || trailer) && (
        <section className="mx-auto grid max-w-6xl gap-10 px-4 pt-12 lg:grid-cols-2">
          {outcomes.length > 0 && (
            <div>
              <h2 className="mb-4 text-2xl">{t.course.outcomes}</h2>
              <ul className="space-y-2.5">{outcomes.map((o, i) => <li key={i} className="flex gap-3 text-zinc-300"><CheckCircle2 size={18} className="mt-0.5 shrink-0 text-emerald-400" /> {o}</li>)}</ul>
            </div>
          )}
          {reqs.length > 0 && (
            <div>
              <h2 className="mb-4 text-2xl">{t.course.requirements}</h2>
              <ul className="list-disc space-y-2 pl-5 text-zinc-300">{reqs.map((o, i) => <li key={i}>{o}</li>)}</ul>
            </div>
          )}
          {trailer && (
            <div className="lg:col-span-2">
              <h2 className="mb-4 text-2xl">{t.course.trailer}</h2>
              <div className="aspect-video max-w-3xl overflow-hidden rounded-xl border border-white/10 bg-black">
                <iframe src={`https://www.youtube-nocookie.com/embed/${trailer}`} title={t.course.trailer} loading="lazy" allow="encrypted-media; picture-in-picture" allowFullScreen className="h-full w-full" />
              </div>
            </div>
          )}
        </section>
      )}

      <section className="mx-auto max-w-6xl px-4 py-12">
        <h2 className="mb-6 text-2xl">{t.course.curriculum}</h2>
        <div className="space-y-4">
          {modules.map((m, i) => (
            <details key={m.id} open={i === 0} className="group overflow-hidden rounded-xl border border-white/10 bg-[#111113]">
              <summary className="flex cursor-pointer list-none items-center gap-4 px-5 py-4 transition hover:bg-white/[0.03] [&::-webkit-details-marker]:hidden">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#18181B] text-sm font-semibold text-zinc-300">{i + 1}</span>
                <span className="flex-1 font-medium">{pick(lang, m.title, m.title_bn)}</span>
                <span className="text-xs text-zinc-500">{fmt(t.course.lessons, m.lessons.length, lang)}</span>
                <ChevronDown size={16} className="text-zinc-500 transition group-open:rotate-180" />
              </summary>
              <div className="divide-y divide-white/5 border-t border-white/10">
                {m.lessons.map((l) => {
                  const open = enrolled || l.is_free_preview;
                  const row = (
                    <>
                      {open ? <PlayCircle size={18} className="shrink-0 text-emerald-400" /> : <Lock size={16} className="shrink-0 text-zinc-600" />}
                      <span className={`flex-1 text-sm ${open ? 'text-zinc-100' : 'text-zinc-500'}`}>{pick(lang, l.title, l.title_bn)}</span>
                      {l.is_free_preview && (
                        <span className="shrink-0 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2.5 py-0.5 text-xs font-medium text-emerald-300 shadow-[0_0_12px_rgba(92,225,230,0.25)]">{t.course.freePreview}</span>
                      )}
                    </>
                  );
                  return open ? (
                    <Link key={l.id} href={`/courses/${slug}/lessons/${l.id}`} className="flex items-center gap-3 px-5 py-3.5 transition hover:bg-white/[0.04]">{row}</Link>
                  ) : (
                    <div key={l.id} className="flex items-center gap-3 px-5 py-3.5">{row}</div>
                  );
                })}
              </div>
            </details>
          ))}
        </div>
      </section>

      {(bio || faq.length > 0) && (
        <section className="mx-auto max-w-6xl space-y-10 px-4 pb-16">
          {bio && (
            <div>
              <h2 className="mb-4 text-2xl">{t.course.aboutInstructor}</h2>
              <p className="font-medium text-zinc-100">{course.instructor_name}</p>
              <p className="mt-2 max-w-3xl whitespace-pre-line leading-relaxed text-zinc-400">{bio}</p>
            </div>
          )}
          {faq.length > 0 && (
            <div>
              <h2 className="mb-4 text-2xl">{t.course.faq}</h2>
              <div className="space-y-3">
                {faq.map((f, i) => (
                  <details key={i} className="group rounded-xl border border-white/10 bg-[#111113]">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 font-medium [&::-webkit-details-marker]:hidden">{f.q}<ChevronDown size={16} className="shrink-0 text-zinc-500 transition group-open:rotate-180" /></summary>
                    <p className="whitespace-pre-line border-t border-white/10 px-5 py-4 text-zinc-400">{f.a}</p>
                  </details>
                ))}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
