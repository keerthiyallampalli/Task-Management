using TaskFlow.Core;
using TaskFlow.Core.Enums;

namespace TaskFlow.Tests;

/// <summary>The role matrix in one place. If a rule changes, these tests say exactly which role is affected.</summary>
public class PermissionsTests
{
    [Theory]
    [InlineData(UserRole.Developer, false)]
    [InlineData(UserRole.Manager, false)]
    [InlineData(UserRole.Owner, false)]
    [InlineData(UserRole.Hr, true)]
    [InlineData(UserRole.Admin, true)]
    public void CanManageUsers(UserRole role, bool expected) => Assert.Equal(expected, Permissions.CanManageUsers(role));

    [Theory]
    [InlineData(UserRole.Developer, false)]
    [InlineData(UserRole.Manager, true)]
    [InlineData(UserRole.Owner, true)]
    [InlineData(UserRole.Hr, false)]
    [InlineData(UserRole.Admin, true)]
    public void CanCreateProjects_AndManageSprints(UserRole role, bool expected)
    {
        Assert.Equal(expected, Permissions.CanCreateProjects(role));
        Assert.Equal(expected, Permissions.CanManageSprints(role));
    }

    [Theory]
    [InlineData(UserRole.Developer, false)]
    [InlineData(UserRole.Manager, false)]
    [InlineData(UserRole.Owner, true)]
    [InlineData(UserRole.Hr, false)]
    [InlineData(UserRole.Admin, true)]
    public void SeesAllProjects(UserRole role, bool expected) => Assert.Equal(expected, Permissions.SeesAllProjects(role));

    [Theory]
    [InlineData(UserRole.Developer, true)]
    [InlineData(UserRole.Manager, true)]
    [InlineData(UserRole.Owner, true)]
    [InlineData(UserRole.Hr, false)]
    [InlineData(UserRole.Admin, true)]
    public void CanUseProjects_HrIsTheOnlyRoleWithoutProjectAccess(UserRole role, bool expected) =>
        Assert.Equal(expected, Permissions.CanUseProjects(role));

    [Theory]
    [InlineData(UserRole.Admin, UserRole.Admin, true)]
    [InlineData(UserRole.Admin, UserRole.Hr, true)]
    [InlineData(UserRole.Hr, UserRole.Hr, true)]
    [InlineData(UserRole.Hr, UserRole.Owner, true)]
    [InlineData(UserRole.Hr, UserRole.Manager, true)]
    [InlineData(UserRole.Hr, UserRole.Developer, true)]
    [InlineData(UserRole.Hr, UserRole.Admin, false)] // HR cannot create Admins
    [InlineData(UserRole.Owner, UserRole.Developer, false)]
    [InlineData(UserRole.Manager, UserRole.Developer, false)]
    [InlineData(UserRole.Developer, UserRole.Developer, false)]
    public void CanAssignRole(UserRole actor, UserRole role, bool expected) => Assert.Equal(expected, Permissions.CanAssignRole(actor, role));

    [Theory]
    [InlineData(UserRole.Admin, UserRole.Admin, true)]
    [InlineData(UserRole.Hr, UserRole.Developer, true)]
    [InlineData(UserRole.Hr, UserRole.Hr, true)]
    [InlineData(UserRole.Hr, UserRole.Admin, false)] // HR cannot touch Admin accounts
    [InlineData(UserRole.Owner, UserRole.Developer, false)]
    [InlineData(UserRole.Developer, UserRole.Developer, false)]
    public void CanModifyAccount(UserRole actor, UserRole target, bool expected) => Assert.Equal(expected, Permissions.CanModifyAccount(actor, target));
}
