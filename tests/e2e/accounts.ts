/**
 * Accounts the end-to-end setup creates in the test database, one set per Playwright
 * project, so parallel projects never share a lockout counter or a registration.
 */
export const PROJECTS = ["desktop", "tablet", "mobile"] as const;

export function accountsFor(project: string) {
  const i = Math.max(0, PROJECTS.indexOf(project as (typeof PROJECTS)[number]));
  return {
    student: { code: `E2ESTUDENT${i}`, name: `Rana Fouad ${"ABC"[i]}` },
    staff: { username: `e2e.staff.${project}`, name: `Tamer Ezz ${"ABC"[i]}` },
    admin: { username: `e2e.admin.${project}`, name: `Dina Lotfy ${"ABC"[i]}` },
    temporary: { username: `e2e.temp.${project}`, name: `Sherif Adly ${"ABC"[i]}` },
    inactiveStaff: { username: `e2e.gone.${project}` },
    lockout: { username: `e2e.lock.${project}` },
    freeCodes: [1, 2, 3, 4].map((n) => `E2EFREE${i}${n}`),
    freeName: (n: number) => `Nour Hamdy ${"ABC"[i]}${n}`,
    inactiveCode: `E2EINACTIVE${i}`,
    // Batch B2: each test that changes a password has an account of its own.
    passwordChange: {
      student: { code: `E2EPWSTU${i}`, name: `Karim Saad ${"ABC"[i]}` },
      race: { code: `E2EPWRACE${i}`, name: `Laila Nabil ${"ABC"[i]}` },
      staff: { username: `e2e.pwstaff.${project}`, name: `Hany Fawzy ${"ABC"[i]}` },
      admin: { username: `e2e.pwadmin.${project}`, name: `Mona Sabry ${"ABC"[i]}` },
      temporary: { username: `e2e.pwtemp.${project}`, name: `Yasser Adel ${"ABC"[i]}` },
      unchanged: { username: `e2e.pwkeep.${project}`, name: `Salma Gaber ${"ABC"[i]}` },
      guessed: { username: `e2e.pwguess.${project}`, name: `Omar Zaki ${"ABC"[i]}` },
    },
    // Batch B3: a student with requests in every status, one with none, and one whose
    // requests the others must never see.
    home: {
      busy: { code: `E2EHOMEBUSY${i}`, name: `Hala Mansour ${"ABC"[i]}` },
      empty: { code: `E2EHOMEEMPTY${i}`, name: `Adam Wahba ${"ABC"[i]}` },
      other: { code: `E2EHOMEOTHER${i}`, name: `Reem Halim ${"ABC"[i]}` },
    },
    // Batch B4: a student who sends new requests, one with a long list, one with none.
    requests: {
      sender: { code: `E2EREQSEND${i}`, name: `Nadia Fikry ${"ABC"[i]}` },
      lister: { code: `E2EREQLIST${i}`, name: `Wael Rashed ${"ABC"[i]}` },
      none: { code: `E2EREQNONE${i}`, name: `Yara Selim ${"ABC"[i]}` },
    },
    // Batch B5: request details and notifications. Each test that changes something has an
    // account of its own; "owner" has a request every other student must never see.
    details: {
      reader: { code: `E2EDETREAD${i}`, name: `Samir Naguib ${"ABC"[i]}` },
      commenter: { code: `E2EDETCOMM${i}`, name: `Heba Kamal ${"ABC"[i]}` },
      owner: { code: `E2EDETOWNER${i}`, name: `Ola Ragab ${"ABC"[i]}` },
    },
    notifications: {
      list: { code: `E2ENOTELIST${i}`, name: `Fady Mikhail ${"ABC"[i]}` },
      markOne: { code: `E2ENOTEONE${i}`, name: `Dalia Sherif ${"ABC"[i]}` },
      markAll: { code: `E2ENOTEALL${i}`, name: `Tarek Amin ${"ABC"[i]}` },
      open: { code: `E2ENOTEOPEN${i}`, name: `Mai Ezzat ${"ABC"[i]}` },
      empty: { code: `E2ENOTENONE${i}`, name: `Ziad Fahmy ${"ABC"[i]}` },
    },
    // Batch B6: two departments of their own, so the queue's counts never move under a test.
    // Queue Desk is only read; Works Desk is where statuses change. Each desk's staff are the
    // other desk's outsiders.
    queue: {
      desk: `Queue Desk ${"ABC"[i]}`,
      works: `Works Desk ${"ABC"[i]}`,
      student: { code: `E2EQUEUESTU${i}`, name: `Mariam Adel ${"ABC"[i]}` },
      reader: { username: `e2e.queue.${project}`, name: `Amr Shawky ${"ABC"[i]}` },
      peer: { username: `e2e.peer.${project}`, name: `Khaled Nour ${"ABC"[i]}` },
      worker: { username: `e2e.worker.${project}`, name: `Rania Gad ${"ABC"[i]}` },
    },
    // Batch B7: a department of its own for the admin's work, with two active staff members
    // and one deactivated one, so who may be assigned is known exactly.
    oversight: {
      desk: `Admin Desk ${"ABC"[i]}`,
      student: { code: `E2EADMINSTU${i}`, name: `Salah Morsi ${"ABC"[i]}` },
      first: { username: `e2e.adesk1.${project}`, name: `Nabil Farag ${"ABC"[i]}` },
      second: { username: `e2e.adesk2.${project}`, name: `Hoda Saleh ${"ABC"[i]}` },
      gone: { username: `e2e.adeskgone.${project}`, name: `Fathy Ragheb ${"ABC"[i]}` },
    },
    // Batch B8: Users. Each account change has an account of its own, in a department of its
    // own; "leaver" has one open request assigned, which deactivating them hands back.
    users: {
      desk: `Accounts Desk ${"ABC"[i]}`,
      student: { code: `E2EUSERSTU${i}`, name: `Ehab Soliman ${"ABC"[i]}` },
      reset: { username: `e2e.ureset.${project}`, name: `Gamal Sayed ${"ABC"[i]}` },
      leaver: { username: `e2e.uleave.${project}`, name: `Nermeen Tawfik ${"ABC"[i]}` },
      back: { username: `e2e.uback.${project}`, name: `Ashraf Lotfi ${"ABC"[i]}` },
      locked: { username: `e2e.ulock.${project}`, name: `Sanaa Helmy ${"ABC"[i]}` },
      promote: { username: `e2e.upromote.${project}`, name: `Magdy Ibrahim ${"ABC"[i]}` },
      created: {
        username: `e2e.unew.${project}`,
        name: `Rasha Fathy ${"ABC"[i]}`,
        employeeId: `EMP-NEW-${i}`,
      },
      leaverRequest: `Speaker in lab ${"ABC"[i]} buzzes`,
    },
    // Batch B9: Services. Listing Desk is only read; Catalogue Desk is where services change,
    // each change on a service of its own. "loan" has one open request, assigned to "staff".
    services: {
      listing: {
        desk: `Listing Desk ${"ABC"[i]}`,
        active: ["Book scanning", "Poster printing", "Thesis binding"].map(
          (name) => `${name} ${"ABC"[i]}`,
        ),
        inactive: ["Fax sending", "Slide copying"].map((name) => `${name} ${"ABC"[i]}`),
      },
      desk: `Catalogue Desk ${"ABC"[i]}`,
      student: { code: `E2ESVCSTU${i}`, name: `Laila Hassan ${"ABC"[i]}` },
      staff: { username: `e2e.svcstaff.${project}`, name: `Wagdy Amer ${"ABC"[i]}` },
      loan: `Projector loan ${"ABC"[i]}`,
      loanRequest: `Projector for my thesis talk ${"ABC"[i]}`,
      edited: `Lab booking ${"ABC"[i]}`,
      renamed: `Teaching lab booking ${"ABC"[i]}`,
      raced: `Room keys ${"ABC"[i]}`,
      dormant: `Locker rental ${"ABC"[i]}`,
      created: `Camera loan ${"ABC"[i]}`,
    },
  };
}

