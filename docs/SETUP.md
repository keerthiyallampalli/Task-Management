# TaskFlow: setup guide for a fresh Windows computer

This guide takes you from a computer with nothing installed to a running TaskFlow app. Follow the parts in order and
do not skip the "You should see" checks. They tell you whether a step worked before you move on.

**How the app is built (so the steps make sense)**

```
Browser  -->  Frontend (Angular, port 4200)  -->  API (.NET, port 5000)  -->  MySQL database (port 3306)
```

You will run three things: MySQL (installed once, runs in the background), the API (one terminal) and the frontend
(a second terminal). Nothing needs to be built by hand. The API creates all the database tables itself.

---

## Part 1: Install the software (one time, about 20 minutes)

Install these four programs. Accept the default options in each installer.

| # | Program | Download from | Notes |
|---|---|---|---|
| 1 | **Git** | https://git-scm.com | Used to download the project |
| 2 | **.NET 9 SDK** | https://dotnet.microsoft.com/download | Choose the **SDK** (not "Runtime") for version 9 |
| 3 | **Node.js** (LTS version) | https://nodejs.org | Comes with npm |
| 4 | **MySQL Community Server 8.x** | https://dev.mysql.com/downloads/installer | See the notes below |

**MySQL installer notes**
- Choose the **"Server only"** setup type.
- When it asks you to set a **root password**, choose one and **write it down**. You need it in Part 3.
- Leave the port as **3306** and let it start as a Windows service.

**Now close every terminal window and open a new PowerShell window**, so the new programs are found. Then check each
one (type the command and press Enter):

```powershell
git --version
dotnet --list-sdks
node -v
```

**You should see:** a version number for each. `dotnet --list-sdks` must show a line starting with `9.`
If a command says "not recognized", that program did not install correctly. Restart the computer and try again.

(`mysql --version` may say "not recognized". That is fine. In Part 3 you open MySQL from the Start menu instead.)

---

## Part 2: Download the project

The project is on a **private** GitHub repository. The owner must add you as a collaborator first. Check your email for
the invitation and accept it.

```powershell
git clone https://github.com/keerthiyallampalli/Task-Management.git
```

```powershell
cd Task-Management
```

Git may open a browser window asking you to sign in to GitHub. Sign in with the account that received the invitation.

**You should see:** a new folder named `Task-Management`, and your PowerShell prompt now ends with `Task-Management`.

---

## Part 3: Create the database (one time)

You are creating an **empty** database. You do **not** create any tables. The app does that for you in Part 6.

1. Press the Windows key and type **MySQL 8.0 Command Line Client**. Open it.
2. Enter the **root password** you chose during the MySQL install.
3. Paste these three lines (press Enter after pasting):

```sql
CREATE DATABASE taskflow CHARACTER SET utf8mb4;
CREATE USER 'taskflow'@'localhost' IDENTIFIED BY 'choose_a_password';
GRANT ALL PRIVILEGES ON taskflow.* TO 'taskflow'@'localhost';
```

Replace `choose_a_password` with a password of your own, in all places it appears, and **remember it** for Part 4.

4. Type `exit` and press Enter to close MySQL.

**You should see:** `Query OK, 1 row affected` after the first line, and `Query OK, 0 rows affected` after the other two.

---

## Part 4: Create your settings file

The `.env` file holds your own settings: your login for the app and the database connection. It stays on your computer
and is never uploaded to GitHub.

Make sure you are in the `Task-Management` folder, then copy the template:

```powershell
Copy-Item .env.example .env
```

Open the new `.env` file in Notepad (or any editor) and set these lines. Replace the example values with your own:

```
Bootstrap__Role=Hr
Bootstrap__AdminUsername=your_username
Bootstrap__AdminEmail=you@example.com
Bootstrap__AdminPassword=choose-a-password-8-or-more-characters
ConnectionStrings__Default=Server=localhost;Port=3306;Database=taskflow;User=taskflow;Password=choose_a_password
```

What each line means:

| Line | Meaning |
|---|---|
| `Bootstrap__Role=Hr` | Your first account is an **HR** account. HR creates all other accounts. Leave this as is. |
| `Bootstrap__AdminUsername` | The username you will sign in with |
| `Bootstrap__AdminEmail` | Your email (you can also sign in with it) |
| `Bootstrap__AdminPassword` | Your first password, at least 8 characters. The app makes you change it at first sign-in. |
| `ConnectionStrings__Default` | How the app reaches the database. The **Password=** part must be the same password you chose in Part 3. |

Save the file.

**You should see:** a file named exactly `.env` (not `.env.txt`) in the `Task-Management` folder. In Notepad's save
dialog choose "All files" so it does not add `.txt`.

---

## Part 5: Start the API (terminal 1)

In PowerShell, from the `Task-Management` folder:

