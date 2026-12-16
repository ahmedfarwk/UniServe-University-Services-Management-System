# UniServe

UniServe is the university's single place where students ask for university services and follow them until they are done, and where the responsible departments handle those requests.

## People and accounts

**User**:
Anyone with a UniServe account. Every **User** has exactly one **Role**.
_Avoid_: Account holder, member

**Role**:
What a **User** is allowed to do in UniServe: **Student**, **Staff Member**, or **Admin**.
_Avoid_: User type, permission level

**Student**:
A **User** who submits **Requests** and follows them. Every **Student** is linked to exactly one **Student Record**.
_Avoid_: Customer, applicant, requester

**Staff Member**:
A **User** who belongs to one **Department** and handles that **Department**'s **Requests**.
_Avoid_: Employee, worker, agent, Student Affairs Staff (that is only one **Department**'s staff)

**Admin**:
A **User** who manages **Users**, **Services**, and all **Requests**, assigns **Requests**, and sees reports. Admins also serve the reporting needs of university management.
_Avoid_: Administrator, superuser, manager, System Administrator

**Student Record**:
The university's official entry for one enrolled student: their **Student Code**, full name, and enrollment status. A **Student** registers by claiming an active **Student Record** that no other **User** has claimed.
_Avoid_: Student profile, registry entry

**Username**:
The unique sign-in name of a **Staff Member** or **Admin**, set by the **Admin** who creates the account. **Students** have no **Username**; they sign in with their **Student Code**.
_Avoid_: Login, handle, user ID, email

**Temporary Password**:
A password an **Admin** sets when creating an account or resetting a password. The **User** must replace it at their next sign-in.
_Avoid_: Default password, initial password, one-time password

**Student Code**:
The unique identifier the university gives each student. It identifies a **Student Record**, and a **Student** signs in with it.
_Avoid_: Student ID, student number, university ID

## Services

**Department**:
A university unit that handles one or more **Service Categories**, such as Student Affairs, IT Support, Maintenance, or Complaints and Suggestions.
_Avoid_: Office, unit, team, section

**Service Category**:
A group of related **Services**, such as Technical Support Services. Each belongs to exactly one **Department**, which receives all **Requests** for its **Services**.
_Avoid_: Category type, service group, department (a **Department** handles a **Service Category**; they are not the same thing)

**Service**:
One specific thing a **Student** can ask for, such as an enrollment certificate or an air-conditioning repair. A **Service** is either active (open for new **Requests**) or inactive.
_Avoid_: Service type, offering, request type

## Requests

**Request**:
A **Student**'s ask for one **Service**, identified by its **Request Number**.
_Avoid_: Service request (in prose), ticket, case, application, order

**Request Number**:
The unique, human-readable identifier of a **Request**, in the form `REQ-<year>-<6 digits>`, for example `REQ-2026-000042`.
_Avoid_: Request ID, reference number, ticket number

**Request Status**:
Where a **Request** is in its life: **Pending**, **In Progress**, **Completed**, or **Rejected**.
_Avoid_: State, stage, phase

**Pending**:
The **Request Status** of a **Request** that has been submitted and is waiting for its **Department** to start work.
_Avoid_: Submitted, New, Open, Under Review

**In Progress**:
The **Request Status** of a **Request** that a **Staff Member** is working on.
_Avoid_: Processing, Active, Under Review

**Completed**:
The final **Request Status** of a **Request** whose **Service** has been delivered.
_Avoid_: Done, Closed, Resolved

**Rejected**:
The final **Request Status** of a **Request** that will not be carried out. A rejected **Request** always has a **Rejection Reason**.
_Avoid_: Declined, Cancelled, Denied

**Rejection Reason**:
The explanation a **Staff Member** or **Admin** gives the **Student** when a **Request** is **Rejected**.
_Avoid_: Note, remark

**Assignment**:
The link between a **Request** and the one **Staff Member** responsible for it. Only an **Admin** makes or changes an **Assignment**, and only to a **Staff Member** of the **Request**'s **Department**.
_Avoid_: Allocation, delegation, ownership

**Department Queue**:
All **Requests** whose **Service** belongs to one of a **Department**'s **Service Categories**. Every **Staff Member** of that **Department** can see them, but works only on the ones in their own **Assignment**.
_Avoid_: Inbox, backlog, worklist

**Status History**:
The permanent record of a **Request**'s life: its creation, every change to its **Request Status** (from what, to what), and every **Assignment** or unassignment, each with who did it and when.
_Avoid_: Audit log, timeline, changelog

**Comment**:
A message on a **Request**, written by its **Student**, its assigned **Staff Member**, or an **Admin**. Everyone who can see the **Request** can read all of its **Comments**.
_Avoid_: Note, reply, message, remark

**Notification**:
A message inside UniServe telling a **User** that something happened to one of their **Requests**. Each is either read or unread. UniServe never sends email.
_Avoid_: Alert, email, push message

**Location**:
Where the problem is, given on a **Request** for a Maintenance **Service** (for example "Building B, Room 204").
_Avoid_: Facility, place, room