/** The password of every e2e account, generated fresh for each run by the global setup. */
export function e2ePassword(): string {
  const password = process.env.E2E_PASSWORD;
  if (!password) throw new Error("E2E_PASSWORD is set by tests/e2e/global-setup.ts.");
  return password;
}

/**
 * What the busy and other students' requests are, oldest first: the seed creates exactly
 * these, and the specs compare the pages with the database itself (db-facts.ts).
 */
export const BUSY_REQUESTS = [
  {
    service: "Enrollment certificate",
    title: "Certificate for my scholarship",
    status: "COMPLETED",
    daysAgo: 30,
  },
  {
    service: "Academic transcript",
    title: "Transcript for an exchange programme",
    status: "COMPLETED",
    daysAgo: 25,
  },
  {
    service: "Suggestion for improvement",
    title: "More seats in the study hall",
    status: "REJECTED",
    daysAgo: 20,
  },
  {
    service: "University account problem",
    title: "Locked out of the library portal",
    status: "COMPLETED",
    daysAgo: 12,
  },
  {
    service: "Internet connectivity problem",
    title: "Wi-Fi drops in the engineering lab",
    status: "IN_PROGRESS",
    daysAgo: 6,
  },
  {
    service: "Replacement student ID card",
    title: "My ID card stopped working",
    status: "PENDING",
    daysAgo: 3,
  },
  {
    service: "Lighting problem",
    title: "Corridor lights out on floor 2",
    status: "PENDING",
    daysAgo: 1,
    location: "Science Building, floor 2",
  },
] as const;

