
# Incident 4: Sales Manager Can See Accounts Team Leads

## 1. Problem
A Sales manager was able to view leads belonging to both Sales and Accounts teams.

## 2. How the issue was found
Selected Ravi Menon (manager, sales) in the application and opened the Leads page. Both Sales and Accounts leads were visible.

## 3. Root Cause
In server/lib/access.js, the leadScope function treated both admins and managers the same way.

The condition returned `1 = 1` for managers, allowing them to view all leads.

## 4. Fix
Updated leadScope() to apply separate access rules:
- Admin: Can view all leads.
- Manager: Can view leads belonging to their own team.
- Member: Can view assigned or unassigned leads belonging to their own team.

## 5. Regression Test
Added a test named:
`sales manager can only list sales team leads`

The test creates one Sales lead and one Accounts lead, then checks that a Sales manager can only see the Sales lead.

## 6. Verification
Before the fix:
- 4 tests passed.
- 1 test failed.
- Actual result: 2 leads.
- Expected result: 1 lead.

After the fix:
- 5 tests passed.
- 0 tests failed.

The browser was also checked with Ravi Menon (manager, sales). Only Sales team leads were displayed.

## 7. Status
Fixed and verified.


# Incident 1: Late-Night Leads Missing from Daily Summary

## 1. Problem
Leads submitted late at night in India were missing from the next morning's daily summary.

## 2. How the issue was found
Inspected `server/lib/digest.js` and `server/migrations/001_init.sql`.

The database stores `created_at` timestamps in UTC, while the daily digest calculates the previous calendar day in IST.

Simulated a UTC server using:

`$env:TZ = "UTC"`

The regression test failed before the fix because the start boundary was using the server's local timezone.

## 3. Root Cause
The start boundary used:

`new Date(`${ymd}T00:00:00`)`

This interpreted midnight using the server's local timezone instead of IST.

## 4. Fix
Added the explicit IST offset (`+05:30`) to the start boundary.

Both start and end boundaries now explicitly use IST, regardless of the server timezone.

## 5. Regression Test
Added a test named:

`daily digest includes late-night leads from the previous IST day`

The test inserts a lead submitted at 11:30 PM IST and runs the digest at 9:00 AM IST the following day.

It verifies that:
- The digest uses the correct date.
- The late-night lead is included.
- The summary email contains the lead.

## 6. Verification
- Digest test: 1 passed, 0 failed.
- Existing lead tests: 5 passed, 0 failed.
- Tested with UTC timezone.
- Browser dashboard displayed the summary for 22 December 2026 with 8 leads.

## 7. Status
Fixed and verified

# Incident 2: Leads Today Counter Resets to Zero

## 1. Problem
The Leads Today counter sometimes reset to zero on the production website, even though leads existed in the database.

## 2. How the issue was found
Inspected the dashboard component and the `/api/stats` route in `server/app.js`.

Found that the counter was maintained using a JavaScript variable named `leadsToday`.

Created a regression test using two application instances sharing the same database. The test failed before the fix.

## 3. Root Cause
The counter was stored in application memory:

`let leadsToday = 0;`

Each application instance maintained its own separate counter. When a new instance started, the counter reset to zero.

Production uses multiple AWS Lambda instances, so the in-memory counter was not shared between instances.

## 4. Fix
Removed the in-memory counter and its date-reset logic.

Updated `/api/stats` to calculate today's lead count directly from the SQLite database using IST date boundaries.

## 5. Regression Test
Added a test named:

`dashboard today count is shared across app instances`

The test creates two application instances using the same database, submits a lead through the first instance, and checks the counter through the second instance.

## 6. Verification
Before the fix:
- 5 tests passed.
- 1 regression test failed.
- Actual count: 0.
- Expected count: 1.

After the fix:
- Lead tests: 6 passed, 0 failed.
- Digest test: 1 passed, 0 failed.

## 7. Status
Fixed and verified.

# Incident 3: Leads List Takes Seconds to Load

## 1. Problem
The leads list was taking several seconds to load even with a few hundred leads.

## 2. How the issue was found
Inspected the `/api/leads` route in `server/app.js`.
Found that the application executed separate database queries for each lead to fetch owner names and note counts.

Added a regression test to count SELECT queries. Before the fix, the test failed with 7 queries instead of the expected 2.

## 3. Root Cause
The route had an N+1 query problem.
It fetched all leads first and then executed two additional queries for every lead.

## 4. Fix
Optimized the route using SQL LEFT JOINs and a grouped subquery for note counts.
The route now fetches lead details, owner names, and note counts in one combined query.

## 5. Regression Test
Added:
`leads list uses a limited number of database queries`

The test creates five leads and verifies that the route executes only two SELECT queries, including the user authentication query.

## 6. Verification
Before the fix:
- 6 tests passed.
- 1 test failed.
- Actual SELECT queries: 7.
- Expected SELECT queries: 2.

After the fix:
- 7 tests passed.
- 0 tests failed.
- Actual SELECT queries: 2.

## 7. Status
Fixed and verified.

# Incident 5: Lead Notes Empty After Database Migration

## 1. Problem
Existing lead notes appeared empty after the latest database migration.

## 2. How the issue was found
Inspected migrations 002 and 003 and the GET and POST notes routes in server/app.js.

Found that the GET route reads notes from the content column, while migration 003 failed to copy existing body values.

## 3. Root Cause
Migration 003 used:
UPDATE notes SET content = body WHERE content IS NOT NULL;

Newly added content values were NULL, so existing note content was not copied.

## 4. Fix
Created migration 004_fix_existing_note_content.sql.

Updated existing records where content IS NULL by copying values from body.

## 5. Regression Test
Added:
migration 004 restores existing note content

The test creates an old note, applies migrations 003 and 004, and verifies that content is restored.

## 6. Verification
Migration test: 1 passed, 0 failed.

## 7. Status
Fix implemented and migration test verified.

# Incident 6: Duplicate Leads and Thank-you Messages

## 1. Problem
The enquiry form could create duplicate leads and send duplicate thank-you emails when users submitted the form multiple times.

## 2. How the issue was found
Inspected the frontend EnquiryForm.jsx and backend POST /api/leads route. The frontend generated a submission ID, but the backend did not check whether the same submission had already been processed.

## 3. Root Cause
The backend sent the thank-you email before inserting the lead into the database. There was no idempotency check to prevent repeated submissions.

## 4. Fix
- Added migration 005 to clean duplicate submission IDs and create a partial unique index.
- Updated the backend to use INSERT OR IGNORE.
- Duplicate submissions now return the existing lead ID without sending another email.
- Thank-you emails are sent only for newly created leads.
- Disabled the frontend Send button while a submission is in progress.

## 5. Regression Test
Added test: duplicate submission creates only one lead and one thank-you email.

The test submits the same submission ID twice and checks that only one lead and one email are created.

## 6. Verification
Before the fix: Duplicate submission test failed with HTTP 500 due to the unique constraint.

After the fix: All 11 automated tests passed with 0 failures. The enquiry form was also tested in the browser successfully.

## 7. Status
Fixed and verified.
