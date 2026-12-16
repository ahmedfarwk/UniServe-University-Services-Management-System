# UniServe design system

**Status:** proposed for approval (Design System phase, 2026-12-14).
**Live reference:** `npm run dev`, then `/preview` (the component sheet) and `/preview/screens/*` (five sample screens). Previews use sample data and are not product pages.

## 1. Subject, audience, job

- **Subject:** a university's service desk, moved online. Students ask for things (a certificate, a Wi-Fi fix, a broken projector repaired), staff work through them, and admins keep the whole operation moving.
- **Audience:**
  - **Students:** on phones as often as laptops. They visit to start a request or check on one.
  - **Staff:** on desktops, working a queue for hours at a time.
  - **Admins:** on desktops, looking for bottlenecks.
- **Primary job of every screen:** answer "where is my request, and what happens next?"

## 2. Concept: campus wayfinding

Universities already have a visual language for "where am I, where do I go": the signs on campus.
UniServe borrows it.

- **Petrol and signal yellow are the identity:**
  - deep petrol is the colour of the sign panels;
  - signal yellow is the marker that says "you are here".
  - Yellow appears only on petrol: the active navigation item, the brand mark, the success toast's icon and focus on dark surfaces. Count pills are white, so yellow keeps meaning "you are here".
- **The route track is the one bold element.** Every request is shown as a short transit line with three stops: Submitted, In progress, Done.
  - A rejected request ends at a red terminal stop instead.
  - It appears on the student's home, on the request page and, compressed, in the staff queue.
  - Everything around it stays quiet.
- **Colour means status, and nothing else.** Request statuses own four colours, always paired with an icon and a word. Departments are told apart by pictograms, not colours.

## 3. Tokens

### Colour

| Role | Value | Use |
|---|---|---|
| Petrol 900 | `#0B3033` | Sidebar, sign panels, sign-in panel |
| Petrol 700 | `#0F4C50` | Primary buttons, links, focus ring on light surfaces |
| Petrol 50 | `#E8F1F0` | Selected rows, quiet highlights |
| Signal | `#F5C518` | The "you are here" marker; only on petrol |
| Paper | `#F4F6F5` | App background (cool, not cream) |
| Surface | `#FFFFFF` | Panels, tables, forms |
| Ink | `#152224` | Body text (16.3:1 on Surface) |
| Ink muted | `#506365` | Secondary text (6.3:1 on Surface, 5.8:1 on Paper) |
| Line | `#D9E1E0` | Dividers and panel borders (decorative only) |
| Control line | `#6B7F80` | Input and checkbox borders (4.2:1, meets the 3:1 rule for controls) |

**Request status** (validated with the dataviz validator: lightness band, chroma, colour-blind separation of 16.9 or more, contrast; all PASS):

| Status | Mark | Text on tint | Tint | Icon |
|---|---|---|---|---|
| Pending | `#C27C0E` | `#7A4600` | `#FCF1DE` | Clock |
| In progress | `#2F6FC6` | `#1D4B8F` | `#E6EFFA` | Loader (static) |
| Completed | `#3FA66B` | `#1C6B3E` | `#E4F3EA` | Check |
| Rejected | `#9E2B36` | `#8A1F2B` | `#FBE8EA` | X |

Red and green are separated by lightness, not only hue, so they stay distinct for deuteranopia (ΔE 16.9 against a target of 8 or more).

**Charts:** the series "Submitted" uses `#00809E` and "Completed" uses the status green `#3FA66B` (colour follows the entity). The pair passes every check, and both have direct labels and a table view.

### Type

- **Atkinson Hyperlegible Next** (variable, OFL, bundled locally) for all text. The Braille Institute designed it for readers with low vision: letterforms that can't be confused (I, l, 1; O, 0), which matters for a public service read on phones.
- **Atkinson Hyperlegible Mono**, used only for codes people type or read back: Request Numbers and Student Codes.
- **Scale (major third, 1.25):**
  - 13 caption, 14 small and table text, 16 body;
  - 20 section, 25 page title (mobile), 31 page title (desktop), 39 sign-in display;
  - weights 400, 600, 750.
- **Rules:**
  - sentence case everywhere;
  - no all-caps labels;
  - tabular numbers in tables and counts;
  - `text-wrap: balance` on headings;
  - body lines under 75 characters.

### Space, shape, depth

- **Spacing:** a 4px base; sections use 24, 32 and 48.
- **Radius follows hierarchy:** 6px for inputs and badges, 10px for buttons, 14px for panels, and 20px (`feature`) reserved for one prominent element per page; the sign-in and registration pages are flat, with no card. Not one radius on everything.
- **Depth:** borders do the work. One shadow exists, for floating layers (menus, toasts), never under ordinary panels.

### Motion

- **One orchestrated moment:** the route track draws from the first stop to the current stop when a request page opens (400ms, ease-out).
- **Responses to the user:** buttons press (translate 1px), menus open (120ms fade and scale), toasts slide in, the route track's current stop pulses once.
- **No scroll-triggered fades, no hover lift on cards.** Under `prefers-reduced-motion`, everything is shown in its final state.

## 4. Layout

- **Students get a top bar** with four destinations (Home, Services, My requests, Notifications). On a phone it becomes a bottom tab bar within thumb reach. Students visit briefly; they don't need a workstation.
- **Staff and admins get a petrol sidebar** (their workstation), with the signal marker on the current page. On tablets it collapses to icons; on phones it becomes a top bar with a menu sheet.
- **Content** is left-aligned, with a maximum width of 1200px (760px for forms and request pages). Every page opens with a page header: title, one plain sentence, and actions on the right.

```
Student, desktop                       Staff, desktop
┌───────────────────────────────┐      ┌──────┬────────────────────────┐
│ ■ UniServe  Home Services ... │      │ ■ US │ Department queue        │
├───────────────────────────────┤      │ ▶Que │ [Assigned to me | All]  │
│ Your requests                 │      │  Req │ ┌────────────────────┐ │
│ ┌ REQ-2026-000014 ──●──○──○ ┐ │      │      │ │ table with tracks  │ │
│ └───────────────────────────┘ │      │      │ └────────────────────┘ │
│ Start a request (by category) │      │ user │                        │
└───────────────────────────────┘      └──────┴────────────────────────┘
```

## 5. Review of the plan against generic defaults (frontend-design, second pass)

