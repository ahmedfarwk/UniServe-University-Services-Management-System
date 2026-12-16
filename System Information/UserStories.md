# UniServe – University Services Management System
## User Stories Document

**Project Name:** UniServe  
**Project Type:** University Services Management System  
**Document:** User Stories  
**Version:** 1.3  
**Revision 1.1 (2026-12-13):** Applies the approved decisions recorded in `UniServe_Requirements.md` Section 6. Terms follow `GLOSSARY.md` at the repository root.  
**Revision 1.2 (2026-12-13):** Removes email. Students register and sign in with their student code; staff members and admins sign in with a username (US-19).  
**Revision 1.3 (2026-12-13):** Adds password changes (US-20) and lockout clearing (US-15), and rejects common passwords (US-01).

---

## 1. Project Overview

UniServe is a web-based platform designed to simplify university services by allowing students to submit service requests, track their progress, and communicate with the responsible departments.

The system also provides staff members with tools to manage assigned requests and administrators with full control over users, services, and requests.

## 2. User Roles

The system has three main user roles:

1. **Student:** Can browse services, submit requests, and track personal requests.
2. **Staff:** Belongs to one department (Student Affairs, IT Support, Maintenance, or Complaints and Suggestions). Can view the requests routed to that department, update the status of requests assigned to them, and communicate with students.
3. **Admin:** Can manage users, services, staff assignments, and all requests, and views reports for university management.

---

## 3. Student User Stories

### US-01: Student Registration
As a Student,  
I want to create an account using my university student code,  
So that I can access the university services platform.

**Acceptance Criteria:**
- The student enters only their student code, a password, and the password again to confirm it.
- The system checks the student code against the university student records stored in the system.
- Registration succeeds only if the student code exists, the record is active, and no account has already been registered with that student code.
- The student's full name is taken from their university student record.
- The system prevents duplicate accounts, even when two registrations for the same code arrive at the same time.
- The password must be at least 8 characters, must not be one of the 10,000 most common passwords, and must not equal the student code.
- The password is stored securely as a hash.
- If registration fails, the message does not reveal which check failed or whether a student code exists.

### US-02: Student Login
As a Student,  
I want to log in using my student code and password,  
So that I can access my home page.

**Acceptance Criteria:**
- The student can log in with their student code and password.
- Invalid credentials are rejected with a message that does not reveal whether the student code exists.
- Repeated failed attempts are temporarily blocked.
- The system creates an authenticated session.
- Students cannot access admin or staff pages.

### US-03: View Available Services
As a Student,  
I want to browse all available university services,  
So that I can find the service I need.

**Acceptance Criteria:**
- The system displays available services.
- Each service has a name and description.
- Inactive services are not available for new requests.

### US-04: Submit a Service Request
As a Student,  
I want to submit a request by selecting a service and providing the required details,  
So that the responsible department can process my request.

**Acceptance Criteria:**
- The student can select an available service.
- The student can enter a request title and description.
- For Maintenance services, the student can also enter the location of the problem.
- The system validates required fields.
- The system shows a confirmation message with the new request number.
- The system generates a unique request number.
- The request is created with Pending status.

### US-05: View My Requests
As a Student,  
I want to view all requests I have submitted,  
So that I can keep track of my service history.

**Acceptance Criteria:**
- The student can view their own requests.
- Each request displays its request number, service, submission date, and status.
- Students cannot view other students' private requests.

### US-06: Track Request Status
As a Student,  
I want to view the current status and update history of my request,  
So that I know how my request is progressing.

**Acceptance Criteria:**
- The system displays the current request status.
- The system displays previous status updates.
- The student can view comments related to their request.
- If the request is Rejected, the student can see the rejection reason.

### US-07: Receive Notifications
As a Student,  
I want to receive notifications when my request status changes,  
So that I stay informed about its progress.

**Acceptance Criteria:**
- A notification is generated when the request status changes, when a staff member or admin comments on the request, and when the request is assigned.
- Notifications are shown inside the application; no emails are sent.
- The student can view their notifications.
- The system indicates whether a notification has been read.

---

## 4. Staff User Stories

### US-08: View Assigned Requests
As a Staff Member,  
I want to view requests assigned to me and the other requests routed to my department,  
So that I can manage the tasks I am responsible for.

**Acceptance Criteria:**
- Staff members can view their assigned requests.
- Staff members can view all requests routed to their department.
- Each request displays its details and current status.
- Staff members cannot access requests of other departments.

### US-09: Update Request Status
As a Staff Member,  
I want to update the status of an assigned request,  
So that students can follow the progress of their requests.

**Acceptance Criteria:**
- Staff members can update the status of requests assigned to them.
- Allowed changes are Pending to In Progress, Pending to Rejected, In Progress to Completed, and In Progress to Rejected. Completed and Rejected are final.
- Rejecting a request requires a rejection reason.
- The system records every status change, who made it, and when.
- The student can see the updated status.

