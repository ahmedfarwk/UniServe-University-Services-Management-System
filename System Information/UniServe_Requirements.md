UniServe – University Services Management System

Requirements Specification

Project Name: UniServe
Full Name: University Services Management System
Document Type: Functional and Non-Functional Requirements
Version: 1.3

Revision 1.1 (2026-12-13): Resolves the items in Section 6, aligns this document with the user stories and UML diagrams, and adds the approved decisions for version 1.0 of the system. Terms follow GLOSSARY.md at the repository root.

Revision 1.2 (2026-12-13): Removes email completely. Students sign in with their student code, and staff members and admins with a username. Allows a department to handle several service categories.

Revision 1.3 (2026-12-13): Adds the approved account-security requirements SFR-18 to SFR-21.



1. Introduction

1.1 Purpose

UniServe is a University Services Management System designed to provide a centralized platform where students can submit university service requests and track their status.

The system organizes university services into four main categories: Student Affairs Services, Technical Support Services, Maintenance Services, and Complaints and Suggestions.

1.2 Scope

The system covers the submission, management, processing, and tracking of university service requests.

The four main service categories are:

1. Student Affairs Services

- Enrollment certificate requests.
- Academic transcript requests.
- Replacement student ID card requests.
- Student personal information update requests.

2. Technical Support Services

- Laboratory technical problem reports.
- Internet connectivity problem reports.
- University account problem reports.
- Technical assistance requests.

3. Maintenance Services

- Classroom problem reports.
- Lighting problem reports.
- Air-conditioning problem reports.
- Other university facility maintenance requests.

4. Complaints and Suggestions

- Complaints about university services.
- Suggestions for service improvements.
- Reports of general problems.

1.3 Stakeholders

The main stakeholders of UniServe are:

1. Students.
2. Student Affairs Employees.
3. IT Support Staff.
4. Maintenance Staff.
5. Complaints and Suggestions Officers.
6. System Administrators.
7. University Management.

In version 1.0 of the system, these stakeholders use three roles:

- Student: students.
- Staff Member: Student Affairs Employees, IT Support Staff, Maintenance Staff, and Complaints and Suggestions Officers. Each Staff Member belongs to exactly one department.
- Admin: System Administrators. Admins also produce the reports needed by University Management, which has no separate role in version 1.0.



2. User Requirements

User requirements describe the services and quality expectations of the system's users.

2.1 User Functional Requirements

UFR-01: The system shall allow students to submit enrollment certificate requests.

UFR-02: The system shall allow students to request academic transcripts.

UFR-03: The system shall allow students to request replacement student ID cards.

UFR-04: The system shall allow students to request updates to their personal information. Such a request is handled by Student Affairs staff; the system itself does not change the student's records.

UFR-05: The system shall allow students to report technical problems related to laboratories, internet connectivity, and university accounts.

UFR-06: The system shall allow students to request technical assistance.

UFR-07: The system shall allow students to report maintenance problems related to classrooms, lighting, air conditioning, and other university facilities.

UFR-08: The system shall allow students to submit complaints, suggestions, and general problem reports.

UFR-09: The system shall allow students to track the status of their submitted requests.

UFR-10: The system shall allow students to view updates related to their requests.

UFR-11: The system shall allow students to register using only their university student code, a password, and a confirmation of that password. The student code must match an active university student record that has not already been registered.

UFR-12: The system shall allow students to read and add comments on their own requests.

UFR-13: The system shall allow users to view their in-app notifications and see which ones they have not read.

2.2 User Non-Functional Requirements

UNFR-01: The system shall provide a simple and user-friendly interface.

UNFR-02: The system shall provide clear instructions for submitting service requests.

UNFR-03: The system shall display request statuses in an understandable format.

UNFR-04: The system shall display a confirmation message when a request is submitted successfully.

UNFR-05: The system should be usable on commonly used desktop, tablet, and mobile web browsers.

UNFR-06: The user interface of version 1.0 shall be in English.

UNFR-07: The user interface should meet the Web Content Accessibility Guidelines (WCAG) 2.2 at Level AA, including full keyboard operation, visible focus, sufficient color contrast, and labelled form fields.



