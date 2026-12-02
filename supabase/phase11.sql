-- Phase 11: richer course pages (outcomes, requirements, instructor bio, FAQ, trailer, student count). Idempotent.
alter table courses add column if not exists outcomes text;
alter table courses add column if not exists outcomes_bn text;
alter table courses add column if not exists requirements text;
alter table courses add column if not exists requirements_bn text;
alter table courses add column if not exists instructor_bio text;
alter table courses add column if not exists instructor_bio_bn text;
alter table courses add column if not exists faq text;
alter table courses add column if not exists faq_bn text;
alter table courses add column if not exists trailer_url text;

alter table courses drop constraint if exists courses_rich_len;
alter table courses add constraint courses_rich_len check (
  char_length(coalesce(outcomes, '')) <= 3000 and char_length(coalesce(outcomes_bn, '')) <= 3000
  and char_length(coalesce(requirements, '')) <= 3000 and char_length(coalesce(requirements_bn, '')) <= 3000
  and char_length(coalesce(instructor_bio, '')) <= 1500 and char_length(coalesce(instructor_bio_bn, '')) <= 1500
  and char_length(coalesce(faq, '')) <= 8000 and char_length(coalesce(faq_bn, '')) <= 8000
  and char_length(coalesce(trailer_url, '')) <= 200
);

-- Public student count for a published course (enrollments themselves stay private).
create or replace function course_student_count(p_course uuid) returns integer
language sql stable security definer set search_path = public as $$
  select count(*)::int from enrollments e join courses c on c.id = e.course_id
  where e.course_id = p_course and c.published
$$;
revoke all on function course_student_count(uuid) from public;
grant execute on function course_student_count(uuid) to anon, authenticated, service_role;