export const OTHER_REQUEST_TITLE = "Private request of another student";
export const OTHER_NOTIFICATION = "Private update for another student";

/** The lister's 23 requests, oldest first: more than one page of twenty. */
export const LISTER_REQUESTS = Array.from({ length: 23 }, (_, n) => ({
  service: ["Academic transcript", "Internet connectivity problem", "Suggestion for improvement"][
    n % 3
  ]!,
  title: `Listed request number ${String(n + 1).padStart(2, "0")}`,
  status: (["PENDING", "IN_PROGRESS", "COMPLETED", "REJECTED"] as const)[n % 4]!,
  daysAgo: 70 - n * 3,
}));

/**
 * The reader's requests (Batch B5), oldest first: one in progress with a conversation, one
 * rejected with its reason, one completed. The specs compare the pages with the database.
 */
export const DETAIL_REQUESTS = {
  inProgress: {
    service: "Internet connectivity problem",
    title: "Wi-Fi drops in the study hall",
    status: "IN_PROGRESS",
    daysAgo: 4,
  },
  rejected: {
    service: "Suggestion for improvement",
    title: "Open the library on Fridays",
    status: "REJECTED",
    daysAgo: 9,
  },
  completed: {
    service: "Academic transcript",
    title: "Transcript for my internship",
    status: "COMPLETED",
    daysAgo: 15,
  },
} as const;

export const STAFF_QUESTION = "Which room are you in, and since when does it drop?";
export const STUDENT_ANSWER = "Room 214, near the windows. It started on Sunday.";
export const REJECTION_REASON = "This belongs to the faculty council.";
export const OWNER_REQUEST_TITLE = "Private request about my scholarship";
/** The notification list account has more than one page of twenty. */
export const LISTED_NOTIFICATIONS = 23;

/**
 * The B6 requests, all sent by the queue student. "desk" requests are in Queue Desk, "works"
 * requests in Works Desk; `to` is who an admin assigned it to (null: nobody yet).
 */
export const QUEUE_REQUESTS = [
  {
    desk: "desk",
    title: "Projector in hall B flickers",
    status: "PENDING",
    to: "reader",
    daysAgo: 6,
  },
  {
    desk: "desk",
    title: "Network socket dead in room 12",
    status: "IN_PROGRESS",
    to: "reader",
    daysAgo: 4,
  },
  {
    desk: "desk",
    title: "Replace a broken lab chair",
    status: "COMPLETED",
    to: "reader",
    daysAgo: 20,
  },
  {
    desk: "desk",
    title: "Paint the stairwell again",
    status: "REJECTED",
    to: "reader",
    daysAgo: 15,
  },
  {
    desk: "desk",
    title: "Air conditioning too cold in room 3",
    status: "PENDING",
    to: "peer",
    daysAgo: 3,
  },
  { desk: "desk", title: "Water leak under the sink", status: "PENDING", to: null, daysAgo: 2 },
  { desk: "desk", title: "Door handle loose in room 8", status: "PENDING", to: null, daysAgo: 1 },
  {
    desk: "works",
    title: "Start and finish this request",
    status: "PENDING",
    to: "worker",
    daysAgo: 5,
  },
  {
    desk: "works",
    title: "Reject this request with a reason",
    status: "PENDING",
    to: "worker",
    daysAgo: 5,
  },
  {
    desk: "works",
    title: "Open this request in two tabs",
    status: "IN_PROGRESS",
    to: "worker",
    daysAgo: 4,
  },
  {
    desk: "works",
    title: "Answer the student on this request",
    status: "IN_PROGRESS",
    to: "worker",
    daysAgo: 3,
  },
] as const;

/** The student's comments the staff members' notifications come from. */
export const QUEUE_STUDENT_COMMENTS = {
  "Projector in hall B flickers": "It flickers most in the afternoon lectures.",
  "Answer the student on this request": "Is there any news on this one?",
} as const;

/**
 * Batch B7: Admin Desk's requests, oldest first. One test changes each open one: the first is
 * assigned, the second is assigned twice at once, the third has its status changed and is
 * reassigned, the fourth gets an admin's comment.
 */
export const OVERSIGHT_REQUESTS = [
  { title: "Replace the projector bulb in room 12", daysAgo: 9, to: null, status: "PENDING" },
  { title: "Copy a locker key for the reading room", daysAgo: 7, to: null, status: "PENDING" },
  { title: "Book the seminar room for a defence", daysAgo: 5, to: "first", status: "PENDING" },
  {
    title: "Repair the notice board by the stairs",
    daysAgo: 3,
    to: "second",
    status: "IN_PROGRESS",
  },
  { title: "Swap the broken desk lamp", daysAgo: 12, to: "first", status: "COMPLETED" },
] as const;
