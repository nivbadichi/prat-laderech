-- =====================================================================
-- פרט לדרך – חיבור מסד הנתונים לשולח ההודעות (SMS ו-Push) ב-Production
-- להריץ פעם אחת ב-Supabase → SQL Editor, אחרי שפונקציות השרת הועלו
-- ואחרי שהוגדר הסוד DISPATCH_SECRET (ראו README).
--
-- מה זה עושה: כל שינוי סטטוס שמכניס הודעה לתור קורא מיד לפונקציה dispatch
-- (דרך pg_net), ופעם בדקה pg_cron קורא לה שוב כדי לנסות הודעות שנכשלו.
-- בלי השורות האלה ההודעות נשמרות בתור ולא נשלחות.
-- =====================================================================

-- 1. להחליף את שני הערכים:
--    YOUR-PROJECT-REF  – מזהה הפרויקט (מופיע בכתובת https://YOUR-PROJECT-REF.supabase.co)
--    PASTE-DISPATCH-SECRET – אותו ערך בדיוק שהוגדר בסוד DISPATCH_SECRET
insert into private.app_config (key, value) values
  ('dispatch_url',    'https://YOUR-PROJECT-REF.supabase.co/functions/v1/dispatch'),
  ('dispatch_secret', 'PASTE-DISPATCH-SECRET')
on conflict (key) do update set value = excluded.value;

-- 2. בדיקה: שתי ההרחבות פעילות ויש משימה מתוזמנת אחת
select extname from pg_extension where extname in ('pg_net', 'pg_cron');
select jobname, schedule, active from cron.job where jobname = 'prat-laderech-dispatch';

-- אם pg_cron לא היה זמין בזמן המיגרציה (השאילתה האחרונה ריקה):
-- הפעילו את pg_cron ב-Database → Extensions, ואז הריצו:
-- select cron.schedule('prat-laderech-dispatch', '* * * * *', 'select private.kick_dispatcher()');