3. System Requirements

System requirements describe the functions and technical characteristics that the software must provide.

3.1 System Functional Requirements

SFR-01: The system shall authenticate users before granting access to protected functions.

SFR-02: The system shall assign a unique request number to each submitted request, in the form REQ-<year>-<6 digits> (for example REQ-2026-000042).

SFR-03: The system shall classify requests into the four defined service categories.

SFR-04: The system shall store each request and its associated information in a database.

SFR-05: The system shall route each request to the department responsible for its service category. A department may be responsible for several service categories. In the initial setup, the Student Affairs, IT Support, Maintenance, and Complaints and Suggestions departments each handle one category.

SFR-06: The system shall allow staff members to view all requests routed to their department, and to process the requests assigned to them.

SFR-07: The system shall allow the assigned staff member and admins to update request statuses.
SFR-08: The system shall maintain a history of request status changes.

SFR-09: The system shall notify users in the application when important changes occur in their requests: a status change, a new comment, or a new assignment. Notifications are always enabled in version 1.0; email and other delivery channels are out of scope.

SFR-10: The system shall restrict administrative functions according to assigned roles and permissions.

SFR-11: The system shall use exactly four request statuses: Pending, In Progress, Completed, and Rejected. A new request is Pending. Allowed changes are Pending to In Progress, Pending to Rejected, In Progress to Completed, and In Progress to Rejected. Completed and Rejected are final.

SFR-12: The system shall require a reason whenever a request is rejected and shall show that reason to the student.

SFR-13: The system shall verify a student's code during registration against locally stored university student records. Registration shall succeed only when the student code exists, the record is active, and no account has already been registered with that student code, including when two registrations for the same code arrive at the same time. The student's full name shall be taken from the student record.

SFR-14: The system shall allow only admins to create staff and admin accounts (each with a unique username), change roles, activate or deactivate accounts, and reset forgotten passwords. Resetting a password or deactivating an account shall immediately end all of that user's sessions.

SFR-15: The system shall allow admins to assign a request only to a staff member of the department responsible for that request.

SFR-16: The system shall authenticate students with their student code and password, and staff members and admins with their username and password. Sign-in error messages shall not reveal whether a student code or username exists.

SFR-17: The system shall not collect or store email addresses. It shall not provide email verification, email-based password recovery, or email notifications.

SFR-18: The system shall require a user whose password was set or reset by an admin to choose a new password at their next sign-in, before using any other page. Every user shall be able to change their own password by entering their current password; changing it shall end all of that user's other sessions.

SFR-19: The system shall reject new passwords that appear in a locally stored list of the 10,000 most common passwords, or that equal the user's student code or username.

SFR-20: The system shall prevent a student from signing in, and shall end their sessions, while their university student record is inactive.

SFR-21: The system shall allow admins to clear a user's temporary sign-in lockout. Every such action shall be recorded.

3.2 System Non-Functional Requirements

SNFR-01: The system shall protect stored information against unauthorized access.

SNFR-02: The system shall encrypt sensitive information during transmission over the network. When the system runs only on the local computer (localhost), traffic does not leave the machine; any networked deployment shall use HTTPS.

SNFR-03: Under the agreed normal operating load, the system should respond to standard user operations within two seconds.

SNFR-04: The system shall maintain data consistency when requests are created or updated.

SNFR-05: The system shall support simultaneous access by multiple users without losing or corrupting request data.

SNFR-06: The system shall support regular database backups and data recovery.

SNFR-07: The system shall be structured to support maintenance and future software updates.

SNFR-08: After installation, version 1.0 shall run fully on the local computer without an internet connection, and shall not depend at run time on external APIs, content delivery networks, or remotely hosted fonts.

SNFR-09: The system shall store passwords only as salted hashes and shall keep credentials and secrets in environment variables that are excluded from version control.



4. Business Requirements

Business requirements describe the university's goals and the business processes that UniServe is intended to support.

4.1 Business Functional Requirements

BFR-01: The system shall provide a centralized platform for managing the four university service categories.

BFR-02: The system shall support the university's process for receiving and processing Student Affairs requests.

