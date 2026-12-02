CREATE TABLE IF NOT EXISTS `__EFMigrationsHistory` (
    `MigrationId` varchar(150) CHARACTER SET utf8mb4 NOT NULL,
    `ProductVersion` varchar(32) CHARACTER SET utf8mb4 NOT NULL,
    CONSTRAINT `PK___EFMigrationsHistory` PRIMARY KEY (`MigrationId`)
) CHARACTER SET=utf8mb4;

START TRANSACTION;
ALTER DATABASE CHARACTER SET utf8mb4;

CREATE TABLE `Tags` (
    `Id` int NOT NULL AUTO_INCREMENT,
    `Name` varchar(60) CHARACTER SET utf8mb4 NOT NULL,
    `Color` varchar(9) CHARACTER SET utf8mb4 NOT NULL,
    CONSTRAINT `PK_Tags` PRIMARY KEY (`Id`)
) CHARACTER SET=utf8mb4;

CREATE TABLE `Users` (
    `Id` int NOT NULL AUTO_INCREMENT,
    `Email` varchar(200) CHARACTER SET utf8mb4 NOT NULL,
    `Username` varchar(60) CHARACTER SET utf8mb4 NOT NULL,
    `FullName` varchar(120) CHARACTER SET utf8mb4 NOT NULL,
    `PasswordHash` varchar(100) CHARACTER SET utf8mb4 NOT NULL,
    `Role` varchar(20) CHARACTER SET utf8mb4 NOT NULL,
    `CreatedAt` datetime(6) NOT NULL,
    CONSTRAINT `PK_Users` PRIMARY KEY (`Id`)
) CHARACTER SET=utf8mb4;

CREATE TABLE `Projects` (
    `Id` int NOT NULL AUTO_INCREMENT,
    `Key` varchar(10) CHARACTER SET utf8mb4 NOT NULL,
    `Name` varchar(120) CHARACTER SET utf8mb4 NOT NULL,
    `Description` varchar(2000) CHARACTER SET utf8mb4 NULL,
    `OwnerId` int NOT NULL,
    CONSTRAINT `PK_Projects` PRIMARY KEY (`Id`),
    CONSTRAINT `FK_Projects_Users_OwnerId` FOREIGN KEY (`OwnerId`) REFERENCES `Users` (`Id`) ON DELETE RESTRICT
) CHARACTER SET=utf8mb4;

CREATE TABLE `SavedSearches` (
    `Id` int NOT NULL AUTO_INCREMENT,
    `UserId` int NOT NULL,
    `Name` varchar(120) CHARACTER SET utf8mb4 NOT NULL,
    `QueryJson` text CHARACTER SET utf8mb4 NOT NULL,
    CONSTRAINT `PK_SavedSearches` PRIMARY KEY (`Id`),
    CONSTRAINT `FK_SavedSearches_Users_UserId` FOREIGN KEY (`UserId`) REFERENCES `Users` (`Id`) ON DELETE CASCADE
) CHARACTER SET=utf8mb4;

CREATE TABLE `Boards` (
    `Id` int NOT NULL AUTO_INCREMENT,
    `ProjectId` int NOT NULL,
    `Name` varchar(120) CHARACTER SET utf8mb4 NOT NULL,
    CONSTRAINT `PK_Boards` PRIMARY KEY (`Id`),
    CONSTRAINT `FK_Boards_Projects_ProjectId` FOREIGN KEY (`ProjectId`) REFERENCES `Projects` (`Id`) ON DELETE CASCADE
) CHARACTER SET=utf8mb4;

CREATE TABLE `ProjectMembers` (
    `ProjectId` int NOT NULL,
    `UserId` int NOT NULL,
    CONSTRAINT `PK_ProjectMembers` PRIMARY KEY (`ProjectId`, `UserId`),
    CONSTRAINT `FK_ProjectMembers_Projects_ProjectId` FOREIGN KEY (`ProjectId`) REFERENCES `Projects` (`Id`) ON DELETE CASCADE,
    CONSTRAINT `FK_ProjectMembers_Users_UserId` FOREIGN KEY (`UserId`) REFERENCES `Users` (`Id`) ON DELETE CASCADE
) CHARACTER SET=utf8mb4;

