import type { NavItem, ShellUser } from "@/components/app/nav-icons";
import type { DepartmentRow } from "@/components/app/department-board";
import type { TimelineEvent } from "@/components/app/timeline";
import type { TrendPoint } from "@/components/app/trend-chart";
import type { RequestStatus } from "@/lib/domain/status";

/** Sample data for the design previews only. Fixed "now" keeps every render identical. */
export const NOW = "2026-12-14T09:00:00+02:00";

export const STUDENT: ShellUser = { name: "Omar Hassan", detail: "20231001" };
export const STAFF: ShellUser = { name: "Hossam Nabil", detail: "IT Services" };
export const ADMIN: ShellUser = { name: "System Administrator", detail: "Administrator" };

export const STUDENT_NAV: NavItem[] = [
  { href: "/home", label: "Home", icon: "home" },
  { href: "/services", label: "Services", icon: "services" },
  { href: "/requests", label: "My requests", icon: "requests" },
  { href: "/notifications", label: "Notifications", icon: "notifications", count: 2 },
];

export const STAFF_NAV: NavItem[] = [
  { href: "/queue", label: "Department queue", icon: "queue", count: 2 },
  { href: "/notifications", label: "Notifications", icon: "notifications" },
];

export const ADMIN_NAV: NavItem[] = [
  { href: "/admin", label: "Overview", icon: "dashboard" },
  { href: "/admin/requests", label: "All requests", icon: "allRequests" },
  { href: "/admin/services", label: "Services", icon: "catalogue" },
  { href: "/admin/users", label: "Users", icon: "users" },
];

export type SampleRequest = {
  number: string;
  title: string;
  service: string;
  department: string;
  departmentKind: string;
  path: RequestStatus[];
  dates: Partial<Record<RequestStatus, string>>;
  submittedAt: string;
  updatedAt: string;
  student?: string;
  assignee?: string;
  location?: string;
  rejection?: string;
};

export const MY_REQUESTS: SampleRequest[] = [
  {
    number: "REQ-2026-000014",
    title: "Wi-Fi drops in Housing Block D",
    service: "Internet connectivity problem",
    department: "IT Services",
    departmentKind: "it",
    path: ["PENDING", "IN_PROGRESS"],
    dates: { PENDING: "10 Dec", IN_PROGRESS: "11 Dec" },
    submittedAt: "2026-12-10T10:24:00+02:00",
    updatedAt: "2026-12-13T15:10:00+02:00",
    assignee: "Hossam Nabil",
  },
  {
    number: "REQ-2026-000017",
    title: "Enrollment letter for visa application",
    service: "Enrollment certificate",
    department: "Student Affairs Office",
    departmentKind: "student-affairs",
    path: ["PENDING"],
    dates: { PENDING: "13 Dec" },
    submittedAt: "2026-12-13T12:02:00+02:00",
    updatedAt: "2026-12-13T12:02:00+02:00",
  },
];

export const MY_FINISHED: SampleRequest[] = [
  {
    number: "REQ-2026-000009",
    title: "Projector not turning on",
    service: "Classroom problem",
    department: "Facilities Maintenance",
    departmentKind: "maintenance",
    path: ["PENDING", "IN_PROGRESS", "COMPLETED"],
    dates: { PENDING: "2 Dec", IN_PROGRESS: "3 Dec", COMPLETED: "4 Dec" },
    submittedAt: "2026-12-02T09:00:00+02:00",
    updatedAt: "2026-12-04T13:30:00+02:00",
    location: "Hall B3, Engineering building",
  },
  {
    number: "REQ-2026-000006",
    title: "Lost my student ID card",
    service: "Replacement student ID card",
    department: "Student Affairs Office",
    departmentKind: "student-affairs",
    path: ["PENDING", "REJECTED"],
    dates: { PENDING: "28 Nov", REJECTED: "30 Nov" },
    submittedAt: "2026-11-28T11:00:00+02:00",
    updatedAt: "2026-11-30T10:00:00+02:00",
    rejection: "A replacement card needs the police report number. Submit a new request with it.",
  },
];

export const CATEGORIES = [
  {
    kind: "student-affairs",
    name: "Student Affairs Services",
    department: "Student Affairs Office",
    examples: "Certificates, transcripts, ID cards",
    count: 4,
  },
  {
    kind: "it",
    name: "Technical Support Services",
    department: "IT Services",
    examples: "Wi-Fi, accounts, lab computers",
    count: 4,
  },
  {
    kind: "maintenance",
    name: "Maintenance Services",
    department: "Facilities Maintenance",
    examples: "Classrooms, lighting, air-conditioning",
    count: 4,
  },
  {
    kind: "quality",
    name: "Complaints and Suggestions",
    department: "Quality Assurance Office",
    examples: "Complaints, ideas, problem reports",
    count: 3,
  },
];

export const NOTIFICATIONS = [
  {
    id: "n1",
    text: "Hossam Nabil started work on REQ-2026-000014.",
    at: "2026-12-11T09:40:00+02:00",
    unread: true,
  },
  {
    id: "n2",
    text: "Hossam Nabil commented on REQ-2026-000014.",
    at: "2026-12-13T15:10:00+02:00",
    unread: true,
  },
  {
    id: "n3",
    text: "REQ-2026-000009 was completed.",
    at: "2026-12-04T13:30:00+02:00",
    unread: false,
  },
];