BFR-03: The system shall support assigning technical support requests to responsible IT staff.

BFR-04: The system shall support assigning maintenance requests to responsible maintenance staff.

BFR-05: The system shall provide a process for receiving and reviewing complaints and suggestions.

BFR-06: The system shall allow admins to view reports about submitted requests and their statuses: counts by status, by service category, and by department, and a list of requests that can be searched and filtered.

BFR-07: The system shall support monitoring service requests to help the university improve service management.

4.2 Business Non-Functional Requirements

BNFR-01: The system should reduce the administrative effort required to manage university service requests.

BNFR-02: The system shall support consistent handling of requests across the four service categories.

BNFR-03: The system shall provide accurate reports to support management decisions.

BNFR-04: The system should be scalable to accommodate growth in the number of users and requests.

BNFR-05: The system should support continuity of service management through appropriate backup and recovery procedures.



5. Domain Requirements

Domain requirements arise from the rules and procedures of the university services domain.

The following requirements should be checked against the university's actual policies before final approval.

5.1 Domain Functional Requirements

DFR-01: Enrollment certificate requests shall be processed according to approved student enrollment records and university procedures.

DFR-02: Academic transcript requests shall be handled using official academic records and applicable university procedures.

DFR-03: Replacement student ID card requests shall follow the university's approved card replacement procedure.

DFR-04: Student information update requests shall follow the university's approved identity verification and data correction procedures.

DFR-05: Technical support requests shall be categorized according to the type of reported technical issue.

DFR-06: Maintenance requests shall identify the affected university facility or equipment whenever applicable, using a location field on the request form.

DFR-07: Complaints and suggestions shall be forwarded to the appropriate university authority for review.

DFR-08: Requests shall be processed by authorized personnel according to their assigned responsibilities and applicable university procedures.

5.2 Domain Non-Functional Requirements

DNFR-01: The system shall comply with applicable university policies governing student records and personal information.

DNFR-02: The system shall maintain the accuracy and integrity of academic and student service records.
DNFR-03: Access to confidential academic records shall be restricted to authorized users.

DNFR-04: The system shall retain request records according to the university's approved record-retention policy.

DNFR-05: The system shall handle personal information in accordance with applicable data-protection requirements.

DNFR-06: The system shall support traceability of request processing to facilitate administrative review and accountability.



6. Assumptions and Decisions

The project team resolved the original items to confirm as follows (revision 1.1):

1. Login and account types: all users must log in. There are three roles: Student, Staff Member, and Admin. Students register themselves and sign in using their student code (SFR-13, SFR-16); admins create staff and admin accounts, which sign in with a username (SFR-14, SFR-16). The system does not use email (SFR-17).
2. Notifications: implemented in the application only, always enabled (SFR-09, UFR-13).
3. Request statuses: Pending, In Progress, Completed, and Rejected, with the allowed changes in SFR-11.
4. Management reports: in scope, as admin dashboard statistics and a searchable, filterable request list (BFR-06).
5. Performance target: still to be agreed. For version 1.0 the target is SNFR-03 on a single local computer with a small number of simultaneous demonstration users.
6. University procedures: still to be confirmed with the university. Version 1.0 records requests and their handling; the procedures themselves are carried out by staff outside the system. Requests are never deleted, pending an approved record-retention policy (DNFR-04).

Additional decisions:

- Version 1.0 runs entirely on a local computer and works offline after installation (SNFR-08).
- University student records for registration checks are stored locally; for demonstration they are loaded from seed data, not from an official university system.
- Because registration checks only the student code, anyone who knows an unregistered student's code could register as that student. This is accepted for the local demonstration environment and must be revisited before any real deployment.
- A department may handle several service categories (SFR-05).
- File attachments, online payments, appointment scheduling, email delivery, and integration with official university systems are outside the scope of version 1.0.



7. Conclusion

UniServe aims to centralize university service requests, improve request tracking, and support the departments responsible for Student Affairs, Technical Support, Maintenance, and Complaints and Suggestions.

These requirements provide an initial basis for system design and testing. They should be reviewed by the project team and relevant university stakeholders before implementation.