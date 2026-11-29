# User Guide

Employee Attendance and Payroll Processing System (CSENG 407, Project 08)

## 1. Who uses the system

| Role | Who | In one sentence |
|---|---|---|
| Administrator | System owner | Can do everything, and is the only role that reads the audit log |
| HR | HR officer | Looks after staff records, attendance and the organization structure, and never sees pay data |
| Payroll | Payroll officer | Looks after pay settings, runs payroll and sees all payslips |
| Employee | Any staff member | Sees only their own attendance and payslips |

## 2. What each role can and cannot do

| Task | Admin | HR | Payroll | Employee |
|---|---|---|---|---|
| View dashboard | Yes | Yes | Yes | Yes |
| Add, edit, deactivate employees | Yes | Yes | No | No |
| Manage departments, positions and shifts | Yes | Yes | No | No |
| Record, edit, delete attendance | Yes | Yes | No | No |
| View attendance | All | All | All (read only) | Own only |
| Manage pay rates, allowances, deductions | Yes | No | Yes | No |
| Create pay periods and run payroll | Yes | No | Yes | No |
| View payslips | All | No | All | Own only |
| Download payslips as CSV, print a payslip | Yes | No | Yes | Own only |
| Absence and lateness report | Yes | Yes | Yes | No |
| Payroll and overtime reports | Yes | No | Yes | No |
| Read the audit log | Yes | No | No | No |

These limits are enforced by the database (Row Level Security), not just hidden in the menu. A user who types a forbidden address sees an empty or read-only page, or a message.

## 3. Signing in and out

1. Open the application address (http://localhost:3000 during development, or the hosted address once deployed).
2. Enter your email and password and click **Sign in**. Use **Show** to check the password you typed.
3. The sidebar shows only the modules for your role.
4. To leave, click the **sign out icon** at the bottom of the sidebar.

Wrong details show a red message under the form.

## 4. Creating and managing accounts (administrator)

There is no sign-up page, so only an administrator can create accounts.

1. In the Supabase dashboard open **Authentication, Users, Add user**, enter the email and a strong password, and tick **Auto Confirm User**.
2. In the SQL Editor give the login a role (admin, hr, payroll or employee):

```sql
insert into profiles (user_id, role)
select id, 'hr' from auth.users where email = 'person@example.com'
on conflict (user_id) do update set role = 'hr';
```

3. For an employee login, link it to the staff record so the person sees their own data:

```sql
update employees
set user_id = (select id from auth.users where email = 'person@example.com')
where employee_no = 'EMP0002';
```

To reset a forgotten password, use **Authentication, Users** in Supabase and set a new one.

## 5. A normal pay cycle

1. **HR** keeps employees and attendance up to date during the period.
2. **Payroll** creates the pay period (name, start date, end date) under **Run payroll**.
3. **Payroll** checks the pay rates, allowances and deductions under **Pay setup**.
4. **Payroll** clicks **Run payroll** on the period. Every active employee gets a payslip, or the whole run is cancelled with a message saying why.
5. **Payroll and admin** review **Payslips** and **Reports**.
6. **Employees** open **My payslips** to see their own itemized payslip.

A processed period cannot be run again.

## 6. Common tasks

**Add an employee (HR or admin).** Employees, Add employee, fill in the form, Save. The employee number is suggested for you. A new active employee needs a pay rate before the next payroll run, otherwise the run is refused.

**Change an employee's department.** An employee's department follows their position. Open Employees, click **Edit** on the person, choose a **Position** that belongs to the new department, and Save.

**Add a department, position or shift (HR or admin).** Open **Organization**. Use the **Departments**, **Positions** and **Shifts** tabs, then **Add**. A position must belong to a department. An item that is still in use, for example a department with positions, cannot be deleted.

**Deactivate a leaver.** Employees, **Deactivate**. They are left out of payroll and cannot receive new attendance. **Reactivate** reverses it.

**Record attendance (HR or admin).** Attendance, Record attendance, choose the employee, date and status, and enter clock-in and clock-out for Present or Late. Use the filters to find a day or a person.

**Give a raise (payroll or admin).** Pay setup, Pay rates: edit the current rate and set an **Effective to** date, then add a new rate that starts the next day. The old rate stays as history.

**View an itemized payslip.** Payslips, click **View** on a row.

**Print or save a payslip as PDF.** Open the payslip with **View**, click **Print**, and in the print window choose a printer or **Save as PDF**. Only the payslip is printed, without the menu.

**Download payslips as a spreadsheet.** On **Payslips**, choose a pay period if you want only one, then click **Download CSV**. The file opens in Excel.

## 7. Messages you may see

| Message | Meaning |
|---|---|
| This employee already has a record for that day | One attendance record per person per day. Edit the existing one |
| Attendance cannot be recorded for a future date | Dates after today are refused |
| Cannot record attendance for a terminated employee | Reactivate the employee first |
| These dates overlap an existing pay period | Pay periods cannot overlap |
| These dates overlap another rate for the same employee | End the old rate before adding a new one |
| A department with that name already exists | Names of departments, positions and shifts must be unique |
| This item is still in use, so it cannot be deleted | Move or remove what depends on it first |
| Payroll could not be completed, and nothing was saved | A rule failed (for example a missing pay rate). Nothing was half-paid. Fix the cause and run again |
| You do not have permission to do that | Your role is not allowed to do this |

## 8. Current limits

- **Logins and roles** are managed in the Supabase dashboard, as in section 4. There is no user-management screen and no self-service password reset.
- **CSV download** is available on the Payslips page only. Other tables can be printed with the browser's Print command.
- **Correcting a processed payroll** is not available in the application.
- **Times** are recorded and shown in UTC, which equals Liberian local time.