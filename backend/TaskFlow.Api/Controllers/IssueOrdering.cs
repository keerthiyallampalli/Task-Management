using System.Linq.Expressions;
using TaskFlow.Core.Entities;
using TaskFlow.Core.Enums;

namespace TaskFlow.Api.Controllers;

/// <summary>
/// Enums are stored as strings, so ordering by the column would be alphabetical
/// ("Normal" &gt; "Minor" &gt; "Major" &gt; "Critical"). These rank expressions translate to a SQL CASE instead.
/// </summary>
internal static class IssueOrdering
{
    public static readonly Expression<Func<Issue, int>> PriorityRank = i =>
        i.Priority == IssuePriority.Critical ? 3 :
        i.Priority == IssuePriority.Major ? 2 :
        i.Priority == IssuePriority.Normal ? 1 : 0;

    /// <summary>Workflow order: Open, In Progress, Ready for Build, Resolved, Closed, Impeded.</summary>
    public static readonly Expression<Func<Issue, int>> StateRank = i =>
        i.State == IssueState.Open ? 0 :
        i.State == IssueState.InProgress ? 1 :
        i.State == IssueState.ReadyForBuild ? 2 :
        i.State == IssueState.Resolved ? 3 :
        i.State == IssueState.Closed ? 4 : 5;

    /// <summary>Escapes LIKE wildcards so user text is matched literally (escape char is backslash).</summary>
    public static string EscapeLike(string text) =>
        text.Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_");
}
