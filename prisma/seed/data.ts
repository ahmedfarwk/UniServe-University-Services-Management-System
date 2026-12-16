/**
 * Demo data for local use (design §11). All people are fictional.
 * No email addresses and no passwords: demo accounts use SEED_DEMO_PASSWORD from .env.
 */

export const DEPARTMENTS = [
  {
    name: "Student Affairs Office",
    category: "Student Affairs Services",
    services: [
      {
        name: "Enrollment certificate",
        description:
          "An official letter confirming that you are enrolled this semester, for embassies, employers or banks.",
      },
      {
        name: "Academic transcript",
        description:
          "An official record of your courses and grades. Say whether you need a sealed copy.",
      },
      {
        name: "Replacement student ID card",
        description: "A new student ID card if yours was lost, stolen or damaged.",
      },
      {
        name: "Personal information update",
        description:
          "Correct your name, date of birth or other personal details in university records.",
      },
    ],
    inactiveService: {
      name: "Parking permit",
      description: "A campus parking permit. Paused while the new car park is being built.",
    },
  },
  {
    name: "IT Services",
    category: "Technical Support Services",
    services: [
      {
        name: "Laboratory technical problem",
        description: "Report a computer, printer or software problem in a university lab.",
      },
      {
        name: "Internet connectivity problem",
        description: "Report Wi-Fi or wired network problems on campus or in student housing.",
      },
      {
        name: "University account problem",
        description:
          "Get help with signing in to university systems, the learning platform or the library.",
      },
      {
        name: "Technical assistance",
        description:
          "Ask for help installing or setting up university software on your own device.",
      },
    ],
  },
  {
    name: "Facilities Maintenance",
    category: "Maintenance Services",
    requiresLocation: true,
    services: [
      {
        name: "Classroom problem",
        description:
          "Report broken furniture, boards, projectors or doors in a classroom or lecture hall.",
      },
      {
        name: "Lighting problem",
        description: "Report lights that are out, flickering or left on in a university building.",
      },
      {
        name: "Air-conditioning problem",
        description:
          "Report air-conditioning or heating that isn't working, is too loud or is leaking.",
      },
      {
        name: "Other facility maintenance",
        description:
          "Report any other problem with university buildings, toilets, water or grounds.",
      },
    ],
  },
  {
    name: "Quality Assurance Office",
    category: "Complaints and Suggestions",
    services: [
      {
        name: "Complaint about a university service",
        description:
          "Tell us about a service that didn't meet your expectations, so it can be reviewed.",
      },
      {
        name: "Suggestion for improvement",
        description: "Share an idea to make a university service better.",
      },
      {
        name: "General problem report",
        description: "Report a general problem on campus that doesn't fit another service.",
      },
    ],
  },
] as const;

/** 12 records: 2 registered (the demo students), 9 free to register, 1 inactive. */
export const STUDENT_RECORDS = [
  { studentCode: "20231001", fullName: "Omar Hassan", isActive: true, registered: true },
  { studentCode: "20231002", fullName: "Mariam Adel", isActive: true, registered: true },
  { studentCode: "20231003", fullName: "Youssef Ibrahim", isActive: true, registered: false },
  { studentCode: "20231004", fullName: "Salma Mostafa", isActive: true, registered: false },
  { studentCode: "20231005", fullName: "Karim Fathy", isActive: true, registered: false },
  { studentCode: "20231006", fullName: "Hana Ashraf", isActive: true, registered: false },
  { studentCode: "20231007", fullName: "Ahmed Tarek", isActive: true, registered: false },
  { studentCode: "20231008", fullName: "Laila Mahmoud", isActive: true, registered: false },
  { studentCode: "20231009", fullName: "Mostafa Gamal", isActive: true, registered: false },
  { studentCode: "20231010", fullName: "Farida Khaled", isActive: true, registered: false },
  { studentCode: "20231011", fullName: "Ali Sherif", isActive: true, registered: false },
  // Left the university: registration must refuse this code.
  { studentCode: "20231012", fullName: "Nada Samir", isActive: false, registered: false },
] as const;

export const STAFF = [
  {
    username: "affairs.staff",
    fullName: "Dina Raafat",
    employeeId: "EMP-1001",
    department: "Student Affairs Office",
  },
  {
    username: "it.staff",
    fullName: "Hossam Nabil",
    employeeId: "EMP-2001",
    department: "IT Services",
  },
  {
    username: "it.staff2",
    fullName: "Rana Wael",
    employeeId: "EMP-2002",
    department: "IT Services",
  },
  {
    username: "maintenance.staff",
    fullName: "Sameh Lotfy",
    employeeId: "EMP-3001",
    department: "Facilities Maintenance",
  },
  {
    username: "complaints.staff",
    fullName: "Eman Saeed",
    employeeId: "EMP-4001",
    department: "Quality Assurance Office",
  },
] as const;

export const ADMINS = [{ username: "admin", fullName: "System Administrator" }] as const;

type Step =
  | { assign: string; by: "admin" }
  | { status: "IN_PROGRESS" | "COMPLETED"; by: string; note?: string }
  | { reject: string; by: string }
  | { comment: string; by: string };

