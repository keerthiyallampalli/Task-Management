using TaskFlow.Core.Enums;

namespace TaskFlow.Core;

/// <summary>
/// The single place that says what each role may do. Controllers call these instead of comparing roles
/// themselves, so the rules are easy to read, change and test.
/// </summary>
public static class Permissions
{
    /// <summary>Create accounts, change roles, reset passwords.</summary>
    public static bool CanManageUsers(UserRole role) => role is UserRole.Admin or UserRole.Hr;

    /// <summary>Create a project (the creator becomes its owner).</summary>
    public static bool CanCreateProjects(UserRole role) => role is UserRole.Admin or UserRole.Owner or UserRole.Manager;

    /// <summary>Create, start and complete sprints.</summary>
    public static bool CanManageSprints(UserRole role) => role is UserRole.Admin or UserRole.Owner or UserRole.Manager;

    /// <summary>Can open every project without being a member of it.</summary>
    public static bool SeesAllProjects(UserRole role) => role is UserRole.Admin or UserRole.Owner;

    /// <summary>HR works with accounts only and never sees project data.</summary>
    public static bool CanUseProjects(UserRole role) => role != UserRole.Hr;

    /// <summary>Admins can hand out any role; HR can hand out any role except Admin.</summary>
    public static bool CanAssignRole(UserRole actor, UserRole roleToAssign) =>
        actor == UserRole.Admin || (actor == UserRole.Hr && roleToAssign != UserRole.Admin);

    /// <summary>HR may not touch Admin accounts (change their role or reset their password).</summary>
    public static bool CanModifyAccount(UserRole actor, UserRole targetCurrentRole) =>
        actor == UserRole.Admin || (actor == UserRole.Hr && targetCurrentRole != UserRole.Admin);
}