### US-10: Add Request Comments
As a Staff Member,  
I want to add comments to a request,  
So that I can communicate updates or required information to the student.

**Acceptance Criteria:**
- Staff members can add comments to assigned requests.
- Comments are saved with the author's information and date.
- The student who submitted the request can view all of its comments.

---

## 5. Admin User Stories

### US-11: View Admin Dashboard
As an Admin,  
I want to view an overview of users and service requests,  
So that I can monitor the overall system activity.

**Acceptance Criteria:**
- The dashboard displays total users and requests.
- The dashboard displays Pending, In Progress, and Completed requests.
- The dashboard displays request statistics by service category and by department.
- These statistics serve as the reports for university management.

### US-12: Manage University Services
As an Admin,  
I want to add, edit, and deactivate university services,  
So that I can keep the available services updated.

**Acceptance Criteria:**
- The admin can create a new service.
- The admin can edit service information.
- The admin can activate or deactivate a service.
- Only authorized admins can manage services.

### US-13: Manage Service Requests
As an Admin,  
I want to view and manage all submitted requests,  
So that I can supervise the service process.

**Acceptance Criteria:**
- The admin can view all requests.
- The admin can search and filter requests.
- The admin can view request details.
- The admin can monitor request status.

### US-14: Assign Requests to Staff
As an Admin,  
I want to assign requests to the appropriate staff members,  
So that each request is handled by the responsible department.

**Acceptance Criteria:**
- The admin can select a staff member from the department responsible for the request.
- The system saves the assigned staff member.
- The assigned staff member can see the request and is notified.
- The student is notified that the request has been assigned.

### US-15: Manage Users
As an Admin,  
I want to view and manage student and staff accounts,  
So that I can maintain proper control over system access.

**Acceptance Criteria:**
- The admin can view registered users.
- The admin can view user roles.
- The admin can create staff and admin accounts, each with a unique username, and choose each staff member's department.
- The admin can activate or deactivate accounts. A deactivated user is signed out immediately and cannot sign in.
- The admin can reset a user's password. Resetting a password signs that user out of all sessions.
- The admin can clear a user's temporary sign-in lockout.
- A user whose password the admin set or reset must choose a new password at their next sign-in.
- No email address is collected for any account.
- Role changes are restricted to authorized admins.

---

## 6. General System User Stories

### US-16: Secure Logout
As a User,  
I want to log out of my account securely,  
So that my account cannot be accessed by another person using my session.

**Acceptance Criteria:**
- The system provides a logout option.
- The current session is invalidated after logout.
- Protected pages require authentication.

### US-17: Role-Based Access Control
As a System Administrator,  
I want the system to enforce permissions based on user roles,  
So that each user can access only the features they are authorized to use.

**Acceptance Criteria:**
- Students can access student features only.
- Staff members can access authorized staff features.
- Admins can access administrative features.
- Unauthorized access attempts are denied on the server side.

### US-18: Comment on My Request
As a Student,  
I want to add comments to my own request,  
So that I can answer staff questions or add information.

**Acceptance Criteria:**
- The student can add comments only to their own requests.
- The assigned staff member is notified of the new comment.
- Comments are saved with the author's information and date.

### US-19: Staff and Admin Login
As a Staff Member or Admin,  
I want to log in using my username and password,  
So that I can access the pages for my role.

**Acceptance Criteria:**
- Staff members and admins log in with the username and password set by an admin.
- Invalid credentials are rejected with a message that does not reveal whether the username exists.
- Repeated failed attempts are temporarily blocked.
- A deactivated account cannot log in.

### US-20: Change My Password
As a User,  
I want to change my password,  
So that only I know it, including after an admin set or reset it.

**Acceptance Criteria:**
- The user enters their current password and a new password twice.
- The new password follows the same rules as at registration.
- After an admin sets or resets a password, the user is sent to this page at their next sign-in and cannot use other pages until they change it.
- Changing the password signs the user out of all their other sessions.

---

## 7. Request Status Definitions

| Status | Description |
|---|---|
| Pending | The request has been submitted and is awaiting review. |
| In Progress | The responsible staff member is working on the request. |
| Completed | The requested service has been completed. |
| Rejected | The request has been rejected with a reason. |

**Allowed status changes:** Pending → In Progress, Pending → Rejected, In Progress → Completed, In Progress → Rejected. Completed and Rejected are final.

## 8. Project Scope – Version 1.0

The first version of UniServe will focus on:

- Student registration and authentication.
- Displaying available university services.
- Creating and tracking service requests.
- Staff request management.
- Admin dashboard.
- Service and user management.
- Role-based access control.
- In-app notifications.
- An English, responsive, and accessible interface that runs fully offline on a local computer.

Advanced features such as online payments, appointment scheduling, file attachments, email notifications, and integration with official university systems are outside the scope of Version 1.0.

---

**End of Document**  
**UniServe – University Services Management System**