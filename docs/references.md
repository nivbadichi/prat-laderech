# Engineering references

Prior art behind the main design decisions, and what was taken from each.

- https://supabase.com/blog/range-columns : Supabase's own pattern of a range column plus a `btree_gist` exclusion constraint per resource, used for the single-car `availability_blocks` table.
- https://dev.to/ripazocom/preventing-double-bookings-with-postgresql-exclusion-constraints-5efn : half-open ranges `[)` so a booking ending at 10:00 and the next starting at 10:00 do not conflict.
- https://www.vincentschmalbach.com/prevent-overlapping-reservations-with-postgresql-exclusion-constraints/ : the database, not the app, is the referee; a check-then-insert in the app is racy. Taken: lock row (`SELECT … FOR UPDATE`) for a friendly message, the constraint as the final guarantee.
- https://dev.to/prontodev/how-i-solved-double-booking-race-conditions-in-a-multi-tenant-saas-no-redis-no-distributed-locks-3gfa : no external lock service is needed; Postgres alone arbitrates concurrent approvals.
- https://betterstack.com/community/guides/databases/postgres-temporal-constraints/ : `WITHOUT OVERLAPS` in Postgres 18 is the same mechanism; the `EXCLUDE` form was kept because Supabase projects may run older Postgres.
- https://dsbasko.github.io/postgres-cookbook/en/09-writes-eventing-and-server-logic/09-03-transactional-outbox/ : transactional outbox. The outbox row is written in the same transaction as the status change, so no approval email can exist for an approval that did not commit.
- https://dev.to/rosgluk/transactional-outbox-pattern-in-go-with-postgresql-59an : the relay claims rows with `FOR UPDATE SKIP LOCKED` so two dispatcher runs never take the same message.
- https://docs.rs/crate/outbox-postgres/0.2.1 : a lease on claimed rows plus a unique idempotency key. Changed here: an expired lease is NOT re-sent automatically (the provider may already have delivered it); it is marked failed for the admin to check, which avoids a duplicate message.
- https://levelup.gitconnected.com/your-database-committed-your-event-never-left-63e8e93d85e3 : the claim transaction is short; the network call to the mail server happens outside it.
- https://www.github.com/supabase/supabase/discussions/16619 : Supabase Auth has no username login; it is built by mapping username to email.
- https://dev.to/supabase/building-user-authentication-with-username-and-password-using-supabase-n4h : sign-in through an Edge Function that accepts a username or an email.
- https://www.guardlayer.io/blog/supabase-auth-admin-getuserbyemail-not-a-function : warning against a public SECURITY DEFINER lookup over users. Taken: the username→email lookup is callable only by the service role inside the Edge Function, with a rate limit and one generic error message, so the user list is never exposed.

## UI references

- https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/single-planning-calendar/usage — single-resource calendar; on small screens a month grid plus the selected day's list. Taken: the mobile month view is a grid of dots, and tapping a day shows that day's list under it.
- https://www.telerik.com/products/aspnet-ajax/documentation/controls/scheduler/mobile-support/views.md — mobile month view is only an overview; tapping a day opens the day view. Taken: month → day on tap.
- https://ubuntu.com/blog/solving-multiple-calendar-views — week view collapsing to an agenda list on phones. Taken: on phones the week view is a list of days, not a 7-column grid.
- https://developer.mozilla.org/docs/Web/JavaScript/Reference/Global_Objects/Intl/DateTimeFormat/formatToParts — reading date parts in a chosen time zone. Taken: "today" in Asia/Jerusalem from formatToParts, never new Date('YYYY-MM-DD').
- https://learn.microsoft.com/fr-fr/previous-versions/office/developer/office-2010/gg278316(v=office.14) — the minimum SpreadsheetML package (workbook, sheets, one XML per sheet). Taken: the hand-written XLSX parts.
- https://gitea.com/xuri/excelize/src/branch/master/xmlWorksheet.go — sheetView's rightToLeft attribute inside sheetViews. Taken: right-to-left sheets for Hebrew.
- https://bitbucket.org/okapiframework/okapi/issues/1199/openxml-filter-xlsx-shared-strings-part — the inlineStr cell form (c t="inlineStr" › is › t). Taken: inline strings, so no shared-strings part is needed.