CREATE TABLE `Sprints` (
    `Id` int NOT NULL AUTO_INCREMENT,
    `BoardId` int NOT NULL,
    `Name` varchar(120) CHARACTER SET utf8mb4 NOT NULL,
    `StartDate` datetime(6) NOT NULL,
    `EndDate` datetime(6) NOT NULL,
    `Status` varchar(20) CHARACTER SET utf8mb4 NOT NULL,
    CONSTRAINT `PK_Sprints` PRIMARY KEY (`Id`),
    CONSTRAINT `FK_Sprints_Boards_BoardId` FOREIGN KEY (`BoardId`) REFERENCES `Boards` (`Id`) ON DELETE CASCADE
) CHARACTER SET=utf8mb4;

CREATE TABLE `Issues` (
    `Id` int NOT NULL AUTO_INCREMENT,
    `ProjectId` int NOT NULL,
    `Number` int NOT NULL,
    `Title` varchar(250) CHARACTER SET utf8mb4 NOT NULL,
    `Description` text CHARACTER SET utf8mb4 NULL,
    `Type` varchar(20) CHARACTER SET utf8mb4 NOT NULL,
    `Priority` varchar(20) CHARACTER SET utf8mb4 NOT NULL,
    `State` varchar(20) CHARACTER SET utf8mb4 NOT NULL,
    `AssigneeId` int NULL,
    `ReporterId` int NOT NULL,
    `SprintId` int NULL,
    `EstimateMinutes` int NULL,
    `DueDate` datetime(6) NULL,
    `IsStarred` tinyint(1) NOT NULL,
    `CreatedAt` datetime(6) NOT NULL,
    `UpdatedAt` datetime(6) NOT NULL,
    CONSTRAINT `PK_Issues` PRIMARY KEY (`Id`),
    CONSTRAINT `FK_Issues_Projects_ProjectId` FOREIGN KEY (`ProjectId`) REFERENCES `Projects` (`Id`) ON DELETE CASCADE,
    CONSTRAINT `FK_Issues_Sprints_SprintId` FOREIGN KEY (`SprintId`) REFERENCES `Sprints` (`Id`) ON DELETE SET NULL,
    CONSTRAINT `FK_Issues_Users_AssigneeId` FOREIGN KEY (`AssigneeId`) REFERENCES `Users` (`Id`) ON DELETE SET NULL,
    CONSTRAINT `FK_Issues_Users_ReporterId` FOREIGN KEY (`ReporterId`) REFERENCES `Users` (`Id`) ON DELETE RESTRICT
) CHARACTER SET=utf8mb4;

CREATE TABLE `Comments` (
    `Id` int NOT NULL AUTO_INCREMENT,
    `IssueId` int NOT NULL,
    `AuthorId` int NOT NULL,
    `Body` text CHARACTER SET utf8mb4 NOT NULL,
    `CreatedAt` datetime(6) NOT NULL,
    CONSTRAINT `PK_Comments` PRIMARY KEY (`Id`),
    CONSTRAINT `FK_Comments_Issues_IssueId` FOREIGN KEY (`IssueId`) REFERENCES `Issues` (`Id`) ON DELETE CASCADE,
    CONSTRAINT `FK_Comments_Users_AuthorId` FOREIGN KEY (`AuthorId`) REFERENCES `Users` (`Id`) ON DELETE RESTRICT
) CHARACTER SET=utf8mb4;