```powershell
cd backend
```

```powershell
$env:ASPNETCORE_ENVIRONMENT="Development"
```

```powershell
dotnet run --project TaskFlow.Api --urls http://localhost:5000
```

The first start takes a minute or two because it downloads packages and builds the code.

**You should see**, near the end of the output:

```
Created the first Hr account from Bootstrap settings.
Now listening on: http://localhost:5000
```

**This is the moment the database tables are created.** On this first start the API connects to your empty `taskflow`
database, builds all the tables from the project's migration files, and then creates your HR account. You never run
any table SQL yourself.

**Leave this window open.** Closing it stops the API.

Optional check: open the MySQL Command Line Client again and run `USE taskflow; SHOW TABLES;`. You will see about 12 tables.

---

## Part 6: Start the website (terminal 2)

Open a **second** PowerShell window (the first one is busy running the API). Go to the project folder:

```powershell
cd path\to\Task-Management\frontend
```

(For example `cd C:\Users\YourName\Task-Management\frontend`.)

```powershell
npm install
```

```powershell
npm start
```

`npm install` takes a few minutes the first time. `npm start` takes about a minute.

**You should see:** a message saying the app is running at `http://localhost:4200`. **Leave this window open too.**

---

## Part 7: Sign in and use the app

1. Open **http://localhost:4200** in your browser (Chrome or Edge).
2. Sign in with the **username and password from your `.env` file**.
3. The app asks you to **choose a new password**. Do that. Use the new password from now on.
4. You land on the **Users** page. This is the HR screen.

**Add your team (as HR)**
- Click **New user**, fill in name, username, email and pick a **role**, and set a temporary password (the **Generate**
  button makes one). Copy the temporary password straight away, because it is only shown once.
- Give the person their username and temporary password. At their first sign-in they must choose their own password.
- You can later change a person's role or reset their password from the same page.

**Roles**

| Role | What the person can do |
|---|---|
| Developer | Work on issues, comment and log time in projects they belong to |
| Manager | Everything a Developer can, plus create projects and run sprints |
| Owner | Everything a Manager can, plus see every project |
| HR | Create accounts and manage roles only. HR does not see any project data. |
| Admin | Everything |

**To try the boards, issues and timesheets:** HR cannot see project data, so create a **Manager** account for yourself
(a second account with a different username), sign out, and sign in as that Manager. Then use **New project**, **Agile
Boards**, **New issue** and **Timesheets**.

---

## Using the app again later

You do not repeat the installs, the database setup or the `.env` file.

1. Make sure the MySQL service is running. It normally starts with Windows.
2. Start the API (Part 5). The tables and your account already exist, so it starts quickly.
3. Start the website (Part 6). Skip `npm install` this time.
4. Open http://localhost:4200 and sign in with your **new** password.

Your data stays in your own local MySQL. Nobody else sees it, and you do not see anyone else's.

---

## Problems and fixes

| What you see | What to do |
|---|---|
| `git`, `dotnet` or `node` "not recognized" | Close PowerShell, open a new one. If it still fails, restart the computer or reinstall that program. |
| `git clone` says "repository not found" | You have not accepted the GitHub invitation yet, or you are signed in to a different GitHub account. |
| The API fails with a connection or "Access denied" error | MySQL is not running, or the password or user in `.env` does not match what you created in Part 3. |
| The API fails with "Unknown database" | The database was not created. Repeat Part 3. |
| The API log does not say "Created the first Hr account" | Your `.env` is missing, misspelled or in the wrong folder. It must sit in the `Task-Management` folder next to `.env.example`. |
| "Invalid credentials" when signing in | Wrong username or password. Use the `.env` values, or your new password if you already changed it. Type the real values. |
| You changed `.env` but the account did not change | The first account is only created when the database has no users. See "Start again from scratch" below. |
| "Port already in use" | Close the other program using port 3306, 5000 or 4200. |
| The website opens but shows errors | The API (Part 5) is not running. Start it first. |

**Start again from scratch (wipe all data)**

Open the MySQL Command Line Client and run:

```sql
DROP DATABASE taskflow;
CREATE DATABASE taskflow CHARACTER SET utf8mb4;
```

Then start the API again (Part 5). It rebuilds the tables and recreates your first account from `.env`.

---

## Quick checklist

- [ ] Git, .NET 9 SDK, Node.js and MySQL installed, and a **new** PowerShell window opened
- [ ] GitHub invitation accepted, project cloned
- [ ] Empty `taskflow` database and `taskflow` user created in MySQL
- [ ] `.env` created from `.env.example` and all five lines filled in
- [ ] API running (terminal 1), log says "Created the first Hr account"
- [ ] Website running (terminal 2) at http://localhost:4200
- [ ] Signed in, changed password, created a new user