export type SampleRequest = {
  student: string;
  service: string;
  title: string;
  description: string;
  location?: string;
  daysAgo: number;
  steps: Step[];
};

/** Who did what, in order. "student" means the request's own student. */
export const SAMPLE_REQUESTS: SampleRequest[] = [
  {
    student: "20231001",
    service: "Enrollment certificate",
    title: "Enrollment letter for visa application",
    description: "I need an enrollment certificate in English for my visa appointment next month.",
    daysAgo: 21,
    steps: [
      { assign: "affairs.staff", by: "admin" },
      { status: "IN_PROGRESS", by: "affairs.staff" },
      {
        comment: "Your certificate is signed. You can collect it from window 3.",
        by: "affairs.staff",
      },
      { status: "COMPLETED", by: "affairs.staff", note: "Collected at window 3." },
    ],
  },
  {
    student: "20231001",
    service: "Internet connectivity problem",
    title: "Wi-Fi drops in Housing Block D",
    description:
      "The Wi-Fi in Block D disconnects every few minutes in the evening, mostly after 8 pm.",
    daysAgo: 6,
    steps: [
      { assign: "it.staff", by: "admin" },
      { status: "IN_PROGRESS", by: "it.staff" },
      { comment: "Which floor and room are you in?", by: "it.staff" },
      { comment: "Third floor, room 312.", by: "student" },
    ],
  },
  {
    student: "20231001",
    service: "Classroom problem",
    title: "Projector not turning on",
    description: "The projector in Hall C2 doesn't turn on, so lecturers can't show slides.",
    location: "Main Building, Hall C2",
    daysAgo: 1,
    steps: [],
  },
  {
    student: "20231001",
    service: "Suggestion for improvement",
    title: "Longer library opening hours",
    description: "Please keep the library open until midnight during the final exam weeks.",
    daysAgo: 14,
    steps: [
      {
        reject:
          "Thank you. The library schedule is set by the library council; please send it to them.",
        by: "admin",
      },
    ],
  },
  {
    student: "20231001",
    service: "Laboratory technical problem",
    title: "Lab 4 computers can't open MATLAB",
    description: "MATLAB shows a licence error on every computer in Lab 4 since Sunday.",
    daysAgo: 10,
    steps: [
      { assign: "it.staff2", by: "admin" },
      { status: "IN_PROGRESS", by: "it.staff2" },
      {
        reject: "Already reported in an earlier request; the licence server fix covers this one.",
        by: "it.staff2",
      },
    ],
  },
  {
    student: "20231001",
    service: "Replacement student ID card",
    title: "Lost my student ID card",
    description:
      "I lost my student ID card on campus last week and need a replacement for the exams.",
    daysAgo: 2,
    steps: [{ assign: "affairs.staff", by: "admin" }],
  },
  {
    student: "20231002",
    service: "Academic transcript",
    title: "Sealed transcript for master's application",
    description: "I need two sealed copies of my transcript for a master's application abroad.",
    daysAgo: 4,
    steps: [
      { assign: "affairs.staff", by: "admin" },
      { status: "IN_PROGRESS", by: "affairs.staff" },
    ],
  },
  {
    student: "20231002",
    service: "University account problem",
    title: "Can't sign in to the learning platform",
    description: "The learning platform says my account is locked after the password change.",
    daysAgo: 18,
    steps: [
      { assign: "it.staff2", by: "admin" },
      { status: "IN_PROGRESS", by: "it.staff2" },
      { comment: "Your account is unlocked. Please try again.", by: "it.staff2" },
      { comment: "It works now, thank you!", by: "student" },
      { status: "COMPLETED", by: "it.staff2" },
    ],
  },
  {
    student: "20231002",
    service: "Air-conditioning problem",
    title: "Air-conditioning leaking water",
    description: "The air-conditioning unit is leaking water onto the desks near the window.",
    location: "Engineering Building, room 204",
    daysAgo: 3,
    steps: [
      { assign: "maintenance.staff", by: "admin" },
      { status: "IN_PROGRESS", by: "maintenance.staff" },
    ],
  },
  {
    student: "20231002",
    service: "Complaint about a university service",
    title: "Long queues at the cafeteria",
    description:
      "The cafeteria queue takes over 30 minutes at lunch, so students miss the next lecture.",
    daysAgo: 5,
    steps: [
      { assign: "complaints.staff", by: "admin" },
      { comment: "Is this every day, or mainly on Sundays and Tuesdays?", by: "admin" },
    ],
  },
  {
    student: "20231002",
    service: "Lighting problem",
    title: "Corridor lights flickering",
    description:
      "The lights in the second-floor corridor flicker all day and give people headaches.",
    location: "Science Building, second floor",
    daysAgo: 0,
    steps: [],
  },
  {
    student: "20231002",
    service: "Technical assistance",
    title: "Help installing the exam browser",
    description:
      "I need help installing the secure exam browser on my laptop before Thursday's quiz.",
    daysAgo: 12,
    steps: [
      { assign: "it.staff", by: "admin" },
      { status: "IN_PROGRESS", by: "it.staff" },
      { status: "COMPLETED", by: "it.staff", note: "Installed during the help-desk visit." },
    ],
  },
];