| First idea | Why it was generic | Revised to |
|---|---|---|
| Dark sidebar for every role | Every SaaS dashboard ships it | Sidebar only for staff and admins; students get a light top bar and phone tab bar |
| Admin dashboard of four KPI cards with sparklines | The default "big number plus gradient" treatment | A **department board**: one table, one row per department (open, waiting for assignment, oldest waiting, recently completed), plus one trend chart |
| Coloured department badges | Colour would compete with status | Pictograms on petrol sign tiles |
| Cream background with a serif display face | Named as a generated-design tell | Cool paper `#F4F6F5`, one humanist sans |
| Geist (the preset's font) | A default, not a choice | Atkinson Hyperlegible, chosen for legibility |
| Mono for small labels | A listed tell | Mono only for real codes |

## 6. Components

Built in `src/components/ui` (primitives) and `src/components/app` (UniServe parts). Compound components replace boolean props (`vercel-composition-patterns`).

| Component | Notes |
|---|---|
| `Button` | Variants `primary`, `secondary`, `quiet`, `danger`; sizes `md` (44px, the touch default) and `sm` (36px, dense desktop tables only, 44px below 1024px); `pending` state shows a spinner and "…" label, stays focusable and ignores repeat clicks and Enter |
| `Field` + `FieldLabel` (props `hint`, `error`) | Wires `id`, `aria-describedby` and `aria-invalid` into the `Input`, `Textarea` or `NativeSelect` inside it. Separate named exports, not `Field.Label`: a server component can't read properties off a client component |
| `Input`, `Textarea`, `NativeSelect` | 44px, visible label always, `spellCheck={false}` for codes |
| `Tabs` | Radix. One tab language everywhere: a petrol underline on the selected tab (the queue's view links use the same style, with the view in the URL) |
| `StatusBadge` | Icon, word and tint; never colour alone |
| `RouteTrack` | The signature; `full` and `compact` forms |
| `Timeline` | Grouped by day; creation, status, assignment and comment events |
| `PageHeader`, `Panel`, `DataTable`, `EmptyState`, `Notice`, `Skeleton`, `Toast` (static specimen until B1) | State components share one voice |
| `StudentShell`, `WorkShell`, `UserMenu`, `MobileMenu` | The two navigation models. Students reach Change password and Sign out from the account menu; staff and admins from the sidebar. The phone menu sheet closes when a link is followed |
| `TrendChart`, `DepartmentBoard` | Hand-built SVG and HTML, hover tooltips, a table view; no chart library |

## 7. Voice

- **Buttons say what happens:** "Submit request", "Start work", "Reject request", "Sign in".
- **Errors say what went wrong and what to do.** Empty states invite the next action.
- **Loading text ends in "…":** "Signing in…".

The web interface guidelines ask for Title Case on buttons, while frontend-design asks for sentence case. UniServe uses **sentence case** throughout, matching the existing documents.

## 8. Out of scope for this phase

- No dark theme in v1.0. It is not required and is listed as a later option.
- Previews use static sample data. The real pages are built in batches B1 to B8.

## 9. Review record (Design System phase)

- **Skills applied:**
  - frontend-design: concept, two-pass plan review, §5;
  - web-design-guidelines: focus, forms, touch, typography, `Intl` dates, URL state for queue views;
  - dataviz: status and series colours validated with its script; chart marks, hover and keyboard readout, table view;
  - vercel-composition-patterns: compound parts as named exports, explicit variants, no boolean modes;
  - vercel-react-best-practices: server components by default, small client islands, no layout reads in render;
  - 21st: references reviewed for shell, timeline, queue table and sign-in; `check` run on every UI file.
- **Automated checks:**
  - axe with all impacts, including best-practice, on all 7 preview states at 1280, 768 and 390: no violations;
  - no sideways scroll at any size;
  - no request leaves the machine.
- **Independent UI/UX and accessibility review:** 17 defects reported. All are fixed, among them:
  - pending buttons now block repeat submits;
  - students can sign out;
  - the phone menu closes on navigation;
  - every touch target is 44px;
  - tabs are clearly marked;
  - the chart handles empty data and labels no longer collide;
  - ages count calendar days in Cairo time.

  Its design suggestions were adopted, except row actions in the staff queue, which are decided with batch B6.
- **Open for later batches:**
  - the toaster itself (B1);
  - sign-out as a POST action (B1);
  - real data in place of the preview samples.

  Previews are served only in development, or with `UNISERVE_DESIGN_PREVIEW=1`.

## 10. Built in batch B1 (Login and Registration)

- **New parts:**
  - `AuthFrame`: the petrol panel beside sign-in and registration;
  - `PasswordInput`: show/hide toggle with `aria-pressed`, hidden again after each attempt;
  - `FormAlert`: field problems are announced as an alert and focus moves to the first invalid field; a whole-form error takes focus and is read out once;
  - `WelcomeToast`: a live region that exists before its text, slides in, pauses while hovered or focused, and sits above the phone tab bar;
  - `SignOutButton` / `SignOutIconButton`: POST forms that show progress.
- **Rules settled in B1:**
  - error summaries say "Check the field marked below." on both forms;
  - user-facing text uses curly apostrophes;
  - the `Field` `id` prop gives a control a fixed id so error-summary links can reach it;
  - the student tab bar on phones appears only once there are two or more destinations.

## 11. Built in batch B2 (Change Password)

- **`RoleShell`:** the signed-in frame for each role. It holds the role's navigation in one place. Account pages such as Change password use it with no nav entry marked.
- **Change password page:**
  - **Normal change:** inside the user's own shell, with a note that other devices will be signed out.
  - **Temporary password:** stands alone in the sign-in frame, with no navigation; signing out is the only other way out.
- **Password form:**
  - **Requirements:** listed under New password and linked to it with `aria-describedby`.
  - **Visibility toggles:** each is named after its field ("Show new password").
  - **Current password:** kept filled in when the server rejects only the new password.
  - **Password managers:** a hidden `autocomplete="username"` field holds the account's code or username.
- **`ConfirmationToast`:** generalised from the welcome toast. Each use names the query flag it removes. `PasswordChangedToast` confirms a change on the role's home page.
- **Staff and admin sidebar:** the account actions (Change password, Sign out) sit on their own row under the name, so long names and department names are no longer cut short. In the tablet rail, the icon-only actions show a label on hover and keyboard focus, like the nav.
- **`Field` hint:** now a `div`, so a hint can hold a list.


## 12. Built in batch B3 (Student Home and University Services)

- **Student Home (`/home`):** a greeting by time of day in the university's time zone, then these parts, all read from the database for the signed-in student only:
  - **Your requests:** the open count leads ("3 still open of 7 requests in all"). One share bar shows each status's share, in the status colours; four tiles give the exact count for each status, with its icon and label. The bar is hidden from screen readers; the tiles are the readable version.
  - **Notifications:** the unread count, and the five newest notifications, unread ones marked with a dot and "Unread:" for screen readers. A notification is shown only if it is addressed to the student and is about their own request.
  - **Your account:** name, student code, the date the account was made, and Change password.
  - **Recent requests:** the five newest, each with its Request Number, Service, Department, status badge and route track. The route is also told to screen readers ("In progress since 8 Dec"). They aren't links yet; request pages arrive in B4.
  - **Find a service:** one card per Service Category, opening the catalogue on that category.
  - **Phone order:** figures, notifications, account, recent requests, then categories. On wide screens notifications and account sit in the right column.
- **University services (`/services`):** active Services only, grouped by Service Category with the Department's sign.
  - **Search:** matches name, description, category and department. Every word must match, in any order; letter case, accents and punctuation are ignored ("wifi" finds "Wi-Fi").
  - **Category chips:** each shows how many matches it holds; the selected chip has `aria-current`. On phones the chips scroll sideways in one row.
  - **Without JavaScript:** a GET form and links that the server answers. With JavaScript, results follow each keystroke and the address keeps up, so a filtered view can be bookmarked. The result is announced to screen readers after typing pauses.
  - **Clear search:** keeps focus in the search box.
  - **Services that need a location:** say "You’ll say where the problem is".
- **States:** pages render with their data in one pass, without a loading skeleton (final performance phase, §20: the skeletons cost about 300 ms on every page and are removed; earlier batch notes that mention them describe what was built then); empty states for no requests, no notifications, no matches and an empty catalogue; one error screen for signed-in pages that offers Try again and never shows the error's text.
- **Student tab bar:** one column per destination, so Home and Services share the bar evenly.
- **`departmentKind`:** picks each Department's pictogram by name; an unknown Department gets a building.
- **21st design-rule check (B3):** blocked at first by the session's permission system; it then ran once with the user's approval through the permission prompt. It checked 12 files and reported one finding: `focus-outline-none` on the error screen's heading. That heading takes focus from script only and isn't in the Tab order, so hiding its outline was kept on purpose. The buttons keep the focus ring.

## 13. Built in batch B4 (Create Request and My Requests)

- **New request (`/services/[serviceId]/new`):** opened from a service card in the catalogue. Only active Services have a form; any other id is not found.
  - **The service:** its Department sign, name and description, and "Goes to <Department>", so the student sees where it will go. A side panel says what happens next.
  - **The form:** Title, Description (with a character count) and, for Services that need one, Location. Each field has a hint. Checks run in the browser and again on the server. Errors appear under each field with a summary that links to them, and focus moves to the first. Typed text is never lost, and a description pasted past its limit is explained, not cut short.
  - **Sending:** "Send request" shows "Sending your request…" and refuses a second press. The server also folds a resend of the same text within ten minutes, while the first is still Pending, into the first request.
  - **Title:** each form's tab names its service ("New request: Lighting problem").
- **My requests (`/requests`):** every Request the student has sent, and nobody else's.
  - **Confirmation:** after sending, a notice gives the Request Number and the Department, takes focus so screen readers read it, and the new row is marked New. A resend says "You already sent this request".
  - **Finding requests:** search by request number, title or service; a status chip row with counts that follow the search (`aria-current` on the selected one); sort by newest, oldest or recently updated. "Show requests" applies the search and sort together, so a sort never reloads the page by itself. Everything is kept in the address.
  - **The list:** a table on wide screens (from `lg`) and a card per request below it, from the same markup, with explicit table roles so screen readers keep the headings. Each row shows the status badge, Request Number, title, location, Service and Department, the date sent and the route track; the track's meaning is repeated in words for screen readers.
  - **Pages:** 20 per page, with Previous and Next.
  - **States:** a skeleton while loading; "You haven’t sent a request yet" with Browse services; "No requests match" with Show all requests.
- **Elsewhere:** the student navigation gains My requests. Home's Recent requests has See all, and each status tile opens My requests on that status. Catalogue services are headings whose link covers the whole card.
- **Shared fixes:** chip rows contain their screen-reader counts (they had widened phone pages); the page keeps focused fields clear of the sticky header and the phone tab bar (`scroll-padding`); the `sm` Button is 44px tall below `lg`.
- **21st design-rule check (B4):** ran once with the user's approval through the permission prompt, on 11 files, and reported two `focus-outline-none` findings. The catalogue card link's focus ring now sits on the link's own card-covering layer, so the replacement is on the same element. The My requests confirmation, which takes focus from script only and isn't in the Tab order, keeps no outline on purpose, as B3's error heading does.

## 14. Built in batch B5 (Request Details and Notifications)

- **Request details (`/requests/[requestNumber]`):** opened from My requests (the title link covers the row), from Home's recent request cards and from each notification. Follows the approved preview.
  - **Top:** back to My requests, the Request Number with its status badge, and the title as the page heading. The tab shows only the number, never a title looked up for the tab.
  - **Progress:** the full route track with dates, and one sentence on where it is: who in which Department is working on it, "Waiting for <Department> to pick it up", or that it was completed or rejected.
  - **Rejected:** a "Why it was rejected" block in the rejected tint, with the reason as written.
  - **History and comments:** the approved Timeline, grouped by day: submitted, assigned (and removed), each status change, and every comment, oldest first. The student's own entries read "You"; staff comments carry their Department, admin comments "Administrator". Students see staff names only: never usernames, employee ids or account ids.
  - **Comment box:** "Your comment" with a hint naming the Department and a character count (1 to 1,000). The same checks run in the browser and on the server; text is never lost on an error; "Post comment" shows "Posting your comment…" and refuses a second press, and the server folds an identical comment within two minutes into the first. After posting, "Comment posted" takes focus and says who was notified.
  - **Final requests:** "Closed for comments" with Browse services, in place of the box.
  - **Details panel:** Service with its sign, Department, Assigned to (or "Not assigned yet"), Location, Sent, Last updated and the description. On phones and tablets it comes after the history and the comment box (the review found that a long description pushed them screens down); the progress sentence already says who is handling it.
  - **Who can open it:** only the student who sent it. Another student's request, an unknown number and a malformed one all answer 404; staff and admins get 404 until their pages arrive in B6 and B7.
- **Notifications (`/notifications`):** newest first, 20 per page, with "<n> unread of <total>".
  - **Each notification:** a dot and a tinted row while unread, "Unread:" for screen readers, the message as a link to its request (covering the row), then the Request Number, the request's title and its age, separated by dots. The "<n> unread of <total>" line is a status region, so a change of count is read out. "Mark as read" sits on top of the row link; afterwards focus moves to that notification's link.
  - **Mark all as read:** marks only notifications up to the newest one the page showed, so one that arrives meanwhile stays unread. Afterwards focus moves to the status line, which then says "You’re all caught up".
  - **Opening a request** marks that request's notifications read, before the page is drawn, so the navigation count already agrees; the page description says so. No link to a request page prefetches, an e2e test checks that showing or hovering a link marks nothing, and a visit another site started (`Sec-Fetch-Site` cross-site or same-site) marks nothing either.
  - **Empty:** "No notifications yet" with See your requests.
- **Navigation:** students gain Notifications, with the unread count read on every page load (a white pill, "<n> unread" for screen readers). Home's notifications panel gains See all notifications, and each notification there opens its request.
- **Shared:** `Pagination` moved to `components/app` and takes an address for each page, so My requests and Notifications share it. The Timeline's comment role is optional, and each entry has an id (`event-…`) the comment confirmation returns to.
- **21st design-rule check (B5):** ran on the 13 B5 UI files with no prompt block. It reported one `focus-outline-none` on the notifications status line, which now has a visible focus ring. The remaining finding is the shared `FocusOnArrival` wrapper, kept without an outline on purpose, as in B4.
- **Independent reviews (B5):** a security review found no High or Medium defects. Fixed:
  - a comment was cut to 2,000 raw characters before cleaning, so a long padded paste could be saved shortened (now checked whole after cleaning; an absurd paste is refused with the length message);
  - another site could send a student to a request page to clear its notifications (now skipped for cross-site visits).

  A UI/UX review found no High defects. Fixed:
  - the page now says that opening a request marks its notifications read;
  - on phones the history and comment box come before the details;
  - the unread line is a status region;
  - the "Comment posted" confirmation is no longer announced twice;
  - the notification meta line has separators;
  - the empty-state wording and the row hover match Home;
  - no request link prefetches.
- **Known limitations (B5):**
  - Reloading after posting shows "Comment posted" again, like B4's confirmation.
  - The nav count pill caps at 9+, Home's at 99+.
  - Staff get Notifications in B6. *Done in B6.*
  - A student comment doesn't change the request's "Last updated".
  - "Mark all as read" uses ids, so a notification committed late with a lower id could be marked without being shown (needs two overlapping notifications for one student). *Fixed in B6.*
  - The whole-row link on a table row relies on `position: relative` on `<tr>`, which only Chromium was tested on.

## 15. Built in batch B6 (Staff Queue and Staff Request Actions)

- **Before the pages (hardening):**
  - **Permission module:** `lib/authz` holds three things: the §7 capability table (`can`); the request rules (who may view, comment on or move a request); and the query scopes. Every page and Server Action calls `requireCapability`, and `requireRole` is gone. The database repeats the actor rules in two new triggers (migration `20261214170000_actor_guards`).
  - **Sign-in races:** a sign-in may find the password hash upgraded meanwhile, because another sign-in raised the cost. It now checks the password against the new hash instead of failing. Change password does the same. It also no longer clears the account's failed sign-ins before the password is known to be current.
  - **Notifications:** "Mark all as read" waits for any notification still being written, so it never marks one the page didn't show. The nav count, Home and Notifications all count through the same scope.
- **Queue (`/queue`, staff):** follows the approved preview.
  - **Header:** "<Department> queue", then two link tabs with their own addresses, each with its open count: "Assigned to me" (the default) and "My department". A summary line gives three numbers: how many are open, how many are assigned to the viewer, and how many nobody has yet ("an administrator assigns them").
  - **Filters:** a GET form with four parts:
    - search by number, title, service, student name or code;
    - Status: Open by default, then each status and All, with counts;
    - Sort: Waiting longest by default, Newest, Recently updated;
    - Show requests, which applies them.

    My department adds "Only requests nobody is assigned to yet".
  - **List:** the My Requests table pattern (cards below `lg`), with five columns:
    - **Request:** number, title (the link covers the row), service;
    - **Student:** name and code;
    - **Status:** badge and route track;
    - **Assigned to:** "You" with an icon, a name, or a dashed "Not assigned yet" chip (never colour alone);
    - **Sent:** the age, the full date for screen readers, and "Closed <date>" for final requests.

    20 per page.
  - **States:**
    - a skeleton while loading;
    - "Nothing open is assigned to you", with See your department;
    - "Your department’s queue is empty";
    - "No requests match", with Clear the filters.
- **Request details for staff (`/requests/[n]`):** the same page students see. The Queue is the current nav item and the back link.
  - **Progress sentence:** one of
    - "Assigned to you."
    - "You’re working on it."
    - "<Name> has this request. Only they can change its status or comment."
    - "Not assigned yet."
  - **Next step** (the assignee only). The hint says what can't be undone and that the student is notified.
    - **Start work:** one press.
    - **Mark completed:** opens "Mark this request completed?" with "Yes, mark completed". Focus moves to the question; Cancel returns it to the button.
    - **Reject request:** opens "Reason for rejecting" (5 to 500 characters, counted) with a danger "Reject request". The reason is checked in the browser and on the server, and errors take focus.
  - **After a change:** "Status changed to <status>" takes focus and says the student got a notification. A page that is out of date gets "This request was updated by someone else" with "Reload this request", and its buttons are hidden until the reload.
  - **Comments:**
    - the assignee gets the comment box ("<student> will get a notification and can reply here");
    - colleagues see "Only the assigned staff member can comment";
    - final requests are closed for comments, with no Browse services for staff.
  - **Details:** a Student row (name and code) comes first, and Assigned to reads "You".
  - **Who can open it:** staff of the request's Department. Another Department's request answers 404 like an unknown one. Admins still get 404 until B7.
- **Notifications for staff:** the Notifications nav item shows "<n> unread". The page copy names students' replies, and the empty state offers Open your queue.
- **21st design-rule check (B6):** ran on the queue components, the queue page and skeleton, the status panel and the new request-page markup. It reported one `focus-outline-none` on the confirmation question, where focus is moved; that now has a focus ring. A second run on the changed parts found nothing.
- **Independent reviews (B6):** a security review found no High or Medium issues. From its Low findings:
  - **Fixed:** the creation and comment triggers now also require an active student with an open university record.
  - **Fixed:** change password no longer clears failed sign-ins before the hash check.
  - **Kept as a limitation:** the database doesn't require a history row for every change of a request's status or assignee. The app always writes both in one transaction, and tests check it.

  A UI/UX review found no High defects. Fixed:
  - an old error no longer stays after Cancel;
  - an out-of-date page offers "Reload this request" and hides its buttons;
  - the "Waiting since" column is now "Sent", with the full date for every reader and "Closed <date>" for final requests;
  - Post comment is full width on phones;
  - the filter grid has no gap at tablet width;
  - the reason field is marked required;
  - the hint names what can't be undone.

  Kept as suggestions:
  - status chips instead of the select (the approved preview uses a select);
  - keeping the status filter across tabs;
  - drawing the tabs outside the loading skeleton.
- **Known limitations (B6):**
  - Admins can't open requests, assign them or change statuses yet (B7). With no admin pages, requests reach a staff member only through the seed.
  - The database doesn't check that every change of status or assignee comes with its history row (see above).
  - "Status changed" and "Comment posted" show again on reload, because the address keeps the flag (as in B4 and B5).
  - Switching tabs resets the status filter; the search is kept.
  - Staff aren't notified when an admin assigns them a request until assignment exists (B7).

## 16. Built in batch B7 (Admin Dashboard and Request Management)

- **Before the pages (hardening):**
  - **Timeline enforced by the database:** migration `20261214200000_timeline_matches_request` adds deferred constraint triggers. Every request needs its CREATED row; every status change needs a STATUS_CHANGED row with the same old and new status; every assignee change needs an ASSIGNED (or UNASSIGNED) row naming the new assignee; all in the same transaction. A timeline row must belong to a request changed in that transaction, and a request has exactly one CREATED row. The B6 limitation "no database check for history rows" is closed.
  - **Permission module review:** the §7 table gains `viewDashboard` (admin only). The request rules gain `canAssign` (an admin, while the request is open) and `canBeAssigned` (an active staff member of the request's own Department). Admins now pass the existing status and comment actions, which the rules already allowed (§7). No other permission was added; account management stays in B8.
  - **Search wildcards:** `%` and `_` in any search are plain characters now (`lib/search.ts`), in My Requests, the queue and All requests.
  - **One-time notices:** "Sent", "Already sent", "Status changed", "Comment posted" and the new "Assigned to" remove their flag from the address once shown, so a reload doesn't show them again.
- **Overview (`/admin`, admin only):** follows the approved preview, with every figure read from PostgreSQL when the page loads.
  - **Figures:** "Open now" (Pending, In progress) and "Closed in the last 30 days" (Completed, Rejected, from the timeline's dates). Each label opens All requests filtered to it.
  - **Summary line:** how many open requests nobody is assigned to, with "Show them"; requests in all; accounts by role, active and deactivated.
  - **Departments:** the department board. A name opens its open requests; the "Not assigned" number opens its unassigned ones. The last column adds the typical time to complete: the median days from sending to completion, over the last 90 days, or "No recent completions".
  - **Weekly flow:** the trend chart with real data, eight weeks Monday to Sunday, with its table view.
  - **Waiting longest:** the five oldest open requests nobody has, each with "Assign staff", which opens the request at its assignment panel.
  - **Service categories:** a table of open, completed, rejected and all requests per category, each row with a bar of the three outcomes (legend; numbers always written; on phones the bar sits under the name). A name opens that category's requests.
  - **States:** a skeleton that keeps the page heading; "Nothing is waiting"; empty departments and categories.
- **All requests (`/admin/requests`, admin only):** the queue's table and cards for every Department, with the Department after the service.
  - **Filters (GET form, every view has its address):** search by number, title, service, student name or code, or the assignee's name; Status with counts (Open by default); Department; Service category (with its Department); Assigned to (anyone, not assigned yet, assigned); Sort (Waiting longest, Newest, Recently updated). 20 a page.
  - **States:** a skeleton; "No requests match" with Clear the filters; "Nothing is open".
- **Request details for admins (`/requests/[n]`):** the same page. All requests is the current nav item and the back link.
  - **Progress sentence:** who has it and whether they started, or "Not assigned yet. Assign it to someone in <Department> so work can start, or reject it with a reason."
  - **Assign / Reassign panel** (open requests only, `#assign`): a list of the Department's active staff only, each with their open requests, leaving out whoever has it now. The hint says the student and the chosen person get a notification. Nothing chosen: "Choose who should handle it." beside the list, which takes focus. After it: "Assigned to <name>", which takes focus. A page that is out of date gets "This request was assigned by someone else" with "Reload this request"; it is never applied on top. A Department with nobody else active says so instead of showing an empty list.
  - **Next step:** the staff panel with admin wording ("Mark in progress" instead of "Start work"); it names everyone notified: the student and, if there is one, the assignee.
  - **Comments:** "<student> and <assignee> will get a notification."
- **How assignment works (`features/requests/assign-request.ts`):** one transaction locks the admin's account and the request, checks the rules again, reads the chosen staff member under lock, and updates the request only if it still has the assignee the page showed. It writes the ASSIGNED timeline row, notifies the new assignee and the student (not the previous assignee, §6.6) and records `REQUEST_ASSIGNED` in the audit log. A repeat of the same assignment by the same admin within two minutes (a double click) is answered as done, not as a conflict.
- **21st design-rule check (B7):** ran on the assign panel, the category table, the department board, the filters, the Overview's figures and links, and both skeletons. It found nothing. It ran again after the review fixes on the rewritten category table and the skeletons, and found nothing.
- **Independent reviews (B7):**
  - **Security:** no High or Medium issues. Two Lows, both fixed test-first:
    - a request inserted with an assignee already set would skip the assignment's timeline row; the database now requires a new request to be unassigned;
    - a request sent or completed after the moment the figures are read could fall past the last week and break the weekly flow; both weekly queries now stop at the end of the current week.

    Noted for B8: moving a staff member to another department isn't blocked while they have open requests (account management is B8).
  - **UI/UX:** twelve confirmed defects, all fixed:
    - "Closed in the last 30 days" figures open a list of exactly those requests (a new `closed=30d` filter, with "Show them from any time");
    - one colour, one status: the category bars use the board's Pending and In progress colours;
    - the weekly flow names each line's end ("Submitted 4") and says the last week is this week so far;
    - "Assign staff" puts focus on the staff list;
    - "Reload this request" is a real page load, so focus is never lost;
    - the admin hint says "Marking it in progress", drops "either way" when there is one choice, and the completion question names everyone told;
    - the typical time states its 90-day window and shows "under 1 day";
    - the department board has a colour legend;
    - the category table's bar column is hidden from assistive tech, and phones get a stacked list;
    - the All requests skeleton matches its form;
    - the "Assigned to" notice shows only while the chosen person still has the request.

    Also taken from its suggestions: the figure links say their number and time scope; categories are grouped by department in the filter; the Overview skeleton keeps its heading outside the live region; and the student is told "Your request … is now in progress" when an admin moves it, not that the admin started work.
  - Found while testing: choosing a staff member before the page finished loading could be wiped on hydration; the list is now read from the form. The department board keyed its rows by icon type, so departments sharing an icon had duplicate keys; it now keys by name.
- **Tests (B7):**
  - `history-guard` (11): the database refuses requests and changes without their timeline rows.
  - `assignment` (15): roles, inactive and other-department staff, closed requests, stale pages, double clicks, two admins at once, rollback.
  - `b7-actions-auth` (8): direct calls to the assign action by every role, forged cookies and fields.
  - `admin` (16): every dashboard figure and the All requests list against rows written in the test.
  - `admin.spec.ts` (8 at each of three sizes): the Overview against the database (compared only when two reads around the page agree, because other specs change data in parallel), All requests, assignment, a stale second assignment, status change and reassignment, comments, and that students and staff get 404.
- **Limitations from earlier batches, reconciled:**
  - **Fixed in B7:** the database doesn't check history rows (B6); `%` and `_` acted as wildcards (B4); one-time notices came back on reload (B4 to B6); admins couldn't open, assign or change requests (B6); staff weren't notified when assigned (B6).
  - **Kept:**
    - the nav count caps at 9+ and Home's at 99+;
    - a student's comment doesn't change "Last updated" (a design decision);
    - the table-row link was tested only in Chromium;
    - TRUNCATE bypasses the triggers (used only by the test reset);
    - the app's database role owns its tables;
    - request numbers stop at 999,999 in total (one global sequence, not per year; corrected in the security audit);
    - registration has no second factor (an accepted risk in the spec);
    - the B2 hash guard has no test of its own;
    - repeat windows use the app's clock;
    - switching queue tabs resets the status filter;
    - the queue skeleton hides the tabs.
  - **New in B7:**
    - the timeline triggers rely on the app never using savepoints (a change rolled back to a savepoint could leave a row that looks current);
    - the previous assignee isn't told about a reassignment (spec §6.6);
    - the GET filter forms put empty fields in the address (`department=&category=`);
    - Services and Users, account management, password resets and lockout clearing are B8.

## 17. Built in batch B8 (Admin Account Management)

- **Before the pages (hardening):**
  - **Rules review:** every authentication and permission rule was read again before building. Account management uses the existing `manageServicesAndUsers` capability (admin only, §7); what an admin may do to one account lives in `lib/authz/account-rules.ts`, shared by the page and the Server Actions. No other permission was added.
  - **The last active admin, kept by the database:** migration `20261215090000_account_guards` adds a deferred constraint trigger that refuses any change leaving no active admin. Every account change and the trigger take the same advisory lock first, so two admins deactivating each other at once leave exactly one active.
  - **Sessions ended by the database:** the same migration deletes a user's sessions whenever their account is deactivated or their role changes, whatever code made the change.
  - **Savepoints (the B7 limitation, closed):** the timeline triggers no longer compare a row's writer with the top-level transaction id. A row counts as written in this transaction when its writer is still in progress, which also covers rows written inside a savepoint; a row rolled back to a savepoint can't vouch for a change.
- **Users (`/admin/users`, admin only):** every account, 20 a page.
  - **Filters (GET form, every view has its address):** search by name, username, student code or employee ID (`%` and `_` are plain characters); Role with counts; Status (active, deactivated, temporary password); Department; Sort (name, newest, oldest).
  - **Table:** name and username (or student code, in mono), role and department, status badges, created date. The name's link covers the row. On phones and tablets each row becomes a card.
  - **Status badges, always icon and words:** Active, Deactivated, Temporary password, "Sign-in locked until 14:05".
  - **Create account (`?create=1`, the header button):** a panel above the list. Role as two choices (Staff member, Admin); full name; username (with its rules); department and employee ID for a staff member only; a temporary password with show and hide. Students aren't created here: they register with their student code. A refused form lists every problem, moves focus to the first, keeps what was typed and never the password.
  - **States:** a skeleton matching the form; "No accounts match" with Clear the filters; "No accounts yet".
- **Account (`/admin/users/[id]`, admin only):** the name and badges; Details (role, username or student code, department, employee ID, open requests assigned, created, last signed in); Account history (the last 10 account events and who made them); and "Manage this account".
  - **Actions, each confirmed in a dialog** (Radix AlertDialog: focus stays inside, Escape and Cancel close it, it can't close while saving, and focus returns to its button). On phones the dialog is a bottom sheet. Each dialog says what will happen first:
    - **Reset password:** a temporary password; every session they have ends; they must choose their own when they sign in.
    - **Clear sign-in lockout** (only while they're locked out): ends the 15-minute pause at once.
    - **Make admin / Make staff member:** a staff member leaves their department, and their open requests go back to its queue, unassigned; an admin made a staff member needs a department and an employee ID. Both sign the person out.
    - **Deactivate account** (red): signs them out and says how many open requests go back to the queue. **Activate account** brings it back.
  - Errors stay in the dialog: the first problem field takes focus; a change someone else made first says so with "Reload this account".
  - **Your own account** offers only "Change your password", so an admin can't deactivate or demote themselves, and the list marks their row "(you)". **The last active admin** can't be deactivated or made staff by anyone: the server refuses ("UniServe always keeps an active admin…"), and so does the database.
  - **After a change,** a notice ("Password reset", "Account deactivated" and so on) takes focus, says what the admin should do next, and leaves the address once shown. It appears only while the account still looks that way.
- **Navigation:** admins get **Users** after All requests. The Overview's account line links to it ("Manage accounts").
- **Integrity rules (database floor under the app):**
  - A staff member's department can't change, and a deactivation or role change is refused while they still hold open requests (both from the init migrations). The app therefore unassigns their open requests first, in the same transaction, recording UNASSIGNED on each timeline, so nothing is left assigned to someone who can't work on it.
  - User rows can't be deleted at all, so B8 has no delete action (and none was in the spec).
  - Locks are always taken in one order: the admin advisory lock, the acting admin (`FOR SHARE`), then the account (`FOR NO KEY UPDATE`).
  - Every change is written to the audit log (`ACCOUNT_CREATED`, `PASSWORD_RESET`, `USER_ACTIVATED`, `USER_DEACTIVATED`, `ROLE_CHANGED`, `LOCKOUT_CLEARED`) with the acting admin. No password, hash or token is ever logged, returned to a form or shown.
- **Independent security review (B8), all confirmed findings fixed test-first:**
  - **Deadlock (medium):** deactivating a staff member while an admin changed the status of one of their requests could deadlock. The account was locked `FOR UPDATE`, which conflicts with the `KEY SHARE` lock taken by the notification's foreign key. A test reproduced PostgreSQL's `40P01 deadlock detected`. The account is now locked `FOR NO KEY UPDATE`, and the test passes.
  - **Acting admin on a temporary password (low):** an admin whose password was reset while their session stayed open could still finish an account action through a direct call. `lockAdmin` now also refuses an admin who must change their password. A test was red before the change.
  - **Not a defect:** "account deletion isn't covered by the last-admin trigger". User rows can't be deleted at all (`User_keep`).
- **Independent UI/UX review (B8):**
  - **Fixed:**
    - a dialog reopened with the previous attempt's errors (the form now lives inside the dialog and starts afresh);
    - a refused create form cleared the password without saying so ("Type the temporary password again.");
    - focus was lost when opening Create account (its heading now takes focus);
    - dialogs now start on their question;
    - dialog field problems are summarised with their labels;
    - the phone sheet respects the safe area and doesn't scroll the page behind it;
    - dates and times use tabular numbers;
    - the self-account and last-admin wording is plainer;
    - an unreachable last-admin note was removed;
    - the admin's own row says "(you)";
    - usernames and employee IDs are marked `translate="no"`;
    - department and employee ID survive switching role back and forth;
    - the lockout copy follows the real lockout length.
  - **Not changed:** the "busy" error wording (kept identical to sign-in's). Suggestions not taken: a "locked" status filter, per-account tab titles, and "Clear the filters" beside the count.
- **21st check:** all 11 B8 UI files, sent with their full content, after the last UI change. It found 1 error and nothing else:
  - `outline-none` on the role radio (`create-account-form.tsx`). Judged a false positive: the label around it draws the ring (`has-focus-visible:ring-[3px]`), so focus stays visible, and keeping the radio's own outline would draw a second ring. Kept as is.
  - The earlier finding, the dialog's missing focus ring, was fixed before this run.
- **Found by the regression:** the B7 Overview test compared system-wide figures with the database while other projects were still changing requests. On the first B8 run, every retry in its 60 seconds overlapped a change (one request moved from Pending to Completed between the two reads). This was a test-scheduling problem, not an app defect.
  - The exact comparison now runs in a `quiet` Playwright project that depends on desktop, tablet and mobile, so it starts only after every writer has finished.
  - The per-size Overview test still checks the page, its accessibility and its links, and that the figures are shown in the right form.
  - A screenshot write failed once with Windows `UNKNOWN: open …png`: a scanner briefly held a file written moments before, and the test's own checks had passed. The capture helper now takes the picture into memory and retries the write up to five times on `UNKNOWN`, `EBUSY` or `EPERM`.
  - The B7 stale-assignment test failed twice under the heavier B8 suite. The trace showed `selectOption` choosing nothing: the test read the staff list before the streamed panel arrived, found no option and chose the placeholder, which the form rightly refused. Two theories were tested and ruled out first. React's hydration code leaves a select's choice alone, and a probe that chose before hydration 15 times kept the choice every time. The test now waits for the person's option before choosing. The app was not changed.
- **Found in the screenshots:** the "Make staff member" dialog listed its problems as "Employee ID", then "Department", the reverse of the fields, while focus went to Department. The summary now follows the order of the fields. The e2e test was red first, and the 21st check of the changed file found nothing.
- **Tests (B8):**
  - `accounts` (26): create, reset, deactivate and activate, role changes, and lockout clearing; duplicates and unknown departments; password policy and temporary passwords; sessions ended; concurrency (same username at once, two admins deactivating or demoting each other); rollback part-way; the deadlock; and an acting admin on a temporary password.
  - `account-guards` (8): the database triggers for the last admin (including two concurrent transactions) and for ending sessions.
  - `users-list` (9): search, filters, sorting, paging and counts, against rows written in the test.
  - `b8-actions-auth` (6): direct calls to every account action: signed out, student, staff, an admin on a temporary password, a deactivated admin, and forged fields.
  - `history-guard` (14, +3): the savepoint cases.
  - `account-rules` (16) and `users-params` (3): unit rules.
  - `users.spec.ts` (9 at each of three sizes): the list, search, filters and paging with axe; students and staff get 404; one's own account; creating an account; reset; deactivate; activate; clear lockout; and role changes, each checked in the database.
- **Limitations, reconciled (none removed silently):**
  - **Closed in B8:**
    - the timeline triggers' reliance on no savepoints (B7);
    - "Services and Users, account management, password resets and lockout clearing are B8": done, except Services (below).
  - **Still open:**
    - **US-12, Manage University Services (`/admin/services`), is not built.** Admins can't create, edit, activate or deactivate services; the seed sets them. See `docs/requirements-coverage.md`. Proposed as a separate batch.
    - From B7: the previous assignee isn't told about a reassignment (spec §6.6); the GET filter forms put empty fields in the address. The Users filters do the same.
    - From earlier batches, unchanged:
      - the nav count caps at 9+ and Home's at 99+;
      - a student's comment doesn't change "Last updated";
      - the table-row link was tested only in Chromium;
      - TRUNCATE bypasses the triggers (used only by the test reset);
      - the app's database role owns its tables;
      - request numbers stop at 999,999 in total (one global sequence, not per year; corrected in the security audit);
      - registration has no second factor;
      - the B2 hash guard has no test of its own;
      - repeat windows use the app's clock;
      - switching queue tabs resets the status filter;
      - the queue skeleton hides the tabs.
  - **New in B8:**
    - an admin can't change a staff member's department; it's fixed by the database, by design. Making them an admin and then staff again gives them a new department.
    - the account history shows the last 10 events only;
    - the 21st false positive above;
    - no "locked" status filter (a review suggestion);
    - the account page's tab title is "Account", not the person's name.

## 18. Built in batch B9 (Admin Service Management)

- **Before the pages (rules review):** the services rules were read again in the requirements (BFR-01), US-12, the design (§5, §8.1) and the schema. Service management uses the existing `manageServicesAndUsers` capability (admin only, §7). What an admin may do to one service lives in `lib/authz/service-rules.ts`, shared by the page and the Server Actions. No other permission was added. The database already kept three rules from the init migration: a service can't be deleted (`Service_keep`), its category can't change once it has requests (`Service_category_guard`), and a request can't be created for an inactive service.
- **Migration `20261215120000_service_guards`:** a service name must be stored trimmed (CHECK), and is unique in its category whatever the letter case (an index on `(categoryId, lower(name))`). The app checks the same rule first, and turns a lost race into the same field error.
- **Services (`/admin/services`, admin only):** every service, deactivated ones too, 20 a page.
  - **Filters (GET form, every view has its address):** search by name, description, category or department (`%` and `_` are plain characters); Status with counts that follow the other filters; Department; Category; Sort (name, most requested, newest, recently changed).
  - **Table:** name and a two-line description; category over department; "N open" over "N requests in all", or "No requests yet"; status badges. The name's link covers the row. On phones and tablets each row becomes a card.
  - **Badges, always icon and words:** Active (the completed tone), Deactivated (neutral), and the quiet "Asks for a location".
  - **Create service (`?create=1`, the header button):** a panel above the list, whose heading takes focus. It holds name, description, category (grouped by department, which follows from the category) and "Ask students for a location". The browser checks the same rules as the server before sending. A refused form lists every problem, moves focus to the first and keeps what was typed.
  - **States:** a skeleton matching the page; "No services match" with Clear the filters; "No services yet" with Create service.
- **Service (`/admin/services/[id]`, admin only):** name, category and department, and badges. **Availability** comes first on every screen size and holds what students see, the open and total requests, the activation button and "See its requests". Next comes **Edit service** (on wide screens it sits on the left), then **History**: the last 10 service changes, who made them and which fields changed.
  - **Deactivate service** (red, confirmed in the shared dialog, now `components/app/action-dialog.tsx`) says what happens first: students stop seeing it and can't send new requests, its open request or requests stay as they are and are worked to the end, and nothing is deleted. **Activate service** says where students will find it again.
  - **The category is fixed once a service has requests**, because they would move to another department. The select is disabled, with the reason and what to do instead ("create a new service in the other category"). The server refuses such a change too, and so does the database.
  - **Edits made from an older page are refused** ("This service has changed since the page loaded") using the service's last-change time. The form hides its button and offers "Reload this service".
  - **After a change,** a notice (Service created, Changes saved, Nothing to save, Service activated, Service deactivated) takes focus and leaves the address once shown. It appears only while the service still looks that way.
- **Navigation:** admins get **Services** after All requests.
- **What a change does to existing requests:** a request keeps its own title, description and location; it shows the service's current name. Turning "Ask students for a location" on or off changes only new requests. Deactivating hides the service from the catalogue and refuses new requests (`/services/[id]/new` is not found). The student still sees their request, and staff still start, complete or reject it.
- **Concurrency:** every change locks the acting admin (`FOR SHARE`, as for accounts, through the shared `lockAdmin`), then the service (`FOR UPDATE`). A student sending a request locks the service `FOR SHARE`, so a deactivation or category check waits for a request being written, and a request waits for a deactivation. Tests hold one side open and check the other waits.
- **Audit:** `SERVICE_CREATED` (the name), `SERVICE_UPDATED` (which fields changed), `SERVICE_ACTIVATED` and `SERVICE_DEACTIVATED` (how many requests were still open), written in the same transaction as the change, with the acting admin.
- **Independent security review (B9):** no confirmed defects. It checked authorization at three layers, mass assignment, injection, redirects, validation, the category and inactive rules in both app and database, deletion, audit, optimistic concurrency, lock order against every other path, and moving `lockAdmin` (B8 behaviour unchanged).
  - **Taken, test-first:** names and descriptions now refuse invisible format characters (zero-width spaces, direction overrides). Before, a name with one hidden inside passed the duplicate check while looking the same as another. The unit test was red before the change.
  - **Recorded, not changed:** the version check uses the app clock's milliseconds (two writes in the same millisecond are not a real risk on one local server); the audit records which fields changed, not the old values; a database trigger refusal that the app's own locks already prevent would show as an error page.
- **Independent UI/UX review (B9):**
  - **Fixed:**
    - "See its requests" searched All requests by name only; it now also selects the service's category, where its name is unique (see limitations);
    - the "changed since the page loaded" message ran its reload link into the sentence (in the service form and in the shared dialog, so B8's "Reload this account" is fixed too);
    - the locked-category hint says "Can't be changed" instead of "Fixed";
    - the deactivated state says "Open requests stay with staff until they're finished";
    - the history says "Created" like its other entries.
  - **Suggestions not taken:** read-only fields after a stale refusal; a focusable locked category; grouped categories in the filter; a warning before leaving unsaved edits; per-service tab titles; links in the error summary (B8 has the same).
- **21st check:** all 9 B9 UI files, sent with their full content, then `action-dialog.tsx` after its last change. One error: `outline-none` on the location checkbox. Like B8's role radio, it is a false positive: the label around it draws the ring (`has-focus-visible:ring-[3px]`). Kept as is.
- **Found while testing:**
  - **Filling a field before React hydrates.** A test that filled the description of a page opened in a second browser sometimes saved the new text with the old text after it. On a refused form the fields are remounted, and React sets a textarea's default value during hydration. A `fill()` that runs first loses its selection, so the typed text lands in front of the old text. People can't type before hydration, so this is a test race, not an app defect. The service tests now wait until React has hydrated the forms before typing.
  - **A duplicate-name test leaned on a service another test deactivates.** The message then rightly changed to "A deactivated service in this category has this name. Activate it instead". The test now uses a service no test deactivates.
- **Tests (B9):**
  - `service-input` (9), `services-params` and `service-rules`: unit rules.
  - `services` (29): creating, editing and activation; duplicates in any letter case, in the same and another category, and against a deactivated service; the category rule; stale edits; the list's search, filters, counts, sorting and pages; history; concurrency with a request being sent; and requests of a deactivated service worked to Completed.
  - `service-guards` (6): the migration's database rules and the init triggers. Three were red with the migration held back.
  - `b9-actions-auth` (7): direct calls to every service action, by someone signed out, a student, a staff member, an admin on a temporary password and a deactivated admin, plus forged ids.
  - `services.spec.ts` (7 at each of three sizes): the list and filters with axe; 404 for students and staff; creating (every mistake, a duplicate, success, the student catalogue); editing and moving a service without requests; the locked category; the stale race; deactivating (cancel, confirm, the catalogue, the request page, "See its requests", staff finishing the request, the database); activating. Each is checked in the database.
- **Verification after the last code change:** unit and integration 540 of 540 (48 files); the full B1–B9 browser regression twice in a row on freshly seeded test data, 340 of 340 each time, with screenshots in `docs/screenshots/b9-services` (desktop, tablet, phone); production build, Prettier, ESLint and typecheck clean; `npm audit` and `npm audit --omit=dev` found 0 vulnerabilities; the `.env` guard and a secret scan of every changed file found nothing.
- **Playwright:** the B9 spec runs in its own `services-desktop`, `services-tablet` and `services-mobile` projects, after the size projects, because it changes the shared catalogue the B3 and B4 tests read. The `quiet` project now waits for all six.
- **Limitations, reconciled (none removed silently):**
  - **Closed in B9:** US-12 (Manage University Services), the open item from B8, is built; BFR-01 is complete (see `docs/requirements-coverage.md`).
  - **New in B9:**
    - departments and categories aren't edited in the app; they are set up with the university (seed data), by design;
    - a request shows the service's current name after a rename; the old name is in the audit log's field list, not its value;
    - "See its requests" searches by name within the category, so it can also list a request in that category whose title contains the name;
    - the service history shows the last 10 changes, and its tab title is "Service";
    - the 21st false positive above.
  - **Still open from earlier batches, unchanged:**
    - from B8: no "locked" status filter, and the account tab title is "Account";
    - from B7: the previous assignee isn't told about a reassignment (spec §6.6); the GET filter forms put empty fields in the address (Services does the same);
    - from earlier: the nav count caps at 9+ and Home's at 99+; a student's comment doesn't change "Last updated"; the table-row link was tested only in Chromium; TRUNCATE bypasses the triggers (used only by the test reset); the app's database role owns its tables; request numbers stop at 999,999 in total (one global sequence, not per year; corrected in the security audit); registration has no second factor; the B2 hash guard has no test of its own; repeat windows use the app's clock; switching queue tabs resets the status filter; the queue skeleton hides the tabs.
  - **Migrations to apply to the main database** (not applied: they need the owner's approval), with `npm run db:migrate`: B6 `20261214170000_actor_guards`, B7 `20261214200000_timeline_matches_request`, B8 `20261215090000_account_guards`, B9 `20261215120000_service_guards`.

## 19. Final Security Hardening

The full audit, its findings (F1 to F14), the evidence and the decisions still needed are in `docs/security-audit.md`. No page was redesigned. One visible change: All requests can show one service exactly, `?service=<id>`. It is reached from a service's "See its requests" and shown as a line "Only requests for {service}. Show every service", like the existing 30-day line.

- **Limitations from B1 to B9, classified (none removed silently):**
  - **Fixed:**
    - TRUNCATE bypassing the triggers (F2);
    - the B2 hash guard without a test (F4, now stricter too);
    - "See its requests" matching by name (F8);
    - the old service name missing from the audit log (F9).
  - **Corrected:** request numbers stop at 999,999 *in total*, not per year (F12). What to do about it is a business decision (security audit §7).
  - **Security weaknesses needing an architectural decision:**
    - the app's database role owns its tables (F11);
    - throttling without a proxy (F10).
  - **Deployment-dependent:**
    - repeat windows use the app's clock (one clock on one computer; NTP otherwise);
    - local rate limiting (`TRUSTED_PROXY_HOPS` behind a proxy);
    - HTTPS, HSTS and CSP.
  - **Accepted design:**
    - the 9+ and 99+ notification counts;
    - a request showing its service's current name;
    - registration with no second factor (not identity verification; security audit §6);
    - the rest of the earlier UI limitations listed in §18, unchanged.
  - **Optional improvement:** an automated error-state test; the error page was checked by reading it.
- **New in this phase:**
  - the design previews call their gate on every page (F1), since a production build streamed preview content inside its 404;
  - a record closing during a sign-in can no longer leave a session behind (F15).
- **Migration to apply to the main database** (not applied: it needs the owner's approval), with `npm run db:migrate`, after B6 to B9's: `20261215160000_security_hardening`.

## 20. Final performance optimization (2026-12-15)

- **Measured** on the production build with `scripts/measure-performance.ts`; the before and after figures are in `docs/performance/`.
- **Loading skeletons removed** from the signed-in pages:
  - React reveals streamed content about 300 ms after a placeholder shows;
  - here the data is ready in 10 to 40 ms;
  - so pages now render with their data, and appear 230 to 270 ms sooner;
  - the page layouts, components and wording are unchanged.
- **No change needed** to the database indexes, queries, caching or client bundles (findings in `docs/performance/README.md`).
