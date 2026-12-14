-- UU PDP data minimization: community chat keeps only a first name and
-- messages older than 90 days (new messages are cleaned up by the API).
update public.community_messages
set full_name = coalesce(nullif(split_part(trim(full_name), ' ', 1), ''), 'User')
where full_name like '% %';

delete from public.community_messages
where created_at < now() - interval '90 days';