CREATE TABLE `IssueTags` (
    `IssueId` int NOT NULL,
    `TagId` int NOT NULL,
    CONSTRAINT `PK_IssueTags` PRIMARY KEY (`IssueId`, `TagId`),
    CONSTRAINT `FK_IssueTags_Issues_IssueId` FOREIGN KEY (`IssueId`) REFERENCES `Issues` (`Id`) ON DELETE CASCADE,
    CONSTRAINT `FK_IssueTags_Tags_TagId` FOREIGN KEY (`TagId`) REFERENCES `Tags` (`Id`) ON DELETE CASCADE
) CHARACTER SET=utf8mb4;

CREATE TABLE `WorkItems` (
    `Id` int NOT NULL AUTO_INCREMENT,
    `IssueId` int NOT NULL,
    `UserId` int NOT NULL,
    `WorkDate` date NOT NULL,
    `DurationMinutes` int NOT NULL,
    `WorkType` varchar(60) CHARACTER SET utf8mb4 NOT NULL,
    `Description` varchar(1000) CHARACTER SET utf8mb4 NULL,
    `CreatedAt` datetime(6) NOT NULL,
    CONSTRAINT `PK_WorkItems` PRIMARY KEY (`Id`),
    CONSTRAINT `FK_WorkItems_Issues_IssueId` FOREIGN KEY (`IssueId`) REFERENCES `Issues` (`Id`) ON DELETE CASCADE,
    CONSTRAINT `FK_WorkItems_Users_UserId` FOREIGN KEY (`UserId`) REFERENCES `Users` (`Id`) ON DELETE RESTRICT
) CHARACTER SET=utf8mb4;

CREATE INDEX `IX_Boards_ProjectId` ON `Boards` (`ProjectId`);

CREATE INDEX `IX_Comments_AuthorId` ON `Comments` (`AuthorId`);

CREATE INDEX `IX_Comments_IssueId` ON `Comments` (`IssueId`);

CREATE INDEX `IX_Issues_AssigneeId` ON `Issues` (`AssigneeId`);

CREATE UNIQUE INDEX `IX_Issues_ProjectId_Number` ON `Issues` (`ProjectId`, `Number`);

CREATE INDEX `IX_Issues_ReporterId` ON `Issues` (`ReporterId`);

CREATE INDEX `IX_Issues_SprintId_State` ON `Issues` (`SprintId`, `State`);

CREATE INDEX `IX_IssueTags_TagId` ON `IssueTags` (`TagId`);

CREATE INDEX `IX_ProjectMembers_UserId` ON `ProjectMembers` (`UserId`);

CREATE UNIQUE INDEX `IX_Projects_Key` ON `Projects` (`Key`);

CREATE INDEX `IX_Projects_OwnerId` ON `Projects` (`OwnerId`);

CREATE INDEX `IX_SavedSearches_UserId` ON `SavedSearches` (`UserId`);

CREATE INDEX `IX_Sprints_BoardId` ON `Sprints` (`BoardId`);

CREATE UNIQUE INDEX `IX_Tags_Name` ON `Tags` (`Name`);

CREATE UNIQUE INDEX `IX_Users_Email` ON `Users` (`Email`);

CREATE UNIQUE INDEX `IX_Users_Username` ON `Users` (`Username`);

CREATE INDEX `IX_WorkItems_IssueId` ON `WorkItems` (`IssueId`);

CREATE INDEX `IX_WorkItems_UserId_WorkDate` ON `WorkItems` (`UserId`, `WorkDate`);

INSERT INTO `__EFMigrationsHistory` (`MigrationId`, `ProductVersion`)
VALUES ('20261201085656_InitialCreate', '9.0.0');

ALTER TABLE `Users` ADD `MustChangePassword` tinyint(1) NOT NULL DEFAULT FALSE;

UPDATE Users SET Role = 'Developer' WHERE Role = 'Member';

INSERT INTO `__EFMigrationsHistory` (`MigrationId`, `ProductVersion`)
VALUES ('20261201132218_RolesAndTemporaryPasswords', '9.0.0');

COMMIT;