export const REQUEST_EVENTS: TimelineEvent[] = [
  { id: "e1", kind: "created", at: "2026-12-10T10:24:00+02:00", actor: "Omar Hassan" },
  {
    id: "e2",
    kind: "assigned",
    at: "2026-12-11T09:31:00+02:00",
    actor: "Hossam Nabil",
    assignee: "Hossam Nabil",
  },
  {
    id: "e3",
    kind: "status",
    at: "2026-12-11T09:40:00+02:00",
    actor: "Hossam Nabil",
    to: "IN_PROGRESS",
  },
  {
    id: "e4",
    kind: "comment",
    at: "2026-12-11T09:42:00+02:00",
    actor: "Hossam Nabil",
    role: "IT Services",
    text: "Thanks, Omar. Which floor are you on, and does it drop at a particular time of day?",
  },
  {
    id: "e5",
    kind: "comment",
    at: "2026-12-11T18:05:00+02:00",
    actor: "Omar Hassan",
    role: "Student",
    text: "Third floor, rooms 301 to 312. It drops most evenings after 8 pm, for about ten minutes.",
  },
  {
    id: "e6",
    kind: "comment",
    at: "2026-12-13T15:10:00+02:00",
    actor: "Hossam Nabil",
    role: "IT Services",
    text: "The access point on the third floor is overloaded in the evening. A second one is being installed on Tuesday.",
  },
];

export type QueueRow = SampleRequest & {
  status: RequestStatus;
  student: string;
  waitingSince: string;
};

export const QUEUE: QueueRow[] = [
  {
    ...MY_REQUESTS[0]!,
    status: "IN_PROGRESS",
    student: "Omar Hassan",
    waitingSince: "2026-12-10T10:24:00+02:00",
  },
  {
    number: "REQ-2026-000005",
    title: "Lab 4 computers can't open MATLAB",
    service: "Laboratory technical problem",
    department: "IT Services",
    departmentKind: "it",
    path: ["PENDING", "IN_PROGRESS"],
    dates: {},
    status: "IN_PROGRESS",
    student: "Mariam Adel",
    submittedAt: "2026-12-08T13:00:00+02:00",
    updatedAt: "2026-12-12T10:00:00+02:00",
    waitingSince: "2026-12-08T13:00:00+02:00",
    assignee: "Hossam Nabil",
  },
  {
    number: "REQ-2026-000016",
    title: "Help installing the exam browser",
    service: "Technical assistance",
    department: "IT Services",
    departmentKind: "it",
    path: ["PENDING"],
    dates: {},
    status: "PENDING",
    student: "Mariam Adel",
    submittedAt: "2026-12-12T16:45:00+02:00",
    updatedAt: "2026-12-12T16:45:00+02:00",
    waitingSince: "2026-12-12T16:45:00+02:00",
    assignee: "Hossam Nabil",
  },
  {
    number: "REQ-2026-000018",
    title: "Can't sign in to the learning platform",
    service: "University account problem",
    department: "IT Services",
    departmentKind: "it",
    path: ["PENDING"],
    dates: {},
    status: "PENDING",
    student: "Omar Hassan",
    submittedAt: "2026-12-13T19:20:00+02:00",
    updatedAt: "2026-12-13T19:20:00+02:00",
    waitingSince: "2026-12-13T19:20:00+02:00",
  },
  {
    number: "REQ-2026-000011",
    title: "Printer in the library shows offline",
    service: "Technical assistance",
    department: "IT Services",
    departmentKind: "it",
    path: ["PENDING"],
    dates: {},
    status: "PENDING",
    student: "Youssef Kamal",
    submittedAt: "2026-12-09T08:15:00+02:00",
    updatedAt: "2026-12-09T08:15:00+02:00",
    waitingSince: "2026-12-09T08:15:00+02:00",
  },
];

export const DEPARTMENTS: DepartmentRow[] = [
  {
    kind: "student-affairs",
    name: "Student Affairs Office",
    pending: 3,
    inProgress: 2,
    unassigned: 1,
    oldestWaitingSince: "2026-12-07T10:00:00+02:00",
    completed30d: 21,
  },
  {
    kind: "it",
    name: "IT Services",
    pending: 3,
    inProgress: 2,
    unassigned: 2,
    oldestWaitingSince: "2026-12-09T08:15:00+02:00",
    completed30d: 34,
  },
  {
    kind: "maintenance",
    name: "Facilities Maintenance",
    pending: 1,
    inProgress: 3,
    unassigned: 0,
    oldestWaitingSince: "2026-12-12T11:00:00+02:00",
    completed30d: 17,
  },
  {
    kind: "quality",
    name: "Quality Assurance Office",
    pending: 2,
    inProgress: 0,
    unassigned: 2,
    oldestWaitingSince: "2026-12-04T09:00:00+02:00",
    completed30d: 6,
  },
];

export const WEEKLY: TrendPoint[] = [
  { label: "19 Oct", submitted: 14, completed: 11 },
  { label: "26 Oct", submitted: 19, completed: 15 },
  { label: "2 Nov", submitted: 22, completed: 17 },
  { label: "9 Nov", submitted: 18, completed: 21 },
  { label: "16 Nov", submitted: 27, completed: 18 },
  { label: "23 Nov", submitted: 24, completed: 20 },
  { label: "30 Nov", submitted: 31, completed: 19 },
  { label: "7 Dec", submitted: 26, completed: 21 },
];

export const ATTENTION = [
  {
    number: "REQ-2026-000003",
    title: "Long queues at the cafeteria",
    department: "Quality Assurance Office",
    since: "2026-12-04T09:00:00+02:00",
    reason: "Not assigned",
  },
  {
    number: "REQ-2026-000004",
    title: "Sealed transcript for master's application",
    department: "Student Affairs Office",
    since: "2026-12-07T10:00:00+02:00",
    reason: "Not assigned",
  },
  {
    number: "REQ-2026-000011",
    title: "Printer in the library shows offline",
    department: "IT Services",
    since: "2026-12-09T08:15:00+02:00",
    reason: "Not assigned",
  },
];
